import {markedPosition} from './paper-pnl.js';
import {createHash} from 'node:crypto';
export function closePaper(previous,settings,capital,tick){
 const state=structuredClone(previous||{realized:0,tradeCount:0,trades:[]});
 if(!state.position){state.equity=capital+Number(state.realized||0);return state;}
 const p=state.position;
 if(!tick||!Number.isFinite(tick.at)||tick.at<Number(p.openedAt)||!Number.isFinite(tick.bid)||!Number.isFinite(tick.ask)||tick.bid<=0||tick.ask<tick.bid)throw new RangeError('Fresh quote required');
 const exit=p.side==='long'?tick.bid-settings.maxSlippageUsd:tick.ask+settings.maxSlippageUsd;
 const pnl=(exit-p.entry)*(p.side==='long'?1:-1)*p.ounces-(settings.engine==='gold-research-v1'?.10*p.ounces:0);
 state.realized=Number(state.realized||0)+pnl;state.equity=capital+state.realized;
 state.tradeCount=Number(state.tradeCount||0)+1;state.lastExit=tick.at;state.lastTick=tick.at;
 state.trades=[{...p,exit,closedAt:tick.at,pnl,reason:'manual_stop'},...(state.trades||[])].slice(0,100);
 state.position=null;return state;
}
export function portfolioState(demo,legs){
 const p={equity:Number(demo.capital_usd),realized:0,tradeCount:0,trades:[],positions:[],mode:demo.mode,lastTick:0};
 for(const l of legs){const s=l.paper_state||{},cap=Number(l.allocated_usd);p.equity+=Number(s.equity??cap)-cap;p.realized+=Number(s.realized||0);p.tradeCount+=Number(s.tradeCount||0);p.lastTick=Math.max(p.lastTick,Number(s.lastTick||0));
 if(s.position)p.positions.push({...markedPosition(s.position,s.equity,cap,s.realized??0,s.lastTick),strategy_id:l.strategy_id,revision:l.revision});
 p.trades.push(...(s.trades||[]).map(t=>({...t,strategy_id:t.strategy_id||l.strategy_id,revision:t.revision||l.revision})));
 }p.trades.sort((a,b)=>b.closedAt-a.closedAt);p.trades=p.trades.slice(0,100);return p;
}
export async function appendTrade(db,demo,leg,trade){
 if(!trade)return;
 const sid=trade.strategy_id||leg.strategy_id,rev=trade.revision||leg.revision;
 const key=createHash('sha256').update(JSON.stringify([demo.id,leg.id||'single',sid,rev,trade.openedAt,trade.closedAt,trade.side])).digest('hex');
 await db.query('INSERT INTO treasury.paper_trade_ledger(trade_key,demo_id,strategy_id,revision,opened_at,closed_at,trade) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING',[key,demo.id,sid,rev,new Date(trade.openedAt),new Date(trade.closedAt),JSON.stringify({...trade,strategy_id:sid,revision:rev})]);
}
export async function stopSession(db,demo,tick){
 const {rows:legs}=await db.query('SELECT l.*,s.settings FROM treasury.treasury_demo_leg l JOIN treasury.treasury_strategy_revision s USING(strategy_id,revision) WHERE l.demo_id=$1 ORDER BY l.slot_number FOR UPDATE OF l',[demo.id]);
 const hasPosition=legs.some(l=>l.paper_state?.position)||Boolean(demo.paper_state?.position);
 if(hasPosition&&!tick)return false;
 if(!legs.length&&demo.mode==='single'){
 const {rows:[s]}=await db.query('SELECT settings FROM treasury.treasury_strategy_revision WHERE strategy_id=$1 AND revision=$2',[demo.strategy_id,demo.revision]);
 if(!s)throw new Error('Strategy missing');
 const state=closePaper(demo.paper_state,s.settings,Number(demo.capital_usd),tick);
 if(demo.paper_state?.position)await appendTrade(db,demo,demo,state.trades[0]);
 await db.query('UPDATE treasury.treasury_demo SET paper_state=$2,stopped_at=now() WHERE id=$1',[demo.id,JSON.stringify(state)]);return true;
 }
 for(const l of legs){const had=l.paper_state?.position;l.paper_state=closePaper(l.paper_state,l.settings,Number(l.allocated_usd),tick);if(had)await appendTrade(db,demo,l,l.paper_state.trades[0]);await db.query('UPDATE treasury.treasury_demo_leg SET paper_state=$2,active=false WHERE id=$1',[l.id,JSON.stringify(l.paper_state)]);}
 await db.query('UPDATE treasury.treasury_demo SET paper_state=$2,stopped_at=now() WHERE id=$1',[demo.id,JSON.stringify(portfolioState(demo,legs))]);return true;
}
