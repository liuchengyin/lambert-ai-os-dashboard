import assert from 'node:assert/strict';
import {mkdtemp, readFile, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {createDevServer} from '../scripts/codex/dev-server.mjs';
import {Rating} from '../vendor/ts-fsrs-5.4.1/index.mjs';
import {parseCsv} from '../memory-cards-core.mjs';

const here=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(here,'..');
const deckFile=path.join(root,'book-cards/data-pm-notes-ch03.json');
const deckDoc=JSON.parse(await readFile(deckFile,'utf8'));
const tempDir=await mkdtemp(path.join(tmpdir(),'book-cards-test-'));
const invalidFile=path.join(tempDir,'invalid-ch03.json');
const updatedFile=path.join(tempDir,'updated-ch03.json');
const invalidDoc=structuredClone(deckDoc);
invalidDoc.cards[0].back='';invalidDoc.cards[1].type='记忆卡';invalidDoc.cards[2].tags=[];invalidDoc.cards[3].source='';invalidDoc.cards[4].id=invalidDoc.cards[5].id;
await writeFile(invalidFile,JSON.stringify(invalidDoc));
const updatedDoc=structuredClone(deckDoc);
updatedDoc.cards[0].front='更新后的正面问题：数据需求的五个维度是什么？';
updatedDoc.cards[0].back='更新后的背面答案：需求侧五维度、输出侧类型与实现方式要分开判断。';
await writeFile(updatedFile,JSON.stringify(updatedDoc));

const DECK='数据产品经理·工作笔记';
const DECK_ID='book-data-pm-notes';
const CH='第3章 需求沟通过程';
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
function must(value,message){assert.ok(value,message);}

async function launchPage(context,name){
  const page=await context.newPage();page.setDefaultTimeout(15000);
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
  await page.waitForFunction(()=>{const root=document.getElementById('memory-cards');return root&&root.classList.contains('activeView')&&root.children.length>0;});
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
async function waitSyncText(page,pattern,timeout=20000){
  await page.waitForFunction(text=>{
    const el=document.querySelector('#memory-cards .mc-sync-text');
    return el&&new RegExp(text).test(el.textContent);
  },pattern.source,{timeout});
}
async function waitFor(check,label,timeout=25000){
  const start=Date.now();let lastError;
  while(Date.now()-start<timeout){
    try{const value=await check();if(value)return value;}catch(error){lastError=error;}
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw Error('等待超时：'+label+(lastError?' · '+lastError.message:''));
}

try{
  // ── 一、本地模式：导入预览 / 校验 / 学习评分 / 撤销 / 错题 / 实践卡 / 刷新恢复 / 去重更新 / 导出 ──
  const localContext=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',acceptDownloads:true});
  await localContext.route('**/api/account-config',route=>route.fulfill({json:{configured:false}}));
  const page=await launchPage(localContext,'local-desktop');
  await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
  await openCards(page);
  await page.locator('.mc-empty').getByRole('button',{name:'导入卡册',exact:true}).click();
  await page.locator('#mcImportFile').waitFor();

  await step('导入预览：校验错误逐条定位且不写入数据',async()=>{
    await page.setInputFiles('#mcImportFile',invalidFile);
    await page.locator('.mc-preview h2').waitFor();
    const text=await page.locator('.mc-preview').innerText();
    must(/文件共 15 条 · 有效 10 · 新增 10/.test(text),'预览计数应显示有效 10 / 新增 10：'+text.slice(0,300));
    must(/失败 5/.test(text),'预览应显示失败 5');
    const errors=await page.locator('.mc-error-list li').allInnerTexts();
    assert.equal(errors.length,5,errors.join('\n'));
    const joined=errors.join('|');
    must(/背面答案/.test(joined)&&/类型必须/.test(joined)&&/至少需要 1 个标签/.test(joined)&&/来源小节/.test(joined)&&/文件内 ID 重复/.test(joined),'错误信息应包含字段原因：'+joined);
    must(errors.every(line=>/第 \d+ 张/.test(line)),'每条错误应带卡片序号：'+joined);
    const state=await stored(page);
    assert.equal(state.decks.length,0);assert.equal(state.cards.length,0);assert.equal(state.events.length,0);
  });

  await step('导入预览：第3章卡册章节/数量/类型/样例完整，确认后写入 15 张',async()=>{
    await page.setInputFiles('#mcImportFile',deckFile);
    await page.locator('.mc-preview h2', {hasText:'导入预览：'+DECK}).waitFor();
    const text=await page.locator('.mc-preview').innerText();
    must(/将新建卡册 · 文件共 15 条 · 有效 15 · 新增 15 · 更新 0 · 跳过 0 · 失败 0/.test(text),'预览摘要应显示新增 15：'+text.slice(0,400));
    must(text.includes('《写给数据产品经理新人的工作笔记》 · 陈文思'),'预览应显示书名与作者');
    must(text.includes('第3章 需求沟通过程：15 张（理解卡 6 · 判断卡 5 · 实践卡 4）'),'预览应显示章节与类型分布');
    must(/类型合计：理解卡 6 · 判断卡 5 · 实践卡 4/.test(text),'预览应显示类型合计');
    const samples=await page.locator('.mc-preview-samples p').allInnerTexts();
    assert.equal(samples.length,3,'应展示 3 条样例');
    must(samples.every(line=>/^\[(理解卡|判断卡|实践卡)\] 第3章 需求沟通过程 · dpm-ch03-/.test(line)),'样例应带类型/章节/ID：'+samples.join('|'));
    assert.equal(await page.locator('.mc-preview .mc-error-list').count(),0);
    const confirm=page.locator('.mc-confirm-import');
    must((await confirm.innerText()).includes('新增 15'),'确认按钮应显示待新增 15');
    await confirm.click();
    await page.locator('.mc-chapters').waitFor();
    const notice=await page.locator('.mc-notice').innerText();
    must(notice.includes('导入完成：新增 15、更新 0、跳过 0、失败 0'),'完成提示应返回四项数量：'+notice);
    const state=await stored(page);
    assert.equal(state.decks.length,1);assert.equal(state.cards.length,15);assert.equal(state.events.length,0);
    assert.equal(state.decks[0].book,'写给数据产品经理新人的工作笔记');
    const types=state.cards.reduce((acc,card)=>(acc[card.type]=(acc[card.type]||0)+1,acc),{});
    assert.deepEqual(types,{理解卡:6,判断卡:5,实践卡:4});
    must(state.cards.every(card=>card.chapter===CH&&card.source&&card.tags.length&&card.example),'每张卡应保留章节/来源/标签/自编案例');
    must(state.cards.every(card=>card.deckId===DECK_ID),'每张卡应归属同一卡册');
  });

  await step('卡组页：进度、章节、实践区与浏览筛选/搜索',async()=>{
    const summary=await page.locator('.mc-deck-summary').innerText();
    must(/学习进度 0% · 共 15 张/.test(summary),'初始进度 0%：'+summary);
    must(/已学 0\/11 张 · 实践已完成 0\/4 张 · 今日待复习 0 张 · 未学新卡 11 张/.test(summary),'卡组摘要计数：'+summary);
    const chapter=await page.locator('.mc-chapter').innerText();
    must(chapter.includes(CH)&&/共 15 张（理解卡 6 · 判断卡 5 · 实践卡 4） · 已学 0\/11 · 实践 0\/4/.test(chapter),'章节行：'+chapter);
    assert.equal(await page.locator('.mc-practice-row').count(),4);
    assert.equal(await page.locator('.mc-card-row').count(),15);
    const list=page.locator('.mc-list');
    await page.locator('input[aria-label="搜索卡片"]').fill('EDI');
    const matched=await page.locator('.mc-card-row').count();
    must(matched>=1&&matched<15,'搜索 EDI 应命中部分卡片（可匹配背面/解释/案例/标签）：'+matched);
    await page.locator('input[aria-label="搜索卡片"]').fill('');
    assert.equal(await page.locator('.mc-card-row').count(),15);
    await page.locator('select[aria-label="类型筛选"]').selectOption('实践卡');
    assert.equal(await page.locator('.mc-card-row').count(),4);
    must((await list.innerText()).includes('实践卡'),'类型筛选后应只剩实践卡');
    await page.locator('select[aria-label="类型筛选"]').selectOption('');
    await page.locator('select[aria-label="章节筛选"]').selectOption(CH);
    assert.equal(await page.locator('.mc-card-row').count(),15);
    await page.locator('select[aria-label="章节筛选"]').selectOption('');
    assert.equal(await page.locator('.mc-card-row').count(),15);
  });

  await step('卡片预览：书中观点与自编案例分开标注，SQL 代码块可读',async()=>{
    await page.locator('.mc-card-row[data-card-id="dpm-ch03-p03"]').getByRole('button',{name:'预览',exact:true}).click();
    await page.locator('.mc-card-detail').waitFor();
    const detail=await page.locator('.mc-card-detail').innerText();
    must(detail.includes('正面问题')&&detail.includes('背面答案（书中观点）'),'预览应标明问题与书中观点');
    must(detail.includes('补充解释（书中观点整理）'),'补充解释应标明书中观点整理');
    must(detail.includes('业务案例（自编练习，非书中原文）'),'业务案例应标明自编非原文');
    must(detail.includes('来源小节：3.1.3 识别需求背后需要解决的问题；3.4 需求沟通框架'),'预览应显示来源小节');
    must(detail.includes('所属卡册：'+DECK),'预览应显示所属卡册');
    const code=page.locator('.mc-card-detail pre.mc-code-block');
    must(await code.count()>=1,'实践卡 p03 应渲染 SQL 代码块');
    must((await code.first().innerText()).toUpperCase().includes('SELECT'),'代码块应包含 SQL');
    await page.locator('.mc-header').getByRole('button',{name:'返回卡组',exact:true}).click();
    await page.locator('.mc-chapters').waitFor();
  });

  await step('学习体验：翻面显示答案/解释/案例/来源，四档评分后进入下一张',async()=>{
    await page.getByRole('button',{name:'开始学习',exact:true}).click();
    await page.locator('.mc-study-layout').waitFor();
    must((await page.locator('.mc-study-deck-name').innerText())===DECK,'学习页应显示卡册名');
    must((await page.locator('.mc-study-count').innerText())==='本轮已完成 0 · 剩余 10','新卡上限 10 张');
    assert.equal(await page.locator('.mc-score').count(),0,'未翻面不应出现评分');
    const question=await page.locator('.mc-study-question').innerText();
    must(question.includes('五个维度'),'第一张应为理解卡 u01：'+question.slice(0,60));
    await page.getByRole('button',{name:'查看答案',exact:true}).click();
    await page.locator('.mc-study-answer').waitFor();
    const cardText=await page.locator('.mc-study-card').innerText();
    must(cardText.includes('答案（书中观点）'),'翻面应标明书中观点');
    must(cardText.includes('补充解释（书中观点整理）')&&cardText.includes('业务案例（自编练习，非书中原文）')&&cardText.includes('来源小节'),'翻面应显示补充解释、自编案例、来源小节');
    const scores=await page.locator('.mc-score').allInnerTexts();
    assert.equal(scores.length,4,'应有四档评分');
    must(scores[0].includes('忘记')&&scores[1].includes('困难')&&scores[2].includes('记得')&&scores[3].includes('熟练'),'评分按钮顺序与文案：'+scores.join('|'));
    await page.locator('.mc-score').filter({hasText:'记得'}).click();
    await page.waitForFunction(()=>document.querySelector('.mc-study-count')?.textContent.includes('本轮已完成 1'));
    must((await page.locator('.mc-study-question').innerText()).includes('输出频率'),'评分后应进入下一张 u02');
    const state=await stored(page);
    assert.equal(state.events.length,1);
    assert.equal(state.events[0].cardId,'dpm-ch03-u01');assert.equal(state.events[0].rating,Rating.Good);assert.equal(state.events[0].wasNew,true);
  });

  await step('刷新恢复：学习会话与评分记录保留，可撤销上次评分',async()=>{
    await page.reload({waitUntil:'domcontentloaded'});
    await openCards(page);
    await page.locator('.mc-study-layout').waitFor();
    must((await page.locator('.mc-study-count').innerText())==='本轮已完成 1 · 剩余 9','刷新后学习会话恢复');
    await page.locator('.mc-study-undo').click();
    await page.waitForFunction(()=>document.querySelector('.mc-notice')?.textContent.includes('已撤销评分并恢复卡片'));
    await page.locator('.mc-study-answer').waitFor();
    must((await page.locator('.mc-study-question').innerText()).includes('五个维度'),'撤销后恢复原卡片');
    const state=await stored(page);
    assert.equal(state.events.length,2);
    assert.equal(state.events[1].undoOf,state.events[0].id);
    assert.equal(state.events[1].rating,undefined);
  });

  await step('错题强化：忘记后进入错题，强化完成可撤销评分',async()=>{
    await page.locator('.mc-score').filter({hasText:'忘记'}).click();
    await page.waitForFunction(()=>document.querySelector('.mc-study-count')?.textContent.includes('本轮已完成'));
    await page.locator('.mc-study-back').click();
    await page.locator('.mc-chapters').waitFor();
    const summary=await page.locator('.mc-deck-summary').innerText();
    must(/学习进度 7%/.test(summary),'学 1 张后进度 7%：'+summary);
    must(/已学 1\/11 张 · 实践已完成 0\/4 张/.test(summary)&&/错题 1 张/.test(summary),'卡组摘要应显示错题 1：'+summary);
    const chapter=await page.locator('.mc-chapter').innerText();
    must(/已学 1\/11 · 实践 0\/4 · 错题 1/.test(chapter),'章节行应显示错题 1：'+chapter);
    await page.getByRole('button',{name:'错题强化（1）',exact:true}).click();
    await page.locator('.mc-study-layout').waitFor();
    must((await page.locator('.mc-study-deck-name').innerText()).includes('错题强化'),'应进入错题强化模式');
    must((await page.locator('.mc-study-question').innerText()).includes('五个维度'),'错题强化应出现 u01');
    await page.getByRole('button',{name:'查看答案',exact:true}).click();
    await page.locator('.mc-score').filter({hasText:'记得'}).click();
    await page.locator('.mc-study-complete').waitFor();
    must((await page.locator('.mc-study-complete').innerText()).includes('错题强化完成'),'应显示错题强化完成');
    await page.locator('.mc-study-complete').getByRole('button',{name:'返回卡组',exact:true}).click();
    await page.locator('.mc-chapters').waitFor();
    assert.equal((await stored(page)).events.length,4);
    assert.equal(await page.getByRole('button',{name:/错题强化/}).count(),1,'强化完成后历史错题评分仍计入错题数');
  });

  await step('实践卡：作答自动保存、查看参考做法不自动完成、手动标记完成与状态不写入评分',async()=>{
    await page.locator('.mc-practice-row[data-card-id="dpm-ch03-p01"]').getByRole('button',{name:'开始练习',exact:true}).click();
    await page.locator('.mc-practice-card').waitFor();
    must((await page.locator('.mc-study-count').innerText()).includes('第 1/4 张 · 已完成 0/4'),'实践进度初始');
    must((await page.locator('.mc-practice-badge').innerText())==='待练习','初始待练习');
    must((await page.locator('.mc-study-hint').first().innerText()).includes('不会自动标记完成'),'应提示翻看不自动完成');
    const answer1='先确认出库及时率的口径：分子、分母、统计时点与剔除规则，再确认异常下钻维度。';
    await page.locator('#mcPracticeAnswer').fill(answer1);
    await page.waitForFunction(()=>document.getElementById('mcPracticeSaveState')?.textContent.includes('作答已保存到本机'));
    let state=await stored(page);
    let p01=cardOf(state,'dpm-ch03-p01');
    assert.equal(p01.practice.answer,answer1);assert.equal(p01.practice.status,'todo');must(p01.practice.updatedAt,'应记录作答保存时间');
    must(/本机已保存/.test(await page.locator('.mc-sync-text').innerText()),'本地模式应显示本机已保存状态');
    await page.getByRole('button',{name:'查看参考做法',exact:true}).click();
    await page.locator('.mc-study-answer').waitFor();
    const cardText=await page.locator('.mc-study-card').innerText();
    must(cardText.includes('参考做法（书中观点）')&&cardText.includes('业务案例（自编练习，非书中原文）'),'实践卡参考做法应标明书中观点与自编案例');
    must((await page.locator('.mc-practice-badge').innerText())==='待练习','翻看参考做法不应标记完成');
    p01=cardOf(await stored(page),'dpm-ch03-p01');
    assert.equal(p01.practice.status,'todo');
    assert.equal((await stored(page)).events.filter(event=>event.cardId==='dpm-ch03-p01').length,0,'实践卡不应写入评分事件');
    await page.locator('.mc-practice-status-btn').click();
    await page.waitForFunction(()=>document.querySelector('.mc-practice-badge')?.textContent==='已完成');
    must((await page.locator('.mc-notice').innerText()).includes('不代表评分掌握'),'完成提示应区分评分掌握');
    state=await stored(page);
    p01=cardOf(state,'dpm-ch03-p01');
    assert.equal(p01.practice.status,'done');assert.equal(p01.practice.answer,answer1);
    assert.equal(state.events.filter(event=>event.cardId==='dpm-ch03-p01').length,0,'标记完成不应写入评分事件');
    must((await page.locator('.mc-study-count').innerText()).includes('第 1/4 张 · 已完成 1/4'),'完成计数更新');
    assert.equal(await page.locator('.mc-practice-nav').getByRole('button',{name:'← 上一张实践卡',exact:true}).count(),0);
    await page.getByRole('button',{name:'下一张实践卡 →',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('.mc-study-count')?.textContent.includes('第 2/4 张'));
    await page.locator('#mcPracticeAnswer').fill('第二步草稿：先列沟通前盘点表，再写会议记录九项。');
    await page.waitForFunction(()=>document.getElementById('mcPracticeSaveState')?.textContent.includes('作答已保存到本机'));
  });

  await step('刷新恢复：实践卡练习位置与作答草稿保留',async()=>{
    await page.reload({waitUntil:'domcontentloaded'});
    await openCards(page);
    await page.locator('.mc-practice-card').waitFor();
    must((await page.locator('.mc-study-deck-name').innerText()).includes('实践练习'),'刷新后仍在实践练习');
    must((await page.locator('.mc-study-count').innerText()).includes('第 2/4 张 · 已完成 1/4'),'刷新后实践进度恢复');
    assert.equal(await page.locator('#mcPracticeAnswer').inputValue(),'第二步草稿：先列沟通前盘点表，再写会议记录九项。');
    const state=await stored(page);
    assert.equal(cardOf(state,'dpm-ch03-p02').practice.answer,'第二步草稿：先列沟通前盘点表，再写会议记录九项。');
    assert.equal(cardOf(state,'dpm-ch03-p02').practice.status,'todo');
    await page.locator('.mc-study-back').click();
    await page.locator('.mc-chapters').waitFor();
  });

  await step('浏览编辑：修改个人笔记并保存',async()=>{
    const row=page.locator('.mc-card-row[data-card-id="dpm-ch03-u01"]');
    await row.getByRole('button',{name:'编辑',exact:true}).click();
    await page.locator('.mc-form').waitFor();
    const noteField=page.locator('label.mc-field').filter({hasText:'个人笔记'}).locator('textarea');
    await noteField.fill('个人笔记：先问业务目标，再确认输出方式。');
    await page.getByRole('button',{name:'保存卡片',exact:true}).click();
    await page.locator('.mc-chapters').waitFor();
    must((await page.locator('.mc-notice').innerText()).includes('本机已保存'),'保存卡片应提示本机已保存');
    const state=await stored(page);
    assert.equal(cardOf(state,'dpm-ch03-u01').note,'个人笔记：先问业务目标，再确认输出方式。');
  });

  await step('重复导入（跳过）：保留原内容、个人笔记、作答与复习记录',async()=>{
    const before=await stored(page);
    await page.getByRole('button',{name:'导入',exact:true}).click();
    await page.locator('#mcImportFile').waitFor();
    await page.setInputFiles('#mcImportFile',deckFile);
    await page.locator('.mc-preview h2', {hasText:'导入预览：'+DECK}).waitFor();
    const text=await page.locator('.mc-preview').innerText();
    must(/导入到已有卡册 · 文件共 15 条 · 有效 15 · 新增 0 · 更新 0 · 跳过 15 · 失败 0/.test(text),'重复预览计数：'+text.slice(0,300));
    must(text.includes('已存在同 ID 卡片 15 张，其中内容相同 15 张。'),'重复提示：'+text);
    assert.equal(await page.locator('#mcImportStrategy').inputValue(),'skip','默认策略应为跳过重复');
    await page.locator('.mc-confirm-import').click();
    await page.locator('.mc-chapters').waitFor();
    must((await page.locator('.mc-notice').innerText()).startsWith('导入完成：新增 0、更新 0、跳过 15、失败 0'),'跳过导入提示');
    const after=await stored(page);
    assert.equal(after.decks.length,1);assert.equal(after.cards.length,15);assert.equal(after.events.length,before.events.length);
    assert.equal(cardOf(after,'dpm-ch03-u01').note,'个人笔记：先问业务目标，再确认输出方式。');
    assert.equal(cardOf(after,'dpm-ch03-u01').front,before.cards.find(c=>c.id==='dpm-ch03-u01').front);
    assert.equal(cardOf(after,'dpm-ch03-p01').practice.status,'done');
    assert.equal(cardOf(after,'dpm-ch03-p01').practice.answer,cardOf(before,'dpm-ch03-p01').practice.answer);
  });

  await step('重复导入（更新）：仅更新卡片内容，保留笔记、作答与复习计划',async()=>{
    const before=await stored(page);
    const oldU01=cardOf(before,'dpm-ch03-u01');
    const oldP01=cardOf(before,'dpm-ch03-p01');
    await page.getByRole('button',{name:'导入',exact:true}).click();
    await page.locator('#mcImportFile').waitFor();
    await page.setInputFiles('#mcImportFile',updatedFile);
    await page.locator('.mc-preview h2', {hasText:'导入预览：'+DECK}).waitFor();
    let text=await page.locator('.mc-preview').innerText();
    must(/新增 0 · 更新 0 · 跳过 15 · 失败 0/.test(text),'更新策略切换前默认跳过：'+text.slice(0,300));
    must(text.includes('已存在同 ID 卡片 15 张，其中内容相同 14 张。'),'相同 14 张，差异 1 张');
    await page.locator('#mcImportStrategy').selectOption('update');
    await page.waitForFunction(()=>/新增 0 · 更新 1 · 跳过 14 · 失败 0/.test(document.querySelector('.mc-preview')?.innerText||''));
    await page.locator('.mc-confirm-import').click();
    await page.locator('.mc-chapters').waitFor();
    const notice=await page.locator('.mc-notice').innerText();
    must(notice.startsWith('导入完成：新增 0、更新 1、跳过 14、失败 0'),'更新导入提示：'+notice);
    const after=await stored(page);
    const u01=cardOf(after,'dpm-ch03-u01');
    assert.equal(u01.front,updatedDoc.cards[0].front);assert.equal(u01.back,updatedDoc.cards[0].back);
    assert.equal(u01.note,oldU01.note);assert.equal(u01.createdAt,oldU01.createdAt);
    assert.notEqual(u01.updatedAt,oldU01.updatedAt);
    const p01=cardOf(after,'dpm-ch03-p01');
    assert.equal(p01.back,updatedDoc.cards.find(c=>c.id==='dpm-ch03-p01').back);
    assert.deepEqual(p01.practice,oldP01.practice);
    assert.equal(after.events.length,before.events.length);
  });

  await step('导出卡册与学习记录备份：内容不含个人记录，备份可读',async()=>{
    const downloads=[];
    const collect=download=>downloads.push(download);
    page.on('download',collect);
    await page.getByRole('button',{name:'导出卡册',exact:true}).click();
    await waitFor(()=>downloads.length===2,'导出 JSON 与 CSV 两个文件');
    page.off('download',collect);
    const jsonName=downloads.map(download=>download.suggestedFilename()).find(name=>name.endsWith('.json'));
    const csvName=downloads.map(download=>download.suggestedFilename()).find(name=>name.endsWith('.csv'));
    must(jsonName&&csvName,'应同时导出 JSON 与 CSV：'+downloads.map(download=>download.suggestedFilename()).join(' / '));
    const downloadJson=downloads.find(download=>download.suggestedFilename()===jsonName);
    const downloadCsv=downloads.find(download=>download.suggestedFilename()===csvName);
    const jsonPath=await downloadJson.path(),csvPath=await downloadCsv.path();
    const exported=JSON.parse(await readFile(jsonPath,'utf8'));
    assert.equal(exported.format,'lambert-memory-cards');assert.equal(exported.version,2);assert.equal(exported.kind,'book-deck');
    assert.equal(exported.backup,false);assert.equal(exported.cards.length,15);assert.equal(exported.reviews,undefined);
    assert.equal('note' in exported.cards.find(c=>c.id==='dpm-ch03-u01'),false);
    assert.equal('practice' in exported.cards.find(c=>c.id==='dpm-ch03-p01'),false);
    assert.equal(exported.cards.find(c=>c.id==='dpm-ch03-u01').front,updatedDoc.cards[0].front);
    const csv=await readFile(csvPath,'utf8');
    const csvRows=parseCsv(csv.replace(/^\uFEFF/,''));
    assert.equal(csvRows[0].join(','),'deck,id,chapter,type,front,back,explanation,example,source,tags,level,phonetic');
    assert.equal(csvRows.length,16,'CSV 应含表头+15行数据（含多行单元格）');
    must(csvRows.slice(1).every(row=>row.length===12&&row[1].startsWith('dpm-ch03-')&&row[5].length>0),'CSV 每行应有 12 列且含背面答案');
    const backupDownload=await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button',{name:'备份学习记录',exact:true}).click(),
    ]).then(([download])=>download);
    must(backupDownload.suggestedFilename().includes('backup'),'备份文件名应含 backup');
    const backup=JSON.parse(await readFile(await backupDownload.path(),'utf8'));
    assert.equal(backup.backup,true);assert.equal(backup.cards.length,15);assert.equal(backup.reviews.length,4);assert.equal(backup.schedules.length,15);
    assert.equal(backup.cards.find(c=>c.id==='dpm-ch03-u01').note,'个人笔记：先问业务目标，再确认输出方式。');
    assert.equal(backup.cards.find(c=>c.id==='dpm-ch03-p01').practice.status,'done');
    must((await page.locator('.mc-notice').innerText()).includes('已导出卡册与学习记录备份'),'备份完成提示');
  });

  await step('卡架与学习记录：进度/待复习/错题汇总正确，桌面端无横向溢出',async()=>{
    await page.locator('.mc-header').getByRole('button',{name:'返回书架',exact:true}).click();
    await page.locator('.mc-shelf').waitFor();
    const book=await page.locator(`.mc-book[data-deck-id="${DECK_ID}"]`).innerText();
    must(book.includes(DECK)&&book.includes('《写给数据产品经理新人的工作笔记》 · 陈文思'),'卡架应显示书名作者：'+book);
    must(/15 张卡片 · 今日待复习 0 张/.test(book),'卡架待复习数：'+book);
    must(/学习进度 13% · 已学 1\/11 · 实践 1\/4/.test(book),'卡架总进度 13%：'+book);
    await assertNoOverflow(page,'桌面-卡架');
    await page.getByRole('button',{name:'学习记录',exact:true}).click();
    await page.locator('.mc-root').waitFor();
    const statsText=await page.locator('.mc-root').innerText();
    must(/今日新学 1 张 · 复习 1 次 · 当前待复习 0 张/.test(statsText),'学习记录统计：'+statsText.slice(0,200));
    must(/忘记 1/.test(statsText)&&/记得 1/.test(statsText),'评分次数统计：'+statsText);
    const wrong=page.locator('.mc-row[data-card-id="dpm-ch03-u01"]');
    assert.equal(await wrong.count(),1,'错题列表应包含 u01');
    await assertNoOverflow(page,'桌面-学习记录');
  });

  await step('手机 390px 与平板 820px 视口：卡架/卡组/学习/实践/导入预览无横向溢出',async()=>{
    await page.setViewportSize({width:390,height:844});
    await page.locator('.mc-header').getByRole('button',{name:'返回书架',exact:true}).click();
    await page.locator('.mc-shelf').waitFor();
    await assertNoOverflow(page,'390px-卡架');
    await page.locator(`.mc-book[data-deck-id="${DECK_ID}"]`).getByRole('button',{name:'打开卡册',exact:true}).click();
    await page.locator('.mc-chapters').waitFor();
    await assertNoOverflow(page,'390px-卡组');
    await page.getByRole('button',{name:'开始学习',exact:true}).click();
    await page.locator('.mc-study-layout').waitFor();
    await assertNoOverflow(page,'390px-学习背面');
    await page.getByRole('button',{name:'查看答案',exact:true}).click();
    await page.locator('.mc-score').first().waitFor();
    await assertNoOverflow(page,'390px-学习评分');
    await page.locator('.mc-study-back').click();
    await page.locator('.mc-chapters').waitFor();
    await page.locator('.mc-practice-row[data-card-id="dpm-ch03-p03"]').getByRole('button',{name:/查看|开始练习|继续练习/}).click();
    await page.locator('.mc-practice-card').waitFor();
    await page.getByRole('button',{name:'查看参考做法',exact:true}).click();
    await page.locator('.mc-study-answer').waitFor();
    await assertNoOverflow(page,'390px-实践参考做法与SQL');
    await page.locator('.mc-study-back').click();
    await page.locator('.mc-chapters').waitFor();
    await page.getByRole('button',{name:'导入',exact:true}).click();
    await page.locator('#mcImportFile').waitFor();
    await page.setInputFiles('#mcImportFile',deckFile);
    await page.locator('.mc-preview h2').waitFor();
    await assertNoOverflow(page,'390px-导入预览');
    await page.locator('.mc-header').getByRole('button',{name:'返回卡组',exact:true}).click();
    await page.locator('.mc-chapters').waitFor();
    await page.setViewportSize({width:820,height:1180});
    await assertNoOverflow(page,'820px-卡组');
    assert.deepEqual(page._memoryErrors,[],'本地阶段不应有卡片模块页面错误：'+page._memoryErrors.join('\n'));
  });
  await localContext.close();

  const sampleContext=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
  await sampleContext.route('**/api/account-config',route=>route.fulfill({json:{configured:false}}));
  const samplePage=await launchPage(sampleContext,'sample-one-click');
  await samplePage.goto(origin+'/',{waitUntil:'domcontentloaded'});
  await openCards(samplePage);
  await step('一键导入第3章示例卡册：无需找文件，写入 15 张；再次点击只跳过重复',async()=>{
    const fetchUrls=[];
    samplePage.on('request',request=>{if(request.url().includes('book-cards/data-pm-notes-ch03.json'))fetchUrls.push(request.url());});
    await samplePage.locator('.mc-empty').getByRole('button',{name:'一键导入第3章示例卡册',exact:true}).click();
    await samplePage.locator('.mc-chapters').waitFor();
    must(fetchUrls.length===1&&fetchUrls[0].endsWith('/book-cards/data-pm-notes-ch03.json'),'应请求仓库内置示例JSON：'+fetchUrls.join(','));
    must((await samplePage.locator('.mc-notice').innerText()).startsWith('第3章示例卡册导入完成：新增 15、更新 0、跳过 0、失败 0'),'一键导入完成提示：'+(await samplePage.locator('.mc-notice').innerText()));
    must((await samplePage.locator('.mc-deck-meta').innerText()).includes('《写给数据产品经理新人的工作笔记》'),'一键导入后应进入第3章卡册');
    const first=await stored(samplePage);
    assert.equal(first.decks.length,1);assert.equal(first.decks[0].id,DECK_ID);assert.equal(first.cards.length,15);assert.equal(first.events.length,0);
    await samplePage.getByRole('button',{name:'导入',exact:true}).click();
    await samplePage.locator('#mcImportFile').waitFor();
    const oneClick=samplePage.getByRole('button',{name:'一键导入第3章示例卡册（15 张）',exact:true});
    must(await oneClick.count()===1,'导入页也应提供一键导入按钮');
    await oneClick.click();
    await samplePage.locator('.mc-chapters').waitFor();
    must((await samplePage.locator('.mc-notice').innerText()).startsWith('第3章示例卡册导入完成：新增 0、更新 0、跳过 15、失败 0'),'重复一键导入应跳过 15 张：'+(await samplePage.locator('.mc-notice').innerText()));
    const second=await stored(samplePage);
    assert.equal(second.decks.length,1);assert.equal(second.cards.length,15);assert.equal(second.events.length,0);
    assert.deepEqual(samplePage._memoryErrors,[],'一键导入不应产生卡片模块错误');
  });
  await sampleContext.close();

  // ── 二、同一账户云同步：登录机制复用 / 失败重试 / 手机端离线作答 / 跨端刷新一致 ──
  const uid='11111111-1111-4111-8111-111111111111';
  const email='tester@example.com';
  const user={id:uid,email,aud:'authenticated',role:'authenticated',created_at:new Date().toISOString(),app_metadata:{provider:'email'},user_metadata:{},identities:[]};
  const token='eyJhbGciOiJIUzI1NiJ9.'+Buffer.from(JSON.stringify({sub:uid,exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.fake';
  const session={access_token:token,refresh_token:'fake-refresh-token',expires_in:3600,token_type:'bearer',user};
  const rows=new Map(),receipts=new Map(),requests=[],unexpected=[];
  let failNextMutation=false,configured=true;
  async function routes(ctx,siteOrigin){
    await ctx.route('**/api/account-config',route=>route.fulfill({json:configured?{configured:true,url:'https://testproject.supabase.co',publishableKey:'sb_publishable_test',siteUrl:siteOrigin.replace('http:','https:')}:{configured:false}}));
    await ctx.route('https://testproject.supabase.co/**',async route=>{
      const request=route.request(),url=new URL(request.url());
      const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,PUT,PATCH,DELETE,OPTIONS'};
      if(request.method()==='OPTIONS')return route.fulfill({status:200,headers});
      if(url.pathname==='/auth/v1/token')return route.fulfill({json:session,headers});
      if(url.pathname==='/auth/v1/verify')return route.fulfill({status:403,json:{code:'otp_expired',msg:'Token expired'},headers});
      if(url.pathname==='/auth/v1/user')return route.fulfill({json:user,headers});
      if(url.pathname==='/auth/v1/logout')return route.fulfill({status:204,headers});
      if(['/auth/v1/signup','/auth/v1/recover','/auth/v1/resend'].includes(url.pathname))return route.fulfill({json:{},headers});
      if(url.pathname==='/rest/v1/lambert_books'&&request.method()==='GET')return route.fulfill({json:[],headers});
      if(url.pathname==='/rest/v1/lambert_items')return route.fulfill({json:[...rows.values()],headers});
      if(url.pathname==='/rest/v1/rpc/lambert_apply_mutation'){
        const payload=request.postDataJSON();requests.push({kind:'mutation',item_id:payload.p_item_id,payload});
        if(failNextMutation){failNextMutation=false;return route.fulfill({status:500,headers,json:{message:'temporary_failure'}});}
        let data=receipts.get(payload.p_mutation_id);
        if(!data){
          const old=rows.get(payload.p_item_id);
          if((old?.version||0)!==payload.p_expected_version)data={status:'conflict',record:old};
          else{const record={user_id:uid,kind:payload.p_kind,item_id:payload.p_item_id,payload:payload.p_payload,version:(old?.version||0)+1,deleted_at:payload.p_deleted?'2026-12-19':null};rows.set(payload.p_item_id,record);data={status:'applied',record};}
          receipts.set(payload.p_mutation_id,data);
        }
        return route.fulfill({json:data,headers});
      }
      unexpected.push(request.method()+' '+url.pathname);
      return route.fulfill({status:404,headers,json:{message:'unexpected'}});
    });
  }
  async function login(page){
    await page.goto(origin+'/account.html',{waitUntil:'domcontentloaded'});
    await page.getByLabel('邮箱',{exact:true}).fill(email);
    await page.getByLabel('密码',{exact:true}).fill('test-password');
    await page.locator('.lambert-account button[type=submit]').click();
    await page.getByRole('button',{name:'使用云端工作台',exact:true}).waitFor();
    await Promise.all([
      page.waitForNavigation({waitUntil:'domcontentloaded'}),
      page.getByRole('button',{name:'使用云端工作台',exact:true}).click(),
    ]);
    await page.waitForFunction(()=>window.LambertData&&window.LambertAccount);
    await page.waitForFunction(()=>window.LambertAccount.statusDetail().phase==='synced',null,{timeout:25000});
  }
  const cloudRows=kind=>[...rows.values()].filter(row=>row.kind===kind&&!row.deleted_at);
  const cloudCard=id=>[...rows.values()].find(row=>row.kind==='cards'&&row.item_id===id)?.payload;
  const onlineAnswer='手机端作答：先确认出库及时率的分子、分母与统计时点。';
  const offlineAnswer=onlineAnswer+'\n离线补充：再确认是否剔除取消单。';

  const desktopContext=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
  await routes(desktopContext,origin);
  const desktop=await launchPage(desktopContext,'cloud-desktop');

  await step('云同步（电脑端）：登录后导入 15 张，卡片/卡册写入同一账号云端',async()=>{
    await login(desktop);
    await desktop.goto(origin+'/',{waitUntil:'domcontentloaded'});
    await openCards(desktop);
    await desktop.locator('.mc-empty').getByRole('button',{name:'导入卡册',exact:true}).click();
    await desktop.locator('#mcImportFile').waitFor();
    await desktop.setInputFiles('#mcImportFile',deckFile);
    await desktop.locator('.mc-preview h2').waitFor();
    await desktop.locator('.mc-confirm-import').click();
    await desktop.locator('.mc-chapters').waitFor();
    must((await desktop.locator('.mc-notice').innerText()).startsWith('导入完成：新增 15'),'云账号导入提示');
    await waitFor(()=>cloudRows('cards').length===15&&cloudRows('card_decks').length===1,'云端出现 15 张卡与 1 个卡册');
    await waitSyncText(desktop,/已同步/);
    assert.equal(cloudRows('card_decks')[0].payload.name,DECK);
    assert.ok(cloudCard('dpm-ch03-u01').front.includes('五个维度'));
    assert.equal(cloudRows('card_reviews').length,0);
    assert.equal(await desktop.evaluate(()=>window.LambertAccount.statusDetail().phase),'synced');
  });

  await step('同步失败不丢记录：提示“同步未完成”，页面内重试后上传且不重复提交',async()=>{
    await desktop.getByRole('button',{name:'开始学习',exact:true}).click();
    await desktop.locator('.mc-study-layout').waitFor();
    await desktop.getByRole('button',{name:'查看答案',exact:true}).click();
    await desktop.locator('.mc-score').first().waitFor();
    failNextMutation=true;
    await desktop.locator('.mc-score').filter({hasText:'记得'}).click();
    await waitSyncText(desktop,/同步未完成/);
    const status=await desktop.locator('.mc-sync-text').innerText();
    must(/同步未完成 · 本机已保存/.test(status),'失败应明确提示本机已保存、同步未完成：'+status);
    must(!/已同步/.test(status),'失败时不能显示已同步');
    const retry=desktop.locator('#memory-cards .mc-retry-sync');
    must(await retry.isVisible(),'失败后应出现“重试同步”按钮');
    const localState=await stored(desktop);
    assert.equal(localState.events.length,1,'失败后本机评分记录仍在');
    const eventId=localState.events[0].id;
    assert.equal(cloudRows('card_reviews').length,0,'失败时云端还没有评分记录');
    await retry.click();
    await waitSyncText(desktop,/已同步/);
    await waitFor(()=>cloudRows('card_reviews').some(row=>row.item_id===eventId),'重试后评分上传到云端');
    assert.equal(cloudRows('card_reviews').filter(row=>row.item_id===eventId).length,1,'同一评分只上传一次');
    assert.equal((await stored(desktop)).events.length,1,'本机不重复追加评分');
    const reviewRow=cloudRows('card_reviews')[0].payload;
    assert.equal(reviewRow.cardId,'dpm-ch03-u01');assert.equal(reviewRow.rating,Rating.Good);
    await desktop.locator('.mc-study-back').click();
    await desktop.locator('.mc-chapters').waitFor();
  });

  const phoneContext=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  await routes(phoneContext,origin);
  const phone=await launchPage(phoneContext,'cloud-phone');

  await step('云同步（手机端 390px）：同一账号看到卡册/进度，实践卡作答离线保存并在联网后同步',async()=>{
    await login(phone);
    await phone.goto(origin+'/',{waitUntil:'domcontentloaded'});
    await openCards(phone);
    await waitSyncText(phone,/已同步/);
    const book=phone.locator(`.mc-book[data-deck-id="${DECK_ID}"]`);
    await book.waitFor();
    const bookText=await book.innerText();
    must(bookText.includes(DECK)&&bookText.includes('《写给数据产品经理新人的工作笔记》 · 陈文思'),'手机端卡架显示云端卡册：'+bookText);
    must(/学习进度 7% · 已学 1\/11 · 实践 0\/4/.test(bookText),'手机端读取到电脑端学习进度：'+bookText);
    await assertNoOverflow(phone,'390px-云同步卡架');
    await book.getByRole('button',{name:'打开卡册',exact:true}).click();
    await phone.locator('.mc-chapters').waitFor();
    const summary=await phone.locator('.mc-deck-summary').innerText();
    must(/已学 1\/11 张 · 实践已完成 0\/4 张/.test(summary),'手机端卡组进度与电脑端一致：'+summary);
    await assertNoOverflow(phone,'390px-云同步卡组');
    await phone.locator('.mc-practice-row[data-card-id="dpm-ch03-p01"]').getByRole('button',{name:'开始练习',exact:true}).click();
    await phone.locator('.mc-practice-card').waitFor();
    await phone.locator('#mcPracticeAnswer').fill(onlineAnswer);
    await phone.waitForFunction(()=>document.getElementById('mcPracticeSaveState')?.textContent.includes('作答已保存到本机'));
    await waitSyncText(phone,/已同步/);
    await waitFor(()=>cloudCard('dpm-ch03-p01')?.practice?.answer===onlineAnswer,'手机端实践作答同步到云端');
    await assertNoOverflow(phone,'390px-云同步实践练习');

    await phoneContext.setOffline(true);
    await phone.waitForFunction(()=>/离线/.test(document.querySelector('#memory-cards .mc-sync-text')?.textContent||''),null,{timeout:10000});
    await phone.locator('#mcPracticeAnswer').fill(offlineAnswer);
    await phone.locator('#mcPracticeAnswer').blur();
    await phone.waitForFunction(()=>document.getElementById('mcPracticeSaveState')?.textContent.includes('作答已保存到本机'));
    const offlineStatus=await phone.locator('.mc-sync-text').innerText();
    must(/离线 · 本机已保存/.test(offlineStatus),'离线时应显示本机已保存待同步：'+offlineStatus);
    await new Promise(resolve=>setTimeout(resolve,800));
    assert.equal(cloudCard('dpm-ch03-p01').practice.answer,onlineAnswer,'离线期间云端仍是旧作答');
    await phoneContext.setOffline(false);
    await phone.evaluate(()=>window.dispatchEvent(new Event('online')));
    await waitSyncText(phone,/已同步/);
    await waitFor(()=>cloudCard('dpm-ch03-p01')?.practice?.answer===offlineAnswer,'重新联网后离线作答同步到云端');
    await phone.locator('.mc-practice-status-btn').click();
    await phone.waitForFunction(()=>document.querySelector('.mc-practice-badge')?.textContent==='已完成');
    await waitSyncText(phone,/已同步/);
    await waitFor(()=>cloudCard('dpm-ch03-p01')?.practice?.status==='done','完成状态同步到云端');
    assert.equal(cloudCard('dpm-ch03-p01').practice.answer,offlineAnswer,'标记完成保留作答');
    assert.equal(cloudRows('card_reviews').filter(row=>row.payload.cardId==='dpm-ch03-p01').length,0,'实践卡未写入评分');
  });

  await step('跨端一致：电脑端刷新后看到手机端作答/完成状态与相同学习记录',async()=>{
    await desktop.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    const refresh=desktop.locator('#lambertCloudRefresh');
    await refresh.waitFor({state:'visible',timeout:15000});
    await Promise.all([desktop.waitForNavigation({waitUntil:'domcontentloaded'}),refresh.click()]);
    await openCards(desktop);
    await waitSyncText(desktop,/已同步/);
    const local=await stored(desktop);
    assert.equal(local.events.length,1,'电脑端学习记录保持 1 条评分');
    assert.equal(cardOf(local,'dpm-ch03-p01').practice.status,'done','电脑端读到手机端完成状态');
    assert.equal(cardOf(local,'dpm-ch03-p01').practice.answer,offlineAnswer,'电脑端读到手机端作答');
    const book=desktop.locator(`.mc-book[data-deck-id="${DECK_ID}"]`);
    await book.getByRole('button',{name:'打开卡册',exact:true}).click();
    await desktop.locator('.mc-chapters').waitFor();
    const summary=await desktop.locator('.mc-deck-summary').innerText();
    must(/已学 1\/11 张 · 实践已完成 1\/4 张/.test(summary),'电脑端进度包含手机端完成：'+summary);
    must(/学习进度 13%/.test(summary),'电脑端总进度 13%：'+summary);
    const p01row=desktop.locator('.mc-practice-row[data-card-id="dpm-ch03-p01"]');
    must((await p01row.innerText()).includes('已完成'),'电脑端实践卡列表显示已完成');
    await p01row.getByRole('button',{name:'查看',exact:true}).click();
    await desktop.locator('.mc-practice-card').waitFor();
    assert.equal(await desktop.locator('#mcPracticeAnswer').inputValue(),offlineAnswer,'电脑端实践练习页回显手机端作答');
    await desktop.locator('.mc-study-back').click();
    await desktop.locator('.mc-chapters').waitFor();
  });

  await step('手机/平板学习视图与云同步无横向溢出；云端数据无重复记录',async()=>{
    await phone.locator('.mc-study-back').click();
    await phone.locator('.mc-chapters').waitFor();
    await phone.getByRole('button',{name:'学习本章',exact:true}).click();
    await phone.locator('.mc-study-layout').waitFor();
    await assertNoOverflow(phone,'390px-云同步学习正面');
    await phone.getByRole('button',{name:'查看答案',exact:true}).click();
    await phone.locator('.mc-score').first().waitFor();
    await assertNoOverflow(phone,'390px-云同步学习评分');
    await phone.locator('.mc-study-back').click();
    await phone.locator('.mc-chapters').waitFor();
    await phone.setViewportSize({width:820,height:1180});
    await assertNoOverflow(phone,'820px-云同步卡组');
    await phone.locator('.mc-header').getByRole('button',{name:'返回书架',exact:true}).click();
    await phone.locator('.mc-shelf').waitFor();
    await assertNoOverflow(phone,'820px-云同步卡架');
    assert.equal(cloudRows('cards').length,15);
    assert.equal(cloudRows('card_decks').length,1);
    assert.equal(cloudRows('card_reviews').length,1);
    assert.equal(new Set(cloudRows('cards').map(row=>row.item_id)).size,15);
    assert.equal(unexpected.length,0,'不应有未模拟的云端请求：'+unexpected.join(', '));
  });

  await step('全部浏览器自动化流程无卡片模块运行时错误',async()=>{
    assert.deepEqual(desktop._memoryErrors,[],'电脑端错误：'+desktop._memoryErrors.join('\n'));
    assert.deepEqual(phone._memoryErrors,[],'手机端错误：'+phone._memoryErrors.join('\n'));
  });

  await desktopContext.close();
  await phoneContext.close();
}finally{
  await browser.close().catch(()=>{});
  await new Promise(resolve=>server.close(resolve));
}

if(failures.length){
  console.error('\nFAILED '+failures.length+' step(s):');
  for(const {name} of failures)console.error(' - '+name);
  process.exit(1);
}
console.log('\nPASS all book-cards browser flows');
