import test from 'node:test';
import assert from 'node:assert/strict';
import {marketEvidence, newsEvidence} from '../lab/chat-market-evidence.mjs';
const step=900000;
const start=Date.parse('2026-11-27T12:00:00Z');
function fixture(length=16){
 const gold=[],silver=[];
 let a=2000,b=25;
 for(let i=0;i<length;i++){
  const rate=i%3===0?0.003:-0.001;
  a*=1+rate;b*=1+rate/2;
  gold.push({resolution:'M15',bar_at:new Date(start+i*step).toISOString(),close_price:a});
  silver.push({t:start+i*step,c:b});
 }
 return {rows:gold,silver,clock:{offsetSeconds:7200}};
}
test('correlation aligns contiguous closed returns and reports coverage',()=>{
 const out=marketEvidence(fixture(),start+16*step);
 assert.equal(out.correlation.pairs,15);
 assert.equal(out.correlation.r,1);
 assert.equal(out.correlation.to,new Date(start+16*step).toISOString());
 const cut=fixture();cut.silver.splice(6,1);
 assert.equal(marketEvidence(cut,start+16*step).correlation.pairs,13);
 assert.equal(marketEvidence(fixture(10),start+16*step).correlation.r,null);
});
test('headline reactions require complete bars and are separated from feed freshness',()=>{
 const now=start+16*step, history=fixture();
 const news={updatedAt:new Date(now).toISOString(),stale:false,items:[
  {title:'Fed statement',source:'Federal Reserve',kind:'fed',url:'https://www.federalreserve.gov/news.htm',publishedAt:new Date(start+2*step+5000).toISOString()}
 ]};
 const report=newsEvidence(news,history,now);
 assert.equal(report.items[0].priceReaction.bars,4);
 assert.equal(newsEvidence({...news,stale:true},history,now).stale,true);
 history.rows.splice(4,1);
 assert.equal(newsEvidence(news,history,now).items[0].priceReaction,null);
});
