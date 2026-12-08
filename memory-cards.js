(function(){
  const nav=document.querySelector('#s1PrimaryNav .s1-nav-group[data-group="growth"] .s1-nav-items');
  const main=document.querySelector('.shell>main');if(!nav||!main)return;
  const button=document.createElement('button');button.type='button';button.dataset.v='memory-cards';button.innerHTML='<span class="s1-nav-icon" aria-hidden="true">▣</span>记忆卡片';button.title='记忆卡片';nav.append(button);
  const view=document.createElement('section');view.id='memory-cards';view.className='view';main.append(view);
  button.addEventListener('click',()=>window.openView('memory-cards'));
  import('./memory-cards-ui.mjs?v=20261208-study1').then(m=>m.mountMemoryCards(view)).catch(error=>{view.textContent='记忆卡片加载失败：'+error.message;});
})();
