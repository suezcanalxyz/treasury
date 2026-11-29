import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {riskEstimate,wickGap} from '../../public/treasury-mobile-tools.js';

const pub=f=>new URL('../../public/'+f,import.meta.url);
test('installable mobile manifest uses existing static start page and icons',()=>{
 const m=JSON.parse(readFileSync(pub('treasury.webmanifest'),'utf8'));
 assert.equal(m.start_url,'/mobile.html');assert.equal(m.display,'standalone');
 for(const i of m.icons){assert.ok(existsSync(pub(i.src.slice(1))));const bytes=readFileSync(pub(i.src.slice(1)));assert.equal(bytes.readUInt32BE(16),Number(i.sizes.split('x')[0]));assert.equal(bytes.readUInt32BE(20),Number(i.sizes.split('x')[1]));}
 for(const f of ['mobile.html','treasury-sw.js','treasury-mobile-install.js','treasury-mobile-tools.js'])assert.ok(existsSync(pub(f)));
});
test('offline sizing is bounded by risk including costs, not lots or orders',()=>{
 assert.deepEqual(riskEstimate({budget:1000,risk:1,stop:2,cost:0.5}),{riskUsd:10,unitRisk:2.5,ounces:4});
 assert.ok(riskEstimate({budget:123,risk:1,stop:3,cost:0.25}).ounces*3.25<=1.23);
 for(const values of [{budget:0,risk:1,stop:1,cost:0},{budget:100,risk:101,stop:1,cost:0},{budget:100,risk:1,stop:0,cost:0},{budget:100,risk:1,stop:1,cost:-1}])assert.throws(()=>riskEstimate(values),RangeError);
});
test('offline FVG checks strict wick separation and validates candle bounds',()=>{
 assert.deepEqual(wickGap({firstHigh:2002,firstLow:2000,thirdHigh:2007,thirdLow:2005}),{direction:'Bullish',lower:2002,upper:2005});
 assert.deepEqual(wickGap({firstHigh:2007,firstLow:2005,thirdHigh:2002,thirdLow:2000}),{direction:'Bearish',lower:2002,upper:2005});
 assert.equal(wickGap({firstHigh:2002,firstLow:2000,thirdHigh:2007,thirdLow:2002}),null);
 assert.throws(()=>wickGap({firstHigh:2000,firstLow:2002,thirdHigh:2007,thirdLow:2005}),RangeError);
});
test('service worker never intercepts authentication, API, private pages, query strings or writes',async()=>{
 const listeners={},precache=[];
 const cache={addAll:async paths=>precache.push(...paths),match:async()=>({publicAsset:true})};
 class FakeRequest{constructor(input,options={}){this.url=typeof input==='string'?input:input.url;this.credentials=options.credentials;}}
 runInNewContext(readFileSync(pub('treasury-sw.js'),'utf8'),{self:{location:{origin:'https://treasury.suezcanal.xyz'},addEventListener:(k,f)=>listeners[k]=f,clients:{claim:async()=>{}},skipWaiting:async()=>{}},caches:{open:async()=>cache},URL,Request:FakeRequest,fetch:async()=>{throw Error('unexpected network');}});
 let installed;listeners.install({waitUntil:p=>installed=p});await installed;
 assert.equal(precache.length,7);assert.ok(precache.every(r=>r.credentials==='omit'&&!r.url.startsWith('/api/')));
 for(const [method,path] of [['GET','/'],['GET','/api/workspace?account=1'],['GET','/api/auth/callback?code=secret'],['GET','/api/gold/arena'],['GET','/api/workspace?research_snapshot=1'],['GET','/mobile.html?x=private'],['POST','/mobile.html'],['GET','https://example.org/mobile.html']]){
  let called=false;listeners.fetch({request:{method,url:new URL(path,'https://treasury.suezcanal.xyz').href},respondWith:()=>{called=true;}});assert.equal(called,false,path);
 }
 let result;listeners.fetch({request:{method:'GET',url:'https://treasury.suezcanal.xyz/mobile.html'},respondWith:p=>result=p});assert.equal((await result).publicAsset,true);
});
