(()=>{
  const root=document.getElementById('strategy-catalogue');
  const tooltip=document.getElementById('catalogue-definition');
  if(!root||!tooltip)return;
  const tr=text=>window.TreasuryText?.(text)||text;
  const el=(tag,text)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;return node;};
  const time=minutes=>String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
  const geography={ASIA:'Tokyo',CHINA:'Shanghai',MIDDLE_EAST:'Dubai',EUROPE:'London',US:'New York',US_LATE:'New York · late',GLOBAL:'Global'};
  const definitionHelp={
    'Trend following':'Looks for entries in the direction of an established price trend.',
    'Mean reversion':'Looks for a move back toward a recent average or range.',
    'Breakout':'Looks for price to move beyond an established range.',
    'Failed breakout':'Looks for price to return inside a range after briefly leaving it.',
    'Macro events':'Looks for setups around scheduled economic releases.',
    'Scalping':'Looks for small price movements over short holding periods.',
    'Swing':'Looks for price movements that develop over longer holding periods.',
    'Intermarket':'Uses another instrument or market as confirmation.',
    'Intrabar · experimental':'Uses sampled quotes within a candle before that candle closes.',
    'Timeframe':'Duration of one candle used by the strategy.',
    'Risk per trade':'Share of the Demo allocation the strategy aims to risk on one trade.',
    'ATR stop':'Stop distance expressed as a multiple of Average True Range, a measure of recent price movement.',
    'Target (R)':'Profit target expressed as a multiple of the initial risk distance.',
    'Max hold':'Configured maximum holding time. Earlier exits can still trigger.',
    'Cost cap':'Maximum modeled trading cost as a share of the initial stop distance.',
    'Opening range':'The strategy measures these first minutes after the desk opens before looking for a breakout.',
    'External data':'This strategy needs evidence beyond the gold price, such as a calendar event or another instrument.'
  };
  const columns=[
    ['strategy','Strategy'],['geography','Geography'],['author','Author'],['hours','Trading hours'],
    ['timeframe','Timeframe'],['risk','Risk per trade'],['stop','ATR stop'],['target','Target (R)'],
    ['hold','Max hold'],['cost','Cost cap'],['note','Notes'],['manage','Manage']
  ];
  let sortKey='geography',direction=1,signature='',current;
  function term(label,text=label){
    const button=el('button',tr(text));
    button.type='button';button.className='catalogue-term';
    button.setAttribute('aria-describedby',tooltip.id);
    const show=()=>{
      tooltip.textContent=tr(definitionHelp[label]);
      if(!tooltip.matches(':popover-open'))tooltip.showPopover();
      const anchor=button.getBoundingClientRect(),box=tooltip.getBoundingClientRect();
      tooltip.style.left=Math.max(8,Math.min(anchor.left,window.innerWidth-box.width-8))+'px';
      tooltip.style.top=(anchor.bottom+8+box.height>window.innerHeight?Math.max(8,anchor.top-box.height-8):anchor.bottom+8)+'px';
    };
    const hide=()=>{if(tooltip.matches(':popover-open'))tooltip.hidePopover();};
    button.onpointerenter=show;button.onpointerleave=()=>{if(document.activeElement!==button)hide();};
    button.onfocus=show;button.onblur=hide;button.onclick=show;
    button.onkeydown=event=>{if(event.key==='Escape')hide();};
    return button;
  }
  function describe(strategy,desks,pause){
    const d=strategy.definition;
    const desk=desks[d.desk],risk=d.risk||{};
    const hours=strategy.archived?d.sessionLabel||'—':desk?time(desk.start)+'–'+time(desk.end):'No desk time filter';
    const opening=desk&&d.signal==='orb'&&Number.isFinite(d.params?.openingMin)?time(desk.start)+'–'+time(desk.start+d.params.openingMin):null;
    return {
      strategy:d.title,author:strategy.author?.name||'Treasury',geography:tr(strategy.archived&&d.sessionLabel?d.sessionLabel:geography[d.desk]||d.desk),
      hours,hourSort:desk?.start??null,zone:desk?.zone,opening,
      timeframe:d.tf,risk:risk.riskPct,stop:risk.stopATR,target:risk.targetR,hold:risk.holdMin,
      cost:risk.maxCostFraction==null?null:Math.round(risk.maxCostFraction*1000)/10,
      note:strategy.catalogueNote?.text||d.thesis||d.entryNotes||'',
      noteAuthor:strategy.catalogueNote?.author,
      external:strategy.external,archived:strategy.archived,
      pause:pause&&d.family==='IB'?time(pause.start*60)+'–'+time(pause.end*60)+' UTC':null,
      id:d.id,version:d.version,family:d.family
    };
  }
  function render(){
    const {registry,desks,analyticalPause,familyNames,openStrategy}=current;
    if(tooltip.matches(':popover-open'))tooltip.hidePopover();
    const table=el('table'),head=el('thead'),headRow=el('tr'),body=el('tbody');
    for(const [key,label] of columns){
      const th=el('th');th.scope='col';
      if(definitionHelp[label])th.append(term(label));
      else if(key==='manage')th.append(el('span',tr(label)));
      if(key!=='manage'){
        const active=sortKey===key;
        if(active)th.setAttribute('aria-sort',direction===1?'ascending':'descending');
        const arrow=active?(direction===1?'↑':'↓'):'↕';
        const sort=el('button',definitionHelp[label]?arrow:tr(label)+' '+arrow);
        sort.type='button';sort.className='catalogue-sort';
        sort.setAttribute('aria-label',tr('Sort by')+' '+tr(label));
        sort.onclick=()=>{direction=active?-direction:1;sortKey=key;render();root.querySelector('[data-sort-key="'+key+'"]')?.focus();};
        sort.dataset.sortKey=key;th.append(sort);
      }
      headRow.append(th);
    }
    const rows=registry.map(strategy=>describe(strategy,desks,analyticalPause));
    rows.sort((a,b)=>{
      const x=a[sortKey==='hours'?'hourSort':sortKey],y=b[sortKey==='hours'?'hourSort':sortKey];
      if(x==null||y==null)return Number(x==null)-Number(y==null);
      return direction*(typeof x==='string'?x.localeCompare(y,undefined,{numeric:true}):x-y)||a.id.localeCompare(b.id);
    });
    for(const data of rows){
      const row=el('tr'),strategy=el('td'),hours=el('td'),note=el('td'),action=el('td');
      const family=familyNames[data.family]||data.family;
      const info=el('small',data.id+' · r'+data.version+' · ');
      info.append(definitionHelp[family]?term(family):document.createTextNode(tr(family)));
      strategy.append(el('strong',data.strategy),info);
      hours.append(el('span',tr(data.hours)));
      if(data.zone)hours.append(el('small',tr('Mon–Fri')+' · '+data.zone));
      if(data.opening){
        const opening=el('small');opening.append(term('Opening range'),document.createTextNode(' '+data.opening));hours.append(opening);
      }
      if(data.pause)hours.append(el('small',tr('Mon–Fri')+' · '+tr('Engine pause')+' '+data.pause));
      if(data.archived)strategy.append(el('small',tr('Archived')));
      if(data.external)strategy.append(term('External data'));
      if(data.note){
        const details=el('details'),summary=el('summary',data.note.length>85?data.note.slice(0,85)+'…':data.note);
        details.append(summary,el('p',data.note));
        if(data.noteAuthor)details.append(el('small',data.noteAuthor));
        note.append(details);
      }else note.textContent='—';
      const manage=el('button',tr('Manage'));manage.type='button';manage.onclick=()=>openStrategy(data.id);action.append(manage);
      row.append(strategy,el('td',data.geography),el('td',data.author),hours);
      for(const [key,suffix] of [['timeframe',' '+tr('min')],['risk','%'],['stop','×'],['target','R'],['hold',' '+tr('min')],['cost','%']]){
        row.append(el('td',data[key]==null?'—':data[key]+suffix));
      }
      row.append(note,action);body.append(row);
    }
    head.append(headRow);table.append(head,body);root.replaceChildren(table);
  }
  window.TreasuryRenderCatalogue=data=>{
    current=data;
    const next=JSON.stringify([document.documentElement.lang,data.registry,data.desks,data.analyticalPause]);
    if(next!==signature){signature=next;render();}
  };
})();
