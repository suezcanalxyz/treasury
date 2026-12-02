// Treasury team Strategy Lab: side-effect-free domain rules. No order execution.
export const STRATEGY_STATUS = Object.freeze({DRAFTED:'drafted',DEVELOPED:'developed'});
export const AI_JOB_STATUS = Object.freeze({PENDING:'pending_local',CLAIMED:'claimed_local',REVIEW:'awaiting_review',FAILED:'failed'});
const textField=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=max?value.trim():null;
const ALLOWED_TF=new Set(['M1','M5','M15','M30','H1','H4']);
const ALLOWED_DIRECTION=new Set(['long','short','both','observe']);
export function validateStrategyDraft(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw new RangeError('Strategy draft must be an object');
 const title=textField(input.title,120),description=textField(input.description,12000);
 if(!title||!description)throw new RangeError('Title and understandable trading idea are required');
 const timeframe=String(input.timeframe||'M5').toUpperCase();
 if(!ALLOWED_TF.has(timeframe))throw new RangeError('Unsupported timeframe');
 const direction=String(input.direction||'observe').toLowerCase();
 if(!ALLOWED_DIRECTION.has(direction))throw new RangeError('Invalid trade direction');
 const risk=input.riskPct==null||input.riskPct===''?null:Number(input.riskPct);
 if(risk!==null&&(!Number.isFinite(risk)||risk<=0||risk>5))throw new RangeError('Risk must be >0 and <=5%');
 const assumptions=Array.isArray(input.assumptions)?input.assumptions:[];
 if(assumptions.length>20||assumptions.some(x=>!textField(x,500)))throw new RangeError('Invalid assumptions');
 return {title,description,market:'XAUUSD',timeframe,direction,riskPct:risk,assumptions:assumptions.map(x=>x.trim()),status:'drafted'};
}
export function validateAiReview(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw new RangeError('Invalid AI review');
 const summary=textField(input.summary,4000);
 if(!summary)throw new RangeError('Review needs a summary');
 if(!Array.isArray(input.questions)||input.questions.length>20||input.questions.some(x=>!textField(x,500)))throw new RangeError('Invalid review questions');
 if(!Array.isArray(input.executableRules)||input.executableRules.length>30||input.executableRules.some(x=>!textField(x,1000)))throw new RangeError('Invalid rules');
 const uncertainties=Array.isArray(input.uncertainties)?input.uncertainties:[];
 if(uncertainties.length>30||uncertainties.some(x=>!textField(x,1000)))throw new RangeError('Invalid uncertainties');
 // AI output is evidence/proposal only. It cannot promote a draft.
 return {summary,questions:input.questions.map(x=>x.trim()),executableRules:input.executableRules.map(x=>x.trim()),uncertainties:uncertainties.map(x=>x.trim()),status:'drafted',requiresHumanReview:true};
}
export function transitionStrategy({currentStatus,nextStatus,actorRole,implementation}){
 if(currentStatus!=='drafted'||nextStatus!=='developed')throw new RangeError('Unsupported strategy transition');
 if(actorRole!=='owner')throw new RangeError('Only workspace owner can mark a strategy developed');
 if(!implementation||!textField(implementation.commitSha,64)||!(/^[0-9a-f]{40}$/i.test(implementation.commitSha))||!textField(implementation.testEvidence,2000)||implementation.verified!==true)throw new RangeError('A verified implementation and tests are required');
 return {status:'developed',implementation:{commitSha:implementation.commitSha,testEvidence:implementation.testEvidence.trim(),verifiedByOwner:true}};
}
export function buildLocalAiJob({draft,revision,teamId,strategyId}){
 if(!draft||draft.status!=='drafted'||!Number.isSafeInteger(revision)||revision<1)throw new RangeError('Only saved drafts can queue AI review');
 if(!/^[0-9a-f-]{36}$/i.test(String(teamId))||!/^[0-9a-f-]{36}$/i.test(String(strategyId)))throw new RangeError('Invalid identifiers');
 return {teamId,strategyId,revision,kind:'structured_strategy_review',status:'pending_local',input:{title:draft.title,description:draft.description,market:'XAUUSD',timeframe:draft.timeframe,direction:draft.direction,riskPct:draft.riskPct,assumptions:draft.assumptions},instructions:'Extract only explicitly stated rules. List missing conditions as questions. Never make up trading parameters, generate code or execute orders.'};
}
