import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';import path from 'node:path';
import {Store} from '../studio/store.mjs';
import {createServer} from '../studio/server.mjs';

test('DeepSeek chat keeps owner context, model usage, and messages after reload',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'studio-chat-'));
 const file=path.join(dir,'studio.sqlite');let store=new Store(file),seen=[];
 const engine={workspace:{tests:{}}};
 const server=createServer(store,engine,{auth:async()=> 'user-a',env:{DEEPSEEK_API_KEY:'configured'},chatCall:async(provider,messages)=>{assert.equal(provider,'deepseek');seen.push(messages);return {content:'产品风险如下。',actualModel:'deepseek-flash',usage:{input:11,output:7}};}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const base='http://127.0.0.1:'+server.address().port;
  const send=message=>fetch(base+'/api/studio/chat',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({message})});
  const first=await send('评审这个产品方案');assert.equal(first.status,200);const a=await first.json();assert.equal(a.message.model,'deepseek-flash');assert.deepEqual(a.message.usage,{input:11,output:7});
  await send('针对刚才的第一个风险，给一个可执行验证方法');
  assert.ok(seen[1].some(m=>m.content==='评审这个产品方案'));
  assert.ok(seen[1].some(m=>m.content==='产品风险如下。'));
  const migrated=await fetch(base+'/api/studio/chat');const migratedBody=await migrated.json();assert.equal(migratedBody.messages.length,2);assert.equal(migratedBody.messages[0].user,'评审这个产品方案');assert.equal(migratedBody.messages[0].actualModel,'deepseek-flash');assert.deepEqual(migratedBody.messages[0].usage,{input:11,output:7});
  await new Promise(r=>server.close(r));store.close();store=new Store(file);
  const recovered=store.chat('user-a');assert.equal(recovered.length,4);assert.equal(recovered[0].content,'评审这个产品方案');assert.equal(recovered[3].content,'产品风险如下。');assert.equal(store.chat('user-b').length,0);
 }finally{try{server.close();}catch{}try{store.close();}catch{}await rm(dir,{recursive:true,force:true});}
});
