import {tradeMarkers} from '../../public/treasury-trade-markers.js';
import {loadSession} from '../session-view.js';
import {presentArena} from './arena-store.mjs';

export async function saveTradeReview(db,subject,input){
  const {source,sessionId,key,note='',queue=false}=input;
  if(!['arena','classic'].includes(source)||typeof sessionId!=='string'||!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(sessionId)
    ||typeof key!=='string'||key.length>350||typeof note!=='string'||note.length>4000||typeof queue!=='boolean'){
    throw new RangeError('Invalid trade review');
  }
  let session;
  if(source==='arena'){
    const {rows:[row]}=await db.query('SELECT * FROM treasury.gold_arena WHERE id=$1 AND author_subject=$2',[sessionId,subject]);
    session=presentArena(row);
  }else{
    const current=await loadSession(db,subject);
    if(current?.id===sessionId)session=current;
  }
  const marker=tradeMarkers(session,source).find(marker=>marker.key===key);
  if(!marker)throw new RangeError('Trade marker is no longer available');
  // Serialize duplicate clicks without changing the immutable observation payload.
  await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',[JSON.stringify([subject,key,queue])]);
  const {rows:[existing]}=await db.query(`SELECT id FROM treasury.strategy_observation
    WHERE author_subject=$1 AND archived_at IS NULL AND payload->'tradeReview'->>'key'=$2
      AND payload->'tradeReview'->>'queue'=$3 LIMIT 1`,[subject,key,String(queue)]);
  if(existing)return {id:existing.id,queued:queue};
  const payload={
    schemaVersion:2,kind:'trade_review',
    title:(marker.side.toUpperCase()+' · '+marker.title).slice(0,120),
    note:note.trim(),strategyId:null,revision:null,parameters:[],files:[],executable:false,
    tradeReview:{...marker,queue}
  };
  const {rows:[saved]}=await db.query(
    'INSERT INTO treasury.strategy_observation(author_subject,payload) VALUES($1,$2) RETURNING id',
    [subject,JSON.stringify(payload)]
  );
  return {id:saved.id,queued:queue};
}
