import { workspaceSubjectForRequest,securityHeaders } from '../../gold/auth.js';
import { parseBotPrompt } from '../../gold/prompt.js';
export default async function compile(req,res) {
 securityHeaders(res);
 res.setHeader('Content-Type','application/json');
 if(req.method!=='POST'){res.statusCode=405;return res.end(JSON.stringify({ok:false}));}
 if(!await workspaceSubjectForRequest(req)||req.headers.origin!=='https://treasury.suezcanal.xyz'){
  res.statusCode=403;return res.end(JSON.stringify({ok:false}));
 }
 try{
  let body=req.body;
  if(body===undefined){
    const chunks=[];let count=0;
    for await(const chunk of req){count+=chunk.length;if(count>6000)throw new RangeError('Prompt too large');chunks.push(chunk);}
    body=Buffer.concat(chunks).toString('utf8');
  }
  if(typeof body==='string'){
    if(Buffer.byteLength(body)>6000)throw new RangeError('Prompt too large');
    body=JSON.parse(body);
  }
  if(!body||typeof body!=='object'||Array.isArray(body))throw new RangeError('Invalid body');
  const result=parseBotPrompt(body.prompt);
  res.end(JSON.stringify({ok:true,...result,source:'deterministic_supported_rules_only'}));
 }catch(error){
  res.statusCode=error instanceof RangeError||error instanceof SyntaxError?400:503;
  res.end(JSON.stringify({ok:false,error:res.statusCode===400?'Please check the prompt length and format.':'Prompt compiler unavailable.'}));
 }
}
