// Conservative promotion gate. Research reports are never live authorization.
// A report is development evidence unless independent chronology and provenance are reviewed.
export function researchGate(report,{independent=false,brokerVerified=false,calendarVerified=false,forwardPaper=false}={}){
 const gates=[];
 const add=(id,pass,detail)=>gates.push({id,pass:Boolean(pass),detail});
 const coverage=report?.coverage||{}, candidate=report?.candidate||{}, stress=report?.stress||{}, base=report?.baseline||{};
 add('archive',coverage.allFilesVerified===true&&Number.isFinite(coverage.ticks)&&coverage.ticks>0,'Complete verified file manifest for the tested interval; no unreported missing files.');
 add('session_coverage',coverage.sessionCoverageVerified===true,'Exchange/broker session calendar and intraday gap audit independently checked.');
 add('warmup',coverage.warmupReady===true,'At least 50 closed H4 bars before evaluation; no warm-up trades.');
 add('sample',candidate.tradeCount>=100,'At least 100 closed candidate trades; minimum screening threshold, not proof.');
 add('edge',candidate.returnPct>0&&candidate.profitFactor>=1.2,'Positive net return and PF >= 1.2, after modeled costs.');
 add('drawdown',Number.isFinite(candidate.maxDrawdownPct)&&candidate.maxDrawdownPct<=3,'Maximum modeled drawdown <= 3%. Gaps may exceed stops.');
 add('baseline',Number.isFinite(base.returnPct)&&candidate.returnPct>Math.max(0,base.returnPct),'Candidate beats cash and the original SMA on the same evaluation window.');
 add('stress',stress.returnPct>0&&stress.profitFactor>=1,'Positive stressed-cost variant.');
 add('macro',calendarVerified===true&&report?.calendar?.verified===true,'Point-in-time macro calendar reviewed; no future revisions.');
 add('broker',brokerVerified===true&&report?.brokerSizing==='reported_contract','Broker contract, lot size, spread and commission independently confirmed.');
 add('independent',independent===true,'Chronologically independent validation and multiple testing review.');
 add('forward',forwardPaper===true,'Prospective paper results reviewed.');
 const researchReady=gates.slice(0,3).every(g=>g.pass);
 const paperTrialEligible=gates.filter(g=>g.id!=='forward').every(g=>g.pass);
 return {status:paperTrialEligible?'paper_trial_candidate':'research_only',researchReady,paperTrialEligible,paperValidated:paperTrialEligible&&gates.find(g=>g.id==='forward').pass,liveEnabled:false,gates};
}
