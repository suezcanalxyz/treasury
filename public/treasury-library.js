(()=>{'use strict';
const $=id=>document.getElementById(id);if(!$('library-builder'))return;
const tr=x=>window.TreasuryText?.(x)||x,money=x=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(x),fmt=x=>Number.isFinite(x)?x.toFixed(2):'—';
let sessionEpoch=0,sessionSyncFailed=false;let pendingFiles=0,registry=[],desks={},analyticalPause=null,arena=null,classic=null,connections=[],history=[],selected=new Set(),initialized=false,busy=false,detail=null,viewing=null,writing=false,detailSeq=0,tradeTab='strategies',files=[],parameters=[],engineDefinition=null,engineNotes={},imageSeq=0,observationSeq=0,observationTarget=null,observationDirty=false,draftArchive=[],tab='edit',replaces=null;
const keys=['riskPct','stopATR','targetR','holdMin','maxCostFraction'];
const status=(id,x)=>{const el=$(id);if(el)el.textContent=tr(String(x));};
async function api(body,query=''){const r=await fetch('/api/gold/arena'+query,body?{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{credentials:'same-origin',cache:'no-store'});const j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'Request failed');return j;}
function opts(id,list,all=false){const el=$(id);if(!el)return;const prev=el.value;el.replaceChildren();for(const [v,n] of [...(all?[['ALL',tr('All')]]:[]),...list])el.add(new Option(n,v));if([...el.options].some(o=>o.value===prev))el.value=prev;}
let viewer=null,strategyOptionsSignature='';
function createStrategyOptions(){
 const rows=[
  ...registry.filter(s=>!s.archived).map(s=>({author:s.author,id:s.id,revision:s.activeRevision,source:'catalogue',title:s.definition.title})),
  ...draftArchive.map(d=>({author:d.author,id:d.id,revision:d.current_revision,source:'draft',title:d.payload.title}))
 ];
 const signature=JSON.stringify([viewer,rows,document.documentElement.lang]);
 if(signature===strategyOptionsSignature)return;
 strategyOptionsSignature=signature;
 const groups=new Map();
 for(const row of rows){
  const author=row.author||{id:'',name:'Treasury'};
  if(!groups.has(author.id))groups.set(author.id,{author,rows:[]});
  groups.get(author.id).rows.push(row);
 }
 const sorted=[...groups.values()].sort((a,b)=>Number(b.author.id===viewer?.id)-Number(a.author.id===viewer?.id)
  ||a.author.name.localeCompare(b.author.name));
 for(const id of ['library-select','builder-strategy-link','chart-strategy-link']){
  const select=$(id),previous=select.value;
  select.replaceChildren(new Option(tr('No strategy linked'),''));
  for(const group of sorted){
   const optgroup=document.createElement('optgroup');optgroup.label=group.author.name;
   for(const {id:key,revision,source,title} of group.rows.slice().sort((a,b)=>a.title.localeCompare(b.title))){
    if(id==='library-select'&&source!=='catalogue')continue;
    const value=id==='library-select'?key:JSON.stringify({id:key,revision,source});
    optgroup.append(new Option(title+' · '+(source==='catalogue'?key+' · ':'')+'r'+revision,value));
   }
   if(optgroup.childElementCount)select.append(optgroup);
  }
  if([...select.options].some(o=>o.value===previous))select.value=previous;
 }
}
function builderLink(){
 const value=$('builder-strategy-link').value;
 return observationTarget||!value?null:JSON.parse(value);
}
function selectBuilderLink(link){
 const select=$('builder-strategy-link');
 const value=JSON.stringify({id:link.strategyId,revision:link.revision,source:link.strategySource});
 if(![...select.options].some(option=>option.value===value))select.add(new Option(link.strategyId+' · r'+link.revision,value));
 select.value=value;
}
const accountScope=window.TreasuryAccountScope;
const inAccountScope=entry=>accountScope.matches(entry.author);
let sharedChartNotes=[];
function emitChartNotes(){
 window.dispatchEvent(new CustomEvent('treasury:chart-notes',{detail:sharedChartNotes.filter(inAccountScope)}));
}
function scopedRuns(){
 const runs=history.filter(inAccountScope);
 const chosen=viewing?.id;
 opts('library-sessions',[['',tr('Select session')],...runs.map(run=>[run.id,(run.author?.name||'Member')+' · '+new Date(run.started_at).toLocaleString()])]);
 if(chosen&&runs.some(run=>run.id===chosen))$('library-sessions').value=chosen;
 else{viewing=null;if(arena&&inAccountScope(arena))$('library-sessions').value=arena.id;}
}
const active=()=>arena&&!arena.stoppedAt,legacy=()=>!!classic?.running,mode=()=>document.body.dataset.accountMode||'demo';
const nativeWallet=()=>connections.find(c=>c.id==='native'&&c.virtual===true);
const wallet=()=>{
 if(mode()!=='demo')return false;
 const native=nativeWallet(),candidate=native||connections.find(c=>c.id===$('wallet-select')?.value);
 return candidate?.wallet_ready===true&&Date.now()-Date.parse(candidate.wallet_observed_at)<45000?candidate:null;
};
const demoWalletHint=()=>nativeWallet()?'Treasury Paper · waiting for shared XAUUSD feed':'Select an online demo wallet above.';
const current=()=>registry.filter(s=>!s.archived&&s.paperOptimized);
const familyNames={TR:'Trend following',MR:'Mean reversion',BO:'Breakout',FB:'Failed breakout',EV:'Macro events',SC:'Scalping',SW:'Swing',IM:'Intermarket',IB:'Intrabar · experimental'};
const filtered=()=>current().filter(s=>
 ($('research-family').value==='ALL'||s.family===$('research-family').value)
 && ($('research-author').value==='ALL'||s.author?.id===$('research-author').value)
);
let useAuthoredRevisions=false;
const selectedRevisions=()=>{
 if(!useAuthoredRevisions)return {};
 const author=$('research-author').value;
 return Object.fromEntries(current().filter(s=>selected.has(s.id)&&author&&author!=='ALL'&&s.approvedAuthor===author&&s.activeRevision>1)
 .map(s=>[s.id,s.activeRevision]));
};
const contextKeys=['timeframe','timeframe2','timeframe3','timezone','window','entry','exit','direction','avoid','risk','counterexample','mediaUrl','mediaNote'];
const intervalKeys=['timeframe','timeframe2','timeframe3'];
const scalarKeys=contextKeys.filter(k=>!intervalKeys.includes(k));
const readMethods=card=>[...card.querySelectorAll('[data-rule-method]:checked')].map(x=>x.dataset.ruleMethod);
const refreshMulti=card=>window.TreasuryMultiRefresh?.(card);
const setMethods=(card,methods=[])=>{for(const x of card.querySelectorAll('[data-rule-method]'))x.checked=Array.isArray(methods)&&methods.includes(x.dataset.ruleMethod);refreshMulti(card);};
const readIntervals=card=>{const checked=[...card.querySelectorAll('[data-interval]:checked')].map(x=>x.value),root=card.querySelector('[data-multi="timeframes"]');const prior=JSON.parse(root.dataset.selectedOrder||'[]');const selected=[...prior.filter(v=>checked.includes(v)),...checked.filter(v=>!prior.includes(v))];root.dataset.selectedOrder=JSON.stringify(selected);return Object.fromEntries(intervalKeys.map((key,i)=>[key,selected[i]||'']));};
function setIntervals(card,context={}){
 const selected=intervalKeys.map(k=>context[k]).filter(Boolean).map(String);
 const root=card.querySelector('[data-multi="timeframes"] .multi-options');
 root.parentElement.dataset.selectedOrder=JSON.stringify(selected);
 for(const old of root.querySelectorAll('[data-legacy-interval]'))old.remove();
 for(const value of selected)if(![...root.querySelectorAll('[data-interval]')].some(x=>x.value===value)){
  const label=document.createElement('label'),input=document.createElement('input'),span=document.createElement('span');label.dataset.legacyInterval='1';input.type='checkbox';input.dataset.interval='';input.value=value;span.textContent=value;label.append(input,span);root.append(label);
 }
 for(const x of root.querySelectorAll('[data-interval]'))x.checked=selected.includes(x.value);
 refreshMulti(card);
}
const readContext=()=>({...Object.fromEntries(scalarKeys.map(key=>[key,$('observation-'+key).value])),...readIntervals($('main-rule-group')),methods:readMethods($('main-rule-group'))});
function setRuleValue(input,value=''){
 if(input.tagName==='SELECT'&&value&&!Array.from(input.options).some(option=>option.value===value)){
  input.add(new Option(value,value));
 }
 input.value=value;
 if(input.value&&input.closest('.rule-example'))input.closest('.rule-example').open=true;
}
function setContext(context={}){
 for(const key of scalarKeys)setRuleValue($('observation-'+key),context[key]||'');
 setIntervals($('main-rule-group'),context);
 setMethods($('main-rule-group'),context.methods);
 $('observation-context-fields').open=true;
}
function readGroups(){
 return [...$('rule-groups').children].map(group=>({
  id:group.dataset.groupId,
  name:group.querySelector('[data-rule-name]').value.trim(),
  context:{...Object.fromEntries([...group.querySelectorAll('[data-rule-field]')].map(input=>[input.dataset.ruleField,input.value])),...readIntervals(group),methods:readMethods(group)}
 }));
}
function syncGroups(){
 $('add-rule-group').disabled=$('rule-groups').childElementCount>=8;
}
function addGroup(group={id:crypto.randomUUID(),name:'',context:{}}){
 const card=$('rule-group-template').content.firstElementChild.cloneNode(true);
 card.dataset.groupId=group.id;
 window.TreasuryApplyGlossary?.(card);
 for(const element of card.querySelectorAll('[data-text]')){
  element.dataset.text=element.dataset.text||element.textContent.trim();element.textContent=tr(element.dataset.text);
 }
 const name=card.querySelector('[data-rule-name]');
 name.value=group.name;name.required=true;
 for(const input of card.querySelectorAll('[data-rule-field]'))setRuleValue(input,group.context?.[input.dataset.ruleField]||'');
 setIntervals(card,group.context);
 setMethods(card,group.context?.methods);
 card.querySelector('[data-remove-rule-group]').onclick=()=>{
  if(pendingFiles)return;
  for(const file of files)if(file.groupId===group.id)file.groupId='';
  card.remove();syncGroups();renderAttachments();markDirty();
 };
 bindRuleUpload(card,group.id);
 $('rule-groups').append(card);syncGroups();return name;
}
function setGroups(groups=[]){
 $('rule-groups').replaceChildren();
 for(const group of groups)addGroup(group);
 syncGroups();
}
$('add-rule-group').onclick=()=>{addGroup().focus();markDirty();};
function screenshotPreview(image,marker,onMark){
 const wrap=document.createElement('div'),pin=document.createElement('span');
 wrap.className='screenshot-preview';pin.className='screenshot-marker';
 function position(point){
  pin.hidden=!point;
  if(point){pin.style.left=100*point.x+'%';pin.style.top=100*point.y+'%';}
 }
 position(marker);wrap.append(image,pin);
 if(onMark){
  wrap.dataset.editable='';
  image.onclick=e=>{
   const bounds=image.getBoundingClientRect();
   const point={x:(e.clientX-bounds.left)/bounds.width,y:(e.clientY-bounds.top)/bounds.height};
   position(point);onMark(point);
  };
 }
 return wrap;
}

function renderSelection(){const root=$('research-options');const scroll=root.scrollTop;root.replaceChildren();for(const family of [...new Set(filtered().map(s=>s.family))]){const group=filtered().filter(s=>s.family===family),heading=document.createElement('div'),name=document.createElement('strong'),toggle=document.createElement('button');heading.className='strategy-option';name.textContent=tr(familyNames[family]||family);toggle.type='button';toggle.disabled=!!active()||legacy()||mode()==='live';toggle.textContent=group.every(s=>selected.has(s.id))?tr('Clear'):tr('All');toggle.onclick=()=>{const all=group.every(s=>selected.has(s.id));for(const s of group)all?selected.delete(s.id):selected.add(s.id);renderSelection();};heading.append(name,toggle);root.append(heading);for(const s of group){const row=document.createElement('div'),l=document.createElement('label'),i=document.createElement('input'),span=document.createElement('span'),edit=document.createElement('button');row.className='strategy-option';i.type='checkbox';i.checked=selected.has(s.id);i.value=s.id;i.disabled=!!active()||legacy()||mode()==='live';i.onchange=()=>{i.checked?selected.add(s.id):selected.delete(s.id);renderSelection();};const saved=active()?arena.rows.find(x=>x.id===s.id)?.definition:null,authored=useAuthoredRevisions&&$('research-author').value===s.approvedAuthor&&s.activeRevision>1,def=saved||(authored?s.definition:s.paperOptimized);span.textContent=s.author.name+' · '+s.id+' · '+(def?.title||s.definition.title)+' · '+(saved?tr('Saved snapshot'):'r'+def.version)+(s.external?' · '+tr('External data required'):'');edit.type='button';edit.textContent=tr('Edit');edit.setAttribute('aria-label','Edit '+s.id);edit.onclick=()=>openStrategy(s.id);l.append(i,span);row.append(l);if(s.family!=='IB')row.append(edit);root.append(row);}}root.scrollTop=scroll;renderPlan();}
let wasLocked=false,preparation=null,prepKey='',prepBusy=false;
const preparationKey=()=>JSON.stringify([wallet()?.id,'paper_optimized',[...selected].sort(),selectedRevisions()]);
const detected=()=>prepKey===preparationKey()&&preparation?.ready===true&&Date.now()-preparation.checkedAt<45000;
async function checkPreparation(){if(prepBusy||active()||legacy()||!wallet()||!selected.size||document.hidden)return;const key=preparationKey();prepBusy=true;try{const r=await api({action:'prepare_status',connectionId:wallet().id,variant:'paper_optimized',ids:[...selected],revisions:selectedRevisions()});if(key===preparationKey()){preparation=r.preparation;prepKey=key;}}catch{preparation=null;prepKey='';}finally{prepBusy=false;renderPlan();}}

function renderPlan(){
 $('research-author').disabled=!!active()||legacy();
 const cap=Number($('research-capital').value),n=selected.size,locked=!!active()||legacy(),live=mode()==='live';status('research-picked',n+' / '+current().length+' '+tr('selected'));status('research-total',money(legacy()?classic.capital:active()?arena.allocated:(Number.isFinite(cap)?cap:0)*n));status('research-budget-label',locked?'Allocated virtual capital':'Planned virtual budget');if(locked&&!wasLocked)$('research-picker').open=false;wasLocked=locked;$('research-start').hidden=false;$('research-begin').hidden=locked||live;$('research-capital').disabled=locked||live;$('research-legacy-profile').hidden=!active()||arena.mode==='paper_optimized';$('research-all').disabled=locked||live;$('research-none').disabled=locked||live;$('research-stop').hidden=!locked;$('research-live-notice').hidden=!live;status('research-mode-label',live?'LIVE · READ ONLY':nativeWallet()?'TREASURY PAPER':'DEMO SESSION');$('demo-preparation').hidden=locked||live;const p=prepKey===preparationKey()?preparation:null;status('demo-detected',detected()?'Detected · demo ready':!wallet()?demoWalletHint():p&&!p.feed?'Wallet online · waiting for fresh XAUUSD quotes':p&&!p.clock?(nativeWallet()?'Waiting for verified UTC data':'Waiting for verified broker clock alignment'):p?'Waiting for continuous market candles':'Waiting for data detection');const ready=p?.strategies?.filter(s=>s.ready).length??0,missing=p?.strategies?.filter(s=>s.reason==='external').length??0;status('demo-source-status',p?ready+'/'+n+' '+tr(p.feed&&p.clock?'data-ready strategies':'strategy prerequisites met · feed or clock pending')+' · XAG/USD '+(p.silver.ready?tr('Detected'):p.silver.count?tr('Waiting for aligned candles'):tr('Waiting for source'))+' · '+missing+' '+tr('external strategies waiting'):'');$('research-begin').disabled=writing||sessionSyncFailed||!detected()||!wallet()||!n||cap<100||cap>10000||!Number.isFinite(cap)||locked||live;if(!writing)status('research-message',locked?'Virtual demo running · no broker orders':live?'Live wallet is read-only. Real orders are disabled.':!wallet()?demoWalletHint():(Date.now()-Date.parse(wallet()?.tick_at||0)>45000?'Wallet online · demo waits for fresh quotes':(nativeWallet()?'Treasury Paper · virtual capital · no broker login':'Virtual capital · no real funds reserved.')));}
function cell(row,v){const x=document.createElement('td');x.textContent=v;row.append(x);}
function signedMoney(n){return (n>0?'+':n<0?'−':'')+money(Math.abs(n));}
function pnlClass(n){return n>0?'positive':n<0?'negative':'neutral';}
function strategyStatus(s,a){
 if(a.stoppedAt)return 'Frozen';
 if(s.external)return 'External data required';
 if(s.halted||s.dayHalted)return 'Risk limit';
 if(s.position)return 'Position open';
 if(!a.quotes)return 'Waiting for first fresh quote';
 if(Date.now()-a.lastTick>90000)return 'Waiting for feed';
 return String(s.reason||'waiting_for_setup').replaceAll('_',' ');
}
function renderTrades(){
 const root=$('research-trades'),scroll=root.scrollTop;root.replaceChildren();let rows=[];
 const monitor=$('research-monitor-count');
 if(active()&&!legacy()){
  const a=arena;
  monitor.textContent=a.rows.length+' '+tr('strategies')+' · '+a.open+' '+tr('open')+' / '+a.trades+' '+tr('closed');
  if(tradeTab==='strategies'){
   const table=document.createElement('table'),head=document.createElement('thead'),h=document.createElement('tr'),body=document.createElement('tbody');table.className='strategy-monitor-table';
   for(const label of ['Strategy','P&L','Trades']){const th=document.createElement('th');th.textContent=tr(label);h.append(th);}head.append(h);table.append(head,body);
   for(const s of a.rows){
    const row=document.createElement('tr'),identity=document.createElement('td'),code=document.createElement('button'),reason=document.createElement('small'),profit=document.createElement('td'),value=document.createElement('strong'),sub=document.createElement('small'),count=document.createElement('td');
    code.type='button';code.className='monitor-strategy-link';code.textContent=s.id+' · r'+s.version;code.title=s.title;code.setAttribute('aria-label',tr('Edit')+' '+s.id+' '+s.title);code.onclick=()=>openStrategy(s.id);
    reason.textContent=tr(strategyStatus(s,a));reason.title=s.title+' · '+reason.textContent;
    const name=document.createElement('span');name.className='monitor-strategy-name';name.textContent=s.title;name.title=s.title;identity.append(code,name,reason);const net=s.equity-a.capitalPerStrategy;
    value.textContent=signedMoney(net);value.className=pnlClass(net);sub.textContent=(s.returnPct>0?'+':'')+fmt(s.returnPct)+'%';profit.append(value,sub);
    count.textContent=(s.position?1:0)+' / '+s.trades;count.title=tr('Open')+' / '+tr('Closed');row.append(identity,profit,count);body.append(row);
   }
   root.append(table);root.scrollTop=scroll;return;
  }
  rows=a.rows.flatMap(s=>[...(s.position?[{...s.position,id:s.id,open:true,pnl:s.equity-a.capitalPerStrategy-s.realized}]:[]),...s.recent.map(t=>({...t,id:s.id,open:false}))]);
 }else if(legacy()){
  monitor.textContent=classic.groups.length+' '+tr('strategies');
  if(tradeTab==='strategies'){for(const g of classic.groups){const p=document.createElement('p');p.textContent=g.title||g.strategyId||'Archived GOLD';root.append(p);}root.scrollTop=scroll;return;}
  rows=[...(classic.positions||[]).map(t=>({...t,id:t.title||'Archived GOLD',open:true})),...(classic.trades||[]).map(t=>({...t,id:t.title||'Archived GOLD',open:false}))];
 }else monitor.textContent='0 '+tr('strategies')+' · 0 '+tr('open')+' / 0 '+tr('closed');
 for(const t of rows.filter(t=>t.open===(tradeTab==='open')).sort((a,b)=>(b.closedAt||b.openedAt)-(a.closedAt||a.openedAt)).slice(0,100)){
  const row=document.createElement('div'),id=document.createElement('span'),direction=document.createElement('span'),pnl=document.createElement('strong');row.className='monitor-trade-row';id.textContent=t.id;direction.textContent=t.side===1||t.side==='long'?'LONG':'SHORT';pnl.textContent=signedMoney(t.pnl??0);pnl.className=pnlClass(t.pnl??0);row.append(id,direction,pnl);root.append(row);
 }
 if(!root.children.length){const p=document.createElement('p');p.textContent=tr(!active()&&!legacy()?'Session offline · past results in Control Center':'No trades');root.append(p);}root.scrollTop=scroll;
}
function renderSession(){
 const a=window.TreasurySessionDisplay.current(arena,classic),t=window.TreasurySessionDisplay.totals(a);
 window.dispatchEvent(new CustomEvent('treasury:arena-markers',{detail:active()?arena:null}));
 document.body.dataset.researchActive='true';document.body.dataset.sessionState=sessionSyncFailed?'unknown':a?'running':'offline';$('research-top-session').hidden=false;
 status('research-status',sessionSyncFailed?'Sync unavailable · last confirmed values':!a?'Offline':a.stopRequested?'Stop requested':!legacy()&&a.quotes===0?'Waiting for first fresh quote':Date.now()-a.lastTick>90000?'Waiting for feed':'Running');
 status('research-equity',money(t.equity)+' / '+money(t.allocated));status('research-pnl',signedMoney(t.pnl)+' · '+fmt(t.pct)+'%');status('research-top-pnl',signedMoney(t.pnl));$('research-top-pnl').className=pnlClass(t.pnl);status('research-top-equity',fmt(t.pct)+'%'+(sessionSyncFailed?' · '+tr('stale'):''));
 status('research-count',t.strategies+' '+tr('strategies')+' · '+t.trades+' '+tr('closed')+' / '+t.open+' '+tr('open'));status('research-tick',a&&a.quotes!==0&&a.lastTick?new Date(a.lastTick).toLocaleString():'—');
 const h=a?.historyPolicy;status('research-feed-label',!a?'Session offline · market feed independent':legacy()?'Classic paper session':h?.clock?'History aligned · '+h.clock.matched+'/'+h.clock.compared+' M1 matches · '+Object.entries(a.historyCoverage||{}).map(([tf,x])=>'M'+tf+' '+x.contiguous+'/'+x.count).join(' / '):'History clock awaiting corroboration');
 renderTrades();renderPlan();renderResults(viewing||(arena&&inAccountScope(arena)?arena:null));
}
function renderResults(a){const root=$('library-results');root.replaceChildren();if(!a)return;for(const s of [...a.rows].sort((a,b)=>a.id.localeCompare(b.id))){const row=document.createElement('tr'),td=document.createElement('td'),b=document.createElement('button');b.type='button';b.textContent=s.id+' r'+s.version+' · '+s.title;b.onclick=()=>{$('library-trade-detail').hidden=false;$('library-trade-detail').textContent=JSON.stringify({definition:s.definition,decisions:s.decisions,position:s.position,recent:s.recent},null,2);};td.append(b);row.append(td);const account=document.createElement('td'),badge=document.createElement('span');badge.className='comparison-account-pill';badge.textContent=a.author?.name||viewer?.name||tr('Unknown');account.append(badge);row.append(account);cell(row,money(s.equity));cell(row,money(s.equity-a.capitalPerStrategy));cell(row,s.trades+' / '+(s.position?1:0));cell(row,s.winRate==null?'—':fmt(100*s.winRate));cell(row,fmt(s.profitFactor));cell(row,fmt(s.maxDD));cell(row,tr(s.reason.replaceAll('_',' ')));root.append(row);}}
function menu(actions){const d=document.createElement('details'),sum=document.createElement('summary'),root=document.createElement('div');d.className='parameter-menu';sum.textContent='⋯';sum.setAttribute('aria-label',tr('More actions'));root.className='parameter-actions';for(const [label,fn] of actions){const b=document.createElement('button');b.type='button';b.textContent=tr(label);b.onclick=()=>{d.open=false;fn();};root.append(b);}d.append(sum,root);return d;}
function field(tag,value,onchange,placeholder){const el=document.createElement(tag);el.value=value??'';if(placeholder)el.placeholder=tr(placeholder);el.oninput=()=>{onchange(el.value);observationDirty=true;};return el;}
const markDirty=()=>{observationDirty=true;};
const riskSpec={riskPct:['Risk %',.01,.5,.01],stopATR:['Stop ATR',.5,3,.01],targetR:['Target R',.5,4,.01],holdMin:['Hold min',1,720,1],maxCostFraction:['Max cost / target',.01,.2,.01]};
function engineCards(def){const root=$('engine-parameters');root.replaceChildren();for(const k of keys){const [label,min,max,step]=riskSpec[k],card=document.createElement('div'),head=document.createElement('div'),title=document.createElement('strong');card.className='parameter-card';head.className='parameter-head';title.append(window.TreasuryTechnicalTerm?.(({riskPct:'Risk per trade',stopATR:'ATR stop',targetR:'Target (R)',holdMin:'Max hold',maxCostFraction:'Cost cap'})[k],label)||document.createTextNode(tr(label)));const input=field('input',def.risk[k],v=>{engineDefinition.risk[k]=Number(v);});input.id='lib-'+k;input.type='number';input.min=min;input.max=k==='riskPct'&&def.profile==='paper_v2'?1:max;input.step=step;input.required=true;input.setAttribute('aria-label',label);const note=field('textarea',engineNotes[k]||'',v=>{engineNotes[k]=v;},'Parameter annotation');note.maxLength=2000;head.append(title,menu([['Edit',()=>input.focus()],['Replace with baseline',()=>{input.value=detail.base.risk[k];engineDefinition.risk[k]=Number(input.value);markDirty();}],['Clear annotation',()=>{note.value='';engineNotes[k]='';markDirty();}]]));card.append(head,input,note);root.append(card);}}
function renderDetail(d){detail=d;const head=d.revisions[0],def=head?.definition||d.base,archived=d.base.family==='GOLD'||Boolean(registry.find(s=>s.id===d.base.id)?.archived),fixed=d.base.family==='IB';$('library-load-v2').hidden=!d.paperV2||archived;$('library-load-v2').onclick=()=>{const v=d.revisions.find(r=>r.definition.profile==='paper_v2')?.definition||d.paperV2;engineDefinition=JSON.parse(JSON.stringify(v));engineCards(engineDefinition);$('observation-title').value=v.title;$('library-edit-desk').value=v.desk;$('library-thesis').value=v.thesis||'Paper V2 experimental candidate';status('library-meta',v.id+' · PAPER V2 · '+tr('Editable candidate'));markDirty();};engineDefinition=JSON.parse(JSON.stringify(def));status('library-meta',def.id+' · '+def.family+' · M'+def.tf+' · '+tr('Head revision')+' '+def.version+(archived?' · '+tr('Archived'):fixed?' · '+tr('Frozen experimental definition'):''));$('parameter-details').hidden=archived||fixed;$('review-details').hidden=archived||fixed;$('observation-title').value=def.title;opts('library-edit-desk',Object.keys(desks).map(x=>[x,x]));$('library-edit-desk').value=def.desk;$('library-edit-desk').disabled=def.signal==='orb'||archived;engineCards(def);$('library-entry-notes').value=def.entryNotes||'';$('library-exit-notes').value=def.exitNotes||'';$('library-thesis').value=def.thesis||def.title;opts('library-review-rev',[[String(d.base.version),'r1 · baseline'],...d.revisions.map(r=>[String(r.revision),'r'+r.revision])]);$('library-review-rev').value=String(def.version);
 const root=$('library-revisions');root.replaceChildren();for(const r of [{revision:1,definition:d.base,rationale:'Baseline'},...d.revisions]){const x=document.createElement('details'),sum=document.createElement('summary'),pre=document.createElement('pre');sum.textContent='r'+r.revision+' · '+r.definition.title+' · '+(r.author?.name||registry.find(s=>s.id===d.base.id)?.author?.name||tr('Unknown'));pre.textContent=JSON.stringify({definition:r.definition,rationale:r.rationale},null,2);x.append(sum,pre);root.append(x);}renderReviews();}
function renderParameters(){const root=$('research-parameters');root.replaceChildren();for(const p of parameters){const card=document.createElement('div'),head=document.createElement('div'),title=document.createElement('strong');card.className='parameter-card research-parameter-row';head.className='parameter-head';title.textContent=p.name||tr('New parameter');const name=field('input',p.name,v=>{p.name=v;title.textContent=v||tr('New parameter');},'Parameter name');name.required=true;name.maxLength=100;let value;if(p.choices.length){value=document.createElement('select');for(const v of ['' ,...p.choices])value.add(new Option(v||tr('Select option'),v));value.value=p.value;value.onchange=()=>{p.value=value.value;markDirty();};}else value=field('input',p.value,v=>{p.value=v;},'Value');const note=field('textarea',p.note,v=>{p.note=v;},'Parameter annotation');note.maxLength=2000;head.append(title,menu([['Edit',()=>name.focus()],['Replace value',()=>{p.value='';markDirty();renderParameters();}],['Delete parameter',()=>{if(confirm(tr('Delete parameter?'))){parameters=parameters.filter(x=>x!==p);markDirty();renderParameters();}}]]));card.append(head,name,value,note);
 const choices=document.createElement('div');for(const [idx,c] of p.choices.entries()){const row=document.createElement('div'),f=field('input',c,v=>{const old=p.choices[idx];p.choices[idx]=v;if(p.value===old)p.value=v;},'Option');row.className='choice-editor';f.onchange=()=>renderParameters();const actions=menu([['Edit',()=>f.focus()],['Replace',()=>{f.focus();f.select();}],['Delete option',()=>{if(p.value===p.choices[idx])p.value='';p.choices.splice(idx,1);markDirty();renderParameters();}]]);row.append(f,actions);choices.append(row);}
 const add=document.createElement('button');add.type='button';add.textContent=tr('+ Add option');add.onclick=()=>{if(p.choices.length>=30)return;let v='Option '+(p.choices.length+1);while(p.choices.includes(v))v+=' +';p.choices.push(v);if(!p.choices.includes(p.value))p.value='';markDirty();renderParameters();};card.append(choices,add);root.append(card);}}
async function convertFile(file){if(file.size>15000000)throw Error('File exceeds 15 MB');let mime=file.type,base64,preview=null;
 if(['image/png','image/jpeg','image/webp'].includes(mime)){const im=await createImageBitmap(file),canvas=document.createElement('canvas'),scale=Math.min(1,1400/Math.max(im.width,im.height));canvas.width=Math.max(1,Math.round(im.width*scale));canvas.height=Math.max(1,Math.round(im.height*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(im,0,0,canvas.width,canvas.height);im.close();for(const q of [.8,.65,.5,.35,.2]){base64=canvas.toDataURL('image/jpeg',q).split(',')[1];if(base64.length<=200000)break;}if(base64.length>200000)throw Error('Image too large after compression');mime='image/jpeg';preview=canvas;}
 else{const ext=file.name.toLowerCase().split('.').at(-1),types={pdf:'application/pdf',txt:'text/plain',csv:'text/csv',json:'application/json'};mime=types[ext];if(!mime||file.size>600000)throw Error('Unsupported or oversized attachment');const bytes=new Uint8Array(await file.arrayBuffer());let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));base64=btoa(raw);}
 return {name:file.name.slice(0,180),mime,base64,note:'',preview};}
function fileOperation(active){
 pendingFiles+=active?1:-1;
 $('observation-save').disabled=pendingFiles>0||writing;
}
function bindRuleUpload(card,groupId){
 const input=card.querySelector('[data-rule-upload]');
 const message=card.querySelector('[data-rule-upload-status]');
 input.onchange=async()=>{
  const seq=imageSeq,items=[...input.files];
  input.value='';fileOperation(true);message.textContent='';
  try{
   for(const file of items){
    const converted=await convertFile(file);
    if(seq!==imageSeq)return;
    if(files.length>=8)throw Error('Maximum 8 files');
    if(files.reduce((size,f)=>size+f.base64.length,0)+converted.base64.length>800000)throw Error('Combined file size exceeds limit');
    files.push({...converted,groupId});markDirty();renderAttachments();
   }
   message.textContent=tr('Files ready');
  }catch(error){message.textContent=tr(error.message);}
  finally{fileOperation(false);}
 };
}
bindRuleUpload($('main-rule-group'),'');
function renderAttachments(){
 const containers=new Map([['',$('main-rule-group')],...[...$('rule-groups').children].map(card=>[card.dataset.groupId,card])]);
 for(const card of containers.values())card.querySelector('[data-rule-attachments]').replaceChildren();
 for(const f of files){
  const group=containers.get(f.groupId)||containers.get('');
  const card=document.createElement('div'),head=document.createElement('div'),name=document.createElement('strong');
  const note=field('textarea',f.note,value=>{f.note=value;},'Notes for this file');
  note.rows=2;note.maxLength=3000;
  card.className='attachment-card';head.className='parameter-head';name.textContent=f.name;
  const replace=document.createElement('input');
  replace.type='file';replace.accept=group.querySelector('[data-rule-upload]').accept;replace.hidden=true;
  replace.onchange=async()=>{
   const file=replace.files[0],seq=imageSeq;
   if(!file)return;
   fileOperation(true);
   try{
    const updated=await convertFile(file);
    if(seq!==imageSeq||!files.includes(f))return;
    if(files.filter(a=>a!==f).reduce((size,a)=>size+a.base64.length,0)+updated.base64.length>800000)throw Error('Combined file size exceeds limit');
    files[files.indexOf(f)]={...updated,note:f.note,groupId:f.groupId};
    markDirty();renderAttachments();
   }catch(error){group.querySelector('[data-rule-upload-status]').textContent=tr(error.message);}
   finally{fileOperation(false);}
  };
  head.append(name,menu([
   ['Edit note',()=>note.focus()],
   ['Replace file',()=>replace.click()],
   ['Remove file',()=>{files=files.filter(file=>file!==f);markDirty();renderAttachments();}]
  ]),replace);
  const preview=f.preview||document.createElement('div');
  if(!f.preview){preview.className='file-label';preview.textContent=f.mime+' · '+Math.round(f.base64.length*.75/1024)+' KB';}
  card.append(head,f.preview?screenshotPreview(preview,f.marker,point=>{f.marker=point;markDirty();}):preview,note);
  group.querySelector('[data-rule-attachments]').append(card);
 }
}
function renderReviews(){const root=$('library-reviews');root.replaceChildren();if(!detail)return;const rev=Number($('library-review-rev').value),r=detail.revisions.find(x=>x.revision===rev),notes=detail.reviews.filter(x=>x.revision===rev),decided=notes.some(x=>x.kind!=='note');for(const b of $('library-review-form').querySelectorAll('button[data-kind]'))b.disabled=b.dataset.kind!=='note'&&(!viewer?.canReview||!r||r.own||decided);for(const n of notes.filter(inAccountScope)){const d=document.createElement('div'),s=document.createElement('small'),p=document.createElement('p');d.className='library-record';s.textContent=n.kind.replaceAll('_',' ')+' · '+(n.author?.name||tr('Unknown'))+' · '+new Date(n.created_at).toLocaleString();p.textContent=n.content;d.append(s,p);root.append(d);}}
async function loadDetail(id){const seq=++detailSeq;if(!id)return;try{const d=(await api({action:'library_detail',strategyId:id})).detail;if(seq===detailSeq&&observationTarget?.id===id){renderDetail(d);status('library-status','');}}catch(e){status('library-status',e.message);}}
function clearImage(){imageSeq++;files=[];parameters=[];engineNotes={};engineDefinition=null;for(const message of document.querySelectorAll('[data-rule-upload-status]'))message.textContent='';
 renderAttachments();renderParameters();}
function builderTab(next){const previousTab=tab;tab=next;
 const performance=['results','history'].includes(next);
 $('history-shared-controls').hidden=!performance;
 if(performance)window.dispatchEvent(new CustomEvent('treasury:performance-open'));
 $('session-history-nav').setAttribute('aria-pressed',String(performance));
 const builderNav=document.querySelector('[data-nav-workspace="strategy"]');
 builderNav.setAttribute('aria-pressed',String(!performance));
 builderNav.classList.toggle('active',!performance);
 $('builder-tabs').hidden=performance;
 $('performance-tabs').hidden=!performance;
 $('library-title').textContent=tr(performance?'Strategy Control Center':'Strategy Builder');
 $('library-meta').hidden=next!=='edit';
 document.body.dataset.libraryTab=next;window.dispatchEvent(new Event('treasury:library-tab'));
 if(next==='all'){if(previousTab!=='all')document.querySelector('[data-account-scope=all]')?.click();loadObservations();renderCatalogue();}
 for(const b of document.querySelectorAll('[data-library-tab]'))b.setAttribute('aria-pressed',String(b.dataset.libraryTab===next));for(const panel of document.querySelectorAll('[data-library-panel]'))panel.hidden=panel.dataset.libraryPanel!==next;$('legacy-research-archive').hidden=next!=='evidence';if(next==='evidence')loadEvidence();}
function openStrategy(id=null){if(writing||pendingFiles)return;if(observationDirty&&!confirm(tr('Discard unsaved note?')))return;const s=registry.find(x=>x.id===id);replaces=null;observationTarget=s?{id:s.id,revision:s.activeRevision}:null;detail=null;detailSeq++;$('library-select').value=s?.id||'';$('builder-strategy-link').value='';$('builder-strategy-link-field').hidden=!!s;status('observation-context',s?s.id+' · '+s.definition.title+' · r'+s.activeRevision:tr('New idea'));status('library-meta','');$('parameter-details').hidden=true;$('review-details').hidden=true;$('observation-title').value='';$('observation-note').value='';setContext();setGroups();clearImage();observationDirty=false;status('observation-status','');document.querySelector('[data-nav-workspace="strategy"]')?.click();builderTab('edit');if(s)loadDetail(s.id).then(loadObservations);else loadObservations();$('library-builder').scrollIntoView({block:'start'});}
function downloadFile(data,name,type){const u=URL.createObjectURL(new Blob([data],{type})),l=document.createElement('a');l.href=u;l.download=name;l.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
function downloadJson(data,name){downloadFile(JSON.stringify(data,null,2),name,'application/json');}
function researchExport(item){
 const p=item.payload;
 const context=p.context||{};
 const rows=[
  ['Title',p.title],['Author',item.author?.name],['Instrument','XAUUSD'],
  ['Existing strategy',p.strategyId],['Revision',p.revision],['Reference source',p.strategySource],['Observation',p.note],...(p.chart?[['Chart time (UTC)',new Date(p.chart.t).toISOString()],['Chart price',p.chart.price],['Annotation type',p.chart.kind]]:[]),
  ...contextKeys.map(key=>[key,context[key]]),['Methods',context.methods?.join(', ')],
  ...(p.groups||[]).flatMap(group=>[...contextKeys.map(key=>[group.name+' / '+key,group.context[key]]),[group.name+' / Methods',group.context.methods?.join(', ')]]),
  ...(p.parameters||[]).map(parameter=>['Parameter: '+parameter.name,parameter.value,parameter.note]),
  ...(p.files||[]).map(file=>['Attachment',file.name,[file.note,p.groups?.find(group=>group.id===file.groupId)?.name].filter(Boolean).join(' · '),
   file.marker?'Marker at '+Math.round(file.marker.x*100)+'% from left, '+Math.round(file.marker.y*100)+'% from top':''])
 ];
 const prompt=[
  'Turn this XAUUSD strategy idea into a testable paper-trading specification.',
  'Use the notes and the attached original screenshots. Marker coordinates are percentages from the top-left corner of the image.',
  'Separate explicit rules from interpretations. Identify missing inputs and ask concise questions instead of guessing.',
  'Specify up to three chart intervals, methods, market hours and time zone, entry trigger, invalidation, exits, risk, and situations to avoid.',
  'Propose a replay and forward demo test with fees, spread and slippage. Keep the idea in draft until reviewed.',
  '',...rows.filter(row=>row[1]).map(([key,...values])=>key+': '+values.filter(Boolean).join(' | '))
 ].join('\n');
 const quote=value=>{
  const text=String(value??'');
  const safe=/^\s*[=+@-]|^[\t\r\n]/.test(text)?"'"+text:text;
  return '"'+safe.replaceAll('"','""')+'"';
 };
 const csv=[['Field','Value','Note','Marker'],...rows].map(row=>
  Array.from({length:4},(_,i)=>quote(row[i])).join(',')
 ).join('\r\n');
 return {csv,prompt};
}
const processingLabels={queued:'Draft · queued',processing:'Processing',needs_input:'Needs clarification',developed:'Developed · validation pending',pending_review:'Validated · awaiting demo approval',ready_demo:'Ready for Demo',failed:'Processing failed',archived:'Archived'};
function processingLabel(record){const p=record.processing;const node=document.createElement('small');node.className='research-processing-state';const next=p?.nextCheckAt?new Date(p.nextCheckAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}):'—';node.textContent=tr(processingLabels[p?.state]||processingLabels.queued)+(p?.state==='ready_demo'?' · '+tr('Live execution disabled'):p?.schedulePaused?' · '+tr('Scheduled review paused'):' · '+tr('Next scheduled check (estimate)')+': '+next)+(p?.summary?' · '+p.summary:'');return node;}
async function loadObservations(){const seq=++observationSeq,root=$('observation-list');try{const r=await api(null,'?observations=');if(seq!==observationSeq)return;root.replaceChildren();const chartNotes=$('saved-chart-notes');chartNotes.replaceChildren();if(observationTarget&&!observationDirty&&!parameters.length){const saved=r.observations.find(x=>x.payload.schemaVersion===2&&x.payload.strategyId===observationTarget.id);if(saved){parameters=(saved.payload.parameters||[]).filter(x=>!x.id.startsWith('engine:'));engineNotes=Object.fromEntries((saved.payload.parameters||[]).filter(x=>x.id.startsWith('engine:')).map(x=>[x.id.slice(7),x.note]));renderParameters();if(engineDefinition&&detail)engineCards(engineDefinition);}}accountScope.register(null,r.observations.map(item=>item.author));for(const item of r.observations.filter(inAccountScope)){const p=item.payload,card=document.createElement('article'),h=document.createElement('strong'),meta=document.createElement('small'),note=document.createElement('p'),exporter=document.createElement('button');card.className='observation-card';h.textContent=p.title;meta.textContent=(p.strategyId?p.strategyId+' r'+p.revision:'New idea')+' · '+new Date(item.created_at).toLocaleString();const byline=document.createElement('span');byline.className='comparison-account-pill';byline.textContent=item.author?.name||'Member';meta.append(' ',byline);note.textContent=p.note;card.append(h,document.createElement('br'),meta,processingLabel(item),note);if(p.screenshot){const im=document.createElement('img');im.src='/api/gold/arena?image='+encodeURIComponent(item.id);im.alt='Saved research screenshot';im.loading='lazy';card.append(im);}for(const [name,context] of [[tr('Main rules'),p.context],...(p.groups||[]).map(group=>[group.name,group.context])]){
 if(!context?.mediaUrl&&!context?.mediaNote)continue;
 const media=document.createElement('p');
 media.append(document.createTextNode(tr('Media usage')+' · '+name+' · '));
 try{
  const url=new URL(context.mediaUrl);
  if(['https:','http:'].includes(url.protocol)){
   const link=document.createElement('a');
   link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';link.textContent=url.hostname;
   media.append(link,document.createTextNode(' '));
  }
 }catch{}
 media.append(document.createTextNode(context.mediaNote||''));card.append(media);
}
const attachmentSections=new Map();
for(const [index,f] of (p.files||[]).entries()){
 const groupId=f.groupId||'';
 if(!attachmentSections.has(groupId)){
  const section=document.createElement('section');
  section.className='saved-rule-attachments';
  const title=document.createElement('strong');
  title.textContent=p.groups?.find(group=>group.id===groupId)?.name||tr('Main rules');
  section.append(title);card.append(section);attachmentSections.set(groupId,section);
 }
 const section=attachmentSections.get(groupId);
 const label=document.createElement('p');label.textContent=[f.name,f.note].filter(Boolean).join(' · ');section.append(label);if(f.mime==='image/jpeg'){const im=document.createElement('img');im.src='/api/gold/arena?image='+encodeURIComponent(item.id)+'&index='+index;im.alt=f.name;im.loading='lazy';section.append(screenshotPreview(im,f.marker));}else{const link=document.createElement('a');link.href='/api/gold/arena?file='+encodeURIComponent(item.id)+'&index='+index;link.download=f.name;link.textContent=tr('Download attachment');section.append(link);}}if(p.parameters?.length){const pre=document.createElement('pre');pre.textContent=JSON.stringify(p.parameters,null,2);card.append(pre);}const edit=document.createElement('button');edit.type='button';edit.textContent=tr('Edit');edit.onclick=async()=>{if(writing||pendingFiles||observationDirty&&!confirm(tr('Discard unsaved note?')))return;try{const j=await api(null,'?observation='+encodeURIComponent(item.id)),saved=j.observation.payload;observationDirty=false;openStrategy(saved.linkOnly?null:saved.strategyId||null);if(saved.linkOnly)selectBuilderLink(saved);else if(saved.strategyId)await loadDetail(saved.strategyId);replaces=item.id;$('observation-title').value=saved.title;$('observation-note').value=saved.note;setContext(saved.context);setGroups(saved.groups);$('observation-context-fields').open=true;parameters=(saved.parameters||[]).filter(x=>!x.id.startsWith('engine:'));engineNotes=Object.fromEntries((saved.parameters||[]).filter(x=>x.id.startsWith('engine:')).map(x=>[x.id.slice(7),x.note]));if(saved.definition&&engineDefinition){engineDefinition.risk={...engineDefinition.risk,...saved.definition.risk};$('library-edit-desk').value=saved.definition.desk;$('library-thesis').value=saved.definition.thesis;$('library-entry-notes').value=saved.definition.entryNotes||'';$('library-exit-notes').value=saved.definition.exitNotes||'';}if(engineDefinition&&detail)engineCards(engineDefinition);files=(saved.files||[]).map((f,i)=>{const preview=f.mime==='image/jpeg'?document.createElement('img'):null;if(preview){preview.src='/api/gold/arena?image='+encodeURIComponent(item.id)+'&index='+i;preview.alt=f.name;}return {...f,preview};});if(saved.screenshot&&!files.length){const preview=document.createElement('img');preview.src='/api/gold/arena?image='+encodeURIComponent(item.id);preview.alt='Screenshot';files=[{...saved.screenshot,name:'screenshot.jpg',note:'',preview}];}observationDirty=true;renderAttachments();renderParameters();status('observation-status','Editing saved strategy');}catch(e){status('observation-status',e.message);}};
if(p.chart){
 const chart=document.createElement('p');
 chart.textContent=new Date(p.chart.t).toLocaleString()+' · '+money(p.chart.price)+' · '+tr(p.chart.kind);
 card.append(chart);
}
if(p.tradeReview){const marker=p.tradeReview;card.append(document.createTextNode(' · '+new Date(marker.t).toLocaleString()+' · '+marker.price+(marker.queue?' · AI queue':'')));}
if(item.own){
 const manage=document.createElement('details'),summary=document.createElement('summary'),remove=document.createElement('button');
 summary.textContent=tr('Manage');remove.type='button';remove.textContent=tr('Delete');
 remove.onclick=async()=>{
  if(!confirm(tr('Remove this strategy idea from the team library?')))return;
  remove.disabled=true;
  try{await api({action:'archive_observation',id:item.id});await loadObservations();}
  catch(e){status('strategy-list-status',e.message);remove.disabled=false;}
 };
 manage.append(summary);if(!p.tradeReview&&!p.chart)manage.append(edit);manage.append(remove);card.append(manage);
}
exporter.type='button';exporter.textContent=tr('Export JSON');exporter.onclick=async()=>{try{const j=await api(null,'?observation='+encodeURIComponent(item.id));downloadJson(j.observation,'treasury-observation-'+item.id+'.json');}catch(e){status('observation-status',e.message);}};card.append(exporter);
const csv=document.createElement('button'),prompt=document.createElement('button');
csv.type=prompt.type='button';csv.textContent=tr('Download CSV');prompt.textContent=tr('Copy ChatGPT prompt');
csv.onclick=()=>downloadFile(researchExport(item).csv,'treasury-strategy-'+item.id+'.csv','text/csv;charset=utf-8');
prompt.onclick=async()=>{try{await navigator.clipboard.writeText(researchExport(item).prompt);status('strategy-list-status','Prompt copied. Attach the screenshots when you paste it into ChatGPT.');}catch(e){status('observation-status',e.message);}};
card.append(csv,prompt);(p.chart?chartNotes:root).append(card);}if(!root.children.length)root.textContent=tr('No strategies for these accounts');if(!chartNotes.children.length)chartNotes.textContent=tr('No chart notes yet');}catch(e){if(seq===observationSeq)status('strategy-list-status',e.message);}}
$('ai-delegate-builder')?.addEventListener('click',()=>{
 const context=readContext(),proposal={strategy:observationTarget?.id||builderLink()?.id||null,revision:observationTarget?.revision||builderLink()?.revision||null,title:$('observation-title').value,note:$('observation-note').value.slice(0,650),rules:Object.fromEntries(Object.entries(context).filter(([k,v])=>v&&!['mediaUrl','mediaNote'].includes(k)).map(([k,v])=>[k,Array.isArray(v)?v.join(', ').slice(0,180):v.slice(0,180)])),parameters:parameters.slice(0,8).map(p=>({name:p.name,value:p.value})),attachmentCount:files.length};
 const question='Develop this draft as a testable hypothesis. Return entry, exit, invalidation, risk constraints and validation plan. Do not modify or approve strategies. Unsaved editor data (text only): '+JSON.stringify(proposal);
 if(question.length>2000){status('observation-status','AI request too long. Shorten the rules or save the draft first.');return;}
 window.dispatchEvent(new CustomEvent('treasury:delegate-ai',{detail:{question}}));
});
window.addEventListener('treasury:ai-proposal',e=>{
 const note=$('observation-note'),addition='\n\n[Unverified AI research proposal — manual review required]\n'+String(e.detail.text||'');
 if(note.value.length+addition.length>12000){status('observation-status','Proposal exceeds editor limit. Copy the relevant portion manually.');return;}
 document.querySelector('[data-nav-workspace="strategy"]').click();builderTab('edit');note.value+=addition;markDirty();status('observation-status','AI proposal appended · not saved');note.focus();
});
$('observation-form').oninput=markDirty;
$('observation-form').onsubmit=async e=>{e.preventDefault();if(writing||pendingFiles||$('observation-save').disabled)return;const target=observationTarget;if(target&&!detail){status('observation-status','Wait for strategy details');return;}writing=true;$('observation-save').disabled=true;try{const custom=[...parameters];if(engineDefinition&&!['GOLD','IB'].includes(detail?.base.family)){for(const k of keys)custom.push({id:'engine:'+k,name:'Engine: '+k,value:String(engineDefinition.risk[k]),note:engineNotes[k]||'',choices:[]});}const def=engineDefinition?{...engineDefinition,title:$('observation-title').value,desk:$('library-edit-desk').value,thesis:$('library-thesis').value||$('observation-note').value.slice(0,4000),entryNotes:$('library-entry-notes').value,exitNotes:$('library-exit-notes').value}:null;await api({action:'save_research',replaces,link:builderLink(),strategyId:target?.id||null,expectedRevision:detail?.revisions[0]?.revision||1,definition:def,research:{title:$('observation-title').value,note:$('observation-note').value,context:readContext(),groups:readGroups(),parameters:custom,files:files.map(({preview,...f})=>f)}});replaces=null;observationDirty=false;status('observation-status','Idea saved · manual review available');$('observation-note').value='';setContext();setGroups();clearImage();if(target)await loadDetail(target.id);else $('observation-title').value='';await loadObservations();}catch(e){status('observation-status',e.message);}finally{writing=false;$('observation-save').disabled=false;refresh();}};
async function loadEvidence(){const root=$('library-evidence-records');try{const r=await fetch('/api/gold/lab',{credentials:'same-origin',cache:'no-store'}),j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'Evidence unavailable');status('library-evidence-status',Number(j.coverage?.ticks||0).toLocaleString()+' '+tr('Broker samples'));root.replaceChildren();accountScope.register(null,j.records.map(record=>record.author));for(const x of j.records.filter(inAccountScope)){const b=document.createElement('button');b.type='button';b.className='library-record';b.textContent=x.kind+' · '+x.title+' · '+(x.author?.name||tr('Unknown'))+' · '+new Date(x.created_at).toLocaleString();b.onclick=async()=>{try{const res=await fetch('/api/gold/lab?id='+encodeURIComponent(x.id),{credentials:'same-origin',cache:'no-store'}),v=await res.json();if(!res.ok||!v.ok)throw Error('Evidence unavailable');$('library-evidence-detail').hidden=false;$('library-evidence-detail').textContent=JSON.stringify(v.record.payload,null,2);}catch(e){status('library-evidence-status',e.message);}};root.append(b);}}catch(e){status('library-evidence-status',e.message);}
 const old=$('archived-gold');old.replaceChildren();for(const s of registry.filter(x=>x.archived&&inAccountScope(x))){const b=document.createElement('button');b.type='button';b.textContent=s.id+' · '+s.title+' · '+s.author.name+' · '+tr('Archived');b.onclick=()=>openStrategy(s.id);old.append(b);}
 const drafts=$('archived-drafts');drafts.replaceChildren();for(const d of draftArchive.filter(inAccountScope)){const b=document.createElement('button');b.type='button';b.textContent=d.payload.title+' · '+(d.author?.name||'Member')+' · r'+d.current_revision;b.onclick=async()=>{try{const j=await api({action:'draft_detail',id:d.id});downloadJson(j.draft,'treasury-draft-'+d.id+'.json');}catch(e){status('library-evidence-status',e.message);}};drafts.append(b);}
 if(classic&&accountScope.matches(viewer)){const b=document.createElement('button');b.type='button';b.textContent=tr('Export last classic demo')+' · '+viewer.name;b.onclick=()=>downloadJson(classic,'treasury-classic-'+classic.id+'.json');old.append(b);}
}
// Refresh status without changing the current unsaved editor contents.
setInterval(()=>{if(!document.hidden&&!writing&&!observationDirty&&tab==='edit')loadObservations();},60000);
let unifiedSignature='',unifiedOpen=new Set(),unifiedClosed=new Set();
function renderCatalogue(){
 const root=$('unified-strategies'),search=$('unified-strategy-search');
 const q=search.value.trim().toLocaleLowerCase();
 const rows=[
 ...registry.filter(s=>!s.archived&&inAccountScope(s)).map(s=>({id:s.id,title:s.definition.title,author:s.author,revision:s.activeRevision,risk:s.definition.risk?.riskPct,status:s.archived?'Archived':s.paperOptimized?'Paper model':'Research',draft:false})),
 ...draftArchive.filter(inAccountScope).map(d=>({id:d.id,title:d.payload.title,author:d.author,revision:d.current_revision,risk:d.payload.riskPct,status:'Research draft',draft:true}))
 ].filter(x=>!q||(x.title+' '+(x.author?.name||'Treasury')).toLocaleLowerCase().includes(q));
 window.TreasuryRenderCatalogue?.({registry:registry.filter(s=>!s.archived&&inAccountScope(s)),desks,analyticalPause,familyNames,openStrategy});
 const archivedRows=registry.filter(s=>s.archived&&inAccountScope(s)&&(!q||(s.definition.title+' '+s.author.name).toLocaleLowerCase().includes(q)));
 status('library-count',rows.length+' '+tr('active strategies'));
 const signature=JSON.stringify([rows,archivedRows.map(s=>[s.id,s.definition.title,s.author,s.activeRevision]),document.documentElement.lang,q]);
 if(signature===unifiedSignature)return;
 unifiedSignature=signature;
 const groups=new Map();
 for(const row of rows){const a=row.author||{id:'',name:'Treasury'};if(!groups.has(a.id))groups.set(a.id,{author:a,rows:[]});groups.get(a.id).rows.push(row);}
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
 root.replaceChildren();
 if(!rows.length)root.append(el('p',tr('No active strategies for this filter.')));
 for(const {author,rows:items} of [...groups.values()].sort((a,b)=>a.author.name.localeCompare(b.author.name))){
  const group=el('details',null,'next-author-group'),summary=el('summary',null,'next-author-summary');
  summary.append(el('strong',author.name),el('span',String(items.length)+' '+tr('strategies'),'next-blue'));
  group.append(summary);group.open=!!q||(!unifiedClosed.has(author.id)&&(unifiedOpen.has(author.id)||items.some(x=>x.draft)));
  group.ontoggle=()=>{if(q)return;if(group.open){unifiedOpen.add(author.id);unifiedClosed.delete(author.id);}else{unifiedOpen.delete(author.id);unifiedClosed.add(author.id);}};
  for(const r of items.sort((a,b)=>a.title.localeCompare(b.title))){
   const card=el('article',null,'next-card'),meta=el('div',null,'next-card-meta');
   meta.append(el('span',author.name),el('span',tr(r.status)));card.append(meta,el('h4',r.title));
   const metrics=el('div',null,'next-metrics');
   for(const [label,value,cls] of [['Risk per trade',r.risk==null?'N/A':r.risk+'%','next-gold'],['Revision',String(r.revision),'next-blue']]){const m=el('div');m.append(el('small',tr(label)),el('strong',value,cls));metrics.append(m);}
   card.append(metrics);
   if(r.draft){const link=el('a',tr('Open strategy'),'next-open');link.href='/api/gold/drafts?id='+encodeURIComponent(r.id);card.append(link);}
   else{const button=el('button',tr('Manage'),'next-open');button.type='button';button.onclick=()=>openStrategy(r.id);card.append(button);}
   group.append(card);
  }
  root.append(group);
 }
 if(archivedRows.length){
  const archive=el('details',null,'next-author-group');
  archive.append(el('summary',tr('Archived strategies')+' ('+archivedRows.length+')'));
  archive.append(el('p',tr('Historical research only. Not available for new Demo sessions.'),'muted'));
  for(const s of archivedRows){const row=el('details',null,'next-card');row.append(el('summary',s.definition.title),el('p',s.author.name+' / '+tr('Archived')+' / r'+s.activeRevision,'muted'),el('p',s.definition.thesis||s.definition.title));const b=el('button',tr('Export historical definition'),'next-open');b.type='button';b.onclick=()=>downloadJson(s.definition,'treasury-archived-'+s.id+'.json');row.append(b);archive.append(row);}
  root.append(archive);
 }

}
$('unified-strategy-search').addEventListener('input',renderCatalogue);
async function refresh(){if(busy||writing||document.hidden)return;busy=true;const epoch=sessionEpoch;try{const r=await api();if(writing||epoch!==sessionEpoch)return;sessionSyncFailed=false;registry=r.registry;desks=r.desks;analyticalPause=r.analyticalPause;connections=r.connections;document.body.dataset.nativeDemoSource=nativeWallet()?.marketSource||'';arena=r.arena;classic=r.classic;history=r.history;draftArchive=r.drafts||[];viewer=r.viewer;sharedChartNotes=r.chartNotes||[];accountScope.register(viewer,[...(r.accounts||[]),...registry.map(s=>s.author),...draftArchive.map(d=>d.author),...history.map(run=>run.author)]);createStrategyOptions();emitChartNotes();if(tab==='all')renderCatalogue();opts('research-author',[...new Map(current().map(s=>[s.author?.id??'',s.author?.name||'Treasury']))].sort(([a,x],[b,y])=>Number(b===viewer?.id)-Number(a===viewer?.id)||x.localeCompare(y)),true);if(!initialized){initialized=true;opts('research-family',[...new Set(current().map(s=>s.family))].map(x=>[x,tr(familyNames[x]||x)]),true);if(current().some(s=>s.author?.id===viewer?.id))$('research-author').value=viewer.id;selected=new Set(filtered().map(s=>s.id));loadObservations();}if(active()){selected=new Set(arena.rows.map(r=>r.id));$('research-capital').value=String(arena.capitalPerStrategy);}else selected=new Set([...selected].filter(id=>current().some(s=>s.id===id)));scopedRuns();renderSelection();renderSession();checkPreparation();}catch(e){if(epoch===sessionEpoch&&!writing){sessionSyncFailed=true;renderSession();$('research-begin').disabled=true;}}finally{busy=false;}}
$('research-family').onchange=renderSelection;$('research-author').onchange=()=>{
 useAuthoredRevisions=true;
 if(!active()&&!legacy()&&mode()!=='live')selected=new Set(filtered().map(s=>s.id));
 renderSelection();
};$('research-all').onclick=()=>{selected=new Set(filtered().map(s=>s.id));renderSelection();};$('research-none').onclick=()=>{selected.clear();renderSelection();};$('research-capital').oninput=renderPlan;$('wallet-select')?.addEventListener('change',renderPlan);
$('research-start').onsubmit=async e=>{e.preventDefault();const c=wallet();if(!c||writing||active()||legacy()||!selected.size||!detected())return;writing=true;sessionEpoch++;renderPlan();try{const j=await api({action:'start',connectionId:c.id,ids:[...selected],revisions:selectedRevisions(),variant:'paper_optimized',capital:Number($('research-capital').value)});arena={...j.arena,author:viewer};sessionSyncFailed=false;viewing=null;renderSelection();renderSession();}catch(e){status('research-message',e.message);writing=false;preparation=null;renderPlan();checkPreparation();return;}finally{writing=false;}renderPlan();refresh();};
$('research-stop').onclick=async()=>{if(writing||!active()&&!legacy())return;if(!confirm(tr('Stop demo and freeze the last observed marks?')))return;writing=true;sessionEpoch++;try{if(legacy()){const f=document.createElement('form');f.method='POST';f.action='/api/gold/actions';for(const [name,value] of [['action','stop'],['demo',classic.id]]){const x=document.createElement('input');x.type='hidden';x.name=name;x.value=value;f.append(x);}document.body.append(f);f.submit();return;}const stopped=(await api({action:'stop'})).arena;arena=stopped?{...stopped,author:viewer}:null;sessionSyncFailed=false;viewing=null;tradeTab='strategies';for(const x of ['strategies','open','closed'])$('research-'+x+'-tab').setAttribute('aria-pressed',String(x===tradeTab));renderSelection();renderSession();}catch(e){status('research-message',e.message);}finally{writing=false;refresh();}};
$('session-history-nav').onclick=()=>{
 document.querySelector('[data-nav-workspace="strategy"]').click();
 builderTab('results');
 $('library-builder').scrollIntoView({block:'start'});
};
document.querySelector('[data-nav-workspace="strategy"]').addEventListener('click',()=>builderTab('edit'));
document.querySelector('[data-nav-workspace="chart"]').addEventListener('click',()=>$('session-history-nav').setAttribute('aria-pressed','false'));
$('research-builder-link').onclick=()=>openStrategy();$('observation-new').onclick=()=>openStrategy();for(const b of document.querySelectorAll('[data-library-tab]'))b.onclick=()=>builderTab(b.dataset.libraryTab);
$('library-review-rev').onchange=renderReviews;
$('library-review-form').onsubmit=async e=>{e.preventDefault();if(writing||!detail||detail.base.id!==observationTarget?.id)return;writing=true;try{const d=(await api({action:'review',strategyId:detail.base.id,revision:Number($('library-review-rev').value),kind:e.submitter?.dataset.kind||'note',content:$('library-comment').value})).detail;detail=d;renderReviews();$('library-comment').value='';status('library-status','Review saved');}catch(e){status('library-status',e.message);}finally{writing=false;refresh();}};
$('library-sessions').onchange=async()=>{const id=$('library-sessions').value;if(!id||id===arena?.id){viewing=null;renderResults(id?arena:null);return;}try{const run=(await api({action:'inspect',id})).arena;if($('library-sessions').value!==id||!inAccountScope(run))return;viewing=run;renderResults(viewing);}catch(e){status('library-status',e.message);}};
$('library-export').onclick=()=>{const a=viewing||(arena&&inAccountScope(arena)?arena:null);if(a)downloadJson(a,'treasury-demo-'+a.id+'.json');};$('library-evidence-refresh').onclick=loadEvidence;
for(const t of ['strategies','open','closed'])$('research-'+t+'-tab').onclick=()=>{tradeTab=t;for(const x of ['strategies','open','closed'])$('research-'+x+'-tab').setAttribute('aria-pressed',String(x===t));renderTrades();};
window.addEventListener('treasury:wallet',()=>{renderPlan();for(const i of $('research-options').querySelectorAll('input'))i.disabled=!!active()||legacy()||mode()==='live';});window.addEventListener('treasury:account-scope',()=>{
 emitChartNotes();scopedRuns();renderSession();
 if(tab==='all'){renderCatalogue();loadObservations();}
 if(tab==='edit'&&detail)renderReviews();
 if(tab==='evidence')loadEvidence();
});
function openAllHash(){if(location.hash==='#all-strategies'){document.querySelector('[data-nav-workspace=strategy]')?.click();builderTab('all');}}
for(const link of document.querySelectorAll('a[href="/#all-strategies"]'))link.addEventListener('click',()=>{if(location.hash==='#all-strategies')openAllHash();});
window.addEventListener('hashchange',openAllHash);openAllHash();
window.addEventListener('treasury:language',()=>{createStrategyOptions();renderSelection();renderSession();if(tab==='all')renderCatalogue();});document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});refresh();setInterval(refresh,15000);setInterval(checkPreparation,15000);
})();