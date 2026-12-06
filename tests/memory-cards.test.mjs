import test from 'node:test';
import assert from 'node:assert/strict';
import {Rating} from '../vendor/ts-fsrs-5.4.1/index.mjs';
import {scheduleFor,intervals,queueFor,statsFor,parseCsv,importPreview} from '../memory-cards-core.mjs';
import {WorkspaceJournal} from '../shared-sync/journal.mjs';

const now=new Date('2026-12-06T10:00:00Z');
const card={id:'c1',deckId:'d1',front:'SQL?',back:'SELECT',createdAt:'2026-12-05T10:00:00Z'};
const event={id:'e1',cardId:'c1',deckId:'d1',rating:Rating.Good,wasNew:true,reviewedAt:'2026-12-06T09:00:00Z'};
test('FSRS schedules four ratings and undo restores the original state',()=>{
  const intervalsFor=intervals(card,[],now);
  assert.equal(intervalsFor.length,4);
  assert.ok(intervalsFor.every(x=>x.due>now));
  assert.equal(scheduleFor(card,[],now).isNew,true);
  assert.equal(scheduleFor(card,[event],now).isNew,false);
  const undo={id:'e2',cardId:'c1',undoOf:'e1',reviewedAt:'2026-12-06T09:01:00Z'};
  assert.equal(scheduleFor(card,[event,undo],now).isNew,true);
  assert.equal(queueFor([card],[event,undo],'d1',now,1).newCards.length,1);
  assert.equal(statsFor([card],[event,undo],now).newCount,0);
});
test('CSV quoted newlines and import errors are located without mutating data',()=>{
  const rows=parseCsv('front,back\n"line\nquestion","one, two"\n');
  assert.equal(rows[1][0],'line\nquestion');
  const existing=[card];
  const result=importPreview([{deckId:'d1',front:'SQL?',back:'changed'},{deckId:'d1',front:'new',back:''},{deckId:'d1',front:'new',back:'valid'}],existing);
  assert.equal(result.duplicates.length,1);
  assert.deepEqual(result.errors.map(x=>x.row),[3]);
  assert.equal(result.valid.length,1);
  assert.equal(existing.length,1);
});
test('twenty-card import preview counts valid, duplicate and invalid rows',()=>{
  const rows=Array.from({length:20},(_,i)=>({deckId:'d1',front:'知识点 '+i,back:'答案 '+i}));
  rows.push({deckId:'d1',front:'知识点 0',back:'重复'});
  rows.push({deckId:'d1',front:'缺少答案',back:''});
  const preview=importPreview(rows,[]);
  assert.equal(preview.valid.length,20);
  assert.equal(preview.duplicates.length,1);
  assert.deepEqual(preview.errors.map(x=>x.row),[23]);
});
test('independent review IDs survive merging and journal retries remain pending once',()=>{
  const memory=new Map();const storage={getItem:k=>memory.has(k)?memory.get(k):null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k),key:i=>[...memory.keys()][i]||null,get length(){return memory.size}};
  let index=0;const journal=new WorkspaceJournal(storage,'00000000-0000-4000-8000-000000000001',{uuid:()=>`00000000-0000-4000-8000-${String(++index).padStart(12,'0')}`,clock:()=>1});
  journal.write('card_reviews',[event]);
  journal.write('card_reviews',[event,{...event,id:'e3',rating:Rating.Hard}]);
  assert.equal(journal.read('card_reviews',[]).length,2);
  assert.equal(journal.pending().length,2);
});
