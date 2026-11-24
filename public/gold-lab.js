'use strict';
const $=id=>document.getElementById(id);
const status=s=>{$('status').textContent=s;};
let selected=null;
async function api(data=null,id=null){
 const url='/api/gold/lab'+(id?'?id='+encodeURIComponent(id):'');
 const r=await fetch(url,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),credentials:'same-origin'}:{credentials:'same-origin',cache:'no-store'});
 const result=await r.json();
 if(!r.ok||!result.ok)throw Error(result.error||'Request failed');
 return result;
}
function showRecord(record){selected=record;$('detail').textContent=JSON.stringify(record,null,2);$('download').disabled=false;}
async function refresh(){
 try{
  const r=await api();$('workspace').hidden=false;
  const a=r.archive?.payload;
  $('ticks').textContent=a?new Intl.NumberFormat().format(a.ticks):'—';
  $('range').textContent=a?(a.from+' → '+a.to+' (exclusive) · independent feed'):'No verified historical archive';
  $('broker-range').textContent='Broker observations (separate): '+new Intl.NumberFormat().format(r.coverage?.ticks||0);
  const g=r.verifiedRun?.payload?.gate, panel=$('gate-list');panel.replaceChildren();
  $('gate-status').textContent=g?.paperTrialEligible?'Trial candidate':'Research only';
  if(g?.gates){for(const item of g.gates){const p=document.createElement('p');p.textContent=(item.pass?'PASS / ':'BLOCK / ')+item.id+' — '+item.detail;panel.append(p);}}
  else panel.textContent='Awaiting internally verified replay; promotion blocked.';
  const parent=$('records');parent.replaceChildren();
  for(const record of r.records){
   const button=document.createElement('button');button.className='record';button.type='button';
   button.append(document.createTextNode(record.title));
   const meta=document.createElement('small');meta.textContent=record.kind+' · '+(record.shared?'workspace':'private')+' · '+new Date(record.created_at).toLocaleDateString();button.append(meta);
   button.addEventListener('click',async()=>{try{showRecord((await api(null,record.id)).record);}catch(e){status(e.message);}});parent.append(button);
  }
  if(!r.records.length)parent.textContent='No research records yet.';
  status('Connected · research-only workspace');
 }catch(e){status(e.message==='Unauthorized'?'Sign in via the Treasury dashboard.':e.message);}
}
$('refresh').addEventListener('click',refresh);
$('draft-form').addEventListener('submit',async e=>{
 e.preventDefault();try{
  const r=await api({action:'draft',prompt:$('prompt').value,shared:$('shared').checked});
  $('proposal').hidden=false;$('proposal').textContent=JSON.stringify(r.proposal,null,2);await refresh();status(r.id?'Draft saved. Review before testing.':'Identical draft already archived.');
 }catch(e){status(e.message);}
});
$('news').addEventListener('click',async()=>{
 try{const r=await api({action:'capture_news'});await refresh();status(r.stale?'News feed unavailable or stale. No evidence fabricated.':r.saved+' new observations archived.');}catch(e){status(e.message);}
});
$('import-form').addEventListener('submit',async e=>{
 e.preventDefault();try{
  const f=$('file').files[0],action=$('type').value;
  if(!f||f.size>1800000)throw Error('Choose a JSON file smaller than 1.8 MB.');
  const payload=JSON.parse(await f.text()),key={import_run:'report',import_dataset:'manifest',import_calendar:'calendar'}[action];
  await api({action,[key]:payload});await refresh();status('Evidence archived; imported data remains unverified.');
 }catch(e){status(e.message);}
});
$('download').addEventListener('click',()=>{
 if(!selected)return;const url=URL.createObjectURL(new Blob([JSON.stringify(selected,null,2)],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download='treasury-gold-lab-'+selected.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
refresh();