import {sum,strategyComparison,sortComparison} from './treasury-strategy-comparison.js';
(()=>{'use strict';
const $=id=>document.getElementById(id),el=(tag,text)=>{const a=document.createElement(tag);if(text!==undefined)a.textContent=String(text);return a;};
const tab=document.querySelector('[data-library-tab="history"]');if(!tab)return;
const tr=x=>window.TreasuryText?.(x)||x,fmt=x=>x!==null&&x!==undefined&&Number.isFinite(Number(x))?Number(x).toFixed(2):'—',usd=x=>x===null||x===undefined||!Number.isFinite(Number(x))?'—':(Number(x)<0?'−':'')+'$'+Math.abs(Number(x)).toFixed(4);
const date=x=>x?new Date(x).toLocaleString():'—';
let sessions=[],cursor=null,loaded=false,busy=false,seq=0,detailSeq=0,visible=[];
const fields=['search','source','status','family','engine','from','to'];
const expandedSessions=new Set(),detailCache=new Map();
function cell(row,v){row.append(el('td',v));}
async function get(params){const res=await fetch('/api/gold/arena?'+new URLSearchParams(params),{credentials:'same-origin',cache:'no-store'}),j=await res.json();if(!res.ok||!j.ok)throw Error(j.error||'History unavailable');return j;}
function match(r){
 if(!window.TreasuryAccountScope.matches(r.author))return false;
 const source=$('demo-history-source').value,status=$('demo-history-status').value,family=$('demo-history-family').value,q=$('demo-history-search').value.trim().toLowerCase(),from=$('demo-history-from').value,to=$('demo-history-to').value;
 if(source!=='all'&&r.source!==source||status==='closed'&&!r.stoppedAt||status==='open'&&r.stoppedAt)return false;
 const engine=$('demo-history-engine').value;if(engine!=='all'&&r.mode!==engine)return false;
 const d=new Date(r.startedAt),start=from?new Date(from+'T00:00:00'):null,end=to?new Date(to+'T00:00:00'):null;if(end)end.setDate(end.getDate()+1);
 if(start&&d<start||end&&d>=end)return false;
 if(family!=='all'&&!r.legs.some(l=>l.family===family))return false;
 return !q||[r.id,r.author?.name,r.kind,r.mode,r.source,...r.legs.flatMap(l=>[l.id,l.title,l.family,l.desk,l.version])].some(x=>String(x??'').toLowerCase().includes(q));
}
const help={'Win %':'Win rate',PF:'Profit factor','DD %':'Drawdown'};
function glossary(label){return window.TreasuryTechnicalTerm?.(help[label]||label,label)||el('span',tr(label));}
function kpi(root,label,value){const b=el('div');b.className='library-record';const title=el('small');title.append(glossary(label));b.append(title,el('strong',value));root.append(b);}
function accountCell(row,author){
 const td=el('td'),badge=el('span',author?.name||tr('Unknown'));
 badge.className='comparison-account-pill';td.append(badge);row.append(td);
}
function render(){
 visible=sessions.filter(match).sort((a,b)=>Date.parse(b.startedAt)-Date.parse(a.startedAt));
 // Financial totals always separate observed market and fixtures, including when All sources is selected.
 const observed=visible.filter(r=>r.source==='live_quote'),fixture=visible.filter(r=>r.source!=='live_quote'),known=observed.filter(r=>r.realized!==null&&r.marked!==null),root=$('demo-history-kpis');root.replaceChildren();
 kpi(root,'Observed sessions',observed.length);kpi(root,'Realized P&L',usd(sum(known,'realized')));kpi(root,'Unrealized / frozen marks',usd(sum(known,'unrealized')));kpi(root,'Marked P&L',usd(sum(known,'marked')));kpi(root,'Closed trades',sum(observed,'trades')??'—');
 const wins=sum(observed,'wins'),trades=sum(observed,'trades'),gw=sum(observed,'grossWin'),gl=sum(observed,'grossLoss');kpi(root,'Win rate',wins!==null&&trades>0?fmt(100*wins/trades)+'%':'—');kpi(root,'Profit factor',gw!==null&&gl>0?fmt(gw/gl):'—');kpi(root,'Fixture sessions (excluded)',fixture.length);
 if(fixture.length)kpi(root,'Fixture marked P&L (separate)',usd(sum(fixture,'marked')));
 $('demo-history-message').textContent=(cursor?tr('Partial history · load remaining pages for complete totals'):tr('All saved sessions loaded'))+' · '+visible.length+' / '+sessions.length+' · '+tr('Missing financial snapshots')+': '+(observed.length-known.length);
 $('demo-history-more').hidden=!cursor;
 const sr=$('demo-history-sessions');sr.replaceChildren();
 if(!visible.length){
  const row=el('tr'),empty=el('td',tr('No sessions match these filters.'));
  empty.colSpan=8;row.append(empty);sr.append(row);
 }
 for(const r of visible){
  const key=r.kind+':'+r.id,row=el('tr'),first=el('td'),b=el('button','▸ '+date(r.startedAt));
  row.dataset.tableRow=key;first.dataset.sortValue=Date.parse(r.startedAt);b.type='button';b.setAttribute('aria-expanded',String(expandedSessions.has(key)));
  const detail=el('tr'),panel=el('td');detail.dataset.tableDetail=key;detail.hidden=!expandedSessions.has(key);panel.colSpan=8;detail.append(panel);
  if(!detail.hidden)b.textContent='▾ '+date(r.startedAt);
  b.onclick=()=>{
   detail.hidden=!detail.hidden;
   if(detail.hidden)expandedSessions.delete(key);else expandedSessions.add(key);
   b.setAttribute('aria-expanded',String(!detail.hidden));
   b.textContent=(detail.hidden?'▸ ':'▾ ')+date(r.startedAt);
   if(!detail.hidden&&!panel.dataset.loaded)inspect(r,panel);
  };
  first.append(b,el('small',r.kind+' · '+r.mode+' · '+r.source));row.append(first);
  accountCell(row,r.author);
  for(const x of [usd(r.allocated),usd(r.realized),usd(r.unrealized),usd(r.marked),r.trades??'—',
   tr(r.stoppedAt?'Frozen':'Running')+' · '+(r.open??'—')+' '+tr('open')])cell(row,x);
  sr.append(row,detail);if(!detail.hidden)inspect(r,panel);
 }
 renderComparison();
}
let comparisonKey='realized',comparisonDirection='descending';
const comparisonHeaders=[...document.querySelectorAll('[data-comparison-sort]')];
function renderComparison(){
 const root=$('demo-history-strategies');
 const rows=sortComparison(strategyComparison(visible,$('demo-history-family').value),comparisonKey,comparisonDirection);
 root.replaceChildren();
 if(!rows.length){const row=el('tr'),empty=el('td',tr('No strategies match these filters.'));empty.colSpan=10;row.append(empty);root.append(row);}
 for(const header of comparisonHeaders){
  const active=header.dataset.comparisonSort===comparisonKey;
  const cell=header.closest('th');
  if(active)cell.setAttribute('aria-sort',comparisonDirection);
  else cell.removeAttribute('aria-sort');
  header.querySelector('.sort-arrow').textContent=active?(comparisonDirection==='ascending'?'↑':'↓'):'↕';
 }
 for(const group of rows){
  const row=el('tr'),first=el('td'),button=el('button',group.l.id+' r'+(group.l.version??'—')+' · '+group.r.mode);
  button.type='button';button.onclick=()=>inspectStrategy(group);
  first.append(button,el('small',[group.l.title,group.l.family,group.r.mode].filter(Boolean).join(' · ')));cell(row,group.metrics.rank??'—');row.append(first);
  const m=group.metrics,account=el('td'),pill=el('span',m.account??tr('Unknown'));
  pill.className='comparison-account-pill';account.append(pill);row.append(account);
  for(const value of [m.sessions,m.trades??'—',m.winRate===null?'—':fmt(m.winRate)+'%',
   fmt(m.profitFactor),usd(m.realized),usd(m.marked),usd(m.expectancy)])cell(row,value);
  root.append(row);
 }
}
for(const header of comparisonHeaders)header.onclick=()=>{
 const key=header.dataset.comparisonSort;
 comparisonDirection=key===comparisonKey?(comparisonDirection==='descending'?'ascending':'descending')
  :['rank','strategy','account'].includes(key)?'ascending':'descending';
 comparisonKey=key;
 renderComparison();
};
async function load(reset=false){
 if(busy)return;busy=true;const run=++seq;const msg=$('demo-history-message');msg.textContent=tr('Loading history…');
 try{
 const j=await get({view:'history',...(reset?{}:cursor||{})});if(run!==seq)return;
 if(reset){sessions=[];detailCache.clear();$('demo-history-detail').hidden=true;detailSeq++;}
 const map=new Map(sessions.map(x=>[x.kind+':'+x.id,x]));for(const x of j.sessions)map.set(x.kind+':'+x.id,x);sessions=[...map.values()];cursor=j.nextCursor;loaded=true;window.TreasuryAccountScope.register(null,j.sessions.map(session=>session.author));
 const f=$('demo-history-family'),old=f.value;f.replaceChildren(new Option(tr('All'),'all'));for(const s of [...new Set(sessions.flatMap(x=>x.legs.map(l=>l.family)).filter(Boolean))].sort())f.add(new Option(s,s));if([...f.options].some(o=>o.value===old))f.value=old;
 const e=$('demo-history-engine'),engine=e.value;e.replaceChildren(new Option(tr('All'),'all'));for(const mode of [...new Set(sessions.map(x=>x.mode).filter(Boolean))].sort())e.add(new Option(mode,mode));if([...e.options].some(o=>o.value===engine))e.value=engine;render();
 }catch(e){msg.textContent=e.message;}finally{busy=false;}
}
function tableView(root,headings,rows){
 const wrap=el('div');wrap.className='library-table';const table=el('table'),thead=el('thead'),head=el('tr'),body=el('tbody');for(const h of headings){const th=el('th');th.append(glossary(h));head.append(th);}thead.append(head);table.append(thead,body);
 for(const cells of rows){const row=el('tr');for(const v of cells)if(v instanceof Node){const td=el('td');td.append(v);row.append(td);}else cell(row,v);body.append(row);}
 if(!rows.length){const row=el('tr'),td=el('td',tr('No recorded observations'));td.colSpan=headings.length;row.append(td);body.append(row);}
 wrap.append(table);root.append(wrap);return wrap;
}
function metricGrid(root,l){
 const m=l.metrics||{},a=m.sample||{},g=el('div');g.className='parameter-grid';
 const pairs=[['Allocated',usd(l.allocated)],['Realized P&L',usd(l.realized)],['Unrealized / frozen marks',usd(l.unrealized)],['Marked P&L',usd(l.marked)],['Closed trades',l.trades??'—'],['Open positions',l.open??'—'],['Win rate',m.winRate==null?'—':fmt(m.winRate)+'%'],['Profit factor',fmt(m.pf)],['Expectancy',usd(m.expectancy)],['Average win',usd(m.avgWin)],['Average loss',usd(m.avgLoss)+(m.avgLossEstimated?' *':'')],['Max drawdown',m.maxDD==null?'—':fmt(m.maxDD)+'%'],['Mean duration (s)',fmt(a.meanDurationSec)],['Mean MFE (USD)',usd(a.meanMfeUsd)],['Mean MAE (USD)',usd(a.meanMaeUsd)]];
 for(const [k,v] of pairs)kpi(g,k,v);root.append(g,el('p',tr('Trade coverage')+': '+(a.count??'—')+' / '+(l.trades??'—')+' · '+tr(a.complete?'Complete sample':'Partial sample')+' · MFE '+(a.mfeCount??0)+' · MAE '+(a.maeCount??0)));
 if(m.avgLossEstimated)root.append(el('p',tr('Average loss estimate includes possible breakeven trades.')));
}
function breakdownTables(root,l){
 const sample=l.metrics?.sample||{};
 for(const [label,map] of [['Exit reasons',sample.byReason],['Entry regimes',sample.byRegime],['Entry hour (UTC)',sample.byHour]]){
 root.append(el('h4',tr(label)));tableView(root,['Category','Trades','P&L'],Object.entries(map||{}).sort((a,b)=>b[1].count-a[1].count).map(([k,v])=>[k,v.count,v.count===v.known?usd(v.pnl):'—']));
 }
 root.append(el('h4',tr('Decision gates')));tableView(root,['Reason','Count'],Object.entries(l.decisions||{}).sort((a,b)=>b[1]-a[1]).map(([k,v])=>[k,v]));
 if(l.exitStats){const d=el('details');d.append(el('summary',tr('Lifetime exit counters')),el('pre',JSON.stringify(l.exitStats,null,2)));root.append(d);}
 const d=el('details');d.append(el('summary',tr('Saved definition & diagnostics')),el('pre',JSON.stringify({definition:l.definition??null,learning:l.learning??null,lastSignal:l.lastSignal??null},null,2)));root.append(d);
}
function tradeTable(root,trades,author){
 root.append(el('h4',tr('Closed trades')));
 tableView(root,['Strategy','Account','Opened','Closed','Side','Entry','Exit','P&L','MFE (USD)','MAE (USD)','Regime','Reason'],[...trades].sort((a,b)=>Number(b.closedAt)-Number(a.closedAt)).map(t=>[t.strategyId??t.strategy_id??'—',t.author?.name??author?.name??'—',date(t.openedAt),date(t.closedAt),t.side===1?'Long':t.side===-1?'Short':t.side??'—',fmt(t.entry),fmt(t.exit),usd(t.pnl),t.mfe!=null&&t.ounces!=null?usd(t.mfe*t.ounces):'—',t.mae!=null&&t.ounces!=null?usd(t.mae*t.ounces):'—',t.entryRegime??'—',t.reason??'—']));
}
function showLeg(root,l,trades,author){
 root.replaceChildren(el('h4',(l.id??'')+' r'+(l.version??'—')+' · '+(l.title??'')));
 metricGrid(root,l);breakdownTables(root,l);tradeTable(root,trades,author);
}
function matchingTrades(d,l){return d.trades.filter(t=>(t.strategyId??t.strategy_id)===l.id&&(t.version??t.revision??null)===(l.version??null));}
async function inspect(r,root){
 if(root.dataset.loading)return;
 root.dataset.loading='true';
 root.replaceChildren(el('p',tr('Loading trades…')));
 try{
  const key=r.kind+':'+r.id;let request=detailCache.get(key);
  if(!request){request=get({view:'history_detail',kind:r.kind,id:r.id});if(r.stoppedAt)detailCache.set(key,request);}
  let d;try{d=await request;}catch(e){detailCache.delete(key);throw e;}
  const total=d.session.trades??'—';
  const complete=d.tradeCoverage==='complete';
  root.replaceChildren(el('p',tr(complete?'Recorded trades':'Partial trade coverage')+' · '+d.trades.length+' / '+total));
  tradeTable(root,d.trades,d.session.author);
  root.dataset.loaded='true';
 }catch{
  const retry=el('button',tr('Retry'));retry.type='button';retry.onclick=()=>inspect(r,root);
  root.replaceChildren(el('p',tr('Could not load trades for this session.')),retry);
 }finally{delete root.dataset.loading;}
}
async function inspectStrategy(g){
 const root=$('demo-history-detail'),s=++detailSeq;root.hidden=false;root.replaceChildren(el('h3',g.l.id+' r'+(g.l.version??'—')+' · '+g.r.mode+' · '+(g.metrics.account??tr('Unknown'))),el('p',tr('Loading history…')));
 const results=[];
 // Bounded requests; do not silently report failures as zero.
 for(let i=0;i<g.records.length;i+=3){
 const batch=await Promise.allSettled(g.records.slice(i,i+3).map(async r=>({r,d:await get({view:'history_detail',kind:r.kind,id:r.id})})));if(s!==detailSeq)return;results.push(...batch);}
 if(s!==detailSeq)return;
 const found=results.filter(x=>x.status==='fulfilled').flatMap(x=>{const {r,d}=x.value;return (d.breakdowns||[]).filter(l=>l.id===g.l.id&&l.version===g.l.version).map(l=>({r,d,l}));});
 root.replaceChildren(el('h3',g.l.id+' r'+(g.l.version??'—')+' · '+g.r.mode+' · '+(g.metrics.account??tr('Unknown'))),el('p',tr('Sessions')+': '+results.filter(x=>x.status==='fulfilled').length+' / '+g.records.length+' · '+tr('Failed requests')+': '+results.filter(x=>x.status==='rejected').length));
 const totals=el('div');totals.className='parameter-grid';const legs=found.map(x=>x.l),n=sum(legs,'trades'),w=sum(legs,'wins'),gw=sum(legs,'grossWin'),gl=sum(legs,'grossLoss'),p=sum(legs,'realized');
 for(const [k,v] of [['Closed trades',n??'—'],['Realized P&L',usd(p)],['Marked P&L',usd(sum(legs,'marked'))],['Win rate',w!==null&&n>0?fmt(100*w/n)+'%':'—'],['Profit factor',gw!==null&&gl>0?fmt(gw/gl):'—'],['Expectancy',p!==null&&n>0?usd(p/n):'—']])kpi(totals,k,legs.length?v:'—');root.append(totals);
 const detail=el('section');tableView(root,['Session','Trades','Realized','Marked P&L','Win %','PF','DD %','Trade coverage'],found.map(({r,d,l})=>{const b=el('button',date(r.startedAt));b.type='button';b.onclick=()=>showLeg(detail,l,matchingTrades(d,l),d.session.author);return [b,l.trades??'—',usd(l.realized),usd(l.marked),fmt(l.metrics?.winRate),fmt(l.metrics?.pf),fmt(l.maxDD),(l.metrics?.sample?.count??'—')+'/'+(l.trades??'—')];}));root.append(detail);
 tradeTable(root,found.flatMap(({d,l})=>matchingTrades(d,l).map(trade=>({...trade,author:d.session.author}))));
}
window.addEventListener('treasury:performance-open',()=>{if(!loaded)load(true);});$('demo-history-refresh').onclick=()=>load(true);$('demo-history-more').onclick=()=>load();
for(const key of fields){const node=$('demo-history-'+key);node.addEventListener(key==='search'?'input':'change',render);}
$('demo-history-export').onclick=()=>{const blob=new Blob([JSON.stringify({schema:1,partial:!!cursor,exportedAt:new Date().toISOString(),sessions:visible},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='treasury-paper-history.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
window.addEventListener('treasury:account-scope',()=>{
 if(!loaded)return;
 detailSeq++;$('demo-history-detail').hidden=true;
 render();
});
window.addEventListener('treasury:language',()=>{if(loaded)render();});
})();