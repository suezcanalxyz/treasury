(()=>{
 const tr=text=>window.TreasuryText?.(text)||text;
 const stateByTable=new WeakMap(),preferences=new Map();
 const labels={PF:'Profit factor','Win %':'Win rate','DD %':'Drawdown',Realized:'Realized P&L',Unrealized:'Unrealized P&L'};
 const tables='.dashboard table,.account-page table';
 function value(cell){
  if(!cell)return null;
  if(cell.hasAttribute('data-sort-value')){const raw=cell.dataset.sortValue;if(raw==='')return null;return Number.isFinite(Number(raw))?Number(raw):raw;}
  const text=cell.textContent.trim();
  if(!text||text==='—')return null;
  const numeric=text.replace(/[,$%\s×]/g,'').replace('−','-');
  if(/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(numeric))return Number(numeric);
  if(/^\d{1,4}[/-]\d{1,2}[/-]\d{1,4}/.test(text)&&Number.isFinite(Date.parse(text)))return Date.parse(text);
  return text;
 }
 function compare(a,b,dir){
  if(a===null||b===null)return Number(a===null)-Number(b===null);
  return dir*(typeof a==='number'&&typeof b==='number'?a-b:String(a).localeCompare(String(b),undefined,{numeric:true}));
 }
 function update(table,state){
  const body=table.tBodies[0];
  if(!body)return;
  const all=[...body.rows],rows=all.filter(row=>!row.dataset.tableDetail&&row.cells.length>1);
  const details=new Map(all.filter(row=>row.dataset.tableDetail).map(row=>[row.dataset.tableDetail,row]));
  if(state.sort!==null){
   const ordered=[...rows].sort((a,b)=>compare(value(a.cells[state.sort]),value(b.cells[state.sort]),state.direction));
   const flattened=ordered.flatMap(row=>[row,details.get(row.dataset.tableRow)].filter(Boolean));
   if(flattened.some((row,index)=>row!==all[index]))for(const row of flattened)body.append(row);
  }
  const term=state.search.trim().toLocaleLowerCase(),columnTerm=state.columnSearch.trim().toLocaleLowerCase();
  let shown=0;
  for(const row of rows){
   const hide=(!!term&&![...row.cells].some(cell=>cell.textContent.toLocaleLowerCase().includes(term)))|| (!!columnTerm&&!(row.cells[state.column]?.textContent||'').toLocaleLowerCase().includes(columnTerm));
   row.hidden=hide;
   const detail=details.get(row.dataset.tableRow);
   if(detail)detail.classList.toggle('table-filtered-detail',hide);
   if(!hide)shown++;
  }
  const message=shown+' / '+rows.length+' '+tr('matching rows');
  if(state.result.textContent!==message)state.result.textContent=message;
 }
 function enhance(table){
  let state=stateByTable.get(table);
  if(state){update(table,state);return;}
  const headers=[...(table.tHead?.rows[0]?.cells||[])];
  if(!headers.length)return;
  const key=table.tBodies[0]?.id||(table.classList.contains('strategy-monitor-table')?'strategy-monitor':table.closest('#strategy-catalogue')?'strategy-catalogue':null);
  const saved=key?preferences.get(key):null;
  const controls=document.createElement('div'),input=document.createElement('input'),result=document.createElement('span'),column=document.createElement('select'),columnInput=document.createElement('input'),clear=document.createElement('button');
  controls.className='table-tools';input.type='search';input.placeholder=tr('Filter table');
  input.setAttribute('aria-label',tr('Filter table'));result.setAttribute('aria-live','polite');
  const headerLabel=th=>(th.querySelector('[data-text]')?.dataset.text||th.dataset.text||th.querySelector('.catalogue-term')?.textContent||th.textContent).replace(/[↕↑↓]/g,'').trim();
  const options=()=>{column.replaceChildren(...headers.map((th,i)=>new Option(tr(headerLabel(th)),String(i))));};options();column.setAttribute('aria-label',tr('Filter column'));columnInput.type='search';columnInput.placeholder=tr('Filter selected column');columnInput.setAttribute('aria-label',tr('Filter selected column'));clear.type='button';clear.textContent=tr('Clear filters');
  controls.append(input,column,columnInput,clear,result);table.before(controls);
  state={sort:saved?.sort??null,direction:saved?.direction??1,search:saved?.search??'',column:saved?.column??0,columnSearch:saved?.columnSearch??'',result};
  stateByTable.set(table,state);if(key)preferences.set(key,state);
  input.value=state.search;column.value=String(state.column);columnInput.value=state.columnSearch;
  column.onchange=()=>{state.column=Number(column.value);update(table,state);};columnInput.oninput=()=>{state.columnSearch=columnInput.value;update(table,state);};clear.onclick=()=>{state.search='';state.columnSearch='';input.value='';columnInput.value='';update(table,state);};
  input.oninput=()=>{state.search=input.value;update(table,state);};
  window.addEventListener('treasury:language',()=>{
   if(!input.isConnected)return;
   input.placeholder=tr('Filter table');input.setAttribute('aria-label',tr('Filter table'));options();column.value=String(state.column);column.setAttribute('aria-label',tr('Filter column'));columnInput.placeholder=tr('Filter selected column');columnInput.setAttribute('aria-label',tr('Filter selected column'));clear.textContent=tr('Clear filters');update(table,state);
  },{signal:tableLifetime(table)});
  // Give special sortable tables glossary help as well without replacing their controls.
  for(const th of headers){const label=headerLabel(th),key=labels[label]||label;if(!th.querySelector('.catalogue-term')&&table.querySelector('[data-comparison-sort],[data-sort-key]')){const help=window.TreasuryTechnicalTerm?.(key,'?',false);if(help?.nodeType===1){help.setAttribute('aria-label',tr(label));th.append(' ',help);}}}
  if(!table.querySelector('[data-comparison-sort],[data-sort-key]')){
   const buttons=headers.map((th,index)=>{
    const label=th.dataset.text||th.textContent.trim();
    if(th.hasAttribute('data-text')){
     const translated=document.createElement('span');
     translated.dataset.text=th.dataset.text||label;
     translated.textContent=tr(label);th.removeAttribute('data-text');th.replaceChildren(translated);
    }
    const key=labels[label]||label;
    if(!th.querySelector('.catalogue-term')){
     const definition=window.TreasuryTechnicalTerm?.(key,label);
     if(definition?.nodeType===1){th.removeAttribute('data-text');th.replaceChildren(definition);}
    }
    const button=document.createElement('button');
    button.type='button';button.className='table-sort';button.setAttribute('aria-label',tr('Sort by')+' '+label);
    button.onclick=()=>{
     state.direction=state.sort===index?-state.direction:1;
     state.sort=index;
     paint();update(table,state);
    };
    th.append(' ',button);return button;
   });
   function paint(){
    buttons.forEach((button,index)=>{
     if(state.sort===index){
      headers[index].setAttribute('aria-sort',state.direction===1?'ascending':'descending');
      button.textContent=state.direction===1?'↑':'↓';
     }else{headers[index].removeAttribute('aria-sort');button.textContent='↕';}
    });
   }
   paint();
  }
  update(table,state);
 }
 const lifetimes=new Map();
 function tableLifetime(table){
  const controller=new AbortController();
  lifetimes.set(table,controller);
  return controller.signal;
 }
 function scan(){
  for(const [table,controller] of lifetimes)if(!table.isConnected){controller.abort();lifetimes.delete(table);stateByTable.get(table)?.result?.closest('.table-tools')?.remove();}
  document.querySelectorAll(tables).forEach(enhance);
 }
 let queued=false;
 const observer=new MutationObserver(changes=>{
  if(queued||!changes.some(change=>change.target.matches?.('tbody')
    ||[...change.addedNodes].some(node=>node.matches?.('table')||node.querySelector?.('table'))
    ||[...change.removedNodes].some(node=>node.matches?.('table')||node.querySelector?.('table'))))return;
  queued=true;queueMicrotask(()=>{queued=false;scan();});
 });
 scan();
 const scope=document.querySelector('.dashboard,.account-page');if(scope)observer.observe(scope,{childList:true,subtree:true});
})();
