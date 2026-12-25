import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {zipSync,strToU8} from '../vendor/fflate-0.8.2/index.mjs';
const epub=(extra={})=>Buffer.from(zipSync(Object.fromEntries(Object.entries({
 mimetype:'application/epub+zip',
 'META-INF/container.xml':'<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>',
 'OPS/book.opf':'<package><manifest><item id="a" href="text/a.xhtml" media-type="application/xhtml+xml"/><item id="b" href="text/b.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>',
 'OPS/text/a.xhtml':'<html><body><h1>第一章</h1><p>这是可选择的正文。</p><script>window.epubExecuted=true</script><img src="https://evil.invalid/x" onerror="alert(1)"><a href="javascript:alert(1)">链接文字</a></body></html>',
 'OPS/text/b.xhtml':'<html><body><h1>第二章</h1><p>阅读进度测试</p></body></html>',...extra
}).map(([k,v])=>[k,strToU8(v)]))));
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.route('**/api/account-config',r=>r.fulfill({json:{configured:false}}));
await page.route('https://cdn.jsdelivr.net/**',r=>r.abort());
// Reading-only integration: the base branch's unrelated logistics module lacks its wiring dependency.
await page.route('**/logistics-knowledge-v1.js*',r=>r.fulfill({contentType:'application/javascript',body:''}));
try{
 await page.goto(process.env.TEST_BASE_URL||'http://127.0.0.1:8765');
 await page.locator('nav button[data-v=reading]').click();await page.locator('#readingShelf').waitFor();
 await page.locator('#bookShelfFile').setInputFiles({name:'测试.epub',mimeType:'application/epub+zip',buffer:epub()});
 await page.waitForFunction(()=>document.querySelector('#bookCount').textContent==='1 / 7');
 await page.locator('#bookShelfSlots [data-open]').first().click();await page.locator('.book-epub-chapter h1').waitFor();
 assert.equal(await page.locator('.book-epub-chapter h1').textContent(),'第一章');
 assert.equal(await page.locator('#bookPositionUnit').textContent(),'章');
 assert.equal(await page.locator('#bookReadingMode').isVisible(),false);
 assert.equal(await page.locator('.book-epub-chapter script,.book-epub-chapter img,.book-epub-chapter a').count(),0);
 assert.equal(await page.evaluate(()=>window.epubExecuted),undefined);
 await page.locator('#bookNext').click();await page.waitForFunction(()=>document.querySelector('#bookPage').value==='2');
 await page.reload();await page.locator('nav button[data-v=reading]').click();await page.locator('#bookShelfSlots [data-open]').first().click();
 await page.waitForFunction(()=>document.querySelector('.book-epub-chapter h1')?.textContent==='第二章');
 await page.locator('#bookPage').fill('999');await page.locator('#bookPage').dispatchEvent('change');assert.equal(await page.locator('#bookPage').inputValue(),'2');
 for(const width of [390,1024]){await page.setViewportSize({width,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
 await page.locator('#bookBack').click();
 for(const [name,buffer,message] of [
  ['broken.epub',Buffer.from('bad'),'导入失败'],
  ['encrypted.epub',epub({'META-INF/encryption.xml':'<encryption/>'}),'加密 EPUB']
 ]){
  await page.locator('#bookShelfFile').setInputFiles({name,mimeType:'application/epub+zip',buffer});
  await page.waitForFunction(text=>document.querySelector('#bookShelfStatus').textContent.includes(text),message);
  assert.equal(await page.locator('#bookCount').textContent(),'1 / 7');
 }
 const formats=await page.evaluate(async()=>{
  const {bookFormat}=await import('/shared-sync/book-store.mjs');
  return [bookFormat({object_path:'user/book.epub'}),bookFormat({object_path:'user/book.pdf'}),bookFormat({})];
 });assert.deepEqual(formats,['epub','pdf','pdf']);
 const cloudResult=await page.evaluate(async bytes=>{
  const {createBookStore,bookFormat}=await import('/shared-sync/book-store.mjs');
  const previous=window.LambertPrivateStorage;
  const owner={owner:'11111111-1111-4111-8111-111111111111',databaseName:n=>n+'_epub_cloud',assertOwner(){}};
  window.LambertPrivateStorage=owner;
  const records=[],files=new Map();let mime='';
  const client={from(){let action='select',payload,filters=[];const q={select(){return q;},eq(k,v){filters.push([k,v]);return q;},order(){return q;},insert(p){action='insert';payload=p;return q;},update(p){action='update';payload=p;return q;},then(resolve){const matches=r=>filters.every(([k,v])=>r[k]===v);if(action==='insert')records.push({...payload});if(action==='update')records.filter(matches).forEach(r=>Object.assign(r,payload));resolve({data:records.filter(matches).map(r=>({...r}))});}};return q;},storage:{from(){return {async upload(path,blob,options){mime=options.contentType;files.set(path,blob);return {data:{}};},async download(path){return files.has(path)?{data:files.get(path)}:{error:Error('not found')};}};}}};
  try{
   const cloud=async()=>({userId:owner.owner,client});const store=createBookStore({owner,cloud});
   const row=await store.add(new File([new Uint8Array(bytes)],'Cloud.epub',{type:'application/epub+zip'}));
   await store.upload(row.id);await store.checkpoint(row.id,2);
   const second={...owner,databaseName:n=>n+'_epub_second_device'};window.LambertPrivateStorage=second;
   const device=createBookStore({owner:second,cloud});await device.refresh();const restored=await device.get(row.id);const file=await device.blob(row.id);
   return {mime,path:records[0].object_path.endsWith('.epub'),page:restored.page,format:bookFormat(restored),size:file.size};
  }finally{window.LambertPrivateStorage=previous;}
 },[...epub()]);
 assert.deepEqual(cloudResult,{mime:'application/epub+zip',path:true,page:2,format:'epub',size:epub().length});assert.deepEqual(errors,[]);
 console.log('PASS EPUB import, spine order, safe selectable text, chapter navigation, reload resume, mobile/tablet, invalid/encrypted rejection, format inference');
}finally{await browser.close();}
