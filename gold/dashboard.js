export function renderDashboard({strategies=[],sessions=[],quote=null,ticks=[],selected=null,editor='',error='',notice=''}={}) {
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
  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0e1215"><title>Treasury / Gold Desk</title><link rel="stylesheet" href="/treasury-dashboard.css"></head><body>
  <div class="app">
  <header class="topbar"><div class="brand"><span class="monogram">S/C</span><span><strong>TREASURY</strong><small>GOLD INTELLIGENCE DESK</small></span></div>
  <div class="top-market"><span class="kicker">XAU / USD</span><strong>${quote?cash(mid):'—'}</strong>${statusLine}</div>
  <div class="top-actions"><span class="mode-pill">● DEMO</span><button type="button" class="wallet-button" disabled title="Wallet connection is not implemented. No live trading is available.">Wallet · Non collegato</button><form method="post" action="/api/auth/logout"><button class="logout">Esci</button></form></div></header>
  ${notice?`<div class="global-notice">${esc(notice)}</div>`:''}<main class="dashboard">
   <aside class="sidebar left"><div class="section-header"><div><small class="eyebrow">STRATEGY INTELLIGENCE</small><h2>Strategie</h2></div><a class="small-action" href="/?strategy=new#strategy-lab">+ Nuova</a></div>
   <div class="sidebar-highlight"><small>BEST VALIDATED STRATEGY</small><strong>${esc(ranked.find(r=>r.eligible)?.s.title||'Nessuna ancora validata')}</strong><p>${ranked.some(r=>r.eligible)?'Score basato sulle sessioni demo concluse.':'Servono almeno 10 operazioni chiuse per ogni strategia e una sessione conclusa per calcolare uno score.'}</p></div>
   <div class="sidebar-list"><small class="eyebrow">RANKING / REVISIONI</small>${scoreList||'<p class="empty">Nessuna strategia salvata. Il preset demo è disponibile nello Strategy Lab.</p>'}</div>
   <div class="sidebar-foot"><small>METODO DI VALUTAZIONE</small><p>Score: rendimento, win rate e drawdown; disponibile solo con almeno 10 trade chiusi. Non è una raccomandazione d’investimento.</p></div>
   </aside>
   <section class="center"><div class="chart-card"><div class="chart-head"><div><small class="eyebrow">PRECIOUS METALS / MARKET MONITOR</small><h1>Gold <span>XAU/USD</span></h1></div><div class="quote-top"><strong>${cash(mid)}</strong><small>${quote?`Bid ${cash(quote.bid)} · Ask ${cash(quote.ask)}`:'Nessuna quotazione disponibile'}</small></div></div>
    <div class="chart-toolbar"><div class="timeframes" role="group" aria-label="Timeframe"><button data-timeframe="1" class="active" type="button">1m</button><button data-timeframe="5" type="button">5m</button><button data-timeframe="15" type="button">15m</button><button data-timeframe="60" type="button">1h</button></div><span class="legend"><i class="line-gold"></i> Mid <i class="line-blue"></i> MA fast <i class="line-violet"></i> MA slow</span></div>
    <div class="chart-wrap"><canvas id="gold-chart" role="img" aria-label="Grafico storico XAU USD basato sulle quotazioni realmente acquisite"></canvas><div id="chart-empty" class="chart-empty" hidden><strong>Storico quotazioni non ancora disponibile</strong><p>Il grafico apparirà quando il worker MT5 invierà tick reali al database Treasury.</p></div></div>
    <div class="chart-meta"><span>QUOTE SOURCE <b>MT5 WORKER</b></span><span>LAST TICK <b>${quote?.tick_at?esc(new Date(quote.tick_at).toISOString().replace('T',' ').slice(0,19))+' UTC':'—'}</b></span><span>STATUS <b>${stale?'OFFLINE / STALE':'LIVE FEED'}</b></span></div>
   </div>
   <div class="metrics"><div><small>DEMO EQUITY</small><strong>${cash(current?.equity)}</strong></div><div><small>REALIZED P&L</small><strong>${cash(current?.realized)}</strong></div><div><small>CLOSED TRADES</small><strong>${Number(current?.tradeCount||0)}</strong></div><div><small>POSITION</small><strong>${esc(current?.position?.side?.toUpperCase()||'FLAT')}</strong></div></div>
   <div id="strategy-lab" class="lab"><div class="lab-head"><div><small class="eyebrow">RESEARCH / PARAMETERS / REVISION CONTROL</small><h2>Strategy Lab</h2></div><span class="muted">${selected?'Revisione '+esc(selected.revision):'Preset iniziale: MA crossover'}</span></div>
   <div class="lab-tabs"><button type="button" data-panel="overview" class="active">Overview</button><button type="button" data-panel="editor">Rules & Tuning</button><button type="button" data-panel="history">Revisioni</button></div>
   <div data-panel-content="overview"><h3>${esc(selected?.title||'MA Crossover · Preset demo')}</h3><p>${esc(selected?.thesis||'Una base sperimentale per osservare crossover tra medie mobili su XAU/USD. Non è una strategia validata né un segnale operativo.')}</p><div class="overview-grid"><div><small>ENTRY</small><p>${esc(selected?.entry_rules||'Incrocio MA veloce/lenta su candela conclusa.')}</p></div><div><small>EXIT</small><p>${esc(selected?.exit_rules||'Stop, target, reversal o drawdown massimo.')}</p></div></div><button type="button" class="small-action" data-open-editor>Modifica parametri →</button></div>
   <div data-panel-content="editor" hidden>${editor||'<p class="empty">Editor non disponibile finché la connessione al database non viene ripristinata.</p>'}</div>
   <div data-panel-content="history" hidden><p class="muted">Le revisioni sono disponibili nel pannello Rules & Tuning, in fondo all’editor.</p><button type="button" data-open-editor>Apri editor revisioni</button></div>
   </div></section>
   <aside class="sidebar right"><div class="section-header"><div><small class="eyebrow">EXECUTION ENVIRONMENT</small><h2>Control Panel</h2></div></div>
   <div class="mode-box"><small>EXECUTION MODE</small><div class="mode-switch"><span class="active">Demo</span><span title="Live execution is not available">Live · Bloccato</span></div><p>Trading simulato. Nessuna operazione reale viene inviata al broker o al wallet.</p></div>
   <div class="right-section"><small class="eyebrow">WALLET / BROKER</small><strong>Non collegato</strong><p>La connessione wallet e l’esecuzione live non sono ancora implementate.</p><button type="button" disabled class="outline full">Connect wallet · Coming later</button></div>
   <div class="right-section"><small class="eyebrow">PAPER SESSION</small><strong>${active?esc(active.title):'Nessuna sessione attiva'}</strong><p>${active?`Capitale virtuale: ${cash(active.capital_usd)}`:'Seleziona una strategia salvata per avviare il paper trading.'}</p>
   ${active?`<form method="post" action="/api/gold/actions"><input type="hidden" name="action" value="stop"><input type="hidden" name="demo" value="${esc(active.id)}"><button class="full" type="submit">Termina demo</button></form>`:selected?`<form method="post" action="/api/gold/actions"><input type="hidden" name="action" value="start"><input type="hidden" name="id" value="${esc(selected.strategy_id)}"><input type="hidden" name="revision" value="${esc(selected.revision)}"><label>Capitale virtuale USD<input type="number" name="capital" min="0.01" step="0.01" value="10000" required></label><button class="full" type="submit">Avvia demo</button></form>`:'<a href="/?strategy=new#strategy-lab" class="full button-like">Configura prima strategia</a>'}</div>
   <div class="right-section"><small class="eyebrow">SYSTEM HEALTH</small><div class="health-row"><span>Identity</span><b>Authenticated</b></div><div class="health-row"><span>Database</span><b>${error?'Unavailable':'Connected'}</b></div><div class="health-row"><span>Quote feed</span><b>${stale?'Offline / stale':'Fresh'}</b></div><div class="health-row"><span>Execution</span><b>Paper only</b></div>${error?`<div class="error-box">${esc(error)}</div>`:''}</div>
   <div class="right-section"><small class="eyebrow">RISK LIMITS</small><div class="health-row"><span>Risk per trade</span><b>${esc(selected?.settings?.riskPct??0.5)}%</b></div><div class="health-row"><span>Max drawdown</span><b>${esc(selected?.settings?.maxDrawdownPct??3)}%</b></div><div class="health-row"><span>Max spread</span><b>${esc(selected?.settings?.maxSpreadUsd??0.5)} USD</b></div></div>
   </aside>
  </main><footer>© SUEZ CANAL · TREASURY RESEARCH WORKSPACE <span>Experimental software · demo mode only</span></footer></div>
  <script type="application/json" id="chart-dataset">${chartJson}</script><script defer src="/treasury-dashboard.js"></script><script defer src="/treasury-upload.js"></script></body></html>`;
}
