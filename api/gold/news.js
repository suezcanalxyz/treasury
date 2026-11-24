import {securityHeaders,workspaceSubjectForRequest} from '../../gold/auth.js';
import {getMacroHeadlines} from '../../gold/market-headlines.js';
export default async function marketNews(req,res){
 securityHeaders(res);
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('Cache-Control','private, max-age=60');
 if(req.method!=='GET'){res.statusCode=405;return res.end(JSON.stringify({ok:false}));}
 if(!await workspaceSubjectForRequest(req)){res.statusCode=401;return res.end(JSON.stringify({ok:false}));}
 const headlines=await getMacroHeadlines();
 return res.end(JSON.stringify({ok:true,...headlines}));
}
