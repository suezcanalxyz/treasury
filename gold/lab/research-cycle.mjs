// Read-only UI projection. No user or worker can turn a queue label into execution permission.
export const QUARTER=15*60*1000;
export function nextResearchSlot(at=Date.now()){return new Date(Math.floor(at/QUARTER)*QUARTER+QUARTER).toISOString();}
export function processingView(row,at=Date.now()){
 const ready=row?.decision==='approve_demo'&&row?.strategy_id&&Number.isInteger(Number(row.strategy_revision));
 return {state:ready?'ready_demo':row?.decision==='request_changes'?'needs_input':row?.state??'queued',
 nextCheckAt:null,schedulePaused:true,updatedAt:row?.updated_at??null,summary:row?.summary??'',strategyId:row?.strategy_id??null,revision:row?.strategy_revision??null,liveEligible:false};
}
export async function loadProcessing(db,kind,entries){
 if(!['observation','draft'].includes(kind)||!entries.length)return entries;
 // App role read only; author attribution is already present on authorized team records.
 const {rows}=await db.query(`SELECT q.source_id,q.source_revision,q.state,q.updated_at,q.summary,q.strategy_id,q.strategy_revision,v.kind AS decision
 FROM treasury.research_processing q LEFT JOIN treasury.strategy_library_review v ON v.strategy_id=q.strategy_id AND v.revision=q.strategy_revision AND v.kind IN ('approve_demo','request_changes')
 WHERE q.source_kind=$1 AND q.source_id=ANY($2::uuid[])`,[kind,entries.map(x=>x.id)]);
 const byKey=new Map(rows.map(r=>[r.source_id+':'+r.source_revision,r]));
 return entries.map(entry=>({...entry,processing:processingView(byKey.get(entry.id+':'+(kind==='draft'?entry.current_revision:1)))}));
}
