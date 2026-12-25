import {chromium} from 'playwright';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const source=await readFile(new URL('../workspace-refresh.js',import.meta.url),'utf8');
const browser=await chromium.launch({executablePath:process.env.TEST_CHROMIUM_EXECUTABLE_PATH,args:['--no-sandbox']});
try{
 for(const phase of ['synced','conflict','pending','local']){
  const page=await browser.newPage();
  await page.route('http://refresh.test/**',route=>route.fulfill({contentType:'text/html',body:'<header class="s1-date-header"></header><div id="reading"><div class="reading-stable-note"><input id="draft"><button id="rv2Save">保存笔记</button></div></div>'}));
  await page.goto('http://refresh.test/?view=home');
  await page.evaluate(phase=>{window.syncCalls=0;window.LambertAccount={async syncNow(){window.syncCalls++;return {phase:phase==='pending'?(window.syncCalls===1?'syncing':'synced'):phase,text:'测试同步状态'};}};window.LambertData={syncInfo(){return {active:'owner',pending:0,conflicts:0};}};},phase);
  await page.addScriptTag({content:source});
  if(phase==='synced'){
   await page.locator('#draft').fill('未保存内容');await page.locator('#workspaceRefreshButton').click();
   assert.match(await page.locator('#workspaceRefreshStatus').textContent(),/保存笔记/);
   assert.equal(await page.evaluate(()=>window.syncCalls),0);
   await page.locator('#rv2Save').click();
  }
  if(phase==='conflict'){
   await page.locator('#workspaceRefreshButton').click();assert.equal(page.url(),'http://refresh.test/?view=home');assert.equal(await page.locator('#workspaceRefreshButton').isEnabled(),true);
  }else{
   await page.locator('#workspaceRefreshButton').click();await page.waitForURL(/_refresh=/);assert.equal(new URL(page.url()).searchParams.get('view'),'home');
  }
  await page.close();
 }
 console.log('PASS: saved sync reload, unsaved note protection, conflict blocks reload, in-flight sync waits, local mode reload');
}finally{await browser.close();}
