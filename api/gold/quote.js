import {scopeArena,advanceActiveArena} from '../../gold/lab/arena-store.mjs';
import {appendTrade,portfolioState,stopSession} from '../../gold/paper-ledger.js';
import { authorizedFeed,validateTick,readJsonBody } from '../../gold/feed-policy.js';
import {persistMinuteCandles} from '../../gold/minute-candles.js';
import { securityHeaders } from '../../gold/auth.js';
import { database } from '../../gold/store.js';
import {advanceResearchPaper,isExperimental} from '../../gold/lab/paper-basket.js';
import { advancePaper } from '../../gold/paper.js';
import {pairedCredential} from '../../gold/paired-quote.js';
import {accountTickIdentity,authorizeAccountFeed,saveAccountTick} from '../../gold/account-feed.js';
import { selectAutoStrategy, resetForSwitch, loadAutoPool } from '../../gold/auto.js';
import { randomUUID } from 'node:crypto';
import { appendAnalysis,summarizeMarketQuote } from '../../gold/market-analysis.js';

export default async function ingestQuote(req, res) {
  securityHeaders(res);
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Allow', 'POST');
    return res.end();
  }
  const operator=authorizedFeed(req),credential=operator?null:pairedCredential(req);
  if(!operator&&!credential){res.statusCode=403;return res.end();}
  try {
    const input=await readJsonBody(req,4096);
    const validated=validateTick(input);
    const identity=operator?null:accountTickIdentity(input,validated);
    const {symbol,bid,ask,tickAt:tick}=validated;
    const db = await database().connect();
    let marketCommitted=false;
    try {
      // Preserve an authentic observation before invoking strategies. Never replay duplicates.
      await db.query('BEGIN');
      const device=identity?await authorizeAccountFeed(db,credential,identity):null;
      if(identity&&!device){await db.query('ROLLBACK');res.statusCode=403;return res.end();}
      let current;
      if(device){
        const inserted=await saveAccountTick(db,device,validated);
        current={rowCount:inserted?1:0};
      }else{
      const saved=await db.query(`INSERT INTO treasury.treasury_gold_quote_history
        (symbol,bid,ask,tick_at) VALUES($1,$2,$3,$4)
        ON CONFLICT(symbol,tick_at) DO NOTHING RETURNING id`,[symbol,bid,ask,tick]);
      if(!saved.rowCount){
        await db.query('COMMIT');
        res.statusCode=204;return res.end();
      }
      await persistMinuteCandles(db,[{symbol,bid,ask,tickAt:tick}]);
      current=await db.query(`INSERT INTO treasury.treasury_gold_quote AS quote_target
        (singleton,symbol,bid,ask,tick_at) VALUES(true,$1,$2,$3,$4)
        ON CONFLICT(singleton) DO UPDATE SET symbol=excluded.symbol,bid=excluded.bid,
          ask=excluded.ask,tick_at=excluded.tick_at,received_at=now()
        WHERE excluded.tick_at>quote_target.tick_at RETURNING tick_at`,[symbol,bid,ask,tick]);


      }
      await db.query('COMMIT');
      marketCommitted=true;
      if(!current.rowCount||device?.environment==='live'){
        res.statusCode=204;return res.end(); // Out-of-order valid historical tick: record, do not trade.
      }
      // Research competition is separate from the existing demo and never issues orders.
      if(device?.environment==='demo')try{
        await db.query('BEGIN');
        const authorized=await authorizeAccountFeed(db,credential,identity);
        if(authorized){await scopeArena(db,authorized.author_subject);await advanceActiveArena(db,authorized.author_subject,authorized.connection_id,tick);}
        await db.query('COMMIT');
      }catch(e){await db.query('ROLLBACK').catch(()=>{});console.warn('Treasury arena checkpoint deferred',e?.code||e?.name);}
      // The simulation is a separate transaction: a strategy failure cannot erase an authentic quote.
      await db.query('BEGIN');
      if(device&&!await authorizeAccountFeed(db,credential,identity)){await db.query('ROLLBACK');res.statusCode=403;return res.end();}
      const { rows: [demo] } = await db.query(
        `SELECT * FROM treasury.treasury_demo WHERE stopped_at IS NULL AND started_at <= $1 AND market_source='live_quote' AND (($2::uuid IS NOT NULL AND connection_id=$2 AND author_subject=$3) OR ($2::uuid IS NULL AND connection_id IS NULL)) FOR UPDATE`, [tick,device?.connection_id||null,device?.author_subject||null],
      );
      if(demo?.stop_requested_at){await stopSession(db,demo,{at:tick.getTime(),bid,ask});await db.query('COMMIT');res.statusCode=204;return res.end();}
      if(demo){
        const {rows:legs}=await db.query(
          'SELECT l.*,s.title,s.settings FROM treasury.treasury_demo_leg l JOIN treasury.treasury_strategy_revision s USING(strategy_id,revision) WHERE l.demo_id=$1 ORDER BY l.slot_number FOR UPDATE OF l',[demo.id]);
        if(demo.mode==='auto'){
          const {rows:raw}=await db.query(
            device?'SELECT bid,ask,tick_at FROM treasury.account_quote_history WHERE tick_at <= $1 AND connection_id=$2 ORDER BY tick_at DESC LIMIT 60':'SELECT bid,ask,tick_at FROM treasury.treasury_gold_quote_history WHERE tick_at <= $1 ORDER BY tick_at DESC LIMIT 60',device?[tick,device.connection_id]:[tick]);
          const observations=raw.reverse().map(r=>({at:new Date(r.tick_at).getTime(),mid:(Number(r.bid)+Number(r.ask))/2}));
          const pool=Array.isArray(demo.pool_ids)?demo.pool_ids:[];
          const strategies=await loadAutoPool(db,demo.author_subject,pool);
          const choice=selectAutoStrategy(strategies,{
            bid,ask,tickAt:tick.getTime(),ticks:observations,
          },tick.getTime());
          const desired=choice.candidates.slice(0,Math.min(5,Number(demo.max_legs)||3));
          const desiredKeys=new Set(desired.map(c=>c.strategy.strategy_id+':'+c.strategy.revision));
          const fixedOccupants=new Set(legs.filter(l=>l.paper_state?.position).map(l=>l.strategy_id+':'+l.revision));
          const allocation=Math.floor(Number(demo.capital_usd)*100/Math.max(1,Number(demo.max_legs)||3))/100;
          for(const leg of legs){
            const key=leg.strategy_id+':'+leg.revision;
            if(leg.paper_state?.position)continue; // Never rotate with open exposure.
            const valid=desiredKeys.has(key);
            const eligible=valid&&desired.some(c=>c.strategy.strategy_id+':'+c.strategy.revision===key);
            if(!eligible && leg.active){
              await db.query('UPDATE treasury.treasury_demo_leg SET active=false,selected_reason=$2 WHERE id=$1',[leg.id,choice.reason||'Not currently eligible']);
              leg.active=false;
            }else if(eligible && !leg.active){
              await db.query('UPDATE treasury.treasury_demo_leg SET active=true,selected_reason=$2 WHERE id=$1',[leg.id,'Auto criteria satisfied']);
              leg.active=true;
            }
          }
          const activeKeys=new Set(legs.filter(l=>l.active||l.paper_state?.position).map(l=>l.strategy_id+':'+l.revision));
          for(const candidate of desired){
            const chosen=candidate.strategy,key=chosen.strategy_id+':'+chosen.revision;
            if(activeKeys.has(key)||fixedOccupants.has(key))continue;
            const slot=Array.from({length:Math.min(5,Number(demo.max_legs)||3)},(_,i)=>i+1)
              .find(i=>!legs.some(l=>l.slot_number===i));
            if(slot){
              const record={id:randomUUID(),demo_id:demo.id,strategy_id:chosen.strategy_id,revision:chosen.revision,
                allocated_usd:allocation,selected_reason:candidate.reason,slot_number:slot,active:true,settings:chosen.settings,paper_state:null,title:chosen.title};
              await db.query(`INSERT INTO treasury.treasury_demo_leg
                (id,demo_id,strategy_id,revision,allocated_usd,slot_number,selected_reason)
                VALUES ($1,$2,$3,$4,$5,$6,$7)`,
                [record.id,demo.id,record.strategy_id,record.revision,record.allocated_usd,slot,record.selected_reason]);
              await db.query(`INSERT INTO treasury.treasury_demo_rotation
                 (id,demo_id,slot_number,strategy_id,revision,reason) VALUES ($1,$2,$3,$4,$5,$6)`,
                [randomUUID(),demo.id,slot,record.strategy_id,record.revision,record.selected_reason]);
              legs.push(record);activeKeys.add(key);
            }else{
              const replace=legs.find(l=>!l.active&&!l.paper_state?.position &&
                tick.getTime()-new Date(l.selected_at||demo.started_at).getTime()>=15*60_000);
              if(!replace)continue;
              const originalId=replace.strategy_id,originalRevision=replace.revision;
              const nextState=resetForSwitch(replace.paper_state,Number(replace.allocated_usd),replace.strategy_id);
              await db.query(
                'UPDATE treasury.treasury_demo_leg SET strategy_id=$2,revision=$3,paper_state=$4,active=true,selected_reason=$5,selected_at=now() WHERE id=$1',
                [replace.id,chosen.strategy_id,chosen.revision,JSON.stringify(nextState),candidate.reason],
              );
              await db.query('INSERT INTO treasury.treasury_demo_rotation (id,demo_id,slot_number,previous_strategy_id,previous_revision,strategy_id,revision,reason) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
                [randomUUID(),demo.id,replace.slot_number,originalId,originalRevision,chosen.strategy_id,chosen.revision,candidate.reason]);
              replace.strategy_id=chosen.strategy_id;replace.revision=chosen.revision;replace.settings=chosen.settings;
              replace.paper_state=nextState;replace.active=true;replace.selected_reason=candidate.reason;replace.selected_at=tick;
              activeKeys.add(key);
            }
          }
        }
        const results=[];
        for(const leg of legs){
          if(!leg.active && !leg.paper_state?.position) {results.push(leg);continue;}
          const engine=isExperimental(leg.settings)?advanceResearchPaper:advancePaper;
          const state=engine(leg.paper_state,leg.settings,Number(leg.allocated_usd),
            {at:tick.getTime(),bid,ask,symbol});
          if(state.lastTick && state.lastTick!==leg.paper_state?.lastTick){
            if(state.tradeCount>Number(leg.paper_state?.tradeCount||0))await appendTrade(db,demo,leg,state.trades[0]);
            await db.query('UPDATE treasury.treasury_demo_leg SET paper_state=$2 WHERE id=$1',[leg.id,JSON.stringify(state)]);
          }
          leg.paper_state=state;results.push(leg);
        }
        // Capture at most one signed real quote per strategy and UTC minute.
        // This event is observational and never changes the portfolio decision.
        const observed=summarizeMarketQuote({symbol,bid,ask,tickAt:tick});
        const minute=tick.toISOString().slice(0,16);
        const unique=new Set();
        for(const leg of legs){
          const key=leg.strategy_id+':'+leg.revision;
          if(unique.has(key))continue;
          unique.add(key);
          await appendAnalysis(db,{author:demo.author_subject,strategyId:leg.strategy_id,
            revision:leg.revision,kind:'market_quote',sourceId:symbol+':'+minute,sourceAt:tick,
            payload:observed,analysis:{status:'observed',purpose:'market_inputs_not_prediction'}});
        }
        // Legacy demo sessions without portfolio legs still use their original strategy.
        if(!results.length && demo.mode==='single'){
          const {rows:[original]}=await db.query('SELECT settings FROM treasury.treasury_strategy_revision WHERE strategy_id=(SELECT strategy_id FROM treasury.treasury_demo WHERE id=$1) AND revision=(SELECT revision FROM treasury.treasury_demo WHERE id=$1)',[demo.id]);
          if(original){
            const state=advancePaper(demo.paper_state,original.settings,Number(demo.capital_usd),{at:tick.getTime(),bid,ask,symbol});
            if(state.tradeCount>Number(demo.paper_state?.tradeCount||0))await appendTrade(db,demo,demo,state.trades[0]);
            await db.query('UPDATE treasury.treasury_demo SET paper_state=$2 WHERE id=$1',[demo.id,JSON.stringify(state)]);
          }
        }else{
          const portfolio=portfolioState(demo,results);
          await db.query('UPDATE treasury.treasury_demo SET paper_state=$2 WHERE id=$1',[demo.id,JSON.stringify(portfolio)]);
        }
      }
      await db.query('COMMIT');
    } catch (error) {
      await db.query('ROLLBACK').catch(()=>{});
      if(marketCommitted){
        console.error('Treasury paper engine failed after verified quote commit',error?.code||error?.name||'unknown');
        res.statusCode=204;return res.end();
      }
      throw error;
    } finally {
      db.release();
    }
    res.statusCode = 204;
  } catch(error) {
    res.statusCode=error instanceof RangeError||error instanceof SyntaxError?422:503;
  }
  res.end();
}
