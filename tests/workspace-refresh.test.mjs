import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const source=await readFile(new URL('../workspace-refresh.js',import.meta.url),'utf8');
function fixture(phase='synced',view='home'){
 const nodes=new Map(),listeners={};let reloaded='',calls=0;
 const element=()=>({append(){},prepend(){},setAttribute(){},disabled:false,textContent:''});
 const header=element();const document={readyState:'complete',createElement(){const node=element();Object.defineProperty(node,'id',{set(id){nodes.set(id,node);}});return node;},getElementById:id=>nodes.get(id),querySelector:selector=>selector==='.s1-date-header'?header:null,addEventListener(name,fn){listeners[name]=fn;}};
 const window={LambertData:{syncInfo:()=>({active:'owner',pending:0,conflicts:0})},LambertAccount:{async syncNow(){calls++;return {phase:phase==='pending'?(calls===1?'syncing':'synced'):phase,text:'同步未完成'};}}};
 vm.runInNewContext(source,{document,window,URL,Date,Error,Promise,location:{href:'https://example.test/?view='+view,replace:url=>reloaded=url},setTimeout:fn=>{fn();}});
 return {window,document,listeners,nodes,refresh:()=>nodes.get('workspaceRefreshButton').onclick(),get url(){return reloaded;},get calls(){return calls;}};
}
for(const phase of ['synced','local','pending']){const f=fixture(phase);await f.refresh();assert.match(f.url,/_refresh=/);assert.equal(new URL(f.url).searchParams.get('view'),'home');if(phase==='pending')assert.equal(f.calls,2);}
for(const phase of ['conflict','error','offline']){const f=fixture(phase);await f.refresh();assert.equal(f.url,'');assert.equal(f.nodes.get('workspaceRefreshButton').disabled,false);}
const dirty=fixture();dirty.listeners.input({target:{closest:()=>true}});await dirty.refresh();assert.equal(dirty.url,'');assert.equal(dirty.calls,0);assert.match(dirty.nodes.get('workspaceRefreshStatus').textContent,/保存笔记/);dirty.listeners.click({target:{closest:()=>true}});await dirty.refresh();assert.match(dirty.url,/_refresh=/);
const modal=fixture();modal.document.querySelector=selector=>selector==='dialog[open]'?{}:null;await modal.refresh();assert.equal(modal.url,'');
const legacy=fixture('synced','ai-studio');await legacy.refresh();assert.equal(new URL(legacy.url).searchParams.get('view'),'home');
const accountChange=fixture();accountChange.window.LambertAccount.syncNow=async()=>{accountChange.window.LambertData.syncInfo=()=>({active:'different'});return {phase:'synced'};};await accountChange.refresh();assert.equal(accountChange.url,'');
const legacyAPI=fixture();delete legacyAPI.window.LambertAccount.syncNow;let prepared=false;legacyAPI.window.LambertAccount.prepareCloudAction=async()=>{prepared=true;};await legacyAPI.refresh();assert(prepared);assert.match(legacyAPI.url,/_refresh=/);
console.log('PASS: sync/local reload; in-flight waits; errors/conflicts/offline block; dirty note and modal guard; legacy home redirect; account-change guard');
