import {loadTeamAuthors} from '../team-authors.js';
import {strategyBreakdown} from './history-breakdown.mjs';
// Read-only history of persisted paper snapshots. No engine calls or account mutation.
const n=v=>v===null||v===undefined||v===''||!Number.isFinite(Number(v))?null:Number(v);
const sum=(rows,key)=>rows.every(r=>n(r[key])!==null)?rows.reduce((a,r)=>a+Number(r[key]),0):null;
const diff=(a,b)=>a===null||b===null?null:a-b;
const validList=x=>Array.isArray(x)?x:[];
function stats(st,count){
 const trades=validList(st.trades);
 if(count===null||trades.length!==count||trades.some(t=>n(t.pnl)===null))return {wins:null,grossWin:null,grossLoss:null};
 return {wins:trades.filter(t=>Number(t.pnl)>0).length,grossWin:trades.reduce((a,t)=>a+Math.max(0,Number(t.pnl)),0),grossLoss:trades.reduce((a,t)=>a+Math.max(0,-Number(t.pnl)),0)};
}
function base(r,source,kind,mode){return {id:r.id,kind,source,mode:mode||'unknown',startedAt:r.started_at,stoppedAt:r.stopped_at??null,updatedAt:r.updated_at??r.stopped_at??null};}
function arenaLeg(l,capital){
 const d=l.definition||{},allocated=n(l.capital)??capital,equity=n(l.equity),realized=n(l.realized);
 return {id:l.id,version:d.version??null,family:d.family??null,title:d.title??l.id,desk:d.desk??null,tf:d.tf??null,allocated,equity,realized,marked:diff(equity,allocated),unrealized:diff(diff(equity,allocated),realized),trades:n(l.trades),wins:n(l.wins),grossWin:n(l.grossWin),grossLoss:n(l.grossLoss),maxDD:n(l.maxDD),open:l.position?1:0,reason:l.reason??null,decisions:l.decisions||{},exitStats:l.exitStats??null};
}
export function arenaHistoryRow(r){
 const st=r.state||{},capital=n(st.capital),legs=validList(st.legs).map(l=>arenaLeg(l,capital)),allocated=legs.length?sum(legs,'allocated'):null,equity=legs.length?sum(legs,'equity'):null,realized=legs.length?sum(legs,'realized'):null;
 return {...base(r,'live_quote','arena',st.mode),allocated,equity,realized,marked:diff(equity,allocated),unrealized:diff(diff(equity,allocated),realized),trades:sum(legs,'trades'),wins:sum(legs,'wins'),grossWin:sum(legs,'grossWin'),grossLoss:sum(legs,'grossLoss'),open:sum(legs,'open'),lastTick:n(st.lastTick),legs};
}
export function classicHistoryRow(r,rows=[]){
 const st=r.paper_state||{},allocated=n(r.capital_usd),equity=n(st.equity),realized=n(st.realized),trades=n(st.tradeCount);
 const legs=rows.map(l=>{const p=l.paper_state||{},a=n(l.allocated_usd),e=n(p.equity),v=n(p.realized),t=n(p.tradeCount);
 return {id:l.strategy_id,version:l.revision??null,family:'Classic',title:l.title??l.strategy_id,allocated:a,equity:e,realized:v,marked:diff(e,a),unrealized:diff(diff(e,a),v),trades:t,...stats(p,t),maxDD:n(p.research?.maxDD),open:p.position?1:0,reason:p.halted?'risk_limit':null,decisions:p.decisions||{},exitStats:null};});
 return {...base(r,r.market_source??'unknown','classic',r.mode),allocated,equity,realized,marked:diff(equity,allocated),unrealized:diff(diff(equity,allocated),realized),trades,...stats(st,trades),open:Array.isArray(st.positions)?st.positions.length:st.position?1:0,lastTick:n(st.lastTick),legs};
}
export function historyTotals(rows,{includeFixtures=false}={}){
 const a=rows.filter(r=>includeFixtures||r.source==='live_quote'),known=a.filter(r=>r.marked!==null&&r.realized!==null);
 return {sessions:a.length,missing:a.length-known.length,allocated:sum(a,'allocated'),marked:sum(known,'marked'),realized:sum(known,'realized'),unrealized:sum(known,'unrealized'),trades:sum(a,'trades'),wins:sum(a,'wins'),grossWin:sum(a,'grossWin'),grossLoss:sum(a,'grossLoss')};
}
export function historyStrategyTotals(rows,{includeFixtures=false}={}){
 const groups=new Map();
 for(const r of rows){if(!includeFixtures&&r.source!=='live_quote')continue;for(const l of r.legs){
 // Keep engine mode and version separate: identical IDs can mean different definitions.
 const key=JSON.stringify([r.kind,r.mode,l.id,l.version]);let g=groups.get(key);
 if(!g){g={key,id:l.id,version:l.version,family:l.family,mode:r.mode,kind:r.kind,title:l.title,legs:[],sessions:new Set()};groups.set(key,g);}
 g.legs.push(l);g.sessions.add(r.kind+':'+r.id);
 }}
 return [...groups.values()].map(({legs,sessions,...g})=>{const trades=sum(legs,'trades'),wins=sum(legs,'wins'),gw=sum(legs,'grossWin'),gl=sum(legs,'grossLoss'),realized=sum(legs,'realized');
 return {...g,sessions:sessions.size,trades,wins,realized,marked:sum(legs,'marked'),pf:gw!==null&&gl>0?gw/gl:null,expectancy:trades>0&&realized!==null?realized/trades:null,maxDD:legs.every(l=>l.maxDD!==null)?Math.max(...legs.map(l=>l.maxDD)):null};});
}
const UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const stamp=/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d(?::?\d\d)?)$/;
export async function loadDemoHistory(db,subject,query){
 const limit=50,at=query.get('beforeAt'),kind=query.get('beforeKind'),id=query.get('beforeId');
 if((at||kind||id)&&(!at||!stamp.test(at)||!['arena','classic'].includes(kind)||!UUID.test(id||'')))throw new RangeError('Invalid history cursor');
 const author=await loadTeamAuthors(db);
 await db.query("SELECT set_config('treasury.team_history','on',true)");
 const {rows}=await db.query(`WITH sessions AS (
 SELECT 'arena'::text kind,id,author_subject,started_at,stopped_at,updated_at,state,NULL::numeric capital_usd,NULL::jsonb paper_state,NULL::text market_source,NULL::text mode
 FROM treasury.gold_arena WHERE author_subject=$1 OR stopped_at IS NOT NULL
 UNION ALL
 SELECT 'classic'::text,id,author_subject,started_at,stopped_at,stopped_at,NULL::jsonb,capital_usd,paper_state,market_source,mode
 FROM treasury.treasury_demo WHERE author_subject=$1 OR stopped_at IS NOT NULL
 ) SELECT *,started_at::text cursor_at FROM sessions
 WHERE ($2::timestamptz IS NULL OR (started_at,kind,id)<($2::timestamptz,$3::text,$4::uuid))
 ORDER BY started_at DESC,kind DESC,id DESC LIMIT $5`,[subject,at||null,kind||null,id||null,limit+1]);
 const page=rows.slice(0,limit),classicIds=page.filter(r=>r.kind==='classic').map(r=>r.id);
 const legacy=classicIds.length?(await db.query(`SELECT l.demo_id,l.strategy_id,l.revision,l.allocated_usd,l.paper_state,s.title FROM treasury.treasury_demo_leg l JOIN treasury.treasury_demo d ON d.id=l.demo_id LEFT JOIN treasury.treasury_strategy_revision s ON s.strategy_id=l.strategy_id AND s.revision=l.revision WHERE (d.author_subject=$1 OR d.stopped_at IS NOT NULL) AND l.demo_id=ANY($2::uuid[]) ORDER BY l.slot_number`,[subject,classicIds])).rows:[];
 const sessions=page.map(r=>({... (r.kind==='arena'?arenaHistoryRow(r):classicHistoryRow(r,legacy.filter(l=>l.demo_id===r.id))),author:author(r.author_subject)}));
 const last=page.at(-1);
 return {sessions,nextCursor:rows.length>limit?{beforeAt:last.cursor_at,beforeKind:last.kind,beforeId:last.id}:null};
}
export async function loadDemoHistoryDetail(db,subject,kind,id){
 if(!UUID.test(id||'')||!['arena','classic'].includes(kind))throw new RangeError('Invalid session');
 const author=await loadTeamAuthors(db);
 await db.query("SELECT set_config('treasury.team_history','on',true)");
 if(kind==='arena'){
 const {rows:[r]}=await db.query('SELECT id,author_subject,started_at,stopped_at,updated_at,state FROM treasury.gold_arena WHERE (author_subject=$1 OR stopped_at IS NOT NULL) AND id=$2',[subject,id]);if(!r)return null;
 const session={...arenaHistoryRow(r),author:author(r.author_subject)},trades=validList(r.state?.legs).flatMap(l=>validList(l.recent).map(t=>({...t,strategyId:l.id,version:l.definition?.version??null})));
 const breakdowns=session.legs.map((l,i)=>({...l,definition:r.state.legs[i].definition??null,learning:r.state.legs[i].adaptiveLearning??null,lastSignal:r.state.legs[i].lastSignalDiagnostics??null,metrics:strategyBreakdown(l,validList(r.state.legs[i].recent))}));
 return {session,tradeCoverage:breakdowns.every(x=>x.metrics.sample.complete)?'complete':'recent_per_leg',trades,breakdowns};
 }
 const {rows:[r]}=await db.query('SELECT id,author_subject,started_at,stopped_at,capital_usd,paper_state,market_source,mode FROM treasury.treasury_demo WHERE (author_subject=$1 OR stopped_at IS NOT NULL) AND id=$2',[subject,id]);if(!r)return null;
 const {rows:legs}=await db.query('SELECT l.strategy_id,l.revision,l.allocated_usd,l.paper_state,s.title FROM treasury.treasury_demo_leg l JOIN treasury.treasury_demo d ON d.id=l.demo_id LEFT JOIN treasury.treasury_strategy_revision s ON s.strategy_id=l.strategy_id AND s.revision=l.revision WHERE (d.author_subject=$1 OR d.stopped_at IS NOT NULL) AND d.id=$2',[subject,id]);
 const {rows:ledger}=await db.query('SELECT t.trade,t.strategy_id,t.revision FROM treasury.paper_trade_ledger t JOIN treasury.treasury_demo d ON d.id=t.demo_id WHERE (d.author_subject=$1 OR d.stopped_at IS NOT NULL) AND d.id=$2 ORDER BY t.closed_at DESC LIMIT 1000',[subject,id]);
 const trades=ledger.length?ledger.filter(t=>t.trade).map(t=>({...t.trade,strategyId:t.strategy_id,version:t.revision})):validList(r.paper_state?.trades);
 const session={...classicHistoryRow(r,legs),author:author(r.author_subject)};
 const breakdowns=session.legs.map((l,i)=>{
 const unique=session.legs.filter(v=>v.id===l.id&&v.version===l.version).length===1;
 const matching=unique?trades.filter(t=>(t.strategyId??t.strategy_id)===l.id&&(t.version??t.revision)===l.version):[];
 const fallback=validList(legs[i].paper_state?.trades);
 const sample=matching.length===l.trades?matching:fallback;
 return {...l,definition:null,metrics:strategyBreakdown(l,sample)};
 });
 return {session,tradeCoverage:trades.length===session.trades?'complete':'partial',trades,breakdowns};
}
