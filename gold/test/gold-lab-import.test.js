import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {validDataset} from '../../api/gold/lab.js';
const hour='2026-11-23T13:00:00Z',end='2026-11-23T14:00:00Z';
const goodWeekly=()=>({schema:2,source:'dukascopy_third_party_archive',sourceCommit:'a'.repeat(40),symbol:'XAUUSD',fromUtc:'2026-11-16T00:00:00Z',toUtc:'2026-11-23T00:00:00Z',files:[{status:'ok',file:'XAUUSD_2026_w46.csv.gz',path:'XAUUSD_2026_w46.csv.gz',rows:100,compressed_bytes:1000,date_from:'2026-11-16',date_to_exclusive:'2026-11-23',sha256:'b'.repeat(64)}]});
test('weekly evidence validator accepts publisher manifests and rejects bad digests, paths and ranges',()=>{
 assert.equal(validDataset(goodWeekly()),true);
 for(const patch of [{sha256:'bad'},{path:'../private.csv.gz'},{date_from:'2026-11-17'},{rows:0}]){
  const m=goodWeekly();Object.assign(m.files[0],patch);assert.equal(validDataset(m),false);
 }
 const m=goodWeekly();m.files.push({...m.files[0],date_from:'2026-11-24',date_to_exclusive:'2026-12-01'});assert.equal(validDataset(m),false);
 assert.equal(validDataset({schema:1,source:'mt5',symbol:'XAUUSD',fromUtc:hour,toUtc:end,hours:[{status:'ok',ticks:1}]}),true);
});
test('MT5 replay rejects changed archive even when row count and quotes are valid',()=>{
 const d=mkdtempSync(join(tmpdir(),'gold-checksum-'));
 try{
  const ticks=join(d,'ticks.gz'),manifest=join(d,'manifest.json'),out=join(d,'out.json');
  const input=gzipSync(JSON.stringify({at:Date.parse(hour),bid:3500,ask:3500.15})+'\n');
  writeFileSync(ticks,input);
  const m={schema:1,source:'mt5',symbol:'XAUUSD',fromUtc:hour,toUtc:end,hours:[{status:'ok',ticks:1}],archiveSha256:'a'.repeat(64)};
  const script=fileURLToPath(new URL('../lab/replay.mjs',import.meta.url));
  const run=()=>spawnSync(process.execPath,[script,'--ticks',ticks,'--manifest',manifest,'--from',hour,'--to',end,'--out',out],{encoding:'utf8'});
  writeFileSync(manifest,JSON.stringify(m));const bad=run();assert.notEqual(bad.status,0);assert.match(bad.stderr,/checksum mismatch/);assert.equal(existsSync(out),false);
  m.archiveSha256=createHash('sha256').update(input).digest('hex');writeFileSync(manifest,JSON.stringify(m));const ok=run();assert.equal(ok.status,0,ok.stderr);assert.equal(existsSync(out),true);
 }finally{rmSync(d,{recursive:true,force:true});}
});