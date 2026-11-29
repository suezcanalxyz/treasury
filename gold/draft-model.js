// Research-only draft schema. Never feed this object to the execution engine.
export const fields = Object.freeze({
  title: {label:'Strategy name', example:'London breakout', max:120},
  idea: {label:'Trading idea', example:'Describe the market behavior you have observed.', max:8000},
  entry: {label:'Entry conditions', example:'What must happen before buying or selling?', max:8000},
  exit: {label:'Exit conditions', example:'What invalidates the idea or closes a position?', max:8000},
  conditions: {label:'Market conditions', example:'Session, volatility, news, and situations to avoid.', max:8000},
  notes: {label:'Notes and observations', example:'Explain uncertainties, examples and exceptions.', max:12000}
});
export const numericFields = Object.freeze({
  timeframe:{label:'Chart interval 1',unit:'minutes',min:1,max:10080,integer:true,example:'60'},
  timeframe2:{label:'Chart interval 2 (optional)',unit:'minutes',min:1,max:10080,integer:true,example:'15'},
  timeframe3:{label:'Chart interval 3 (optional)',unit:'minutes',min:1,max:10080,integer:true,example:'1'},
  riskPct:{label:'Capital at risk per trade',unit:'%',min:0,max:100,example:'0.5'},
  maxSpread:{label:'Maximum bid/ask difference',unit:'USD per troy ounce',min:0,max:1000,example:'0.5'}
});
function plain(v){return v!==null && typeof v==='object' && !Array.isArray(v) && [Object.prototype,null].includes(Object.getPrototypeOf(v));}
function str(v,max,label,required=false){
  if(v===undefined||v===null)v='';
  if(typeof v!=='string'||v.length>max||v.includes('\u0000')||(required&&!v.trim()))throw new RangeError(label);
  return v.trim();
}
function num(v,meta,key){
  if(v===undefined||v===null||v==='')return null;
  if(typeof v==='string'&&!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(v.trim()))throw new RangeError(key);
  if(!['number','string'].includes(typeof v))throw new RangeError(key);
  const n=Number(v);
  if(!Number.isFinite(n)||n<meta.min||n>meta.max||(meta.integer&&!Number.isInteger(n)))throw new RangeError(key);
  return n;
}
function distance(v,key){
  if(v===undefined||v===null)return null;
  if(!plain(v)||!['usd_per_ounce','percent','rule'].includes(v.mode))throw new RangeError(key);
  if(v.mode==='rule')return {mode:v.mode,value:null,explanation:str(v.explanation,2000,key,true)};
  const value=num(v.value,{min:0.000001,max:v.mode==='percent'?100:10000},key);
  if(value===null)throw new RangeError(key);
  return {mode:v.mode,value,explanation:str(v.explanation,2000,key)};
}
export const researchMethods=Object.freeze([['fvg','Fair Value Gap'],['smc','Smart Money Concepts'],['structure','Market structure'],['liquidity','Liquidity sweep'],['sessions','Sessions / Killzones'],['trend','Trend'],['momentum','Momentum'],['volatility','Volatility']]);
export function validateDraft(input){
  if(!plain(input))throw new RangeError('Draft must be an object');
  const allowed=new Set([...Object.keys(fields),...Object.keys(numericFields),'direction','stop','target','variables','methods']);
  if(Object.keys(input).some(k=>!allowed.has(k)))throw new RangeError('Unknown draft field');
  const result={};
  for(const [k,m] of Object.entries(fields))result[k]=str(input[k],m.max,k,k==='title');
  for(const [k,m] of Object.entries(numericFields))result[k]=num(input[k],m,k);
  const intervals=[result.timeframe,result.timeframe2,result.timeframe3].filter(v=>v!==null);
  if(new Set(intervals).size!==intervals.length)throw new RangeError('Choose distinct chart intervals');
  const methods=input.methods??[];
  if(!Array.isArray(methods)||methods.length>researchMethods.length||methods.some(m=>!researchMethods.some(([id])=>id===m))||new Set(methods).size!==methods.length)throw new RangeError('Invalid research methods');
  result.methods=methods;
  result.direction=input.direction??'unspecified';
  if(!['unspecified','buy','sell','both'].includes(result.direction))throw new RangeError('direction');
  result.stop=distance(input.stop,'stop');result.target=distance(input.target,'target');
  const vars=input.variables??[];
  if(!Array.isArray(vars)||vars.length>30)throw new RangeError('variables');
  const names=new Set();
  result.variables=vars.map(v=>{
    if(!plain(v))throw new RangeError('variable');
    const name=str(v.name,80,'variable name',true);
    if(names.has(name.toLowerCase()))throw new RangeError('duplicate variable');
    names.add(name.toLowerCase());
    return {name,value:str(v.value,200,'variable value'),unit:str(v.unit,80,'variable unit'),explanation:str(v.explanation,2000,'variable explanation',true)};
  });
  return result;
}
