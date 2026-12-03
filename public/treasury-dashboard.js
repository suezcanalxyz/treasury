import {tradeMarkers} from './treasury-trade-markers.js';
import {chartWindow,closingSnapshot} from './treasury-chart-window.js';
const tr=text=>window.TreasuryText?.(text)||text;
(function bootTreasuryDashboard(){
  const dataset=document.getElementById('chart-dataset');
  const canvas=document.getElementById('gold-chart');
  if(!dataset||!canvas)return;
  let data;
  try{data=JSON.parse(dataset.textContent);}catch{return;}
  const empty=document.getElementById('chart-empty');
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  let rangeMinutes=15;
  let lastFull=0,closedSnapshot=null,latestMarket=null,closeRequestedAt=0,lastMarketPoll=0;
  let recentTicks=[];
  let hover=-1, noteMode=false, historyPoints=[], historyKey='', historySource='', historyBusy=false, historyRequest=0, historyFetched=0;
  const markerLayer=document.getElementById('trade-markers');
  const markerPanel=document.getElementById('trade-marker-panel');
  const markerForm=document.getElementById('trade-marker-form');
  const markerNote=document.getElementById('trade-marker-note');
  const markerStatus=document.getElementById('trade-marker-status');
  const markerButtons=new Map();
  let arenaSession=null,classicSession=null,activeMarker=null,reviewBusy=false;
  function showMarker(marker,focus=false){
    if(reviewBusy||activeMarker?.key!==marker.key&&markerPanel.open&&markerNote.value.trim())return;
    if(activeMarker?.key!==marker.key){
      activeMarker=marker;
      markerNote.value='';markerStatus.textContent='';
      document.getElementById('trade-marker-title').textContent=tr(marker.side==='buy'?'Buy':'Sell')+' · '+marker.title;
      document.getElementById('trade-marker-detail').textContent=
        tr(marker.stage==='entry'?'Entry':'Exit')+' · '+usd(marker.price)+' · '+new Date(marker.t).toLocaleString();
    }
    if(!markerPanel.open)markerPanel.show();
    if(focus)markerNote.focus();
  }
  document.getElementById('trade-marker-close').onclick=()=>markerPanel.close();
  markerPanel.addEventListener('close',()=>{activeMarker=null;markerNote.value='';});
  markerForm.onsubmit=async event=>{
    event.preventDefault();
    if(!activeMarker||reviewBusy)return;
    const {key,source,sessionId}=activeMarker,queue=event.submitter?.value==='queue';
    reviewBusy=true;
    for(const button of markerForm.querySelectorAll('button[type="submit"]'))button.disabled=true;
    try{
      const response=await fetch('/api/gold/arena',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'trade_review',key,source,sessionId,queue,note:markerNote.value})});
      const result=await response.json();
      if(!response.ok||!result.ok)throw new Error(result.error||'Could not save trade review');
      markerStatus.textContent=tr(queue?'Added to AI queue':'Trade review saved');
    }catch(error){markerStatus.textContent=tr(error.message);}
    finally{
      reviewBusy=false;
      for(const button of markerForm.querySelectorAll('button[type="submit"]'))button.disabled=false;
    }
  };
  function renderTradeMarkers(bars,interval,x,y,pad,ph){
    const wallet=document.getElementById('wallet-select')?.value||'';
    const markers=[
      ...tradeMarkers(arenaSession?.connectionId===wallet?arenaSession:null,'arena'),
      ...tradeMarkers(classicSession?.connectionId===wallet?classicSession:null,'classic')
    ];
    const indices=new Map(bars.map((bar,index)=>[bar.t,index]));
    const visible=new Set(),slots=new Map();
    for(const marker of markers){
      const index=indices.get(Math.floor(marker.t/interval)*interval);
      if(index===undefined)continue;
      visible.add(marker.key);
      let button=markerButtons.get(marker.key);
      if(!button){
        button=document.createElement('button');button.type='button';button.className='trade-candle-marker';
        button.dataset.side=marker.side;button.textContent=marker.side==='buy'?'B':'S';
        button.setAttribute('aria-label',tr(marker.side==='buy'?'Buy':'Sell')+' · '+marker.title);
        button.onpointerenter=()=>{if(!noteMode)showMarker(marker);};
        button.onclick=()=>showMarker(marker,true);
        markerLayer.append(button);markerButtons.set(marker.key,button);
      }
      const row=slots.get(index)||0;
      slots.set(index,row+1);
      button.style.left=x(index)+'px';
      const base=Math.max(pad.t+12,Math.min(pad.t+ph-12,y(marker.price)));
      const offset=row===0?0:Math.ceil(row/2)*23*(row%2?-1:1)*(base>pad.t+ph/2?1:-1);
      button.style.top=Math.max(pad.t+10,Math.min(pad.t+ph-10,base+offset))+'px';
    }
    for(const [key,button] of markerButtons)if(!visible.has(key)){button.remove();markerButtons.delete(key);}
  }
  const sourceSelect=document.getElementById('chart-market-source');
  const sharedMode=()=>sourceSelect?.value==='shared';
  const sharedPoints=new Map();
  let sharedObservation=null,sharedHistoryStatus='loading',sharedLastPoll=0,sharedHistoryRefresh=0,sharedHistoryKey='',sharedBusy=false,sharedGeneration=0;
  const sharedInterval=()=>rangeMinutes>1440?'1h':'1m';
  const sharedWidth=()=>sharedInterval()==='1h'?3600000:60000;
  function mergeSharedCandle(p){if(![p.t,p.open,p.high,p.low,p.close].every(Number.isFinite))return;sharedPoints.set(p.t,{...p,providerCandle:true});}
  async function refreshShared(){
    if(!sharedMode()||document.hidden||sharedBusy||Date.now()-sharedLastPoll<5000)return;
    sharedBusy=true;sharedLastPoll=Date.now();const generation=sharedGeneration;
    const interval=sharedInterval(),key=interval+':'+rangeMinutes;
    const full=sharedHistoryKey!==key;
    if(full){sharedHistoryKey=key;sharedPoints.clear();sharedHistoryStatus='loading';sharedHistoryRefresh=0;}
    const refreshArchive=full||(['ok','unavailable','partial'].includes(sharedHistoryStatus)&&Date.now()-sharedHistoryRefresh>=60000);
    try{
      const params=new URLSearchParams({source:'shared',symbol:'XAUUSD',interval,limit:full?'1000':'10'});
      if(!refreshArchive)params.set('fast','1');
      const response=await fetch('/api/gold/market?'+params,{credentials:'same-origin',cache:'no-store'});
      const payload=await response.json();
      if(generation!==sharedGeneration||!sharedMode())return;
      if(!response.ok)throw Error('Shared market unavailable');
      if(refreshArchive){
        sharedHistoryRefresh=Date.now();
        sharedHistoryStatus=payload.historyStatus||'unavailable';
        for(const p of payload.points||[])mergeSharedCandle(p);
      }
      if(full){
        let cursor=payload.nextEnd, pages=1;
        const cutoff=Date.now()-Math.max(rangeMinutes,500)*60000;
        while(cursor&&cursor>cutoff&&pages<4&&sharedHistoryStatus==='ok'){
          const pageParams=new URLSearchParams({source:'shared',symbol:'XAUUSD',interval,limit:'1000',end:String(cursor)});
          const res=await fetch('/api/gold/market?'+pageParams,{credentials:'same-origin',cache:'no-store'});
          const page=await res.json();
          if(generation!==sharedGeneration||!sharedMode())return;
          if(!res.ok||page.historyStatus!=='ok'){sharedHistoryStatus=page.historyStatus||'partial';break;}
          for(const p of page.points||[])mergeSharedCandle(p);
          if(!page.nextEnd||page.nextEnd>=cursor){sharedHistoryStatus='partial';break;}
          cursor=page.nextEnd;pages++;
        }
      }
      const q=payload.observation;
      if(q&&Number.isFinite(q.t)&&Number.isFinite(q.price)){
        if(!sharedObservation||q.t>=sharedObservation.t)sharedObservation=q;
        if(q.fresh&&Date.now()-q.t<=60000){
          const t=Math.floor(q.t/sharedWidth())*sharedWidth(),p=sharedPoints.get(t);
          if(p){p.high=Math.max(p.high,q.price);p.low=Math.min(p.low,q.price);p.close=q.price;}
          else sharedPoints.set(t,{t,open:q.price,high:q.price,low:q.price,close:q.price,providerCandle:false});
        }
      }
      if(refreshArchive&&['unavailable','provider_429'].includes(sharedHistoryStatus)){sharedHistoryStatus='unavailable';}
      while(sharedPoints.size>5000)sharedPoints.delete(Math.min(...sharedPoints.keys()));
    }catch{if(generation===sharedGeneration){sharedHistoryStatus=sharedHistoryStatus==='loading'?'unavailable':sharedHistoryStatus;if(full)sharedHistoryRefresh=Date.now();}}
    finally{sharedBusy=false;if(generation===sharedGeneration&&sharedMode()){renderSharedPrice();draw();}}
  }
  function renderSharedPrice(){
    const q=sharedObservation,fresh=q?.fresh&&Date.now()-q.t<=60000;
    document.getElementById('gold-chart-price').textContent=q?usd(q.price):'—';
    document.getElementById('gold-last-tick').textContent=q?new Date(q.t).toISOString().slice(0,19).replace('T',' ')+' UTC':'—';
    document.getElementById('gold-bid-ask').textContent=(fresh?'Vembit market mark':q?'Vembit mark · stale':'Vembit price unavailable')+' · no broker bid/ask';
  }
  sourceSelect?.addEventListener('change',()=>{sharedGeneration++;sharedLastPoll=0;sharedHistoryKey='';sharedPoints.clear();sharedObservation=null;setNoteMode(false);lastWallet=null;lastFull=0;historyFetched=0;historyKey='';if(sharedMode())renderSharedPrice();draw();void refreshMarket();});
  const archived=()=>rangeMinutes>=1440;
  const noteButton=document.getElementById('chart-note-mode');
  function setNoteMode(on){noteMode=on;noteButton?.setAttribute('aria-pressed',String(on));if(noteButton)noteButton.textContent=tr(on?'Cancel note':'+ Note');canvas.style.cursor=on?'crosshair':'';}
  noteButton?.addEventListener('click',()=>setNoteMode(!noteMode));
  document.addEventListener('keydown',e=>{if(e.key==='Escape')setNoteMode(false);});
  let chartResearch=[];
  window.addEventListener('treasury:annotation',event=>{if(window.TreasuryAccountScope?.matches(event.detail.author)){chartResearch=[event.detail,...chartResearch];draw();}});
  window.addEventListener('treasury:chart-notes',event=>{chartResearch=event.detail;draw();});
  async function refreshHistory(){
    if(sharedMode()||!archived())return;
    const wallet=document.getElementById('wallet-select')?.value||'',days=Math.ceil(rangeMinutes/1440),key=wallet+':'+days;
    if(key!==historyKey){historyKey=key;historyPoints=[];historySource='';historyFetched=0;draw();}
    if(historyBusy||Date.now()-historyFetched<60000)return;
    historyBusy=true;const request=++historyRequest;
    try{const response=await fetch('/api/gold/history?'+new URLSearchParams({wallet,days:String(days),resolution:days===1?'M1':'H1'}),{credentials:'same-origin',cache:'no-store'});const result=await response.json();if(!response.ok||!result.ok||!Array.isArray(result.points))throw Error('History unavailable');if(request===historyRequest&&historyKey===key&&archived()){historyPoints=result.points;historySource=result.source;historyFetched=Date.now();
      const last=historyPoints.at(-1);
      if(historySource==='mt5_bid_ohlc_calibrated'&&last){
       const duration=result.resolution==='M1'?60000:result.resolution==='M15'?900000:3600000;
       closedSnapshot=closingSnapshot(closedSnapshot,null,null,{at:last.t+duration,price:last.close,kind:'candle'});
       if(latestMarket)renderPrice(latestMarket);
      }
      draw();}}
    catch{const label=document.getElementById('gold-chart-coverage');if(label&&historyKey===key)label.textContent=tr('Historical archive unavailable · retrying');}finally{historyBusy=false;}
  }
  const ma=(bars,period)=>bars.map((_,i)=>i+1<period?null:bars.slice(i-period+1,i+1).reduce((a,p)=>a+p.mid,0)/period);
  const brokerTime=()=>archived()&&historySource==='mt5_bid_ohlc_broker_time';
  const fixedRange=()=>archived()&&rangeMinutes>=43200;
  const chartInterval=()=>sharedMode()?sharedWidth():archived()?(rangeMinutes===1440?60000:3600000):rangeMinutes<=5&&recentTicks.length?5000:60000;
  function aggregate(){
    const buckets=new Map();
    const referenceMode=data.displaySource==='reference';
    const shortRange=rangeMinutes<=5;
    const interval=chartInterval();
    const observations=sharedMode()?[...sharedPoints.values()].sort((a,b)=>a.t-b.t).map(p=>({t:p.t,mid:p.close,open:p.open,high:p.high,low:p.low})):archived()?historyPoints.map(p=>({t:p.t,mid:p.close,open:p.open,high:p.high,low:p.low})):referenceMode?(data.referencePoints||[]).map(p=>({t:p.t,mid:p.price})):(shortRange&&recentTicks.length?recentTicks:data.points||[]).map(p=>({t:p.bucket??p.t,mid:p.close??(p.bid+p.ask)/2,open:p.open,high:p.high,low:p.low}));
    for(const p of observations){
      if(!Number.isFinite(p.t)||!Number.isFinite(p.mid))continue;
      const ts=Math.floor(p.t/interval)*interval;
      const b=buckets.get(ts); const lo=Number.isFinite(p.low)?p.low:p.mid,hi=Number.isFinite(p.high)?p.high:p.mid;
      if(b){b.low=Math.min(b.low,lo);b.high=Math.max(b.high,hi);b.mid=p.mid;b.observedAt=p.t;}
      else buckets.set(ts,{t:ts,observedAt:p.t,mid:p.mid,open:Number.isFinite(p.open)?p.open:p.mid,low:lo,high:hi});
    }
    const bars=[...buckets.values()].sort((a,b)=>a.t-b.t);
    const end=bars.at(-1)?.t??0;
    return bars.filter(b=>b.t>end-rangeMinutes*60000);
  }
  function draw(){
    const box=canvas.getBoundingClientRect();if(box.width<1||box.height<1)return;const w=box.width,h=box.height;
    const ratio=Math.min(2,window.devicePixelRatio||1),bw=Math.round(w*ratio),bh=Math.round(h*ratio);if(canvas.width!==bw||canvas.height!==bh){canvas.width=bw;canvas.height=bh;}
    ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);
    const bars=aggregate();empty.hidden=bars.length>=1;
    if(noteButton){noteButton.disabled=sharedMode()||brokerTime();noteButton.title=sharedMode()?'Source-aware note storage pending':brokerTime()?tr('UTC chart required for trade notes'):'';}
    const interval=chartInterval();
    const coverage=chartWindow(bars,rangeMinutes,interval,fixedRange());
    const coverageLabel=document.getElementById('gold-chart-coverage');
    const referenceOnly=!sharedMode()&&!archived()&&data.displaySource==='reference';
    const candles=sharedMode()?bars.length>0:archived()||(!referenceOnly&&Boolean((data.points||[]).length));
    const resolution=interval===5000?'5s':interval===3600000?'H1':'M1';
    if(coverageLabel)coverageLabel.textContent=bars.length?bars.length+' '+(referenceOnly?tr('reference observations'):archived()?(historySource==='gold_reference_archive'?tr('Reference archive'):brokerTime()?tr('MT5 archive · broker time'):'MT5 bid '+resolution+' '+tr('candles')):tr('observed')+' '+resolution+' '+tr('candles'))+' · '+(archived()?((coverage.end-bars[0].t+interval)/86400000).toFixed(1)+' '+tr('days'):Math.max(1,Math.ceil((coverage.end-bars[0].t+interval)/1000))+'s')+' '+tr('coverage')+(fixedRange()&&coverage.end-bars[0].t+interval<coverage.span-interval?' · '+tr('Partial coverage'):coverage.span<rangeMinutes*60000?' · '+tr('Auto-fit'):''):tr(archived()?'Waiting for recorded history':'Waiting for observed candles');
    if(sharedMode()&&coverageLabel)coverageLabel.textContent=bars.length+' bars · Vembit · '+sharedHistoryStatus+' · sampled live marks; archive coverage not certified';
    const pad={l:16,r:88,t:15,b:32},pw=Math.max(1,w-pad.l-pad.r),ph=Math.max(1,h-pad.t-pad.b);
    const gold='#d3ac60',blue='#6ca5c5',violet='#a88dc1';
    ctx.strokeStyle='#29343c';ctx.fillStyle='#8a959d';ctx.lineWidth=1;ctx.font='12px system-ui, sans-serif';
    if(bars.length===0){
      markerLayer.replaceChildren();markerButtons.clear();
      for(let i=0;i<5;i++){const y=pad.t+i*ph/4;ctx.beginPath();ctx.moveTo(pad.l,y);ctx.lineTo(w-pad.r,y);ctx.stroke();}
      document.getElementById('chart-inspector-time').textContent='';
      document.getElementById('chart-inspector-ohlc').textContent='';
      return;
    }
    const fast=interval===60000&&!referenceOnly&&!archived()?ma(bars,Math.max(2,Math.round(Number(data.fast)||10))):[],slow=interval===60000&&!referenceOnly&&!archived()?ma(bars,Math.max(3,Math.round(Number(data.slow)||30))):[];
    const final=!sharedMode()&&latestMarket&&!latestMarket.brokerFresh&&closedSnapshot?.price;
    const vals=[...(Number.isFinite(final)?[final]:[]),...bars.flatMap(b=>[b.low,b.high]),...fast.filter(v=>v!==null),...slow.filter(v=>v!==null)];
    let min=Math.min(...vals),max=Math.max(...vals),margin=Math.max(.2,(max-min)*.15);min-=margin;max+=margin;
    const {end,start,span}=coverage;
    const x=i=>pad.l+pw*(bars[i].t-start+interval/2)/(end-start+interval),y=v=>pad.t+ph-(v-min)/(max-min)*ph;
    const line=(x1,y1,x2,y2,color)=>{
      ctx.strokeStyle=color;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
    };
    const axis='#a3b3bc',grid='#26343c';
    for(let i=0;i<=5;i++){
      const val=min+(max-min)*i/5,yp=y(val);
      line(pad.l,yp,pad.l+pw,yp,grid);
      ctx.fillStyle=axis;ctx.fillText(val.toFixed(2),w-pad.r+9,yp+4);
    }
    const ticks=w<460?3:w<800?4:6;
    for(let i=0;i<=ticks;i++){
      const xx=pad.l+pw*i/ticks,dt=new Date(start+(end-start)*i/ticks);
      const label=archived()&&rangeMinutes>1440
        ?dt.toLocaleDateString('en-GB',{day:'2-digit',month:'short',timeZone:'UTC'})
        :dt.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'UTC',...(interval===5000?{second:'2-digit'}:{})});
      line(xx,pad.t,xx,pad.t+ph,grid);
      ctx.fillStyle=axis;ctx.fillText(label,Math.max(pad.l,xx-ctx.measureText(label).width/2),h-11);
    }
    const plot=(values,color,width)=>{
      ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineJoin='round';
      let started=false;
      values.forEach((v,i)=>{if(v==null){started=false;return;}if(i&&bars[i].t-bars[i-1].t>interval)started=false;const xx=x(i),yy=y(v);if(!started){ctx.moveTo(xx,yy);started=true;}else ctx.lineTo(xx,yy);});if(started)ctx.stroke();
    };
    const prices=bars.map(b=>b.mid);
    if(!candles){ctx.beginPath();ctx.moveTo(x(0),y(prices[0]));prices.forEach((v,i)=>ctx.lineTo(x(i),y(v)));ctx.lineTo(x(bars.length-1),pad.t+ph);ctx.lineTo(x(0),pad.t+ph);ctx.closePath();
    const fill=ctx.createLinearGradient(0,pad.t,0,pad.t+ph);fill.addColorStop(0,'rgba(211,172,96,.14)');fill.addColorStop(1,'rgba(211,172,96,0)');ctx.fillStyle=fill;ctx.fill();}
    if(candles){
      const cw=Math.max(2,Math.min(18,pw/(span/interval)*.68));
      bars.forEach((bar,index)=>{
        const xx=x(index),color=bar.mid===bar.open?'#9aabb3':bar.mid>bar.open?'#44c4a0':'#f28288';
        line(xx,y(bar.high),xx,y(bar.low),color);
        ctx.fillStyle=color;
        ctx.fillRect(xx-cw/2,Math.min(y(bar.open),y(bar.mid)),cw,Math.max(2,Math.abs(y(bar.open)-y(bar.mid))));
      });
    }else plot(prices,gold,2);
    if(bars.length===1&&!candles){
      ctx.beginPath();ctx.fillStyle=gold;ctx.arc(x(0),y(prices[0]),4,0,Math.PI*2);ctx.fill();
    }
    plot(fast,blue,1.4);plot(slow,violet,1.4);
    const last=bars.at(-1),markerPrice=Number.isFinite(final)?final:last.mid,lastY=y(markerPrice);
    ctx.setLineDash([4,4]);line(pad.l,lastY,w-pad.r,lastY,'#c9a75b');ctx.setLineDash([]);
    ctx.fillStyle='#3b3424';ctx.fillRect(w-pad.r+2,lastY-10,pad.r-5,20);
    ctx.fillStyle='#f5dc9c';ctx.fillText(markerPrice.toFixed(2),w-pad.r+9,lastY+4);
    renderTradeMarkers(!sharedMode()&&candles&&!brokerTime()?bars:[],interval,x,y,pad,ph);
    const scope=window.TreasuryAccountScope;
    const personal=scope?.matches(scope.viewer())?data.annotations||[]:[];
    for(const annotation of (sharedMode()||brokerTime())?[]:[...personal,...chartResearch]){
      const aligned=Math.floor(annotation.t/interval)*interval;
      const ix=bars.findIndex(b=>b.t===aligned);
      if(ix<0||!Number.isFinite(annotation.price))continue;
      ctx.beginPath();ctx.fillStyle=annotation.kind==='risk'?'#e48c8e':'#69c8b0';
      ctx.strokeStyle='#182126';ctx.lineWidth=2;
      ctx.arc(x(ix),y(annotation.price),6,0,Math.PI*2);ctx.fill();ctx.stroke();
    }
    const focused=hover>=0&&hover<bars.length,bar=focused?bars[hover]:last;
    if(focused){
      ctx.setLineDash([4,5]);
      line(x(hover),pad.t,x(hover),pad.t+ph,'#81949e');
      ctx.setLineDash([]);
    }
    const date=new Date(bar.t);
    document.getElementById('chart-inspector-time').textContent=
      date.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:'UTC'})+(brokerTime()?' '+tr('broker time'):' UTC');
    document.getElementById('chart-inspector-ohlc').textContent=candles
      ?['O '+bar.open.toFixed(2),'H '+bar.high.toFixed(2),'L '+bar.low.toFixed(2),'C '+bar.mid.toFixed(2)].join('   ')
      :tr('Observed price')+' '+bar.mid.toFixed(2);
  }
  function nearestBar(bars,event){
    const rect=canvas.getBoundingClientRect(),interval=chartInterval(),{start,end}=chartWindow(bars,rangeMinutes,interval,fixedRange());
    const target=start+((event.clientX-rect.left-16)/Math.max(1,rect.width-104))*(end-start+interval)-interval/2;
    return bars.reduce((best,b,i)=>Math.abs(b.t-target)<Math.abs(bars[best].t-target)?i:best,0);
  }
  canvas.addEventListener('mousemove',e=>{const bars=aggregate();if(!bars.length)return;hover=nearestBar(bars,e);draw();});
  canvas.addEventListener('mouseleave',()=>{hover=-1;draw();});
  canvas.addEventListener('click',event=>{
    if(sharedMode()||!noteMode||brokerTime()||(!archived()&&!(data.points||[]).length)||typeof window.TreasuryOpenChartNote!=='function')return;
    const bars=aggregate();
    if(!bars.length)return;
    const rect=canvas.getBoundingClientRect();
    const index=nearestBar(bars,event);
    const bar=bars[index];
    setNoteMode(false);window.TreasuryOpenChartNote({t:bar.observedAt||bar.t,price:bar.mid});
  });
  document.querySelectorAll('[data-timeframe]').forEach(button=>button.addEventListener('click',()=>{
    rangeMinutes=Number(button.dataset.timeframe);document.querySelectorAll('[data-timeframe]').forEach(el=>el.classList.toggle('active',el===button));hover=-1;setNoteMode(false);if(sharedMode()){sharedGeneration++;sharedLastPoll=0;sharedHistoryKey='';sharedPoints.clear();void refreshShared();}draw();refreshHistory();
  }));
  function openPanel(panel){
    document.querySelectorAll('[data-panel]').forEach(el=>el.classList.toggle('active',el.dataset.panel===panel));
    document.querySelectorAll('[data-panel-content]').forEach(el=>{el.hidden=el.dataset.panelContent!==panel;});
  }
  document.querySelectorAll('[data-panel]').forEach(b=>b.addEventListener('click',()=>openPanel(b.dataset.panel)));
  document.querySelectorAll('[data-open-editor]').forEach(b=>b.addEventListener('click',()=>openPanel('editor')));
  document.querySelectorAll('[data-show-editor]').forEach(link=>link.addEventListener('click',()=>openPanel('editor')));
  if(new URLSearchParams(location.search).get('strategy')==='new' || (location.hash==='#strategy-lab' && !new URLSearchParams(location.search).get('strategy'))) openPanel('editor');
  window.addEventListener('resize',draw);
  window.addEventListener('treasury:language',()=>{setNoteMode(noteMode);draw();});
  if(typeof ResizeObserver==='function')new ResizeObserver(()=>draw()).observe(canvas.parentElement);
  let snapshotRequest=false;
  let authExpired=false;
  let lastWallet=null;
  const usd=v=>Number.isFinite(v)?new Intl.NumberFormat('en-US',
    {style:'currency',currency:'USD',maximumFractionDigits:2}).format(v):'—';
  function renderPrice({brokerFresh,ref,quote,feed}){
    if(sharedMode())return;
    const stored=!brokerFresh&&closedSnapshot;
    const reference=!brokerFresh&&!stored&&ref?.fresh;
    data.displaySource=brokerFresh||stored?'broker':reference?'reference':'none';
    const price=brokerFresh?(Number(quote.bid)+Number(quote.ask))/2:stored?stored.price:reference?Number(ref.price):NaN;
    const t=brokerFresh?quote.tickAt:stored?new Date(stored.at).toISOString():reference?ref.updatedAt:null;
    const closed=stored&&scheduledClosure(feed);
    const label=brokerFresh?'BROKER MT5':stored?closed?'MARKET CLOSED':'BROKER SNAPSHOT · STALE':reference?'INDICATIVE · Gold API':'NO FRESH PRICE';
    const detail=brokerFresh?`${tr('Broker bid')} ${usd(quote.bid)} · ${tr('ask')} ${usd(quote.ask)}`:
     stored?(stored.kind==='candle'?'Last verified candle close':'Last observed broker quote'):reference?'Indicative USD / troy oz · no broker bid/ask':'Price unavailable';
    for(const id of ['gold-current-price','gold-chart-price']){
     const el=document.getElementById(id);if(el)el.textContent=usd(price);
    }
    for(const [id,value] of [['gold-bid-ask',tr(detail)],['gold-source-label',tr(label)],['gold-status-text',tr(detail)],['gold-last-tick',t?t.slice(0,19).replace('T',' ')+' UTC':'—']]){
     const el=document.getElementById(id);if(el)el.textContent=value;
    }
    const status=document.getElementById('gold-feed-status');
    if(status){status.textContent=tr(label);status.className='status '+(brokerFresh?'positive':stored||reference?'neutral':'negative');}
  }
  const scheduledClosure=feed=>window.TreasuryMarketHours?.closureFor({broker_server:feed?.brokerServer,environment:feed?.environment});
  async function refreshClosingArchive(wallet){
    if(sharedMode()||!wallet||Date.now()-closeRequestedAt<120000)return;
    closeRequestedAt=Date.now();
    try{
      const query=new URLSearchParams({wallet,days:'7',resolution:'H1'});
      const response=await fetch('/api/gold/history?'+query,{credentials:'same-origin',cache:'no-store'});
      if(!response.ok||wallet!==lastWallet)return;
      const result=await response.json(),last=result.points?.at(-1);
      if(wallet!==lastWallet||!last||result.source!=='mt5_bid_ohlc_calibrated')return;
      closedSnapshot=closingSnapshot(closedSnapshot,null,null,{at:last.t+3600000,price:last.close,kind:'candle'});
      if(latestMarket&&!latestMarket.brokerFresh){renderPrice(latestMarket);if(canvas.offsetParent)draw();}
    }catch{/* The last observed broker tick remains available. */}
  }
  async function refreshMarket(){
    if(sharedMode()){await refreshShared();return;}
    if(document.hidden||snapshotRequest||authExpired)return;
    const selected=document.getElementById("wallet-select")?.value||"";
    if(selected===lastWallet&&!latestMarket?.brokerFresh&&scheduledClosure(latestMarket?.feed)&&Date.now()-lastMarketPoll<15000)return;
    snapshotRequest=true;lastMarketPoll=Date.now();
    if(archived())void refreshHistory();
    try{
      const wallet=document.getElementById('wallet-select')?.value||'';
      const switched=wallet!==lastWallet;
      if(switched){closedSnapshot=null;latestMarket=null;closeRequestedAt=0;historyKey='';historyPoints=[];historySource='';historyFetched=0;historyRequest++;if(lastWallet!==null){markerPanel.close();data.points=[];data.annotations=[];recentTicks=[];}lastFull=0;lastWallet=wallet;draw();}
      const full=switched||Date.now()-lastFull>10000;
      const params=new URLSearchParams();if(wallet)params.set('wallet',wallet);if(!full)params.set('fast','1');
      const response=await fetch('/api/gold/market?'+params.toString(),{credentials:'same-origin',cache:'no-store',
        headers:{Accept:'application/json'}});
      if(response.status===401){authExpired=true;throw new Error('Session expired');}
      if(!response.ok)throw new Error('Market snapshot unavailable');
      const payload=await response.json();
      if((document.getElementById('wallet-select')?.value||'')!==wallet)return;
      if(!payload?.ok||!Array.isArray(payload.points))throw new Error('Invalid market snapshot');
      const incoming=payload.points.filter(p=>Number.isFinite(p.t)&&Number.isFinite(p.bid)
        &&Number.isFinite(p.ask)&&p.bid>0&&p.ask>=p.bid).sort((a,b)=>a.t-b.t);
      if(full){lastFull=Date.now();if(incoming.length||!data.points?.length)data.points=incoming;if(payload.recentTicks?.length||!recentTicks.length)recentTicks=payload.recentTicks||[];}
      else{const merged=new Map((data.points||[]).map(p=>[p.bucket??Math.floor(p.t/60000)*60000,p]));for(const p of incoming)merged.set(p.bucket??Math.floor(p.t/60000)*60000,p);data.points=[...merged.values()].sort((a,b)=>a.t-b.t).slice(-500);}
      if(payload.quote?.fresh){const q=payload.quote;const t=Date.parse(q.tickAt);if(Number.isFinite(t)&&!recentTicks.some(p=>p.t===t))recentTicks.push({t,bid:q.bid,ask:q.ask});recentTicks=recentTicks.filter(p=>p.t>t-300000).sort((a,b)=>a.t-b.t);}
      const ref=payload.reference;
      if(full||payload.referencePoints?.length)data.referencePoints=(payload.referencePoints||[]).filter(p=>Number.isFinite(p.t)&&Number.isFinite(p.price)&&p.price>0)
        .sort((a,b)=>a.t-b.t);
      if(ref?.fresh && Number.isFinite(ref.price)){
        const t=Date.parse(ref.updatedAt);
        if(Number.isFinite(t)&&!data.referencePoints.some(p=>p.t===t))
          data.referencePoints.push({t,price:ref.price});
      }
      const brokerFresh=Boolean(payload.quote?.fresh&&payload.feed?.heartbeatFresh&&payload.feed?.state==='connected');
      latestMarket={brokerFresh,ref,quote:payload.quote,feed:payload.feed};
      closedSnapshot=closingSnapshot(closedSnapshot,payload.quote,data.points,null);
      renderPrice(latestMarket);
      if(!brokerFresh)void refreshClosingArchive(wallet);
      if(canvas.offsetParent)draw();
    }catch(error){
      const status=document.getElementById('gold-feed-status');
      if(status){status.textContent=tr(authExpired?'SIGN IN AGAIN':'FEED UNAVAILABLE');status.className='status neutral';}
    }finally{snapshotRequest=false;}
  }
  window.addEventListener('treasury:session',event=>{classicSession=event.detail;if(canvas.offsetParent)draw();});
  window.addEventListener('treasury:arena-markers',event=>{arenaSession=event.detail;if(canvas.offsetParent)draw();});
  window.addEventListener('treasury:workspace-view',()=>{if(canvas.offsetParent)draw();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshMarket();});
  setInterval(refreshMarket,1000);
  refreshMarket();
  draw();
})();
