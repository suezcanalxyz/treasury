// Conservative local parser for no-code bot prompts. Never invent a trading signal.
export function parseBotPrompt(input) {
 const text=String(input||'').trim();
 if(!text||text.length>5000)throw new RangeError('Prompt must contain 1–5000 characters');
 const proposed={};const recognized=[];
 const decimal=s=>Number(s.replace(',','.'));
 const pick=(pattern,key,min,max,label)=>{const match=text.match(pattern);
  if(match){const value=decimal(match[1]);if(Number.isFinite(value)&&value>=min&&value<=max){proposed[key]=value;recognized.push(label);} }
 };
 pick(/(?:stop\s*loss|\bsl\b|وقف\s*الخسارة)\s*(?:of|at|=|:)?\s*(\d+(?:[.,]\d+)?)/i,'stopValue',.01,1000,'stop loss');
 pick(/(?:take\s*profit|\btp\b|هدف\s*الربح)\s*(?:of|at|=|:)?\s*(\d+(?:[.,]\d+)?)/i,'targetValue',.01,10000,'take profit');
 pick(/(?:risk\s*(?:per\s*trade)?|risk\s*%|rischio)\s*(?:of|at|=|:)?\s*(\d+(?:[.,]\d+)?)/i,'riskPct',.01,5,'risk');
 pick(/(?:fast\s*(?:ma|average)|media\s*veloce)\s*(?:of|=|:)?\s*(\d+)/i,'fastPeriod',2,200,'fast moving average');
 pick(/(?:slow\s*(?:ma|average)|media\s*lenta)\s*(?:of|=|:)?\s*(\d+)/i,'slowPeriod',3,400,'slow moving average');
 pick(/(?:timeframe|candle\s*(?:period)?|intervallo)\s*(?:of|=|:)?\s*(\d+)/i,'timeframe',1,1440,'timeframe');
 const from=text.match(/(?:entry\s*(?:from|at)|enter\s*at|ingresso\s*(?:dalle|alle))\s*([01]\d|2[0-3]):([0-5]\d)/i);
 if(from){proposed.tradeWindowStart=from[1]+':'+from[2];recognized.push('entry time');}
 const until=text.match(/(?:entry\s*(?:until|to)|until|fino\s*alle)\s*([01]\d|2[0-3]):([0-5]\d)/i);
 if(until){proposed.tradeWindowEnd=until[1]+':'+until[2];recognized.push('entry end');}
 const percent=/\b(?:stop\s*loss|take\s*profit|SL|TP)\s*(?:of|at|=|:)?\s*\d+(?:[.,]\d+)?\s*%/i;
 if(percent.test(text)){
  if(/(?:stop\s*loss|\bsl\b)\s*(?:of|at|=|:)?\s*\d+(?:[.,]\d+)?\s*%/i.test(text))proposed.stopMode='percent';
  if(/(?:take\s*profit|\btp\b)\s*(?:of|at|=|:)?\s*\d+(?:[.,]\d+)?\s*%/i.test(text))proposed.targetMode='percent';
 }
 if(/\b(?:observe\s*only|do\s*not\s*trade|no\s*auto\s*entry)\b/i.test(text)){
  proposed.entryCondition='observe_only';recognized.push('observation mode');
 }
 if(/\b(?:rsi|bollinger|macd|trailing\s*stop|news\s*trigger|ai\s*prediction)\b/i.test(text))
  return {proposed,recognized,warning:'This prompt mentions an indicator or feature not yet executable by the current engine. It remains research text until a compatible rule module is added.'};
 return {proposed,recognized,warning:recognized.length?'Review the compiled parameters and save a strategy revision.':'No executable rule recognized. Keep this text as the strategy hypothesis and configure its rules manually.'};
}
