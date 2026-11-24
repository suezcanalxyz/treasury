const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
 '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;',
})[char]);
const currency=value => Number.isFinite(Number(value)) ?
 new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Number(value)):'—';

export function renderPortfolio({strategies=[],selected=null,active=null,legs=[],rotations=[]}={}) {
 const running=Boolean(active);
 const choices=strategies.map(s=>`<label class="strategy-choice">
 <input type="checkbox" name="selected_strategies" value="${escape(s.strategy_id+':'+s.revision)}"
 ${s.strategy_id===selected?.strategy_id?'checked':''}>
 <span><strong>${escape(s.title)}</strong><small>Rev ${escape(s.revision)} · risk ${escape(s.settings?.riskPct)}%</small></span></label>`).join('');
 const cards=legs.map(l=>`<article class="portfolio-leg ${l.active?'enabled':'paused'}">
 <header><strong>${escape(l.title)}</strong><span>${l.active?'Active':'Paused'}</span></header>
 <p>Allocation <b>${currency(l.allocated_usd)}</b> · Equity <b>${currency(l.paper_state?.equity??l.allocated_usd)}</b></p>
 <p>Realized P&L ${currency(l.paper_state?.realized||0)} · ${Number(l.paper_state?.tradeCount||0)} closed trades</p>
 ${l.paper_state?.position?`<p class="open-position">Open ${escape(l.paper_state.position.side)} · ${escape(l.paper_state.position.ounces)} oz</p>`:''}
 ${l.selected_reason?`<small>${escape(l.selected_reason)}</small>`:''}
 </article>`).join('');
 const log=rotations.slice(0,6).map(r=>`<li>${escape(new Date(r.created_at).toISOString().slice(11,16))} UTC ·
 ${escape(r.reason)} · slot ${escape(r.slot_number)}</li>`).join('');
 return `<div class="portfolio-controls" id="demo-control">
 <small class="eyebrow">PAPER SESSION · NO BROKER ORDERS</small>
 ${running?`<div class="portfolio-active"><div class="portfolio-heading"><strong>${escape(active.mode==='auto'?'AUTO · Dynamic selection':'MANUAL · Strategy basket')}</strong><span class="mode-pill">${legs.length} strategies</span></div>
 <p>Total demo capital ${currency(active.capital_usd)}. ${active.mode==='auto'?'Auto reviews eligible strategies on every market tick, but does not rotate open positions.':'Selected strategies run independently with dedicated virtual allocations.'}</p>
 ${cards||'<p>Waiting for eligible strategies and a current feed. No fictitious orders are generated.</p>'}
 ${log?`<details><summary>Auto selection audit</summary><ol>${log}</ol></details>`:''}

 </div>`:`<form action="/api/gold/actions" method="post" id="portfolio-start-form"><input type="hidden" name="wallet_id" value="">
 <input type="hidden" name="action" value="start"><input type="hidden" name="gold_basket" value="0"><input type="hidden" name="gold_candidate" value=""><input type="hidden" name="budget_per_strategy" value="">
 <div class="portfolio-modes" role="radiogroup" aria-label="Demo selection mode">
 <label class="chosen"><input type="radio" name="demo_mode" value="manual" checked><span><strong>Manual</strong></span></label>
 <label><input type="radio" name="demo_mode" value="auto"><span><strong>Auto</strong></span></label></div>
 <p id="portfolio-mode-description" class="muted">Select strategies for this virtual allocation.</p>
 <details class="strategy-choice-details" open><summary>Strategies</summary><div class="portfolio-choice-list">${choices||'<p class="muted">Save a strategy first to create a portfolio.</p>'}</div></details>
 <label class="portfolio-capital">Session allocation (USD)<input type="number" name="capital" value="200" min="100" max="9999999999" step="0.01" required></label>
 <label class="portfolio-max" hidden>Max simultaneous strategies<select name="max_legs"><option>1</option><option>2</option><option selected>3</option><option>4</option><option>5</option></select></label>
 <div class="portfolio-selection" role="status">1 selected · capital split equally</div>
 <button class="full" type="submit" ${!strategies.length?'disabled':''} data-i18n="startPortfolio">Start paper session</button>
 <p class="muted">Auto is deterministic and explainable, not a predictive AI. It requires current real quotes and enough observations. No eligible strategy means no trade.</p>
 </form>`}
 </div>`;
}
export function renderChartAnnotations({selected=null,annotations=[]}={}) {
 const form=selected?`<form id="chart-annotation-form" class="annotation-form" hidden>
 <input type="hidden" name="strategy_id" value="${escape(selected.strategy_id)}">
 <input type="hidden" name="revision" value="${escape(selected.revision)}">
 <input type="hidden" name="tick_at"><input type="hidden" name="price">
 <span id="annotation-anchor"></span>
 <label>Type<select name="kind"><option value="observation">Observation</option><option value="entry">Entry idea</option><option value="exit">Exit idea</option><option value="risk">Risk marker</option></select></label>
 <label>Annotation<input type="text" name="note" maxlength="2000" placeholder="Describe this observed price point" required></label>
 <button type="submit" data-i18n="saveChartNote">Save note</button><span id="annotation-status" role="status"></span></form>`:
 '<p class="muted">Save a strategy, then click a historical price point to annotate it.</p>';
 return `<div class="chart-annotation-actions"><span>✎ Chart notes</span><span class="muted">Select an observed point in the graph</span></div>${form}
 <div class="chart-annotation-count">${annotations.length} saved notes · also visible in Strategy</div>`;
}
export function renderStrategyAnnotations({annotations=[]}={}) {
 return `<section class="strategy-annotations">
 <div class="lab-head"><div><small class="eyebrow">ANNOTATIONS / DEMO EVIDENCE</small><h3 data-i18n="chartNotes">Chart notes</h3></div>
 <span class="muted">${annotations.length} saved</span></div>
 ${annotations.length?annotations.map(a=>`<article class="annotation-record">
 <div class="record-meta"><span>${escape(a.kind)}</span><time>${escape(new Date(a.tick_at).toISOString().slice(0,16).replace('T',' '))} UTC · USD ${escape(a.price)}</time></div>
 <p dir="auto">${escape(a.note)}</p></article>`).join(''):'<p class="muted">Click a point on the chart and save its observation. It will appear here linked to this strategy revision.</p>'}
 </section>`;
}
export function renderEvidence({selected=null,evidence=[]}={}) {
 return `<section class="evidence-workspace" id="strategy-evidence">
 <div class="evidence-top"><div><small class="eyebrow" data-text>SCREENSHOT ARCHIVE / PROMPT REVIEW</small><h2 data-i18n="strategyEvidence">Strategy evidence</h2></div><span class="muted">PNG / JPEG · 2 MiB maximum</span></div>
 <p class="muted" data-text>Images are stored privately with the selected revision. Typed prompts can suggest numeric parameters. Optional, consent-based visual analysis is available only if configured; review every proposed rule. Suggestions are never saved as trading rules until reviewed and confirmed.</p>
 ${selected?`<form id="evidence-form" class="evidence-form">
 <input type="hidden" name="strategy_id" value="${escape(selected.strategy_id)}"><input type="hidden" name="revision" value="${escape(selected.revision)}">
 <label><span data-text>Screenshot</span><input name="image" type="file" accept=".png,.jpg,.jpeg,image/png,image/jpeg" required></label>
 <label><span data-text>Interpretation prompt</span><textarea name="prompt" rows="3" maxlength="5000" placeholder="What should be checked? Example: stop loss 8; take profit 16; entry at 14:30 UTC" required></textarea></label>
 <label class="vision-consent"><input type="checkbox" name="allow_vision"> <span data-text>Analyze screenshot pixels with AI (external OpenAI API; only if configured). This sends this screenshot and prompt to the provider. Otherwise only your written prompt is parsed locally.</span></label><p class="muted" data-text>Screenshot and prompt may be sent to OpenAI if optional image analysis is enabled. Remove private data before uploading.</p><a href="/privacy.html" target="_blank" rel="noopener" data-text>Data &amp; privacy</a>
 <button type="submit" data-i18n="saveScreenshot">Save screenshot & review suggestions</button><span id="evidence-status" role="status"></span>
 </form>`:'<p class="muted" data-text>Create and save a strategy before attaching screenshots.</p>'}
 <div class="evidence-grid">${evidence.map(e=>{
 let suggestion={},provenance='Prompt text only',explanation='';try{const info=JSON.parse(e.analysis_prompt||'{}');suggestion=info.suggestion||{};provenance=info.source==='vision_assisted'?'Vision-assisted (review needed)':'Prompt text only';explanation=String(info.explanation||'').slice(0,1200)}catch{}
 const safe=Object.fromEntries(Object.entries(suggestion).filter(([key,val])=>
 ['stopValue','targetValue','tradeWindowStart'].includes(key) && (typeof val==='string'||typeof val==='number')));
 return `<article class="evidence-card"><img loading="lazy" src="/api/gold/research?image=${encodeURIComponent(e.id)}" alt="Private archived strategy screenshot">
 <div><small>${escape(e.filename)} · Rev ${escape(e.revision)}</small><p dir="auto">${escape(e.prompt)}</p>
 <div class="muted">${escape(provenance)} · ${escape(new Date(e.created_at).toISOString().slice(0,16))} UTC</div>${explanation?`<p class="muted">${escape(explanation)}</p>`:''}
 ${Object.keys(safe).length?`<div class="proposal"><small data-text>Proposal — not applied</small><p>${Object.entries(safe).map(([key,v])=>escape(key+': '+v)).join(' · ')}</p>
 <button type="button" class="apply-proposal" data-proposal="${escape(JSON.stringify(safe))}" data-text>Copy to editor for review</button></div>`:''}</div></article>`}).join('')}</div></section>`;
}
