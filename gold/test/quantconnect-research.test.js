import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createQuantConnectResearch,qcHeaders} from '../lab/quantconnect-research.mjs';
const at=1796383000123,organizationId='fixture-org',userId=42,token='fixture-secret';
const opts={userId,token,organizationId,approved:true,now:()=>at};
test('timestamped authentication follows documented API and never sends raw token',()=>{
 const h=qcHeaders({userId,token,at});
 const hash=createHash('sha256').update(token+':'+Math.floor(at/1000)).digest('hex');
 assert.equal(h.Timestamp,String(Math.floor(at/1000)));
 assert.equal(Buffer.from(h.Authorization.slice(6),'base64').toString(),'42:'+hash);
 assert.ok(!JSON.stringify(h).includes(token));
 assert.throws(()=>createQuantConnectResearch({...opts,approved:false}),/not_approved/);
});
test('research lifecycle uses official endpoints and returns job metadata only',async()=>{
 const calls=[];let ready=false;
 const fetcher=async(url,o)=>{
  const path=url.split('/api/v2/')[1],body=JSON.parse(o.body);calls.push({path,body});
  const result={success:true};
  if(path==='projects/create')result.projects=[{projectId:12,organizationId}];
  if(path==='compile/create')Object.assign(result,{compileId:'compile1',state:'InQueue'});
  if(path==='compile/read')Object.assign(result,{compileId:'compile1',state:ready?'BuildSuccess':'InQueue'});
  if(path.startsWith('backtests/'))result.backtest={projectId:12,backtestId:'bt1',completed:path==='backtests/read',progress:path==='backtests/read'?1:0,charts:{raw:[1,2]},statistics:{'Net Profit':'1%'},totalPerformance:{closedTrades:[{price:1}]}};
  assert.equal(o.method,'POST');assert.equal(o.redirect,'error');
  return {ok:true,json:async()=>result};
 };
 const qc=createQuantConnectResearch({...opts,fetcher});
 await qc.authenticate();
 await assert.rejects(()=>qc.compile(99),/not_authorized/);
 assert.equal((await qc.createProject('Treasury pilot')).projectId,12);
 const f=await qc.updateMain(12,'# reviewed code');assert.equal(f.sourceHash.length,64);
 await qc.compile(12);await assert.rejects(()=>qc.createBacktest(12,'compile1','trial'),/not_ready/);
 ready=true;const b=await qc.createBacktest(12,'compile1','trial');
 assert.equal(b.backtestId,'bt1');assert.equal(b.executionEnabled,false);
 const done=await qc.readBacktest(12,'bt1');
 assert.equal(done.completed,true);assert.equal(done.charts,undefined);assert.equal(done.totalPerformance,undefined);
 assert.ok(calls.every(c=>!c.path.startsWith('live/')));assert.equal(qc.live,undefined);
 assert.equal(calls.find(c=>c.path==='projects/create').body.language,'Py');
});
test('network failures do not retry create; provider project mismatch fails closed',async()=>{
 let calls=0;
 const qc=createQuantConnectResearch({...opts,allowedProjects:[12],fetcher:async()=>{calls++;throw Error('timeout')}});
 await assert.rejects(()=>qc.createProject('test'),/timeout/);assert.equal(calls,1);
 const bad=createQuantConnectResearch({...opts,allowedProjects:[12],fetcher:async()=>({ok:true,json:async()=>({success:true,backtest:{projectId:13,backtestId:'b'}})})});
 await assert.rejects(()=>bad.readBacktest(12,'b'),/invalid_result/);
});
