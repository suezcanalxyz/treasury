import {loadProcessing} from '../../gold/lab/research-cycle.mjs';
import {loadChartResearch,saveChartResearch} from '../../gold/lab/research-link.mjs';
import {saveTradeReview} from '../../gold/lab/trade-review.mjs';
import {loadTeamAuthors} from '../../gold/team-authors.js';
import {loadDemoHistory,loadDemoHistoryDetail} from '../../gold/lab/demo-history.mjs';
import {archiveObservation,saveResearch} from '../../gold/lab/strategy-research.mjs';
import {loadSession} from '../../gold/session-view.js';
import {saveObservation,listObservations,getObservation} from '../../gold/lab/observations.mjs';
import {listDrafts,readDraft,saveDraft,DraftConflict} from '../../gold/draft-store.js';
import {listLibrary,libraryDetail,saveLibraryRevision,reviewLibrary} from '../../gold/lab/library-review.mjs';
import {adminSubjectForRequest,workspaceSubjectForRequest,securityHeaders} from '../../gold/auth.js';
import {database} from '../../gold/store.js';
import {STRATEGIES,DESKS} from '../../gold/lab/strategy-library.mjs';
import {ANALYTICAL_PAUSE_UTC,needsExternal} from '../../gold/lab/arena.mjs';
import {scopeArena,arenaConnections,presentArena,startArena,stopArena,getDemoPreparation} from '../../gold/lab/arena-store.mjs';
const ORIGIN='https://treasury.suezcanal.xyz';
const send=(res,status,body)=>{res.statusCode=status;return res.end(JSON.stringify(body));};
export function makeArenaHandler({authenticate=workspaceSubjectForRequest,isAdmin=adminSubjectForRequest,pool=database}={}){
 return async function handler(req,res){
 securityHeaders(res);res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');
 const subject=await authenticate(req,res);
 if(!subject)return send(res,401,{ok:false,error:'Unauthorized'});
 const canReview=Boolean(isAdmin(req));
 if(!['GET','POST'].includes(req.method))return send(res,405,{ok:false,error:'Method not allowed'});
 if(req.method==='POST'&&req.headers.origin!==ORIGIN)return send(res,403,{ok:false,error:'Invalid origin'});
 let db;
 try{
  db=await pool().connect();await db.query('BEGIN');await scopeArena(db,subject);
  let payload;
  if(req.method==='GET'){
   const query=new URL(req.url||'/api/gold/arena',ORIGIN).searchParams;
   if(query.get('view')==='history'){const result=await loadDemoHistory(db,subject,query);await db.query('COMMIT');return send(res,200,{ok:true,...result});}
   if(query.get('view')==='history_detail'){const result=await loadDemoHistoryDetail(db,subject,query.get('kind'),query.get('id'));await db.query('COMMIT');return result?send(res,200,{ok:true,...result}):send(res,404,{ok:false,error:'Session not found'});}

   if(query.has('observation')||query.has('image')||query.has('file')){
    const r=await getObservation(db,query.get('observation')||query.get('image')||query.get('file'),subject);await db.query('COMMIT');
    if(!r)return send(res,404,{ok:false,error:'Observation not found'});
    if(query.has('image')||query.has('file')){const index=Number(query.get('index')||0),x=query.has('file')?r.payload.files?.[index]:r.payload.files?.[index]?.mime==='image/jpeg'?r.payload.files[index]:r.payload.screenshot;if(!x)return send(res,404,{ok:false,error:'No image'});res.setHeader('Content-Type',query.has('file')?'application/octet-stream':'image/jpeg');if(query.has('file'))res.setHeader('Content-Disposition','attachment');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Cache-Control','private, no-store');res.statusCode=200;return res.end(Buffer.from(x.base64,'base64'));}
    return send(res,200,{ok:true,observation:r});
   }
   if(query.has('observations')){const author=await loadTeamAuthors(db);const observations=(await loadProcessing(db,'observation',await listObservations(db,query.get('observations')||null,subject))).map(x=>({...x,author:author(x.author_subject),own:x.author_subject===subject}));await db.query('COMMIT');return send(res,200,{ok:true,observations});}
   const {rows}=await db.query('SELECT * FROM treasury.gold_arena WHERE author_subject=$1 ORDER BY (stopped_at IS NULL) DESC,started_at DESC LIMIT 1',[subject]);
   if(new URL(req.url||'/api/gold/arena',ORIGIN).searchParams.get('view')==='summary'){
    const a=presentArena(rows[0]);payload={arena:a?{id:a.id,stoppedAt:a.stoppedAt,equity:a.equity,allocated:a.allocated,trades:a.trades,open:a.open,lastTick:a.lastTick,strategies:a.rows.length,external:a.rows.filter(r=>r.external).length}:null,connections:await arenaConnections(db,subject)};
   }else{
   const {rows:history}=await db.query('SELECT id,author_subject,started_at,stopped_at FROM treasury.gold_arena WHERE author_subject=$1 ORDER BY started_at DESC LIMIT 100',[subject]);
   const author=await loadTeamAuthors(db);
   const {rows:catalogueNotes}=await db.query(`
    SELECT DISTINCT ON (payload->>'strategyId') payload->>'strategyId' AS strategy_id,
      payload->>'note' AS note, author_subject
    FROM treasury.strategy_observation
    WHERE archived_at IS NULL AND payload->>'strategyId' IS NOT NULL
      AND length(trim(payload->>'note'))>0
    ORDER BY payload->>'strategyId',created_at DESC,id DESC`);
   const notesByStrategy=new Map(catalogueNotes.map(note=>[note.strategy_id,{text:note.note,author:author(note.author_subject).name}]));
   payload={viewer:{...author(subject),role:canReview?'administrator':'contributor',canReview},accounts:author.directory,chartNotes:await loadChartResearch(db,subject,author),classic:await loadSession(db,subject),drafts:(await loadProcessing(db,'draft',await listDrafts(db))).map(d=>({...d,author:author(d.created_by)})),registry:(await listLibrary(db)).map(s=>({...s,catalogueNote:notesByStrategy.get(s.id)||null,author:author(s.approvedAuthor||process.env.TREASURY_ADMIN_SUBJECT),external:needsExternal(s.paperOptimized||s.definition)})),desks:DESKS,analyticalPause:ANALYTICAL_PAUSE_UTC,connections:await arenaConnections(db,subject),arena:rows[0]?{...presentArena(rows[0]),author:author(subject)}:null,history:history.map(({author_subject,...run})=>({...run,author:author(author_subject)}))};
   }
  }else{
   const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body||{});
   if(raw.length>1100000)throw new RangeError('Invalid request');
   const b=JSON.parse(raw);
   if(b.action==='prepare_status')payload={preparation:await getDemoPreparation(db,subject,b)};
   else if(b.action==='start'){if(!['baseline','paper_optimized'].includes(b.variant??'baseline'))throw new RangeError('Choose Baseline or Optimized for a new demo. Refresh the dashboard.');payload={arena:await startArena(db,subject,{...b,requirePrepared:true})};}
   else if(b.action==='stop')payload={arena:await stopArena(db,subject)};
   else if(b.action==='draft_detail'){payload={draft:await readDraft(db,b.id)};}
   else if(b.action==='save_draft'){await db.query('COMMIT');const draft=await saveDraft(pool(),subject,{id:b.id||null,revision:b.revision||0,draft:b.draft});return send(res,200,{ok:true,draft});}
   else if(b.action==='save_chart_note'){const author=await loadTeamAuthors(db);payload={annotation:{...await saveChartResearch(db,subject,b),author:author(subject)}};}
   else if(b.action==='trade_review')payload={tradeReview:await saveTradeReview(db,subject,b)};
   else if(b.action==='archive_observation'){await archiveObservation(db,subject,b.id);payload={archived:true};}
   else if(b.action==='save_research')payload={research:await saveResearch(db,subject,b)};
   else if(b.action==='save_observation')payload={observation:await saveObservation(db,subject,b.observation)};
   else if(b.action==='library_detail')payload={detail:await libraryDetail(db,b.strategyId,subject)};
   else if(b.action==='save_revision')payload={definition:await saveLibraryRevision(db,subject,b)};
   else if(b.action==='review'){if(b.kind!=='note'&&!canReview){await db.query('ROLLBACK');return send(res,403,{ok:false,error:'An administrator must review this revision.'});}await reviewLibrary(db,subject,b);payload={detail:await libraryDetail(db,b.strategyId,subject)};}
   else if(b.action==='inspect'){
    if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(b.id||''))throw new RangeError('Invalid run id');
     const {rows:[row]}=await db.query('SELECT * FROM treasury.gold_arena WHERE id=$1 AND author_subject=$2',[b.id,subject]);if(!row)throw new RangeError('Run not found');
    const {connectionId,...run}=presentArena(row);
    const author=await loadTeamAuthors(db);
    payload={arena:{...run,author:author(row.author_subject)}};
   }else throw new RangeError('Unknown action');
  }
  await db.query('COMMIT');return send(res,200,{ok:true,...payload,executionEnabled:false,autoEligible:false});
 }catch(e){await db?.query('ROLLBACK').catch(()=>{});return send(res,e instanceof DraftConflict?409:e instanceof RangeError||e instanceof SyntaxError?400:503,{ok:false,error:e instanceof DraftConflict||e instanceof RangeError||e instanceof SyntaxError?e.message:'Demo workspace unavailable'});}
 finally{db?.release();}
}
}
export default makeArenaHandler();
