import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createDevServer} from '../scripts/codex/dev-server.mjs';

const BOUNDARY='状态码只能提供排查方向，不能据此直接断定唯一故障原因。';
const DECK='系统知识';
const CHAPTER='HTTP 状态码';
const server=createDevServer();
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{browser=await chromium.launch({channel:process.env.PW_CHANNEL||'chrome',headless:true});}
catch{browser=await chromium.launch({headless:true});}

const failures=[];
async function step(name,fn){
  try{await fn();console.log('PASS',name);}
  catch(error){failures.push({name,error});console.error('FAIL',name,'\n ',error.stack||error.message);}
}
const must=(value,message)=>assert.ok(value,message);

async function launchPage(context,name){
  const page=await context.newPage();page.setDefaultTimeout(20000);
  const errors=[];
  page.on('pageerror',error=>{
    const stack=error.stack||error.message||'';
    if(/memory-cards/i.test(stack))errors.push(stack);
  });
  page._memoryErrors=errors;page._label=name;return page;
}
async function openCards(page){
  await page.waitForFunction(()=>window.LambertData&&window.LambertAccount&&document.getElementById('memory-cards'));
  const active=await page.evaluate(()=>document.getElementById('memory-cards').classList.contains('activeView'));
  if(!active){
    const nav=page.locator('#s1PrimaryNav button[data-v="memory-cards"]');
    if(await nav.isVisible().catch(()=>false))await nav.click();
    else await page.evaluate(()=>window.openView('memory-cards'));
  }
  await page.waitForFunction(()=>{const root=document.getElementById('memory-cards');return root&&root.classList.contains('activeView')&&(root.querySelector('.mc-root')||root.querySelector('.mc-study-layout'));});
}
async function assertNoOverflow(page,label){
  const result=await page.evaluate(()=>{
    const root=document.getElementById('memory-cards');
    const box=root.getBoundingClientRect();
    const offenders=[];
    for(const el of root.querySelectorAll('*')){
      const style=getComputedStyle(el);
      if(style.display==='none'||style.visibility==='hidden'||!el.getClientRects().length)continue;
      let clipped=false;
      for(let parent=el.parentElement;parent&&parent!==root;parent=parent.parentElement){
        if(['auto','scroll','hidden','clip'].includes(getComputedStyle(parent).overflowX)){clipped=true;break;}
      }
      if(clipped)continue;
      const rect=el.getBoundingClientRect();
      if(rect.width===0||rect.height===0)continue;
      if(rect.right>window.innerWidth+1||rect.left<-1)offenders.push({tag:el.tagName,cls:String(el.className||'').slice(0,60),left:Math.round(rect.left),right:Math.round(rect.right),text:String(el.textContent||'').trim().slice(0,30)});
    }
    return {innerWidth:window.innerWidth,rootScroll:root.scrollWidth,rootClient:root.clientWidth,docScroll:document.documentElement.scrollWidth,boxLeft:Math.round(box.left),boxRight:Math.round(box.right),offenders:offenders.slice(0,5)};
  });
  must(result.rootScroll<=result.rootClient+1&&result.offenders.length===0,`${label} 横向溢出：${JSON.stringify(result)}`);
  must(result.boxRight<=result.innerWidth+1,`${label} 容器超出视口：${JSON.stringify(result)}`);
}
const stored=page=>page.evaluate(()=>({
  decks:window.LambertData.read('card_decks',[]),
  cards:window.LambertData.read('cards',[]),
  events:window.LambertData.read('card_reviews',[]),
}));
const cardOf=(state,id)=>state.cards.find(card=>card.id===id);
async function waitCount(page,text){
  await page.waitForFunction(expected=>document.querySelector('.mc-study-count')?.textContent===expected,text);
}
async function importHttpDeck(page,buttonName){
  await page.getByRole('button',{name:buttonName,exact:true}).click();
  await page.locator('.mc-chapters').waitFor();
  const notice=await page.locator('.mc-notice').innerText();
  must(notice.startsWith('HTTP 状态码专题导入完成：新增 36、更新 0、跳过 0、失败 0'),'导入完成提示：'+notice);
}

try{
  // ── 桌面端：导入 / 预览 / 状态码翻卡 / 场景题对错 / 错题强化 / 撤销 / FSRS 事件 ──
  const localContext=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
  await localContext.route('**/api/account-config',route=>route.fulfill({json:{configured:false}}));
  const page=await launchPage(localContext,'http-desktop');
  await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
  await openCards(page);

  await step('空书架一键导入 HTTP 状态码专题：新建“系统知识”卡组并写入 36 张',async()=>{
    const emptyText=await page.locator('.mc-empty').textContent();
    must(emptyText.includes('系统知识 · HTTP 状态码'),'空书架应提示 HTTP 状态码专题：'+emptyText);
    await importHttpDeck(page,'一键导入 HTTP 状态码专题（36 张）');
    must((await page.locator('.mc-title h1').innerText())===DECK,'导入后进入系统知识卡组');
    must((await page.locator('.mc-deck-meta').innerText()).includes('系统知识'),'卡组分类应为系统知识');
    const state=await stored(page);
    assert.equal(state.decks.length,1);assert.equal(state.decks[0].name,DECK);assert.equal(state.decks[0].category,'系统知识');
    assert.equal(state.cards.length,36);assert.equal(state.events.length,0);
    assert.equal(state.cards.filter(card=>card.type==='理解卡').length,18);
    assert.equal(state.cards.filter(card=>card.type==='场景选择题').length,18);
    assert.ok(state.cards.every(card=>card.deckId===state.decks[0].id&&card.chapter===CHAPTER));
    const summary=await page.locator('.mc-deck-summary').innerText();
    must(/学习进度 0% · 共 36 张/.test(summary),'卡组摘要：'+summary);
    must(/已学 0\/36 张/.test(summary),'学习卡数 36：'+summary);
    const chapter=await page.locator('.mc-chapter').innerText();
    must(chapter.includes(CHAPTER)&&chapter.includes('共 36 张（理解卡 18 · 场景选择题 18）'),'章节统计：'+chapter);
    must(chapter.includes('已学 0/36')&&chapter.includes(BOUNDARY),'章节行应包含学习数与排查原则：'+chapter);
  });

  await step('卡组浏览：类型筛选/搜索，状态码卡与场景题卡预览内容完整',async()=>{
    assert.equal(await page.locator('.mc-card-row').count(),36);
    await page.locator('select[aria-label="类型筛选"]').selectOption('场景选择题');
    assert.equal(await page.locator('.mc-card-row').count(),18);
    must((await page.locator('.mc-list').innerText()).includes('场景选择题'),'筛选后应显示场景选择题');
    await page.locator('select[aria-label="类型筛选"]').selectOption('');
    await page.locator('input[aria-label="搜索卡片"]').fill('业务码');
    const matched=await page.locator('.mc-card-row').count();
    must(matched>=4&&matched<36,'搜索业务码应命中多张卡：'+matched);
    await page.locator('input[aria-label="搜索卡片"]').fill('');
    assert.equal(await page.locator('.mc-card-row').count(),36);

    await page.locator('.mc-card-row[data-card-id="sys-http-200"]').getByRole('button',{name:'预览',exact:true}).click();
    await page.locator('.mc-card-detail').waitFor();
    const detail=await page.locator('.mc-card-detail').innerText();
    must(detail.includes('HTTP 200')&&detail.includes('含义是什么？优先检查什么？'),'状态码预览正面：'+detail.slice(0,120));
    for(const label of ['标准名称','通俗解释','业务场景','排查方向','边界提醒'])must(detail.includes(label),'预览缺少 '+label);
    must(detail.includes('200 OK（成功）')&&detail.includes(BOUNDARY),'预览背面内容：'+detail.slice(0,300));
    must(detail.includes('补充解释')&&detail.includes('来源：RFC 9110 §15.3.1'),'预览补充解释与来源：'+detail.slice(-260));
    must(!detail.includes('书中观点'),'系统知识卡不应标注书中观点');
    const rows=await page.locator('.mc-card-detail .mc-answer-key').allInnerTexts();
    assert.deepEqual(rows,['标准名称','通俗解释','业务场景','排查方向','边界提醒']);
    await page.locator('.mc-header').getByRole('button',{name:'返回卡组',exact:true}).click();
    await page.locator('.mc-chapters').waitFor();

    await page.locator('.mc-card-row[data-card-id="sys-http-q08"]').getByRole('button',{name:'预览',exact:true}).click();
    await page.locator('.mc-card-detail').waitFor();
    const quizDetail=await page.locator('.mc-card-detail').innerText();
    must(quizDetail.includes('选项')&&quizDetail.includes('正确选项')&&quizDetail.includes('答案与解析'),'场景题预览应有选项与答案解析：'+quizDetail.slice(0,260));
    must(quizDetail.includes(BOUNDARY),'场景题预览应显示边界提醒');
    const quizKeys=await page.locator('.mc-card-detail .mc-answer-key').allInnerTexts();
    assert.deepEqual(quizKeys,['正确答案','解析','边界提醒']);
    assert.equal(await page.locator('.mc-card-detail .mc-preview-option').count(),4);
    must((await page.locator('.mc-card-detail .mc-preview-option.mc-quiz-correct').innerText()).includes('删除订单'),'应标出正确选项');
    await page.locator('.mc-header').getByRole('button',{name:'返回卡组',exact:true}).click();
    await page.locator('.mc-chapters').waitFor();
  });

  await step('卡片编辑：场景选择题表单回显选项与答案序号，保存保留类型与选项字段',async()=>{
    await page.locator('.mc-card-row[data-card-id="sys-http-q02"]').getByRole('button',{name:'编辑',exact:true}).click();
    await page.locator('.mc-form').waitFor();
    const typeSelect=page.locator('label.mc-field').filter({hasText:'卡片类型'}).locator('select');
    assert.equal(await typeSelect.inputValue(),'场景选择题');
    must(await page.locator('.mc-quiz-fields').isVisible(),'场景选择题应显示选项编辑区');
    const options=await page.locator('.mc-quiz-fields textarea').inputValue();
    assert.equal(options.split('\n').filter(Boolean).length,4,'应回显 4 个选项');
    assert.equal(await page.locator('.mc-quiz-fields input[type=number]').inputValue(),'2','应回显正确选项序号');
    await page.locator('label.mc-field').filter({hasText:'个人笔记'}).locator('textarea').fill('先看业务码，再核对单据与日志。');
    await page.getByRole('button',{name:'保存卡片',exact:true}).click();
    await page.locator('.mc-chapters').waitFor();
    must((await page.locator('.mc-notice').innerText()).includes('本机已保存'),'保存应提示本机已保存');
    const state=await stored(page);
    const q02=cardOf(state,'sys-http-q02');
    assert.equal(q02.type,'场景选择题');assert.equal(q02.answer,1);assert.equal(q02.options.length,4);
    assert.equal(q02.note,'先看业务码，再核对单据与日志。');
    assert.equal(q02.tags.includes('对比训练-200与业务码'),true);
    // 状态码卡编辑表单不应显示场景题选项区
    await page.locator('.mc-card-row[data-card-id="sys-http-200"]').getByRole('button',{name:'编辑',exact:true}).click();
    await page.locator('.mc-form').waitFor();
    must(await page.locator('.mc-quiz-fields').isHidden(),'理解卡不应显示场景题选项区');
    await page.locator('.mc-header').getByRole('button',{name:'返回卡组',exact:true}).click();
    await page.locator('.mc-chapters').waitFor();
    assert.equal(cardOf(await stored(page),'sys-http-200').code,'200','状态码字段应在编辑保存后保留');
  });

  await step('学习设置：新卡上限调到 50，队列包含 36 张，顶部显示排查边界提示',async()=>{
    await page.getByRole('button',{name:'开始学习',exact:true}).click();
    await page.locator('.mc-study-layout').waitFor();
    await waitCount(page,'本轮已完成 0 · 剩余 10');
    await page.locator('.mc-study-settings-button').click();
    const input=page.locator('.mc-study-limit input');
    await input.fill('50');await input.dispatchEvent('change');
    await waitCount(page,'本轮已完成 0 · 剩余 36');
    must((await page.locator('.mc-study-count-detail').innerText()).includes('新卡 36'),'应排队 36 张新卡');
    const banner=await page.locator('.mc-topic-banner').innerText();
    must(banner.includes(BOUNDARY),'学习页应显示边界提示：'+banner);
  });

  await step('状态码翻卡：正面显示状态码与提问，背面结构化显示五项',async()=>{
    must((await page.locator('.mc-study-deck-name').innerText())===DECK,'学习页标题应为卡组名');
    must((await page.locator('.mc-code-big').innerText())==='HTTP 200','第一张正面应显示 HTTP 200');
    must((await page.locator('.mc-code-ask').innerText())==='含义是什么？优先检查什么？','正面提问文案');
    assert.equal(await page.locator('.mc-score').count(),0,'未翻面不应出现评分按钮');
    assert.equal(await page.locator('.mc-quiz-options').count(),0,'状态码卡不应出现选择题选项');
    await page.getByRole('button',{name:'查看答案',exact:true}).click();
    await page.locator('.mc-study-answer').waitFor();
    const keys=await page.locator('.mc-study-answer .mc-answer-key').allInnerTexts();
    assert.deepEqual(keys,['标准名称','通俗解释','业务场景','排查方向','边界提醒']);
    const cardText=await page.locator('.mc-study-card').innerText();
    must(cardText.includes('答案')&&cardText.includes('200 OK（成功）')&&cardText.includes(BOUNDARY),'翻面背面内容：'+cardText.slice(0,260));
    must(cardText.includes('补充解释')&&cardText.includes('来源'),'翻面应显示补充解释与来源：'+cardText.slice(-200));
    must(!cardText.includes('书中观点'),'系统知识卡不应出现书中观点标签');
    const scores=await page.locator('.mc-score').allInnerTexts();
    assert.equal(scores.length,4,'应有四档评分');
    must(scores[0].includes('忘记')&&scores[1].includes('困难')&&scores[2].includes('记得')&&scores[3].includes('熟练'),'评分按钮文案：'+scores.join('|'));
    await page.locator('.mc-score').filter({hasText:'记得'}).click();
    await waitCount(page,'本轮已完成 1 · 剩余 35');
  });

  await step('依次完成 18 张状态码卡后进入场景选择题，题型选项与解析交互正常',async()=>{
    for(let completed=2;completed<=18;completed++){
      await page.getByRole('button',{name:'查看答案',exact:true}).click();
      await page.locator('.mc-study-answer').waitFor();
      await page.locator('.mc-score').filter({hasText:'记得'}).click();
      await waitCount(page,`本轮已完成 ${completed} · 剩余 ${36-completed}`);
    }
    await page.locator('.mc-quiz-options').waitFor();
    await waitCount(page,'本轮已完成 18 · 剩余 18');
    const question=await page.locator('.mc-study-question').innerText();
    must(question.includes('订单查询接口')&&question.includes('优先检查什么'),'第一道场景题应为 q01：'+question.slice(0,80));
    assert.equal(await page.locator('.mc-quiz-option').count(),4);
    assert.equal(await page.locator('.mc-score').count(),0,'场景题作答前不应出现自评按钮');
    assert.equal(await page.getByRole('button',{name:'查看答案',exact:true}).count(),0,'场景题应通过选择选项作答');
    must((await page.locator('.mc-study-hint').innerText()).includes('选择一个最合适的选项'),'场景题作答提示');
    // 第 1 题选错：正确项为 B，选 A。
    await page.locator('.mc-quiz-option[data-index="0"]').click();
    await page.locator('.mc-quiz-result').waitFor();
    const result=await page.locator('.mc-quiz-result').innerText();
    must(result.includes('回答错误')&&result.includes('正确答案：B'),'选错应显示回答错误与正确答案：'+result);
    assert.equal(await page.locator('.mc-quiz-option.mc-quiz-correct').getAttribute('data-index'),'1');
    assert.equal(await page.locator('.mc-quiz-option.mc-quiz-wrong').getAttribute('data-index'),'0');
    assert.ok(await page.locator('.mc-quiz-option').evaluateAll(nodes=>nodes.every(node=>node.disabled)),'作答后选项应禁用');
    const keys=await page.locator('.mc-study-answer .mc-answer-key').allInnerTexts();
    assert.deepEqual(keys,['正确答案','解析','边界提醒']);
    const revealed=await page.locator('.mc-study-card').innerText();
    must(revealed.includes('正确答案：B')&&revealed.includes(BOUNDARY)&&revealed.includes('干扰项辨析'),'作答后应显示答案、解析与边界提醒：'+revealed.slice(-360));
    const next=page.locator('.mc-quiz-next');
    must((await next.innerText())==='记入错题并继续 →','答错按钮应提示记入错题');
    await next.click();
    await page.waitForFunction(()=>document.querySelector('.mc-study-question')?.textContent.includes('保存出库单接口'));
    await waitCount(page,'本轮已完成 19 · 剩余 17');
    let state=await stored(page);
    const wrongEvent=state.events.find(event=>event.cardId==='sys-http-q01');
    must(wrongEvent&&wrongEvent.rating===1&&wrongEvent.wasNew===true,'答错应按「忘记」(rating=1) 记录：'+JSON.stringify(wrongEvent));
    // 第 2 题选对：正确项为 B，选 B。
    await page.locator('.mc-quiz-option[data-index="1"]').click();
    await page.locator('.mc-quiz-result').waitFor();
    must((await page.locator('.mc-quiz-result').innerText()).includes('回答正确'),'选对应显示回答正确');
    must((await page.locator('.mc-quiz-next').innerText())==='下一题 →','答对按钮应为下一题');
    await page.locator('.mc-quiz-next').click();
    await page.waitForFunction(()=>document.querySelector('.mc-study-question')?.textContent.includes('支付渠道异步回调'));
    state=await stored(page);
    const rightEvent=state.events.find(event=>event.cardId==='sys-http-q02');
    must(rightEvent&&rightEvent.rating===3&&rightEvent.wasNew===true,'答对应按「记得」(rating=3) 记录：'+JSON.stringify(rightEvent));
    assert.equal(state.events.length,20);
    assert.equal(state.events.filter(event=>event.cardId==='sys-http-q01').length,1);
    assert.equal(state.events.filter(event=>event.cardId==='sys-http-q02').length,1);
  });

  await step('错题强化复用：答错场景题进入错题强化，答对完成；撤销恢复题目可重答',async()=>{
    await page.locator('.mc-study-back').click();
    await page.locator('.mc-chapters').waitFor();
    const summary=await page.locator('.mc-deck-summary').innerText();
    must(/已学 20\/36 张/.test(summary)&&/错题 1 张/.test(summary),'卡组摘要应显示已学 20、错题 1：'+summary);
    const chapter=await page.locator('.mc-chapter').innerText();
    must(/已学 20\/36/.test(chapter)&&/错题 1/.test(chapter),'章节行应显示进度与错题：'+chapter);
    await page.getByRole('button',{name:'错题强化（1）',exact:true}).click();
    await page.locator('.mc-study-layout').waitFor();
    must((await page.locator('.mc-study-deck-name').innerText()).includes('错题强化'),'应进入错题强化');
    must((await page.locator('.mc-study-question').innerText()).includes('订单查询接口'),'错题强化应出现 q01');
    await page.locator('.mc-quiz-option[data-index="1"]').click();
    await page.locator('.mc-quiz-result-correct').waitFor();
    await page.locator('.mc-quiz-next').click();
    await page.locator('.mc-study-complete').waitFor();
    must((await page.locator('.mc-study-complete').innerText()).includes('错题强化完成'),'应显示错题强化完成');
    await page.locator('.mc-study-complete .mc-study-undo').click();
    await page.locator('.mc-quiz-options').waitFor();
    assert.equal(await page.locator('.mc-quiz-result').count(),0,'撤销后场景题应回到未作答状态');
    assert.ok(await page.locator('.mc-quiz-option').evaluateAll(nodes=>nodes.every(node=>!node.disabled)),'撤销后选项应可重新选择');
    must((await page.locator('.mc-study-question').innerText()).includes('订单查询接口'),'撤销后应恢复原题');
    let state=await stored(page);
    const undone=state.events.find(event=>event.undoOf);
    must(undone&&undone.cardId==='sys-http-q01','撤销事件应指向刚才的评分');
    await page.locator('.mc-quiz-option[data-index="1"]').click();
    await page.locator('.mc-quiz-result-correct').waitFor();
    await page.locator('.mc-quiz-next').click();
    await page.locator('.mc-study-complete').waitFor();
    must((await page.locator('.mc-study-complete').innerText()).includes('错题强化完成'),'重答正确后应再次完成');
    state=await stored(page);
    const active=state.events.filter(event=>event.cardId==='sys-http-q01'&&!event.undoOf&&!state.events.some(other=>other.undoOf===event.id));
    assert.deepEqual(active.map(event=>event.rating),[1,3],'q01 有效评分应为忘记后补答记得');
    await page.locator('.mc-study-complete').getByRole('button',{name:'返回卡组',exact:true}).click();
    await page.locator('.mc-chapters').waitFor();
  });

  await step('桌面端全流程无卡片模块运行时错误',async()=>{
    assert.deepEqual(page._memoryErrors,[],page._memoryErrors.join('\n'));
  });
  await localContext.close();

  // ── 手机 390px：一键导入、卡组页、状态码翻面、场景题作答与解析无横向溢出 ──
  const mobileContext=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  await mobileContext.route('**/api/account-config',route=>route.fulfill({json:{configured:false}}));
  const mobile=await launchPage(mobileContext,'http-mobile');
  await mobile.goto(origin+'/',{waitUntil:'domcontentloaded'});
  await openCards(mobile);

  await step('手机 390px：空书架/卡组/章节/预览无横向溢出',async()=>{
    await assertNoOverflow(mobile,'390px-空书架');
    await importHttpDeck(mobile,'一键导入 HTTP 状态码专题（36 张）');
    await assertNoOverflow(mobile,'390px-卡组页');
    await mobile.locator('.mc-card-row[data-card-id="sys-http-200"]').getByRole('button',{name:'预览',exact:true}).click();
    await mobile.locator('.mc-card-detail').waitFor();
    await assertNoOverflow(mobile,'390px-状态码预览');
    await mobile.locator('.mc-header').getByRole('button',{name:'返回卡组',exact:true}).click();
    await mobile.locator('.mc-chapters').waitFor();
    await mobile.locator('.mc-card-row[data-card-id="sys-http-q16"]').getByRole('button',{name:'预览',exact:true}).click();
    await mobile.locator('.mc-card-detail').waitFor();
    await assertNoOverflow(mobile,'390px-场景题预览');
    await mobile.locator('.mc-header').getByRole('button',{name:'返回卡组',exact:true}).click();
    await mobile.locator('.mc-chapters').waitFor();
  });

  await step('手机 390px：状态码正面/背面与场景题选项/解析无横向溢出',async()=>{
    await mobile.locator('.mc-chapter').getByRole('button',{name:'学习本章',exact:true}).click();
    await mobile.locator('.mc-study-layout').waitFor();
    await mobile.locator('.mc-code-big').waitFor();
    await assertNoOverflow(mobile,'390px-状态码正面');
    await mobile.getByRole('button',{name:'查看答案',exact:true}).click();
    await mobile.locator('.mc-study-answer').waitFor();
    await assertNoOverflow(mobile,'390px-状态码背面');
    const state=await stored(mobile);
    // 手机端只验证交互与布局：给 18 张状态码卡写入已学事件，让学习队列直接进入场景题。
    const nowIso=new Date().toISOString();
    const seeded=state.cards.filter(card=>card.type==='理解卡').map((card,index)=>({id:`seed-status-${index}`,cardId:card.id,deckId:card.deckId,rating:4,wasNew:false,reviewedAt:nowIso}));
    await mobile.evaluate(events=>window.LambertData.write('card_reviews',events),seeded);
    await mobile.locator('.mc-study-back').click();
    await mobile.locator('.mc-chapters').waitFor();
    await mobile.locator('.mc-chapter').getByRole('button',{name:'学习本章',exact:true}).click();
    await mobile.locator('.mc-quiz-options').waitFor();
    await assertNoOverflow(mobile,'390px-场景题正面');
    await mobile.locator('.mc-quiz-option[data-index="0"]').click();
    await mobile.locator('.mc-quiz-result').waitFor();
    await assertNoOverflow(mobile,'390px-场景题解析');
    const text=await mobile.locator('.mc-study-card').innerText();
    must(text.includes('回答错误')&&text.includes(BOUNDARY),'手机端应显示判题结果与边界提示');
  });

  await step('手机端全流程无卡片模块运行时错误',async()=>{
    assert.deepEqual(mobile._memoryErrors,[],mobile._memoryErrors.join('\n'));
  });
  await mobileContext.close();
}finally{
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}

if(failures.length){
  console.error(`\nFAIL ${failures.length} step(s)`);
  process.exitCode=1;
}else console.log('\nPASS all http-status browser flows');
