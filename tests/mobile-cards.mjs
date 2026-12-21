// Mobile web (App shell) regression: tasks + English audio + memory cards in one page.
// Runs against the local dev server; rendered inside 390px phone and 820px tablet viewports.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createDevServer} from '../scripts/codex/dev-server.mjs';

const server=createDevServer();
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{browser=await chromium.launch({channel:process.env.PW_CHANNEL||'chrome',headless:true});}
catch{browser=await chromium.launch({headless:true});}
const failures=[];
async function step(name,fn){try{await fn();console.log('PASS',name);}catch(error){failures.push({name,error});console.error('FAIL',name,'\n ',error.stack||error.message);}}
function must(value,message){assert.ok(value,message);}
async function noOverflow(page,label){
  const result=await page.evaluate(()=>({scrollWidth:document.documentElement.scrollWidth,innerWidth:innerWidth,bodyScroll:document.body.scrollWidth}));
  must(result.scrollWidth<=result.innerWidth&&result.bodyScroll<=result.innerWidth,`${label} 横向溢出：${JSON.stringify(result)}`);
}
try{
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  const page=await context.newPage();
  page.setDefaultTimeout(20000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.stack||error.message));
  await page.goto(origin+'/mobile/',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.MobileBootReady&&window.MobileStore&&window.MobileCompose&&window.MobileAudio&&window.MobileCards);
  await step('移动页底部导航包含 任务/项目/复盘/音频/卡片 五个入口',async()=>{
    const tabs=await page.locator('#tabs button').allTextContents();
    assert.deepEqual(tabs.map(text=>text.replace(/\s+/g,'')),['任务','项目','复盘','音频','卡片']);
  });
  await step('任务页可用：新增任务并显示在今日任务',async()=>{
    await page.getByRole('button',{name:'新增任务',exact:true}).click();
    await page.getByLabel('任务标题',{exact:true}).fill('移动端三项验收任务');
    await page.getByRole('button',{name:'创建任务',exact:true}).click();
    await page.getByRole('button',{name:'编辑：移动端三项验收任务',exact:true}).waitFor();
    await noOverflow(page,'移动-任务');
  });
  await step('听力页可用：音频库就绪且可切回其他页',async()=>{
    await page.getByRole('button',{name:'音频',exact:true}).click();
    await page.waitForFunction(()=>window.MobileAudio?.ready());
    await page.locator('.audio-library').waitFor();
    await noOverflow(page,'移动-音频');
  });
  await step('卡片页可一键导入第3章示例卡册并进入卡组',async()=>{
    await page.getByRole('button',{name:'卡片',exact:true}).click();
    await page.locator('#memory-cards .mc-empty').getByRole('button',{name:'一键导入第3章示例卡册',exact:true}).click();
    await page.locator('#memory-cards .mc-chapters').waitFor();
    const notice=await page.locator('#memory-cards .mc-notice').innerText();
    must(notice.startsWith('第3章示例卡册导入完成：新增 15、更新 0、跳过 0、失败 0'),'移动端导入提示：'+notice);
    await noOverflow(page,'移动-卡片卡组');
    await page.locator('#memory-cards .mc-practice-row[data-card-id="dpm-ch03-p01"]').waitFor();
  });
  await step('卡片实践卡作答自动保存，切到任务/音频再回来状态保留',async()=>{
    const row=page.locator('#memory-cards .mc-practice-row[data-card-id="dpm-ch03-p01"]');
    await row.getByRole('button',{name:/开始练习|继续练习/}).click();
    await page.locator('#memory-cards .mc-practice-card').waitFor();
    await page.locator('#mcPracticeAnswer').fill('移动端实践作答：先确认出库及时率的分子分母与统计时点。');
    await page.waitForFunction(()=>document.getElementById('mcPracticeSaveState')?.textContent.includes('作答已保存到本机'));
    await noOverflow(page,'移动-实践作答');
    await page.locator('#memory-cards .mc-study-back').click();
    await page.locator('#memory-cards .mc-chapters').waitFor();
    await page.getByRole('button',{name:'任务',exact:true}).click();
    await page.getByRole('button',{name:'编辑：移动端三项验收任务',exact:true}).waitFor();
    await page.getByRole('button',{name:'音频',exact:true}).click();
    await page.waitForFunction(()=>window.MobileAudio?.ready());
    await page.getByRole('button',{name:'卡片',exact:true}).click();
    await page.locator('#memory-cards .mc-chapters').waitFor();
    await page.locator('#memory-cards .mc-practice-row[data-card-id="dpm-ch03-p01"]').getByRole('button',{name:'继续练习',exact:true}).click();
    await page.locator('#memory-cards .mc-practice-card').waitFor();
    assert.equal(await page.locator('#mcPracticeAnswer').inputValue(),'移动端实践作答：先确认出库及时率的分子分母与统计时点。');
  });
  await step('卡片学习页评分写入本地且学习模式隐藏底部导航，可返回卡组',async()=>{
    await page.locator('#memory-cards .mc-study-back').click();
    await page.locator('#memory-cards .mc-chapters').waitFor();
    await page.locator('#memory-cards').getByRole('button',{name:'返回书架',exact:true}).click();
    await page.locator('#memory-cards .mc-book').waitFor();
    await page.locator('#memory-cards .mc-book').getByRole('button',{name:'开始学习',exact:true}).click();
    await page.locator('#memory-cards .mc-study-layout').waitFor();
    assert.equal(await page.locator('#tabs').evaluate(el=>getComputedStyle(el).display),'none','学习模式应隐藏底部导航');
    await page.locator('#memory-cards').getByRole('button',{name:'查看答案',exact:true}).click();
    await page.locator('#memory-cards .mc-score').filter({hasText:'记得'}).click();
    await page.waitForFunction(()=>{const rows=window.LambertData.read('card_reviews',[]);return rows.length===1&&rows[0].rating===3;});
    await page.locator('#memory-cards .mc-study-back').click();
    await page.locator('#memory-cards .mc-chapters').waitFor();
    assert.equal(await page.locator('#tabs').evaluate(el=>getComputedStyle(el).display),'flex','返回卡组后底部导航恢复');
    await noOverflow(page,'移动-学习返回卡组');
  });
  await step('820px 平板视口卡片页无横向溢出',async()=>{
    await page.setViewportSize({width:820,height:1180});
    await page.waitForTimeout(150);
    await noOverflow(page,'平板-卡片卡组');
    await page.locator('#memory-cards').getByRole('button',{name:'返回书架',exact:true}).click();
    await page.locator('#memory-cards .mc-book').waitFor();
    await noOverflow(page,'平板-卡片书架');
    const box=await page.locator('#memory-cards .mc-book').boundingBox();
    must(box.width<=820&&box.x>=0,'平板书架卡片应位于视口内：'+JSON.stringify(box));
  });
  await step('模块运行时无页面错误',async()=>{
    assert.deepEqual(errors,[],'页面错误：'+errors.join('\n'));
  });
  await context.close();
}finally{
  await browser.close().catch(()=>{});
  await new Promise(resolve=>server.close(resolve));
}
if(failures.length){
  console.error('\nFAILED '+failures.length+' step(s):');
  for(const {name} of failures)console.error(' - '+name);
  process.exit(1);
}
console.log('\nPASS all mobile shell cards/tasks/audio flows');
