import {createHash} from 'node:crypto';
const ROOT='https://www.quantconnect.com/api/v2/';
const id=x=>{if(!Number.isSafeInteger(x)||x<=0)throw new RangeError('invalid_project_id');return x;};
const opaque=x=>{if(typeof x!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(x))throw new RangeError('invalid_provider_id');return x;};
const label=x=>{if(typeof x!=='string'||!x.trim()||x.length>120||/[\x00-\x1f]/.test(x))throw new RangeError('invalid_name');return x.trim();};
export function qcHeaders({userId,token,at=Date.now()}){
 if(!/^\d+$/.test(String(userId))||Number(userId)<=0||typeof token!=='string'||!token.trim()||!Number.isFinite(at))throw new RangeError('quantconnect_credentials_required');
 const timestamp=String(Math.floor(at/1000)),hash=createHash('sha256').update(token+':'+timestamp).digest('hex');
 return {Authorization:'Basic '+Buffer.from(userId+':'+hash).toString('base64'),Timestamp:timestamp,'Content-Type':'application/json',Accept:'application/json'};
}
// Research-only adapter for an authorized QuantConnect operator. Never expose
// credentials or raw market series. Use only after confirming cloud use rights.
// No auto retry of creation calls: a timeout can leave an accepted remote job.
export function createQuantConnectResearch({userId,token,organizationId,allowedProjects=[],approved=false,fetcher=globalThis.fetch,now=Date.now}={}){
 if(approved!==true)throw new RangeError('quantconnect_use_not_approved');
 qcHeaders({userId,token,at:now()});opaque(organizationId);
 const projects=new Set(allowedProjects.map(id));
 function project(x){id(x);if(!projects.has(x))throw new RangeError('quantconnect_project_not_authorized');return x;}
 async function post(path,payload={}){
  const res=await fetcher(ROOT+path,{method:'POST',headers:qcHeaders({userId,token,at:now()}),body:JSON.stringify(payload),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
  if(!res.ok)throw Error('quantconnect_http_'+res.status);
  const out=await res.json();if(out?.success!==true)throw Error('quantconnect_request_failed');
  return out;
 }
 const status=(out,projectId)=>{
  const b=out.backtest;if(!b||b.projectId!==projectId)throw Error('quantconnect_invalid_result');
  // Return job metadata only. Result export remains separately licensed and gated.
  return {provider:'quantconnect',projectId,backtestId:opaque(b.backtestId),completed:b.completed===true,failed:Boolean(b.error||b.hasInitializeError),progress:Number.isFinite(b.progress)?b.progress:null,mode:'backtest',executionEnabled:false};
 };
 return Object.freeze({
  async authenticate(){await post('authenticate');return {provider:'quantconnect',authenticated:true};},
  async createProject(name){
   const out=await post('projects/create',{name:label(name),language:'Py',organizationId});
   const p=out.projects?.[0];if(!p||p.organizationId!==organizationId)throw Error('quantconnect_invalid_project');
   // Caller persists this ID in its owner-scoped registry; no implicit global access.
   projects.add(id(p.projectId));return {projectId:p.projectId,organizationId};
  },
  async updateMain(projectId,content){
   project(projectId);if(typeof content!=='string'||!content.trim()||Buffer.byteLength(content)>500000)throw new RangeError('invalid_reviewed_algorithm');
   await post('files/update',{projectId,name:'main.py',content});
   return {projectId,sourceHash:createHash('sha256').update(content).digest('hex')};
  },
  async compile(projectId){
   const out=await post('compile/create',{projectId:project(projectId)});
   return {projectId,compileId:opaque(out.compileId),state:out.state??null};
  },
  async readCompile(projectId,compileId){
   const out=await post('compile/read',{projectId:project(projectId),compileId:opaque(compileId)});
   return {projectId,compileId,state:['InQueue','BuildSuccess','BuildError'].includes(out.state)?out.state:'unknown'};
  },
  async createBacktest(projectId,compileId,name){
   project(projectId);const build=await this.readCompile(projectId,compileId);
   if(build.state!=='BuildSuccess')throw new RangeError('quantconnect_compile_not_ready');
   return status(await post('backtests/create',{projectId,compileId:opaque(compileId),backtestName:label(name)}),projectId);
  },
  async readBacktest(projectId,backtestId){
   const s=status(await post('backtests/read',{projectId:project(projectId),backtestId:opaque(backtestId)}),projectId);
   if(s.backtestId!==backtestId)throw Error('quantconnect_backtest_mismatch');return s;
  }
 });
}
