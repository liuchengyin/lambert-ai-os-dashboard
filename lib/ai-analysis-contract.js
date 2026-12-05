export const ANALYSIS_SYSTEM=`你是个人工作台的任务参谋。只依据输入的真实任务和项目进行分析。若有projectScope，仅就该项目指出先做的任务和具体下一步，不复述空泛背景。返回合法 JSON 对象：{"summary":"不超过60字","focus":[{"taskId":"输入中存在的ID","why":"不超过65字","nextAction":"5-10分钟可执行动作"}],"alerts":[{"taskId":"可选输入ID","severity":"high或medium","reason":"不超过70字"}],"observations":["不超过65字"]}。focus最多3项，alerts最多3项，observations最多2项。优先用户手动指定的top3Ids，不可编造任务、日期或承诺。不输出markdown。`;
const text=(value,max)=>typeof value==='string'?value.replace(/[\u0000-\u001f]/g,' ').trim().slice(0,max):'';
const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
export function analysisInput(body){
 if(!body||typeof body!=='object'||!validDate(body.localDate)||!Array.isArray(body.tasks)||!Array.isArray(body.projects)||!Array.isArray(body.top3Ids)||body.top3Ids.length>3)return null;
 const projectScope=typeof body.projectScope==='string'?text(body.projectScope,90):'';
 if(body.tasks.length>(projectScope?200:30)||body.projects.length>15||body.top3Ids.some(id=>typeof id!=='string'))return null;
 const tasks=body.tasks.map(t=>{const id=text(t?.id,90),title=text(t?.title,140);return id&&title?{id,title,status:text(t.status,20),priority:text(t.priority,8),matrix:text(t.matrix,8),due:text(t.due,30),project:text(t.project,110)}:null}).filter(Boolean);
 const projects=body.projects.map(p=>{const name=text(p?.name,110);return name?{name,status:text(p.status,40),due:text(p.due,30)}:null}).filter(Boolean);
 const ids=new Set(tasks.map(t=>t.id));
 return {localDate:body.localDate,...(projectScope?{projectScope}:{}),tasks,projects,top3Ids:body.top3Ids.filter(id=>ids.has(id))};
}
export function analysisOutput(raw,tasks){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||!text(raw.summary,100)||!Array.isArray(raw.focus)||!Array.isArray(raw.alerts)||!Array.isArray(raw.observations))return null;
 const ids=new Set(tasks.map(t=>t.id));
 return {summary:text(raw.summary,100),focus:raw.focus.filter(x=>x&&ids.has(x.taskId)).slice(0,3).map(x=>({taskId:x.taskId,why:text(x.why,65),nextAction:text(x.nextAction,100)})),alerts:raw.alerts.filter(x=>x&&typeof x==='object'&&(!x.taskId||ids.has(x.taskId))).slice(0,3).map(x=>({taskId:ids.has(x.taskId)?x.taskId:'',severity:x.severity==='high'?'high':'medium',reason:text(x.reason,70)})),observations:raw.observations.slice(0,2).map(x=>text(x,65))};
}
