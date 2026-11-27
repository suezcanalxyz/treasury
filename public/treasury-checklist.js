(()=>{'use strict';
const rows=[...document.querySelectorAll('[data-install-step]')];if(!rows.length)return;
const $=id=>document.getElementById(id),tr=s=>window.TreasuryText?.(s)||s;
const labels={complete:['✓','Complete'],attention:['!','Reconnect'],pending:['○','Pending'],optional:['–','Optional'],unknown:['·','Unknown']};
let current=null,reason='checking',busy=false;
function render(){
 const steps=current?.steps||{};
 for(const row of rows){const key=row.dataset.installStep,s=steps[key]||{state:reason==='signedout'&&key==='identity'?'pending':'unknown',detail:reason==='signedout'?'Sign in to verify':reason==='error'?'Verification unavailable':'Checking'};const state=labels[s.state]?s.state:'unknown';row.dataset.state=state;row.querySelector('.checklist-icon').textContent=labels[state][0];row.querySelector('.checklist-state').textContent=tr(labels[state][1]);row.querySelector('.checklist-detail').textContent=tr(s.detail);}
 const done=rows.filter(r=>r.dataset.installStep!=='ai'&&r.dataset.state==='complete').length;
 $('checklist-bar').hidden=!current;$('checklist-bar').value=done;$('checklist-progress').textContent=current?done+' / 6 '+tr('required steps verified'):tr(reason==='signedout'?'Sign in to verify setup':reason==='error'?'Setup verification unavailable':'Checking setup status');
 $('checklist-sync').textContent=current?tr('Verified at')+' · '+new Date(current.asOf).toLocaleTimeString()+' · '+tr('Updates automatically every 10 seconds'):tr(reason==='error'?'No unverified steps marked complete. Retry shortly.':reason==='signedout'?'Progress is private to your account.':'');
}
async function refresh(){if(busy||document.hidden)return;busy=true;try{const r=await fetch('/api/workspace?setup_checklist=1',{credentials:'same-origin',cache:'no-store'});if(r.status===401){current=null;reason='signedout';return;}if(!r.ok)throw Error();const j=await r.json();if(!j.ok||!j.steps||!j.asOf)throw Error();current=j;reason='verified';}catch{current=null;reason='error';}finally{busy=false;render();}}
$('checklist-refresh').onclick=refresh;window.addEventListener('treasury:language',render);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});render();refresh();setInterval(refresh,10000);
})();