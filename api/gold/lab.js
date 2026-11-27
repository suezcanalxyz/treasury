import {loadTeamAuthors} from '../../gold/team-authors.js';
import {createHash} from 'node:crypto';
import {workspaceSubjectForRequest,securityHeaders} from '../../gold/auth.js';
import {database} from '../../gold/store.js';
import {getMacroHeadlines} from '../../gold/market-headlines.js';
import {GOLD001,validateGoldConfig} from '../../gold/lab/momentum.js';
const ORIGIN='https://treasury.suezcanal.xyz', MAX=2000000;
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const sha=v=>createHash('sha256').update(v).digest('hex');
const send=(res,code,value)=>{res.statusCode=code;return res.end(JSON.stringify(value));};
async function body(req){
 if(req.body&&typeof req.body==='object'){
  if(Buffer.byteLength(JSON.stringify(req.body))>MAX)throw new RangeError('payload too large');
  return req.body;
 }
 const chunks=[];let size=0;for await(const x of req){size+=x.length;if(size>MAX)throw new RangeError('payload too large');chunks.push(Buffer.from(x));}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
// A transaction-local subject prevents cross-request leakage in the connection pool.
function scopedDatabase(pool,subject){
 return {async query(sql,params){
  const client=await pool.connect();
  try{await client.query('BEGIN');await client.query("SELECT set_config('treasury.lab_subject',$1,true)",[subject]);const result=await client.query(sql,params);await client.query('COMMIT');return result;}
  catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}
  finally{client.release();}
 }};
}
export function validDataset(p){
 if(!p||p.symbol!=='XAUUSD'||!Number.isFinite(Date.parse(p.fromUtc))||!Number.isFinite(Date.parse(p.toUtc))||Date.parse(p.toUtc)<=Date.parse(p.fromUtc))return false;
 const statuses=['ok','empty','missing','error'];
 if(p.schema===1)return ['mt5','dukascopy'].includes(p.source)&&Array.isArray(p.hours)&&p.hours.length>0&&p.hours.length<=9000&&p.hours.every(x=>x&&statuses.includes(x.status)&&Number.isInteger(x.ticks)&&x.ticks>=0);
 if(p.schema!==2||p.source!=='dukascopy_third_party_archive'||!/^[a-f0-9]{40}$/.test(p.sourceCommit||'')||!Array.isArray(p.files)||!p.files.length||p.files.length>1000)return false;
 return p.files.every((x,i)=>x&&['ok','error'].includes(x.status)&&/^XAUUSD_\d{4}_w\d{2}\.csv\.gz$/.test(x.file||'')&&Number.isInteger(x.rows)&&x.rows>0&&Number.isInteger(x.compressed_bytes)&&x.compressed_bytes>0&&Number.isFinite(Date.parse(x.date_from))&&Date.parse(x.date_to_exclusive)>Date.parse(x.date_from)&&(i===0||p.files[i-1].date_to_exclusive===x.date_from)&&(x.status==='error'||(x.path===x.file&&/^[a-f0-9]{64}$/.test(x.sha256||''))))&&Date.parse(p.files[0].date_from)===Date.parse(p.fromUtc)&&Date.parse(p.files.at(-1).date_to_exclusive)===Date.parse(p.toUtc);
}
async function insert(db,subject,kind,title,payload,shared=false,identity=null){
 const hash=sha(identity||JSON.stringify(payload));
 const {rows}=await db.query('INSERT INTO treasury.gold_lab_record(author_subject,kind,title,payload,content_sha256,shared) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id',[subject,kind,title.slice(0,200),payload,hash,shared]);
 return rows[0]?.id||null;
}
export function draftProposal(prompt){
 if(typeof prompt!=='string'||!prompt.trim()||prompt.length>5000)throw new RangeError('Prompt must be 1–5000 characters');
 const overrides={},recognized=[];
 const pick=(p,k)=>{const m=prompt.match(p);if(m){overrides[k]=Number(m[1].replace(',','.'));recognized.push(k);}};
 pick(/(?:risk(?: per trade)?|rischio)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*%/i,'riskPct');
 pick(/(?:ATR(?: multiple)?|moltiplicatore ATR)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i,'atrMultiple');
 pick(/(?:target|take profit)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*R\b/i,'targetR');
 pick(/(?:lookback|breakout period)\s*[:=]?\s*(\d+)/i,'lookback');
 pick(/(?:news pause|pausa news)\s*[:=]?\s*(\d+)/i,'macroPauseMinutes');
 const config=validateGoldConfig({...overrides,calendarVerified:false,macroFilter:true});
 return {asset:'XAUUSD',strategy:'GOLD-001/v0.1',prompt,config,recognized,
  entry:'H4 EMA50 + H1 EMA20/50 and EMA20 slope + closed M15 breakout, symmetric direction',
  exit:'ATR stop, target R, time stop, daily loss and drawdown limits',
  status:'draft',validation:'not_validated',compiler:'local template parser, not an LLM',
  warning:'Only explicitly recognized parameters are applied. Other text is a hypothesis for Codex/human review. No trade execution.'};
}
export default async function lab(req,res){
 securityHeaders(res);res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');
 const subject=await workspaceSubjectForRequest(req,res);
 if(!subject)return send(res,401,{ok:false,error:'Unauthorized'});
 const db=scopedDatabase(database(),subject);
 try{
  if(req.method==='GET'){
   const id=new URL(req.url,ORIGIN).searchParams.get('id');
   if(id){if(!uuid.test(id))throw new RangeError('invalid id');
    const {rows}=await db.query('SELECT id,kind,title,payload,shared,created_at FROM treasury.gold_lab_record WHERE id=$1 AND (author_subject=$2 OR shared)',[id,subject]);
    return send(res,rows.length?200:404,{ok:!!rows.length,record:rows[0]||null});}
   const [{rows:records},{rows:coverage},{rows:archive},{rows:verifiedRuns}]=await Promise.all([
    db.query('SELECT id,kind,title,shared,created_at,author_subject FROM treasury.gold_lab_record WHERE author_subject=$1 OR shared ORDER BY created_at DESC LIMIT 100',[subject]),
    db.query("SELECT count(*)::int ticks,min(h.tick_at) oldest,max(h.tick_at) newest FROM treasury.account_quote_history h JOIN treasury.treasury_mt5_connection c ON c.id=h.connection_id WHERE c.author_subject=$1 AND h.symbol='XAUUSD'",[subject]),
    db.query("SELECT title,payload,created_at FROM treasury.gold_lab_record WHERE kind='dataset' AND payload->>'validation'='local_file_integrity_verified' AND (author_subject=$1 OR shared) ORDER BY created_at DESC LIMIT 1",[subject]),
    db.query("SELECT title,payload,created_at FROM treasury.gold_lab_record WHERE kind='run' AND payload->>'validation'='internal_replay_verified' AND (author_subject=$1 OR shared) ORDER BY created_at DESC LIMIT 1",[subject])
   ]);
   const author=await loadTeamAuthors(db);
   return send(res,200,{ok:true,records:records.map(({author_subject,...record})=>({...record,author:author(author_subject)})),coverage:coverage[0],archive:archive[0]||null,verifiedRun:verifiedRuns[0]||null,config:GOLD001,executionEnabled:false});
  }
  if(req.method!=='POST')return send(res,405,{ok:false,error:'Method not allowed'});
  if(req.headers.origin!==ORIGIN)return send(res,403,{ok:false,error:'Invalid origin'});
  const b=await body(req);
  if(b.action==='draft'){
   const proposal=draftProposal(b.prompt);
   const id=await insert(db,subject,'draft','GOLD-001 · draft hypothesis',proposal,b.shared===true);
   return send(res,200,{ok:true,id,proposal});
  }
  if(b.action==='capture_news'){
   const news=await getMacroHeadlines();let saved=0;
   if(!news.stale)for(const item of news.items||[]){
    const payload={...item,observedAt:new Date().toISOString(),provenance:'RSS live observation, not historical availability or trade signal'};
    if(await insert(db,subject,'headline',item.title,payload,false,item.url+'\n'+item.publishedAt))saved++;
   }
   return send(res,200,{ok:true,saved,stale:news.stale,sources:news.sourceStatus||[]});
  }
  if(b.action==='import_run'){
   const p=b.report;
   if(!p||typeof p!=='object'||![1,2].includes(p.schema)||p.symbol!=='XAUUSD'||!['mt5','dukascopy','dukascopy_third_party_archive'].includes(p.source)||
    !Number.isFinite(p.from)||!Number.isFinite(p.to)||p.to<=p.from||!/^[a-f0-9]{64}$/.test(p.manifestSha256||'')||
    (p.schema===1?(!Array.isArray(p.variants)||p.variants.length>20):!p.candidate)||!p.coverage||!p.baseline)throw new RangeError('Invalid replay report');
   const payload={...p,gate:null,validation:'user_supplied_unverified',executionEnabled:false};
   const id=await insert(db,subject,'run','Imported replay · '+p.source,payload,false);
   return send(res,200,{ok:true,id,validation:payload.validation});
  }
  if(b.action==='import_calendar'){
   const p=b.calendar;
   if(!p||typeof p!=='object'||!Array.isArray(p.events)||p.events.length>3000||
    !Number.isFinite(Date.parse(p.coverageFrom))||!Number.isFinite(Date.parse(p.coverageTo))||Date.parse(p.coverageTo)<=Date.parse(p.coverageFrom)||
    p.events.some(e=>!Number.isFinite(e.scheduledAt)||!Number.isFinite(e.knownAt)||e.knownAt>e.scheduledAt||
      !['high','medium','low'].includes(e.impact)||typeof e.source!=='string'||!e.source.startsWith('https://')))throw new RangeError('Invalid calendar');
   const id=await insert(db,subject,'macro_event','Imported macro calendar · pending review',{...p,verified:false},false);
   return send(res,200,{ok:true,id,verified:false});
  }
  if(b.action==='import_dataset'){
   const p=b.manifest;
   if(!validDataset(p))throw new RangeError('Invalid dataset manifest');
   // User-imported evidence stays private and unverified, even for public sources.
   const id=await insert(db,subject,'dataset','Imported dataset · '+p.source,{...p,gate:null,validation:'user_supplied_unverified'},false);
   return send(res,200,{ok:true,id});
  }
  return send(res,400,{ok:false,error:'Unknown action'});
 }catch(e){const bad=e instanceof RangeError||e instanceof SyntaxError;return send(res,bad?400:503,{ok:false,error:bad?e.message:'Gold Lab storage unavailable'});}
}
