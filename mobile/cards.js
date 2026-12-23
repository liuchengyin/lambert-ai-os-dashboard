/* Mobile entry for the shared memory-cards module. Keeps a single mounted instance
   so switching bottom tabs preserves study position and practice drafts. */
(function(){
  'use strict';
  const root=document.createElement('section');
  root.id='memory-cards';
  root.className='mc-mobile-root';
  root.innerHTML='<p class="mc-mobile-loading">正在加载卡片记忆…</p>';
  let api=null,desired=false,loading=false;
  function sync(){
    if(!api)return;
    if(desired)api.show();else api.hide();
  }
  function ensure(){
    if(api||loading)return;
    loading=true;
    import('../memory-cards-ui.mjs?v=20261221-app1').then(module=>{
      root.replaceChildren();
      api=module.mountMemoryCards(root)||null;
      sync();
    }).catch(error=>{
      root.replaceChildren();
      const message=document.createElement('p');
      message.className='mc-mobile-loading';
      message.textContent='卡片记忆加载失败：'+(error?.message||'资源未加载');
      root.append(message);
    }).finally(()=>{loading=false;});
  }
  window.MobileCards={
    mount(container){
      desired=true;
      container.append(root);
      root.classList.add('activeView');
      ensure();
      sync();
    },
    hide(){
      desired=false;
      root.classList.remove('activeView');
      if(api)api.hide();
    },
    ready:()=>!!api
  };
})();
