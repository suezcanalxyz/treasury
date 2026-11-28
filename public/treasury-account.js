(()=>{const form=document.getElementById('account-profile');if(!form)return;const tr=s=>window.TreasuryText?.(s)||s;const status=document.getElementById('account-profile-status');form.onsubmit=async e=>{e.preventDefault();const button=form.querySelector('button[type=submit]');button.disabled=true;try{const payload={nickname:form.elements.nickname.value,reset:document.getElementById('account-logo-reset').checked};const file=document.getElementById('account-logo-file').files[0];if(file&&!payload.reset){if(file.size>8*1024*1024)throw Error('Choose an image smaller than 8 MB');const image=await createImageBitmap(file);try{const canvas=document.createElement('canvas');canvas.width=256;canvas.height=256;const ctx=canvas.getContext('2d');ctx.fillStyle='#172126';ctx.fillRect(0,0,256,256);const scale=Math.min(256/image.width,256/image.height),w=image.width*scale,h=image.height*scale;ctx.drawImage(image,(256-w)/2,(256-h)/2,w,h);payload.avatar=canvas.toDataURL('image/jpeg',.85).split(',')[1];}finally{image.close();}}const r=await fetch('/api/workspace?account=1',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});if(!r.ok)throw Error('Could not save profile');location.reload();}catch(e){status.textContent=tr(e.message);}finally{button.disabled=false;}};})();
(()=>{const b=document.getElementById('copy-agent-preflight');if(!b)return;const tr=s=>window.TreasuryText?.(s)||s;b.addEventListener('click',async()=>{const status=document.getElementById('agent-command-status');const command=window.TreasurySetup.agentCommand;try{await navigator.clipboard.writeText(command);status.textContent=tr('Setup command copied. Paste into PowerShell, review the script and type RUN. Setup installs missing runtimes and recommends a model.');}catch{status.textContent=command;}});})();

(()=>{const root=document.getElementById('account-live-kpis'),status=document.getElementById('account-live-status');if(!root||!status)return;const tr=s=>window.TreasuryText?.(s)||s;let busy=false;async function refresh(){if(busy||document.hidden)return;busy=true;try{const r=await fetch('/api/workspace?account_metrics=1',{credentials:'same-origin',cache:'no-store'}),j=await r.json();if(!r.ok||!j.ok)throw Error();for(const el of root.querySelectorAll('[data-account-kpi]')){const value=j.metrics[el.dataset.accountKpi];if(value!==undefined)el.textContent=tr(String(value));}status.textContent=tr('Updated')+' · '+new Date(j.asOf).toLocaleTimeString();}catch{status.textContent=tr('Sync unavailable · last confirmed values');}finally{busy=false;}}refresh();setInterval(refresh,10000);document.addEventListener('visibilitychange',refresh);})();

(()=>{
 const controls=document.getElementById('account-connect-controls');
 if(!controls)return;
 const get=id=>document.getElementById(id);
 const tr=text=>window.TreasuryText?.(text)||text;
 const status=get('account-wallet-identity'),card=get('account-wallet-summary-live');
 const output=get('device-pair-result'),pair=get('device-pair');
 const pairingRequested=location.hash==='#device-pair';
 if(pairingRequested){
  controls.open=true;
  pair.closest('details').open=true;
  pair.focus();
 }
 let pending=null,pairingAt=0,busy=false,hadWallet=false;
 async function device(body){
  const response=await fetch('/api/gold/device',{credentials:'same-origin',cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
  if(response.status===401)throw Error('Sign in to Treasury again.');
  const payload=await response.json();
  if(!response.ok||!payload.ok)throw Error('Wallet status unavailable · retrying');
  return payload;
 }
 async function refresh(){
  if(busy||document.hidden)return;
  busy=true;
  try{
   const {accounts}=await device();
   if(pending&&Date.now()-pairingAt>=600000){
    pending=null;output.replaceChildren();get('wizard-wait').textContent=tr('Pairing code expired. Generate a new code if the terminal still asks for one.');
   }
   const wallet=(pending&&accounts.find(a=>a.device_id===pending))||accounts.find(a=>a.state==='connected')||accounts[0];
   const online=wallet?.state==='connected'&&wallet.status==='verified_readonly';
   card.hidden=false;
   const summary=wallet?[wallet.environment?.toUpperCase(),wallet.broker_server,wallet.account_suffix&&'••••'+wallet.account_suffix].filter(Boolean).join(' · '):'';
   const closed=online?window.TreasuryMarketHours?.closedLabel(wallet,tr):'';
   const message=online?(wallet.feed_ready?'Connected · XAUUSD':closed||'Wallet connected · waiting for a fresh MT5 tick'):
    pending?'Waiting for the pairing code in Treasury Connect':wallet?'Wallet offline · reconnect this PC':'Connect or pair a workstation';
   const label=[summary,tr(message)].filter(Boolean).join(' · ');
   if(status.textContent!==label)status.textContent=label;
   const snapshot=online?wallet.wallet:null;
   get('account-wallet-balance').textContent=snapshot&&Number.isFinite(Number(snapshot.balance))?
    new Intl.NumberFormat(undefined,{maximumFractionDigits:2}).format(Number(snapshot.balance))+' '+snapshot.currency:'';
   const metrics=get('account-wallet-metrics');
   metrics.hidden=!snapshot;
   metrics.replaceChildren();
   if(snapshot)for(const [label,key] of [['Equity','equity'],['Free margin','freeMargin'],['Floating P&L','profit'],['Positions','positions']]){
    const term=document.createElement('dt'),value=document.createElement('dd');
    term.textContent=tr(label);
    value.textContent=Number.isFinite(snapshot[key])?new Intl.NumberFormat(undefined,{maximumFractionDigits:2}).format(snapshot[key]):'—';
    metrics.append(term,value);
   }
   if(online){if(wallet.device_id===pending){pending=null;output.replaceChildren();get('wizard-wait').textContent=tr('Device paired');}}
   if(online&&!hadWallet&&!pairingRequested)controls.open=false;
   hadWallet=online;
  }catch(error){card.hidden=false;status.textContent=tr(error.message);get('account-wallet-balance').textContent='';get('account-wallet-metrics').hidden=true;}
  finally{busy=false;}
 }

 pair.addEventListener('click',async()=>{
  pair.disabled=true;
  try{
   const {code,deviceId}=await device({action:'create'});
   pending=deviceId;pairingAt=Date.now();
   const field=document.createElement('input');field.value=code;field.readOnly=true;field.setAttribute('aria-label',tr('One-time pairing code'));
   const copy=document.createElement('button');copy.type='button';copy.textContent=tr('Copy code');
   copy.onclick=async()=>{try{await navigator.clipboard.writeText(field.value);copy.textContent=tr('Copied');}catch{field.focus();field.select();get('wizard-wait').textContent=tr('Press Ctrl+C to copy the selected code.');}};
   output.replaceChildren(field,copy);field.select();
   get('wizard-wait').textContent=tr('Paste this code into Treasury Connect. Expires in 10 minutes.');
  }catch(error){output.textContent=tr(error.message);}
  finally{pair.disabled=false;}
 });
 document.querySelectorAll('[data-revoke-device]').forEach(button=>button.addEventListener('click',async()=>{
  if(!confirm(tr('Revoke this companion?')))return;
  button.disabled=true;
  try{await device({action:'revoke',id:button.dataset.revokeDevice});location.reload();}
  catch(error){button.disabled=false;card.hidden=false;status.textContent=tr(error.message);}
 }));
 refresh();setInterval(refresh,2500);
 document.addEventListener('visibilitychange',refresh);
})();

(()=>{
 const status=document.getElementById('account-launcher-version');
 const upgrade=document.getElementById('account-launcher-upgrade');
 if(!status||!upgrade)return;
 const valid=/^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
 const compare=(a,b)=>{const current=a.split('.').map(Number),latest=b.split('.').map(Number);return current[0]-latest[0]||current[1]-latest[1]||current[2]-latest[2];};
 const render=async()=>{
  try{
   const response=await fetch('/treasury-launcher-version.json',{cache:'no-store'});
   if(!response.ok)return;
   const {version:latest}=await response.json();
   if(!valid.test(latest))return;
   const installed=localStorage.getItem('treasury.lastDetectedLauncher');
   if(!valid.test(installed||'')){
    status.textContent='Available launcher v'+latest+' · connect once to detect the installed version';
    return;
   }
   const available=compare(installed,latest)<0;
   upgrade.hidden=!available;
   status.textContent='Last detected launcher v'+installed+(available?' · upgrade available to v'+latest:' · up to date');
  }catch{}
 };
 render();window.addEventListener('storage',e=>{if(e.key==='treasury.lastDetectedLauncher')void render();});
})();
