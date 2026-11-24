import { randomUUID } from 'node:crypto';
import { workspaceSubjectForRequest, securityHeaders } from '../../gold/auth.js';
import { database } from '../../gold/store.js';
import { analyzeScreenshot } from '../../gold/vision.js';
import { appendAnalysis } from '../../gold/market-analysis.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY = 3_000_000;

async function jsonBody(req) {
  if (req.body && typeof req.body === 'object') {
    if(Buffer.byteLength(JSON.stringify(req.body))>MAX_BODY)throw new RangeError('Too large');
    return req.body;
  }
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>MAX_BODY)throw new RangeError('Too large');chunks.push(Buffer.from(chunk));}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export function proposeFromPrompt(prompt) {
  // Text-only parser: never claim that pixels have been analyzed.
  const find = (regex) => {const m=prompt.match(regex);return m?Number(m[1].replace(',','.')):null;};
  const stop = find(/(?:stop\s*loss|\bsl\b|وقف\s*الخسارة|ستوب\s*لوس)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i);
  const target = find(/(?:take\s*profit|\btp\b|هدف\s*الربح|تاك\s*بروفيت)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i);
  const time = prompt.match(/(?:entry\s*(?:time|at)|enter\s*at)\s*[:=]?\s*([01]\d|2[0-3]):([0-5]\d)/i);
  const suggestion = {};
  if(stop!==null && stop>0 && stop<=1000)suggestion.stopValue=stop;
  if(target!==null && target>0 && target<=10000)suggestion.targetValue=target;
  if(time)suggestion.tradeWindowStart=time[1]+':'+time[2];
  return suggestion;
}
export default async function research(req,res) {
  securityHeaders(res);
  res.setHeader('X-Content-Type-Options','nosniff');
  const subject=await workspaceSubjectForRequest(req);
  if(!subject){res.statusCode=401;return res.end('Unauthorized');}
  if(req.method==='GET'){
    const id=new URL(req.url,'https://treasury.suezcanal.xyz').searchParams.get('image');
    if(!UUID.test(id||'')){res.statusCode=400;return res.end();}
    try{
      const {rows:[item]}=await database().query('SELECT mime_type,image_data FROM treasury.treasury_strategy_evidence WHERE id=$1 AND author_subject=$2',[id,subject]);
      if(!item){res.statusCode=404;return res.end();}
      res.setHeader('Content-Type',item.mime_type);
      res.setHeader('Content-Disposition','inline');
      res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox");
      return res.end(item.image_data);
    }catch{res.statusCode=503;return res.end();}
  }
  if(req.method!=='POST'){res.statusCode=405;res.setHeader('Allow','GET, POST');return res.end();}
  if(req.headers.origin!=='https://treasury.suezcanal.xyz'){res.statusCode=403;return res.end('Forbidden');}
  try {
    const body=await jsonBody(req);
    const id=String(body.strategy_id||''),revision=Number(body.revision);
    if(!UUID.test(id)||!Number.isInteger(revision)||revision<=0)throw new RangeError('Invalid strategy');
    const db=database();
    const {rows:[exists]}=await db.query('SELECT 1 FROM treasury.treasury_strategy_revision WHERE strategy_id=$1 AND revision=$2 AND author_subject=$3',[id,revision,subject]);
    if(!exists){res.statusCode=404;return res.end('Strategy not found');}
    if(body.action==='annotate'){
      const tick=new Date(body.tick_at),price=Number(body.price),kind=String(body.kind||'observation'),note=String(body.note||'').trim();
      if(!Number.isFinite(tick.getTime())||tick.getTime()>Date.now()+5000||!Number.isFinite(price)||price<=0||
        !['observation','entry','exit','risk'].includes(kind)||note.length<1||note.length>2000)throw new RangeError('Invalid annotation');
      const annotationId=randomUUID(),client=await db.connect();
      try{
        await client.query('BEGIN');
        await client.query('INSERT INTO treasury.treasury_chart_annotation (id,author_subject,strategy_id,revision,tick_at,price,kind,note) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
          [annotationId,subject,id,revision,tick,price,kind,note]);
        await appendAnalysis(client,{author:subject,strategyId:id,revision,kind:'chart_annotation',
          sourceId:annotationId,sourceAt:tick,payload:{price,annotationKind:kind,note},
          analysis:{provenance:'user_chart_annotation',status:'not_market_quote'}});
        await client.query('COMMIT');
      }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
      res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({ok:true,id:annotationId}));
    }
    if(body.action==='upload'){
      const filename=String(body.filename||'').replace(/[/\\\x00-\x1f]/g,'_').slice(0,120),prompt=String(body.prompt||'').trim();
      const type=String(body.mime_type||'');
      const encoded=String(body.image||'');
      if(!['image/png','image/jpeg'].includes(type)||prompt.length<1||prompt.length>5000||
        !/^[\p{L}\p{N} _().-]{1,120}$/u.test(filename) || !/^[a-zA-Z0-9+/]*={0,2}$/.test(encoded))throw new RangeError('Invalid upload');
      const bytes=Buffer.from(encoded,'base64');
      if(bytes.length<32||bytes.length>2097152)throw new RangeError('Max image size 2 MiB');
      const png=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
      const jpg=bytes[0]===255 && bytes[1]===216 && bytes[2]===255;
      if((type==='image/png'&&!png)||(type==='image/jpeg'&&!jpg))throw new RangeError('Image signature mismatch');
      const wantsVision=body.allow_vision===true;
      const extraction=proposeFromPrompt(prompt);
      const vision=wantsVision?await analyzeScreenshot({mimeType:type,bytes,prompt}):null;
      const suggestion={...extraction,...(vision?.status==='processed'?vision.suggestion:{})};
      const source=vision?.status==='processed'?'vision_assisted':'prompt_text_only';
      const analysis=JSON.stringify({source,status:'proposed_for_review',visionStatus:vision?.status||'not_requested',
        explanation:vision?.explanation||'Parameter suggestions are extracted from the written prompt only, without interpreting image pixels.',
        uncertainty:vision?.uncertainty||'',suggestion});
      const uploadId=randomUUID();
      const client=await db.connect();
      try{
        await client.query('BEGIN');
        await client.query('INSERT INTO treasury.treasury_strategy_evidence (id,author_subject,strategy_id,revision,filename,mime_type,image_data,prompt,analysis_prompt,analysis_status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
          [uploadId,subject,id,revision,filename,type,bytes,prompt,analysis,vision?.status==='processed'?'processed':vision?.status==='unsupported'?'unsupported':'awaiting_review']);
        await appendAnalysis(client,{author:subject,strategyId:id,revision,kind:'screenshot',
          sourceId:uploadId,sourceAt:new Date(),payload:{filename,mime_type:type,bytes:bytes.length,prompt},
          analysis:JSON.parse(analysis),status:'awaiting_review'});
        await client.query('COMMIT');
      }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
      res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({ok:true,id:uploadId,suggestion,source,visionStatus:vision?.status||'not_requested',explanation:vision?.explanation||''}));
    }
    throw new RangeError('Unknown action');
  }catch(error){res.statusCode=error instanceof RangeError||error instanceof SyntaxError?400:503;res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({ok:false,error:res.statusCode===400?String(error.message):'Storage unavailable'}));}
}
