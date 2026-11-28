import {createHash} from 'node:crypto';
import {numericFields,validateDraft} from './draft-model.js';
import {DraftConflict,saveDraft} from './draft-store.js';

export const hourlyQuestion='Compare verified XAUUSD, macro data, news, and paper results with priorBrief when available. Lead with what changed, reference timestamps and numbers, and avoid repeating prior conclusions. Return only JSON: {"summary":"one sentence","bullets":["up to three short evidence-based action points"],"proposal":null}. Propose at most one change, only if supported by a cited observation and an owned draft with an existing value. In that case replace null with {"draftId":"exact ID from editableDrafts","revision":1,"field":"timeframe, riskPct or maxSpread","before":0.5,"after":0.4,"reason":"evidence and why this is a testable change"}. Use the exact field and current value. Never propose live execution. If current data is unavailable, state that clearly.';

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const short=(value,max)=>typeof value==='string'?value.trim().slice(0,max):'';
export function parseHourlyBrief(result){
 let raw;
 try{raw=JSON.parse(String(result??'').trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''));}catch{return null;}
 const summary=short(raw?.summary,350);
 if(!summary)return null;
 const bullets=Array.isArray(raw.bullets)?raw.bullets.slice(0,3).map(v=>short(v,350)).filter(Boolean):[];
 const p=raw.proposal;
 const parameter=p&&Object.hasOwn(numericFields,p.field)?numericFields[p.field]:null;
 const proposal=parameter&&uuid.test(p.draftId||'')&&Number.isSafeInteger(p.revision)&&p.revision>0&&
   Number.isFinite(p.before)&&Number.isFinite(p.after)&&p.after>=parameter.min&&p.after<=parameter.max&&
   (!parameter.integer||Number.isInteger(p.after))&&
   p.before!==p.after&&short(p.reason,450)?{draftId:p.draftId,revision:p.revision,field:p.field,before:p.before,after:p.after,reason:short(p.reason,450)}:null;
 return {summary,bullets,proposal};
}

export function draftWithProposal(draft,proposal){
 if(draft[proposal.field]!==proposal.before)throw new RangeError('Draft parameter changed. Request a new brief.');
 return validateDraft({...draft,[proposal.field]:proposal.after});
}

export async function readOwnedDraft(db,subject,id){
 const {rows}=await db.query('SELECT d.current_revision,r.payload FROM treasury.strategy_draft d JOIN treasury.strategy_draft_revision r ON r.draft_id=d.id AND r.revision=d.current_revision WHERE d.id=$1 AND d.created_by=$2 AND d.archived_at IS NULL',[id,subject]);
 return rows[0]??null;
}

export async function applyHourlyProposal(pool,subject,proposal){
 const db=await pool.connect();
 let draft;
 try{draft=await readOwnedDraft(db,subject,proposal.draftId);}finally{db.release();}
 if(!draft||Number(draft.current_revision)!==proposal.revision)throw new RangeError('Draft changed or unavailable');
 try{return await saveDraft(pool,subject,{id:proposal.draftId,revision:proposal.revision,draft:draftWithProposal(draft.payload,proposal)});}
 catch(error){if(error instanceof DraftConflict)throw new RangeError(error.message);throw error;}
}

export function hourlyEvidenceKey(context){
 const evidence={
  market:context.market??null,priceEvidence:context.marketEvidence??null,
  macro:context.macro??[],news:{items:context.news?.items??[],stale:context.news?.stale??true},
  session:context.session??null,weekly:context.weeklyPaper??null,
  trades:context.recentTrades??[],drafts:context.editableDrafts??[],
  ideas:context.ideas??[],catalogue:context.catalogue??[]
 };
 return createHash('sha256').update(JSON.stringify(evidence)).digest('hex');
}
