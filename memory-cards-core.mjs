import {createEmptyCard,fsrs,Rating} from './vendor/ts-fsrs-5.4.1/index.mjs';

export const CARD_FORMAT_VERSION=2;
export const LEGACY_FORMAT_VERSION=1;
export const BOOK_FORMAT='lambert-memory-cards';
export const BOOK_TYPES=['理解卡','判断卡','实践卡','场景选择题'];
export const LEGACY_CARD_TYPE='记忆卡';
export const RATINGS=[['忘记',Rating.Again],['困难',Rating.Hard],['记得',Rating.Good],['熟练',Rating.Easy]];
const scheduler=fsrs({enable_fuzz:false});
const time=value=>new Date(value).getTime();
export const startOfDay=value=>Math.floor((time(value)+8*3600000)/86400000)*86400000-8*3600000;
const normKey=(deckId,front)=>String(deckId??'')+'\u0000'+String(front??'').trim().toLowerCase();
export const uuid=()=>crypto.randomUUID();
export const isPractice=card=>card?.type==='实践卡';
export const isQuizCard=card=>card?.type==='场景选择题';
export const practiceOf=card=>{
  const p=card?.practice;
  return {status:p?.status==='done'?'done':'todo',answer:typeof p?.answer==='string'?p.answer:'',updatedAt:typeof p?.updatedAt==='string'?p.updatedAt:''};
};
export const cardTypeLabel=card=>card?.type||LEGACY_CARD_TYPE;
export const orderedEvents=events=>[...events].sort((a,b)=>time(a.reviewedAt)-time(b.reviewedAt)||String(a.id).localeCompare(String(b.id)));
export function effectiveEvents(events,cardId){
  const own=events.filter(e=>e.cardId===cardId),ratings=new Map(own.filter(e=>!e.undoOf&&RATINGS.some(([,value])=>value===e.rating)).map(e=>[e.id,e]));
  const undone=new Set(own.filter(e=>e.undoOf&&ratings.has(e.undoOf)).map(e=>e.undoOf));
  return orderedEvents([...ratings.values()].filter(e=>!undone.has(e.id)));
}
export function scheduleFor(card,events,now=new Date()){
  const valid=effectiveEvents(events,card.id);
  let state=createEmptyCard(new Date(card.createdAt||now));
  for(const event of valid)state=scheduler.next(state,new Date(event.reviewedAt),event.rating).card;
  return {state,events:valid,due:valid.length?state.due:new Date(card.createdAt||now),isNew:valid.length===0};
}
export function intervals(card,events,now=new Date()){
  const state=scheduleFor(card,events,now).state;
  const preview=scheduler.repeat(state,now);
  return RATINGS.map(([label,rating])=>({label,rating,due:preview[rating].card.due,interval:Math.max(0,time(preview[rating].card.due)-time(now))}));
}
export function queueFor(cards,events,deckId,now=new Date(),newLimit=10,chapter=null){
  const today=startOfDay(now);
  // Practice cards use explicit 待练习/已完成 status and never enter the FSRS queue.
  const deckCards=cards.filter(c=>c.deckId===deckId&&!isPractice(c));
  const studiedNew=new Set(deckCards.flatMap(c=>effectiveEvents(events,c.id)).filter(e=>e.wasNew&&time(e.reviewedAt)>=today).map(e=>e.cardId));
  const visible=chapter?deckCards.filter(c=>(String(c.chapter||'').trim()||'未分章')===chapter):deckCards;
  const states=visible.map(card=>({card,...scheduleFor(card,events,now)}));
  const due=states.filter(x=>!x.isNew&&time(x.due)<=time(now)).sort((a,b)=>time(a.due)-time(b.due));
  const fresh=states.filter(x=>x.isNew&&!studiedNew.has(x.card.id)).slice(0,Math.max(0,newLimit-studiedNew.size));
  return {due,newCards:fresh,all:[...due,...fresh]};
}
export function wrongCards(cards,events){
  return cards.filter(c=>!isPractice(c)).map(card=>{
    const valid=effectiveEvents(events,card.id);
    const wrong=valid.filter(e=>e.rating===Rating.Again||e.rating===Rating.Hard);
    return {card,count:wrong.length,lastWrong:wrong.at(-1)?.reviewedAt||''};
  }).filter(x=>x.count>0).sort((a,b)=>b.count-a.count||time(b.lastWrong)-time(a.lastWrong));
}
export function statsFor(cards,events,now=new Date()){
  const today=startOfDay(now);
  const learning=cards.filter(c=>!isPractice(c));
  const valid=learning.flatMap(c=>effectiveEvents(events,c.id));
  const todayEvents=valid.filter(e=>time(e.reviewedAt)>=today);
  const wrong=wrongCards(cards,events);
  return {newCount:todayEvents.filter(e=>e.wasNew).length,reviewCount:todayEvents.filter(e=>!e.wasNew).length,ratings:Object.fromEntries(RATINGS.map(([label,value])=>[label,todayEvents.filter(e=>e.rating===value).length])),due:learning.filter(c=>{const state=scheduleFor(c,events,now);return !state.isNew&&time(state.due)<=time(now)}).length,hard:wrong.filter(x=>x.count>=2),wrong};
}
export function deckProgress(cards,events,deckId,now=new Date()){
  const own=cards.filter(c=>c.deckId===deckId),learning=own.filter(c=>!isPractice(c)),practice=own.filter(isPractice);
  const studied=learning.filter(c=>!scheduleFor(c,events,now).isNew).length;
  const practiceDone=practice.filter(c=>practiceOf(c).status==='done').length;
  const due=learning.filter(c=>{const s=scheduleFor(c,events,now);return !s.isNew&&time(s.due)<=time(now)}).length;
  return {total:own.length,learningTotal:learning.length,practiceTotal:practice.length,studied,fresh:learning.length-studied,due,practiceDone,percent:own.length?Math.round((studied+practiceDone)/own.length*100):0};
}
export function chapterSummary(cards,events,deckId,now=new Date()){
  const map=new Map();
  for(const card of cards.filter(c=>c.deckId===deckId)){
    const chapter=String(card.chapter||'').trim()||'未分章';
    if(!map.has(chapter))map.set(chapter,{chapter,total:0,learning:0,practice:0,studied:0,practiceDone:0,due:0,wrong:0,types:Object.fromEntries(BOOK_TYPES.map(t=>[t,0]))});
    const row=map.get(chapter);row.total++;
    const type=cardTypeLabel(card);if(BOOK_TYPES.includes(type))row.types[type]++;
    if(isPractice(card)){row.practice++;if(practiceOf(card).status==='done')row.practiceDone++;}
    else{row.learning++;const s=scheduleFor(card,events,now);if(!s.isNew){row.studied++;if(time(s.due)<=time(now))row.due++;}const w=effectiveEvents(events,card.id).filter(e=>e.rating===Rating.Again||e.rating===Rating.Hard).length;if(w)row.wrong++;}
  }
  return [...map.values()];
}

export function validateCard(input){
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('卡片格式错误');
  if(!String(input.front||'').trim()||!String(input.back||'').trim())throw Error('正面和背面不能为空');
  const type=String(input.type||'').trim();
  return {...input,front:String(input.front).trim(),back:String(input.back).trim(),explanation:String(input.explanation||''),example:String(input.example||''),source:String(input.source||''),tags:Array.isArray(input.tags)?input.tags.map(x=>String(x).trim()).filter(Boolean):[],level:['记忆','理解','应用'].includes(input.level)?input.level:(type==='理解卡'?'理解':type==='判断卡'||type==='实践卡'?'应用':'记忆'),...(type?{type}:{}),...(input.chapter!==undefined?{chapter:String(input.chapter||'').trim()}:{}),...(input.note!==undefined?{note:String(input.note||'')}:{})};
}
const fieldError=(field,message)=>{const error=Error(message);error.field=field;return error;};
export function validateBookCard(input){
  if(!input||typeof input!=='object'||Array.isArray(input))throw fieldError('card','卡片必须是对象');
  const id=String(input.id||'').trim();
  if(!id)throw fieldError('id','缺少唯一 ID');
  if(id.length>120||/[\u0000-\u001f]/.test(id))throw fieldError('id','唯一 ID 格式错误（1–120 字符）');
  const type=String(input.type||'').trim();
  if(!BOOK_TYPES.includes(type))throw fieldError('type','类型必须是理解卡、判断卡、实践卡或场景选择题');
  const chapter=String(input.chapter||'').trim();
  if(!chapter)throw fieldError('chapter','缺少章节');
  const front=String(input.front||'').trim();
  if(!front)throw fieldError('front','缺少正面问题');
  const back=String(input.back||'').trim();
  if(!back)throw fieldError('back','缺少背面答案');
  const explanation=String(input.explanation||'').trim();
  if(!explanation)throw fieldError('explanation','缺少补充解释');
  const source=String(input.source||'').trim();
  if(!source)throw fieldError('source','缺少来源小节');
  const tags=(Array.isArray(input.tags)?input.tags:String(input.tags??'').split(/[,，|]/)).map(x=>String(x).trim()).filter(Boolean);
  const uniqueTags=[...new Set(tags)];
  if(!uniqueTags.length)throw fieldError('tags','至少需要 1 个标签');
  if(chapter.length>120)throw fieldError('chapter','章节名称过长');
  if(front.length>4000||back.length>12000||explanation.length>12000||source.length>300)throw fieldError('length','字段内容过长');
  const {options:rawOptions,answer:rawAnswer,...rest}=input;
  let quizFields={};
  if(type==='场景选择题'){
    const options=(Array.isArray(rawOptions)?rawOptions:[]).map(x=>String(x??'').trim());
    if(options.length<2||options.length>6)throw fieldError('options','场景选择题需要 2–6 个选项');
    if(options.some(x=>!x))throw fieldError('options','选项内容不能为空');
    const answer=typeof rawAnswer==='number'?rawAnswer:Number(String(rawAnswer??'').trim());
    if(!Number.isInteger(answer)||answer<0||answer>=options.length)throw fieldError('answer','正确选项序号超出范围');
    if(options.length>6||options.some(x=>x.length>1000))throw fieldError('length','选项内容过长');
    quizFields={options,answer};
  }
  return {...rest,...quizFields,id,type,chapter,front,back,explanation,example:String(input.example||''),source,tags:uniqueTags,level:['记忆','理解','应用'].includes(input.level)?input.level:(type==='理解卡'?'理解':'应用'),note:typeof input.note==='string'?input.note:''};
}
export function parseCsv(text){
  const rows=[];let row=[],cell='',quoted=false;
  for(let i=0;i<text.length;i++){const ch=text[i];if(quoted){if(ch==='"'&&text[i+1]==='"'){cell+='"';i++;}else if(ch==='"')quoted=false;else cell+=ch;}
    else if(ch==='"')quoted=true;else if(ch===','){row.push(cell);cell='';}else if(ch==='\n'){row.push(cell.replace(/\r$/,''));rows.push(row);row=[];cell='';}else cell+=ch;}
  if(quoted)throw Error('CSV 引号未闭合');
  if(cell||row.length){row.push(cell);rows.push(row);}return rows;
}
export function csvCell(value){return '"'+String(value??'').replaceAll('"','""')+'"';}
export const CSV_HEADERS=['deck','id','chapter','type','front','back','explanation','example','source','tags','level','phonetic'];
export function cardsToCsv(deck,cards){
  const rows=cards.filter(c=>!deck||c.deckId===deck.id).map(c=>({deck:deck?.name||'',...c,tags:(c.tags||[]).join('|')}));
  return [CSV_HEADERS.join(','),...rows.map(c=>CSV_HEADERS.map(k=>csvCell(c[k]??'')).join(','))].join('\r\n');
}
export function importPreview(rows,existing){
  const keys=new Set(existing.filter(c=>c?.deckId&&c.front!=null).map(c=>normKey(c.deckId,c.front)));const valid=[],duplicates=[],errors=[];
  rows.forEach((raw,i)=>{try{const card=validateCard(raw);if(!card.deckId)throw Error('缺少卡组');const key=normKey(card.deckId,card.front);if(keys.has(key))duplicates.push({row:i+2,card});else{keys.add(key);valid.push({row:i+2,card});}}catch(error){errors.push({row:i+2,message:error.message});}});
  return {valid,duplicates,errors};
}

export function normalizeImportDoc(doc){
  if(!doc||typeof doc!=='object'||Array.isArray(doc))throw Error('JSON 内容格式错误');
  if(![BOOK_FORMAT,'lambert-book-cards'].includes(doc.format))throw Error('JSON 格式不支持（需要 lambert-memory-cards v1/v2）');
  const version=Number(doc.version);
  if(version===LEGACY_FORMAT_VERSION){
    if(!Array.isArray(doc.cards))throw Error('JSON 缺少 cards 数组');
    return {kind:'legacy',backup:doc};
  }
  if(version!==2)throw Error('JSON 版本不支持（仅支持 v1 与 v2）');
  if(!Array.isArray(doc.cards))throw Error('JSON 缺少 cards 数组');
  if(doc.reviews!=null&&!Array.isArray(doc.reviews))throw Error('JSON 复习记录必须是数组');
  const deckInput=doc.deck||(Array.isArray(doc.decks)?doc.decks[0]:null);
  if(!deckInput||typeof deckInput!=='object')throw Error('JSON 缺少卡册信息 deck');
  const name=String(deckInput.name||'').trim();
  if(!name)throw Error('卡册名称不能为空');
  const deck={...deckInput,id:String(deckInput.id||'').trim()||undefined,name,category:String(deckInput.category||'书籍学习').trim()||'书籍学习'};
  return {kind:'book',deck,cards:doc.cards,reviews:doc.reviews||[],schedules:Array.isArray(doc.schedules)?doc.schedules:[],backup:!!doc.backup};
}
const contentFields=['deckId','chapter','type','front','back','explanation','example','source','tags','level','code','options','answer'];
const contentOf=card=>Object.fromEntries(contentFields.map(key=>[key,card[key]]));
const sameContent=(a,b)=>JSON.stringify(contentOf(a))===JSON.stringify(contentOf(b));
function mergeUpdatedCard(oldCard,newCard,deckId,nowIso){
  const updated={...oldCard,id:oldCard.id,deckId,createdAt:oldCard.createdAt||nowIso,updatedAt:nowIso};
  for(const key of contentFields){if(key!=='deckId')updated[key]=newCard[key];}
  // Personal note and practice state are learning records: content updates never erase them.
  updated.note=typeof oldCard.note==='string'?oldCard.note:'';
  if(oldCard.practice)updated.practice=oldCard.practice;else delete updated.practice;
  return updated;
}
function newBookCard(card,deckId,nowIso){
  return {...card,deckId,createdAt:card.createdAt||nowIso,updatedAt:nowIso,note:typeof card.note==='string'?card.note:'',...(card.practice?{practice:practiceOf(card)}:{})};
}
function restoreReviews(reviews,cardDeckMap,existingEventIds){
  const add=[],seen=new Set(existingEventIds),errors=[];
  for(const event of reviews){
    const valid=event&&typeof event.id==='string'&&event.id&&typeof event.cardId==='string'&&event.cardId&&Number.isFinite(new Date(event.reviewedAt).getTime())&&(event.undoOf||RATINGS.some(([,rating])=>rating===event.rating));
    if(!valid){errors.push('JSON 复习事件格式错误');continue;}
    if(seen.has(event.id))continue; // already restored or already on this account
    if(!cardDeckMap.has(event.cardId))continue; // orphan event for a card not present
    if(event.undoOf&&!seen.has(event.undoOf)){errors.push('JSON 撤销事件缺少目标评分');continue;}
    seen.add(event.id);
    add.push({...event,deckId:cardDeckMap.get(event.cardId)});
  }
  return {events:add,errors};
}
export function planBookImport(fileDoc,existing,{strategy='skip',now=new Date()}={}){
  if(strategy!=='skip'&&strategy!=='update')throw Error('重复处理方式只支持跳过或更新');
  if(fileDoc.kind!=='book')throw Error('不是书籍卡册 v2 格式');
  const decks=existing.decks||[],cards=existing.cards||[],events=existing.events||[];
  const docDeck=fileDoc.deck;
  const foundDeck=decks.find(d=>docDeck.id&&d.id===docDeck.id)||decks.find(d=>String(d.name).trim()===docDeck.name);
  const targetDeckId=foundDeck?.id||docDeck.id||uuid();
  const nowIso=now.toISOString();
  const meta={name:docDeck.name,category:docDeck.category||foundDeck?.category||'书籍学习'};
  for(const key of ['book','author','publisher'])if(docDeck[key]!==undefined)meta[key]=docDeck[key];
  let deck,deckChanged=false;
  if(!foundDeck){deck={...meta,id:targetDeckId,createdAt:nowIso,updatedAt:nowIso};deckChanged=true;}
  else{
    deckChanged=['name','category','book','author','publisher'].some(key=>JSON.stringify(foundDeck[key]??null)!==JSON.stringify(meta[key]??null));
    deck=deckChanged?{...foundDeck,...meta,updatedAt:nowIso}:foundDeck;
  }
  const errors=[],normalized=[],rawIds=new Set();
  fileDoc.cards.forEach((raw,index)=>{
    try{
      if(!raw||typeof raw!=='object'||Array.isArray(raw))throw fieldError('card','卡片必须是对象');
      const rawId=String(raw.id||'').trim();
      if(rawId&&rawIds.has(rawId))throw fieldError('id',`文件内 ID 重复：${rawId}`);
      if(rawId)rawIds.add(rawId);
      normalized.push(validateBookCard({...raw,deckId:targetDeckId}));
    }catch(error){errors.push({row:index+1,id:raw?.id?String(raw.id):'',field:error.field||'',message:error.message});}
  });
  const existingById=new Map(cards.map(card=>[card.id,card]));
  const createCards=[],updateCards=[],skipped=[],duplicates=[];
  for(const card of normalized){
    const old=existingById.get(card.id);
    if(!old){createCards.push(newBookCard(card,targetDeckId,nowIso));continue;}
    duplicates.push(card.id);
    const merged=mergeUpdatedCard(old,card,targetDeckId,nowIso);
    if(!sameContent(old,merged)){
      if(strategy==='update')updateCards.push(merged);else skipped.push({id:card.id,reason:'exists'});
    }else if(strategy==='update'&&old.deckId!==targetDeckId)updateCards.push(merged);
    else skipped.push({id:card.id,reason:'unchanged'});
  }
  const findUpdated=id=>updateCards.find(c=>c.id===id);
  const nextCards=[...cards.map(c=>findUpdated(c.id)||c),...createCards];
  const cardDeckMap=new Map(nextCards.map(c=>[c.id,c.deckId]));
  const reviewResult=restoreReviews(fileDoc.reviews||[],cardDeckMap,new Set(events.map(e=>e.id)));
  if(reviewResult.errors.length)throw Error([...new Set(reviewResult.errors)].join('；'));
  const chapters=[],chapterMap=new Map();
  for(const card of normalized){
    const key=String(card.chapter||'').trim()||'未分章';
    if(!chapterMap.has(key)){const row={chapter:key,count:0,...Object.fromEntries(BOOK_TYPES.map(t=>[t,0]))};chapterMap.set(key,row);chapters.push(row);}
    const row=chapterMap.get(key);row.count++;row[card.type]++;
  }
  const typeCounts=Object.fromEntries(BOOK_TYPES.map(t=>[t,normalized.filter(c=>c.type===t).length]));
  const nextDecks=foundDeck?(deckChanged?decks.map(d=>d.id===targetDeckId?deck:d):decks):[...decks,deck];
  return {
    deck,foundDeck,deckChanged,targetDeckId,chapters,typeCounts,duplicates,
    samples:normalized.slice(0,3).map(c=>({id:c.id,type:c.type,chapter:c.chapter,front:c.front})),
    total:fileDoc.cards.length,errors,createCards,updateCards,skipped,
    reviewsToRestore:reviewResult.events,
    counts:{added:createCards.length,updated:updateCards.length,skipped:skipped.length,failed:errors.length},
    existingDuplicates:duplicates.length,identicalDuplicates:skipped.filter(s=>s.reason==='unchanged').length,
    next:{card_decks:nextDecks,cards:nextCards,card_reviews:[...events,...reviewResult.events]}
  };
}
export function exportBookDocument(deck,cards,events,{includeRecords=false,now=new Date()}={}){
  const own=cards.filter(c=>c.deckId===deck.id);
  const exportedCards=own.map(card=>{if(includeRecords)return structuredClone(card);const {note,practice,...content}=card;return structuredClone(content);});
  const doc={format:BOOK_FORMAT,version:CARD_FORMAT_VERSION,kind:'book-deck',exportedAt:now.toISOString(),backup:!!includeRecords,deck:{id:deck.id,name:deck.name,category:deck.category||'书籍学习',...(deck.book?{book:deck.book}:{}),...(deck.author?{author:deck.author}:{}),...(deck.publisher?{publisher:deck.publisher}:{})},cards:exportedCards};
  if(includeRecords){
    doc.reviews=structuredClone(events.filter(e=>own.some(c=>c.id===e.cardId)));
    doc.schedules=own.map(card=>({cardId:card.id,...scheduleFor(card,events,now)}));
  }
  return doc;
}
