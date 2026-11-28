// Fit available observations without fabricating missing candles.
export function chartWindow(bars,rangeMinutes,interval,fixed=false){
 const requested=Math.max(interval,rangeMinutes*60000);
 if(!bars.length)return {start:0,end:0,span:requested,count:0};
 const end=bars.at(-1).t;
 const earliest=bars[0].t;
 const span=fixed?requested:Math.min(requested,Math.max(5*interval,end-earliest+interval));
 return {start:end-span+interval,end,span,count:bars.length};
}

export function closingSnapshot(current,quote,points,verifiedArchive){
 const mid=(bid,ask)=>bid>0&&ask>=bid?(bid+ask)/2:NaN;
 const last=points?.at(-1);
 const candidates=[current,
  quote&&{at:Date.parse(quote.tickAt),price:mid(Number(quote.bid),Number(quote.ask)),kind:'tick'},
  last&&{at:last.t,price:last.close??mid(last.bid,last.ask),kind:'tick'},
  verifiedArchive
 ];
 return candidates.reduce((latest,item)=>Number.isFinite(item?.at)&&Number.isFinite(item?.price)&&item.price>0&&
  (!latest||item.at>latest.at||item.at===latest.at&&item.kind==='tick'&&latest.kind!=='tick')?item:latest,null);
}
