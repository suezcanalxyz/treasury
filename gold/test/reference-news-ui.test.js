import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseGoldReference} from '../reference-gold.js';
import {classifyMarketTopic,normalizeMacroNews} from '../market-headlines.js';
import {renderDashboard} from '../dashboard.js';

const at='2026-11-23T22:32:13Z',now=Date.parse('2026-11-23T22:32:28Z');

test('reference returns indicative spot only and never executable broker bid/ask',()=>{
 const item=parseGoldReference({symbol:'XAU',currency:'USD',price:3634.399902,updatedAt:at},now);
 assert.equal(item.price,3634.399902);
 assert.equal(item.fresh,true);
 assert.equal(item.executable,false);
 assert.match(item.label,/NOT an executable broker quote/);
 assert.throws(()=>parseGoldReference({symbol:'BTC',currency:'USD',price:1,updatedAt:at},now),RangeError);
 assert.equal(parseGoldReference({symbol:'XAU',currency:'USD',price:1,updatedAt:at},now+600000).fresh,false);
});

test('news labels are topical, not forecasts, and reject non-approved origins',()=>{
 const source={kind:'markets',name:'Macro',host:'news.google.com',maxAgeHours:60};
 const items=normalizeMacroNews([
  {title:'Fed signals policy stance - News Agency',link:'https://news.google.com/rss/articles/ABC',pubDate:at},
  {title:'Injected link',link:'https://phishing.example/a',pubDate:at},
  {title:'Future news',link:'https://news.google.com/rss/articles/future',pubDate:'2030-01-01T00:00:00Z'},
 ],source,now);
 assert.equal(items.length,1);
 assert.equal(items[0].topic,'Rates');
 assert.equal(classifyMarketTopic('Gold and yields'),'Rates');
});

test('full-width news/header remains present without broker or DB',()=>{
 const reference=parseGoldReference({symbol:'XAU',currency:'USD',price:3634.4,updatedAt:at},now);
 const html=renderDashboard({reference,headlines:{items:[{
  title:'Fed rate decision <script>alert(1)</script>',publishedAt:at,
  source:'Federal Reserve',url:'https://www.federalreserve.gov/a.htm',topic:'Rates'}]}});
 assert.match(html,/primary-actions/);
 assert.match(html,/news-strip/);
 assert.match(html,/treasury-news\.js/);
 assert.match(html,/INDICATIVE · Gold API/);
 assert.match(html,/3634/);
 assert.doesNotMatch(html,/<script>alert\(1\)<\/script>/);
 assert.match(html,/data-nav-target="mt5-connect"/);
 assert.match(html,/referencePoints/);
});
