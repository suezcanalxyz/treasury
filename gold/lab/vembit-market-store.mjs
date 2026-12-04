const SYMBOLS=new Set(['XAUUSD','XAGUSD','EURUSD','GBPUSD','NAS100','SPX500','US30']);
const FRAMES={'1m':60000,'5m':300000,'15m':900000,'1h':3600000,'4h':14400000,'1d':86400000};
const price=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const epoch=x=>x instanceof Date?x.getTime():Date.parse(x);
const fromMark=r=>r?{source:'vembit',symbol:r.symbol,at:epoch(r.observed_at),mark:Number(r.mark),priceBasis:'provider_mark',bidAskVerified:false}:null;
const fromCandle=r=>({source:'vembit',symbol:r.symbol,interval:r.resolution,t:epoch(r.bar_at),closedAt:epoch(r.closed_at),o:Number(r.o),h:Number(r.h),l:Number(r.l),c:Number(r.c),volume:r.volume==null?null:Number(r.volume),priceBasis:'provider_mark'});
function symbolCheck(symbol){if(!SYMBOLS.has(symbol))throw new RangeError('unsupported_symbol');return symbol;}
export async function persistVembitMarks(db,marks,at=Date.now()){
 if(!Array.isArray(marks)||marks.length>1000||!Number.isSafeInteger(at)||marks.some(q=>q?.source!=='vembit'||!SYMBOLS.has(q.symbol)||q.priceBasis!=='provider_mark'||q.bidAskVerified!==false||!price(q.mark)||!Number.isSafeInteger(q.at)||q.at>at||at-q.at>60000))throw new RangeError('invalid_vembit_marks');
 if(!marks.length)return 0;
 const r=await db.query(`INSERT INTO treasury.vembit_mark(symbol,observed_at,mark)
 SELECT x.symbol,to_timestamp(x.at/1000.0),x.mark FROM jsonb_to_recordset($1::jsonb) AS x(symbol text,at bigint,mark numeric)
 ON CONFLICT DO NOTHING`,[JSON.stringify(marks)]);return r.rowCount;
}
export async function persistVembitCandles(db,rows,at=Date.now()){
 if(!Array.isArray(rows)||rows.length>1000||!Number.isSafeInteger(at)||rows.some(b=>b?.source!=='vembit'||!SYMBOLS.has(b.symbol)||b.priceBasis!=='provider_mark'||!Object.hasOwn(FRAMES,b.interval)||!Number.isSafeInteger(b.t)||b.t%FRAMES[b.interval]||b.closedAt!==b.t+FRAMES[b.interval]||b.closedAt>at||![b.o,b.h,b.l,b.c].every(price)||b.h<Math.max(b.o,b.l,b.c)||b.l>Math.min(b.o,b.c)||b.volume!==null&&(!Number.isFinite(b.volume)||b.volume<0)))throw new RangeError('invalid_vembit_candles');
 if(!rows.length)return 0;
 const r=await db.query(`INSERT INTO treasury.vembit_candle(symbol,resolution,bar_at,closed_at,o,h,l,c,volume)
 SELECT x.symbol,x.interval,to_timestamp(x.t/1000.0),to_timestamp(x."closedAt"/1000.0),x.o,x.h,x.l,x.c,x.volume
 FROM jsonb_to_recordset($1::jsonb) AS x(symbol text,interval text,t bigint,"closedAt" bigint,o numeric,h numeric,l numeric,c numeric,volume numeric)
 ON CONFLICT DO NOTHING`,[JSON.stringify(rows)]);return r.rowCount;
}
export async function latestVembitMark(db,symbol,at){
 const {rows:[row]}=await db.query('SELECT symbol,observed_at,mark FROM treasury.vembit_mark WHERE symbol=$1 AND observed_at<=$2 AND received_at<=$2 ORDER BY observed_at DESC LIMIT 1',[symbolCheck(symbol),new Date(at)]);return fromMark(row);
}
export async function vembitMarksAfter(db,symbol,after,at,limit=2500){
 const {rows}=await db.query('SELECT symbol,observed_at,mark FROM treasury.vembit_mark WHERE symbol=$1 AND observed_at>$2 AND observed_at<=$3 AND received_at<=$3 ORDER BY observed_at LIMIT $4',[symbolCheck(symbol),new Date(after),new Date(at),Math.min(2500,Math.max(1,limit))]);return rows.map(fromMark);
}
export async function vembitHistory(db,symbol,at,intervals=['1m','15m','1h']){
 if(!Array.isArray(intervals)||!intervals.length||intervals.some(x=>!Object.hasOwn(FRAMES,x)))throw new RangeError('invalid_intervals');
 const {rows}=await db.query(`SELECT symbol,resolution,bar_at,closed_at,o,h,l,c,volume FROM treasury.vembit_candle
 WHERE symbol=$1 AND received_at<=$2 AND closed_at<=$2 AND resolution=ANY($3::text[])
 AND bar_at>=$2::timestamptz-CASE resolution WHEN '1m' THEN interval '7 days' WHEN '5m' THEN interval '14 days' WHEN '15m' THEN interval '30 days' WHEN '1h' THEN interval '45 days' ELSE interval '365 days' END ORDER BY bar_at`,[symbolCheck(symbol),new Date(at),intervals]);return rows.map(fromCandle);
}

export async function vembitChartCandles(db,symbol,interval,at,{days=1,limit=500}={}){
 if(!Object.hasOwn(FRAMES,interval)||![1,7,30,93].includes(days)||!Number.isInteger(limit)||limit<1||limit>2500)throw new RangeError('invalid_chart_request');
 const {rows}=await db.query(`SELECT symbol,resolution,bar_at,closed_at,o,h,l,c,volume FROM treasury.vembit_candle
 WHERE symbol=$1 AND resolution=$2 AND received_at<=$3 AND closed_at<=$3 AND bar_at>=$3::timestamptz-make_interval(days=>$4)
 ORDER BY bar_at DESC LIMIT $5`,[symbolCheck(symbol),interval,new Date(at),days,limit]);
 return rows.reverse().map(fromCandle).map(b=>({t:b.t,open:b.o,high:b.h,low:b.l,close:b.c}));
}
export async function vembitChartMarks(db,symbol,at){
 const {rows}=await db.query(`SELECT observed_at,mark FROM treasury.vembit_mark
 WHERE symbol=$1 AND received_at<=$2 AND observed_at<=$2 AND observed_at>$2::timestamptz-interval '5 minutes'
 ORDER BY observed_at DESC LIMIT 3000`,[symbolCheck(symbol),new Date(at)]);
 return rows.reverse().map(r=>({t:epoch(r.observed_at),mark:Number(r.mark)}));
}
