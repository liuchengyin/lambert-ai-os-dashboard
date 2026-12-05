// DeepSeek V1: additive, read-only assistant. Never write to existing task/project/review keys.
(()=>{
  'use strict';
  const CACHE='ai_daily_insights_v1',CONSENT='ai_consent_v1',DAY='ai_auto_day_v1';
  const $=id=>document.getElementById(id);
  const get=(k,fallback)=>{try{return (window.LambertData?window.LambertData.read(k,null):JSON.parse((window.LambertPrivateStorage||localStorage).getItem(k)))??fallback}catch{return fallback}};
  const set=(k,v)=>{try{(window.LambertData?window.LambertData.write(k,v):(window.LambertPrivateStorage||localStorage).setItem(k,JSON.stringify(v)))}catch{}};
  const date=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
  let busy=false,booted=false,lastHash='',result=null,generatedAt='',notice='',modelInfo={};
  const node=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el};
  function snapshot(){
    const tasks=get('tasks',[]).filter(t=>t&&t.status!=='已完成'&&t.title).slice(0,200);
    const top3=get('top3_task_ids_v1',[]);
    const byPriority=t=>top3.includes(t.id)?-5:({q1:0,q2:1,q3:2,q4:3}[t.matrix]??1);
    const selected=tasks.sort((a,b)=>byPriority(a)-byPriority(b)).slice(0,30).map(t=>({id:String(t.id||''),title:String(t.title||'').slice(0,140),status:t.status,priority:({q1:"P0",q2:"P1",q3:"P2",q4:"P3"}[t.matrix]||"P1"),matrix:t.matrix,due:t.due,project:t.project}));
    const projects=get('projects',[]).filter(p=>p&&p.name&&p.status!=='已完成').slice(0,15).map(p=>({id:p.id,name:p.name,status:p.status,due:p.due}));
    return {localDate:date(),tasks:selected,projects,top3Ids:top3.filter(id=>selected.some(t=>t.id===id)).slice(0,3)};
  }
  const hash=s=>JSON.stringify(s);
  function button(label,fn,cls=''){const b=node('button',cls,label);b.type='button';b.addEventListener('click',fn);return b}
  function mount(){
    const home=$('home'),head=home?.querySelector('.s1-head');
    if(head&&!home.querySelector('#aiDailyCard')){
      const card=node('section','s1-panel ai-daily-card');card.id='aiDailyCard';
      head.insertAdjacentElement('afterend',card);draw();
    }
  }
  function renderTaskResult(){}
  function draw(message){
    if(typeof message==='string')notice=message;
    renderTaskResult();
    const card=$('aiDailyCard');if(!card)return;
    card.replaceChildren();
    const title=node('div','ai-card-heading');title.append(node('strong','', '✦ AI 今日参谋'));
    const refresh=button(busy?'分析中…':'重新分析',()=>analyze(true),'ai-secondary');refresh.disabled=busy;title.append(refresh);
    card.append(title);
    if(notice)card.append(node('p','ai-note',notice));
    if(get(CONSENT,false)!==true){
      card.append(node('p','ai-note','启用后，每天首次打开工作台自动分析任务，也可手动刷新。最多30项任务和15个项目的摘要会发送给 DeepSeek；不会上传复盘或笔记。'));
      card.append(button('同意发送任务摘要并启用',()=>{set(CONSENT,true);draw();analyze(true)},'ai-primary'));
      return;
    }
    if(!result){
      if(!notice)card.append(node('p','ai-note','尚无分析结果。需要登录工作台原账号；DeepSeek 密钥由阿里云服务端读取。'));
      card.append(button('关闭 AI 自动分析',()=>{set(CONSENT,false);draw()},'ai-quiet'));
      return;
    }
    card.append(node('p','ai-summary',result.summary||'今日分析已完成'));
    const snap=snapshot(),titles=new Map(snap.tasks.map(t=>[t.id,t.title]));
    for(const x of result.focus||[]){
      const row=node('div','ai-focus');
      row.append(node('strong','',titles.get(x.taskId)||'任务'));
      row.append(node('span','',x.why||''));
      row.append(node('small','',x.nextAction?'下一步：'+x.nextAction:''));
      card.append(row);
    }
    for(const x of result.alerts||[])card.append(node('p','ai-alert','注意：'+x.reason));
    const stale=lastHash&&lastHash!==hash(snapshot());
    const model=modelInfo.actualModel||`实际型号未知（请求 ${modelInfo.requestedModel||'DeepSeek'}）`,usage=modelInfo.usage?`输入 ${modelInfo.usage.input} / 输出 ${modelInfo.usage.output} tokens`:'token 用量未知';
    card.append(node('div','ai-footer',(generatedAt?'分析于 '+new Date(generatedAt).toLocaleString('zh-CN'):'')+' · '+model+' · '+usage+(stale?' · 任务有变化，可重新分析':'')));
    card.append(button('关闭 AI 自动分析',()=>{set(CONSENT,false);draw()},'ai-quiet'));
  }
  async function call(payload){
    let access;try{access=await window.LambertAccount?.accessContext?.()}catch{return {status:401,ok:false,code:'auth_required'}}
    if(!access?.accessToken)return {status:401,ok:false,code:'auth_required'};
    const body={...payload,requestId:payload.requestId||crypto.randomUUID()};
    const r=await fetch('/api/studio/analyze',{method:'POST',credentials:'same-origin',headers:{Authorization:'Bearer '+access.accessToken,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(40000)});
    const j=await r.json().catch(()=>({ok:false,error:'invalid_response'}));
    return {status:r.status,...j,code:j.error||j.code};
  }
  async function analyze(manual=false){
    if(busy||get(CONSENT,false)!==true)return;
    const snap=snapshot(),fingerprint=hash(snap);
    if(!snap.tasks.length){result={summary:'当前没有待分析的任务，先添加一件最重要的事。',focus:[],alerts:[]};generatedAt=new Date().toISOString();lastHash=fingerprint;draw();return}
    busy=true;draw('正在分析任务…');
    try{
      let out=await call({action:'analyze',...snap});
      if(!out.ok){draw(errorMessage(out));return}
      result=out.result;generatedAt=out.createdAt||out.generatedAt||new Date().toISOString();modelInfo={requestedModel:out.requestedModel,actualModel:out.actualModel,usage:out.usage};lastHash=fingerprint;notice='';
      const previous=get(CACHE,{});
      previous[date()]={result,generatedAt,fingerprint,modelInfo};
      const keys=Object.keys(previous).sort().slice(-7),recent={};keys.forEach(k=>recent[k]=previous[k]);set(CACHE,recent);
      set(DAY,date());draw();
    }catch{draw('网络不可用，已保留原始任务数据和之前的 AI 建议')}
    finally{busy=false;draw()}
  }
  function autoAnalyze(){
    if(get(CONSENT,false)!==true)return;
    const snap=snapshot(),cache=get(CACHE,{})[date()];
    if(cache?.result){result=cache.result;generatedAt=cache.generatedAt;lastHash=cache.fingerprint;modelInfo=cache.modelInfo||{};draw();return}
    if(get(DAY,'')===date())return;
    // Only one automatic attempt per day; login is user-initiated and never prompts on page load.
    set(DAY,date());analyze(false);
  }
  function start(){
    if(booted)return;booted=true;
    mount();autoAnalyze();
    const observer=new MutationObserver(()=>{if(!$('aiDailyCard')||($('tasks')?.querySelector('.tc-viewbar, .task-v5-head')&&!$('aiTaskAction')))mount()});
    ['home'].forEach(id=>{const root=$(id);if(root)observer.observe(root,{childList:true,subtree:true})});
  }
  function errorMessage(out){
    return ({daily_limit:'今天的 DeepSeek 调用次数已达上限，请明天再试。',request_pending:'分析请求仍在处理中，请稍后刷新。',deepseek_not_configured:'阿里云工作室尚未读取到 DeepSeek 服务端密钥。',deepseek_temporarily_disabled:'DeepSeek 当前已暂停。',provider_auth:'阿里云服务端的 DeepSeek 凭据未通过验证。',provider_quota:'DeepSeek 额度不足。',provider_rate_limited:'DeepSeek 当前请求较多，请稍后重试。',provider_timeout:'DeepSeek 响应超时，请稍后重试。',provider_unavailable:'DeepSeek 服务暂不可用。',invalid_model_output:'DeepSeek 返回格式异常，请稍后重试。',invalid_analysis_request:'任务摘要格式不符合要求。',origin:'请求来源校验失败。',auth_required:'请先登录工作台原账号。',studio_access_denied:'当前账号尚未加入工作室授权名单。',account_not_configured:'工作室账号服务未配置。'})[out.code]||'AI 暂时不可用，原始任务不受影响。';
  }
  window.LambertAI={call,snapshot,errorMessage,analyze,hasConsent:()=>get(CONSENT,false)===true,markChanged:()=>draw('任务已新增，正在更新分析建议。')};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
