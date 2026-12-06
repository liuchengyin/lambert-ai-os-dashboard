import {createEmptyCard,fsrs,Rating} from './vendor/ts-fsrs-5.4.1/index.mjs';

export const CARD_FORMAT_VERSION=1;
export const RATINGS=[['忘记',Rating.Again],['困难',Rating.Hard],['记得',Rating.Good],['熟练',Rating.Easy]];
const scheduler=fsrs({enable_fuzz:false});
const time=value=>new Date(value).getTime();
export const startOfDay=value=>Math.floor((time(value)+8*3600000)/86400000)*86400000-8*3600000;
const normKey=(deckId,front)=>String(deckId??'')+'\u0000'+String(front??'').trim().toLowerCase();
export const uuid=()=>crypto.randomUUID();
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
export function queueFor(cards,events,deckId,now=new Date(),newLimit=10){
  const today=startOfDay(now);
  const visible=cards.filter(c=>c.deckId===deckId);
  const studiedNew=new Set(visible.flatMap(c=>effectiveEvents(events,c.id)).filter(e=>e.wasNew&&time(e.reviewedAt)>=today).map(e=>e.cardId));
  const states=visible.map(card=>({card,...scheduleFor(card,events,now)}));
  const due=states.filter(x=>!x.isNew&&time(x.due)<=time(now)).sort((a,b)=>time(a.due)-time(b.due));
  const fresh=states.filter(x=>x.isNew&&!studiedNew.has(x.card.id)).slice(0,Math.max(0,newLimit-studiedNew.size));
  return {due,newCards:fresh,all:[...due,...fresh]};
}
export function statsFor(cards,events,now=new Date()){
  const today=startOfDay(now);
  const valid=cards.flatMap(c=>effectiveEvents(events,c.id));
  const todayEvents=valid.filter(e=>time(e.reviewedAt)>=today);
  return {newCount:todayEvents.filter(e=>e.wasNew).length,reviewCount:todayEvents.filter(e=>!e.wasNew).length,ratings:Object.fromEntries(RATINGS.map(([label,value])=>[label,todayEvents.filter(e=>e.rating===value).length])),due:cards.filter(c=>{const state=scheduleFor(c,events,now);return !state.isNew&&time(state.due)<=time(now)}).length,hard:cards.map(c=>({card:c,count:valid.filter(e=>e.cardId===c.id&&(e.rating===Rating.Again||e.rating===Rating.Hard)).length})).filter(x=>x.count>=2).sort((a,b)=>b.count-a.count)};
}
export function validateCard(input){
  if(!String(input.front||'').trim()||!String(input.back||'').trim())throw Error('正面和背面不能为空');
  return {...input,front:String(input.front).trim(),back:String(input.back).trim(),explanation:String(input.explanation||''),example:String(input.example||''),source:String(input.source||''),tags:Array.isArray(input.tags)?input.tags.map(x=>String(x).trim()).filter(Boolean):[],level:['记忆','理解','应用'].includes(input.level)?input.level:'记忆'};
}
export function parseCsv(text){
  const rows=[];let row=[],cell='',quoted=false;
  for(let i=0;i<text.length;i++){const ch=text[i];if(quoted){if(ch==='"'&&text[i+1]==='"'){cell+='"';i++;}else if(ch==='"')quoted=false;else cell+=ch;}
    else if(ch==='"')quoted=true;else if(ch===','){row.push(cell);cell='';}else if(ch==='\n'){row.push(cell.replace(/\r$/,''));rows.push(row);row=[];cell='';}else cell+=ch;}
  if(quoted)throw Error('CSV 引号未闭合');
  if(cell||row.length){row.push(cell);rows.push(row);}return rows;
}
export function csvCell(value){return '"'+String(value??'').replaceAll('"','""')+'"';}
export function importPreview(rows,existing){
  const keys=new Set(existing.filter(c=>c?.deckId&&c.front!=null).map(c=>normKey(c.deckId,c.front)));const valid=[],duplicates=[],errors=[];
  rows.forEach((raw,i)=>{try{const card=validateCard(raw);if(!card.deckId)throw Error('缺少卡组');const key=normKey(card.deckId,card.front);if(keys.has(key))duplicates.push({row:i+2,card});else{keys.add(key);valid.push({row:i+2,card});}}catch(error){errors.push({row:i+2,message:error.message});}});
  return {valid,duplicates,errors};
}
