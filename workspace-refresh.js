(function(){
 'use strict';
 function mount(){
  if(document.getElementById('workspaceRefreshButton'))return;
  const header=document.querySelector('.s1-date-header');if(!header)return;
  const area=document.createElement('div');area.className='workspace-refresh-controls';
  const button=document.createElement('button');button.id='workspaceRefreshButton';button.type='button';button.textContent='↻ 刷新工作台';button.title='先同步已保存的数据，再重新加载页面';
  const status=document.createElement('span');status.id='workspaceRefreshStatus';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  area.append(button,status);header.prepend(area);
  let noteDirty=false;
  document.addEventListener('input',event=>{if(event.target.closest?.('#reading .reading-stable-note'))noteDirty=true;});
  document.addEventListener('click',event=>{if(event.target.closest?.('#rv2Save'))noteDirty=false;});
  button.onclick=async()=>{
   if(document.querySelector('dialog[open]')){status.textContent='请先完成或关闭正在编辑的窗口';return;}
   if(noteDirty){status.textContent='请先点击「保存笔记」，再刷新工作台';return;}
   button.disabled=true;button.textContent='正在同步…';status.textContent='';
   try{
    const account=window.LambertAccount;
    const sync=async()=>{
     if(typeof account?.syncNow==='function')return account.syncNow();
     if(!owner&&account?.statusDetail?.().phase==='local')return {phase:'local'};
     if(typeof account?.prepareCloudAction==='function'){await account.prepareCloudAction();return {phase:'synced'};}
     throw Error('账户服务尚未就绪，请稍后再试');
    };
    const owner=window.LambertData?.syncInfo?.().active;
    const deadline=Date.now()+12000;
    let detail;
    do{
     detail=await sync();
     if(!['saving','syncing','waiting','pending'].includes(detail?.phase))break;
     if(Date.now()>=deadline)throw Error('同步尚未完成，请稍后重试；本机数据已保留');
     await new Promise(resolve=>setTimeout(resolve,250));
    }while(true);
    const info=window.LambertData?.syncInfo?.();
    if(info?.active!==owner)throw Error('账户发生变化，请重新打开工作台');
    if(info?.pending||info?.conflicts||!['synced','local'].includes(detail?.phase))throw Error(detail?.text||'同步未完成，请稍后再试');
    status.textContent='正在刷新页面…';
    const url=new URL(location.href);
    if(url.searchParams.get('view')==='ai-studio'||/\/ai-studio\.html$/.test(url.pathname)){url.pathname='/';url.searchParams.set('view','home');}
    url.searchParams.set('_refresh',String(Date.now()));location.replace(url.href);
   }catch(error){status.textContent=error.message||'刷新未完成，请稍后重试';button.disabled=false;button.textContent='↻ 刷新工作台';}
  };
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
