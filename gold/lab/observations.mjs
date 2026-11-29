import {createHash} from 'node:crypto';
import {baseDefinition} from './library-review.mjs';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const clean=(v,max,required=false)=>{if(typeof v!=='string'||v.length>max||required&&!v.trim())throw new RangeError('Invalid observation text');return v.trim();};
export function validateObservation(input){
 if(!input||typeof input!=='object')throw new RangeError('Invalid observation');
 const strategyId=input.strategyId||null,revision=input.revision??null;
 if(strategyId&&(!baseDefinition(strategyId)||!Number.isInteger(revision)||revision<1)||!strategyId&&revision!==null)throw new RangeError('Invalid strategy revision');
 const title=clean(input.title,120,true),note=clean(input.note,12000,true);
 let screenshot=null;
 if(input.screenshot!==null&&input.screenshot!==undefined){
  const x=input.screenshot;
  if(x.mime!=='image/jpeg'||typeof x.base64!=='string'||x.base64.length>900000||!/^[A-Za-z0-9+/]+={0,2}$/.test(x.base64)||x.base64.length%4!==0)throw new RangeError('Invalid screenshot');
  const bytes=Buffer.from(x.base64,'base64');
  if(bytes.length<4||bytes[0]!==255||bytes[1]!==216||bytes.at(-2)!==255||bytes.at(-1)!==217||bytes.toString('base64')!==x.base64)throw new RangeError('JPEG screenshot required');
  screenshot={mime:'image/jpeg',base64:x.base64,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
 }
 return {schemaVersion:1,kind:'human_observation',strategyId,revision,title,note,screenshot,executable:false};
}
export async function saveObservation(db,actor,input){
 const payload=validateObservation(input);
 if(payload.revision>1){const {rows}=await db.query('SELECT 1 FROM treasury.strategy_library_revision WHERE strategy_id=$1 AND revision=$2',[payload.strategyId,payload.revision]);if(!rows.length)throw new RangeError('Revision not found');}
 const {rows:[r]}=await db.query('INSERT INTO treasury.strategy_observation(author_subject,payload) VALUES($1,$2) RETURNING id,created_at',[actor,JSON.stringify(payload)]);return {...r,payload:{...payload,screenshot:payload.screenshot?{mime:payload.screenshot.mime,sha256:payload.screenshot.sha256,bytes:payload.screenshot.bytes}:null}};
}
export async function listObservations(db,id,subject){
 if(typeof subject!=='string'||!subject)throw new RangeError('Authenticated subject required');
 if(id!==null&&!baseDefinition(id))throw new RangeError('Invalid strategy');
 const {rows}=await db.query("SELECT id,author_subject,created_at,(payload #- '{screenshot,base64}' - 'files') || CASE WHEN jsonb_typeof(payload->'files')='array' THEN jsonb_build_object('files',coalesce((SELECT jsonb_agg(f - 'base64' ORDER BY ord) FROM jsonb_array_elements(payload->'files') WITH ORDINALITY AS a(f,ord)),'[]'::jsonb)) ELSE '{}'::jsonb END AS payload FROM treasury.strategy_observation WHERE archived_at IS NULL AND (author_subject=$2 OR (COALESCE(payload->>'kind','')<>'trade_review' AND NOT (payload ? 'tradeReview'))) AND ($1::text IS NULL OR payload->>'strategyId'=$1) ORDER BY created_at DESC LIMIT 50",[id,subject]);return rows;
}
export async function getObservation(db,id,subject){
 if(typeof subject!=='string'||!subject)throw new RangeError('Authenticated subject required');
 if(!uuid.test(id||''))throw new RangeError('Invalid observation id');
 const {rows:[r]}=await db.query("SELECT id,author_subject,created_at,payload FROM treasury.strategy_observation WHERE id=$1 AND archived_at IS NULL AND (author_subject=$2 OR (COALESCE(payload->>'kind','')<>'trade_review' AND NOT (payload ? 'tradeReview')))",[id,subject]);return r||null;
}
