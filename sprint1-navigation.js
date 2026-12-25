// Sprint 1 navigation: regroup existing buttons without replacing IDs or event handlers.
(function(){
  const aside=document.querySelector('.shell>aside'),nav=aside?.querySelector('nav');
  if(!nav)return;
  nav.classList.add('s1-nav');
  nav.id='s1PrimaryNav';
  const groups=[
    {id:'work',title:'执行区',pages:['home','projects','tasks','review']},
    {id:'growth',title:'成长区',pages:['writing','reading','english','memory-cards']},
    {id:'tools',title:'工具区',pages:['knowledge','logistics','master','settings','ai-studio']}
  ];
  const names={home:'今日总览',projects:'项目看板',tasks:'任务中心',review:'每日复盘',writing:'每日记录',reading:'每日阅读',english:'英语学习','memory-cards':'记忆卡片',knowledge:'常用链接',logistics:'物流Draw',master:'画Master',settings:'设置','ai-studio':'AI 接班工作室'};
  const icons={home:'⌂',projects:'▦',tasks:'☑',review:'◷',writing:'✎',reading:'▤',english:'◎','memory-cards':'▣',knowledge:'↗',logistics:'◇',master:'▧',settings:'⚙','ai-studio':'✦'};
  const stored=(()=>{try{return JSON.parse((window.LambertPrivateStorage||localStorage).getItem('s1_nav_groups_v1'))||{}}catch{return {}}})();
  // Desktop compact rail: persist only presentation state, never alter module data.
  const COLLAPSE_KEY='s1_sidebar_collapsed_v1';
  const readCollapsed=()=>{try{return (window.LambertPrivateStorage||localStorage).getItem(COLLAPSE_KEY)==='true'}catch{return false}};
  const saveCollapsed=value=>{try{(window.LambertPrivateStorage||localStorage).setItem(COLLAPSE_KEY,String(value))}catch{}};
  const desktopToggle=document.createElement('button');
  desktopToggle.type='button';
  desktopToggle.id='s1SidebarToggle';
  desktopToggle.className='s1-sidebar-toggle';
  desktopToggle.setAttribute('aria-controls','s1PrimaryNav');
  const applyCollapsed=collapsed=>{
    document.body.classList.toggle('s1-sidebar-collapsed',collapsed);
    desktopToggle.setAttribute('aria-expanded',String(!collapsed));
    desktopToggle.setAttribute('aria-label',collapsed?'展开左侧菜单栏':'收起左侧菜单栏');
    desktopToggle.title=collapsed?'展开左侧菜单栏':'收起左侧菜单栏';
    desktopToggle.textContent=collapsed?'>':'<';
  };
  desktopToggle.addEventListener('click',()=>{
    const next=!document.body.classList.contains('s1-sidebar-collapsed');
    applyCollapsed(next);
    saveCollapsed(next);
  });
  aside.appendChild(desktopToggle);
  applyCollapsed(readCollapsed());
  const nodes={};
  groups.forEach(g=>{
    const section=document.createElement('section');section.className='s1-nav-group';section.dataset.group=g.id;
    const title=document.createElement('div');title.className='s1-nav-heading';title.setAttribute('role','button');title.setAttribute('tabindex','0');title.setAttribute('aria-expanded',stored[g.id]===false?'false':'true');
    title.innerHTML='<span>'+g.title+'</span><span class="s1-nav-arrow">⌄</span>';
    const items=document.createElement('div');items.className='s1-nav-items';items.hidden=stored[g.id]===false;
    const toggle=()=>{items.hidden=!items.hidden;title.setAttribute('aria-expanded',String(!items.hidden));stored[g.id]=!items.hidden;(window.LambertPrivateStorage||localStorage).setItem('s1_nav_groups_v1',JSON.stringify(stored))};
    title.addEventListener('click',toggle);
    title.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle()}});
    section.append(title,items);nav.appendChild(section);nodes[g.id]=items;
  });
  // Open the studio as a view inside the existing workspace shell.
  const roomLink=document.createElement('button');
  roomLink.type='button';roomLink.dataset.v='ai-studio';roomLink.className='s1-ai-room-link';
  roomLink.textContent='AI 接班工作室';roomLink.title='在工作台内打开 AI 接班工作室';
  nodes.tools.appendChild(roomLink);
  roomLink.addEventListener('click',()=>{window.openView('ai-studio');aside.classList.remove('s1-mobile-open')});
  const main=document.querySelector('.shell>main');
  if(main&&!document.getElementById('ai-studio')){
    const view=document.createElement('section');view.id='ai-studio';view.className='view';
    const frame=document.createElement('iframe');frame.id='s1AiStudioFrame';frame.title='AI 接班工作室';frame.src='/ai-studio.html?embed=workspace';frame.loading='lazy';
    frame.style.cssText='display:block;width:100%;height:calc(100vh - 110px);min-height:620px;border:0;border-radius:14px;background:#f5f4fa';
    view.appendChild(frame);main.appendChild(view);
  }
  const mobile=document.createElement('button');mobile.type='button';mobile.className='s1-mobile-nav-toggle';mobile.setAttribute('aria-expanded','false');mobile.textContent='☰ 菜单';
  aside.insertBefore(mobile,nav);
  mobile.onclick=()=>{const open=aside.classList.toggle('s1-mobile-open');mobile.setAttribute('aria-expanded',String(open));mobile.textContent=open?'× 收起菜单':'☰ 菜单'};
  let pending=false;
  function organize(){
    pending=false;
    const buttons=[...nav.querySelectorAll('button[data-v]')];
    buttons.forEach(b=>{
      const id=b.dataset.v,g=groups.find(x=>x.pages.includes(id));
      if(!g)return;
      if(b.parentElement!==nodes[g.id])nodes[g.id].appendChild(b);
      if(names[id])b.title=names[id];
      if(names[id]&&b.dataset.s1Label!==id){
        b.textContent=names[id];b.dataset.s1Label=id;
        const mark=document.createElement('span');mark.className='s1-nav-icon';mark.setAttribute('aria-hidden','true');mark.textContent=icons[id]||'·';
        const lab=document.createElement('span');lab.className='s1-nav-label';lab.textContent=names[id];
        b.textContent='';b.append(mark,lab);
      }
      if(!b.dataset.s1MobileBound){b.dataset.s1MobileBound='1';b.addEventListener('click',()=>{aside.classList.remove('s1-mobile-open');mobile.setAttribute('aria-expanded','false');mobile.textContent='☰ 菜单'})}
    });
    // Unknown future module buttons remain in nav and are never deleted.
  }
  const observer=new MutationObserver(()=>{if(!pending){pending=true;queueMicrotask(organize)}});
  observer.observe(nav,{childList:true,subtree:true});
  organize();
})();

// GLM Flash navigation draft, corrected to use the existing view router and URL.
(function(){
  const original=window.openView,allowed=new Set(['home','projects','tasks','review','writing','reading','english','memory-cards','knowledge','logistics','master','ai-studio']);
  if(typeof original!=='function')return;
  const KEY='s1_last_view_v1';
  const read=()=>{try{return (window.LambertPrivateStorage||localStorage).getItem(KEY)}catch{return null}};
  const save=id=>{try{(window.LambertPrivateStorage||localStorage).setItem(KEY,id)}catch{}};
  const normalize=id=>typeof id==='string'?id.trim():id;
  const fromUrl=()=>normalize(new URL(location.href).searchParams.get('view'));
  const valid=id=>allowed.has(id)&&id!=='ai-studio';
  let current=null,pending=null,observer=null;
  const writeUrl=(id,push)=>{try{const url=new URL(location.href);url.searchParams.set('view',id);if(push&&url.href!==location.href)history.pushState(history.state,'',url);else if(!push)history.replaceState(history.state,'',url)}catch{}};
  const ready=id=>document.getElementById(id)?.classList.contains('view')&&document.querySelector('nav button[data-v="'+id+'"]');
  function stop(){observer?.disconnect();observer=null;}
  function restore(id){
    pending=valid(id)?id:'home';
    if(ready(pending)){
      const target=pending;pending=null;stop();original(target);current=target;save(target);return;
    }
    if(!observer){
      observer=new MutationObserver(()=>{if(pending&&ready(pending))restore(pending)});
      observer.observe(document.querySelector('nav'),{childList:true,subtree:true});
      observer.observe(document.querySelector('main'),{childList:true,subtree:true});
    }
  }
  window.openView=function(id){
    id=normalize(id);
    if(!valid(id))id='home';
    pending=null;stop();
    if(!ready(id)){writeUrl(id,true);restore(id);return;}
    original(id);save(id);if(current!==id||fromUrl()!==id)writeUrl(id,true);current=id;
  };
  window.addEventListener('popstate',()=>{const id=fromUrl();restore(valid(id)?id:'home')});
  const requested=fromUrl(),stored=normalize(read()),initial=requested!==null?(valid(requested)?requested:'home'):(valid(stored)?stored:'home');
  writeUrl(initial,false);restore(initial);
})();

// UI 统一 V1：顶部工具栏页面标题（每页只出现一次）+ 隐藏内容区重复大标题
(function(){
  const titleLabels={home:'今日总览',projects:'项目看板',tasks:'任务中心',review:'每日复盘',writing:'每日记录',reading:'每日阅读',english:'英语学习','memory-cards':'记忆卡片',knowledge:'常用链接',logistics:'物流Draw',master:'画Master',settings:'设置'};
  // 各视图中需要隐藏的重复大标题（内容区标题，已在顶部工具栏显示）
  const dupTitleSelectors={
    home:['#home .s1-head h2','#home .s1-head .s1-eyebrow','#home .s1-head p'],
    projects:['#projects .project-page-head h2'],
    tasks:['#tasks .task-page-head h2','#tasks .tc-page-head h2','#tasks .tc-eyebrow'],
    review:['#review .review-toolbar h2','#review .review-toolbar p','#review .review-v6-head .review-v7-title'],
    writing:['#writing h1','#writing h2'],
    reading:['#reading h1','#reading h2'],
    english:['#english h2']
  };
  function hideDupTitles(viewId){
    Object.entries(dupTitleSelectors).forEach(([id,sels])=>{
      sels.forEach(sel=>{
        document.querySelectorAll(sel).forEach(el=>{
          // 仅隐藏当前激活视图内的重复标题
          if(viewId===id) el.setAttribute('data-ui-hide-title','');
          else el.removeAttribute('data-ui-hide-title');
        });
      });
    });
  }
  function updateTitle(){
    const active=document.querySelector('.view.activeView');
    const id=active?active.id:'';
    const el=document.getElementById('uiPageTitle');
    if(el) el.textContent=titleLabels[id]||'';
    hideDupTitles(id);
    // 自适应日期显示：只在需要按日期操作的页面显示日期（review/writing/reading）
    const todayEl=document.getElementById('today');
    if(todayEl) todayEl.hidden=!(['review','writing','reading'].includes(id));
  }
  // 观察 activeView 变化
  const obs=new MutationObserver(updateTitle);
  obs.observe(document.querySelector('.shell>main'),{attributes:true,subtree:true,attributeFilter:['class']});
  window.addEventListener('popstate',updateTitle);
  document.addEventListener('DOMContentLoaded',updateTitle);
  updateTitle();
})();
