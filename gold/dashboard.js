import { renderPortfolio, renderChartAnnotations, renderStrategyAnnotations, renderEvidence } from './workspace.js';
export function renderDashboard({strategies=[],sessions=[],quote=null,ticks=[],selected=null,editor='',notes=[],annotations=[],evidence=[],legs=[],rotations=[],performanceLegs=[],profile={nickname:'republic'},mt5Connections=[],feedSources=[],reference=null,referencePoints=[],headlines={items:[]},error='',notice=''}={}) {
  const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const cash = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(Number(v)) : '—';
  const pct = v => Number.isFinite(v) ? `${v.toFixed(2)}%` : '—';
  const ranked = strategies.map(s=>{
    const completed=performanceLegs.filter(x=>x.strategy_id===s.strategy_id && x.revision===s.revision && x.paper_state && x.stopped_at);
    const attempts=completed.length?completed.map(x=>({paper_state:x.paper_state,capital_usd:x.allocated_usd})):
      sessions.filter(x=>x.strategy_id===s.strategy_id && x.revision===s.revision && x.paper_state && x.stopped_at && x.mode==='single');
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
  const feed=feedSources[0]||null;
  const heartbeatAge=feed?.last_heartbeat_at?Date.now()-new Date(feed.last_heartbeat_at).getTime():Infinity;
  const feedConnected=feed?.state==='connected'&&heartbeatAge<45000;
  const feedState=!feed?'NOT CONNECTED':heartbeatAge>=45000?'OFFLINE':feed?.state==='connected'?'CONNECTED':String(feed.state||'ERROR').toUpperCase();

  const modeLabel=stale?'Feed offline':'Feed current';
  const points=ticks.map(t=>({t:new Date(t.tick_at).getTime(),bid:Number(t.bid),ask:Number(t.ask),bucket:t.bucket?new Date(t.bucket).getTime():undefined,open:t.open_mid==null?undefined:Number(t.open_mid),high:t.high_mid==null?undefined:Number(t.high_mid),low:t.low_mid==null?undefined:Number(t.low_mid),close:t.close_mid==null?undefined:Number(t.close_mid)})).filter(t=>Number.isFinite(t.t)&&Number.isFinite(t.bid)&&Number.isFinite(t.ask)).sort((a,b)=>a.t-b.t);
  const trades=(current?.trades||[]).map(t=>({t:Number(t.closedAt),type:'exit',price:Number(t.exit)}));
  if(current?.position) trades.push({t:Number(current.position.openedAt),type:'entry',price:Number(current.position.entry)});
  for(const position of current?.positions||[])trades.push({t:Number(position.openedAt),type:'entry',price:Number(position.entry)});
  const referenceFresh=Boolean(reference?.fresh);
  const useBroker=Boolean(!stale&&feedConnected);
  const displayPrice=useBroker?mid:referenceFresh?Number(reference.price):null;
  const displayIsReference=!useBroker&&referenceFresh;
  const quoteSourceLabel=useBroker?'BROKER MT5':displayIsReference?'INDICATIVE · Gold API':'NO FRESH PRICE';
  const marketArticles=(headlines?.items||[]).slice(0,10);
  const newsHTML=marketArticles.length ? marketArticles.map(item=>{
    const time=new Date(item.publishedAt);
    return `<a class="news-item" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer" title="${esc(item.source)} · ${esc(item.publishedAt)}"><span class="news-topic">${esc(item.topic)}</span><span class="news-title">${esc(item.title)}</span><span class="news-source">${esc(item.source)}</span><time>${Number.isFinite(time.getTime())?time.toISOString().slice(11,16)+' UTC':''}</time></a>`;
  }).join('') : '<span class="news-empty">Live headlines unavailable · check sources</span>';
  const chartJson=JSON.stringify({points,trades,referencePoints:referenceFresh&&referencePoints.length===0?[{t:Date.parse(reference.updatedAt),price:Number(reference.price)}]:referencePoints,displaySource:useBroker?'broker':displayIsReference?'reference':'none',annotations:annotations.map(a=>({t:new Date(a.tick_at).getTime(),price:Number(a.price),note:a.note,kind:a.kind})),strategyId:selected?.strategy_id||null,revision:selected?.revision||0,fast:selected?.settings?.fastPeriod??10,slow:selected?.settings?.slowPeriod??30}).replace(/</g,'\\u003c');
  const scoreList=ranked.map((r,i)=>`<a class="strategy ${selected?.strategy_id===r.s.strategy_id?'selected':''}" href="/?strategy=${encodeURIComponent(r.s.strategy_id)}"><span class="strategy-index">${String(i+1).padStart(2,'0')}</span><span class="strategy-name"><strong>${esc(r.s.title)}</strong><small>@${esc(r.s.author_nickname||profile.nickname)} · r${esc(r.s.revision)} · ${r.trades} trades</small></span><span class="strategy-score">${r.eligible?Math.round(r.score)+'/100':'N/A'}</span></a>`).join('');
  const statusLine=error?`<span class="status negative">${esc(error)}</span>`:`<span class="status ${stale?'neutral':'positive'}">${modeLabel}</span>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0e1215"><title>Treasury / Gold Desk</title><link rel="stylesheet" href="/treasury-dashboard.css"></head><body>
  <div class="app">
  <header class="topbar"><a class="brand suez-brand" href="/" aria-label="Suez"><img src="/suez-logo.png" alt="Suez"></a>

  <nav class="primary-actions" aria-label="Primary navigation">
  <button type="button" data-nav-workspace="chart" title="Gold market chart"><span aria-hidden="true">◈</span> Chart</button>
  <button type="button" data-nav-workspace="strategy" title="Edit strategies"><span aria-hidden="true">▤</span> Strategy</button>
  <a class="nav-drafts" href="/api/gold/drafts">Drafts</a>
 </nav>
 <div class="top-market account-top"><label for="wallet-select" class="sr-only">Wallet</label><select id="wallet-select" aria-label="Select wallet"><option value="">Select wallet</option>${mt5Connections.filter(c=>c.status!=='revoked').map(c=>`<option value="${esc(c.id)}" data-environment="${esc(c.environment)}">${esc(c.environment.toUpperCase())} · ${esc(c.broker_server)} · ${esc(String(c.account_login).slice(-4))}</option>`).join('')}</select><button id="wallet-connect" type="button" data-nav-target="mt5-connect" class="wallet-status">Not connected</button></div>
  <div class="top-actions"><div class="language-picker" role="group" aria-label="Language"><button type="button" data-lang="en" class="active">EN</button><button type="button" data-lang="aeb" lang="aeb" dir="rtl">تونسي</button></div><span class="mode-pill" title="All simulations are virtual">◉ PAPER MODE</span><span class="user-chip" title="Signed in via Suez Identity">◉ ${esc(profile.nickname)}</span><form method="post" action="/api/auth/logout"><button class="logout" data-i18n="logout">Log out</button></form></div></header>
  <section class="news-strip" aria-label="Potentially market-moving news"><div class="news-label">◉ MARKET NEWS <span id="news-source-status">${headlines?.stale?'DELAYED':'UPDATED'}</span></div><div class="news-scroll" id="market-news-list">${newsHTML}</div><button type="button" id="market-news-refresh" aria-label="Refresh headlines" title="Refresh macro headlines">↻</button></section>
  ${notice?`<div class="global-notice">${esc(notice)}</div>`:''}<main class="dashboard">
   <section class="center" data-workspace-view="chart">
   <nav class="workspace-switch" aria-label="Workspace views">
   <button type="button" class="active" data-workspace="chart" data-i18n="chart">◈ Chart</button>
   <button type="button" data-workspace="strategy" data-i18n="strategyView">▤ Strategy</button>
   </nav>
   <div class="chart-pane"><div class="chart-card"><div class="chart-head"><div><small class="eyebrow">PRECIOUS METALS / MARKET MONITOR</small><h1>Gold <span>XAU/USD</span></h1></div><div class="quote-top"><strong id="gold-chart-price">${cash(displayPrice)}</strong><small id="gold-bid-ask">${useBroker?`Broker bid ${cash(quote.bid)} · ask ${cash(quote.ask)}`:displayIsReference?'Indicative XAU/USD per troy oz · not broker executable':'Price unavailable'}</small></div></div>
    <div class="chart-toolbar"><div class="timeframes" role="group" aria-label="Timeframe"><button data-timeframe="1" type="button">1m</button><button data-timeframe="5" type="button">5m</button><button data-timeframe="15" type="button">15m</button><button data-timeframe="60" class="active" type="button">1h</button><button data-timeframe="240" type="button">4h</button></div><span class="legend"><i class="line-gold"></i> OHLC <i class="line-blue"></i> MA fast <i class="line-violet"></i> MA slow</span></div>
    <div class="chart-wrap"><canvas id="gold-chart" role="img" aria-label="Grafico storico XAU USD basato sulle quotazioni realmente acquisite"></canvas><div id="chart-empty" class="chart-empty" hidden><strong data-i18n="noQuoteHistory">No quote history available</strong><p data-i18n="chartSoon">The chart will populate when MT5 sends real ticks to the Treasury database.</p></div></div>
    <div class="chart-meta"><span>QUOTE SOURCE <b id="gold-source-label">${quoteSourceLabel}</b></span><span>LAST TICK <b id="gold-last-tick">${quote?.tick_at?esc(new Date(quote.tick_at).toISOString().replace('T',' ').slice(0,19))+' UTC':'—'}</b></span><span>STATUS <b id="gold-status-text">${useBroker?'BROKER LIVE':displayIsReference?'REFERENCE ONLY':'OFFLINE / STALE'}</b></span></div>
   </div>
   <div class="metrics"><div><small>DEMO EQUITY</small><strong>${cash(current?.equity)}</strong></div><div><small>REALIZED P&L</small><strong>${cash(current?.realized)}</strong></div><div><small>CLOSED TRADES</small><strong>${Number(current?.tradeCount||0)}</strong></div><div><small>POSITION</small><strong>${esc(current?.positions?.length ? current.positions.length+' OPEN' : current?.position?.side?.toUpperCase()||'FLAT')}</strong></div></div>
   <div class="annotation-panel">${renderChartAnnotations({selected,annotations})}</div></div>
   <div class="strategy-pane"><div class="strategy-picker"><label>Strategy <select id="editor-strategy-select"><option value="">Select strategy</option>${ranked.map(r=>`<option value="${esc(r.s.strategy_id)}" ${selected?.strategy_id===r.s.strategy_id?'selected':''}>${esc(r.s.title)} · r${esc(r.s.revision)}</option>`).join('')}</select></label><a class="small-action" href="/?strategy=new#strategy-lab" data-show-editor data-i18n="newStrategy">+ New strategy</a><a class="small-action" href="/api/gold/drafts">Draft library</a><span class="muted">${ranked.some(r=>r.eligible)?'Completed demo results':'Not validated yet · scoring requires 10 closed trades'}</span></div>
   <div class="prompt-composer" id="bot-prompt">
     <div class="prompt-title"><span class="eyebrow">◈ BOT BUILDER</span><span class="muted">Text → validated rules → save</span></div>
     <form id="prompt-form"><label class="sr-only" for="bot-instructions">Bot instructions</label>
     <textarea id="bot-instructions" maxlength="5000" rows="3" placeholder="Example: XAUUSD timeframe 5, fast MA 10, slow MA 30, risk 0.5, stop loss 5, take profit 10, entry at 09:00 UTC" dir="auto"></textarea>
     <div class="prompt-actions"><span role="status" id="prompt-status">Describe the strategy. Supported parameters will populate the editor for review.</span>
     <button type="submit" class="prompt-run">✦ Build rules</button></div></form>
   </div>
      <div id="strategy-lab" class="lab"><div class="lab-head"><div><small class="eyebrow">RESEARCH / PARAMETERS / REVISION CONTROL</small><h2 data-i18n="strategyLab">Strategy Lab</h2></div><span class="muted">${selected?'Revision '+esc(selected.revision):'Starter preset: MA crossover'}</span></div>
   <div class="lab-tabs"><button type="button" data-panel="overview" class="active" data-i18n="overview">Overview</button><button type="button" data-panel="editor" data-i18n="edit">Edit & Save</button><button type="button" data-panel="history" data-i18n="revisions">Revisions</button></div>
   <div data-panel-content="overview"><h3>${esc(selected?.title||'MA Crossover · Preset demo')}</h3><p>${esc(selected?.thesis||'Experimental moving-average crossover for XAU/USD. This is not a validated strategy or a trading signal.')}</p><div class="overview-grid"><div><small>ENTRY</small><p>${esc(selected?.entry_rules||'Fast/slow MA crossover after a completed candle.')}</p></div><div><small>EXIT</small><p>${esc(selected?.exit_rules||'Stop, target, reversal or maximum drawdown.')}</p></div></div><button type="button" class="small-action" data-open-editor data-i18n="edit">Edit & Save</button></div>
   <div data-panel-content="editor" hidden>${editor||'<p class="empty">Editor non disponibile finché la connessione al database non viene ripristinata.</p>'}</div>
   <div data-panel-content="history" hidden><p class="muted">Revisions are available inside Edit & save, below the editor.</p><button type="button" data-open-editor>Open revision editor</button></div>
   </div>
   ${renderStrategyAnnotations({annotations})}
   ${renderEvidence({selected,evidence})}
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
</div></section>
   <aside class="sidebar right"><div class="section-header"><h2>Control panel</h2></div>
   <div class="compact-switch" role="group" aria-label="Account environment"><button type="button" data-account-mode="demo" aria-pressed="true">Demo</button><button type="button" data-account-mode="live" aria-pressed="false">Live</button></div>
   <section class="portfolio-controls compact-wallet" id="mt5-wallet"><small class="eyebrow">BROKER BALANCE</small><h2 id="mt5-wallet-balance">—</h2><p id="mt5-wallet-state" role="status">Select a paired wallet</p><div class="wallet-mini"><div><small>Equity</small><b id="mt5-wallet-equity">—</b></div><div><small>Free margin</small><b id="mt5-wallet-freeMargin">—</b></div><div><small>Floating P&amp;L</small><b id="mt5-wallet-profit">—</b></div><div><small>Positions</small><b id="mt5-wallet-positions">—</b></div></div></section>
   <div id="broker-session-plan" class="portfolio-controls"><div class="compact-switch" role="group" aria-label="Strategy selection mode"><button type="button" data-broker-mode="manual" aria-pressed="true">Manual</button><button type="button" data-broker-mode="auto" aria-pressed="false">Auto</button></div><label class="portfolio-capital">Strategy<select id="broker-strategy"><option value="">Select strategy</option>${strategies.map(s=>`<option value="${esc(s.strategy_id+':'+s.revision)}" data-risk="${esc(s.settings?.riskPct??'')}" ${s.strategy_id===selected?.strategy_id?'selected':''}>${esc(s.title)} · r${esc(s.revision)}</option>`).join('')}</select></label><label class="portfolio-capital">Broker session allocation <span id="broker-currency">(account currency)</span><input id="broker-allocation" type="number" min="1" step="0.01" value="200"></label><p class="muted" id="broker-allocation-summary">Budget preview only · no broker execution.</p><p class="muted" id="broker-risk-summary">Risk per trade —</p><button class="full" disabled>Start MT5 bot</button></div>
   <details id="paper-session-panel" ${active?'open':''}><summary class="paper-summary">Paper simulator · separate virtual account</summary>${renderPortfolio({strategies,selected,active,legs,rotations})}</details>
   <section class="mt5-gateway" id="mt5-connect">
     <details class="mt5-connect-details">
       <summary><span><span class="eyebrow">BROKER CONNECTION</span><strong>⌁ MetaTrader 5</strong></span><span class="muted">${mt5Connections.some(x=>x.status==='verified_readonly')?'Verified · Read-only':mt5Connections.length?'Pairing pending':'Not connected'}</span></summary>
       <div class="mt5-connect-body">
        <div class="mt5-source-tabs" role="group" aria-label="MetaTrader installation">
         <button type="button" data-mt5-path="existing" class="active" aria-pressed="true">Already using MT5</button>
         <button type="button" data-mt5-path="new" aria-pressed="false">Install MT5</button>
         <button type="button" data-mt5-path="server" aria-pressed="false">Always-on server</button>
        </div>
        <section class="mt5-path" data-mt5-content="existing">
          <p><strong>Use your existing MetaTrader 5 account.</strong> Keep the desktop terminal open and signed in. Treasury reads market data through a companion process on your own machine.</p>
          <div class="mt5-steps"><span>01</span><div><b>Open MetaTrader 5</b><small>Confirm the account is online and your broker's gold symbol has fresh prices (e.g. XAUUSD or XAUUSDm).</small></div></div>
          <div class="mt5-steps"><span>02</span><div><b>Pair your account below</b><small>Enter the broker's server name and account number only. Never enter your broker password or wallet seed here.</small></div></div>
          <div class="mt5-steps"><span>03</span><div><b>Start the Treasury companion on Windows</b><small>It runs locally alongside MT5. The desktop terminal must remain open for streaming.</small>
          <a href="https://github.com/suezcanalxyz/treasury/blob/master/gold/mt5_feed_worker.py" target="_blank" rel="noopener noreferrer" class="mt5-resource-link">View companion script</a></div></div>
        </section>
        <section class="mt5-path" data-mt5-content="new" hidden>
          <p>Install the official <strong>MetaTrader 5 desktop terminal</strong>, sign in using your broker's account and return to <b>Already using MT5</b> to pair it.</p>
          <a class="mt5-resource-link" href="https://www.metatrader5.com/en/download" target="_blank" rel="noopener noreferrer">Official MT5 download</a>
        </section>
        <section class="mt5-path" data-mt5-content="server" hidden>
          <p><strong>Optional:</strong> use a dedicated Windows computer or VPS with MetaTrader 5 running continuously. It uses the same pairing process as your local installation. No VPS is required to start.</p>
          <p class="muted">The website itself runs on Vercel, but MT5's terminal integration requires a continuously running companion, locally or on your chosen host.</p>
        </section>
        <form method="post" action="/api/gold/actions" class="broker-form" id="mt5-pair-form">
         <input type="hidden" name="action" value="register-mt5">
         <div class="mt5-form-grid">
          <label>Broker server<input name="broker_server" placeholder="e.g. Broker-Demo" maxlength="128" autocomplete="off" required></label>
          <label>Account number<input name="account_login" inputmode="numeric" pattern="[0-9]{4,20}" maxlength="20" placeholder="MT5 login" required></label>
         </div>
         <label>Account environment<select name="account_environment"><option value="demo">Broker Demo</option><option value="live">Existing Live account · read-only pairing</option></select></label>
         <button type="submit" class="full">Generate pairing request</button>
        </form>
        <p class="muted">This registers a connection request, not a completed login. Treasury verifies your MT5 installation only after the companion proves which account is signed in. Real order execution is disabled.</p>
        ${mt5Connections.map(c=>`<div class="mt5-account">
          <div class="mt5-account-top"><strong>${esc(c.account_login)} · ${esc(c.broker_server)}</strong><span>${esc(c.status)}</span></div>
          <small>${esc(c.environment)} · Read-only</small>
          <div class="mt5-pair-values"><label>Connection ID<code>${esc(c.id)}</code></label><label>One-time pairing challenge<code>${esc(c.challenge_nonce)}</code></label></div>
          <small>Expires ${esc(new Date(c.challenge_expires_at).toISOString().slice(0,16))} UTC</small>
          <p class="muted">To finish pairing, the companion also needs server-side feed authorization, which Treasury's operator must configure. Neither of these identifiers is a broker password.</p>
         </div>`).join('')}
       </div>
     </details>
   </section>
   <details class="right-section"><summary class="eyebrow">SYSTEM HEALTH</summary><div class="health-row"><span>Identity</span><b>Authenticated</b></div><div class="health-row"><span>Database</span><b>${error?'Unavailable':'Connected'}</b></div><div class="health-row"><span>MT5 terminal</span><b>${esc(feedState)}</b></div><div class="health-row"><span>Broker quotes</span><b>${stale?'Stale / unavailable':'Fresh'}</b></div><div class="health-row"><span>Heartbeat</span><b>${feed?Math.max(0,Math.round(heartbeatAge/1000))+'s ago':'Never received'}</b></div><div class="health-row"><span>Execution</span><b>Demo only</b></div>${error?`<div class="error-box">${esc(error)}</div>`:''}</details>
   </aside>
  </main></div>
  <script type="application/json" id="chart-dataset">${chartJson}</script><script defer src="/treasury-dashboard.js"></script><script defer src="/treasury-workspace.js"></script><script defer src="/treasury-locale.js"></script><script defer src="/treasury-upload.js"></script><script defer src="/treasury-news.js"></script></body></html>`;
}
