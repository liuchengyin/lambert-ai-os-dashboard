import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Rating} from '../vendor/ts-fsrs-5.4.1/index.mjs';
import {normalizeImportDoc,planBookImport,queueFor,statsFor,deckProgress,chapterSummary,wrongCards,scheduleFor,effectiveEvents,exportBookDocument,practiceOf,isPractice,validateBookCard} from '../memory-cards-core.mjs';
const file=JSON.parse(await readFile(new URL('../book-cards/data-pm-notes-ch03.json',import.meta.url),'utf8'));
const now=new Date('2026-12-19T10:00:00Z');
const later=new Date('2026-12-19T10:10:00Z');
const empty={decks:[],cards:[],events:[]};
const apply=(doc,existing,strategy='skip')=>{const parsed=normalizeImportDoc(structuredClone(doc));const plan=planBookImport(parsed,existing,{strategy,now});return {plan,state:{decks:plan.next.card_decks,cards:plan.next.cards,events:plan.next.card_reviews}};};

test('第3章卡册文件：15张、三类齐全、必填完整且可按空账号预览',()=>{
  assert.equal(file.format,'lambert-memory-cards');assert.equal(file.version,2);
  assert.equal(file.cards.length,15);
  const counts={理解卡:0,判断卡:0,实践卡:0};for(const card of file.cards){counts[card.type]++;}
  assert.deepEqual(counts,{理解卡:6,判断卡:5,实践卡:4});
  assert.equal(new Set(file.cards.map(c=>c.id)).size,15);
  for(const card of file.cards){
    assert.ok(card.chapter);assert.ok(card.front);assert.ok(card.back);assert.ok(card.explanation);assert.ok(card.source);assert.ok(card.tags.length);
  }
  const doc=normalizeImportDoc(structuredClone(file));
  const plan=planBookImport(doc,empty,{now});
  assert.equal(plan.errors.length,0);
  assert.deepEqual(plan.counts,{added:15,updated:0,skipped:0,failed:0});
  assert.equal(plan.chapters.length,1);assert.equal(plan.chapters[0].chapter,'第3章 需求沟通过程');
  assert.equal(plan.targetDeckId,'book-data-pm-notes');assert.equal(plan.deck.book,'写给数据产品经理新人的工作笔记');
  assert.equal(plan.samples.length,3);
});

test('导入预览逐条列出必填校验错误与文件内重复ID，且不写入原数据',()=>{
  const bad=structuredClone(file);
  bad.cards[0].back='';bad.cards[1].type='记忆卡';bad.cards[2].tags=[];bad.cards[3].source='';bad.cards[4].id=bad.cards[5].id;
  const before=structuredClone(empty);
  const plan=planBookImport(normalizeImportDoc(bad),empty,{now});
  assert.deepEqual(empty,before);
  assert.equal(plan.counts.failed,5);assert.equal(plan.counts.added,10);
  const messages=plan.errors.map(e=>e.message).join('|');
  assert.match(messages,/背面答案/);assert.match(messages,/类型必须/);assert.match(messages,/至少需要 1 个标签/);assert.match(messages,/来源小节/);assert.match(messages,/文件内 ID 重复/);
  assert.ok(plan.errors.every(e=>Number.isInteger(e.row)));
  assert.throws(()=>validateBookCard({id:'x',type:'理解卡',chapter:'c',front:'f',back:'b',explanation:'e',source:'s',tags:[]}),/标签/);
});

test('按唯一ID识别重复：跳过保留原内容，更新保留个人笔记、作答与复习计划',()=>{
  const parsed=normalizeImportDoc(structuredClone(file));
  const initial=planBookImport(parsed,empty,{now});
  let state={decks:initial.next.card_decks,cards:initial.next.cards,events:initial.next.card_reviews};
  // 学习记录：理解卡一次“记得”，实践卡填写作答并标记完成，个人笔记写入。
  const first=state.cards.find(c=>c.id==='dpm-ch03-u01');
  const event={id:'evt-1',cardId:first.id,deckId:first.deckId,rating:Rating.Good,wasNew:true,reviewedAt:'2026-12-19T10:05:00Z'};
  state.events=[event];
  state.cards=state.cards.map(c=>c.id===first.id?{...c,note:'我的个人笔记'}:c.id==='dpm-ch03-p01'?{...c,practice:{status:'done',answer:'我写的实践作答',updatedAt:'2026-12-19T10:05:00Z'}}:c);
  const practice=state.cards.find(c=>c.id==='dpm-ch03-p01');
  const dueBefore=scheduleFor(first,state.events,later).due.getTime();
  const updatedDoc=structuredClone(file);
  updatedDoc.cards[0].back='更新后的背面答案';updatedDoc.cards[0].front='更新后的正面问题';
  updatedDoc.cards.find(c=>c.id===practice.id).back='更新后的实践参考做法';
  // 跳过重复
  const skip=planBookImport(normalizeImportDoc(updatedDoc),state,{strategy:'skip',now});
  assert.deepEqual(skip.counts,{added:0,updated:0,skipped:15,failed:0});
  assert.equal(skip.existingDuplicates,15);assert.equal(skip.identicalDuplicates,13);
  assert.equal(skip.next.cards.find(c=>c.id===first.id).front,first.front);
  // 更新内容
  const update=planBookImport(normalizeImportDoc(updatedDoc),state,{strategy:'update',now});
  assert.deepEqual(update.counts,{added:0,updated:2,skipped:13,failed:0});
  assert.equal(update.next.card_decks.length,1);
  const merged=update.next.cards.find(c=>c.id===first.id);
  assert.equal(merged.front,'更新后的正面问题');assert.equal(merged.back,'更新后的背面答案');
  assert.equal(merged.note,'我的个人笔记');assert.equal(merged.createdAt,first.createdAt);assert.equal(merged.updatedAt,now.toISOString());
  assert.equal(scheduleFor(merged,update.next.card_reviews,later).due.getTime(),dueBefore);
  assert.deepEqual(effectiveEvents(update.next.card_reviews,merged.id).map(e=>e.id),['evt-1']);
  const mergedPractice=update.next.cards.find(c=>c.id===practice.id);
  assert.equal(mergedPractice.back,'更新后的实践参考做法');
  assert.deepEqual(practiceOf(mergedPractice),practiceOf(practice));
  assert.equal(mergedPractice.practice.status,'done');assert.equal(mergedPractice.practice.answer,'我写的实践作答');
});

test('实践卡不进入FSRS队列，翻看答案不改变状态；进度与章节统计单独计算',()=>{
  const {state}=apply(file,empty);
  const deckCards=state.cards.filter(c=>c.deckId==='book-data-pm-notes');
  const q=queueFor(deckCards,state.events,'book-data-pm-notes',now,100);
  assert.equal(q.all.length,11);assert.ok(q.all.every(x=>!isPractice(x.card)));
  assert.equal(q.all.some(x=>x.card.id==='dpm-ch03-p01'),false);
  const practice=deckCards.find(c=>c.id==='dpm-ch03-p01');assert.equal(practiceOf(practice).status,'todo');
  const first=deckCards.find(c=>c.id==='dpm-ch03-u01');
  const events=[{id:'evt-1',cardId:first.id,deckId:first.deckId,rating:Rating.Good,wasNew:true,reviewedAt:'2026-12-19T10:05:00Z'}];
  const p0=deckProgress(deckCards,events,'book-data-pm-notes',later);
  assert.equal(p0.total,15);assert.equal(p0.learningTotal,11);assert.equal(p0.practiceTotal,4);assert.equal(p0.studied,1);assert.equal(p0.practiceDone,0);
  const doneCards=deckCards.map(c=>c.id===practice.id?{...c,practice:{status:'done',answer:'ok',updatedAt:now.toISOString()}}:c);
  const p1=deckProgress(doneCards,events,'book-data-pm-notes',later);
  assert.equal(p1.practiceDone,1);assert.equal(p1.percent,Math.round(2/15*100));
  const chapters=chapterSummary(doneCards,events,'book-data-pm-notes',later);
  assert.equal(chapters.length,1);assert.equal(chapters[0].practiceDone,1);assert.equal(chapters[0].studied,1);
  const stats=statsFor(doneCards,events,later);
  assert.equal(stats.due,0);
  // 即使实践卡误带评分事件也不进入队列/错题。
  const rogue=[{id:'evt-p',cardId:practice.id,deckId:practice.deckId,rating:Rating.Again,wasNew:true,reviewedAt:'2026-12-19T10:05:00Z'}];
  assert.equal(queueFor(deckCards,rogue,'book-data-pm-notes',later,100).all.length,11);
  assert.equal(wrongCards(deckCards,rogue).length,0);
});

test('错题强化只统计有效评分：撤销的评分不进入错题',()=>{
  const {state}=apply(file,empty);
  const first=state.cards.find(c=>c.id==='dpm-ch03-u01');
  const rate={id:'evt-a',cardId:first.id,deckId:first.deckId,rating:Rating.Again,wasNew:true,reviewedAt:'2026-12-19T10:05:00Z'};
  const undo={id:'evt-b',cardId:first.id,deckId:first.deckId,undoOf:'evt-a',reviewedAt:'2026-12-19T10:06:00Z'};
  assert.equal(wrongCards(state.cards,[rate]).length,1);
  assert.equal(wrongCards(state.cards,[rate,undo]).length,0);
  const hard={id:'evt-c',cardId:first.id,deckId:first.deckId,rating:Rating.Hard,wasNew:true,reviewedAt:'2026-12-19T10:07:00Z'};
  assert.equal(wrongCards(state.cards,[rate,undo,hard]).length,1);
  assert.equal(statsFor(state.cards,[rate,undo,hard],later).wrong[0].count,1);
});

test('导出卡册不含学习记录；备份包含复习事件/计划并可恢复到新账号',()=>{
  let {state}=apply(file,empty);
  const first=state.cards.find(c=>c.id==='dpm-ch03-u01');
  const practice=state.cards.find(c=>c.id==='dpm-ch03-p01');
  state.events=[{id:'evt-1',cardId:first.id,deckId:first.deckId,rating:Rating.Good,wasNew:true,reviewedAt:'2026-12-19T10:05:00Z'}];
  state.cards=state.cards.map(c=>c.id===first.id?{...c,note:'个人笔记'}:c.id===practice.id?{...c,practice:{status:'done',answer:'作答',updatedAt:'2026-12-19T09:00:00Z'}}:c);
  const deck=state.decks[0];
  const content=exportBookDocument(deck,state.cards,state.events,{includeRecords:false,now:later});
  assert.equal(content.backup,false);assert.equal(content.cards.length,15);assert.equal(content.reviews,undefined);
  assert.equal('note' in content.cards.find(c=>c.id===first.id),false);
  assert.equal('practice' in content.cards.find(c=>c.id===practice.id),false);
  const backup=exportBookDocument(deck,state.cards,state.events,{includeRecords:true,now:later});
  assert.equal(backup.backup,true);assert.equal(backup.reviews.length,1);assert.equal(backup.schedules.length,15);
  assert.equal(backup.cards.find(c=>c.id===practice.id).practice.answer,'作答');
  // 新账号恢复：15张新增 + 1条复习事件；计划与导出时一致
  const restored=planBookImport(normalizeImportDoc(structuredClone(backup)),empty,{strategy:'skip',now:later});
  assert.deepEqual(restored.counts,{added:15,updated:0,skipped:0,failed:0});
  assert.equal(restored.reviewsToRestore.length,1);
  const restoredFirst=restored.next.cards.find(c=>c.id===first.id);
  assert.equal(restoredFirst.note,'个人笔记');
  assert.equal(scheduleFor(restoredFirst,restored.next.card_reviews,later).due.getTime(),scheduleFor(first,state.events,later).due.getTime());
  // 已有账号重复导入备份：跳过卡片、不重复插入事件
  const again=planBookImport(normalizeImportDoc(structuredClone(backup)),{decks:restored.next.card_decks,cards:restored.next.cards,events:restored.next.card_reviews},{strategy:'skip',now:later});
  assert.equal(again.counts.skipped,15);assert.equal(again.reviewsToRestore.length,0);
  assert.equal(again.next.card_reviews.length,1);
});

test('第3章卡片逐条标注来源小节，书中观点整理与自编练习分开，不把自编清单混入书中观点',()=>{
  for(const card of file.cards){
    assert.match(card.source,/^3\.[1-4](\.\d)? /,'来源应以第3章小节编号和标题开头：'+card.id+' → '+card.source);
    assert.match(card.explanation,/^书中观点整理：/,'补充解释应标明书中观点整理：'+card.id);
    assert.match(card.example,/^【自编练习·非书中原文/,'业务案例/检查清单应标明自编非原文：'+card.id);
  }
  const p02=file.cards.find(c=>c.id==='dpm-ch03-p02');
  must(p02.explanation.includes('蓝色部分（指标定义、维度定义、表结构、特殊口径和其他诉求、输出方式）'),'表3-4-2蓝色部分应为5项PRD主体依据：'+p02.explanation);
  assert.equal(p02.explanation.includes('蓝色部分（背景'),false,'背景/业务目标/数据使用在表3-4-2为绿色，不应写成蓝色部分');
  const p03=file.cards.find(c=>c.id==='dpm-ch03-p03');
  assert.equal(p03.back.includes('可检查项：'),false,'自编检查项应放在 example，不混入书中原则');
  must(p03.example.includes('可检查项：')&&p03.example.includes('```sql'),'实践卡自编检查清单和 SQL 应在 example 中');
  const j04=file.cards.find(c=>c.id==='dpm-ch03-j04');
  must(j04.back.includes('没有专业数据运营角色时 48 小时反馈'),'共识2应区分是否有专业数据运营角色');
  assert.equal(j04.back.includes('资源不足时 48 小时反馈'),false);
});
function must(value,message){assert.ok(value,message);}
