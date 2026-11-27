import {baseDefinition} from './library-review.mjs';

export async function resolveResearchLink(db,input){
  if(!input?.id)return null;
  const id=input.id,revision=input.revision,source=input.source;
  if(typeof id!=='string'||!Number.isSafeInteger(revision)||revision<1)throw new RangeError('Invalid strategy reference');
  if(source==='catalogue'&&baseDefinition(id)){
    if(revision===1)return {id,revision,source};
    const {rows}=await db.query('SELECT 1 FROM treasury.strategy_library_revision WHERE strategy_id=$1 AND revision=$2',[id,revision]);
    if(rows.length)return {id,revision,source};
  }
  if(source==='draft'&&/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)){
    const {rows}=await db.query(`SELECT 1 FROM treasury.strategy_draft_revision r
      JOIN treasury.strategy_draft d ON d.id=r.draft_id
      WHERE r.draft_id=$1 AND r.revision=$2 AND d.archived_at IS NULL`,[id,revision]);
    if(rows.length)return {id,revision,source};
  }
  throw new RangeError('Strategy revision is unavailable');
}

export async function saveChartResearch(db,subject,input){
  const note=typeof input.note==='string'?input.note.trim():'';
  const {t,price,kind}=input;
  if(!note||note.length>2000||!Number.isSafeInteger(t)||t<=0||t>Date.now()+5000
    ||!Number.isFinite(price)||price<=0||!['observation','entry','exit','risk'].includes(kind)){
    throw new RangeError('Invalid chart note');
  }
  const link=await resolveResearchLink(db,input.link);
  const payload={
    schemaVersion:2,kind:'chart_annotation',title:'Chart note · XAU/USD',note,
    strategyId:link?.id??null,revision:link?.revision??null,strategySource:link?.source??null,
    chart:{t,price,kind},executable:false
  };
  const {rows:[row]}=await db.query(
    'INSERT INTO treasury.strategy_observation(author_subject,payload) VALUES($1,$2) RETURNING id',
    [subject,JSON.stringify(payload)]
  );
  return {id:row.id,t,price,kind,note};
}

export async function loadChartResearch(db,subject,author){
  const {rows}=await db.query(`SELECT id,author_subject,payload->'chart' AS chart,payload->>'note' AS note
    FROM treasury.strategy_observation WHERE ($2::boolean OR author_subject=$1) AND archived_at IS NULL
    AND payload->>'kind'='chart_annotation' ORDER BY created_at DESC LIMIT 200`,[subject,Boolean(author)]);
  return rows.map(row=>({id:row.id,...row.chart,note:row.note,...(author?{author:author(row.author_subject)}:{})}));
}
