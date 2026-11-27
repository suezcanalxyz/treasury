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

  if(location.hash==='#library-builder')selectWorkspace('strategy');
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
  const strategyHashes=['#library-builder','#strategy-lab','#strategy-evidence','#research-journal'];
  document.querySelectorAll('a[href^="#"],a[href*="#strategy-lab"]').forEach(a=>a.addEventListener('click',()=>{
    const target=new URL(a.href,location.href);
    if(strategyHashes.includes(target.hash))selectWorkspace('strategy');
    if(target.hash==='#gold-chart')selectWorkspace('chart');
  }));
  if(strategyHashes.includes(location.hash)||new URLSearchParams(location.search).get('strategy')==='new')selectWorkspace('strategy');
  window.addEventListener('hashchange',()=>selectWorkspace(strategyHashes.includes(location.hash)?'strategy':'chart'));

  document.querySelectorAll('[data-life]').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('[data-life]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));document.querySelectorAll('[data-life-panel]').forEach(x=>x.hidden=x.dataset.lifePanel!==b.dataset.life);}));
  const tr=text=>window.TreasuryText?.(text)||text;
  function localized(el,english){if(el){el.dataset.text=english;el.textContent=tr(english);}}
  let pendingDevice=null, walletPollBusy=false, reconnectAttempt=null;
  const walletDialog=document.getElementById('mt5-connect');
  function openWalletDialog(){document.querySelector('.account-menu')?.removeAttribute('open');if(walletDialog&&!walletDialog.open)walletDialog.showModal();}
  document.querySelectorAll('[data-open-wallet]').forEach(b=>b.addEventListener('click',openWalletDialog));
  const menu=document.querySelector('.account-menu');document.addEventListener('click',e=>{if(menu?.open&&!menu.contains(e.target))menu.open=false;});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&menu?.open){menu.open=false;menu.querySelector('summary')?.focus();}});
  document.getElementById('wallet-connect')?.addEventListener('click',openWalletDialog);
  if(location.hash==='#mt5-connect')openWalletDialog();
  // Consent is intentionally ephemeral. Never launch or download on menu open, environment change, or telemetry refresh.
  const quick=document.getElementById('broker-quick-setup'),quickConsent=document.getElementById('broker-setup-consent'),quickAction=document.getElementById('broker-setup-action'),quickStatus=document.getElementById('broker-setup-status');
  if(quick&&quickConsent&&quickAction){
    const choiceButtons=[...quick.querySelectorAll('[data-broker-setup-choice]')];
    function selectSetupChoice(choice){
      if(!['first','installed'].includes(choice))return;
      reconnectAttempt=null;quick.dataset.choice=choice;quickConsent.checked=false;quickAction.disabled=true;quickStatus.hidden=true;
      for(const b of choiceButtons)b.setAttribute('aria-pressed',String(b.dataset.brokerSetupChoice===choice));
      for(const p of quick.querySelectorAll('[data-broker-choice-detail]'))p.hidden=p.dataset.brokerChoiceDetail!==choice;
      localized(document.getElementById('broker-consent-text'),choice==='first'?'I approve downloading the unsigned Windows launcher.':'I approve opening the registered local Treasury application.');
      localized(quickAction,choice==='first'?'Download Treasury Launcher':'Connect');
    }
    for(const b of choiceButtons)b.addEventListener('click',()=>selectSetupChoice(b.dataset.brokerSetupChoice));
    quickConsent.addEventListener('change',()=>{quickAction.disabled=!quickConsent.checked;});
    menu?.addEventListener('toggle',()=>{if(!menu.open){quickConsent.checked=false;quickAction.disabled=true;}});
    quickAction.addEventListener('click',()=>{
      if(!quickConsent.checked)return;
      const choice=quick.dataset.choice;
      quickConsent.checked=false;quickAction.disabled=true;quickStatus.hidden=false;
      if(choice==='first'){
        localized(quickStatus,'Download requested. Open the file and approve registration locally.');
        window.location.assign('https://github.com/suezcanalxyz/treasury/releases/download/launcher-v0.7.3/TreasuryLauncher-v0.7.3.exe');
      }else if(choice==='installed'){
        reconnectAttempt={wallet:walletSelect?.value,startedAt:Date.now()};
        localized(quickStatus,'Connecting. Approve the browser prompt and confirm on this PC.');
        window.location.assign('treasury://reconnect');
      }
    });
  }
  const installerCommand = window.TreasurySetup.connectorCommand;
  document.getElementById('copy-install-command')?.addEventListener('click',async()=>{const status=document.getElementById('copy-install-status');try{await navigator.clipboard.writeText(installerCommand);localized(status,'Copied. Paste into Windows PowerShell and press Enter. Setup installs and starts the connector.');}catch{const area=document.createElement('textarea');area.readOnly=true;area.value=installerCommand;delete status.dataset.text;status.replaceChildren(area);area.select();}});
  document.querySelectorAll('[data-close-dialog]').forEach(b=>b.addEventListener('click',()=>document.getElementById(b.dataset.closeDialog)?.close()));
  async function deviceAction(body){const response=await fetch('/api/gold/device',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const result=await response.json();if(!response.ok||!result.ok)throw new Error('Device request failed');return result;}
  const codeButton=document.getElementById('device-pair');
  codeButton?.addEventListener('click',async()=>{codeButton.disabled=true;const output=document.getElementById('device-pair-result');try{const {code,deviceId}=await deviceAction({action:'create'});pendingDevice=deviceId;const field=document.createElement('input');field.value=code;field.readOnly=true;field.setAttribute('aria-label',tr('One-time pairing code'));const copy=document.createElement('button');copy.type='button';localized(copy,'Copy code');copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(code);localized(copy,'Copied');}catch{field.select();}});delete output.dataset.text;output.replaceChildren(field,copy);field.select();localized(document.getElementById('wizard-wait'),'Paste the one-time code into the terminal. Expires in 10 minutes.');}catch{localized(output,'Pairing unavailable. Refresh and sign in again.');}finally{codeButton.disabled=false;}});
  document.querySelectorAll('[data-revoke-device]').forEach(b=>b.addEventListener('click',async()=>{if(!confirm(tr('Revoke this companion?')))return;try{await deviceAction({action:'revoke',id:b.dataset.revokeDevice});location.reload();}catch{alert(tr('Unable to revoke device'));}}));
  const walletSelect=document.getElementById('wallet-select');
  const accountModes=[...document.querySelectorAll('[data-account-mode]')];
  const allocation=document.getElementById('broker-allocation');
  const desk=document.getElementById('broker-session-plan');
  const running=desk?.dataset.sessionRunning==='yes';
  let accounts=[],accountMode='demo',brokerMode=running?desk.dataset.sessionMode:'manual',activeWallet=null,userSelectedWallet=false;
  const brokerModes=[...document.querySelectorAll('[data-broker-mode]')],brokerStrategy=document.getElementById('broker-strategy');
  const put=(id,value)=>{const el=document.getElementById(id);if(el){el.textContent=tr(value);}};
  const approvedOptions=()=>[...(brokerStrategy?.options||[])].filter(o=>o.value&&o.dataset.approved==='yes');
  const planCount=()=>brokerMode==='gold_basket'?5:brokerMode==='auto'?Math.min(3,approvedOptions().length):brokerStrategy?.value?1:0;
  const planTotal=()=>Math.round(Number(allocation?.value)*100)*planCount()/100;
  function walletView(){
    activeWallet=accounts.find(a=>a.id===walletSelect?.value&&a.environment===accountMode)||null;
    const w=activeWallet?.wallet;const fmt=v=>w&&Number.isFinite(v)?new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(v)+' '+w.currency:'—';
    for(const k of ['balance','equity','freeMargin','profit'])put('mt5-wallet-'+k,fmt(w?.[k]));
    put('mt5-wallet-positions',w?.positions==null?'—':String(w.positions));
    put('mt5-wallet-state',w?activeWallet.broker_server+(' · '+tr(activeWallet.feed_ready?'Wallet + feed READY':'Wallet online / waiting for feed')):activeWallet?'Waiting for verified account telemetry':tr('Select a paired')+' '+tr(accountMode==='demo'?'Demo':'Live')+' '+tr('wallet'));
    put('wallet-dialog-state',w?activeWallet.broker_server+' · '+activeWallet.environment.toUpperCase()+' · '+tr(activeWallet.feed_ready?'Wallet and feed ready':'Waiting for market feed'):'No connected wallet selected');
    document.body.dataset.accountMode=accountMode;
    put('broker-environment-description',accountMode==='live'?'Live wallet is read-only. Real orders are disabled.':'Demo uses virtual capital. No real orders.');
    const connected=activeWallet?.status==='verified_readonly'&&activeWallet.state==='connected'&&Date.now()-Date.parse(activeWallet.last_heartbeat_at)<45000;
    if(reconnectAttempt&&quickStatus){
      if(reconnectAttempt.wallet&&activeWallet?.id!==reconnectAttempt.wallet){
        reconnectAttempt=null;
        quickStatus.hidden=true;
      }else if(connected&&activeWallet?.feed_ready){
        reconnectAttempt=null;
        localized(quickStatus,'Connected');
      }else if(Date.now()-reconnectAttempt.startedAt>90000){
        reconnectAttempt=null;
        localized(quickStatus,'Connection still pending. Check the local launcher and MetaTrader.');
      }
    }
    put('wallet-connect-status',connected?(activeWallet?.feed_ready?'Connected':'Feed waiting'):activeWallet?.device_id&&activeWallet.status==='verified_readonly'?'Offline':activeWallet?.status==='awaiting_bridge'?'Pairing':'Connect wallet');
    document.getElementById('wallet-connect')?.classList.toggle('connected',Boolean(connected&&activeWallet?.feed_ready));
    put('wallet-total-balance',fmt(w?.balance));
    put('account-connection-label',connected?(activeWallet?.feed_ready?'Connected':'Feed waiting'):'Offline');
    document.getElementById('account-connection-dot')?.classList.toggle('is-online',!!(connected&&activeWallet?.feed_ready));
    put('account-wallet-summary',activeWallet?activeWallet.environment.toUpperCase()+' · '+activeWallet.broker_server+' · ••••'+activeWallet.account_suffix+' · '+fmt(w?.balance):'Select a paired wallet');
    put('broker-currency',w?'('+w.currency+')':accountMode==='demo'?'(virtual USD)':'(account currency)');
    const per=Number(allocation?.value),n=planTotal();
    const sameSessionWallet=!desk?.dataset.sessionConnection||desk.dataset.sessionConnection===activeWallet?.id;
    if(!running)put('desk-allocated',Number.isFinite(n)&&n>0?usdSession(n):'—');
    if(!running)put('planned-session-total',Number.isFinite(n)&&n>0?usdSession(n):'—');
    put('desk-allocation-status',running?(sameSessionWallet?'Active paper capital':'Session running on another wallet'):'Planned capital · not yet allocated');
    const valid=Number.isFinite(per)&&per>=100&&planCount()>0&&Number.isFinite(n)&&w&&w.currency==='USD'&&n<=Math.min(w.balance,w.equity,w.freeMargin);
    if(allocation){allocation.disabled=running||(accountMode==='live'&&!w);allocation.max=w&&planCount()>0?String(Math.floor(Math.max(0,Math.min(w.balance,w.equity,w.freeMargin))*100/planCount())/100):'';allocation.setCustomValidity(w&&!valid?'Allocation exceeds available funds or is invalid':'');}
    put('broker-allocation-summary',running?'Active paper allocation · no broker funds reserved':valid?usdSession(per)+' × '+planCount()+' = '+usdSession(n)+' · '+tr('virtual'):w?'Enter an allocation within available funds.':accountMode==='demo'?'Paper test uses separate virtual USD capital.':'Connect a wallet to preview a broker allocation.');
    accountModes.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.accountMode===accountMode)));
    brokerModes.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.brokerMode===brokerMode)));
    const risk=Number(brokerStrategy?.selectedOptions[0]?.dataset.risk);
    if(brokerStrategy){brokerStrategy.disabled=running;brokerStrategy.multiple=false;brokerStrategy.size=1;}
    brokerModes.forEach(b=>b.disabled=running);
    put('broker-risk-summary',brokerMode==='gold_basket'?tr('Five experimental strategies · 0.25% risk each'):brokerMode==='auto'?(planCount()?'Auto selection · paper strategies':tr('No eligible Auto strategy')):valid&&risk>0&&Number.isFinite(risk)?tr('Risk per trade')+' '+risk+'% · '+fmt(per*risk/100)+' '+tr('of session allocation'):'Risk per trade —');
    const demoAction=document.getElementById('demo-session-action'),liveAction=document.getElementById('live-session-action');if(demoAction)demoAction.hidden=accountMode==='live'&&!demoAction.querySelector('.stop-demo');if(liveAction)liveAction.hidden=accountMode!=='live';
    const testButton=document.getElementById('open-paper-test');if(testButton)testButton.disabled=!activeWallet?.feed_ready||!connected||accountMode!=='demo'||!document.getElementById('portfolio-start-form')||!valid;
    const portfolioForm=document.getElementById('portfolio-start-form');if(portfolioForm){const submit=portfolioForm.querySelector('button[type="submit"]');if(submit)submit.disabled=accountMode!=='demo'||!activeWallet?.feed_ready||!connected;}
    const paper=document.getElementById('paper-session-panel');if(paper)paper.hidden=true;window.dispatchEvent(new Event('treasury:wallet'));
  }
  function filterWallets(preferred){if(!walletSelect)return;const available=[...walletSelect.options].filter(o=>o.value&&o.dataset.environment===accountMode);for(const o of walletSelect.options){const show=!o.value||o.dataset.environment===accountMode;o.hidden=!show;o.disabled=!show;}walletSelect.value=available.some(o=>o.value===preferred)?preferred:available[0]?.value||'';walletView();}
  accountModes.forEach(b=>b.addEventListener('click',()=>{userSelectedWallet=true;accountMode=b.dataset.accountMode;filterWallets(walletSelect?.value);}));
  walletSelect?.addEventListener('change',()=>{userSelectedWallet=true;const opt=walletSelect.selectedOptions[0];if(opt?.dataset.environment)accountMode=opt.dataset.environment;walletView();});
  allocation?.addEventListener('input',walletView);
  brokerStrategy?.addEventListener('change',()=>{brokerMode='manual';walletView();});
  brokerModes.forEach(b=>b.addEventListener('click',()=>{brokerMode=brokerMode===b.dataset.brokerMode?'manual':b.dataset.brokerMode;if(brokerMode!=='manual'&&brokerStrategy)brokerStrategy.value='';walletView();}));
  function updateWallets(rows){
    accounts=rows;const prev=walletSelect?.value;
    const paired=pendingDevice?accounts.find(a=>a.device_id===pendingDevice&&a.wallet&&a.state==='connected'):null;
    const prior=accounts.find(a=>a.id===prev);
    const preferred=paired||(!userSelectedWallet?accounts.find(a=>a.wallet&&a.state==='connected'):null)||prior;
    if(preferred&&(!userSelectedWallet||paired))accountMode=preferred.environment;
    if(walletSelect){const existing=[...walletSelect.options].map(o=>o.value+'|'+o.textContent).join('~');const labels=accounts.map(a=>a.id+'|'+a.environment.toUpperCase()+' · '+a.account_suffix).join('~');if(existing!=='|Select wallet'+(labels?'~'+labels:'')){walletSelect.replaceChildren(new Option('Select wallet',''));for(const a of accounts){const o=new Option(a.environment.toUpperCase()+' · '+a.account_suffix,a.id);o.dataset.environment=a.environment;walletSelect.add(o);}}filterWallets(preferred?.id||prev);}
    if(paired){pendingDevice=null;document.getElementById('device-pair-result')?.replaceChildren();localized(document.getElementById('wizard-wait'),'Paired successfully. Wallet synchronization is automatic.');}
  }
  document.querySelectorAll('[data-trades-tab]').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('[data-trades-tab]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));document.querySelectorAll('[data-trades-panel]').forEach(x=>x.hidden=x.dataset.tradesPanel!==b.dataset.tradesTab);}));
  const usdSession=n=>typeof n==='number'&&Number.isFinite(n)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n):'—';
  const signedUsd=n=>typeof n==='number'&&Number.isFinite(n)?(n>0?'+':n<0?'−':'')+usdSession(Math.abs(n)):'—';
  function pnlDisplay(id,n){put(id,signedUsd(n));const el=document.getElementById(id);el?.classList.toggle('negative',n<0);el?.classList.toggle('positive',n>0);}
  const compactPrice=n=>typeof n==='number'&&Number.isFinite(n)?n.toFixed(2):'—';
  function tradeRows(id,rows,closed,preserved=null){
    const root=typeof id==='string'?document.getElementById(id):id;if(!root)return;
    const open=preserved||new Set([...root.querySelectorAll('details[open]')].map(x=>x.dataset.tradeKey)),scroll=root.scrollTop;
    const frag=document.createDocumentFragment();
    if(!rows.length){const p=document.createElement('p');p.className='muted';p.textContent=tr(closed?'No closed paper trades yet.':'No open paper positions.');frag.append(p);}
    else{
      const head=document.createElement('div');head.className='trade-compact-head';
      for(const label of ['Side / oz','Entry',closed?'Exit':'Mark','P&L USD']){const cell=document.createElement('span');cell.textContent=tr(label);head.append(cell);}frag.append(head);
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
      for(const [label,value] of fields){const line=document.createElement('div');const key=document.createElement('small'),val=document.createElement('span');key.textContent=tr(label);val.textContent=['Mark basis','Reason','Direction'].includes(label)?tr(value):value;line.append(key,val);more.append(line);}
      detail.append(row,more);frag.append(detail);
    }
    root.replaceChildren(frag);root.scrollTop=scroll;
  }
  let clockSession=null;
  function durationView(){
    const start=Date.parse(clockSession?.startedAt||''),end=clockSession?.stoppedAt?Date.parse(clockSession.stoppedAt):Date.now();
    if(!Number.isFinite(start)||!Number.isFinite(end)){put('session-duration','—');return;}
    const seconds=Math.max(0,Math.floor((end-start)/1000)),d=Math.floor(seconds/86400),h=Math.floor(seconds/3600)%24,m=Math.floor(seconds/60)%60,sec=seconds%60;
    put('session-duration',(d?d+'d ':'')+[h,m,sec].map(n=>String(n).padStart(2,'0')).join(':'));
  }
  setInterval(durationView,1000);
  function equityCounter(s){
    clockSession=s;durationView();
    put('top-session-total',s?usdSession(s.equity)+' / '+usdSession(s.capital):'—');
    put('desk-equity-now',usdSession(s?.equity));put('desk-equity-allocated',usdSession(s?.capital));
    const n=s?.pnl;
    for(const id of ['desk-equity-now','desk-growth','desk-session-pnl','top-session-total']){
      const e=document.getElementById(id);e?.classList.toggle('positive',n>0);e?.classList.toggle('negative',n<0);
    }
    put('desk-growth',s?.capital>0?(n>0?'+':'')+(100*n/s.capital).toFixed(2)+'%':'—');
    put('desk-session-pnl',signedUsd(n));
  }
  function groupedTradeRows(id,s,history,closed){
    const root=document.getElementById(id);if(!root)return;
    const prior=new Map([...root.querySelectorAll('details[data-group-key]')].map(x=>[x.dataset.groupKey,x.open]));
    const tradeOpen=new Set([...root.querySelectorAll('details[data-trade-key][open]')].map(x=>x.dataset.tradeKey));
    const scroll=root.scrollTop,frag=document.createDocumentFragment();
    const rows=closed?s.trades||[]:s.positions||[];
    let groups=s.groups||[];
    if(!groups.length)groups=[{id:'session',title:tr('Session trades'),capital:s.capital,equity:s.equity,pnl:s.pnl,tradeCount:s.tradeCount,active:s.running,legacy:true}];
    const used=new Set();
    function append(group,items,other=false){
      const key=String(group.id),detail=document.createElement('details');detail.className='strategy-trade-group';detail.dataset.groupKey=key;detail.open=prior.get(key)??(groups.length===1&&!other);
      const summary=document.createElement('summary'),name=document.createElement('div'),label=document.createElement('strong'),meta=document.createElement('small'),money=document.createElement('div'),pnl=document.createElement('strong'),ratio=document.createElement('small');
      label.textContent=(group.rotating?tr('Slot')+' '+group.slot+' · ':'')+(group.title||tr('Strategy'));
      meta.textContent=other?items.length+' '+tr('Closed'):group.halted?tr('Risk halted'):group.warmup&&!group.warmup.ready?tr('Warm-up')+' H4 '+group.warmup.h4+'/50':(group.active&&s.running?tr('Active'):tr('Paused'))+' · '+items.length+' '+tr(closed?'Closed':'Open');
      pnl.textContent=signedUsd(group.pnl);pnl.className=group.pnl>0?'positive':group.pnl<0?'negative':'';
      ratio.className=group.pnl>0?'positive':group.pnl<0?'negative':'';ratio.textContent=Number.isFinite(group.equity)&&group.capital>0?usdSession(group.equity)+' / '+usdSession(group.capital)+' · '+(group.pnl>0?'+':'')+(100*group.pnl/group.capital).toFixed(2)+'%':'';
      if(group.rotating)ratio.title=tr('Slot totals include previous rotations');
      name.append(label,meta);money.className='strategy-group-money';money.append(pnl,ratio);summary.append(name,money);
      const body=document.createElement('div');body.className='group-trades';tradeRows(body,items,closed,tradeOpen);detail.append(summary,body);frag.append(detail);
    }
    for(const g of groups){
      const items=rows.filter((t,i)=>{const match=g.legacy||t.strategy_id===g.strategyId&&(t.revision==null||g.revision==null||Number(t.revision)===Number(g.revision));if(match)used.add(i);return match;});
      append(g,items);
    }
    const leftover=rows.filter((_,i)=>!used.has(i));if(leftover.length)append({id:'unassigned',title:tr('Earlier strategy trades')},leftover,true);
    const old=closed?(history||[]).filter(t=>t.sessionId&&t.sessionId!==s.id):[];
    if(old.length)append({id:'history',title:tr('Other sessions')},old,true);
    root.replaceChildren(frag);root.scrollTop=scroll;
  }
  function sessionView(s,history){
    const current=s;
    if(current?.running){
      put('desk-session-status',current.stopRequested?'Stop requested · awaiting a fresh quote':current.lastTick&&Date.now()-current.lastTick<60000?'Running · paper':'Waiting for fresh market data');
      put('desk-session-legs',current.positions.length+' '+tr('open')+' · '+current.tradeCount+' '+tr('closed'));
    }
    if(!s?.running||s.stoppedAt||s.connectionId!==walletSelect?.value)s=null;
    if(!s){
      equityCounter(null);
      window.dispatchEvent(new CustomEvent('treasury:session',{detail:null}));
      for(const id of ['session-top-pnl','session-realized','session-unrealized'])pnlDisplay(id,0);for(const id of ['session-capital','session-equity'])put(id,usdSession(0));
      put('session-pnl-percent','0.00%');put('session-closed-count','0');put('session-open-count','0');put('session-trades-status','No paper session yet');
      tradeRows('session-open-trades',[],false);tradeRows('session-closed-trades',[],true);return;
    }
    equityCounter(s);
    pnlDisplay('session-top-pnl',s.pnl);pnlDisplay('session-realized',s.realized);pnlDisplay('session-unrealized',s.unrealized);
    const fresh=s.lastTick&&Date.now()-s.lastTick<60000;
    put('session-pnl-percent',(s.capital>0?(s.pnl>0?'+':'')+(100*s.pnl/s.capital).toFixed(2)+'%':'—')+(s.running&&!fresh?' · '+tr('stale'):''));
    put('session-capital',usdSession(s.capital));put('session-equity',usdSession(s.equity));
    if(s.running){put('planned-session-total',usdSession(s.capital));put('desk-allocated',usdSession(s.capital));put('desk-allocation-status','Active paper capital');}
    put('session-closed-count',String(s.tradeCount));put('session-open-count',String(s.positions.length));
    put('session-trades-status',s.running?(s.stopRequested?'Stopping · waiting for fresh quote':fresh?'Paper · live feed':'Paper · stale marks'):'Last paper session · stopped');
    groupedTradeRows('session-open-trades',s,history,false);groupedTradeRows('session-closed-trades',s,history,true);
    window.dispatchEvent(new CustomEvent('treasury:session',{detail:s}));
  }
  window.addEventListener('treasury:language',()=>{walletView();void pollWallet();});
  async function pollWallet(){if(walletPollBusy)return;walletPollBusy=true;try{const r=await fetch('/api/gold/device?'+new URLSearchParams({wallet:walletSelect?.value||''}),{cache:'no-store',credentials:'same-origin'});if(!r.ok)throw new Error('Wallet unavailable');const j=await r.json();if(!j.ok||!Array.isArray(j.accounts))throw new Error('Invalid wallet response');updateWallets(j.accounts);sessionView(j.session,j.historyWallet===walletSelect?.value?j.history:[]);}catch{accounts=accounts.map(a=>({...a,wallet:null,state:'disconnected'}));walletView();put('mt5-wallet-state','Wallet sync unavailable · retrying');put('session-trades-status','Session sync unavailable · last confirmed values');put('session-pnl-percent','Sync unavailable');}finally{walletPollBusy=false;}}
  setInterval(pollWallet,2500);pollWallet();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)pollWallet();});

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
      if(accountMode!=='demo'||!activeWallet?.feed_ready||!activeWallet?.wallet){e.preventDefault();count.textContent=tr('Waiting for connected demo wallet and XAUUSD feed.');return;}
      portfolio.querySelector('[name="wallet_id"]').value=activeWallet.id;
      const n=checks.filter(x=>x.checked).length;
      const isAuto=modes.some(x=>x.checked&&x.value==='auto');
      if(portfolio.querySelector('[name="gold_basket"]').value!=='1'&&!portfolio.querySelector('[name="gold_candidate"]').value&&(!n||(!isAuto&&n>5))){e.preventDefault();count.textContent=tr('Select 1–5 strategies in Manual, or at least one in Auto.');}
    });
    update();
  }
  const variableJSON=document.querySelector('textarea[name="customVariables"]');
  if(variableJSON){
    let initial=[];try{initial=JSON.parse(variableJSON.value||'[]')}catch{}
    if(!Array.isArray(initial))initial=[];
    const container=document.createElement('div');container.className='variable-builder';
    const title=document.createElement('div');title.className='eyebrow';title.textContent=tr('CUSTOM RESEARCH VARIABLES');
    const rows=document.createElement('div');rows.className='variable-rows';
    const add=document.createElement('button');add.type='button';add.textContent=tr('+ Add variable');add.className='add-variable';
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
      const link=fd.get('strategy_link');
      const payload={action:'save_chart_note',t:Date.parse(fd.get('tick_at')),price:Number(fd.get('price')),
        kind:fd.get('kind'),note:fd.get('note'),link:link?JSON.parse(link):null};
      button.disabled=true;status.textContent=tr('Saving…');
      try{
        const response=await fetch('/api/gold/arena',{method:'POST',credentials:'same-origin',
          headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
        const saved=await response.json();
        if(!response.ok||!saved.ok)throw new Error(saved.error||'Save failed');
        window.dispatchEvent(new CustomEvent('treasury:annotation',{detail:saved.annotation}));
        noteForm.elements.note.value='';
        document.getElementById('chart-note-dialog')?.close();
        button.disabled=false;
      }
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
      if(!file||!prompt){status.textContent=tr('Select an image and enter a prompt.');return;}
      if(file.size>2097152||file.size<32||!['image/png','image/jpeg'].includes(file.type)){
        status.textContent=tr('Use a PNG or JPEG smaller than 2 MiB.');return;
      }
      button.disabled=true;status.textContent=tr('Uploading securely…');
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
    b.textContent=tr('Copied — review and save a new revision');
    document.getElementById('strategy-lab')?.scrollIntoView({behavior:'smooth'});
  }));

  const promptForm=document.getElementById('prompt-form');
  if(promptForm){
    promptForm.addEventListener('submit',async event=>{
      event.preventDefault();
      const status=document.getElementById('prompt-status');
      const button=promptForm.querySelector('[type="submit"]');
      const prompt=String(promptForm.querySelector('#bot-instructions')?.value||'').trim();
      if(!prompt){status.textContent=tr('Describe your bot first.');return;}
      button.disabled=true;status.textContent=tr('Compiling supported rules…');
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