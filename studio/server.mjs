import http from 'node:http';
import {mkdir,readFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawn} from 'node:child_process';
import {Store} from './store.mjs';
import {Workspace,allowedName} from './tools.mjs';
import {Engine} from './engine.mjs';
import {availability,callModel,ProviderError} from './providers.mjs';
import {CHAT_SYSTEM,chatInput,chatOutput} from '../lib/ai-chat-contract.js';
import {ANALYSIS_SYSTEM,analysisInput,analysisOutput} from '../lib/ai-analysis-contract.js';
const short=(value,max)=>typeof value==='string'?value.slice(0,max):'';
const cleanTask=value=>value&&typeof value==='object'?{id:short(value.id,80),title:short(value.title,140),project:short(value.project,110),status:short(value.status,40),priority:short(value.priority,8),due:short(value.due,24),matrix:short(value.matrix,8)}:null;
const cleanProject=value=>value&&typeof value==='object'?{name:short(value.name,110),status:short(value.status,40),due:short(value.due,24),standard:short(value.standard,300)}:null;
export async function authenticate(req,env,fetcher=fetch){
 const origin=env.LAMBERT_PUBLIC_SITE_URL;
 if(!origin||!/^https:\/\//.test(origin))throw Error('site_not_configured');
 if(req.method!=='GET'&&req.headers.origin!==origin)throw Error('origin');
 const token=req.headers.authorization;if(!/^Bearer [A-Za-z0-9._-]+$/.test(token||''))throw Error('auth_required');
 const url=env.LAMBERT_SUPABASE_URL;if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url||''))throw Error('account_not_configured');
 const r=await fetcher(url+'/auth/v1/user',{redirect:'error',headers:{apikey:env.LAMBERT_SUPABASE_PUBLISHABLE_KEY,Authorization:token},signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('auth_required');const u=await r.json();
 if(!u.id||!String(env.STUDIO_ALLOWED_USER_IDS||'').split(',').map(x=>x.trim()).includes(u.id))throw Error('studio_access_denied');return u.id;
}
export function createServer(store,engine,{env=process.env,auth=authenticate,policy=[],chatCall=callModel,modelCall=chatCall}={}){
 return http.createServer(async(req,res)=>{
  res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
  const reply=(code,obj)=>{res.writeHead(code);res.end(JSON.stringify(obj));};
  try{
   const owner=await auth(req,env);const url=new URL(req.url,'http://localhost');
   if(req.method==='GET'){
    if(url.pathname==='/api/studio/status')return reply(200,{providers:availability(env),disabled:Object.keys(availability(env)).filter(p=>!store.enabled(p)),reservedProviders:['gpt','kimi'],allowedFiles:policy,tests:Object.keys(engine.workspace.tests)});
    if(url.pathname==='/api/studio/tasks')return reply(200,{tasks:store.list(owner)});
    if(url.pathname==='/api/studio/chat'){
     store.importLegacyChat(owner);
     const conversations=store.listChats(owner),requested=url.searchParams.get('conversationId'),conversationId=requested||conversations[0]?.conversationId||null;
     if(conversationId&&!store.chatConversation(owner,conversationId))return reply(404,{error:'conversation_not_found'});
     return reply(200,{conversations,conversationId,messages:conversationId?store.chatMessages(owner,conversationId,100):[]});
    }
    const id=url.pathname.split('/')[4],t=store.get(id);if(!t||t.owner!==owner)return reply(404,{error:'not_found'});
    return reply(200,{task:t,events:store.events(id)});
   }
   if(req.method!=='POST')return reply(405,{error:'method'});
   let data='';for await(const c of req){data+=c;if(Buffer.byteLength(data)>20000)return reply(413,{error:'body_too_large'});}
   const b=JSON.parse(data||'{}');
   if(url.pathname==='/api/studio/chat'){
    // Keep the original simple-chat client working during the frontend rollout.
    if(typeof b.requestId!=='string'&&typeof b.message==='string'){
     if(!b.message.trim()||b.message.length>2000)return reply(400,{error:'invalid_message'});
     if(store.chat(owner,200).length>=200)return reply(409,{error:'conversation_limit'});
     const previous=store.chat(owner,20),message=b.message.trim();store.addChat(owner,'user',message);
     const prompt='你是 Lambert 工作台的产品评审助手。用简体中文回答，优先给出具体依据、风险和可执行建议；只回答用户问题，不声称执行工具或修改代码。';
     try{const result=await chatCall('deepseek',[{role:'system',content:prompt},...previous.map(x=>({role:x.role,content:x.content})),{role:'user',content:message}],{env,maxTokens:1200});store.addChat(owner,'assistant',result.content,result.actualModel,result.usage);return reply(200,{message:{role:'assistant',content:result.content,model:result.actualModel??'未知',usage:result.usage??null}});}
     catch(e){return reply(502,{error:e.code||'provider_failed'});}
    }
    if(b.action==='draft_status'){
     if(typeof b.requestId!=='string'||!/^[0-9a-f-]{36}$/i.test(b.requestId)||!['committed','cancelled'].includes(b.status))return reply(400,{error:'invalid_draft_status'});
     return store.resolveChatDraft(owner,b.requestId,b.status)?reply(200,{ok:true}):reply(404,{error:'draft_not_pending'});
    }
    const input=chatInput({...b,history:[]});
    const requestId=typeof b.requestId==='string'&&/^[0-9a-f-]{36}$/i.test(b.requestId)?b.requestId:'';
    if(b.conversationId!==undefined&&b.conversationId!==null&&(typeof b.conversationId!=='string'||!/^[0-9a-f-]{36}$/i.test(b.conversationId)))return reply(400,{error:'invalid_conversation'});
    const conversationId=typeof b.conversationId==='string'&&/^[0-9a-f-]{36}$/i.test(b.conversationId)?b.conversationId:null;
    if(!input||!requestId||!Array.isArray(b.tasks)||b.tasks.length>30||!Array.isArray(b.projects)||b.projects.length>15||!Array.isArray(b.top3Ids)||b.top3Ids.length>3||b.top3Ids.some(x=>typeof x!=='string'))return reply(400,{error:'invalid_chat_request'});
    if(!availability(env).deepseek.configured)return reply(503,{error:'deepseek_not_configured'});
    if(!store.enabled('deepseek'))return reply(503,{error:'deepseek_temporarily_disabled'});
    const day=new Date().toISOString().slice(0,10),limitStart=day+'T00:00:00.000Z';
    const reservation=store.reserveChat(owner,conversationId,requestId,input.message);
    if(reservation.state==='complete')return reply(200,{ok:true,conversationId:reservation.conversationId,requestId,result:reservation.turn.result,requestedModel:reservation.turn.requestedModel,actualModel:reservation.turn.actualModel,usage:reservation.turn.usage,generatedAt:reservation.turn.createdAt,replayed:true});
    if(reservation.state==='pending')return reply(409,{error:'request_pending'});
    if(store.chatUsageSince(owner,limitStart)>15){store.failChat(owner,requestId,'daily_limit');return reply(429,{error:'daily_limit'});}
    const previous=store.chatMessages(owner,reservation.conversationId,3).flatMap(x=>[{role:'user',content:x.user},{role:'assistant',content:x.assistant}]).slice(-6);
    const tasks=b.tasks.map(cleanTask).filter(Boolean),projects=b.projects.map(cleanProject).filter(Boolean);
    const chatPayload={...input,tasks,projects,top3Ids:b.top3Ids.filter(id=>tasks.some(t=>t.id===id))};
    const messages=[{role:'system',content:CHAT_SYSTEM},...previous,{role:'user',content:JSON.stringify(chatPayload)}];
    try{
     const model=await modelCall('deepseek',messages,{env});let raw;
     try{raw=JSON.parse(model.content.replace(/^```(?:json)?\s*|\s*```$/g,''));}catch{store.failChat(owner,requestId,'invalid_model_output');return reply(502,{error:'invalid_model_output'});}
     const result=chatOutput(raw,projects);if(!result){store.failChat(owner,requestId,'invalid_model_output');return reply(502,{error:'invalid_model_output'});}
     const turn=store.completeChat(owner,requestId,{assistant:result.reply,result,requestedModel:model.requestedModel,actualModel:model.actualModel,usage:model.usage});
     return reply(200,{ok:true,conversationId:reservation.conversationId,requestId,result,requestedModel:turn.requestedModel,actualModel:turn.actualModel,usage:turn.usage,generatedAt:turn.createdAt});
    }catch(e){
     const code=e instanceof ProviderError?e.code:'service';store.failChat(owner,requestId,code);
     const mapping={not_configured:[503,'deepseek_not_configured'],authentication:[502,'provider_auth'],quota:[502,'provider_quota'],rate_limit:[429,'provider_rate_limited'],timeout:[504,'provider_timeout'],connection:[503,'provider_unavailable'],service:[502,'provider_unavailable'],invalid_response:[502,'provider_unavailable'],incomplete_response:[502,'provider_unavailable']};
     const [status,error]=mapping[code]||[502,'provider_unavailable'];return reply(status,{error});
    }
   }
   if(url.pathname==='/api/studio/analyze'){
    const input=analysisInput(b),requestId=typeof b.requestId==='string'&&/^[0-9a-f-]{36}$/i.test(b.requestId)?b.requestId:'';
    if(!input||!requestId)return reply(400,{ok:false,error:'invalid_analysis_request'});
    if(!availability(env).deepseek.configured)return reply(503,{ok:false,error:'deepseek_not_configured'});
    if(!store.enabled('deepseek'))return reply(503,{ok:false,error:'deepseek_temporarily_disabled'});
    const reservation=store.reserveAnalysis(owner,requestId);
    if(reservation.state==='conflict')return reply(404,{ok:false,error:'request_not_found'});
    if(reservation.state==='complete')return reply(200,{ok:true,requestId,...reservation.call,replayed:true});
    if(reservation.state==='pending')return reply(409,{ok:false,error:'request_pending'});
    const limitStart=new Date().toISOString().slice(0,10)+'T00:00:00.000Z';
    if(store.chatUsageSince(owner,limitStart)>15){store.failAnalysis(owner,requestId,'daily_limit');return reply(429,{ok:false,error:'daily_limit'});}
    if(!input.tasks.length){const result={summary:'当前没有待分析的任务。',focus:[],alerts:[],observations:[]};const call=store.completeAnalysis(owner,requestId,{result});return reply(200,{ok:true,requestId,...call});}
    const messages=[{role:'system',content:ANALYSIS_SYSTEM},{role:'user',content:JSON.stringify(input)}];
    try{
     const model=await modelCall('deepseek',messages,{env});let raw;
     try{raw=JSON.parse(model.content.replace(/^```(?:json)?\s*|\s*```$/g,''));}catch{store.failAnalysis(owner,requestId,'invalid_model_output');return reply(502,{ok:false,error:'invalid_model_output'});}
     const result=analysisOutput(raw,input.tasks);if(!result){store.failAnalysis(owner,requestId,'invalid_model_output');return reply(502,{ok:false,error:'invalid_model_output'});}
     const call=store.completeAnalysis(owner,requestId,{result,requestedModel:model.requestedModel,actualModel:model.actualModel,usage:model.usage});
     return reply(200,{ok:true,...call});
    }catch(e){
     const code=e instanceof ProviderError?e.code:'service';store.failAnalysis(owner,requestId,code);
     const mapping={not_configured:[503,'deepseek_not_configured'],authentication:[502,'provider_auth'],quota:[502,'provider_quota'],rate_limit:[429,'provider_rate_limited'],timeout:[504,'provider_timeout'],connection:[503,'provider_unavailable'],service:[502,'provider_unavailable'],invalid_response:[502,'provider_unavailable'],incomplete_response:[502,'provider_unavailable']};
     const [status,error]=mapping[code]||[502,'provider_unavailable'];return reply(status,{ok:false,error});
    }
   }
   if(url.pathname==='/api/studio/tasks'){
    if(store.list(owner).length>=100)return reply(409,{error:'task_limit'});
    if(typeof b.goal!=='string'||b.goal.length<3||b.goal.length>3000||!Array.isArray(b.files)||b.files.length>4||!b.files.length||b.files.some(f=>!allowedName(f)||!policy.includes(f))||[b.constraints,b.acceptance].some(v=>v!==undefined&&(typeof v!=='string'||v.length>3000)))return reply(400,{error:'invalid_task'});
    return reply(201,{task:store.create(owner,b)});
   }
   if(url.pathname==='/api/studio/smoke'){
    if(!['deepseek','glm'].includes(b.provider))return reply(400,{error:'provider'});
    const recent=store.list(owner).filter(t=>t.kind==='smoke'&&t.createdAt.slice(0,10)===new Date().toISOString().slice(0,10));
    if(recent.length>=4)return reply(429,{error:'daily_smoke_limit'});
    const t=store.create(owner,{goal:'固定 OK 连通测试',files:[]});t.kind='smoke';t.provider=b.provider;t.status='queued';t.autoSwitch=[];store.transition(t,'smoke_queued');return reply(202,{task:t});
   }
   const id=url.pathname.split('/')[4],t=store.get(id);if(!t||t.owner!==owner)return reply(404,{error:'not_found'});
   if(b.action==='pause'){t.control='pause';if(t.status!=='running')t.status='paused';}
   else if(b.action==='resume'){if(t.status==='running')return reply(409,{error:'step_in_flight'});if(t.calls>=24&&t.phase!=='publish')return reply(409,{error:'task_call_budget_exhausted'});t.control=null;t.failedProviders=[];t.status='queued';}
   else if(b.action==='switch'){if(!['deepseek','glm'].includes(b.provider))return reply(400,{error:'provider'});if(t.status==='running')return reply(409,{error:'pause_and_wait_first'});t.provider=b.provider;t.control=null;t.status='paused';}
   else if(b.action==='policy'){if(t.status==='running')return reply(409,{error:'pause_and_wait_first'});if(!Array.isArray(b.errors)||b.errors.some(e=>!['rate_limit','quota','timeout','service','connection'].includes(e)))return reply(400,{error:'invalid_policy'});t.autoSwitch=b.errors;}
   else return reply(400,{error:'action'});
   store.transition(t,'user_control',{action:b.action,provider:t.provider});return reply(200,{task:t});
  }catch(e){const code=/^[a-z_]+$/.test(e.message)?e.message:'request_failed';reply(['auth_required','studio_access_denied','origin'].includes(code)?403:400,{error:code});}
 });
}
async function main(){
 const state=process.env.STUDIO_STATE_DIR;if(!state||!path.isAbsolute(state))throw Error('absolute_state_dir_required');await mkdir(state,{recursive:true,mode:0o700});
 // Kernel lock covers the entire service lifetime. Crash releases it; no lease expiry races.
 if(!process.argv.includes('--locked')){const child=spawn('flock',['--nonblock',path.join(state,'service.lock'),process.execPath,...process.execArgv,process.argv[1],'--locked'],{stdio:'inherit',env:process.env});for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>child.kill(sig));child.on('exit',code=>process.exit(code??1));return;}
 const config=JSON.parse(await readFile(process.env.STUDIO_POLICY_FILE,'utf8'));
 if(!Array.isArray(config.files)||config.files.some(f=>!allowedName(f)))throw Error('invalid_policy');
 const store=new Store(path.join(state,'studio.sqlite'));store.recover();
 const workspace=new Workspace({repo:process.env.STUDIO_REPO_DIR,root:path.join(state,'worktrees'),tests:config.tests||{}});
 const engine=new Engine(store,workspace);const server=createServer(store,engine,{policy:config.files});
 const timer=setInterval(()=>engine.tick().catch(()=>console.error('studio_tick_failed')),1000);
 server.listen(Number(process.env.STUDIO_PORT||3001),'127.0.0.1',()=>console.log('studio_listening'));
 for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>{clearInterval(timer);server.close();const poll=setInterval(()=>{if(!engine.busy){clearInterval(poll);store.close();process.exit(0);}},100);});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('studio_start_failed');process.exitCode=1;});
