// Fit available observations without fabricating missing candles.
export function chartWindow(bars,rangeMinutes,interval){
 const requested=Math.max(interval,rangeMinutes*60000);
 if(!bars.length)return {start:0,end:0,span:requested,count:0};
 const end=bars.at(-1).t;
 const earliest=bars[0].t;
 const span=Math.min(requested,Math.max(5*interval,end-earliest+interval));
 return {start:end-span+interval,end,span,count:bars.length};
}
