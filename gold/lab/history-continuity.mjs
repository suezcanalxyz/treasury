// Historical clock calibration uses authenticated account ticks and native M1 OHLC.
// Raw archive is never rewritten. Historical corrections are scoped to this account
// and to the contiguous current DST regime; older raw observations remain evidence.
import {loadSilverBars} from './external-evidence.mjs';
const M=60000,H=60*M,D=24*H;
export function scheduledClosed(at){
 const d=new Date(at),day=d.getUTCDay(),h=d.getUTCHours();
 return day===6||day===0&&h<23||day===5&&h>=21||day>=1&&day<=4&&h>=21&&h<23;
}
export function closedBucket(t,step){
 for(let x=t;x<t+step;x+=Math.min(step,H))if(!scheduledClosed(x))return false;
 return true;
}
export function knownClosureBetween(from,to,step){
 if(to<=from)return true;if(to-from>4*D)return false;
 for(let t=from;t<to;t+=step)if(!closedBucket(t,step))return false;
 return true;
}
const zoneKey=(at)=>['America/New_York','Europe/London','Europe/Athens'].map(timeZone=>new Intl.DateTimeFormat('en',{timeZone,timeZoneName:'shortOffset'}).formatToParts(new Date(at)).find(x=>x.type==='timeZoneName')?.value).join('/');
export function regimeStart(at,days=45){
 const key=zoneKey(at);let t=at;
 for(let i=1;i<=days;i++){const prev=at-i*D;if(zoneKey(prev)!==key)break;t=prev;}
 return Math.ceil(t/D)*D;
}
export function calibrateClock(rows){
 const valid=rows.filter(r=>Number(r.n)>=12&&Number(r.matches)/Number(r.n)>=.95);
 if(valid.length!==1)return null;
 const r=valid[0];return {offsetSeconds:Number(r.offset_seconds),matched:Number(r.matches),compared:Number(r.n)};
}
export async function loadCalibratedHistory(db,connectionId,at,server,withSilver=false){
 // Deliberately only support the verified MetaQuotes-Demo clock candidates.
 const candidates=server==='MetaQuotes-Demo'?[0,7200]:[0];
 const {rows:scores}=await db.query("WITH q AS (SELECT date_trunc('minute',tick_at) t,min(bid) lo,max(bid) hi FROM treasury.account_quote_history WHERE connection_id=$1 AND symbol='XAUUSD' AND tick_at>=$2::timestamptz-interval '24 hours' AND tick_at<date_trunc('minute',$2::timestamptz) GROUP BY 1 HAVING count(*)>=5), offsets AS (SELECT unnest($3::int[]) AS offset_seconds) SELECT o.offset_seconds,count(*)::int n,count(*) FILTER(WHERE a.low_price<=q.lo+0.02 AND a.high_price>=q.hi-0.02)::int matches FROM q CROSS JOIN offsets o JOIN treasury.account_candle_archive a ON a.connection_id=$1 AND a.resolution='M1' AND a.bar_at=q.t+o.offset_seconds*interval '1 second' AND a.received_at<=$2 AND NOT EXISTS(SELECT 1 FROM treasury.account_candle_conflict f WHERE f.connection_id=a.connection_id AND f.symbol='XAUUSD' AND f.resolution=a.resolution AND f.bar_at=a.bar_at AND f.detected_at<=$2) GROUP BY 1",[connectionId,new Date(at),candidates]);
 const clock=calibrateClock(scores);
 // Do not guess historical timestamps if a unique offset has not been corroborated.
 if(!clock)return {rows:[],clock:null,calendar:false};
 const from=regimeStart(at),calendar=server==='MetaQuotes-Demo'&&clock.offsetSeconds===7200&&new Intl.DateTimeFormat('en',{timeZone:'America/New_York',timeZoneName:'shortOffset'}).formatToParts(new Date(at)).some(p=>p.type==='timeZoneName'&&p.value==='GMT-5');
 const {rows}=await db.query("SELECT resolution,bar_at-$3::int*interval '1 second' AS bar_at,open_price,high_price,low_price,close_price FROM treasury.account_candle_archive a WHERE connection_id=$1 AND received_at<=$2 AND NOT EXISTS(SELECT 1 FROM treasury.account_candle_conflict f WHERE f.connection_id=a.connection_id AND f.symbol='XAUUSD' AND f.resolution=a.resolution AND f.bar_at=a.bar_at AND f.detected_at<=$2) AND bar_at>=$4::timestamptz+$3::int*interval '1 second' AND bar_at+CASE resolution WHEN 'M1' THEN interval '1 minute' WHEN 'M15' THEN interval '15 minutes' ELSE interval '1 hour' END<=$2::timestamptz+$3::int*interval '1 second' AND ((resolution='M1' AND bar_at>=$2::timestamptz-interval '7 days') OR (resolution='M15' AND bar_at>=$2::timestamptz-interval '30 days') OR resolution='H1') ORDER BY bar_at",[connectionId,new Date(at),clock.offsetSeconds,new Date(from)]);
 // Fill missing native M1 with complete, independently observed bid samples.
 const {rows:sampled}=await db.query("WITH ticks AS (SELECT tick_at,bid,date_trunc('minute',tick_at) b,lag(tick_at) OVER(ORDER BY tick_at) prev FROM treasury.account_quote_history WHERE connection_id=$1 AND symbol='XAUUSD' AND tick_at>=$2::timestamptz-interval '24 hours' AND tick_at<$2), m AS (SELECT b,(array_agg(bid ORDER BY tick_at))[1] o,max(bid) h,min(bid) l,(array_agg(bid ORDER BY tick_at DESC))[1] c,min(tick_at) first,max(tick_at) last,max(tick_at-prev) FILTER(WHERE prev>=b) gap FROM ticks GROUP BY b) SELECT 'M1' AS resolution,b AS bar_at,o AS open_price,h AS high_price,l AS low_price,c AS close_price FROM m WHERE b+interval '1 minute'<=$2 AND first-b<=interval '15 seconds' AND b+interval '1 minute'-last<=interval '15 seconds' AND coalesce(gap,interval '0 seconds')<=interval '30 seconds'",[connectionId,new Date(at)]);
 const byKey=new Map(rows.map(r=>[r.resolution+':'+Date.parse(r.bar_at),r]));
 for(const r of sampled){const key=r.resolution+':'+Date.parse(r.bar_at);if(!byKey.has(key))byKey.set(key,r);}
 const {rows:conflicts}=await db.query("SELECT DISTINCT resolution,bar_at-$3::int*interval '1 second' AS bar_at FROM treasury.account_candle_conflict WHERE connection_id=$1 AND symbol='XAUUSD' AND detected_at<=$2 AND bar_at>=$4::timestamptz+$3::int*interval '1 second'",[connectionId,new Date(at),clock.offsetSeconds,new Date(from)]);
 const silver=withSilver?await loadSilverBars(db,connectionId,at,clock.offsetSeconds):[];
 return {rows:[...byKey.values()],conflicts,clock:{...clock,regimeFrom:from},calendar,silver};
}
