import {validateSettings} from './store.js';
import {advancePaper} from './paper.js';
import {randomUUID} from 'node:crypto';
export const preset=()=>validateSettings({timeframe:1,fastPeriod:3,slowPeriod:8,riskPct:0.5,maxDrawdownPct:3,stopUsd:5,targetUsd:10,maxSpreadUsd:0.5,maxSlippageUsd:0.1,maxLots:0.01,cooldownMinutes:5,macroPauseMinutes:0});
export function fixturePass(settings=preset()){
 let state=null;const start=1800000000000;
 const mids=[3640,3639,3638,3637,3636,3635,3634,3633,3632,3631,3640,3641,3642,3660,3661,3662];
 for(let i=0;i<mids.length;i++){const at=start+i*60000;state=advancePaper(state,settings,200,{at,symbol:'XAUUSD',bid:mids[i]-.1,ask:mids[i]+.1},at);}
 return state.tradeCount>0&&state.trades.every(t=>Number.isFinite(t.pnl)&&t.ounces>0)&&Number.isFinite(state.equity);
}
export async function installPreset(db,subject){
 const settings=preset();if(!fixturePass(settings))throw new Error('Paper smoke test failed');
 const {rows:existing}=await db.query(`SELECT s.strategy_id FROM treasury.treasury_strategy_revision s JOIN treasury.strategy_paper_approval a USING(strategy_id,revision) WHERE s.author_subject=$1 AND s.title='XAUUSD MA · Paper baseline' AND a.evidence='fixture' LIMIT 1`,[subject]);if(existing.length)return existing[0].strategy_id;
 const id=randomUUID();const {rows}=await db.query(`WITH inserted AS (INSERT INTO treasury.treasury_strategy_revision(strategy_id,revision,title,thesis,entry_rules,exit_rules,tuning_notes,source_script,settings,author_subject,author_nickname) VALUES($1,1,'XAUUSD MA · Paper baseline','Technical paper test only; profitability not established.','Closed-bar 3/8 SMA crossover.','Stop, target, reversal or drawdown.','Synthetic fixture passed. Virtual fractional sizing; not MT5 lot sizing.','',$2::jsonb,$3,'Treasury') RETURNING strategy_id,revision,author_subject) INSERT INTO treasury.strategy_paper_approval(strategy_id,revision,author_subject,evidence) SELECT strategy_id,revision,author_subject,'fixture' FROM inserted RETURNING strategy_id`,[id,JSON.stringify(settings),subject]);return rows[0].strategy_id;
}
