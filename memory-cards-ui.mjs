import {CARD_FORMAT_VERSION,RATINGS,uuid,startOfDay,effectiveEvents,scheduleFor,intervals,queueFor,statsFor,validateCard,parseCsv,csvCell,importPreview} from './memory-cards-core.mjs';

const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
const action=(text,fn,cls='')=>{const el=make('button',text,cls);el.type='button';el.onclick=fn;return el;};
const field=(label,value='',multi=false)=>{const wrap=make('label',label,'mc-field');const el=make(multi?'textarea':'input');el.value=value;wrap.append(el);return [wrap,el];};
const stamp=()=>new Date().toISOString();
const fmt=value=>new Date(value).toLocaleString('zh-CN');
const intervalText=ms=>ms<60000?'立即':ms<3600000?Math.max(1,Math.round(ms/60000))+' 分钟':ms<86400000?Math.round(ms/3600000)+' 小时':Math.round(ms/86400000)+' 天';
const download=(name,content,type)=>{const url=URL.createObjectURL(new Blob([content],{type}));const a=make('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
const csvHeaders=['deck','front','back','explanation','example','source','tags','level','phonetic'];
const csvOf=rows=>[csvHeaders.join(','),...rows.map(c=>csvHeaders.map(k=>csvCell(c[k]??'')).join(','))].join('\r\n');
const placeholder='英语、SQL、履约知识、国际物流关务、系统知识、面试准备';

export function mountMemoryCards(root){
  let page='shelf',selected='',answer=false,search='',tag='',current=null,last=null,locked=false,notice='',preview=null;
  let studyChrome=null,studyStartedAt=null,syncText='';
  const resumeKey=()=>`memory_study_resume_v1:${window.LambertData?.active||'guest'}`;
  function saveStudySession(){try{sessionStorage.setItem(resumeKey(),JSON.stringify({deckId:selected,startedAt:studyStartedAt}))}catch{}}
  function clearStudySession(){try{sessionStorage.removeItem(resumeKey())}catch{}studyStartedAt=null;}
  function startStudy(deckId){selected=deckId;page='study';answer=false;current=null;last=null;studyStartedAt=stamp();saveStudySession();render();window.scrollTo(0,0);}
  function updateSidebarToggle(collapsed){const toggle=document.getElementById('s1SidebarToggle');if(!toggle)return;toggle.setAttribute('aria-expanded',String(!collapsed));toggle.setAttribute('aria-label',collapsed?'展开左侧菜单栏':'收起左侧菜单栏');toggle.title=collapsed?'展开左侧菜单栏':'收起左侧菜单栏';toggle.textContent=collapsed?'>':'<';}
  function enterStudyChrome(){if(studyChrome===null)studyChrome=document.body.classList.contains('s1-sidebar-collapsed');document.body.classList.add('mc-study-mode','s1-sidebar-collapsed');root.classList.add('mc-study-view');document.querySelector('.shell>aside')?.classList.remove('s1-mobile-open');updateSidebarToggle(true);}
  function leaveStudyChrome(){if(studyChrome!==null){document.body.classList.toggle('s1-sidebar-collapsed',studyChrome);updateSidebarToggle(studyChrome);studyChrome=null;}document.body.classList.remove('mc-study-mode');root.classList.remove('mc-study-view');}
  function leaveStudy(){clearStudySession();page='deck';answer=false;current=null;render();}
  const data=()=>({decks:window.LambertData.read('card_decks',[]),cards:window.LambertData.read('cards',[]),events:window.LambertData.read('card_reviews',[])});
  const write=(key,items)=>{window.LambertData.write(key,items);notice='本机已保存，正在同步';render();};
  const failure=e=>{notice='保存失败：'+e.message+'。编辑内容仍在表单中。';showNotice();};
  function showNotice(){const n=root.querySelector('.mc-notice');if(n)n.textContent=notice;}
  function shell(title){root.replaceChildren();const wrap=make('div',undefined,'mc-root');const head=make('header',undefined,'mc-header');head.append(make('div',undefined,'mc-title'));head.firstChild.append(make('small','成长区 / 记忆卡片'),make('h1',title));head.append(action('返回书架',()=>{page='shelf';selected='';render()}));wrap.append(head,make('p',notice,'mc-notice'));root.append(wrap);return wrap;}
  function render(){if(page==='study')enterStudyChrome();else leaveStudyChrome();let state;try{state=data();}catch(e){const w=shell('记忆卡片');w.append(make('p','账号数据尚未加载：'+e.message));return;}
    if(page==='shelf')shelf(state);else if(page==='deck')deck(state);else if(page==='study')study(state);else if(page==='stats')stats(state);else if(page==='import')importPage(state);}
  function shelf({decks,cards,events}){const wrap=shell('我的卡组');const top=make('div',undefined,'mc-toolbar');const s=statsFor(cards,events);top.append(make('strong','今日待复习 '+s.due+' 张'),action('创建卡组',createDeck),action('学习记录',()=>{page='stats';render()}));wrap.append(top);
    if(!decks.length){const empty=make('div',undefined,'mc-empty');empty.append(make('p','还没有卡组。建议分类：'+placeholder),action('创建第一个卡组',createDeck),action('导入卡片',()=>{page='import';render()}));wrap.append(empty);return;}
    const grid=make('div',undefined,'mc-shelf');for(const d of decks){const own=cards.filter(c=>c.deckId===d.id);const due=queueFor(own,events,d.id).due.length;const book=make('article',undefined,'mc-book');book.append(make('span',d.category||'知识','mc-book-type'),make('h2',d.name),make('p',own.length+' 张卡片 · 今日待复习 '+due+' 张'));book.append(action('打开卡组',()=>{selected=d.id;page='deck';render()}),action('开始学习',()=>startStudy(d.id)));grid.append(book);}wrap.append(grid);}
  function createDeck(){const wrap=shell('创建卡组');const form=make('form',undefined,'mc-form');const [nameWrap,name]=field('名称');name.required=true;const [catWrap,cat]=field('分类建议（可自定义）');cat.placeholder=placeholder;form.append(nameWrap,catWrap,action('保存卡组',()=>{try{const d=data().decks;const title=name.value.trim();if(!title)throw Error('请输入卡组名称');const deck={id:uuid(),name:title,category:cat.value.trim(),createdAt:stamp(),updatedAt:stamp()};write('card_decks',[...d,deck]);selected=deck.id;page='deck';render();}catch(e){failure(e)}}));wrap.append(form);name.focus();}
  function deck({decks,cards,events}){const d=decks.find(x=>x.id===selected);if(!d){page='shelf';render();return;}const own=cards.filter(c=>c.deckId===d.id);const q=queueFor(own,events,d.id);const wrap=shell(d.name);const top=make('div',undefined,'mc-toolbar');top.append(make('strong',own.length+' 张 · 到期 '+q.due.length+' 张 · 可学新卡 '+q.newCards.length+' 张'),action('开始学习',()=>startStudy(d.id)),action('新建卡片',()=>editCard(null)),action('导入',()=>{page='import';render()}),action('导出',()=>exportDeck(d,own,events)),action('重命名',()=>renameDeck(d)),action('删除卡组',()=>deleteDeck(d,own)));wrap.append(top);
    const controls=make('div',undefined,'mc-toolbar');const qInput=make('input');qInput.placeholder='搜索正面、背面';qInput.value=search;qInput.oninput=()=>{search=qInput.value;render();root.querySelector('.mc-toolbar input')?.focus()};const tagInput=make('input');tagInput.placeholder='标签筛选';tagInput.value=tag;tagInput.onchange=()=>{tag=tagInput.value;render()};controls.append(qInput,tagInput);wrap.append(controls);
    const list=make('div',undefined,'mc-list');for(const c of own.filter(c=>(c.front+c.back).toLowerCase().includes(search.toLowerCase())&&(!tag||c.tags?.includes(tag)))){const row=make('article',undefined,'mc-row');row.append(make('strong',c.front),make('small',(c.level||'记忆')+' · '+(c.tags||[]).join('、')+' · 下次 '+fmt(scheduleFor(c,events).due)));row.append(action('预览',()=>previewCard(c)),action('编辑',()=>editCard(c)),action('删除',()=>deleteCard(c)));list.append(row);}wrap.append(list);if(!own.length)wrap.append(make('p','还没有卡片。现在可以新建或导入。'));}
  function renameDeck(d){const name=prompt('卡组新名称',d.name);if(name===null)return;if(!name.trim()){notice='名称不能为空';render();return;}try{write('card_decks',data().decks.map(x=>x.id===d.id?{...x,name:name.trim(),updatedAt:stamp()}:x));}catch(e){notice=e.message;render();}}
  function deleteDeck(d,own){if(!confirm('删除卡组「'+d.name+'」及其中 '+own.length+' 张卡片？复习记录会保留在备份中，其他模块不受影响。'))return;try{const x=data();window.LambertData.writeMany({card_decks:x.decks.filter(y=>y.id!==d.id),cards:x.cards.filter(y=>y.deckId!==d.id)});page='shelf';selected='';notice='卡组和卡片已删除，等待同步';render();}catch(e){notice='删除失败：'+e.message;render();}}
  function deleteCard(c){if(!confirm('确认删除这张卡片？'))return;try{write('cards',data().cards.filter(x=>x.id!==c.id));}catch(e){notice='删除失败：'+e.message;render();}}
  function editCard(card){const wrap=shell(card?'编辑卡片':'新建卡片');const form=make('form',undefined,'mc-form');const x=data();const deckWrap=make('label','所属卡组','mc-field'),deckSelect=make('select');for(const d of x.decks){const o=make('option',d.name);o.value=d.id;deckSelect.append(o);}deckSelect.value=card?.deckId||selected;deckWrap.append(deckSelect);form.append(deckWrap);
    const fields={};for(const [key,label,multi] of [['front','正面',true],['back','背面',true],['explanation','解释',true],['example','例子或代码',true],['source','来源',false],['tags','标签（逗号分隔）',false],['phonetic','音标（英语卡选填）',false],['phrases','词组（英语卡选填）',true]]){const [w,el]=field(label,key==='tags'?(card?.tags||[]).join(','):card?.[key]||'',multi);fields[key]=el;form.append(w);}const levelWrap=make('label','学习层次','mc-field'),level=make('select');for(const v of ['记忆','理解','应用']){const o=make('option',v);level.append(o);}level.value=card?.level||'记忆';levelWrap.append(level);form.append(levelWrap);
    const submit=action('保存卡片',()=>{try{const obj=validateCard({...card,id:card?.id||uuid(),deckId:deckSelect.value,front:fields.front.value,back:fields.back.value,explanation:fields.explanation.value,example:fields.example.value,source:fields.source.value,tags:fields.tags.value.split(/[,，]/),phonetic:fields.phonetic.value,phrases:fields.phrases.value,level:level.value,createdAt:card?.createdAt||stamp(),updatedAt:stamp()});const items=x.cards.filter(c=>c.id!==obj.id);window.LambertData.write('cards',[...items,obj]);selected=obj.deckId;page='deck';notice='本机已保存，等待同步';render();}catch(e){failure(e)}});form.append(submit);wrap.append(form);fields.front.focus();}
  function previewCard(c){const wrap=shell('卡片预览');const box=make('div',undefined,'mc-study-card');box.append(make('h2',c.front),make('pre',c.back));for(const [key,label] of [['explanation','解释'],['example','例子'],['source','来源']])if(c[key])box.append(make('h3',label),make('pre',c[key]));wrap.append(box,action('返回卡组',()=>{page='deck';render()}));}
  function study({decks,cards,events}){
    const d=decks.find(x=>x.id===selected);
    if(!d){clearStudySession();page='shelf';render();return;}
    const own=cards.filter(c=>c.deckId===d.id);
    const limit=Number((window.LambertPrivateStorage||localStorage).getItem('memory_new_limit_v1')??10);
    const q=queueFor(own,events,d.id,new Date(),limit);
    const remaining=q.all.length+(answer&&current&&!q.all.some(x=>x.card.id===current.id)?1:0);
    const active=own.flatMap(c=>effectiveEvents(events,c.id));
    const sessionEvents=active.filter(e=>new Date(e.reviewedAt).getTime()>=new Date(studyStartedAt||0).getTime());
    const done=new Set(sessionEvents.map(e=>e.cardId)).size;
    if(!last||last.deckId!==d.id)last=sessionEvents.sort((a,b)=>new Date(b.reviewedAt)-new Date(a.reviewedAt))[0]||null;
    root.replaceChildren();
    const wrap=make('div',undefined,'mc-study-layout');
    const top=make('header',undefined,'mc-study-top');
    const back=action('← 返回卡组',leaveStudy,'mc-study-back');
    const deckName=make('strong',d.name,'mc-study-deck-name');
    const right=make('div',undefined,'mc-study-top-right');
    const status=make('span',syncText||document.getElementById('workspaceSyncState')?.textContent?.trim()||'本地已保存','mc-study-sync');
    status.setAttribute('role','status');
    if(/失败|离线|待同步|正在同步/.test(status.textContent))status.classList.add('mc-study-sync-pending');
    const settingsButton=action('设置',()=>{const open=settings.hidden;settings.hidden=!open;settingsButton.setAttribute('aria-expanded',String(open));if(open)settings.querySelector('input')?.focus();},'mc-study-settings-button');
    settingsButton.setAttribute('aria-expanded','false');settingsButton.setAttribute('aria-haspopup','dialog');
    right.append(status,settingsButton);top.append(back,deckName,right);wrap.append(top);
    const settings=make('div',undefined,'mc-study-settings');settings.hidden=true;settings.setAttribute('role','dialog');settings.setAttribute('aria-label','学习设置');
    const limitLabel=make('label','每日新卡上限','mc-study-limit');const limitInput=make('input');limitInput.type='number';limitInput.min='0';limitInput.max='100';limitInput.value=String(limit);limitInput.addEventListener('change',()=>{(window.LambertPrivateStorage||localStorage).setItem('memory_new_limit_v1',String(Math.min(100,Math.max(0,Number(limitInput.value)||0))));render();});limitLabel.append(limitInput);
    settings.append(limitLabel,make('small','调整后立即影响本轮可学新卡数量。'));wrap.append(settings);
    const progress=make('section',undefined,'mc-study-progress');
    const count=make('span','本轮已完成 '+done+' · 剩余 '+remaining,'mc-study-count');
    const detail=make('span','到期 '+q.due.length+' · 新卡 '+q.newCards.length,'mc-study-count-detail');
    const track=make('div',undefined,'mc-study-track');track.setAttribute('role','progressbar');track.setAttribute('aria-label','本轮进度');track.setAttribute('aria-valuenow',String(done));track.setAttribute('aria-valuemax',String(done+remaining));
    const fill=make('div',undefined,'mc-study-fill');fill.style.width=(done+remaining?done/(done+remaining)*100:100)+'%';track.append(fill);progress.append(count,detail,track);wrap.append(progress);
    const message=make('p',/失败|已撤销|云端有更新/.test(notice)?notice:'','mc-notice');message.setAttribute('role','status');wrap.append(message);
    if(!q.all.length&&!(answer&&current)){
      const doneCard=make('section',undefined,'mc-study-complete');doneCard.append(make('div','✓','mc-study-complete-icon'),make('h1','本轮学习完成'));
      const newCount=sessionEvents.filter(e=>e.wasNew).length,reviewCount=sessionEvents.filter(e=>!e.wasNew).length,forgot=sessionEvents.filter(e=>e.rating===RATINGS[0][1]).length;
      doneCard.append(make('p','新学 '+newCount+' 张 · 复习 '+reviewCount+' 次 · 选择“忘记” '+forgot+' 次'));
      doneCard.append(make('small','下次到期时间请查看卡组中的待复习数量。'));
      doneCard.append(action('返回卡组',leaveStudy,'mc-primary'));
      if(last)doneCard.append(action('撤销上次评分',undo,'mc-study-undo'));
      wrap.append(doneCard);root.append(wrap);return;
    }
    if(!current||(!answer&&!q.all.some(x=>x.card.id===current.id)))current=q.all[0].card;
    const c=current,stage=make('div',undefined,'mc-study-stage');
    const item=make('article',undefined,'mc-study-card mc-study-focus-card'+(answer?' mc-study-revealed':''));
    const meta=make('div',undefined,'mc-study-meta');meta.append(make('span',c.level||'记忆'));
    if(c.tags?.length)meta.append(make('span',c.tags.join(' · ')));
    item.append(meta);
    const isLong=c.front.length>42||c.front.includes('\n')||c.front.includes('```');
    const question=make('h1',c.front,'mc-study-question'+(isLong?' mc-study-question-long':''));item.append(question);
    if(answer){
      item.append(make('div','答案','mc-study-answer-label'),make('pre',c.back,'mc-study-answer'));
      for(const [key,label] of [['explanation','解释'],['example','例子'],['source','来源']])if(c[key]){const block=make('section',undefined,'mc-study-extra');block.append(make('h2',label),make('pre',c[key]));item.append(block);}
      if(c.phonetic)item.append(make('p','音标 '+c.phonetic,'mc-study-english'));
      if(c.phrases)item.append(make('p','词组 '+c.phrases,'mc-study-english'));
      if(c.phonetic||c.phrases)item.append(action('朗读英语',()=>speak(c),'mc-study-speak'));
    }else{
      item.append(make('p','先尝试回忆，再查看答案','mc-study-hint'));
      const flip=action('查看答案',()=>{answer=true;render()},'mc-primary mc-study-flip');item.append(flip,make('small','空格键翻面','mc-study-keyhint'));
    }
    stage.append(item);wrap.append(stage);
    if(answer){const scores=make('div',undefined,'mc-scores');for(const [index,r] of intervals(c,events).entries()){const button=action('',()=>score(c,r.rating),'mc-score mc-score-'+index);button.append(make('strong',r.label),make('small',intervalText(r.interval)));button.setAttribute('aria-label',r.label+'，下次复习约 '+intervalText(r.interval));scores.append(button);}wrap.append(scores);}
    if(last)wrap.append(action('↶ 撤销上次评分',undo,'mc-study-undo'));
    root.append(wrap);
  }
  function score(c,rating){if(locked||!answer)return;locked=true;try{const x=data();const wasNew=scheduleFor(c,x.events).isNew;const event={id:uuid(),cardId:c.id,deckId:c.deckId,rating,wasNew,reviewedAt:stamp()};window.LambertData.write('card_reviews',[...x.events,event]);last=event;current=null;answer=false;notice='';render();window.scrollTo(0,0);}catch(e){notice='评分失败：'+e.message;showNotice();}finally{locked=false;}}
  function undo(){if(locked||!last)return;locked=true;try{const x=data();if(x.events.some(e=>e.undoOf===last.id))throw Error('这次评分已撤销');const event={id:uuid(),cardId:last.cardId,deckId:last.deckId,undoOf:last.id,reviewedAt:stamp()};window.LambertData.write('card_reviews',[...x.events,event]);current=x.cards.find(c=>c.id===last.cardId)||null;last=null;answer=true;notice='已撤销评分并恢复卡片';render();window.scrollTo(0,0);}catch(e){notice='撤销失败：'+e.message;showNotice();}finally{locked=false;}}
  function stats({cards,events}){const wrap=shell('学习记录');const s=statsFor(cards,events);wrap.append(make('p','今日新学 '+s.newCount+' 张 · 复习 '+s.reviewCount+' 次 · 当前待复习 '+s.due+' 张'));const ratings=make('div',undefined,'mc-toolbar');for(const [label] of RATINGS)ratings.append(make('span',label+' '+s.ratings[label]));wrap.append(ratings,make('h2','经常感到困难的卡片'));for(const x of s.hard.slice(0,20))wrap.append(make('p',x.card.front+' · 困难或忘记 '+x.count+' 次'));if(!s.hard.length)wrap.append(make('p','暂无反复困难的卡片。'));}
  function speak(c){if(!('speechSynthesis' in window)){notice='此设备不支持发音，卡片学习不受影响';showNotice();return;}try{const utter=new SpeechSynthesisUtterance(c.front+' '+(c.phrases||'')+' '+(c.example||''));utter.lang='en-US';speechSynthesis.speak(utter);}catch{notice='发音暂不可用，卡片学习不受影响';showNotice();}}
  function exportDeck(d,cards,events){const json={format:'lambert-memory-cards',version:CARD_FORMAT_VERSION,exportedAt:stamp(),decks:[d],cards,reviews:events.filter(e=>cards.some(c=>c.id===e.cardId)),schedules:cards.map(c=>({cardId:c.id,...scheduleFor(c,events)}))};download('memory-cards-'+d.name+'.json',JSON.stringify(json,null,2),'application/json');download('memory-cards-'+d.name+'.csv',csvOf(cards.map(c=>({...c,deck:d.name,tags:(c.tags||[]).join('|')}))),'text/csv');}
  function importPage({decks,cards}){const wrap=shell('导入卡片');wrap.append(make('p','先预览有效、重复和错误行。默认跳过重复，不覆盖现有卡片。'));const template=[{deck:decks.find(d=>d.id===selected)?.name||'测试卡组',front:'应履约时间如何计算？',back:'起点时间加目标时长',explanation:'先确认业务时间口径',example:'起点 9:00，目标 24 小时 → 次日 9:00',level:'记忆'}];wrap.append(action('下载 CSV 模板',()=>download('memory-cards-template.csv',csvOf(template),'text/csv')),action('下载 JSON 模板',()=>download('memory-cards-template.json',JSON.stringify({format:'lambert-memory-cards',version:1,decks:[],cards:template,reviews:[]},null,2),'application/json')));
    const file=make('input');file.type='file';file.accept='.csv,.json,text/csv,application/json';file.onchange=async()=>{preview=null;try{preview=await readImport(file.files[0],decks,cards);renderImportPreview(wrap);}catch(e){notice='导入预览失败：'+e.message;showNotice();}};wrap.append(file);if(preview)renderImportPreview(wrap);}
  async function readImport(file,decks,cards){
    if(!file)throw Error('请选择文件');if(file.size>2*1024*1024)throw Error('文件超过 2 MB');
    let rows,backup=null;const text=await file.text();
    if(file.name.toLowerCase().endsWith('.json')){
      backup=JSON.parse(text);
      if(backup.format!=='lambert-memory-cards'||backup.version!==1||!Array.isArray(backup.cards))throw Error('JSON 格式或版本不支持');
      rows=backup.cards.map(x=>({...x,deck:x.deck||backup.decks?.find(d=>d.id===x.deckId)?.name||''}));
    }else{
      const lines=parseCsv(text.replace(/^\uFEFF/,''));
      const aliases={卡组:'deck',卡组名称:'deck',正面:'front',问题:'front',背面:'back',答案:'back',解释:'explanation',例子:'example',来源:'source',标签:'tags',层次:'level',音标:'phonetic'};
      const header=lines.shift()?.map(x=>aliases[x.trim()]||x.trim());
      if(!header?.includes('front')||!header.includes('back'))throw Error('CSV 缺少 front/back 列');
      rows=lines.filter(x=>x.some(Boolean)).map(row=>Object.fromEntries(header.map((key,i)=>[key,row[i]||''])));
    }
    const names=new Map(decks.map(d=>[d.name,d.id])),newDecks=[];
    const fallback=decks.find(d=>d.id===selected)?.name||'';
    const mapped=rows.map(x=>{
      const title=String(x.deck||fallback).trim();
      if(title&&!names.has(title)){const deck={id:uuid(),name:title,category:'导入',createdAt:stamp(),updatedAt:stamp()};names.set(title,deck.id);newDecks.push(deck);}
      return {...x,deckId:names.get(title)||'',deck:title,tags:Array.isArray(x.tags)?x.tags:String(x.tags||'').split('|').filter(Boolean)};
    });
    return {...importPreview(mapped,cards),newDecks,backup};
  }
  function renderImportPreview(wrap){
    wrap.querySelector('.mc-preview')?.remove();const box=make('div',undefined,'mc-preview');
    box.append(make('h2','预览结果'),make('p','有效 '+preview.valid.length+' · 重复 '+preview.duplicates.length+' · 错误 '+preview.errors.length+' · 新卡组 '+preview.newDecks.length));
    for(const item of preview.errors.slice(0,20))box.append(make('p','第 '+item.row+' 行：'+item.message));
    for(const item of preview.valid.slice(0,5))box.append(make('p','第 '+item.row+' 行：'+item.card.front));
    box.append(action('确认导入 '+preview.valid.length+' 张',()=>{
      try{
        const state=data(),idMap=new Map();
        const fresh=preview.valid.map(({card})=>{const id=uuid();if(card.id)idMap.set(card.id,id);return {...card,id,createdAt:stamp(),updatedAt:stamp()};});
        const reviewMap=new Map();const restored=[];
        if(preview.backup?.reviews&&!Array.isArray(preview.backup.reviews))throw Error('JSON 复习记录必须是数组');
        for(const event of preview.backup?.reviews||[]){if(!event||typeof event.id!=='string'||typeof event.cardId!=='string'||!Number.isFinite(new Date(event.reviewedAt).getTime())||(!event.undoOf&&!RATINGS.some(([,rating])=>rating===event.rating)))throw Error('JSON 中存在格式错误的复习事件');if(idMap.has(event.cardId)){if(reviewMap.has(event.id))throw Error('JSON 中存在重复复习事件 ID');reviewMap.set(event.id,uuid());}}
        for(const event of preview.backup?.reviews||[]){if(!idMap.has(event.cardId)||!reviewMap.has(event.id))continue;if(event.undoOf&&!reviewMap.has(event.undoOf))throw Error('JSON 撤销事件缺少目标评分');restored.push({...event,id:reviewMap.get(event.id),cardId:idMap.get(event.cardId),deckId:fresh.find(c=>c.id===idMap.get(event.cardId))?.deckId,undoOf:event.undoOf?reviewMap.get(event.undoOf):undefined});}
        window.LambertData.writeMany({card_decks:[...state.decks,...preview.newDecks],cards:[...state.cards,...fresh],card_reviews:[...state.events,...restored]});
        notice='导入成功 '+fresh.length+'，跳过重复 '+preview.duplicates.length+'，错误 '+preview.errors.length+'；恢复复习事件 '+restored.length;
        preview=null;page=selected?'deck':'shelf';render();
      }catch(e){notice='导入失败：'+e.message;showNotice();}
    }));wrap.append(box);
  }
  document.addEventListener('keydown',event=>{if(!root.classList.contains('activeView')||page!=='study'||event.repeat||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)||!root.querySelector('.mc-study-settings')?.hidden)return;if(event.code==='Space'&&!answer){event.preventDefault();answer=true;render();}if(answer&&/^[1-4]$/.test(event.key)){event.preventDefault();const c=current;if(c)score(c,RATINGS[Number(event.key)-1][1]);}});
  window.addEventListener('lambert-workspace-refresh',()=>{if(page==='study'){notice='云端有更新，结束当前卡片后再刷新';showNotice();return;}render();});
  window.addEventListener('lambert-sync-state',event=>{syncText=event.detail?.text||syncText;const status=root.querySelector('.mc-study-sync');if(status){status.textContent=syncText;status.classList.toggle('mc-study-sync-pending',/失败|离线|待同步|正在同步/.test(syncText));}else if(!notice.includes('失败')){notice=syncText||notice;showNotice();}});
  let wasActive=root.classList.contains('activeView');
  new MutationObserver(()=>{const isActive=root.classList.contains('activeView');if(page==='study'&&wasActive&&!isActive)leaveStudy();wasActive=isActive;}).observe(root,{attributes:true,attributeFilter:['class']});
  try{const saved=JSON.parse(sessionStorage.getItem(resumeKey())||'null');if(saved?.deckId&&Number.isFinite(new Date(saved.startedAt).getTime())){selected=saved.deckId;studyStartedAt=saved.startedAt;page='study';}}catch{}
  render();
}
