import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Rating} from '../vendor/ts-fsrs-5.4.1/index.mjs';
import {normalizeImportDoc,planBookImport,queueFor,statsFor,deckProgress,chapterSummary,wrongCards,scheduleFor,exportBookDocument,validateBookCard,isQuizCard,isPractice,BOOK_TYPES} from '../memory-cards-core.mjs';

const doc=JSON.parse(await readFile(new URL('../book-cards/data-sys-knowledge-http.json',import.meta.url),'utf8'));
const now=new Date('2026-12-21T06:00:00Z');
const later=new Date('2026-12-21T06:15:00Z');
const empty={decks:[],cards:[],events:[]};
const apply=(source,existing,strategy='skip')=>{const plan=planBookImport(normalizeImportDoc(structuredClone(source)),existing,{strategy,now});return {plan,state:{decks:plan.next.card_decks,cards:plan.next.cards,events:plan.next.card_reviews}};};
const expectedCodes=['200','201','204','301','302','304','400','401','403','404','405','408','409','429','500','502','503','504'];

test('HTTP 状态码专题文件：18 个状态码 + 18 道场景选择题，字段完整且唯一 ID',()=>{
  assert.equal(doc.format,'lambert-memory-cards');
  assert.equal(doc.version,2);
  assert.equal(doc.deck.name,'系统知识');
  assert.equal(doc.deck.category,'系统知识');
  assert.equal(doc.cards.length,36);
  assert.equal(new Set(doc.cards.map(card=>card.id)).size,36);
  const status=doc.cards.filter(card=>card.type==='理解卡');
  const quiz=doc.cards.filter(card=>isQuizCard(card));
  assert.equal(status.length,18);
  assert.equal(quiz.length,18);
  assert.deepEqual(status.map(card=>card.code).sort(),[...expectedCodes].sort());
  assert.ok(doc.cards.every(card=>card.chapter==='HTTP 状态码'));
  for(const card of status){
    assert.equal(card.front,`HTTP ${card.code}\n含义是什么？优先检查什么？`);
    for(const label of ['标准名称','通俗解释','业务场景','排查方向','边界提醒'])assert.ok(card.back.includes(label+'：'),card.id+' 缺少 '+label);
    assert.ok(card.back.includes('状态码只能提供排查方向，不能据此直接断定唯一故障原因。'),card.id+' 缺少边界提醒');
    assert.ok(card.explanation.length>10,card.id+' 缺少易混点');
    assert.ok(card.source&&card.tags.includes('HTTP 状态码'));
  }
});

test('场景选择题：三个重点对比各 6 题，选项/正确答案/解析与边界提醒一致',()=>{
  const quiz=doc.cards.filter(isQuizCard);
  const groups={};
  for(const card of quiz){
    assert.ok(Array.isArray(card.options)&&card.options.length===4,card.id+' 应有 4 个选项');
    assert.equal(new Set(card.options).size,4,card.id+' 选项不应重复');
    assert.ok(Number.isInteger(card.answer)&&card.answer>=0&&card.answer<card.options.length,card.id+' 答案序号越界');
    assert.ok(card.back.startsWith('正确答案：'+'ABCD'[card.answer]+'\n'),card.id+' 背面正确答案应与 answer 一致');
    assert.ok(card.back.includes('解析：')&&card.back.includes('边界提醒：'),card.id+' 背面缺解析或边界提醒');
    assert.ok(card.explanation.length>15,card.id+' 缺干扰项辨析');
    const pair=card.tags.find(tag=>tag.startsWith('对比训练-'));
    assert.ok(pair,card.id+' 缺少对比训练标签');
    groups[pair]=(groups[pair]||0)+1;
  }
  assert.deepEqual(groups,{'对比训练-200与业务码':6,'对比训练-401与403':6,'对比训练-502与504':6});
  const pair200=quiz.filter(card=>card.tags.includes('对比训练-200与业务码'));
  assert.ok(pair200.every(card=>JSON.stringify([card.front,card.options]).includes('200')||JSON.stringify([card.front,card.options]).includes('HTTP')),'200 与业务码题组应围绕 HTTP 200 场景');
  assert.ok(pair200.filter(card=>JSON.stringify([card.front,card.options,card.back,card.explanation]).includes('业务码')).length>=4,'200 与业务码题组应反复训练业务码判断');
  for(const card of quiz.filter(card=>card.tags.includes('对比训练-401与403'))){
    assert.ok(card.front.includes('401')||card.front.includes('403'),card.id+' 场景应出现 401 或 403');
  }
  for(const card of quiz.filter(card=>card.tags.includes('对比训练-502与504'))){
    assert.ok(card.front.includes('502')||card.front.includes('504'),card.id+' 场景应出现 502 或 504');
  }
});

test('导入空账号：新建“系统知识”卡组，36 张进入学习队列，18 张场景题不是实践卡',()=>{
  assert.deepEqual(BOOK_TYPES,['理解卡','判断卡','实践卡','场景选择题']);
  const {plan,state}=apply(doc,empty);
  assert.equal(plan.errors.length,0);
  assert.deepEqual(plan.counts,{added:36,updated:0,skipped:0,failed:0});
  assert.equal(plan.targetDeckId,'sys-knowledge');
  assert.ok(!plan.foundDeck);
  assert.equal(plan.deck.name,'系统知识');
  assert.equal(plan.deck.category,'系统知识');
  assert.equal(plan.chapters.length,1);
  assert.equal(plan.chapters[0].chapter,'HTTP 状态码');
  assert.equal(plan.chapters[0].count,36);
  assert.equal(plan.chapters[0]['理解卡'],18);
  assert.equal(plan.chapters[0]['场景选择题'],18);
  const deckCards=state.cards.filter(card=>card.deckId==='sys-knowledge');
  assert.equal(deckCards.length,36);
  assert.equal(deckCards.filter(isQuizCard).length,18);
  assert.equal(deckCards.filter(isPractice).length,0);
  const q=queueFor(deckCards,state.events,'sys-knowledge',now,100);
  assert.equal(q.newCards.length,36);
  assert.equal(q.all.length,36);
  const progress=deckProgress(deckCards,state.events,'sys-knowledge',now);
  assert.equal(progress.total,36);
  assert.equal(progress.learningTotal,36);
  assert.equal(progress.practiceTotal,0);
  const chapters=chapterSummary(deckCards,state.events,'sys-knowledge',now);
  assert.equal(chapters[0].types['理解卡'],18);
  assert.equal(chapters[0].types['场景选择题'],18);
});

test('合并到已有“系统知识”卡组：保留原卡片与复习记录，重复导入跳过',()=>{
  const existingDeck={id:'my-sys',name:'系统知识',category:'系统知识',createdAt:'2026-12-01T00:00:00Z',updatedAt:'2026-12-01T00:00:00Z'};
  const existingCard={id:'my-own-1',deckId:'my-sys',type:'理解卡',chapter:'其他专题',front:'旧卡片',back:'旧答案',explanation:'旧解释',source:'内部',tags:['其他'],createdAt:'2026-12-01T00:00:00Z',updatedAt:'2026-12-01T00:00:00Z'};
  const existingEvent={id:'evt-own-1',cardId:'my-own-1',deckId:'my-sys',rating:Rating.Good,wasNew:true,reviewedAt:'2026-12-02T00:00:00Z'};
  const existing={decks:[existingDeck],cards:[existingCard],events:[existingEvent]};
  const {plan,state}=apply(doc,existing);
  assert.ok(plan.foundDeck);
  assert.equal(plan.deckChanged,false);
  assert.equal(plan.targetDeckId,'my-sys');
  assert.equal(plan.counts.added,36);
  assert.equal(state.decks.length,1);
  assert.equal(state.cards.length,37);
  assert.ok(state.cards.every(card=>card.deckId==='my-sys'));
  assert.deepEqual(state.cards.find(card=>card.id==='my-own-1'),existingCard);
  assert.deepEqual(state.events,existing.events);
  const again=planBookImport(normalizeImportDoc(structuredClone(doc)),state,{strategy:'skip',now});
  assert.deepEqual(again.counts,{added:0,updated:0,skipped:36,failed:0});
  assert.equal(again.next.cards.length,37);
});

test('场景选择题答错进入错题强化与到期队列，撤销后移出；答对正常排期',()=>{
  const {state}=apply(doc,empty);
  const deckCards=state.cards.filter(card=>card.deckId==='sys-knowledge');
  const wrong=deckCards.find(card=>card.id==='sys-http-q01');
  const right=deckCards.find(card=>card.id==='sys-http-q07');
  const wrongEvent={id:'evt-wrong',cardId:wrong.id,deckId:wrong.deckId,rating:Rating.Again,wasNew:true,reviewedAt:'2026-12-21T06:10:00Z'};
  const rightEvent={id:'evt-right',cardId:right.id,deckId:right.deckId,rating:Rating.Good,wasNew:true,reviewedAt:'2026-12-21T06:10:00Z'};
  const events=[wrongEvent,rightEvent];
  const wrongList=wrongCards(deckCards,events);
  assert.deepEqual(wrongList.map(item=>item.card.id),['sys-http-q01']);
  assert.equal(wrongList[0].count,1);
  const stats=statsFor(deckCards,events,later);
  assert.equal(stats.hard.length,0);
  assert.equal(stats.wrong.length,1);
  const q=queueFor(deckCards,events,'sys-knowledge',later,100);
  assert.ok(q.due.some(item=>item.card.id==='sys-http-q01'),'答错的题到期后应进入复习队列');
  assert.equal(q.due.some(item=>item.card.id==='sys-http-q07'),false,'答对后按 Good 排期，未到期不应出现');
  const undo={id:'evt-undo',cardId:wrong.id,deckId:wrong.deckId,undoOf:'evt-wrong',reviewedAt:'2026-12-21T06:11:00Z'};
  assert.equal(wrongCards(deckCards,[wrongEvent,rightEvent,undo]).some(item=>item.card.id==='sys-http-q01'),false);
  const dueBefore=scheduleFor(right,[rightEvent],later).due.getTime();
  assert.ok(dueBefore>later.getTime());
});

test('更新导入保留复习记录与笔记，并保留状态码与场景题字段',()=>{
  let {state}=apply(doc,empty);
  const first=state.cards.find(card=>card.id==='sys-http-401');
  const quiz=state.cards.find(card=>card.id==='sys-http-q01');
  state.events=[{id:'evt-401',cardId:first.id,deckId:first.deckId,rating:Rating.Good,wasNew:true,reviewedAt:'2026-12-21T06:05:00Z'}];
  state.cards=state.cards.map(card=>card.id===first.id?{...card,note:'个人笔记：401 先查登录态'}:card);
  const updated=structuredClone(doc);
  updated.cards.find(card=>card.id==='sys-http-401').back=updated.cards.find(card=>card.id==='sys-http-401').back.replace('先重新认证而不是原样重试','先重新认证，不要原样重试');
  updated.cards.find(card=>card.id===quiz.id).options[0]='更新后的干扰项';
  const plan=planBookImport(normalizeImportDoc(updated),state,{strategy:'update',now});
  assert.equal(plan.counts.updated,2);
  assert.equal(plan.counts.skipped,34);
  const merged=plan.next.cards.find(card=>card.id==='sys-http-401');
  assert.equal(merged.note,'个人笔记：401 先查登录态');
  assert.equal(merged.code,'401');
  assert.ok(merged.back.includes('先重新认证，不要原样重试'));
  assert.equal(plan.next.card_reviews.length,1);
  assert.equal(scheduleFor(merged,plan.next.card_reviews,later).isNew,false);
  const mergedQuiz=plan.next.cards.find(card=>card.id===quiz.id);
  assert.equal(mergedQuiz.options[0],'更新后的干扰项');
  assert.equal(mergedQuiz.answer,quiz.answer);
  assert.equal(isQuizCard(mergedQuiz),true);
});

test('场景选择题校验：选项数量、空选项与答案序号错误会被定位；非选择题不保留选项字段',()=>{
  const base={id:'q-x',type:'场景选择题',chapter:'HTTP 状态码',front:'场景',back:'正确答案：A\n解析：x\n边界提醒：y',explanation:'辨析',source:'自编',tags:['HTTP 状态码'],options:['A','B'],answer:0};
  assert.equal(validateBookCard({...base}).options.length,2);
  assert.throws(()=>validateBookCard({...base,options:['只有一个']}),/2–6/);
  assert.throws(()=>validateBookCard({...base,options:['A',' ']}),/选项内容不能为空/);
  assert.throws(()=>validateBookCard({...base,answer:2}),/正确选项序号/);
  assert.throws(()=>validateBookCard({...base,answer:-1}),/正确选项序号/);
  const plain=validateBookCard({...base,type:'理解卡'});
  assert.equal('options' in plain,false);
  assert.equal('answer' in plain,false);
});

test('导出与备份：场景题选项和状态码字段随卡册导出，备份可恢复到新账号',()=>{
  let {state}=apply(doc,empty);
  const deck=state.decks[0];
  const first=state.cards.find(card=>card.id==='sys-http-200');
  const quiz=state.cards.find(card=>card.id==='sys-http-q13');
  state.events=[{id:'evt-200',cardId:first.id,deckId:deck.id,rating:Rating.Again,wasNew:true,reviewedAt:'2026-12-21T06:05:00Z'}];
  const content=exportBookDocument(deck,state.cards,state.events,{includeRecords:false,now:later});
  assert.equal(content.cards.length,36);
  assert.equal(content.reviews,undefined);
  assert.equal(content.cards.find(card=>card.id==='sys-http-200').code,'200');
  assert.deepEqual(content.cards.find(card=>card.id===quiz.id).options,quiz.options);
  assert.equal(content.cards.find(card=>card.id===quiz.id).answer,quiz.answer);
  const backup=exportBookDocument(deck,state.cards,state.events,{includeRecords:true,now:later});
  assert.equal(backup.reviews.length,1);
  assert.equal(backup.schedules.length,36);
  const restored=planBookImport(normalizeImportDoc(structuredClone(backup)),empty,{strategy:'skip',now:later});
  assert.deepEqual(restored.counts,{added:36,updated:0,skipped:0,failed:0});
  assert.equal(restored.reviewsToRestore.length,1);
  const restoredQuiz=restored.next.cards.find(card=>card.id===quiz.id);
  assert.deepEqual(restoredQuiz.options,quiz.options);
  assert.equal(restoredQuiz.answer,quiz.answer);
  assert.equal(scheduleFor(restored.next.cards.find(card=>card.id===first.id),restored.next.card_reviews,later).due.getTime(),scheduleFor(first,state.events,later).due.getTime());
});
