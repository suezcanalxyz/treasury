(()=>{'use strict';
const $=id=>document.getElementById(id),form=$('arena-quick-form');if(!form)return;
const counts={ALL:29,TR:4,MR:4,BO:6,FB:3,EV:3,SC:3,SW:3,IM:3},tr=x=>window.TreasuryText?.(x)||x,money=x=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(x);
let arena=null,connections=[],ready=false,busy=false,starting=false;
function write(id,s){$(id).textContent=s;}
function selected(){return connections.find(c=>c.id===$('wallet-select')?.value&&Date.now()-Date.parse(c.tick_at)<45000&&Date.now()-Date.parse(c.wallet_observed_at)<45000);}
function render(){
 const active=arena&&!arena.stoppedAt,cap=Number($('arena-quick-budget').value),n=counts[$('arena-quick-family').value]||0;
 form.hidden=!!active;$('arena-quick-live').hidden=!arena;
 write('arena-quick-total',money(Number.isFinite(cap)?cap*n:0));
 $('arena-quick-start').disabled=!ready||starting||!!active||!selected()||!Number.isFinite(cap)||cap<100||cap>10000;
 write('arena-quick-status',tr(!ready?'Loading':active?(Date.now()-arena.lastTick>90000?'Waiting for feed':'Arena running'):arena?'Historical marks frozen':'No active arena'));
 if(arena){write('arena-quick-equity',money(arena.equity)+' / '+money(arena.allocated));const pnl=arena.equity-arena.allocated;write('arena-quick-pnl',(pnl>0?'+':'')+money(pnl)+' · '+(pnl/arena.allocated*100).toFixed(2)+'%');$('arena-quick-pnl').className=pnl>0?'positive':pnl<0?'negative':'';
 write('arena-quick-count',arena.strategies+' '+tr('strategies')+' · '+arena.external+' '+tr('external data blocked')+' · '+arena.trades+' '+tr('closed')+' / '+arena.open+' '+tr('open'));write('arena-quick-tick',new Date(arena.lastTick).toLocaleString());}
 if(!starting)write('arena-quick-message',tr(active||selected()?'No real funds reserved.':'Select an online demo wallet above.'));
}
async function refresh(){if(busy||starting||document.hidden)return;busy=true;try{const r=await fetch('/api/gold/arena?view=summary',{credentials:'same-origin',cache:'no-store'}),j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'Arena unavailable');arena=j.arena;connections=j.connections;ready=true;render();}catch(e){ready=false;$('arena-quick-start').disabled=true;write('arena-quick-status',tr('Arena unavailable'));write('arena-quick-message',e.message);}finally{busy=false;}}
form.addEventListener('submit',async e=>{e.preventDefault();const c=selected(),capital=Number($('arena-quick-budget').value);if(!c||!ready||starting||arena&&!arena.stoppedAt)return;starting=true;render();try{const r=await fetch('/api/gold/arena',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'start',connectionId:c.id,family:$('arena-quick-family').value,capital})}),j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'Arena unavailable');window.location.assign('/gold-arena.html');}catch(e){starting=false;render();write('arena-quick-message',e.message);}});
$('arena-quick-family').addEventListener('change',render);$('arena-quick-budget').addEventListener('input',render);$('wallet-select')?.addEventListener('change',render);window.addEventListener('treasury:language',render);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});refresh();setInterval(refresh,30000);
})();