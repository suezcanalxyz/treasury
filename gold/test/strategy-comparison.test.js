import test from 'node:test';
import assert from 'node:assert/strict';
import {strategyComparison,sortComparison} from '../../public/treasury-strategy-comparison.js';

test('comparison separates accounts and orders profit, trades and unknowns correctly',()=>{
  const leg={id:'TR-01',version:3,family:'TR',trades:4,wins:3,realized:8,marked:7,grossWin:9,grossLoss:1};
  const session={source:'live_quote',kind:'arena',mode:'paper_optimized'};
  const sessions=[
    {...session,id:'a',author:{id:'1',name:'Matteo'},legs:[leg]},
    {...session,id:'b',author:{id:'1',name:'Matteo'},legs:[leg]},
    {...session,id:'c',author:{id:'2',name:'Wajdi'},legs:[{...leg,trades:2,wins:0,realized:-6}]},
    {...session,id:'d',author:{id:'2',name:'Wajdi'},legs:[{...leg,id:'TR-02',trades:null,realized:null}]}
  ];
  const rows=strategyComparison(sessions,'all');
  assert.deepEqual(sortComparison(rows,'realized','descending').map(row=>row.metrics.realized),[16,-6,null]);
  assert.deepEqual(sortComparison(rows,'trades','ascending').map(row=>row.metrics.trades),[2,8,null]);
  assert.equal(rows[0].metrics.winRate,75);
  assert.equal(rows[0].records.length,2);
  assert.deepEqual(rows.map(row=>row.metrics.account),['Matteo','Wajdi','Wajdi']);
});
