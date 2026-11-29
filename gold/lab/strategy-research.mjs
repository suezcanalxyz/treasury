import {resolveResearchLink} from './research-link.mjs';
import {createHash} from 'node:crypto';
import {baseDefinition,saveLibraryRevision} from './library-review.mjs';
const bounded=(v,max,required=false)=>{if(typeof v!=='string'||v.length>max||required&&!v.trim())throw new RangeError('Invalid field');return v.trim();};
function tradingContext(value){
 const context=Object.fromEntries(Object.entries({timeframe:80,timeframe2:80,timeframe3:80,timezone:80,window:200,entry:2000,exit:2000,direction:8,avoid:2000,risk:2000,counterexample:2000,mediaUrl:2048,mediaNote:2000}).map(([key,max])=>[key,bounded(value?.[key]??'',max)]));
 const intervals=[context.timeframe,context.timeframe2,context.timeframe3].filter(Boolean);
 const allowed=new Set(['1','3','5','15','30','60','120','240','1440','10080']);
 if((context.timeframe2&&!allowed.has(context.timeframe2))||(context.timeframe3&&!allowed.has(context.timeframe3))||new Set(intervals).size!==intervals.length)throw new RangeError('Choose distinct supported chart intervals');
 const methods=value?.methods??[];const supported=new Set(['fvg','smc','structure','liquidity','sessions','trend','momentum','volatility']);
 if(!Array.isArray(methods)||methods.length>8||methods.some(x=>!supported.has(x))||new Set(methods).size!==methods.length)throw new RangeError('Invalid research methods');
 if(methods.length)context.methods=methods;
 if(context.direction&&!['buy','sell','both'].includes(context.direction))throw new RangeError('Invalid trade direction');
 if(context.mediaUrl){
  let url;
  try{url=new URL(context.mediaUrl);}catch{throw new RangeError('Enter a valid source URL');}
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw new RangeError('Use a public HTTP or HTTPS source URL');
 }
 if(context.timezone) {
  try { new Intl.DateTimeFormat('en',{timeZone:context.timezone}); }
  catch { throw new RangeError('Use a time zone such as Africa/Tunis or Europe/London'); }
 }
 return context;
}
export function validateResearch(input){
 if(!input||typeof input!=='object')throw new RangeError('Invalid research');
 const title=bounded(input.title,120,true),note=bounded(input.note??'',12000);
 const parameters=input.parameters??[];if(!Array.isArray(parameters)||parameters.length>40)throw new RangeError('Maximum 40 parameters');
 const ids=new Set(),names=new Set();
 const cleanParams=parameters.map(x=>{
  const id=bounded(x.id,80,true),name=bounded(x.name,100,true),value=bounded(x.value,500),note=bounded(x.note||'',2000);
  if(ids.has(id)||names.has(name.toLowerCase()))throw new RangeError('Duplicate parameter');ids.add(id);names.add(name.toLowerCase());
  const choices=x.choices??[];if(!Array.isArray(choices)||choices.length>30)throw new RangeError('Maximum 30 choices');
  const opts=[...new Set(choices.map(c=>bounded(c,100,true)))];if(opts.length&&value&&!opts.includes(value))throw new RangeError('Select a valid option');
  return {id,name,value,note,choices:opts};
 });
 const files=input.files??[];if(!Array.isArray(files)||files.length>8)throw new RangeError('Maximum 8 files');
 let total=0;const cleanFiles=files.map(f=>{
  const name=bounded(f.name,180,true),note=bounded(f.note||'',3000),mime=f.mime;
  if(!['image/jpeg','application/pdf','text/plain','text/csv','application/json'].includes(mime)||typeof f.base64!=='string'||f.base64.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(f.base64))throw new RangeError('Invalid file');
  total+=f.base64.length;if(total>800000)throw new RangeError('Combined attachments too large (600 KB compressed)');
  const bytes=Buffer.from(f.base64,'base64');if(!bytes.length||bytes.toString('base64')!==f.base64)throw new RangeError('Invalid attachment');
  if(mime==='image/jpeg'&&(bytes[0]!==255||bytes[1]!==216||bytes.at(-2)!==255||bytes.at(-1)!==217))throw new RangeError('Invalid JPEG');
  if(mime==='application/pdf'&&bytes.subarray(0,5).toString()!=='%PDF-')throw new RangeError('Invalid PDF');
  if(mime==='application/json'){try{JSON.parse(bytes.toString('utf8'));}catch{throw new RangeError('Invalid JSON attachment');}}
  const marker=f.marker??null;
  if(marker!==null&&(mime!=='image/jpeg'||!['x','y'].every(k=>Number.isFinite(marker[k])&&marker[k]>=0&&marker[k]<=1)))throw new RangeError('Invalid screenshot marker');
  return {name,note,groupId:bounded(f.groupId??'',80),marker:marker?{x:marker.x,y:marker.y}:null,mime,base64:f.base64,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
 });
 const context=tradingContext(input.context);
 const groups=input.groups??[];
 if(!Array.isArray(groups)||groups.length>8)throw new RangeError('Maximum 8 rule groups');
 const groupIds=new Set();
 const cleanGroups=groups.map(group=>{
  const id=bounded(group.id,80,true);
  if(groupIds.has(id))throw new RangeError('Duplicate rule group');
  groupIds.add(id);
  return {id,name:bounded(group.name,120,true),context:tradingContext(group.context)};
 });
 for(const file of cleanFiles)if(file.groupId&&!groupIds.has(file.groupId))throw new RangeError('Unknown attachment group');
 if(!note&&!cleanFiles.length&&!cleanGroups.length&&!Object.values(context).some(Boolean))throw new RangeError('Add a note, screenshot or trading rule');
 const result={schemaVersion:2,context,groups:cleanGroups,kind:'strategy_research',title,note,parameters:cleanParams,files:cleanFiles,executable:false};
 if(Buffer.byteLength(JSON.stringify(result),'utf8')>1000000)throw new RangeError('Research exceeds storage limit');
 return result;
}
// Caller owns the SQL transaction. A failing observation rolls back the revision too.
export async function saveResearch(db,actor,b){
 const research=validateResearch(b.research);
 const link=await resolveResearchLink(db,b.link);
 const id=link?.id||b.strategyId||null;
 if(link&&b.strategyId)throw new RangeError('Select one strategy reference');
 if(b.replaces){
  const prior=await archiveObservation(db,actor,b.replaces);
  if(!['strategy_research','human_observation'].includes(prior.payload.kind)||(prior.payload.strategyId&&!prior.payload.linkOnly&&prior.payload.strategyId!==id))throw new RangeError('Strategy link cannot change');
 }
 let revision=link?.revision??null,definition=null;
 if(id&&!link){
  const base=baseDefinition(id);if(!base)throw new RangeError('Unknown strategy');
  if(['GOLD','IB'].includes(base.family)){
   revision=b.expectedRevision;
   if(!Number.isInteger(revision)||revision<1)throw new RangeError('Invalid revision');
   if(revision>1){const {rows}=await db.query('SELECT 1 FROM treasury.strategy_library_revision WHERE strategy_id=$1 AND revision=$2',[id,revision]);if(!rows.length)throw new RangeError('Revision not found');}
  }else{
   definition=await saveLibraryRevision(db,actor,{strategyId:id,expectedRevision:b.expectedRevision,definition:b.definition,rationale:(research.note||b.definition?.thesis||research.title).slice(0,4000)});
   revision=definition.version;
  }
 }
 const payload={...research,strategyId:id,revision,strategySource:link?.source??(id?'catalogue':null),linkOnly:!!link,definition:definition?{title:definition.title,desk:definition.desk,risk:definition.risk,thesis:definition.thesis,entryNotes:definition.entryNotes,exitNotes:definition.exitNotes}:null};
 if(Buffer.byteLength(JSON.stringify(payload),'utf8')>1050000)throw new RangeError('Research exceeds storage limit');
 const {rows:[row]}=await db.query('INSERT INTO treasury.strategy_observation(author_subject,payload) VALUES($1,$2) RETURNING id,created_at',[actor,JSON.stringify(payload)]);
 return {id:row.id,created_at:row.created_at,revision};
}

export async function archiveObservation(db,actor,id){
 if(typeof id!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))throw new RangeError('Invalid strategy idea');
 const {rows:[row]}=await db.query('UPDATE treasury.strategy_observation SET archived_at=now() WHERE id=$1 AND author_subject=$2 AND archived_at IS NULL RETURNING payload',[id,actor]);
 if(!row)throw new RangeError('Only the author can manage an active strategy idea');
 return row;
}
