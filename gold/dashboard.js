export function renderDashboard({strategies=[],sessions=[],quote=null,ticks=[],selected=null,editor='',notes=[],error='',notice=''}={}) {
  const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const cash = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(Number(v)) : '—';
  const pct = v => Number.isFinite(v) ? `${v.toFixed(2)}%` : '—';
  const ranked = strategies.map(s=>{
    const attempts=sessions.filter(x=>x.strategy_id===s.strategy_id && x.revision===s.revision && x.paper_state && x.stopped_at);
    const trades=attempts.flatMap(x=>Array.isArray(x.paper_state?.trades)?x.paper_state.trades:[]);
    const capital=attempts.reduce((a,x)=>a+Number(x.capital_usd||0),0);
    const pnl=attempts.reduce((a,x)=>a+Number(x.paper_state?.realized||0),0);
    const dd=attempts.reduce((a,x)=>Math.max(a,Number(x.paper_state?.peak)>0 ? Math.max(0,100*(Number(x.paper_state.peak)-Number(x.paper_state.equity||0))/Number(x.paper_state.peak)):0),0);
    const wins=trades.filter(t=>Number(t.pnl)>0).length;
    const winrate=trades.length ? 100*wins/trades.length : NaN;
    // Ranking requires at least ten historical completed trades; no fabricated results.
    const eligible=trades.length>=10 && capital>0;
    const roi=capital>0?100*pnl/capital:NaN;
    const score=eligible ? Math.max(0,Math.min(100,50+Math.max(-25,Math.min(25,roi*2))+Math.max(-20,Math.min(20,(winrate-50)*.4))-Math.min(30,dd*2))) : null;
    return {s,eligible,score,pnl,roi,dd,winrate,trades:trades.length};
  }).sort((a,b)=>(b.score??-1)-(a.score??-1));
  const active=sessions.find(x=>!x.stopped_at);
  const current=active?.paper_state;
  const mid=quote ? (Number(quote.bid)+Number(quote.ask))/2 : null;
  const date=quote?.tick_at ? new Date(quote.tick_at).getTime() : NaN;
  const stale=!Number.isFinite(date)||Date.now()-date>60000;
  const modeLabel=stale?'Feed offline':'Feed aggiornato';
  const points=ticks.map(t=>({t:new Date(t.tick_at).getTime(),bid:Number(t.bid),ask:Number(t.ask)})).filter(t=>Number.isFinite(t.t)&&Number.isFinite(t.bid)&&Number.isFinite(t.ask)).sort((a,b)=>a.t-b.t);
  const trades=(current?.trades||[]).map(t=>({t:Number(t.closedAt),type:'exit',price:Number(t.exit)}));
  if(current?.position) trades.push({t:Number(current.position.openedAt),type:'entry',price:Number(current.position.entry)});
  const chartJson=JSON.stringify({points,trades,fast:selected?.settings?.fastPeriod??10,slow:selected?.settings?.slowPeriod??30}).replace(/</g,'\\u003c');
  const scoreList=ranked.map((r,i)=>`<a class="strategy ${selected?.strategy_id===r.s.strategy_id?'selected':''}" href="/?strategy=${encodeURIComponent(r.s.strategy_id)}"><span class="strategy-index">${String(i+1).padStart(2,'0')}</span><span class="strategy-name"><strong>${esc(r.s.title)}</strong><small>Rev ${esc(r.s.revision)} · ${r.trades} trade chiusi</small></span><span class="strategy-score">${r.eligible?Math.round(r.score)+'/100':'N/D'}</span></a>`).join('');
  const statusLine=error?`<span class="status negative">${esc(error)}</span>`:`<span class="status ${stale?'neutral':'positive'}">${modeLabel}</span>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0e1215"><title>Treasury / Gold Desk</title><link rel="stylesheet" href="/treasury-dashboard.css"></head><body>
  <div class="app">
  <header class="topbar"><div class="brand"><span class="monogram">S/C</span><span><strong>TREASURY</strong><small>GOLD INTELLIGENCE DESK</small></span></div>
<nav class="tool-nav" aria-label="Workspace tools">
 <a href="#gold-chart" title="Gold chart"><span class="nav-symbol">◈</span><span data-i18n="chart">Chart</span></a>
 <a href="/?strategy=new#strategy-lab" data-show-editor data-show-editor title="Create strategy"><span class="nav-symbol">＋</span><span data-i18n="newStrategy">New strategy</span></a>
 <a href="#strategy-lab" data-show-editor title="Strategy editor"><span class="nav-symbol">▤</span><span data-i18n="strategies">Strategies</span></a>
 <a href="#research-journal" title="Research journal"><span class="nav-symbol">▣</span><span data-i18n="journal">Data journal</span></a>
 </nav>
  <div class="top-market"><span class="kicker">XAU / USD</span><strong>${quote?cash(mid):'—'}</strong>${statusLine}</div>
  <div class="top-actions"><div class="language-picker" role="group" aria-label="Language"><button type="button" data-lang="en" class="active">EN</button><button type="button" data-lang="aeb" lang="aeb" dir="rtl">تونسي</button></div><span class="mode-pill">● DEMO</span><button type="button" class="wallet-button" disabled title="Wallet connection is not implemented. No live trading is available.">Wallet · Disconnected</button><form method="post" action="/api/auth/logout"><button class="logout" data-i18n="logout">Log out</button></form></div></header>
  ${notice?`<div class="global-notice">${esc(notice)}</div>`:''}<main class="dashboard">
   <aside class="sidebar left"><div class="section-header"><div><small class="eyebrow">STRATEGY INTELLIGENCE</small><h2 data-i18n="strategies">Strategies</h2></div><a class="small-action" href="/?strategy=new#strategy-lab" data-i18n="newStrategy">+ New strategy</a></div>
   <div class="sidebar-highlight"><small data-i18n="bestStrategy">BEST VALIDATED STRATEGY</small><strong>${esc(ranked.find(r=>r.eligible)?.s.title||'Nessuna ancora validata')}</strong><p>${ranked.some(r=>r.eligible)?'Score basato sulle sessioni demo concluse.':'Servono almeno 10 operazioni chiuse per ogni strategia e una sessione conclusa per calcolare uno score.'}</p></div>
   <div class="sidebar-list"><small class="eyebrow">RANKING / REVISIONI</small>${scoreList||'<p class="empty">Nessuna strategia salvata. Il preset demo è disponibile nello Strategy Lab.</p>'}</div>
   <div class="sidebar-foot"><small>METODO DI VALUTAZIONE</small><p>Score: rendimento, win rate e drawdown; disponibile solo con almeno 10 trade chiusi. Non è una raccomandazione d’investimento.</p></div>
   </aside>
   <section class="center"><div class="chart-card"><div class="chart-head"><div><small class="eyebrow">PRECIOUS METALS / MARKET MONITOR</small><h1>Gold <span>XAU/USD</span></h1></div><div class="quote-top"><strong>${cash(mid)}</strong><small>${quote?`Bid ${cash(quote.bid)} · Ask ${cash(quote.ask)}`:'Nessuna quotazione disponibile'}</small></div></div>
    <div class="chart-toolbar"><div class="timeframes" role="group" aria-label="Timeframe"><button data-timeframe="1" class="active" type="button">1m</button><button data-timeframe="5" type="button">5m</button><button data-timeframe="15" type="button">15m</button><button data-timeframe="60" type="button">1h</button></div><span class="legend"><i class="line-gold"></i> Mid <i class="line-blue"></i> MA fast <i class="line-violet"></i> MA slow</span></div>
    <div class="chart-wrap"><canvas id="gold-chart" role="img" aria-label="Grafico storico XAU USD basato sulle quotazioni realmente acquisite"></canvas><div id="chart-empty" class="chart-empty" hidden><strong>Storico quotazioni non ancora disponibile</strong><p>Il grafico apparirà quando il worker MT5 invierà tick reali al database Treasury.</p></div></div>
    <div class="chart-meta"><span>QUOTE SOURCE <b>MT5 WORKER</b></span><span>LAST TICK <b>${quote?.tick_at?esc(new Date(quote.tick_at).toISOString().replace('T',' ').slice(0,19))+' UTC':'—'}</b></span><span>STATUS <b>${stale?'OFFLINE / STALE':'LIVE FEED'}</b></span></div>
   </div>
   <div class="metrics"><div><small>DEMO EQUITY</small><strong>${cash(current?.equity)}</strong></div><div><small>REALIZED P&L</small><strong>${cash(current?.realized)}</strong></div><div><small>CLOSED TRADES</small><strong>${Number(current?.tradeCount||0)}</strong></div><div><small>POSITION</small><strong>${esc(current?.position?.side?.toUpperCase()||'FLAT')}</strong></div></div>
   <div id="strategy-lab" class="lab"><div class="lab-head"><div><small class="eyebrow">RESEARCH / PARAMETERS / REVISION CONTROL</small><h2 data-i18n="strategyLab">Strategy Lab</h2></div><span class="muted">${selected?'Revisione '+esc(selected.revision):'Preset iniziale: MA crossover'}</span></div>
   <div class="lab-tabs"><button type="button" data-panel="overview" class="active">Overview</button><button type="button" data-panel="editor" data-i18n="edit">Edit & Save</button><button type="button" data-panel="history" data-i18n="revisions">Revisions</button></div>
   <div data-panel-content="overview"><h3>${esc(selected?.title||'MA Crossover · Preset demo')}</h3><p>${esc(selected?.thesis||'Una base sperimentale per osservare crossover tra medie mobili su XAU/USD. Non è una strategia validata né un segnale operativo.')}</p><div class="overview-grid"><div><small>ENTRY</small><p>${esc(selected?.entry_rules||'Incrocio MA veloce/lenta su candela conclusa.')}</p></div><div><small>EXIT</small><p>${esc(selected?.exit_rules||'Stop, target, reversal o drawdown massimo.')}</p></div></div><button type="button" class="small-action" data-open-editor data-i18n="edit">Edit & Save</button></div>
   <div data-panel-content="editor" hidden>${editor||'<p class="empty">Editor non disponibile finché la connessione al database non viene ripristinata.</p>'}</div>
   <div data-panel-content="history" hidden><p class="muted">Le revisioni sono disponibili nel pannello Rules & Tuning, in fondo all’editor.</p><button type="button" data-open-editor>Apri editor revisioni</button></div>
   </div>
   <section id="research-journal" class="lab journal-card">
    <div class="lab-head"><div><small class="eyebrow" data-i18n="recordArchive">STRUCTURED DATA / RESEARCH</small><h2 data-i18n="journal">Data journal</h2></div><span class="muted">${notes.length} records</span></div>
    <p class="journal-description" data-i18n="journalDesc">Save field observations, data sources, trade ideas and research notes. Records stay in your private Treasury workspace.</p>
    <form action="/api/gold/actions" method="post" class="journal-form">
     <input type="hidden" name="action" value="save-note">
     <div class="journal-fields"><label><span data-i18n="recordTitle">Title</span><input name="note_title" maxlength="120" required placeholder="e.g. London session volatility" dir="auto"></label>
     <label><span data-i18n="category">Category</span><select name="note_category"><option value="observation" data-i18n="observation">Observation</option><option value="dataset" data-i18n="dataset">Dataset</option><option value="signal" data-i18n="signal">Signal</option><option value="research" data-i18n="research">Research</option></select></label></div>
     <label><span data-i18n="notes">Notes / data</span><textarea name="note_content" maxlength="12000" required rows="5" dir="auto" placeholder="Write details or paste structured observations"></textarea></label>
     <button class="save-record" type="submit"><span aria-hidden="true">▣</span> <span data-i18n="saveRecord">Save record</span></button>
    </form>
    <div class="journal-list"><div class="journal-list-title" data-i18n="savedRecords">SAVED RECORDS</div>
    ${notes.length ? notes.map(n=>`<article class="journal-record"><div class="record-meta"><span>${esc(n.category)}</span><time>${esc(new Date(n.created_at).toISOString().slice(0,16).replace("T"," "))} UTC</time></div><h3 dir="auto">${esc(n.title)}</h3><p dir="auto">${esc(n.content)}</p></article>`).join("") : `<p class="empty" data-i18n="noRecords">No records saved yet.</p>`}
    </div>
   </section>
</section>
   <aside class="sidebar right"><div class="section-header"><div><small class="eyebrow">EXECUTION ENVIRONMENT</small><h2 data-i18n="controlPanel">Control Panel</h2></div></div>
   <div class="mode-box"><small>EXECUTION MODE</small><div class="mode-switch"><span class="active">Demo</span><span title="Live execution is not available">Live · Bloccato</span></div><p>Trading simulato. Nessuna operazione reale viene inviata al broker o al wallet.</p></div>
   <div class="right-section"><small class="eyebrow">WALLET / BROKER</small><strong>Non collegato</strong><p>La connessione wallet e l’esecuzione live non sono ancora implementate.</p><button type="button" disabled class="outline full">Connect wallet · Coming later</button></div>
   <div class="right-section"><small class="eyebrow">PAPER SESSION</small><strong>${active?esc(active.title):'Nessuna sessione attiva'}</strong><p>${active?`Capitale virtuale: ${cash(active.capital_usd)}`:'Seleziona una strategia salvata per avviare il paper trading.'}</p>
   ${active?`<form method="post" action="/api/gold/actions"><input type="hidden" name="action" value="stop"><input type="hidden" name="demo" value="${esc(active.id)}"><button class="full" type="submit" data-i18n="stopDemo">Stop demo</button></form>`:selected?`<form method="post" action="/api/gold/actions"><input type="hidden" name="action" value="start"><input type="hidden" name="id" value="${esc(selected.strategy_id)}"><input type="hidden" name="revision" value="${esc(selected.revision)}"><label>Capitale virtuale USD<input type="number" name="capital" min="0.01" step="0.01" value="10000" required></label><button class="full" type="submit" data-i18n="startDemo">Start demo</button></form>`:'<a href="/?strategy=new#strategy-lab" class="full button-like" data-i18n="newStrategy">Create strategy</a>'}</div>
   <div class="right-section"><small class="eyebrow">SYSTEM HEALTH</small><div class="health-row"><span>Identity</span><b>Authenticated</b></div><div class="health-row"><span>Database</span><b>${error?'Unavailable':'Connected'}</b></div><div class="health-row"><span>Quote feed</span><b>${stale?'Offline / stale':'Fresh'}</b></div><div class="health-row"><span>Execution</span><b>Paper only</b></div>${error?`<div class="error-box">${esc(error)}</div>`:''}</div>
   <div class="right-section"><small class="eyebrow">RISK LIMITS</small><div class="health-row"><span>Risk per trade</span><b>${esc(selected?.settings?.riskPct??0.5)}%</b></div><div class="health-row"><span>Max drawdown</span><b>${esc(selected?.settings?.maxDrawdownPct??3)}%</b></div><div class="health-row"><span>Max spread</span><b>${esc(selected?.settings?.maxSpreadUsd??0.5)} USD</b></div></div>
   </aside>
  </main><footer>© SUEZ CANAL · TREASURY RESEARCH WORKSPACE <span data-i18n="demoOnly">Experimental software · demo mode only</span></footer></div>
  <script type="application/json" id="chart-dataset">${chartJson}</script><script defer src="/treasury-dashboard.js"></script><script defer src="/treasury-locale.js"></script><script defer src="/treasury-upload.js"></script></body></html>`;
}
