import {CARD_FORMAT_VERSION,BOOK_TYPES,LEGACY_CARD_TYPE,RATINGS,uuid,effectiveEvents,scheduleFor,intervals,queueFor,statsFor,wrongCards,deckProgress,chapterSummary,practiceOf,isPractice,isQuizCard,cardTypeLabel,validateCard,validateBookCard,parseCsv,importPreview,normalizeImportDoc,planBookImport,exportBookDocument,cardsToCsv} from './memory-cards-core.mjs';

const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
const action=(text,fn,cls='')=>{const el=make('button',text,cls);el.type='button';el.onclick=fn;return el;};
const field=(label,value='',multi=false,placeholder='')=>{const wrap=make('label',label,'mc-field');const el=make(multi?'textarea':'input');el.value=value;if(placeholder)el.placeholder=placeholder;wrap.append(el);return [wrap,el];};
const stamp=()=>new Date().toISOString();
const fmt=value=>value?new Date(value).toLocaleString('zh-CN'):'';
const intervalText=ms=>ms<60000?'立即':ms<3600000?Math.max(1,Math.round(ms/60000))+' 分钟':ms<86400000?Math.round(ms/3600000)+' 小时':Math.round(ms/86400000)+' 天';
const download=(name,content,type)=>{const url=URL.createObjectURL(new Blob([content],{type}));const a=make('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
const safeName=value=>String(value||'cards').replace(/[\\/:*?"<>|]/g,'_');
const placeholder='英语、SQL、履约知识、国际物流关务、系统知识、面试准备';
const chapterKey=card=>String(card?.chapter||'').trim()||'未分章';
const SAMPLE_DECK_URL=new URL('book-cards/data-pm-notes-ch03.json',import.meta.url).href;
const HTTP_DECK_URL=new URL('book-cards/data-sys-knowledge-http.json',import.meta.url).href;
const STATUS_TOPIC='HTTP 状态码';
const STATUS_BOUNDARY='状态码只能提供排查方向，不能据此直接断定唯一故障原因。';
const ANSWER_LABELS='标准名称|通俗解释|业务场景|排查方向|边界提醒|正确答案|解析';

function appendInline(container,text){
  const chunks=String(text??'').split(/(`[^`\n]+`)/g);
  for(const chunk of chunks){
    if(!chunk)continue;
    if(chunk.startsWith('`')&&chunk.endsWith('`')&&chunk.length>2){container.append(make('code',chunk.slice(1,-1),'mc-inline-code'));continue;}
    const lines=chunk.split('\n');
    lines.forEach((line,index)=>{if(index)container.append(document.createElement('br'));if(line)container.append(document.createTextNode(line));});
  }
}
function appendRich(container,text){
  const parts=String(text??'').split('```');
  parts.forEach((part,index)=>{
    if(index%2===1){
      let lang='',code=part;
      const firstNewline=part.indexOf('\n');
      if(firstNewline>=0){lang=part.slice(0,firstNewline).trim();code=part.slice(firstNewline+1);}
      if(!/^[a-zA-Z0-9+#._-]*$/.test(lang)){code=part;lang='';}
      const pre=make('pre',undefined,'mc-code-block');
      if(lang)pre.dataset.lang=lang;
      const codeEl=make('code',code.replace(/\n$/,''),lang?'language-'+lang:'');
      pre.append(codeEl);container.append(pre);
    }else appendInline(container,part);
  });
}
function appendQuestionContent(container,c){
  if(c?.code){
    const lines=String(c.front??'').split('\n');
    const head=(lines.shift()||'').trim()||('HTTP '+c.code);
    const ask=lines.join('\n').trim();
    const box=make('div',undefined,'mc-code-front');
    box.append(make('span',head,'mc-code-big'));
    if(ask)box.append(make('p',ask,'mc-code-ask'));
    container.append(box);return;
  }
  appendRich(container,c?.front);
}
function appendAnswerContent(container,text){
  const lines=String(text??'').split('\n').map(line=>line.trim()).filter(Boolean);
  const rows=[];
  for(const line of lines){
    const match=new RegExp('^('+ANSWER_LABELS+')[：:]\\s*(.*)$').exec(line);
    if(match)rows.push({label:match[1],text:match[2]});
    else if(rows.length)rows[rows.length-1].text+=(rows[rows.length-1].text?' ':'')+line;
    else rows.push({label:'',text:line});
  }
  if(rows.length>=2&&rows.some(row=>row.label)){
    container.classList.add('mc-answer-structured');
    const list=make('div',undefined,'mc-answer-rows');
    for(const row of rows){
      const item=make('div',undefined,'mc-answer-row'+(row.label?'':' mc-answer-plain'));
      if(row.label){item.dataset.label=row.label;item.append(make('span',row.label,'mc-answer-key'));}
      const val=make('div',undefined,'mc-answer-val');appendRich(val,row.text);
      item.append(val);list.append(item);
    }
    container.append(list);return;
  }
  appendRich(container,text);
}
const isStatusCard=card=>(card?.tags||[]).includes(STATUS_TOPIC)||String(card?.chapter||'').includes(STATUS_TOPIC);

export function mountMemoryCards(root){
  let page='shelf',selected='',previewId='',editId=null,formKind='card';
  let answer=false,locked=false,notice='',importing=false,last=null,current=null;
  let preview=null,previewStrategy='skip';
  let search='',filterChapter='',filterType='',filterTag='';
  let studyMode='queue',studyChapter='',studyStartedAt=null,hardQueue=[],practiceId='',practiceSaveTimer=null,quizPick=null;
  let studyChrome=null,suspended=false;
  const resumeKey=()=>`memory_study_resume_v2:${window.LambertData?.active||'guest'}`;

  function saveStudySession(){try{sessionStorage.setItem(resumeKey(),JSON.stringify({deckId:selected,startedAt:studyStartedAt,mode:studyMode,chapter:studyChapter,hardQueue:[...hardQueue],practiceId,currentId:current?.id||practiceId||''}))}catch{}}
  function clearStudySession(){try{sessionStorage.removeItem(resumeKey())}catch{}studyStartedAt=null;}
  function updateSidebarToggle(collapsed){const toggle=document.getElementById('s1SidebarToggle');if(!toggle)return;toggle.setAttribute('aria-expanded',String(!collapsed));toggle.setAttribute('aria-label',collapsed?'展开左侧菜单栏':'收起左侧菜单栏');toggle.title=collapsed?'展开左侧菜单栏':'收起左侧菜单栏';toggle.textContent=collapsed?'>':'<';}
  function enterStudyChrome(){if(studyChrome===null)studyChrome=document.body.classList.contains('s1-sidebar-collapsed');document.body.classList.add('mc-study-mode','s1-sidebar-collapsed');root.classList.add('mc-study-view');document.querySelector('.shell>aside')?.classList.remove('s1-mobile-open');updateSidebarToggle(true);}
  function leaveStudyChrome(){if(studyChrome!==null){document.body.classList.toggle('s1-sidebar-collapsed',studyChrome);updateSidebarToggle(studyChrome);studyChrome=null;}document.body.classList.remove('mc-study-mode');root.classList.remove('mc-study-view');}

  const data=()=>({decks:window.LambertData.read('card_decks',[]),cards:window.LambertData.read('cards',[]),events:window.LambertData.read('card_reviews',[])});
  const write=(key,items,msg='本机已保存')=>{window.LambertData.write(key,items);notice=msg;render();};

  function currentSync(){
    try{const detail=window.LambertAccount?.statusDetail?.();if(detail?.text)return detail;}catch{}
    try{
      if(!navigator.onLine)return {phase:'offline',text:'离线 · 本机已保存'};
      const info=window.LambertData?.syncInfo?.()||{};
      if(info.conflicts)return {phase:'conflict',text:'有 '+info.conflicts+' 条同步冲突'};
      if(info.pending)return {phase:'pending',text:'本机已保存 · 待上传 '+info.pending+' 条'};
      return {phase:window.LambertData?.active?'waiting':'local',text:window.LambertData?.active?'本机已保存 · 等待同步':'本机已保存 · 本地模式'};
    }catch{return {phase:'error',text:'保存状态读取失败'};}
  }
  function applySyncTo(wrap){
    const detail=currentSync();const text=wrap.querySelector('.mc-sync-text');if(!text)return;
    text.textContent=detail.text;text.dataset.phase=detail.phase;
    text.classList.toggle('mc-sync-warn',/失败|未完成|离线|待上传|冲突|正在同步/.test(detail.text));
    const retry=wrap.querySelector('.mc-retry-sync');
    if(retry){retry.hidden=!(['pending','error'].includes(detail.phase)&&window.LambertAccount?.syncNow);retry.disabled=detail.phase==='syncing';}
    if(['conflict','error'].includes(detail.phase)&&window.LambertAccount?.open){text.onclick=()=>window.LambertAccount.open();text.title='点击打开账户查看';text.classList.add('mc-sync-clickable');}
    else{text.onclick=null;text.title='保存与同步状态';text.classList.remove('mc-sync-clickable');}
  }
  function syncWidget(extra=''){
    const wrap=make('span',undefined,'mc-sync');
    const text=make('span','','mc-sync-text'+(extra?' '+extra:''));text.setAttribute('role','status');text.setAttribute('aria-live','polite');
    const retry=action('重试同步',retrySync,'mc-retry-sync');
    wrap.append(text,retry);applySyncTo(wrap);return wrap;
  }
  function updateSyncWidgets(){root.querySelectorAll('.mc-sync').forEach(applySyncTo);}
  async function retrySync(){
    if(!window.LambertAccount?.syncNow){notice='当前没有可用的同步服务';showNotice();return;}
    try{await window.LambertAccount.syncNow();}catch(error){notice='重试同步失败：'+error.message;showNotice();}
    updateSyncWidgets();
  }
  function showNotice(){root.querySelectorAll('.mc-notice').forEach(node=>{node.textContent=notice;});}
  const failure=(error,prefix='保存失败')=>{notice=prefix+'：'+error.message+'。编辑内容仍在表单中。';showNotice();};

  function shell(title,onBack){
    leaveStudyChrome();
    root.replaceChildren();
    const wrap=make('div',undefined,'mc-root');
    const head=make('header',undefined,'mc-header');
    const titleBox=make('div',undefined,'mc-title');titleBox.append(make('small','成长区 / 记忆卡片'),make('h1',title));
    const actions=make('div',undefined,'mc-header-actions');
    if(page!=='shelf'){const backLabel=page==='deck'||page==='stats'||(page==='import'&&!selected)?'返回书架':'返回卡组';actions.append(action(backLabel,onBack||(()=>{page='shelf';selected='';notice='';render();})));}
    actions.append(syncWidget());
    head.append(titleBox,actions);
    const message=make('p',notice,'mc-notice');message.setAttribute('role','status');message.setAttribute('aria-live','polite');
    wrap.append(head,message);root.append(wrap);return wrap;
  }
  function render(){
    if(page==='study')enterStudyChrome();else leaveStudyChrome();
    let state;try{state=data();}catch(error){leaveStudyChrome();root.replaceChildren();const wrap=make('div',undefined,'mc-root');wrap.append(make('p','账号数据尚未加载：'+error.message));root.append(wrap);return;}
    if(page==='shelf')renderShelf(state);
    else if(page==='deck')renderDeck(state);
    else if(page==='study')renderStudy(state);
    else if(page==='stats')renderStats(state);
    else if(page==='import')renderImportPage(state);
    else if(page==='preview')renderPreviewPage(state);
    else if(page==='form')renderFormPage(state);
    else{page='shelf';renderShelf(state);}
  }

  function startStudy(deckId,chapter='',mode='queue'){
    flushPracticeAnswer();
    const state=data();
    selected=deckId;studyChapter=chapter||'';studyMode=mode==='hard'?'hard':'queue';answer=false;current=null;last=null;practiceId='';quizPick=null;studyStartedAt=stamp();
    if(studyMode==='hard'){
      const scope=state.cards.filter(c=>c.deckId===selected&&!isPractice(c)&&(!studyChapter||chapterKey(c)===studyChapter));
      hardQueue=wrongCards(scope,state.events).map(item=>item.card.id);
    }else hardQueue=[];
    page='study';notice='';saveStudySession();render();window.scrollTo(0,0);
  }
  function startPractice(deckId,cardId){
    clearTimeout(practiceSaveTimer);practiceSaveTimer=null;
    const state=data();const card=state.cards.find(c=>c.id===cardId&&c.deckId===deckId);
    if(!card||!isPractice(card)){notice='实践卡不存在或已被修改';render();return;}
    selected=deckId;studyMode='practice';practiceId=cardId;studyChapter='';hardQueue=[];answer=false;quizPick=null;current=card;studyStartedAt=stamp();last=null;
    page='study';notice='';saveStudySession();render();window.scrollTo(0,0);
  }
  function leaveStudy(){
    flushPracticeAnswer();
    clearStudySession();
    last=null;current=null;answer=false;quizPick=null;practiceId='';studyMode='queue';studyChapter='';hardQueue=[];notice='';
    page='deck';render();
  }

  function renderShelf({decks,cards,events}){
    const wrap=shell('我的卡组');
    const s=statsFor(cards,events);
    const top=make('div',undefined,'mc-toolbar');
    top.append(make('strong','今日待复习 '+s.due+' 张'));
    top.append(action('创建卡组',()=>{formKind='deck';editId=null;page='form';notice='';render();}),action('学习记录',()=>{page='stats';notice='';render();}),action('导入卡册',()=>{page='import';preview=null;previewStrategy='skip';notice='';render();}),action('导入 HTTP 状态码专题',importHttpDeck,'mc-import-http mc-import-deck-button'),action('一键导入示例卡册',importSampleDeck,'mc-import-sample mc-import-deck-button'));
    wrap.append(top);
    if(!decks.length){
      const empty=make('div',undefined,'mc-empty');
      empty.append(make('p','还没有卡组。可以一键导入「系统知识 · HTTP 状态码」专题或第3章示例卡册，也可以导入自己的卡册、先创建一个卡组。建议分类：'+placeholder));
      empty.append(action('一键导入第3章示例卡册',importSampleDeck,'mc-import-sample mc-import-deck-button'),action('一键导入 HTTP 状态码专题（36 张）',importHttpDeck,'mc-import-http mc-import-deck-button mc-primary'),action('创建第一个卡组',()=>{formKind='deck';editId=null;page='form';notice='';render();}),action('导入卡册',()=>{page='import';preview=null;previewStrategy='skip';notice='';render();}));
      wrap.append(empty);return;
    }
    const grid=make('div',undefined,'mc-shelf');
    for(const d of decks){
      const own=cards.filter(c=>c.deckId===d.id);const p=deckProgress(own,events,d.id);
      const book=make('article',undefined,'mc-book');book.dataset.deckId=d.id;
      book.append(make('span',d.category||'知识','mc-book-type'),make('h2',d.name));
      if(d.book||d.author)book.append(make('p',[d.book&&d.book!==d.name?'《'+d.book+'》':'',d.author||''].filter(Boolean).join(' · '),'mc-book-meta'));
      book.append(make('p',own.length+' 张卡片 · 今日待复习 '+p.due+' 张'));
      const track=make('div',undefined,'mc-progress-track');const fill=make('div',undefined,'mc-progress-fill');fill.style.width=p.percent+'%';track.append(fill);
      book.append(track,make('small',`学习进度 ${p.percent}% · 已学 ${p.studied}/${p.learningTotal}${p.practiceTotal?' · 实践 '+p.practiceDone+'/'+p.practiceTotal:''}`));
      const row=make('div',undefined,'mc-book-actions');
      row.append(action('打开卡册',()=>{selected=d.id;page='deck';search='';filterChapter='';filterType='';filterTag='';notice='';render();}),action('开始学习',()=>startStudy(d.id)));
      book.append(row);grid.append(book);
    }
    wrap.append(grid);
  }

  function deckMatches(card){
    if(filterChapter&&chapterKey(card)!==filterChapter)return false;
    if(filterType&&cardTypeLabel(card)!==filterType)return false;
    if(filterTag&&!(card.tags||[]).includes(filterTag))return false;
    const keyword=search.trim().toLowerCase();
    if(!keyword)return true;
    return [card.front,card.back,card.explanation,card.example,card.source,card.note,card.chapter,cardTypeLabel(card),...(card.options||[]),...(card.tags||[])].join('\n').toLowerCase().includes(keyword);
  }
  function cardStatusText(card,events){
    if(isPractice(card)){const p=practiceOf(card);return p.status==='done'?'已完成':(p.answer?'待练习（已写作答）':'待练习');}
    const state=scheduleFor(card,events);
    if(state.isNew)return '未学';
    const overdue=new Date(state.due).getTime()<=Date.now();
    return overdue?'待复习':'已学 · 下次 '+fmt(state.due);
  }
  function renderDeck({decks,cards,events}){
    const d=decks.find(x=>x.id===selected);
    if(!d){page='shelf';selected='';render();return;}
    const own=cards.filter(c=>c.deckId===d.id);
    const p=deckProgress(own,events,d.id);const wrong=wrongCards(own,events);const chapters=chapterSummary(own,events,d.id);
    const wrap=shell(d.name,()=>{page='shelf';selected='';notice='';render();});
    if(d.book||d.author||d.category)wrap.append(make('p',[d.category,d.book?'《'+d.book+'》':'',d.author].filter(Boolean).join(' · '),'mc-deck-meta'));
    const summary=make('section',undefined,'mc-deck-summary');
    summary.append(make('strong',`学习进度 ${p.percent}% · 共 ${p.total} 张`));
    const track=make('div',undefined,'mc-progress-track');const fill=make('div',undefined,'mc-progress-fill');fill.style.width=p.percent+'%';track.append(fill);
    summary.append(track,make('small',`已学 ${p.studied}/${p.learningTotal} 张${p.practiceTotal?' · 实践已完成 '+p.practiceDone+'/'+p.practiceTotal+' 张':''} · 今日待复习 ${p.due} 张 · 未学新卡 ${p.fresh} 张${wrong.length?' · 错题 '+wrong.length+' 张':''}`));
    wrap.append(summary);
    const top=make('div',undefined,'mc-toolbar');
    const start=action('开始学习',()=>startStudy(d.id));if(!p.learningTotal)start.disabled=true;
    top.append(start);
    if(wrong.length)top.append(action(`错题强化（${wrong.length}）`,()=>startStudy(d.id,'','hard')));
    top.append(action('新建卡片',()=>{formKind='card';editId=null;page='form';notice='';render();}),action('导入',()=>{page='import';preview=null;previewStrategy='skip';notice='';render();}));
    const secondary=make('div',undefined,'mc-toolbar mc-toolbar-secondary');
    secondary.append(action('导出卡册',()=>exportDeckContent(d,own,events)),action('备份学习记录',()=>exportDeckBackup(d,own,events)),action('重命名',()=>renameDeck(d)),action('删除卡组',()=>deleteDeck(d,own)));
    wrap.append(top,secondary);

    if(chapters.length){
      const section=make('section',undefined,'mc-chapters');
      section.append(make('h2','章节学习'));
      for(const ch of chapters){
        const row=make('article',undefined,'mc-chapter');row.dataset.chapter=ch.chapter;
        const info=make('div',undefined,'mc-chapter-info');
        info.append(make('strong',ch.chapter));
        const types=BOOK_TYPES.filter(t=>ch.types[t]).map(t=>`${t} ${ch.types[t]}`).join(' · ');
        info.append(make('small',`共 ${ch.total} 张${types?'（'+types+'）':''} · 已学 ${ch.studied}/${ch.learning}${ch.practice?' · 实践 '+ch.practiceDone+'/'+ch.practice:''}${ch.due?' · 今日待复习 '+ch.due:''}${ch.wrong?' · 错题 '+ch.wrong:''}`));
        if(String(ch.chapter).includes(STATUS_TOPIC))info.append(make('small','排查原则：'+STATUS_BOUNDARY,'mc-topic-boundary'));
        const buttons=make('div',undefined,'mc-chapter-actions');
        if(ch.learning){const b=action('学习本章',()=>startStudy(d.id,ch.chapter));buttons.append(b);}
        if(ch.wrong)buttons.append(action(`强化错题（${ch.wrong}）`,()=>startStudy(d.id,ch.chapter,'hard')));
        row.append(info,buttons);section.append(row);
      }
      wrap.append(section);
    }

    const practiceCards=own.filter(isPractice);
    if(practiceCards.length){
      const section=make('section',undefined,'mc-practices');
      const todo=practiceCards.filter(c=>practiceOf(c).status!=='done').length;
      section.append(make('h2',`实践卡（待练习 ${todo} · 已完成 ${practiceCards.length-todo}）`));
      for(const c of practiceCards){
        const done=practiceOf(c).status==='done';
        const row=make('article',undefined,'mc-practice-row'+(done?' mc-practice-done':''));row.dataset.cardId=c.id;
        const info=make('div',undefined,'mc-practice-info');
        info.append(make('span',done?'已完成':'待练习','mc-practice-badge'+(done?' mc-practice-badge-done':'')),make('strong',c.front));
        info.append(make('small',[c.chapter,c.source].filter(Boolean).join(' · ')));
        const label=done?'查看':(practiceOf(c).answer?'继续练习':'开始练习');
        row.append(info,action(label,()=>startPractice(d.id,c.id)));section.append(row);
      }
      wrap.append(section);
    }

    const browse=make('section',undefined,'mc-browse');
    browse.append(make('h2','卡片浏览'));
    const controls=make('div',undefined,'mc-filters');
    const qInput=make('input');qInput.type='search';qInput.placeholder='搜索正面、背面、解释、案例、标签、笔记';qInput.value=search;qInput.setAttribute('aria-label','搜索卡片');
    qInput.oninput=()=>{search=qInput.value;renderList();};
    const chapterSelect=make('select');chapterSelect.setAttribute('aria-label','章节筛选');chapterSelect.append(new Option('全部章节',''));for(const ch of chapters)chapterSelect.append(new Option(ch.chapter,ch.chapter));chapterSelect.value=chapters.some(ch=>ch.chapter===filterChapter)?filterChapter:'';if(chapterSelect.value!==filterChapter)filterChapter='';
    chapterSelect.onchange=()=>{filterChapter=chapterSelect.value;renderList();};
    const typeValues=[...new Set(own.map(cardTypeLabel))];
    const typeSelect=make('select');typeSelect.setAttribute('aria-label','类型筛选');typeSelect.append(new Option('全部类型',''));for(const t of typeValues)typeSelect.append(new Option(t,t));typeSelect.value=typeValues.includes(filterType)?filterType:'';if(typeSelect.value!==filterType)filterType='';
    typeSelect.onchange=()=>{filterType=typeSelect.value;renderList();};
    const tags=[...new Set(own.flatMap(c=>c.tags||[]))];
    const tagSelect=make('select');tagSelect.setAttribute('aria-label','标签筛选');tagSelect.append(new Option('全部标签',''));for(const t of tags)tagSelect.append(new Option(t,t));tagSelect.value=tags.includes(filterTag)?filterTag:'';if(tagSelect.value!==filterTag)filterTag='';
    tagSelect.onchange=()=>{filterTag=tagSelect.value;renderList();};
    controls.append(qInput,chapterSelect,typeSelect,tagSelect);browse.append(controls);
    const list=make('div',undefined,'mc-list');browse.append(list);wrap.append(browse);
    function renderList(){
      list.replaceChildren();
      const matched=own.filter(deckMatches);
      if(!matched.length){list.append(make('p',own.length?'没有符合条件的卡片。':'还没有卡片。可以新建或导入卡册。','mc-empty-inline'));return;}
      for(const c of matched){
        const row=make('article',undefined,'mc-card-row');row.dataset.cardId=c.id;
        const head=make('div',undefined,'mc-card-row-head');
        head.append(make('span',cardTypeLabel(c),'mc-type-badge mc-type-'+BOOK_TYPES.indexOf(c.type)),);
        if(c.chapter)head.append(make('span',c.chapter,'mc-chapter-tag'));
        head.append(make('strong',c.front),make('small',cardStatusText(c,events),'mc-card-status'));
        const meta=make('div',undefined,'mc-card-row-meta');
        meta.append(make('span','来源：'+(c.source||'未填写')));
        if(c.tags?.length)meta.append(make('span',c.tags.join('、')));
        const actions=make('div',undefined,'mc-card-row-actions');
        actions.append(action('预览',()=>{previewId=c.id;page='preview';notice='';render();window.scrollTo(0,0);}),action('编辑',()=>{formKind='card';editId=c.id;page='form';notice='';render();}),action('删除',()=>deleteCard(c)));
        row.append(head,meta,actions);list.append(row);
      }
    }
    renderList();
  }

  function renameDeck(d){
    const name=prompt('卡组新名称',d.name);if(name===null)return;
    if(!name.trim()){notice='名称不能为空';render();return;}
    try{write('card_decks',data().decks.map(x=>x.id===d.id?{...x,name:name.trim(),updatedAt:stamp()}:x));}catch(error){notice='重命名失败：'+error.message;render();}
  }
  function deleteDeck(d,own){
    if(!confirm('删除卡组「'+d.name+'」及其中 '+own.length+' 张卡片？其他模块不受影响。'))return;
    try{const x=data();window.LambertData.writeMany({card_decks:x.decks.filter(y=>y.id!==d.id),cards:x.cards.filter(y=>y.deckId!==d.id)});selected='';page='shelf';notice='卡组和卡片已删除（本机已保存）';render();}catch(error){notice='删除失败：'+error.message;render();}
  }
  function deleteCard(c){
    if(!confirm('确认删除这张卡片？'))return;
    try{const x=data();window.LambertData.write('cards',x.cards.filter(y=>y.id!==c.id));notice='卡片已删除（本机已保存）';render();}catch(error){notice='删除失败：'+error.message;render();}
  }

  function exportDeckContent(d,own,events){
    const doc=exportBookDocument(d,own,events,{includeRecords:false});
    download(`book-cards-${safeName(d.name)}.json`,JSON.stringify(doc,null,2),'application/json');
    download(`book-cards-${safeName(d.name)}.csv`,cardsToCsv(d,own),'text/csv');
    notice='已导出卡册文件（不含个人学习记录）';showNotice();
  }
  function exportDeckBackup(d,own,events){
    const doc=exportBookDocument(d,own,events,{includeRecords:true});
    download(`book-cards-backup-${safeName(d.name)}.json`,JSON.stringify(doc,null,2),'application/json');
    notice='已导出卡册与学习记录备份';showNotice();
  }

  function renderPreviewPage({cards,decks,events}){
    const c=cards.find(x=>x.id===previewId);
    if(!c){page='deck';render();return;}
    const d=decks.find(x=>x.id===c.deckId);
    const wrap=shell(cardTypeLabel(c),()=>{page='deck';render();});
    const detail=make('article',undefined,'mc-card-detail');
    const meta=make('div',undefined,'mc-study-meta');meta.append(make('span',cardTypeLabel(c)));if(c.chapter)meta.append(make('span',c.chapter));for(const tag of c.tags||[])meta.append(make('span',tag));detail.append(meta);
    const bookMode=d?.category==='书籍学习';
    const q=make('div',undefined,'mc-preview-question');appendQuestionContent(q,c);detail.append(make('h2','正面问题'),q);
    if(isQuizCard(c)&&Array.isArray(c.options)){
      detail.append(make('h2','选项'));
      const opts=make('div',undefined,'mc-preview-options');
      c.options.forEach((text,index)=>{
        const row=make('div',undefined,'mc-preview-option'+(index===c.answer?' mc-quiz-correct':''));
        row.append(make('span',String.fromCharCode(65+index)+'.','mc-quiz-letter'),make('span',text,'mc-quiz-text'));
        if(index===c.answer)row.append(make('span','正确选项','mc-option-mark'));
        opts.append(row);
      });
      detail.append(opts);
    }
    const a=make('div',undefined,'mc-preview-answer');appendAnswerContent(a,c.back);detail.append(make('h2',isQuizCard(c)?'答案与解析':(bookMode?'背面答案（书中观点）':'背面答案')),a);
    if(isStatusCard(c)&&!String(c.back||'').includes('边界提醒'))detail.append(make('p','排查提示：'+STATUS_BOUNDARY,'mc-boundary-note'));
    if(c.explanation){const el=make('div',undefined,'mc-richtext');appendRich(el,c.explanation);detail.append(make('h3','补充解释'+(bookMode?'（书中观点整理）':'')),el);}
    if(c.example){const el=make('div',undefined,'mc-richtext');appendRich(el,c.example);detail.append(make('h3',bookMode?'业务案例（自编练习，非书中原文）':'例子'),el);}
    if(c.source)detail.append(make('p',(bookMode?'来源小节：':'来源：')+c.source,'mc-source'));
    if(c.note){const el=make('div',undefined,'mc-richtext');appendRich(el,c.note);detail.append(make('h3','个人笔记'),el);}
    if(isPractice(c)){const p=practiceOf(c);detail.append(make('h3','实践状态'),make('p',p.status==='done'?'已完成':'待练习'));if(p.answer){const el=make('div',undefined,'mc-richtext');appendRich(el,p.answer);detail.append(make('h3','个人作答'),el);}}
    if(c.phonetic)detail.append(make('p','音标 '+c.phonetic,'mc-study-english'));
    if(c.phrases)detail.append(make('p','词组 '+c.phrases,'mc-study-english'));
    detail.append(make('p','所属卡册：'+(d?.name||'未知'),'mc-source'));
    wrap.append(detail);
    const actions=make('div',undefined,'mc-toolbar');
    actions.append(action('编辑',()=>{formKind='card';editId=c.id;page='form';render();}),action('返回卡组',()=>{page='deck';render();}));
    wrap.append(actions);
  }

  function renderFormPage({decks,cards}){
    if(formKind==='deck'){
      const wrap=shell('创建卡组',()=>{page='shelf';render();});
      const form=make('form',undefined,'mc-form');
      const [nameWrap,name]=field('卡册名称','',false,'例如：数据产品经理·工作笔记');name.required=true;
      const [catWrap,cat]=field('分类（可选）','书籍学习');cat.placeholder=placeholder;
      form.append(nameWrap,catWrap);
      form.append(action('保存卡组',()=>{try{const title=name.value.trim();if(!title)throw Error('请输入卡组名称');const deck={id:uuid(),name:title,category:cat.value.trim()||'知识',createdAt:stamp(),updatedAt:stamp()};window.LambertData.write('card_decks',[...data().decks,deck]);selected=deck.id;page='deck';notice='本机已保存';render();}catch(error){failure(error);}}));
      wrap.append(form);name.focus();return;
    }
    const card=editId?cards.find(c=>c.id===editId):null;
    if(editId&&!card){page='deck';render();return;}
    const deckId=card?.deckId||selected||decks[0]?.id;
    const deck=decks.find(d=>d.id===deckId);
    const bookLike=!!deck&&(!!deck.book||deck.category==='书籍学习'||cards.some(c=>c.deckId===deck.id&&BOOK_TYPES.includes(c.type)));
    const wrap=shell(card?'编辑卡片':'新建卡片',()=>{page='deck';render();});
    const form=make('form',undefined,'mc-form');
    const deckLabel=make('label','所属卡组','mc-field');const deckSelect=make('select');for(const d of decks)deckSelect.append(new Option(d.name,d.id));deckSelect.value=deckId||'';deckLabel.append(deckSelect);form.append(deckLabel);
    const typeLabel=make('label','卡片类型','mc-field');const typeSelect=make('select');
    const typeOptions=bookLike&&(!card||!card.type||BOOK_TYPES.includes(card.type))?BOOK_TYPES:[LEGACY_CARD_TYPE,...BOOK_TYPES];
    for(const t of typeOptions)typeSelect.append(new Option(t,t));
    typeSelect.value=card?.type||(bookLike?'理解卡':LEGACY_CARD_TYPE);typeLabel.append(typeSelect);form.append(typeLabel);
    const [chapterWrap,chapter]=field('章节','',false,'例如：第3章 需求沟通过程');chapter.value=card?.chapter||'';
    const [frontWrap,front]=field('正面问题',card?.front||'',true);front.required=true;
    const [backWrap,back]=field('背面答案',card?.back||'',true);back.required=true;
    const quizBox=make('div',undefined,'mc-quiz-fields');
    const [optionsWrap,optionsInput]=field('场景选项（每行一个，2–6 个）',(card?.options||[]).join('\n'),true,'例如：\n先查响应体业务码\n重启后端服务\n重新登录');
    const [answerWrap,answerInput]=field('正确选项序号（从 1 开始）',card&&Number.isInteger(card.answer)?String(card.answer+1):'1');
    answerInput.type='number';answerInput.min='1';answerInput.max='6';
    quizBox.append(optionsWrap,answerWrap,make('p','仅场景选择题使用：答错按「忘记」记入错题强化，答对按「记得」安排间隔复习；解析写在「背面答案」与「补充解释」中。','mc-form-tip'));
    const syncTypeFields=()=>{quizBox.hidden=typeSelect.value!=='场景选择题';};
    typeSelect.onchange=syncTypeFields;syncTypeFields();
    const [expWrap,explanation]=field('补充解释',card?.explanation||'',true);
    const [exampleWrap,example]=field('业务案例（自编，非书中原文，可选）',card?.example||'',true);
    const [sourceWrap,source]=field('来源小节',card?.source||'',false,'例如：3.1.3 识别需求背后需要解决的问题');
    const [tagsWrap,tags]=field('标签（逗号分隔）',(card?.tags||[]).join('，'),false,'例如：需求沟通，需求类型');
    const [noteWrap,note]=field('个人笔记（可选，导入更新时保留）',card?.note||'',true);
    const levelLabel=make('label','学习层次（旧版兼容）','mc-field');const level=make('select');for(const v of ['记忆','理解','应用'])level.append(new Option(v,v));level.value=card?.level||'记忆';levelLabel.append(level);
    form.append(deckLabel,typeLabel,chapterWrap,frontWrap,backWrap,quizBox,expWrap,exampleWrap,sourceWrap,tagsWrap,noteWrap,levelLabel);
    const extra=make('details',undefined,'mc-form-extra');extra.append(make('summary','英语卡可选字段（音标 / 词组）'));
    const [phoneticWrap,phonetic]=field('音标',card?.phonetic||'');const [phrasesWrap,phrases]=field('词组',card?.phrases||'',true);extra.append(phoneticWrap,phrasesWrap);form.append(extra);
    form.append(action('保存卡片',()=>{
      try{
        const id=card?.id||uuid();const typeVal=typeSelect.value;
        const input={...(card||{}),id,deckId:deckSelect.value,chapter:chapter.value,front:front.value,back:back.value,explanation:explanation.value,example:example.value,source:source.value,tags:tags.value.split(/[,，]/).map(x=>x.trim()).filter(Boolean),level:level.value,note:note.value,phonetic:phonetic.value,phrases:phrases.value,createdAt:card?.createdAt||stamp(),updatedAt:stamp()};
        if(typeVal==='场景选择题'){input.options=optionsInput.value.split('\n').map(x=>x.trim()).filter(Boolean);input.answer=Number(answerInput.value)-1;}
        else{delete input.options;delete input.answer;}
        if(typeVal===LEGACY_CARD_TYPE)delete input.type;else input.type=typeVal;
        const obj=typeVal===LEGACY_CARD_TYPE?validateCard(input):validateBookCard(input);
        const fresh=data();const next=fresh.cards.some(c=>c.id===obj.id)?fresh.cards.map(c=>c.id===obj.id?obj:c):[...fresh.cards,obj];
        window.LambertData.write('cards',next);
        selected=obj.deckId;editId=null;formKind='card';page='deck';notice='本机已保存';render();
      }catch(error){failure(error);}
    }));
    wrap.append(form);front.focus();
  }

  function renderStats({decks,cards,events}){
    const wrap=shell('学习记录');
    const s=statsFor(cards,events);
    wrap.append(make('p',`今日新学 ${s.newCount} 张 · 复习 ${s.reviewCount} 次 · 当前待复习 ${s.due} 张`));
    const ratings=make('div',undefined,'mc-toolbar');for(const [label] of RATINGS)ratings.append(make('span',label+' '+s.ratings[label]));wrap.append(ratings);
    wrap.append(make('h2','错题强化'));
    if(!s.wrong.length)wrap.append(make('p','暂无错题。评分选择“忘记”或“困难”后，卡片会进入错题强化。'));
    for(const item of s.wrong){
      const d=decks.find(x=>x.id===item.card.deckId);
      const row=make('article',undefined,'mc-row');row.dataset.cardId=item.card.id;
      row.append(make('strong',item.card.front),make('small',[d?.name,item.card.chapter,'忘记/困难 '+item.count+' 次'].filter(Boolean).join(' · ')));
      row.append(action('去强化',()=>{selected=item.card.deckId;page='deck';notice='';render();}));
      wrap.append(row);
    }
    return wrap;
  }

  async function readImportPreview(file){
    if(!file)throw Error('请选择文件');
    if(file.size>2*1024*1024)throw Error('文件超过 2 MB');
    const text=await file.text();
    if(file.name.toLowerCase().endsWith('.json')){
      let doc;try{doc=JSON.parse(text);}catch{throw Error('JSON 解析失败，请检查文件内容');}
      const parsed=normalizeImportDoc(doc);
      if(parsed.kind==='book'){
        const state=data();
        return {kind:'book',doc:parsed,strategy:previewStrategy,plan:planBookImport(parsed,{decks:state.decks,cards:state.cards,events:state.events},{strategy:previewStrategy})};
      }
      if(doc.format!=='lambert-memory-cards'||doc.version!==1||!Array.isArray(doc.cards))throw Error('JSON 格式或版本不支持');
      const state=data();const rows=doc.cards.map(x=>({...x,deck:x.deck||doc.decks?.find(d=>d.id===x.deckId)?.name||''}));
      return buildLegacyPreview(rows,doc,state);
    }
    const lines=parseCsv(text.replace(/^\uFEFF/,''));
    const aliases={卡组:'deck',卡组名称:'deck',正面:'front',问题:'front',背面:'back',答案:'back',解释:'explanation',例子:'example',来源:'source',标签:'tags',层次:'level',音标:'phonetic',章节:'chapter',类型:'type',id:'id'};
    const header=lines.shift()?.map(x=>aliases[x.trim()]||x.trim());
    if(!header?.includes('front')||!header.includes('back'))throw Error('CSV 缺少 front/back 列');
    const rows=lines.filter(x=>x.some(Boolean)).map(row=>Object.fromEntries(header.map((key,i)=>[key,row[i]||''])));
    return buildLegacyPreview(rows,null,data());
  }
  function buildLegacyPreview(rows,backup,state){
    const names=new Map(state.decks.map(d=>[d.name,d.id])),newDecks=[];
    const fallback=state.decks.find(d=>d.id===selected)?.name||'';
    const mapped=rows.map(x=>{
      const title=String(x.deck||fallback).trim();
      if(title&&!names.has(title)){const deck={id:uuid(),name:title,category:'导入',createdAt:stamp(),updatedAt:stamp()};names.set(title,deck.id);newDecks.push(deck);}
      return {...x,deckId:names.get(title)||'',deck:title,tags:Array.isArray(x.tags)?x.tags:String(x.tags||'').split(/[|,，]/).filter(Boolean)};
    });
    return {kind:'legacy',...importPreview(mapped,state.cards),newDecks,backup,strategy:'skip'};
  }
  async function importDeckFromUrl(url,label){
    if(importing)return;
    importing=true;
    root.querySelectorAll('.mc-import-deck-button').forEach(button=>{button.disabled=true;});
    notice='正在读取并导入'+label+'…';showNotice();
    try{
      const response=await fetch(url,{cache:'no-store'});
      if(!response.ok)throw Error('卡册文件加载失败（HTTP '+response.status+'）');
      let raw;try{raw=await response.json();}catch{throw Error('卡册文件不是有效 JSON');}
      const doc=normalizeImportDoc(raw);
      if(doc.kind!=='book')throw Error('卡册文件不是卡片册格式');
      const state=data();
      const plan=planBookImport(doc,{decks:state.decks,cards:state.cards,events:state.events},{strategy:'skip'});
      if(plan.errors.length)throw Error('卡册校验未通过：'+plan.errors[0].message);
      if(plan.deckChanged||plan.counts.added||plan.counts.updated||plan.reviewsToRestore.length){
        window.LambertData.writeMany({card_decks:plan.next.card_decks,cards:plan.next.cards,card_reviews:plan.next.card_reviews});
      }
      const r=plan.counts;
      notice=`${label}导入完成：新增 ${r.added}、更新 ${r.updated}、跳过 ${r.skipped}、失败 ${r.failed}`+(plan.foundDeck?'；已合并到卡组「'+plan.deck.name+'」，保留已有卡片、个人笔记与复习记录':'');
      selected=plan.targetDeckId;preview=null;previewStrategy='skip';page='deck';render();window.scrollTo(0,0);
    }catch(error){
      notice='一键导入失败：'+error.message+'。未写入任何卡片，可重试';showNotice();
    }finally{
      importing=false;
      root.querySelectorAll('.mc-import-deck-button').forEach(button=>{button.disabled=false;});
    }
  }
  const importSampleDeck=()=>importDeckFromUrl(SAMPLE_DECK_URL,'第3章示例卡册');
  const importHttpDeck=()=>importDeckFromUrl(HTTP_DECK_URL,'HTTP 状态码专题');
  function renderImportPage(){
    const wrap=shell('导入卡册',()=>{if(selected){page='deck';}else{page='shelf';}render();});
    wrap.append(make('p','支持 v2 书籍卡册 JSON（推荐，含章节、类型、来源小节与重复更新）、旧版 v1 JSON 与 CSV。先预览卡册、章节、数量、样例和全部校验错误，确认后才会写入本机并进入同步队列。'));
    const templates=make('div',undefined,'mc-toolbar mc-toolbar-secondary');
    const templateCard={id:'sample-001',deckId:'sample-deck',chapter:'第1章 示例章节',type:'理解卡',front:'示例问题',back:'示例答案',explanation:'补充解释',source:'1.1 示例小节',tags:['示例'],example:'自编业务案例（非书中原文）'};
    const templateDoc={format:'lambert-memory-cards',version:CARD_FORMAT_VERSION,kind:'book-deck',deck:{id:'book-sample',name:'示例卡册',category:'书籍学习',book:'示例书名',author:'示例作者'},cards:[templateCard]};
    templates.append(action('一键导入第3章示例卡册（15 张）',importSampleDeck,'mc-import-sample mc-import-deck-button mc-primary'));
    templates.append(action('一键导入 HTTP 状态码专题（18 状态码 + 18 场景题）',importHttpDeck,'mc-import-http mc-import-deck-button'));
    templates.append(action('下载 v2 JSON 模板',()=>download('book-cards-template-v2.'+'json',JSON.stringify(templateDoc,null,2),'application/json')));
    templates.append(action('下载 CSV 模板',()=>download('memory-cards-template.csv',cardsToCsv({id:'sample-deck',name:'示例卡组'},[templateCard]),'text/csv')));
    wrap.append(templates);
    const fileLabel=make('label','选择 JSON / CSV 文件','mc-file-field');const fileInput=make('input');fileInput.type='file';fileInput.id='mcImportFile';fileInput.accept='.json,.csv,application/json,text/csv';
    fileLabel.append(fileInput);wrap.append(fileLabel);
    const box=make('div',undefined,'mc-preview');wrap.append(box);
    fileInput.onchange=async()=>{
      preview=null;importing=false;box.replaceChildren();
      try{preview=await readImportPreview(fileInput.files[0]);renderImportPreview(wrap);}
      catch(error){notice='导入预览失败：'+error.message;preview=null;showNotice();}
    };
    if(preview)renderImportPreview(wrap);
  }
  function renderImportPreview(wrap){
    const box=wrap.querySelector('.mc-preview');if(!box)return;box.replaceChildren();
    if(!preview){return;}
    if(preview.kind==='book'){
      const plan=preview.plan;
      box.append(make('h2','导入预览：'+(plan.deck.name||'')));
      box.append(make('p',`${plan.foundDeck?'导入到已有卡册':'将新建卡册'} · 文件共 ${plan.total} 条 · 有效 ${plan.total-plan.errors.length} · 新增 ${plan.counts.added} · 更新 ${plan.counts.updated} · 跳过 ${plan.counts.skipped} · 失败 ${plan.counts.failed}`));
      if(plan.deck.book||plan.deck.author)box.append(make('p',[plan.deck.book?'《'+plan.deck.book+'》':'',plan.deck.author||''].filter(Boolean).join(' · '),'mc-preview-meta'));
      if(plan.chapters.length){
        box.append(make('h3',`章节（${plan.chapters.length}）`));
        const chapters=make('div',undefined,'mc-preview-chapters');
        for(const ch of plan.chapters){const parts=BOOK_TYPES.filter(t=>ch[t]).map(t=>`${t} ${ch[t]}`).join(' · ');chapters.append(make('p',`${ch.chapter}：${ch.count} 张${parts?'（'+parts+'）':''}`));}
        box.append(chapters);
      }
      if(plan.total-plan.errors.length){const parts=BOOK_TYPES.filter(t=>plan.typeCounts[t]).map(t=>`${t} ${plan.typeCounts[t]}`).join(' · ');if(parts)box.append(make('p','类型合计：'+parts));}
      if(plan.samples.length){
        box.append(make('h3','样例'));
        const list=make('div',undefined,'mc-preview-samples');
        for(const s of plan.samples)list.append(make('p',`[${s.type}] ${s.chapter} · ${s.id}：${s.front.slice(0,80)}${s.front.length>80?'…':''}`));
        box.append(list);
      }
      if(plan.existingDuplicates)box.append(make('p',`已存在同 ID 卡片 ${plan.existingDuplicates} 张，其中内容相同 ${plan.identicalDuplicates} 张。`,'mc-preview-duplicates'));
      if(plan.existingDuplicates){
        const strategyLabel=make('label','重复卡片处理','mc-field mc-strategy-field');
        const select=make('select');select.id='mcImportStrategy';
        select.append(new Option('跳过重复（保留原内容与学习记录）','skip'),new Option('更新卡片内容（保留个人笔记、作答与复习记录）','update'));
        select.value=preview.strategy;
        select.onchange=()=>{
          try{
            preview.strategy=select.value;const state=data();
            preview.plan=planBookImport(preview.doc,{decks:state.decks,cards:state.cards,events:state.events},{strategy:preview.strategy});
            renderImportPreview(wrap);
          }catch(error){notice='预览更新失败：'+error.message;showNotice();}
        };
        strategyLabel.append(select);box.append(strategyLabel);
      }
      if(plan.errors.length){
        box.append(make('h3',`校验失败（${plan.errors.length}），请修正后重新导入`));
        const errors=make('ul',undefined,'mc-error-list');
        for(const error of plan.errors)errors.append(make('li',`第 ${error.row} 张${error.id?'（'+error.id+'）':''}${error.field?' ['+error.field+']':''}：${error.message}`));
        box.append(errors);
      }
      if(plan.reviewsToRestore.length)box.append(make('p',`将恢复复习事件 ${plan.reviewsToRestore.length} 条。`));
      const confirm=action(`确认导入（新增 ${plan.counts.added} · 更新 ${plan.counts.updated} · 跳过 ${plan.counts.skipped} · 失败 ${plan.counts.failed}）`,()=>confirmBookImport(wrap),'mc-primary mc-confirm-import');
      confirm.disabled=importing;box.append(confirm);
      return;
    }
    // Legacy v1 JSON / CSV preview
    const p=preview;
    box.append(make('h2','旧版导入预览'));
    box.append(make('p',`共 ${p.valid.length+p.duplicates.length+p.errors.length} 条 · 新增 ${p.valid.length} · 跳过重复 ${p.duplicates.length} · 失败 ${p.errors.length} · 新卡组 ${p.newDecks.length}`));
    box.append(make('p','旧版格式按“卡组 + 正面问题”识别重复，默认跳过重复，不覆盖现有卡片。','mc-preview-meta'));
    if(p.errors.length){
      box.append(make('h3',`校验失败（${p.errors.length}）`));
      const errors=make('ul',undefined,'mc-error-list');for(const error of p.errors)errors.append(make('li',`第 ${error.row} 行：${error.message}`));box.append(errors);
    }
    if(p.valid.length){
      box.append(make('h3','样例'));
      const samples=make('div',undefined,'mc-preview-samples');for(const item of p.valid.slice(0,5))samples.append(make('p',`第 ${item.row} 行：${item.card.front.slice(0,80)}${item.card.front.length>80?'…':''}`));box.append(samples);
    }
    const confirm=action(`确认导入（新增 ${p.valid.length} · 跳过 ${p.duplicates.length} · 失败 ${p.errors.length}）`,()=>confirmLegacyImport(wrap),'mc-primary mc-confirm-import');
    confirm.disabled=importing;box.append(confirm);
  }
  function confirmBookImport(wrap){
    if(importing||!preview||preview.kind!=='book')return;
    importing=true;
    try{
      const state=data();
      const plan=planBookImport(preview.doc,{decks:state.decks,cards:state.cards,events:state.events},{strategy:preview.strategy});
      const before=preview.plan.counts,after=plan.counts;
      if(['added','updated','skipped','failed'].some(key=>before[key]!==after[key])||plan.existingDuplicates!==preview.plan.existingDuplicates){
        preview.plan=plan;notice='数据已变化，已刷新预览，请确认后再导入';renderImportPreview(wrap);showNotice();return;
      }
      if(plan.deckChanged||plan.counts.added||plan.counts.updated||plan.reviewsToRestore.length){
        window.LambertData.writeMany({card_decks:plan.next.card_decks,cards:plan.next.cards,card_reviews:plan.next.card_reviews});
      }
      const r=plan.counts;
      notice=`导入完成：新增 ${r.added}、更新 ${r.updated}、跳过 ${r.skipped}、失败 ${r.failed}`+(plan.deckChanged&&!plan.foundDeck?'；新卡册已创建':'')+(plan.reviewsToRestore.length?`；恢复复习事件 ${plan.reviewsToRestore.length} 条`:'');
      selected=plan.targetDeckId;preview=null;previewStrategy='skip';page='deck';render();
    }catch(error){notice='导入失败：'+error.message+'。未写入任何卡片，可重试';showNotice();}
    finally{importing=false;const button=wrap?.querySelector('.mc-confirm-import');if(button)button.disabled=false;}
  }
  function confirmLegacyImport(wrap){
    if(importing||!preview||preview.kind!=='legacy')return;
    importing=true;
    try{
      const state=data(),idMap=new Map();
      const fresh=preview.valid.map(({card})=>{const id=uuid();if(card.id)idMap.set(card.id,id);return {...card,id,createdAt:stamp(),updatedAt:stamp()};});
      const reviewMap=new Map(),restored=[];
      if(preview.backup?.reviews&&!Array.isArray(preview.backup.reviews))throw Error('JSON 复习记录必须是数组');
      for(const event of preview.backup?.reviews||[]){if(!event||typeof event.id!=='string'||typeof event.cardId!=='string'||!Number.isFinite(new Date(event.reviewedAt).getTime())||(!event.undoOf&&!RATINGS.some(([,rating])=>rating===event.rating)))throw Error('JSON 中存在格式错误的复习事件');if(idMap.has(event.cardId)){if(reviewMap.has(event.id))throw Error('JSON 中存在重复复习事件 ID');reviewMap.set(event.id,uuid());}}
      for(const event of preview.backup?.reviews||[]){if(!idMap.has(event.cardId)||!reviewMap.has(event.id))continue;if(event.undoOf&&!reviewMap.has(event.undoOf))throw Error('JSON 撤销事件缺少目标评分');restored.push({...event,id:reviewMap.get(event.id),cardId:idMap.get(event.cardId),deckId:fresh.find(c=>c.id===idMap.get(event.cardId))?.deckId,undoOf:event.undoOf?reviewMap.get(event.undoOf):undefined});}
      window.LambertData.writeMany({card_decks:[...state.decks,...preview.newDecks],cards:[...state.cards,...fresh],card_reviews:[...state.events,...restored]});
      notice=`导入完成：新增 ${fresh.length}、更新 0、跳过 ${preview.duplicates.length}、失败 ${preview.errors.length}${restored.length?`；恢复复习事件 ${restored.length} 条`:''}`;
      selected=preview.newDecks[0]?.id||selected||fresh[0]?.deckId||state.decks[0]?.id||'';
      preview=null;page=selected?'deck':'shelf';render();
    }catch(error){notice='导入失败：'+error.message+'。未写入任何卡片，可重试';showNotice();}
    finally{importing=false;const button=wrap?.querySelector('.mc-confirm-import');if(button)button.disabled=false;}
  }

  function flushPracticeAnswer(){
    if(practiceSaveTimer){clearTimeout(practiceSaveTimer);practiceSaveTimer=null;}
    const textarea=root.querySelector('#mcPracticeAnswer');
    if(textarea&&practiceId)savePracticeAnswer(practiceId,textarea.value);
  }
  function updatePracticeSaveLabel(text){
    const el=root.querySelector('#mcPracticeSaveState');if(el)el.textContent=text;
  }
  function savePracticeAnswer(cardId,text){
    try{
      const state=data();const card=state.cards.find(c=>c.id===cardId);
      if(!card||!isPractice(card))throw Error('实践卡不存在');
      const prev=practiceOf(card);
      if(prev.answer===text)return;
      const updated={...card,practice:{...prev,answer:text,updatedAt:stamp()}};
      window.LambertData.write('cards',state.cards.map(c=>c.id===cardId?updated:c));
      if(current?.id===cardId)current=updated;
      updatePracticeSaveLabel('作答已保存到本机 · '+fmt(updated.practice.updatedAt));
      updateSyncWidgets();
    }catch(error){
      updatePracticeSaveLabel('保存失败：'+error.message+'（内容仍在文本框中）');
      notice='保存失败：'+error.message;showNotice();
    }
  }
  function togglePracticeStatus(cardId){
    try{
      const state=data();const card=state.cards.find(c=>c.id===cardId);
      if(!card||!isPractice(card))throw Error('实践卡不存在');
      const prev=practiceOf(card);const next=prev.status==='done'?'todo':'done';
      const updated={...card,practice:{...prev,status:next,updatedAt:stamp()}};
      window.LambertData.write('cards',state.cards.map(c=>c.id===cardId?updated:c));
      current=updated;notice=next==='done'?'已标记为已完成（仅记录实践进度，不代表评分掌握）':'已改回待练习';render();
    }catch(error){notice='保存失败：'+error.message;showNotice();}
  }
  function movePractice(delta){
    flushPracticeAnswer();
    const state=data();const list=state.cards.filter(c=>c.deckId===selected&&isPractice(c));
    const index=list.findIndex(c=>c.id===practiceId);const next=list[index+delta];
    if(!next)return;
    practiceId=next.id;answer=false;current=next;notice='';saveStudySession();render();window.scrollTo(0,0);
  }

  function appendBookBlocks(item,c,bookMode=false){
    if(c.explanation){const block=make('section',undefined,'mc-study-extra');block.append(make('h2','补充解释'+(bookMode?'（书中观点整理）':'')));const body=make('div',undefined,'mc-richtext');appendRich(body,c.explanation);block.append(body);item.append(block);}
    if(c.example){const block=make('section',undefined,'mc-study-extra');block.append(make('h2',bookMode?'业务案例（自编练习，非书中原文）':'例子'));const body=make('div',undefined,'mc-richtext');appendRich(body,c.example);block.append(body);item.append(block);}
    if(c.source){const block=make('section',undefined,'mc-study-extra');block.append(make('h2',bookMode?'来源小节':'来源'),make('p',c.source,'mc-source'));item.append(block);}
    if(c.note){const block=make('section',undefined,'mc-study-extra');block.append(make('h2','个人笔记'));const body=make('div',undefined,'mc-richtext');appendRich(body,c.note);block.append(body);item.append(block);}
    if(c.phonetic)item.append(make('p','音标 '+c.phonetic,'mc-study-english'));
    if(c.phrases)item.append(make('p','词组 '+c.phrases,'mc-study-english'));
    if(c.phonetic||c.phrases)item.append(action('朗读英语',()=>speak(c),'mc-study-speak'));
  }
  function speak(c){
    if(!('speechSynthesis' in window)){notice='此设备不支持发音，卡片学习不受影响';showNotice();return;}
    try{const utterance=new SpeechSynthesisUtterance(c.front+' '+(c.phrases||'')+' '+(c.example||''));utterance.lang='en-US';speechSynthesis.speak(utterance);}catch{notice='发音暂不可用，卡片学习不受影响';showNotice();}
  }

  function renderStudy(state){
    const {decks,cards,events}=state;
    const d=decks.find(x=>x.id===selected);
    if(!d){clearStudySession();last=null;current=null;answer=false;page='shelf';selected='';studyMode='queue';studyChapter='';hardQueue=[];practiceId='';render();return;}
    const own=cards.filter(c=>c.deckId===d.id);
    if(studyMode==='practice'){
      const practiceCards=own.filter(isPractice);
      if(!practiceCards.length){notice='这个卡组还没有实践卡';page='deck';render();return;}
      let index=practiceCards.findIndex(c=>c.id===practiceId);
      if(index<0){index=0;practiceId=practiceCards[0].id;saveStudySession();}
      renderPracticeScreen(d,practiceCards,practiceCards[index],index,events);return;
    }
    const scope=own.filter(c=>!isPractice(c)&&(!studyChapter||chapterKey(c)===studyChapter));
    const limit=Number((window.LambertPrivateStorage||localStorage).getItem('memory_new_limit_v1')??10);
    let q,remaining,hasQueue;
    if(studyMode==='hard'){
      const byId=new Map(scope.map(c=>[c.id,c]));
      hardQueue=hardQueue.filter(id=>byId.has(id));
      const list=hardQueue.map(id=>byId.get(id)).filter(Boolean);
      if(current&&!byId.has(current.id))current=null;
      if(!current&&list.length)current=list[0];
      remaining=list.length;hasQueue=list.length>0;
      q={due:[],newCards:[],all:list.map(c=>({card:c}))};
    }else{
      q=queueFor(own,events,selected,new Date(),limit,studyChapter||null);
      if(!current||(!answer&&!q.all.some(x=>x.card.id===current.id)))current=q.all[0]?.card||null;
      if(current&&!answer&&!q.all.some(x=>x.card.id===current.id))current=q.all[0]?.card||null;
      hasQueue=q.all.length>0;
      remaining=q.all.length+((answer&&current&&!q.all.some(x=>x.card.id===current.id))?1:0);
    }
    const scopeIds=new Set(scope.map(c=>c.id));
    const active=scope.flatMap(c=>effectiveEvents(events,c.id));
    const sessionEvents=active.filter(e=>new Date(e.reviewedAt).getTime()>=new Date(studyStartedAt||0).getTime());
    if(!last||last.deckId!==d.id)last=sessionEvents.slice().sort((a,b)=>new Date(b.reviewedAt)-new Date(a.reviewedAt))[0]||null;
    const done=new Set(sessionEvents.filter(e=>scopeIds.has(e.cardId)).map(e=>e.cardId)).size;
    root.replaceChildren();
    const wrap=make('div',undefined,'mc-study-layout');
    const top=make('header',undefined,'mc-study-top');
    const back=action('← 返回卡组',leaveStudy,'mc-study-back');
    const deckTitle=d.name+(studyMode==='hard'?' · 错题强化':(studyChapter?' · '+studyChapter:''));
    const deckName=make('strong',deckTitle,'mc-study-deck-name');
    const right=make('div',undefined,'mc-study-top-right');
    const settings=make('div',undefined,'mc-study-settings');settings.hidden=true;settings.setAttribute('role','dialog');settings.setAttribute('aria-label','学习设置');
    const limitLabel=make('label','每日新卡上限','mc-study-limit');const limitInput=make('input');limitInput.type='number';limitInput.min='0';limitInput.max='100';limitInput.value=String(limit);
    limitInput.addEventListener('change',()=>{(window.LambertPrivateStorage||localStorage).setItem('memory_new_limit_v1',String(Math.min(100,Math.max(0,Number(limitInput.value)||0))));render();});limitLabel.append(limitInput);
    settings.append(limitLabel,make('small','调整后立即影响本轮可学新卡数量。'));
    const settingsButton=action('设置',()=>{const open=settings.hidden;settings.hidden=!open;settingsButton.setAttribute('aria-expanded',String(open));if(open)settings.querySelector('input')?.focus();},'mc-study-settings-button');
    settingsButton.setAttribute('aria-expanded','false');settingsButton.setAttribute('aria-haspopup','dialog');
    right.append(syncWidget('mc-study-sync'),settingsButton);top.append(back,deckName,right);wrap.append(top,settings);
    const progress=make('section',undefined,'mc-study-progress');
    const count=make('span','本轮已完成 '+done+' · 剩余 '+remaining,'mc-study-count');
    const detail=make('span',studyMode==='hard'?'错题 '+hardQueue.length+' 张':('到期 '+q.due.length+' · 新卡 '+q.newCards.length+(studyChapter?' · 仅本章':'')),'mc-study-count-detail');
    const track=make('div',undefined,'mc-study-track');track.setAttribute('role','progressbar');track.setAttribute('aria-label','本轮进度');track.setAttribute('aria-valuenow',String(done));track.setAttribute('aria-valuemax',String(done+remaining));
    const fill=make('div',undefined,'mc-study-fill');fill.style.width=(done+remaining?done/(done+remaining)*100:100)+'%';track.append(fill);progress.append(count,detail,track);wrap.append(progress);
    const message=make('p',notice,'mc-notice');message.setAttribute('role','status');message.setAttribute('aria-live','polite');wrap.append(message);
    if(scope.some(isStatusCard))wrap.append(make('p','排查提示：'+STATUS_BOUNDARY,'mc-topic-banner'));
    if(!hasQueue&&!(answer&&current)){
      const doneCard=make('section',undefined,'mc-study-complete');
      doneCard.append(make('div','✓','mc-study-complete-icon'),make('h1',studyMode==='hard'?'错题强化完成':(sessionEvents.length?'本轮学习完成':'暂无待学习卡片')));
      const newCount=sessionEvents.filter(e=>e.wasNew).length,reviewCount=sessionEvents.filter(e=>!e.wasNew).length,forgot=sessionEvents.filter(e=>e.rating===RATINGS[0][1]).length;
      doneCard.append(make('p','新学 '+newCount+' 张 · 复习 '+reviewCount+' 次 · 选择“忘记” '+forgot+' 次'));
      doneCard.append(make('small','下次到期时间请查看卡组中的待复习数量。'));
      doneCard.append(action('返回卡组',leaveStudy,'mc-primary'));
      if(last)doneCard.append(action('撤销上次评分',undo,'mc-study-undo'));
      wrap.append(doneCard);root.append(wrap);return;
    }
    const c=current;
    const bookMode=d.category==='书籍学习';
    const quiz=isQuizCard(c);
    const quizRevealed=quiz&&answer&&quizPick!==null;
    const revealed=quiz?quizRevealed:answer;
    const stage=make('div',undefined,'mc-study-stage');
    const item=make('article',undefined,'mc-study-card mc-study-focus-card'+(revealed?' mc-study-revealed':''));
    const meta=make('div',undefined,'mc-study-meta');
    meta.append(make('span',cardTypeLabel(c)));
    if(c.chapter)meta.append(make('span',c.chapter));
    if(c.tags?.length)meta.append(make('span',c.tags.slice(0,4).join(' · ')+(c.tags.length>4?' …':'')));
    item.append(meta);
    const isLong=quiz?(c.front.length>42||c.front.includes('\n')):(!c.code&&(c.front.length>42||c.front.includes('\n')||c.front.includes('```')));
    const question=make('div',undefined,'mc-study-question'+(isLong?' mc-study-question-long':''));appendQuestionContent(question,c);item.append(question);
    if(quiz&&Array.isArray(c.options)){
      const options=make('div',undefined,'mc-quiz-options');
      c.options.forEach((text,index)=>{
        const selected=quizRevealed&&quizPick===index;
        const isCorrect=index===c.answer;
        const cls='mc-quiz-option'+(quizRevealed?(isCorrect?' mc-quiz-correct':(selected?' mc-quiz-wrong':' mc-quiz-dim')):'')+(selected?' mc-quiz-selected':'');
        const button=action('',()=>pickQuiz(index),cls);button.dataset.index=String(index);button.disabled=quizRevealed;
        button.setAttribute('aria-label','选项 '+String.fromCharCode(65+index)+'：'+text);
        button.append(make('span',String.fromCharCode(65+index),'mc-quiz-letter'),make('span',text,'mc-quiz-text'));
        options.append(button);
      });
      item.append(options);
    }
    if(quizRevealed){
      const correct=quizPick===c.answer;
      const result=make('div',undefined,'mc-quiz-result '+(correct?'mc-quiz-result-correct':'mc-quiz-result-wrong'));
      result.append(make('strong',correct?'✓ 回答正确':'✗ 回答错误'),make('span','正确答案：'+String.fromCharCode(65+c.answer)+'. '+c.options[c.answer]));
      item.append(result);
      item.append(make('div','答案与解析','mc-study-answer-label'));
      const answerBox=make('div',undefined,'mc-study-answer');appendAnswerContent(answerBox,c.back);item.append(answerBox);
      if(isStatusCard(c)&&!String(c.back||'').includes('边界提醒'))item.append(make('p','排查提示：'+STATUS_BOUNDARY,'mc-boundary-note'));
      appendBookBlocks(item,c,bookMode);
    }else if(answer&&!quiz){
      item.append(make('div','答案'+(bookMode?'（书中观点）':''),'mc-study-answer-label'));
      const answerBox=make('div',undefined,'mc-study-answer');appendAnswerContent(answerBox,c.back);item.append(answerBox);
      if(isStatusCard(c)&&!String(c.back||'').includes('边界提醒'))item.append(make('p','排查提示：'+STATUS_BOUNDARY,'mc-boundary-note'));
      appendBookBlocks(item,c,bookMode);
    }else if(!quiz){
      item.append(make('p','先尝试回忆，再查看答案','mc-study-hint'));
      item.append(action('查看答案',()=>{answer=true;render();},'mc-primary mc-study-flip'),make('small','空格键翻面','mc-study-keyhint'));
    }else{
      item.append(make('p','选择一个最合适的选项，答完立即显示对错与解析','mc-study-hint'));
      item.append(make('small','数字键 1–4 选择选项','mc-study-keyhint'));
    }
    stage.append(item);wrap.append(stage);
    if(quizRevealed){
      const correct=quizPick===c.answer;
      wrap.append(action(correct?'下一题 →':'记入错题并继续 →',()=>score(c,correct?RATINGS[2][1]:RATINGS[0][1]),'mc-primary mc-quiz-next'));
      wrap.append(make('small','答对按「记得」、答错按「忘记」记录；Enter 继续。答错会进入错题强化。','mc-quiz-keyhint'));
    }else if(answer){
      const scores=make('div',undefined,'mc-scores');
      for(const [index,r] of intervals(c,events).entries()){
        const button=action('',()=>score(c,r.rating),'mc-score mc-score-'+index);
        button.append(make('strong',r.label),make('small',intervalText(r.interval)));
        button.setAttribute('aria-label',r.label+'，下次复习约 '+intervalText(r.interval));scores.append(button);
      }
      wrap.append(scores);
    }
    if(last)wrap.append(action('↶ 撤销上次评分',undo,'mc-study-undo'));
    root.append(wrap);
  }

  function pickQuiz(index){
    if(locked||answer||!current||!isQuizCard(current))return;
    if(!Number.isInteger(index)||index<0||index>=(current.options||[]).length)return;
    quizPick=index;answer=true;render();
  }

  function renderPracticeScreen(d,practiceCards,c,index,events){
    const practice=practiceOf(c);const doneCount=practiceCards.filter(x=>practiceOf(x).status==='done').length;
    root.replaceChildren();
    const wrap=make('div',undefined,'mc-study-layout');
    const top=make('header',undefined,'mc-study-top');
    const back=action('← 返回卡组',leaveStudy,'mc-study-back');
    const deckName=make('strong',d.name+' · 实践练习','mc-study-deck-name');
    const right=make('div',undefined,'mc-study-top-right');right.append(syncWidget('mc-study-sync'));
    top.append(back,deckName,right);wrap.append(top);
    const progress=make('section',undefined,'mc-study-progress');
    progress.append(make('span',`第 ${index+1}/${practiceCards.length} 张 · 已完成 ${doneCount}/${practiceCards.length}`,'mc-study-count'),make('span','查看参考做法不会自动标记完成','mc-study-count-detail'));
    const track=make('div',undefined,'mc-study-track');const fill=make('div',undefined,'mc-study-fill');fill.style.width=(practiceCards.length?doneCount/practiceCards.length*100:0)+'%';track.append(fill);progress.append(track);wrap.append(progress);
    const message=make('p',notice,'mc-notice');message.setAttribute('role','status');message.setAttribute('aria-live','polite');wrap.append(message);
    const stage=make('div',undefined,'mc-study-stage');
    const item=make('article',undefined,'mc-study-card mc-study-focus-card mc-practice-card'+(answer?' mc-study-revealed':''));
    const meta=make('div',undefined,'mc-study-meta');meta.append(make('span','实践卡'));if(c.chapter)meta.append(make('span',c.chapter));if(c.tags?.length)meta.append(make('span',c.tags.join(' · ')));
    meta.append(make('span',practice.status==='done'?'已完成':'待练习','mc-practice-badge'+(practice.status==='done'?' mc-practice-badge-done':'')));
    item.append(meta);
    const isLong=c.front.length>42||c.front.includes('\n')||c.front.includes('```');
    const question=make('div',undefined,'mc-study-question'+(isLong?' mc-study-question-long':''));appendRich(question,c.front);item.append(question);
    item.append(make('p','先写下你的做法或检查清单，再查看参考做法；翻看答案不会自动标记完成。','mc-study-hint'));
    const answerWrap=make('div',undefined,'mc-practice-answer-wrap');
    const label=make('label','个人作答（自动保存到本机并同步）','mc-practice-label');
    const textarea=make('textarea',undefined,'mc-practice-answer');textarea.id='mcPracticeAnswer';textarea.rows=6;textarea.placeholder='写下你的分析思路、口径、判断步骤或 SQL 草稿…';textarea.value=practice.answer;
    textarea.oninput=()=>{
      clearTimeout(practiceSaveTimer);const value=textarea.value;
      practiceSaveTimer=setTimeout(()=>{practiceSaveTimer=null;savePracticeAnswer(c.id,value);},600);
    };
    textarea.onblur=()=>{clearTimeout(practiceSaveTimer);practiceSaveTimer=null;savePracticeAnswer(c.id,textarea.value);};
    const saveLabel=make('small',practice.updatedAt?'作答已保存到本机 · '+fmt(practice.updatedAt):'尚未保存作答','mc-practice-save-state');saveLabel.id='mcPracticeSaveState';
    label.append(textarea);answerWrap.append(label,saveLabel);item.append(answerWrap);
    const actions=make('div',undefined,'mc-practice-actions');
    actions.append(action(answer?'收起参考做法':'查看参考做法',()=>{flushPracticeAnswer();answer=!answer;render();},'mc-practice-flip'));
    actions.append(action(practice.status==='done'?'改回待练习':'标记已完成',()=>{flushPracticeAnswer();togglePracticeStatus(c.id);},'mc-primary mc-practice-status-btn'));
    item.append(actions);
    if(answer){
      item.append(make('div','参考做法（书中观点）','mc-study-answer-label'));
      const answerBox=make('div',undefined,'mc-study-answer');appendRich(answerBox,c.back);item.append(answerBox);
      appendBookBlocks(item,c,d.category==='书籍学习');
      if(c.note){/* already appended by appendBookBlocks */}
    }
    stage.append(item);wrap.append(stage);
    const nav=make('div',undefined,'mc-practice-nav');
    if(index>0)nav.append(action('← 上一张实践卡',()=>movePractice(-1)));
    if(index<practiceCards.length-1)nav.append(action('下一张实践卡 →',()=>movePractice(1)));
    if(nav.childElementCount)wrap.append(nav);
    root.append(wrap);
  }

  function score(c,rating){
    if(locked||!answer||studyMode==='practice')return;locked=true;
    try{
      const state=data();const wasNew=scheduleFor(c,state.events).isNew;
      const event={id:uuid(),cardId:c.id,deckId:c.deckId,rating,wasNew,reviewedAt:stamp()};
      window.LambertData.write('card_reviews',[...state.events,event]);
      last=event;if(studyMode==='hard')hardQueue=hardQueue.filter(id=>id!==c.id);
      current=null;answer=false;quizPick=null;notice='';saveStudySession();render();window.scrollTo(0,0);
    }catch(error){notice='评分失败：'+error.message;showNotice();}
    finally{locked=false;}
  }
  function undo(){
    if(locked||!last)return;locked=true;
    try{
      const state=data();if(state.events.some(event=>event.undoOf===last.id))throw Error('这次评分已撤销');
      const event={id:uuid(),cardId:last.cardId,deckId:last.deckId,undoOf:last.id,reviewedAt:stamp()};
      window.LambertData.write('card_reviews',[...state.events,event]);
      const card=state.cards.find(c=>c.id===last.cardId)||null;
      if(studyMode==='hard'&&card&&!hardQueue.includes(card.id))hardQueue=[card.id,...hardQueue];
      current=card;last=null;
      if(isQuizCard(card)){answer=false;quizPick=null;}else answer=true;
      notice='已撤销评分并恢复卡片';saveStudySession();render();window.scrollTo(0,0);
    }catch(error){notice='撤销失败：'+error.message;showNotice();}
    finally{locked=false;}
  }

  document.addEventListener('keydown',event=>{
    if(suspended||!root.classList.contains('activeView')||page!=='study'||studyMode==='practice'||event.repeat||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)||!root.querySelector('.mc-study-settings')?.hidden)return;
    const quiz=isQuizCard(current);
    if(quiz&&!answer){
      if(/^[1-4]$/.test(event.key)){event.preventDefault();pickQuiz(Number(event.key)-1);}
      return;
    }
    if(quiz&&answer){
      if(event.key==='Enter'&&quizPick!==null&&current){event.preventDefault();score(current,quizPick===current.answer?RATINGS[2][1]:RATINGS[0][1]);}
      return;
    }
    if(event.code==='Space'&&!answer){event.preventDefault();answer=true;render();}
    if(answer&&/^[1-4]$/.test(event.key)){event.preventDefault();if(current)score(current,RATINGS[Number(event.key)-1][1]);}
  });
  window.addEventListener('lambert-workspace-refresh',()=>{
    if(page==='study'){notice='云端有更新，结束当前卡片后返回刷新';showNotice();return;}
    render();
  });
  window.addEventListener('lambert-sync-state',updateSyncWidgets);
  window.addEventListener('lambert-save-state',updateSyncWidgets);
  window.addEventListener('online',updateSyncWidgets);
  window.addEventListener('offline',updateSyncWidgets);
  let wasActive=root.classList.contains('activeView');
  new MutationObserver(()=>{const isActive=root.classList.contains('activeView');if(!suspended&&page==='study'&&wasActive&&!isActive)leaveStudy();wasActive=isActive;}).observe(root,{attributes:true,attributeFilter:['class']});
  try{
    const saved=JSON.parse(sessionStorage.getItem(resumeKey())||'null');
    if(saved?.deckId&&Number.isFinite(new Date(saved.startedAt).getTime())){
      selected=saved.deckId;studyStartedAt=saved.startedAt;studyMode=['queue','hard','practice'].includes(saved.mode)?saved.mode:'queue';studyChapter=saved.chapter||'';
      hardQueue=Array.isArray(saved.hardQueue)?saved.hardQueue:[];practiceId=saved.practiceId||'';page='study';
    }
  }catch{}
  render();
  return {
    show(){suspended=false;root.classList.add('activeView');render();},
    hide(){if(suspended)return;suspended=true;root.classList.remove('activeView');leaveStudyChrome();flushPracticeAnswer();},
    active(){return !suspended&&root.classList.contains('activeView');}
  };
}
