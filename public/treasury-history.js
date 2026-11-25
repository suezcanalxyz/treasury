(()=>{'use strict';
const $=id=>document.getElementById(id),el=(tag,text)=>{const a=document.createElement(tag);if(text!==undefined)a.textContent=String(text);return a;};
const tab=document.querySelector('[data-library-tab="history"]');if(!tab)return;
const tr=x=>window.TreasuryText?.(x)||x,fmt=x=>x!==null&&x!==undefined&&Number.isFinite(Number(x))?Number(x).toFixed(2):'—',usd=x=>x===null||x===undefined||!Number.isFinite(Number(x))?'—':(Number(x)<0?'−':'')+'$'+Math.abs(Number(x)).toFixed(4);
const sum=(a,k)=>a.every(r=>r[k]!==null&&r[k]!==undefined&&Number.isFinite(Number(r[k])))?a.reduce((v,r)=>v+Number(r[k]),0):null;
const date=x=>x?new Date(x).toLocaleString():'—';
let sessions=[],cursor=null,loaded=false,busy=false,seq=0,detailSeq=0,visible=[];
const fields=['search','source','status','family','from','to','sort'];
function cell(row,v){row.append(el('td',v));}
async function get(params){const res=await fetch('/api/gold/arena?'+new URLSearchParams(params),{credentials:'same-origin',cache:'no-store'}),j=await res.json();if(!res.ok||!j.ok)throw Error(j.error||'History unavailable');return j;}
function match(r){
 const source=$('demo-history-source').value,status=$('demo-history-status').value,family=$('demo-history-family').value,q=$('demo-history-search').value.trim().toLowerCase(),from=$('demo-history-from').value,to=$('demo-history-to').value;
 if(source!=='all'&&r.source!==source||status==='closed'&&!r.stoppedAt||status==='open'&&r.stoppedAt)return false;
 const d=new Date(r.startedAt),start=from?new Date(from+'T00:00:00'):null,end=to?new Date(to+'T00:00:00'):null;if(end)end.setDate(end.getDate()+1);
 if(start&&d<start||end&&d>=end)return false;
 if(family!=='all'&&!r.legs.some(l=>l.family===family))return false;
 return !q||[r.id,r.kind,r.mode,r.source,...r.legs.flatMap(l=>[l.id,l.title,l.family,l.desk,l.version])].some(x=>String(x??'').toLowerCase().includes(q));
}
function kpi(root,label,value){const b=el('div');b.className='library-record';b.append(el('small',tr(label)),el('strong',value));root.append(b);}
function render(){
 visible=sessions.filter(match);const sort=$('demo-history-sort').value;
 visible.sort((a,b)=>sort==='pnl'?(b.marked??-Infinity)-(a.marked??-Infinity):sort==='loss'?(a.marked??Infinity)-(b.marked??Infinity):Date.parse(b.startedAt)-Date.parse(a.startedAt));
 // Financial totals always separate observed market and fixtures, including when All sources is selected.
 const observed=visible.filter(r=>r.source==='live_quote'),fixture=visible.filter(r=>r.source!=='live_quote'),known=observed.filter(r=>r.realized!==null&&r.marked!==null),root=$('demo-history-kpis');root.replaceChildren();
 kpi(root,'Observed sessions',observed.length);kpi(root,'Realized P&L',usd(sum(known,'realized')));kpi(root,'Unrealized / frozen marks',usd(sum(known,'unrealized')));kpi(root,'Marked P&L',usd(sum(known,'marked')));kpi(root,'Closed trades',sum(observed,'trades')??'—');
 const wins=sum(observed,'wins'),trades=sum(observed,'trades'),gw=sum(observed,'grossWin'),gl=sum(observed,'grossLoss');kpi(root,'Win rate',wins!==null&&trades>0?fmt(100*wins/trades)+'%':'—');kpi(root,'Profit factor',gw!==null&&gl>0?fmt(gw/gl):'—');kpi(root,'Fixture sessions (excluded)',fixture.length);
 if(fixture.length)kpi(root,'Fixture marked P&L (separate)',usd(sum(fixture,'marked')));
 $('demo-history-message').textContent=(cursor?tr('Partial history · load remaining pages for complete totals'):tr('All saved sessions loaded'))+' · '+visible.length+' / '+sessions.length+' · '+tr('Missing financial snapshots')+': '+(observed.length-known.length);
 $('demo-history-more').hidden=!cursor;
 const sr=$('demo-history-sessions');sr.replaceChildren();
 for(const r of visible){const row=el('tr'),first=el('td'),b=el('button',date(r.startedAt));b.type='button';b.onclick=()=>inspect(r);first.append(b,el('small',r.kind+' · '+r.mode+' · '+r.source));row.append(first);for(const x of [usd(r.allocated),usd(r.realized),usd(r.unrealized),usd(r.marked),r.trades??'—',tr(r.stoppedAt?'Frozen':'Running')+' · '+(r.open??'—')+' '+tr('open')])cell(row,x);sr.append(row);}
 const groups=new Map(),family=$('demo-history-family').value;
 for(const r of visible){if(r.source!=='live_quote')continue;for(const l of r.legs){if(family!=='all'&&l.family!==family)continue;const key=JSON.stringify([r.kind,r.mode,l.id,l.version]),g=groups.get(key)||{l,r,rows:[],sessions:new Set()};g.rows.push(l);g.sessions.add(r.kind+':'+r.id);groups.set(key,g);}}
 const gr=$('demo-history-strategies');gr.replaceChildren();
 for(const g of [...groups.values()].sort((a,b)=>(sum(b.rows,'realized')??-Infinity)-(sum(a.rows,'realized')??-Infinity))){const row=el('tr'),t=sum(g.rows,'trades'),w=sum(g.rows,'wins'),v=sum(g.rows,'realized'),gw=sum(g.rows,'grossWin'),gl=sum(g.rows,'grossLoss');for(const x of [g.l.id+' r'+(g.l.version??'—')+' · '+g.r.mode,g.sessions.size,t??'—',w!==null&&t>0?fmt(100*w/t):'—',gw!==null&&gl>0?fmt(gw/gl):'—',usd(v),usd(sum(g.rows,'marked')),v!==null&&t>0?usd(v/t):'—'])cell(row,x);gr.append(row);}
}
async function load(reset=false){
 if(busy)return;busy=true;const run=++seq;const msg=$('demo-history-message');msg.textContent=tr('Loading history…');
 try{
 const j=await get({view:'history',...(reset?{}:cursor||{})});if(run!==seq)return;
 if(reset){sessions=[];$('demo-history-detail').hidden=true;detailSeq++;}
 const map=new Map(sessions.map(x=>[x.kind+':'+x.id,x]));for(const x of j.sessions)map.set(x.kind+':'+x.id,x);sessions=[...map.values()];cursor=j.nextCursor;loaded=true;
 const f=$('demo-history-family'),old=f.value;f.replaceChildren(new Option(tr('All'),'all'));for(const s of [...new Set(sessions.flatMap(x=>x.legs.map(l=>l.family)).filter(Boolean))].sort())f.add(new Option(s,s));if([...f.options].some(o=>o.value===old))f.value=old;render();
 }catch(e){msg.textContent=e.message;}finally{busy=false;}
}
async function inspect(r){
 const root=$('demo-history-detail'),s=++detailSeq;root.hidden=false;root.replaceChildren(el('p',tr('Loading history…')));
 try{const d=await get({view:'history_detail',kind:r.kind,id:r.id});if(s!==detailSeq)return;root.replaceChildren(el('h3',tr('Session detail')+' · '+date(r.startedAt)),el('p',tr('Trade coverage')+': '+d.trades.length+' / '+(d.session.trades??'—')+' · '+d.tradeCoverage));
 const wrap=el('div');wrap.className='library-table';const table=el('table'),head=el('tr');for(const x of ['Strategy','Opened','Closed','Side','P&L','Reason'])head.append(el('th',tr(x)));table.append(head);
 for(const t of [...d.trades].sort((a,b)=>Number(b.closedAt)-Number(a.closedAt))){const row=el('tr');for(const x of [t.strategyId??t.strategy_id??'—',date(t.openedAt),date(t.closedAt),t.side===1?'Long':t.side===-1?'Short':t.side??'—',usd(t.pnl),t.reason??'—'])cell(row,x);table.append(row);}wrap.append(table);root.append(wrap);
 const details=el('details'),summary=el('summary',tr('Strategy diagnostics'));details.append(summary,el('pre',JSON.stringify(d.session.legs.map(l=>({id:l.id,version:l.version,reason:l.reason,decisions:l.decisions,exitStats:l.exitStats})),null,2)));root.append(details);
 }catch(e){if(s===detailSeq)root.replaceChildren(el('p',e.message));}
}
tab.addEventListener('click',()=>{if(!loaded)load(true);});$('demo-history-refresh').onclick=()=>load(true);$('demo-history-more').onclick=()=>load();
for(const key of fields){const node=$('demo-history-'+key);node.addEventListener(key==='search'?'input':'change',render);}
$('demo-history-export').onclick=()=>{const blob=new Blob([JSON.stringify({schema:1,partial:!!cursor,exportedAt:new Date().toISOString(),sessions:visible},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='treasury-paper-history.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
window.addEventListener('treasury:language',()=>{if(loaded)render();});
})();