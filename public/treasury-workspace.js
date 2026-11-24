(() => {
  function selectWorkspace(view) {
    const root=document.querySelector('.center[data-workspace-view]');
    if(!root)return;
    const mode=view==='strategy'?'strategy':'chart';
    root.dataset.workspaceView=mode;
    updateNavigation(mode);
    window.dispatchEvent(new Event('treasury:workspace-view'));
    document.querySelectorAll('[data-workspace]').forEach(b=>{
      const active=b.dataset.workspace===mode;
      b.classList.toggle('active',active);
      b.setAttribute('aria-pressed',String(active));
    });
  }
  document.querySelectorAll('[data-workspace]').forEach(b=>b.addEventListener('click',()=>selectWorkspace(b.dataset.workspace)));
  function showNavPanel(target){
    const el=document.getElementById(target);
    if(!el)return;
    if(target==='mt5-connect'){
      el.querySelector('details')?.setAttribute('open','');
      el.scrollIntoView({block:'nearest',behavior:'smooth'});
    }else{
      document.querySelector('.sidebar.right')?.scrollTo({top:0,behavior:'smooth'});
    }
  }
  function updateNavigation(mode){
    document.querySelectorAll('[data-nav-workspace]').forEach(b=>{
      const active=b.dataset.navWorkspace===mode;
      b.classList.toggle('active',active);
      b.setAttribute('aria-pressed',String(active));
    });
  }
  document.querySelectorAll('[data-nav-workspace]').forEach(b=>b.addEventListener('click',()=>{
    selectWorkspace(b.dataset.navWorkspace);updateNavigation(b.dataset.navWorkspace);
  }));
  document.querySelectorAll('[data-nav-target]').forEach(b=>b.addEventListener('click',()=>{
    showNavPanel(b.dataset.navTarget);
    b.classList.add('active');
    document.querySelectorAll('[data-nav-target]').forEach(other=>{if(other!==b)other.classList.remove('active');});
  }));

  const mt5TabButtons=[...document.querySelectorAll('[data-mt5-path]')];
  function selectMT5Path(path){
    for(const b of mt5TabButtons){
      const active=b.dataset.mt5Path===path;
      b.classList.toggle('active',active);
      b.setAttribute('aria-pressed',String(active));
    }
    document.querySelectorAll('[data-mt5-content]').forEach(panel=>{
      panel.hidden=panel.dataset.mt5Content!==path;
    });
  }
  mt5TabButtons.forEach(b=>b.addEventListener('click',()=>selectMT5Path(b.dataset.mt5Path)));
  selectMT5Path('existing');
  const strategyHashes=['#strategy-lab','#strategy-evidence','#research-journal'];
  document.querySelectorAll('a[href^="#"],a[href*="#strategy-lab"]').forEach(a=>a.addEventListener('click',()=>{
    const target=new URL(a.href,location.href);
    if(strategyHashes.includes(target.hash))selectWorkspace('strategy');
    if(target.hash==='#gold-chart')selectWorkspace('chart');
  }));
  if(strategyHashes.includes(location.hash)||new URLSearchParams(location.search).get('strategy')==='new')selectWorkspace('strategy');
  window.addEventListener('hashchange',()=>selectWorkspace(strategyHashes.includes(location.hash)?'strategy':'chart'));

  document.querySelectorAll('[data-life]').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('[data-life]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));document.querySelectorAll('[data-life-panel]').forEach(x=>x.hidden=x.dataset.lifePanel!==b.dataset.life);}));
  const wizard=document.getElementById('wallet-wizard');
  let pendingDevice=null, walletPollBusy=false;
  function step(n){wizard?.querySelectorAll('[data-wizard-step]').forEach(el=>el.hidden=Number(el.dataset.wizardStep)!==n);const p=document.getElementById('wizard-progress');if(p)p.textContent='Step '+n+' of 3';}
  function openWizard(){if(!wizard)return;step(pendingDevice?2:1);if(!wizard.open)wizard.showModal();}
  const walletDialog=document.getElementById('mt5-connect');
  function openWalletDialog(){if(walletDialog&&!walletDialog.open)walletDialog.showModal();}
  document.getElementById('device-pair')?.addEventListener('click',()=>{walletDialog?.close();openWizard();});
  function reconnectWallet(){if(activeWallet?.wallet&&activeWallet?.feed_ready)return;if(activeWallet?.device_id&&activeWallet.status==='verified_readonly'){location.href='treasury-connect://open';put('mt5-wallet-state','Opening installed companion · confirm the browser prompt. If needed, use the desktop shortcut or install version 3.1.');return;}openWizard();}
  document.getElementById('wallet-connect')?.addEventListener('click',openWalletDialog);
  document.getElementById('wallet-reconnect')?.addEventListener('click',()=>{walletDialog?.close();reconnectWallet();});
  if(location.hash==='#mt5-connect')openWalletDialog();
  const installerCommand = `& {
    $ErrorActionPreference = "Stop"
    $Setup = Join-Path $env:TEMP ("TreasuryConnect-" + [guid]::NewGuid() + ".ps1")
    Invoke-WebRequest -Uri "https://treasury.suezcanal.xyz/treasury-connect-v3.1.ps1" -OutFile $Setup -UseBasicParsing
    if ((Get-FileHash $Setup -Algorithm SHA256).Hash.ToLower() -ne "4394b54e7c806b7317bb8bccbc82e8c00f06d9fc788a608c7435eb8d8929bb94") { throw "Installer integrity check failed." }
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Setup
  }`;
  document.getElementById('copy-install-command')?.addEventListener('click',async()=>{const status=document.getElementById('copy-install-status');try{await navigator.clipboard.writeText(installerCommand);status.textContent='Copied. Open PowerShell and paste the command.';}catch{const area=document.createElement('textarea');area.readOnly=true;area.value=installerCommand;status.replaceChildren(area);area.select();}});
  document.getElementById('wizard-next')?.addEventListener('click',()=>step(2));
  document.getElementById('wizard-back')?.addEventListener('click',()=>step(1));
  document.querySelectorAll('[data-close-dialog]').forEach(b=>b.addEventListener('click',()=>document.getElementById(b.dataset.closeDialog)?.close()));
  async function deviceAction(body){const response=await fetch('/api/gold/device',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const result=await response.json();if(!response.ok||!result.ok)throw new Error('Device request failed');return result;}
  const codeButton=document.getElementById('wizard-code');
  codeButton?.addEventListener('click',async()=>{codeButton.disabled=true;const output=document.getElementById('device-pair-result');try{const {code,deviceId}=await deviceAction({action:'create'});pendingDevice=deviceId;const field=document.createElement('input');field.value=code;field.readOnly=true;field.setAttribute('aria-label','One-time pairing code');const copy=document.createElement('button');copy.type='button';copy.textContent='Copy code';copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(code);copy.textContent='Copied';}catch{field.select();}});output.replaceChildren(field,copy);field.select();document.getElementById('wizard-wait').textContent='Waiting for device · updates automatically.';}catch{output.textContent='Pairing unavailable. Refresh and sign in again.';}finally{codeButton.disabled=false;}});
  document.querySelectorAll('[data-revoke-device]').forEach(b=>b.addEventListener('click',async()=>{if(!confirm('Revoke this companion?'))return;try{await deviceAction({action:'revoke',id:b.dataset.revokeDevice});location.reload();}catch{alert('Unable to revoke device');}}));
  const walletSelect=document.getElementById('wallet-select');
  const accountModes=[...document.querySelectorAll('[data-account-mode]')];
  const allocation=document.getElementById('broker-allocation');
  const desk=document.getElementById('broker-session-plan');
  const running=desk?.dataset.sessionRunning==='yes';
  let accounts=[],accountMode='demo',brokerMode=running?desk.dataset.sessionMode:'manual',activeWallet=null,userSelectedWallet=false;
  const brokerModes=[...document.querySelectorAll('[data-broker-mode]')],brokerStrategy=document.getElementById('broker-strategy');
  const put=(id,value)=>{const el=document.getElementById(id);if(el)el.textContent=value;};
  function walletView(){
    activeWallet=accounts.find(a=>a.id===walletSelect?.value&&a.environment===accountMode)||null;
    const w=activeWallet?.wallet;const fmt=v=>w&&Number.isFinite(v)?new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(v)+' '+w.currency:'—';
    for(const k of ['balance','equity','freeMargin','profit'])put('mt5-wallet-'+k,fmt(w?.[k]));
    put('mt5-wallet-positions',w?.positions==null?'—':String(w.positions));
    put('mt5-wallet-state',w?activeWallet.broker_server+(activeWallet.feed_ready?' · Wallet + feed READY':' · Wallet online / waiting for feed'):activeWallet?'Waiting for verified account telemetry':'Select a paired '+accountMode+' wallet');
    put('wallet-dialog-state',w?activeWallet.broker_server+' · '+activeWallet.environment.toUpperCase()+' · '+(activeWallet.feed_ready?'Wallet and feed ready':'Waiting for market feed'):'No connected wallet selected');
    const reconnect=document.getElementById('wallet-reconnect');if(reconnect)reconnect.hidden=Boolean(w&&activeWallet?.feed_ready);
    const connected=activeWallet?.status==='verified_readonly'&&activeWallet.state==='connected'&&Date.now()-Date.parse(activeWallet.last_heartbeat_at)<45000;
    put('wallet-connect-status',connected?(activeWallet?.feed_ready?'Connected':'Feed missing · reconnect'):activeWallet?.device_id&&activeWallet.status==='verified_readonly'?'Reconnect':activeWallet?.status==='awaiting_bridge'?'Pairing pending':'Not connected');
    document.getElementById('wallet-connect')?.classList.toggle('connected',Boolean(connected));
    put('wallet-total-balance',fmt(w?.balance));
    put('broker-currency',w?'('+w.currency+')':accountMode==='demo'?'(virtual USD)':'(account currency)');
    const n=Number(allocation?.value);
    const sameSessionWallet=!desk?.dataset.sessionConnection||desk.dataset.sessionConnection===activeWallet?.id;
    put('desk-allocated',running&&!sameSessionWallet?'—':Number.isFinite(n)&&n>0?usdSession(n):'—');
    put('desk-allocation-status',running?(sameSessionWallet?'Active paper capital':'Session running on another wallet'):'Planned capital · not yet allocated');
    const valid=Number.isFinite(n)&&n>0&&w&&n<=Math.min(w.balance,w.equity,w.freeMargin);
    if(allocation){allocation.disabled=running||(accountMode==='live'&&!w);allocation.max=w?String(Math.max(0,Math.min(w.balance,w.equity,w.freeMargin))):'';allocation.setCustomValidity(w&&!valid?'Allocation exceeds available funds or is invalid':'');}
    put('broker-allocation-summary',running?'Active paper allocation · no broker funds reserved':valid?fmt(n)+' allocated · '+(100*n/w.balance).toFixed(2)+'% of broker balance · virtual':w?'Enter an allocation within available funds.':accountMode==='demo'?'Paper test uses separate virtual USD capital.':'Connect a wallet to preview a broker allocation.');
    accountModes.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.accountMode===accountMode)));
    brokerModes.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.brokerMode===brokerMode)));
    const risk=Number(brokerStrategy?.selectedOptions[0]?.dataset.risk);
    if(brokerStrategy)brokerStrategy.disabled=running||brokerMode==='auto';
    brokerModes.forEach(b=>b.disabled=running);
    put('broker-risk-summary',brokerMode==='auto'?'Auto selection · paper strategies':valid&&risk>0&&Number.isFinite(risk)?'Risk per trade '+risk+'% · '+fmt(n*risk/100)+' of session allocation':'Risk per trade —');
    const demoAction=document.getElementById('demo-session-action'),liveAction=document.getElementById('live-session-action');if(demoAction)demoAction.hidden=accountMode==='live'&&!demoAction.querySelector('.stop-demo');if(liveAction)liveAction.hidden=accountMode!=='live';
    const testButton=document.getElementById('open-paper-test');if(testButton)testButton.disabled=!activeWallet?.feed_ready||!connected||accountMode!=='demo'||!document.getElementById('portfolio-start-form')||!brokerStrategy?.options.length||brokerStrategy.options.length<2;
    const portfolioForm=document.getElementById('portfolio-start-form');if(portfolioForm){const submit=portfolioForm.querySelector('button[type="submit"]');if(submit)submit.disabled=accountMode!=='demo'||!activeWallet?.feed_ready||!connected;}
    const paper=document.getElementById('paper-session-panel');if(paper)paper.hidden=true;
  }
  function filterWallets(preferred){if(!walletSelect)return;const available=[...walletSelect.options].filter(o=>o.value&&o.dataset.environment===accountMode);walletSelect.value=available.some(o=>o.value===preferred)?preferred:available[0]?.value||'';walletView();}
  accountModes.forEach(b=>b.addEventListener('click',()=>{userSelectedWallet=true;accountMode=b.dataset.accountMode;filterWallets(walletSelect?.value);}));
  walletSelect?.addEventListener('change',()=>{userSelectedWallet=true;const opt=walletSelect.selectedOptions[0];if(opt?.dataset.environment)accountMode=opt.dataset.environment;walletView();if(activeWallet?.device_id&&activeWallet.status==='verified_readonly'&&!activeWallet.feed_ready)reconnectWallet();});
  allocation?.addEventListener('input',walletView);
  brokerStrategy?.addEventListener('change',walletView);
  brokerModes.forEach(b=>b.addEventListener('click',()=>{brokerMode=b.dataset.brokerMode;walletView();}));
  function updateWallets(rows){
    accounts=rows;const prev=walletSelect?.value;
    const paired=pendingDevice?accounts.find(a=>a.device_id===pendingDevice&&a.wallet&&a.state==='connected'):null;
    const prior=accounts.find(a=>a.id===prev);
    const preferred=paired||(!userSelectedWallet?accounts.find(a=>a.wallet&&a.state==='connected'):null)||prior;
    if(preferred&&(!userSelectedWallet||paired))accountMode=preferred.environment;
    if(walletSelect){const existing=[...walletSelect.options].map(o=>o.value+'|'+o.textContent).join('~');const labels=accounts.map(a=>a.id+'|'+a.environment.toUpperCase()+' · '+a.account_suffix).join('~');if(existing!=='|Select wallet'+(labels?'~'+labels:'')){walletSelect.replaceChildren(new Option('Select wallet',''));for(const a of accounts){const o=new Option(a.environment.toUpperCase()+' · '+a.account_suffix,a.id);o.dataset.environment=a.environment;walletSelect.add(o);}}filterWallets(preferred?.id||prev);}
    if(paired){pendingDevice=null;document.getElementById('device-pair-result')?.replaceChildren();document.getElementById('wizard-connected').textContent='Connected: '+paired.broker_server+' · '+paired.environment.toUpperCase()+' · '+paired.account_suffix;step(3);}
  }
  document.querySelectorAll('[data-trades-tab]').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('[data-trades-tab]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));document.querySelectorAll('[data-trades-panel]').forEach(x=>x.hidden=x.dataset.tradesPanel!==b.dataset.tradesTab);}));
  const usdSession=n=>typeof n==='number'&&Number.isFinite(n)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n):'—';
  const signedUsd=n=>typeof n==='number'&&Number.isFinite(n)?(n>0?'+':n<0?'−':'')+usdSession(Math.abs(n)):'—';
  function pnlDisplay(id,n){put(id,signedUsd(n));const el=document.getElementById(id);el?.classList.toggle('negative',n<0);el?.classList.toggle('positive',n>0);}
  const compactPrice=n=>typeof n==='number'&&Number.isFinite(n)?n.toFixed(2):'—';
  function tradeRows(id,rows,closed){
    const root=document.getElementById(id);if(!root)return;
    const open=new Set([...root.querySelectorAll('details[open]')].map(x=>x.dataset.tradeKey)),scroll=root.scrollTop;
    const frag=document.createDocumentFragment();
    if(!rows.length){const p=document.createElement('p');p.className='muted';p.textContent=closed?'No closed paper trades yet.':'No open paper positions.';frag.append(p);}
    else{
      const head=document.createElement('div');head.className='trade-compact-head';
      for(const label of ['Side / oz','Entry',closed?'Exit':'Mark','P&L USD']){const cell=document.createElement('span');cell.textContent=label;head.append(cell);}frag.append(head);
    }
    for(const t of rows){
      const detail=document.createElement('details');detail.className='trade-compact';
      detail.dataset.tradeKey=[t.sessionId||'',t.strategy_id,t.revision,t.openedAt,t.closedAt||'open'].join(':');detail.open=open.has(detail.dataset.tradeKey);
      const row=document.createElement('summary');row.className='trade-compact-row';
      const values=[(t.side==='long'?'L':'S')+' '+Number(t.ounces).toFixed(3),compactPrice(Number(t.entry)),compactPrice(closed?Number(t.exit):t.mark),signedUsd(t.pnl)];
      values.forEach((value,i)=>{const cell=document.createElement('span');cell.textContent=value;if(i===0)cell.className=t.side==='long'?'positive':'negative';if(i===3)cell.className=t.pnl<0?'negative':t.pnl>0?'positive':'';row.append(cell);});
      const more=document.createElement('div');more.className='trade-compact-detail';
      const when=n=>Number.isFinite(Number(n))&&n!=null?new Date(Number(n)).toLocaleString():'—';
      const fields=[['Strategy',t.title||'Strategy'],['Direction',String(t.side||'').toUpperCase()],['Opened',when(t.openedAt)],[closed?'Closed':'Marked at',when(closed?t.closedAt:t.markedAt)],[closed?'Reason':'Mark basis',closed?(t.reason||'—'):'Estimated paper exit incl. spread/slippage']];
      for(const [label,value] of fields){const line=document.createElement('div');const key=document.createElement('small'),val=document.createElement('span');key.textContent=label;val.textContent=value;line.append(key,val);more.append(line);}
      detail.append(row,more);frag.append(detail);
    }
    root.replaceChildren(frag);root.scrollTop=scroll;
  }
  function sessionView(s,history){
    const current=s;
    if(current?.running){
      put('desk-session-status',current.stopRequested?'Stop requested · awaiting a fresh quote':current.lastTick&&Date.now()-current.lastTick<60000?'Running · paper':'Waiting for fresh market data');
      put('desk-session-legs',current.positions.length+' open · '+current.tradeCount+' closed');
    }
    if(s?.connectionId!==walletSelect?.value)s=null;
    if(!s){
      window.dispatchEvent(new CustomEvent('treasury:session',{detail:null}));
      for(const id of ['session-top-pnl','session-capital','session-equity','session-realized','session-unrealized'])put(id,'—');
      put('session-pnl-percent','—');put('session-closed-count','0');put('session-open-count','0');put('session-trades-status','No paper session yet');
      tradeRows('session-open-trades',[],false);tradeRows('session-closed-trades',history||[],true);return;
    }
    pnlDisplay('session-top-pnl',s.pnl);pnlDisplay('session-realized',s.realized);pnlDisplay('session-unrealized',s.unrealized);
    const fresh=s.lastTick&&Date.now()-s.lastTick<60000;
    put('session-pnl-percent',(s.capital>0?(s.pnl>0?'+':'')+(100*s.pnl/s.capital).toFixed(2)+'%':'—')+(s.running&&!fresh?' · stale':''));
    put('session-capital',usdSession(s.capital));put('session-equity',usdSession(s.equity));
    if(s.running){put('desk-allocated',usdSession(s.capital));put('desk-allocation-status','Active paper capital');}
    put('session-closed-count',String(s.tradeCount));put('session-open-count',String(s.positions.length));
    put('session-trades-status',s.running?(s.stopRequested?'Stopping · waiting for fresh quote':fresh?'Paper · live feed':'Paper · stale marks'):'Last paper session · stopped');
    tradeRows('session-open-trades',s.positions,false);tradeRows('session-closed-trades',history?.length?history:s.trades,true);
    window.dispatchEvent(new CustomEvent('treasury:session',{detail:s}));
  }
  async function pollWallet(){if(walletPollBusy)return;walletPollBusy=true;try{const r=await fetch('/api/gold/device?'+new URLSearchParams({wallet:walletSelect?.value||''}),{cache:'no-store',credentials:'same-origin'});if(!r.ok)throw new Error('Wallet unavailable');const j=await r.json();if(!j.ok||!Array.isArray(j.accounts))throw new Error('Invalid wallet response');updateWallets(j.accounts);sessionView(j.session,j.historyWallet===walletSelect?.value?j.history:[]);}catch{accounts=accounts.map(a=>({...a,wallet:null,state:'disconnected'}));walletView();put('mt5-wallet-state','Wallet sync unavailable · retrying');put('session-trades-status','Session sync unavailable · last confirmed values');put('session-pnl-percent','Sync unavailable');}finally{walletPollBusy=false;}}
  setInterval(pollWallet,2500);pollWallet();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)pollWallet();});
  const paperDialog=document.getElementById('paper-test-dialog');
  document.getElementById('open-paper-test')?.addEventListener('click',()=>{
    const form=document.getElementById('portfolio-start-form');if(!form||accountMode!=='demo'||!activeWallet?.feed_ready)return;
    const amount=Number(allocation?.value),strategy=brokerStrategy?.value;
    if(!Number.isFinite(amount)||amount<100||amount>9999999999||(!strategy&&brokerMode==='manual')){put('broker-allocation-summary','Choose a strategy and at least 100 virtual USD for the paper test.');return;}
    if(activeWallet?.wallet&&activeWallet.wallet.currency!=='USD'){put('broker-allocation-summary','Paper tests use USD; configure the separate paper simulator instead.');return;}
    if(activeWallet?.wallet&&amount>Math.min(activeWallet.wallet.balance,activeWallet.wallet.equity,activeWallet.wallet.freeMargin)){put('broker-allocation-summary','Allocation exceeds available wallet funds.');return;}
    form.querySelector('[name="capital"]').value=String(amount);form.querySelectorAll('[name="demo_mode"]').forEach(r=>r.checked=r.value===brokerMode);form.querySelectorAll('[name="selected_strategies"]').forEach(c=>c.checked=brokerMode==='auto'?Array.from(brokerStrategy.options).some(o=>o.value===c.value&&o.dataset.approved==='yes'):c.value===strategy);form.dispatchEvent(new Event('change'));if(!form.querySelector('[name="selected_strategies"]:checked')){put('broker-allocation-summary','Auto requires at least one approved paper strategy.');return;}
    put('paper-test-review',amount.toFixed(2)+' USD virtual allocation · '+(brokerMode==='auto'?'Auto selection':brokerStrategy.selectedOptions[0].textContent));paperDialog?.showModal();
  });
  document.getElementById('confirm-paper-test')?.addEventListener('click',()=>{if(accountMode!=='demo'||!activeWallet?.feed_ready)return;document.getElementById('portfolio-start-form')?.requestSubmit();paperDialog?.close();});
  document.getElementById('editor-strategy-select')?.addEventListener('change',e=>{if(e.target.value)location.href='/?strategy='+encodeURIComponent(e.target.value)+'#strategy-lab';});
  filterWallets(walletSelect?.value);
  const portfolio=document.getElementById('portfolio-start-form');
  if(portfolio){
    const modes=[...portfolio.querySelectorAll('[name="demo_mode"]')];
    const checks=[...portfolio.querySelectorAll('[name="selected_strategies"]')];
    const count=portfolio.querySelector('.portfolio-selection');
    const desc=document.getElementById('portfolio-mode-description');
    const max=portfolio.querySelector('.portfolio-max');
    function update(e){
      const mode=modes.find(x=>x.checked)?.value||'manual';
      const selected=checks.filter(x=>x.checked);
      if(mode==='manual'&&selected.length>5 && e?.target?.name==='selected_strategies'){
        e.target.checked=false;
      }
      const n=checks.filter(x=>x.checked).length;
      modes.forEach(m=>m.closest('label').classList.toggle('chosen',m.checked));
      if(max)max.hidden=mode!=='auto';
      if(desc)desc.textContent=mode==='auto'
        ?'Auto evaluates the selected pool at each valid quote. It may run several strategies together, up to your maximum. Open positions are never switched.'
        :'Run one or several strategies together. Their virtual allocations are independent and split evenly.';
      if(count)count.textContent=mode==='auto'
        ?n+' in selection pool · up to '+(portfolio.querySelector('[name="max_legs"]')?.value||3)+' active at once'
        :n+' selected · '+(n?('each receives 1/'+n+' of demo capital'):'select at least one');
    }
    portfolio.addEventListener('change',update);
    portfolio.addEventListener('submit',e=>{
      if(accountMode!=='demo'||!activeWallet?.feed_ready||!activeWallet?.wallet){e.preventDefault();count.textContent='Waiting for connected demo wallet and XAUUSD feed.';return;}
      portfolio.querySelector('[name="wallet_id"]').value=activeWallet.id;
      const n=checks.filter(x=>x.checked).length;
      const isAuto=modes.some(x=>x.checked&&x.value==='auto');
      if(!n||(!isAuto&&n>5)){e.preventDefault();count.textContent='Select 1–5 strategies in Manual, or at least one in Auto.';}
    });
    update();
  }
  const variableJSON=document.querySelector('textarea[name="customVariables"]');
  if(variableJSON){
    let initial=[];try{initial=JSON.parse(variableJSON.value||'[]')}catch{}
    if(!Array.isArray(initial))initial=[];
    const container=document.createElement('div');container.className='variable-builder';
    const title=document.createElement('div');title.className='eyebrow';title.textContent='CUSTOM RESEARCH VARIABLES';
    const rows=document.createElement('div');rows.className='variable-rows';
    const add=document.createElement('button');add.type='button';add.textContent='+ Add variable';add.className='add-variable';
    function addRow(name='',value=''){
      const row=document.createElement('div');row.className='variable-row';
      const key=document.createElement('input');key.placeholder='variable_name';key.value=String(name||'');key.maxLength=32;key.pattern='[a-z][a-z0-9_]*';key.setAttribute('aria-label','Variable name');
      const val=document.createElement('input');val.type='number';val.step='any';val.value=String(value);val.placeholder='Value';val.setAttribute('aria-label','Variable value');
      const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.setAttribute('aria-label','Remove variable');remove.addEventListener('click',()=>row.remove());
      row.append(key,val,remove);rows.append(row);
    }
    initial.forEach(v=>addRow(v.name,v.value));
    add.addEventListener('click',()=>{if(rows.children.length<20)addRow();});
    container.append(title,rows,add);
    variableJSON.closest('label')?.insertAdjacentElement('beforebegin',container);
    variableJSON.closest('label')?.classList.add('raw-json-fallback');
    const form=variableJSON.closest('form');
    form?.addEventListener('submit',()=>{
      const entries=[...rows.children].map(row=>({name:row.children[0].value.trim(),value:Number(row.children[1].value)}));
      variableJSON.value=JSON.stringify(entries);
    });
  }

  async function postResearch(payload){
    const res=await fetch('/api/gold/research',{method:'POST',credentials:'same-origin',
      headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify(payload)});
    const data=await res.json();
    if(!res.ok||!data.ok)throw new Error(data.error||'Save failed');
    return data;
  }
  const noteForm=document.getElementById('chart-annotation-form');
  if(noteForm){
    noteForm.addEventListener('submit',async event=>{
      event.preventDefault();
      const status=document.getElementById('annotation-status');
      const button=noteForm.querySelector('button[type="submit"]');
      const fd=new FormData(noteForm);
      const payload=Object.fromEntries(fd.entries());payload.action='annotate';
      button.disabled=true;status.textContent='Saving…';
      try{const saved=await postResearch(payload);window.dispatchEvent(new CustomEvent('treasury:annotation',{detail:{id:saved.id,t:Date.parse(payload.tick_at),price:Number(payload.price),kind:payload.kind,note:payload.note}}));status.textContent='Saved to database';noteForm.elements.note.value='';document.getElementById('chart-note-dialog')?.close();button.disabled=false;}
      catch(error){status.textContent=error.message;button.disabled=false;}
    });
  }
  function openChartNote(point){
    if(!noteForm)return;
    noteForm.hidden=false;
    document.getElementById('chart-note-dialog')?.showModal();
    document.getElementById('annotation-status').textContent='';
    noteForm.elements.tick_at.value=new Date(point.t).toISOString();
    noteForm.elements.price.value=String(point.price);
    const label=document.getElementById('annotation-anchor');
    label.textContent=new Date(point.t).toLocaleString('en-GB',{timeZone:'UTC'})+' UTC · $'+point.price.toFixed(2);
    noteForm.elements.note.focus();
    
  }
  window.TreasuryOpenChartNote=openChartNote;

  const evidenceForm=document.getElementById('evidence-form');
  if(evidenceForm){
    evidenceForm.addEventListener('submit',async event=>{
      event.preventDefault();
      const status=document.getElementById('evidence-status'),button=evidenceForm.querySelector('button[type="submit"]');
      const file=evidenceForm.elements.image.files?.[0],prompt=evidenceForm.elements.prompt.value.trim();
      if(!file||!prompt){status.textContent='Select an image and enter a prompt.';return;}
      if(file.size>2097152||file.size<32||!['image/png','image/jpeg'].includes(file.type)){
        status.textContent='Use a PNG or JPEG smaller than 2 MiB.';return;
      }
      button.disabled=true;status.textContent='Uploading securely…';
      try{
        const base64=await new Promise((resolve,reject)=>{
          const reader=new FileReader();
          reader.onerror=()=>reject(new Error('Could not read screenshot'));
          reader.onload=()=>resolve(String(reader.result).split(',')[1]);
          reader.readAsDataURL(file);
        });
        const fd=new FormData(evidenceForm);
        const result=await postResearch({action:'upload',strategy_id:fd.get('strategy_id'),revision:fd.get('revision'),
          filename:file.name,mime_type:file.type,image:base64,prompt,allow_vision:fd.get('allow_vision')==='on'});
        status.textContent=Object.keys(result.suggestion||{}).length
          ?'Saved. Proposed settings are awaiting review (source: '+result.source+').'
          :'Screenshot saved. '+(result.explanation||'No unambiguous numeric suggestions were found.');
        setTimeout(()=>location.reload(),900);
      }catch(error){status.textContent=error.message;button.disabled=false;}
    });
  }
  document.querySelectorAll('[data-proposal]').forEach(b=>b.addEventListener('click',()=>{
    let vals;try{vals=JSON.parse(b.dataset.proposal)}catch{return;}
    selectWorkspace('strategy');
    const editor=document.querySelector('[data-panel="editor"]');editor?.click();
    const form=document.querySelector('#strategy-lab [data-panel-content="editor"] form[action="/api/gold/actions"]');
    if(!form)return;
    for(const [key,value] of Object.entries(vals)){
      if(!['stopValue','targetValue','tradeWindowStart'].includes(key))continue;
      const input=form.elements.namedItem(key);
      if(input){input.value=String(value);input.classList.add('suggested-value');}
    }
    b.textContent='Copied — review and save a new revision';
    document.getElementById('strategy-lab')?.scrollIntoView({behavior:'smooth'});
  }));

  const promptForm=document.getElementById('prompt-form');
  if(promptForm){
    promptForm.addEventListener('submit',async event=>{
      event.preventDefault();
      const status=document.getElementById('prompt-status');
      const button=promptForm.querySelector('[type="submit"]');
      const prompt=String(promptForm.querySelector('#bot-instructions')?.value||'').trim();
      if(!prompt){status.textContent='Describe your bot first.';return;}
      button.disabled=true;status.textContent='Compiling supported rules…';
      try{
        const response=await fetch('/api/gold/compile',{
          method:'POST',credentials:'same-origin',
          headers:{'Content-Type':'application/json','Accept':'application/json'},
          body:JSON.stringify({prompt})
        });
        const result=await response.json();
        if(!response.ok||!result.ok)throw new Error(result.error||'Compiler unavailable');
        selectWorkspace('strategy');
        document.querySelector('[data-panel="editor"]')?.click();
        const editor=document.querySelector('#strategy-lab .studio-editor form[action="/api/gold/actions"]');
        if(!editor)throw new Error('Save form unavailable');
        let count=0;
        for(const [key,value] of Object.entries(result.proposed||{})){
          const field=editor.elements.namedItem(key);
          if(field){field.value=String(value);field.classList.add('suggested-value');count++;}
        }
        const thesis=editor.elements.namedItem('thesis');
        if(thesis && (!thesis.value||!editor.elements.namedItem('id')?.value))thesis.value=prompt;
        status.textContent=count+' parameter(s) mapped. '+(result.warning||'Review and save.');
        document.getElementById('strategy-lab')?.scrollIntoView({block:'start',behavior:'smooth'});
      }catch(error){status.textContent=error.message;}
      finally{button.disabled=false;}
    });
  }
})();