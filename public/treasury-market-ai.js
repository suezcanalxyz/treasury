(()=>{
 const get=id=>document.getElementById(id);
 const toggle=get('market-ai-toggle');
 if(!toggle)return;
 const status=get('market-ai-status'),approve=get('market-ai-approve');
 const fields={timeframe:'Candle interval (minutes)',riskPct:'Risk per trade (%)',maxSpread:'Max spread (USD/oz)'};
 let state={},busy=false,savedId=null;
 async function action(body){
  const response=await fetch('/api/workspace?research_console=1',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const payload=await response.json();
  if(!response.ok)throw Error(payload.error||'Could not update market AI');
  return payload;
 }
 function render(){
  const {latest,capable,enabled,online}=state,brief=latest?.brief,proposal=brief?.proposal;
  toggle.disabled=busy||!capable&&!enabled;
  toggle.textContent=enabled?'Pause hourly analysis':'Enable hourly analysis';
  status.textContent=!enabled&&latest?.status==='completed'&&brief?'Market brief ? '+new Date(latest.finishedAt).toLocaleString():
    !enabled&&['queued','running'].includes(latest?.status)?'Preparing the startup market brief?':
    !enabled?(capable?'Hourly analysis is paused.':'Update and connect your local agent to enable hourly analysis.'):
    ['queued','running'].includes(latest?.status)?'The local agent is preparing the hourly brief…':
    !online?'Enabled · waiting for the local agent':
    !capable?'Update the launcher and restart the local research agent':
    latest?.status==='failed'?'The last hourly analysis failed. The next run is automatic.':
    latest?.status==='completed'&&!brief?'The model returned an unreadable brief. The next run is automatic.':
    latest?.finishedAt?'Updated '+new Date(latest.finishedAt).toLocaleString():'Enabled · waiting for the first brief';
  get('market-ai-report').hidden=!brief;
  if(brief){
   get('market-ai-summary').textContent=brief.summary;
   get('market-ai-points').replaceChildren(...brief.bullets.map(point=>{
    const li=document.createElement('li');li.textContent=point;return li;
   }));
  }
  get('market-ai-proposal').hidden=!proposal||savedId===latest?.id;
  approve.disabled=busy||!proposal;
  if(proposal){
   get('market-ai-change').textContent=(proposal.title?proposal.title+' · ':'')+(fields[proposal.field]||proposal.field)+': '+proposal.before+' → '+proposal.after+' · draft revision '+proposal.revision;
   get('market-ai-reason').textContent=proposal.reason;
  }
 }
 window.addEventListener('treasury:ai-background',event=>{state=event.detail;render();});
 toggle.addEventListener('click',async()=>{
  const enabled=!state.enabled;
  if(enabled&&!confirm('Allow the paired local agent to analyze your paper results, market data and notes hourly while it is running? Draft changes still need your approval.'))return;
  busy=true;render();
  try{await action({action:'background',enabled});state={...state,enabled};}
  catch(error){status.textContent=error.message;busy=false;toggle.disabled=false;return;}
  busy=false;render();
 });
 approve.addEventListener('click',async()=>{
  const latest=state.latest;
  if(!latest?.brief?.proposal||!confirm('Save this exact parameter change as a new draft revision?'))return;
  busy=true;render();
  try{
   const saved=await action({action:'approve_hourly',id:latest.id,approved:true});
   savedId=latest.id;busy=false;render();status.textContent='Draft revision '+saved.revision+' saved';
  }catch(error){busy=false;render();status.textContent=error.message;}
 });
})();
