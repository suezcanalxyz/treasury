import {loadTeamAuthors} from '../team-authors.js';
import {INTRABAR_STRATEGIES} from './intrabar.mjs';
import {CHALLENGERS} from './challengers-v2.mjs';
import {ADAPTIVE_STRATEGIES} from './optimized-profile.mjs';
import {V3_CHALLENGERS} from './challengers-v3.mjs';
import {STRATEGIES,DESKS} from './strategy-library.mjs';
import {GOLD_CANDIDATES,candidateConfig} from './paper-basket.js';
export const LIBRARY=Object.freeze([...STRATEGIES,...INTRABAR_STRATEGIES,...GOLD_CANDIDATES.map(c=>{const x=candidateConfig(c.id);return Object.freeze({id:c.id,version:1,family:'GOLD',title:c.title,tf:15,desk:'GLOBAL',sessionLabel:'London + New York',signal:'legacy_gold',params:{signalMode:c.signalMode,lookback:c.lookback},risk:{riskPct:x.riskPct,stopATR:x.atrMultiple,targetR:x.targetR,holdMin:x.maxHoldMinutes,maxCostFraction:x.maxSpreadFraction},status:'research_only',autoEligible:false,liveEligible:false});})]);
const bases=new Map(LIBRARY.map(s=>[s.id,s]));
export const baseDefinition=id=>bases.get(id);
const text=(v,max)=>{if(typeof v!=='string'||!v.trim()||v.length>max)throw new RangeError('Missing or invalid review text');return v.trim();};
export function revisedDefinition(id,revision,input){
 const base=bases.get(id);if(!base||!Number.isInteger(revision)||revision<2)throw new RangeError('Unknown strategy or revision');
 if(base.family==='IB')throw new RangeError('Intrabar definitions are frozen research candidates');
 const v2=input?.profile==='paper_v2'&&base.family!=='GOLD';
 const template=v2?CHALLENGERS.find(s=>s.id===id):base;
 const risk={...template.risk};const ranges={riskPct:[.01,v2?1:.5],stopATR:[.5,3],targetR:[.5,4],holdMin:[1,720],maxCostFraction:[.01,.2]};
 if(!input||typeof input!=='object'||!input.risk||typeof input.risk!=='object')throw new RangeError('Invalid revision');
 for(const [k,[lo,hi]] of Object.entries(ranges)){const v=input.risk[k];if(typeof v!=='number'||!Number.isFinite(v)||v<lo||v>hi||k==='holdMin'&&!Number.isInteger(v))throw new RangeError(k);risk[k]=v;}
 const desk=String(input.desk||base.desk);
 if(!Object.hasOwn(DESKS,desk)||base.signal==='orb'&&desk!==base.desk||base.family==='GOLD'&&desk!==base.desk)throw new RangeError('Desk incompatible with strategy');
 if(base.family==='GOLD')candidateConfig(id,{riskPct:risk.riskPct,atrMultiple:risk.stopATR,targetR:risk.targetR,maxHoldMinutes:risk.holdMin,maxSpreadFraction:risk.maxCostFraction});
 return {...template,version:revision,title:text(input.title,100),desk,risk,thesis:text(input.thesis,4000),entryNotes:String(input.entryNotes||'').trim().slice(0,4000),exitNotes:String(input.exitNotes||'').trim().slice(0,4000),status:'research_only',autoEligible:false,liveEligible:false};
}
export function archivedLibraryEntry(base,approvedAuthor,admin=process.env.TREASURY_ADMIN_SUBJECT){return base.family==='GOLD'||Boolean(admin&&(approvedAuthor||admin)===admin);}
export async function listLibrary(db,{admin=process.env.TREASURY_ADMIN_SUBJECT}={}){
 const {rows}=await db.query("SELECT r.*,v.kind decision FROM treasury.strategy_library_revision r LEFT JOIN treasury.strategy_library_review v ON v.strategy_id=r.strategy_id AND v.revision=r.revision AND v.kind IN ('approve_demo','request_changes') ORDER BY r.strategy_id,r.revision DESC");
 return LIBRARY.map(base=>{const revisions=rows.filter(r=>r.strategy_id===base.id);const approved=revisions.find(r=>r.decision==='approve_demo'&&r.definition?.profile!=='paper_v2');const approvedV2=revisions.find(r=>r.decision==='approve_demo'&&r.definition?.profile==='paper_v2');return {...base,approvedAuthor:approved?.author_subject??null,paperOptimized:base.family==='IB'?base:ADAPTIVE_STRATEGIES.find(s=>s.id===base.id)||null,paperV3:V3_CHALLENGERS.find(s=>s.id===base.id)||null,paperV2:approvedV2?.definition||CHALLENGERS.find(s=>s.id===base.id)||null,paperV2Revision:approvedV2?.revision??null,archived:archivedLibraryEntry(base,approved?.author_subject,admin),definition:approved?.definition||base,head:revisions[0]?.revision||1,activeRevision:approved?.revision||1,headStatus:revisions[0]?(revisions[0].decision||'pending_review'):'baseline',pending:revisions[0]&&!revisions[0].decision?revisions[0].revision:null};});
}
export async function libraryDetail(db,id,actor){
 const base=bases.get(id);if(!base)throw new RangeError('Unknown strategy');
 const {rows:revisions}=await db.query('SELECT revision,author_subject,definition,rationale,created_at FROM treasury.strategy_library_revision WHERE strategy_id=$1 ORDER BY revision DESC LIMIT 100',[id]);
 const {rows:reviews}=await db.query('SELECT revision,author_subject,kind,content,created_at FROM treasury.strategy_library_review WHERE strategy_id=$1 ORDER BY created_at DESC LIMIT 200',[id]);
 const author=await loadTeamAuthors(db);
 return {base,paperV2:CHALLENGERS.find(s=>s.id===id)||null,revisions:revisions.map(r=>({...r,author:author(r.author_subject),own:r.author_subject===actor})),reviews:reviews.map(r=>({...r,author:author(r.author_subject),own:r.author_subject===actor}))};
}
export async function saveLibraryRevision(db,actor,b){
 const id=b.strategyId;if(bases.get(id)?.family==='GOLD')throw new RangeError('Archived strategy');if(!bases.has(id)||!Number.isInteger(b.expectedRevision)||b.expectedRevision<1)throw new RangeError('Invalid revision');
 await db.query("SELECT pg_advisory_xact_lock(hashtext($1))",['treasury-library:'+id]);
 const {rows:[r]}=await db.query('SELECT max(revision)::int head FROM treasury.strategy_library_revision WHERE strategy_id=$1',[id]);
 const head=r?.head||1;if(head!==b.expectedRevision)throw new RangeError('Revision changed; reload and compare');
 const definition=revisedDefinition(id,head+1,b.definition),rationale=text(b.rationale,4000);
 await db.query('INSERT INTO treasury.strategy_library_revision(strategy_id,revision,author_subject,definition,rationale) VALUES($1,$2,$3,$4,$5)',[id,head+1,actor,JSON.stringify(definition),rationale]);return definition;
}
export async function reviewLibrary(db,actor,b){
 const id=b.strategyId,rev=b.revision,kind=b.kind;
 if(bases.get(id)?.family==='GOLD'&&kind!=='note')throw new RangeError('Archived strategy');if(!bases.has(id)||!Number.isInteger(rev)||rev<1||!['note','approve_demo','request_changes'].includes(kind))throw new RangeError('Invalid review');
 await db.query("SELECT pg_advisory_xact_lock(hashtext($1))",['treasury-library:'+id]);
 if(rev>1){const {rows:[r]}=await db.query('SELECT author_subject FROM treasury.strategy_library_revision WHERE strategy_id=$1 AND revision=$2',[id,rev]);if(!r)throw new RangeError('Revision not found');
 if(kind!=='note'&&r.author_subject===actor)throw new RangeError('A different team member must review this revision');}
 else if(kind!=='note')throw new RangeError('Baseline can be annotated only');
 if(kind!=='note'){const {rows:[r]}=await db.query("SELECT kind FROM treasury.strategy_library_review WHERE strategy_id=$1 AND revision=$2 AND kind IN ('approve_demo','request_changes')",[id,rev]);if(r)throw new RangeError('Review already decided; create a new revision');}
 await db.query('INSERT INTO treasury.strategy_library_review(strategy_id,revision,author_subject,kind,content) VALUES($1,$2,$3,$4,$5)',[id,rev,actor,kind,text(b.content,4000)]);
}
export async function resolveSelection(db,ids,variant='baseline',revisions={},options={}){
 if(!Array.isArray(ids)||!ids.length||ids.length>LIBRARY.length||new Set(ids).size!==ids.length||ids.some(id=>!bases.has(id)))throw new RangeError('Select one or more valid strategies');
 if(!revisions||typeof revisions!=='object'||Array.isArray(revisions)||Object.keys(revisions).some(id=>!ids.includes(id)||!Number.isSafeInteger(revisions[id])||revisions[id]<2))throw new RangeError('Invalid strategy revisions');
 const lib=await listLibrary(db,options);
 if(options.activeOnly&&lib.some(s=>ids.includes(s.id)&&s.archived))throw new RangeError('Selected strategy is archived; choose an active strategy.');
 const byId=new Map(lib.map(strategy=>[strategy.id,strategy]));
 const m=new Map(lib.map(x=>[x.id,x.family==='IB'?(variant==='paper_optimized'?x.paperOptimized:null):variant==='paper_optimized'?x.paperOptimized:variant==='paper_v3_research'?x.paperV3:variant==='paper_v2'?x.paperV2:variant==='paper_v2_matched'?(x.paperV2?{...x.paperV2,fixedRisk:true,risk:{...x.paperV2.risk,riskPct:x.definition.risk.riskPct},autoEligible:false,liveEligible:false}:null):x.definition]));const definitions=ids.map(id=>{
  if(!Object.hasOwn(revisions,id))return m.get(id);
  const strategy=byId.get(id);
  if(variant!=='paper_optimized'||!strategy.approvedAuthor||strategy.activeRevision!==revisions[id])throw new RangeError('Approved revision changed. Refresh the strategy selection.');
  return strategy.definition;
 });if(definitions.some(d=>!d))throw new RangeError('Strategy unavailable in selected profile');return definitions;
}
