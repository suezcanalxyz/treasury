// Local research archive only. Never commit broker observations or API credentials.
import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs';
import {fetchFredDaily,fetchBlsMonthly} from './market-feeds.mjs';
import {parseObservationBundle} from './market-observations.mjs';
const out=process.argv[2];if(!out)throw Error('Usage: node gold/lab/collect-market-context.mjs /private/path/context.json');
const prior=existsSync(out)?parseObservationBundle(JSON.parse(readFileSync(out,'utf8'))):[];
const results=await Promise.all([fetchFredDaily({apiKey:process.env.FRED_API_KEY}),fetchBlsMonthly()]);
const seen=new Set(prior.map(r=>JSON.stringify([r.series,r.observedAt,r.value,r.source,r.vintage??null])));
for(const r of results.flatMap(x=>x.observations)){const key=JSON.stringify([r.series,r.observedAt,r.value,r.source,r.vintage??null]);if(!seen.has(key)){seen.add(key);prior.push(r);}}
const observations=parseObservationBundle({schema:1,observations:prior});
writeFileSync(out+'.tmp',JSON.stringify({schema:1,observations}),{mode:0o600});renameSync(out+'.tmp',out);
console.log(JSON.stringify({sources:results.map(x=>({status:x.status,count:x.observations.length,errors:x.errors})),total:observations.length}));
if(results.every(x=>!x.observations.length))process.exitCode=1;
