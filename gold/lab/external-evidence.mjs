import {storeNativeBars} from '../history-archive.js';
const M=60000,STEP=15*M;
export async function scopeExternal(db,connectionId){await db.query("SELECT set_config('treasury.external_connection',$1,true)",[connectionId]);}
export async function storeSilverBars(db,connectionId,bars){
 await scopeExternal(db,connectionId);
 return storeNativeBars(db,connectionId,'XAGUSD','M15',bars);
}
export async function loadSilverBars(db,connectionId,at,offset){
 if(![0,7200].includes(offset))return [];
 await scopeExternal(db,connectionId);
 const {rows}=await db.query("SELECT bar_at-$3::int*interval '1 second' AS bar_at,close_price,received_at FROM treasury.account_external_candle a WHERE connection_id=$1 AND symbol='XAGUSD' AND NOT EXISTS(SELECT 1 FROM treasury.account_candle_conflict f WHERE f.connection_id=a.connection_id AND f.symbol='XAGUSD' AND f.resolution=a.resolution AND f.bar_at=a.bar_at AND f.detected_at<=$2) AND resolution='M15' AND received_at<=$2 AND bar_at+interval '15 minutes'<=$2::timestamptz+$3::int*interval '1 second' AND bar_at>=$2::timestamptz+$3::int*interval '1 second'-interval '12 hours' ORDER BY bar_at",[connectionId,new Date(at),offset]);
 return rows.map(r=>({t:Date.parse(r.bar_at),c:Number(r.close_price),knownAt:Date.parse(r.received_at)})).filter(r=>[r.t,r.c,r.knownAt].every(Number.isFinite)&&r.c>0&&r.t+STEP<=r.knownAt&&r.knownAt<=at);
}
export function silverEvidence(gold,silver,at){
 const a=gold?.at(-2),b=gold?.at(-1);if(!a||!b||b.t-a.t!==STEP||b.t+STEP>at||at-(b.t+STEP)>5*M||![a.c,b.c].every(v=>Number.isFinite(v)&&v>0))return null;
 const s=silver?.find(x=>x.t===a.t),t=silver?.find(x=>x.t===b.t);
 if(!s||!t||![s.c,t.c,s.knownAt,t.knownAt].every(Number.isFinite)||s.c<=0||t.c<=0||s.knownAt>at||t.knownAt>at||s.knownAt<s.t+STEP||t.knownAt<t.t+STEP)return null;
 return {kind:'silver',verified:true,aligned:true,observedAt:b.t+STEP,knownAt:Math.max(s.knownAt,t.knownAt,b.t+STEP),primaryReturn:b.c/a.c-1,confirmation:t.c/s.c-1,source:'paired_mt5_XAGUSD_M15_bid'};
}
