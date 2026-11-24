(function bootTreasuryDashboard(){
  const dataset=document.getElementById('chart-dataset');
  const canvas=document.getElementById('gold-chart');
  if(!dataset||!canvas)return;
  let data;
  try{data=JSON.parse(dataset.textContent);}catch{return;}
  const empty=document.getElementById('chart-empty');
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  let timeframe=1;
  let hover=-1;
  const ma=(bars,period)=>bars.map((_,i)=>i+1<period?null:bars.slice(i-period+1,i+1).reduce((a,p)=>a+p.mid,0)/period);
  function aggregate(){
    const buckets=new Map();
    const referenceMode=data.displaySource==='reference';
    const observations=referenceMode?(data.referencePoints||[]).map(p=>({t:p.t,mid:p.price})):(data.points||[]).map(p=>({t:p.t,mid:p.close??(p.bid+p.ask)/2,open:p.open,high:p.high,low:p.low}));
    for(const p of observations){
      if(!Number.isFinite(p.t)||!Number.isFinite(p.mid))continue;
      const ts=Math.floor(p.t/(timeframe*60000))*timeframe*60000;
      const b=buckets.get(ts); const lo=Number.isFinite(p.low)?p.low:p.mid,hi=Number.isFinite(p.high)?p.high:p.mid;
      if(b){b.low=Math.min(b.low,lo);b.high=Math.max(b.high,hi);b.mid=p.mid;b.observedAt=p.t;}
      else buckets.set(ts,{t:ts,observedAt:p.t,mid:p.mid,open:Number.isFinite(p.open)?p.open:p.mid,low:lo,high:hi});
    }
    return [...buckets.values()].sort((a,b)=>a.t-b.t).slice(-280);
  }
  function draw(){
    const box=canvas.getBoundingClientRect(), w=Math.max(320,box.width),h=Math.max(280,box.height);
    const ratio=Math.min(2,window.devicePixelRatio||1);canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);
    const bars=aggregate();empty.hidden=bars.length>=1;
    const pad={l:18,r:75,t:25,b:40},pw=w-pad.l-pad.r,ph=h-pad.t-pad.b;
    const gold='#d3ac60',blue='#6ca5c5',violet='#a88dc1';
    ctx.strokeStyle='#29343c';ctx.fillStyle='#8a959d';ctx.lineWidth=1;ctx.font='11px ui-monospace,monospace';
    if(bars.length<2){
      for(let i=0;i<5;i++){const y=pad.t+i*ph/4;ctx.beginPath();ctx.moveTo(pad.l,y);ctx.lineTo(w-pad.r,y);ctx.stroke();}
      if(bars.length===1){
        const y=pad.t+ph/2;ctx.strokeStyle='#d3ac60';ctx.lineWidth=2;
        ctx.beginPath();ctx.moveTo(pad.l,y);ctx.lineTo(pad.l+pw,y);ctx.stroke();
        ctx.fillStyle='#d3ac60';ctx.fillText(bars[0].mid.toFixed(2),w-pad.r+7,y+4);
      }
      return;
    }
    const fast=ma(bars,Math.max(2,Math.round(Number(data.fast)||10))),slow=ma(bars,Math.max(3,Math.round(Number(data.slow)||30)));
    const vals=[...bars.flatMap(b=>[b.low,b.high]),...fast.filter(v=>v!==null),...slow.filter(v=>v!==null)];
    let min=Math.min(...vals),max=Math.max(...vals),margin=Math.max(.2,(max-min)*.15);min-=margin;max+=margin;
    const x=i=>pad.l+pw*i/(bars.length-1),y=v=>pad.t+ph-(v-min)/(max-min)*ph;
    for(let i=0;i<=5;i++){
      const val=min+(max-min)*i/5,yp=y(val);ctx.strokeStyle='#283239';ctx.beginPath();ctx.moveTo(pad.l,yp);ctx.lineTo(pad.l+pw,yp);ctx.stroke();ctx.fillStyle='#85919b';ctx.fillText(val.toFixed(2),w-pad.r+9,yp+4);
    }
    ctx.fillStyle='#87929b';
    for(let i=0;i<=4;i++){const ix=Math.round((bars.length-1)*i/4),dt=new Date(bars[ix].t);ctx.fillText(dt.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}),Math.max(pad.l,x(ix)-16),h-13);}
    const plot=(values,color,width)=>{
      ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineJoin='round';
      let started=false;
      values.forEach((v,i)=>{if(v==null)return;const xx=x(i),yy=y(v);if(!started){ctx.moveTo(xx,yy);started=true;}else ctx.lineTo(xx,yy);});if(started)ctx.stroke();
    };
    const prices=bars.map(b=>b.mid);
    ctx.beginPath();ctx.moveTo(x(0),y(prices[0]));prices.forEach((v,i)=>ctx.lineTo(x(i),y(v)));ctx.lineTo(x(bars.length-1),pad.t+ph);ctx.lineTo(x(0),pad.t+ph);ctx.closePath();
    const fill=ctx.createLinearGradient(0,pad.t,0,pad.t+ph);fill.addColorStop(0,'rgba(211,172,96,.14)');fill.addColorStop(1,'rgba(211,172,96,0)');ctx.fillStyle=fill;ctx.fill();
    if(data.displaySource==='broker'){const cw=Math.max(1,Math.min(12,pw/bars.length*.65));bars.forEach((b,i)=>{const xx=x(i);ctx.strokeStyle=ctx.fillStyle=b.mid>=b.open?'#57b99b':'#d56c72';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(xx,y(b.high));ctx.lineTo(xx,y(b.low));ctx.stroke();ctx.fillRect(xx-cw/2,Math.min(y(b.open),y(b.mid)),cw,Math.max(1,Math.abs(y(b.open)-y(b.mid))));});}else plot(prices,gold,2);plot(fast,blue,1.4);plot(slow,violet,1.4);
    // Show only markers supported by the currently visible quote history.
    for(const mark of data.trades||[]){
      if(!Number.isFinite(mark.t)||!Number.isFinite(mark.price))continue;
      let ix=bars.findIndex(b=>b.t>=mark.t);if(ix<0||mark.t<bars[0].t)continue;
      ctx.beginPath();ctx.fillStyle=mark.type==='entry'?'#86c7a5':'#ec9c8a';ctx.arc(x(ix),y(mark.price),4,0,Math.PI*2);ctx.fill();
    }
    for(const annotation of data.annotations||[]){
      const aligned=Math.floor(annotation.t/(timeframe*60000))*timeframe*60000;
      const ix=bars.findIndex(b=>b.t===aligned);
      if(ix<0||!Number.isFinite(annotation.price))continue;
      ctx.beginPath();ctx.fillStyle=annotation.kind==='risk'?'#e48c8e':'#69c8b0';
      ctx.strokeStyle='#182126';ctx.lineWidth=2;
      ctx.arc(x(ix),y(annotation.price),6,0,Math.PI*2);ctx.fill();ctx.stroke();
    }
    if(hover>=0&&hover<bars.length){
      const b=bars[hover];ctx.strokeStyle='#83929e';ctx.setLineDash([4,5]);ctx.beginPath();ctx.moveTo(x(hover),pad.t);ctx.lineTo(x(hover),pad.t+ph);ctx.stroke();ctx.setLineDash([]);
      ctx.fillStyle='#d4b675';ctx.fillText(b.mid.toFixed(2),Math.max(20,Math.min(w-110,x(hover)-30)),pad.t+16);
    }
  }
  canvas.addEventListener('mousemove',e=>{const bars=aggregate();if(!bars.length)return;const rect=canvas.getBoundingClientRect();hover=Math.max(0,Math.min(bars.length-1,Math.round((e.clientX-rect.left-18)/(rect.width-93)*(bars.length-1))));draw();});
  canvas.addEventListener('mouseleave',()=>{hover=-1;draw();});
  canvas.addEventListener('click',event=>{
    if(data.displaySource!=='broker'||typeof window.TreasuryOpenChartNote!=='function')return;
    const bars=aggregate();
    if(bars.length<2)return;
    const rect=canvas.getBoundingClientRect();
    const index=Math.max(0,Math.min(bars.length-1,Math.round((event.clientX-rect.left-18)/(rect.width-93)*(bars.length-1))));
    const bar=bars[index];
    window.TreasuryOpenChartNote({t:bar.observedAt||bar.t,price:bar.mid});
  });
  document.querySelectorAll('[data-timeframe]').forEach(button=>button.addEventListener('click',()=>{
    timeframe=Number(button.dataset.timeframe);document.querySelectorAll('[data-timeframe]').forEach(el=>el.classList.toggle('active',el===button));hover=-1;draw();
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
  let snapshotRequest=false;
  let authExpired=false;
  const usd=v=>Number.isFinite(v)?new Intl.NumberFormat('en-US',
    {style:'currency',currency:'USD',maximumFractionDigits:2}).format(v):'—';
  async function refreshMarket(){
    if(document.hidden||snapshotRequest||authExpired)return;
    snapshotRequest=true;
    try{
      const response=await fetch('/api/gold/market',{credentials:'same-origin',cache:'no-store',
        headers:{Accept:'application/json'}});
      if(response.status===401){authExpired=true;throw new Error('Session expired');}
      if(!response.ok)throw new Error('Market snapshot unavailable');
      const payload=await response.json();
      if(!payload?.ok||!Array.isArray(payload.points))throw new Error('Invalid market snapshot');
      data.points=payload.points.filter(p=>Number.isFinite(p.t)&&Number.isFinite(p.bid)
        &&Number.isFinite(p.ask)&&p.bid>0&&p.ask>=p.bid).sort((a,b)=>a.t-b.t);
      const ref=payload.reference;
      data.referencePoints=(payload.referencePoints||[]).filter(p=>Number.isFinite(p.t)&&Number.isFinite(p.price)&&p.price>0)
        .sort((a,b)=>a.t-b.t);
      if(ref?.fresh && Number.isFinite(ref.price)){
        const t=Date.parse(ref.updatedAt);
        if(Number.isFinite(t)&&!data.referencePoints.some(p=>p.t===t))
          data.referencePoints.push({t,price:ref.price});
      }
      const brokerFresh=Boolean(payload.quote?.fresh&&payload.feed?.heartbeatFresh&&payload.feed?.state==='connected');
      const refFresh=Boolean(ref?.fresh&&!brokerFresh);
      data.displaySource=brokerFresh?'broker':refFresh?'reference':'none';
      const wallet=payload.feed?.wallet;
      const walletText=(key,value)=>{const el=document.getElementById('mt5-wallet-'+key);if(el)el.textContent=value;};
      for(const key of ['balance','equity','freeMargin','profit'])walletText(key,wallet?new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(wallet[key])+' '+wallet.currency:'—');
      walletText('positions',wallet?.positions==null?'—':String(wallet.positions));
      walletText('state',wallet?payload.feed.environment.toUpperCase()+' · '+payload.feed.brokerServer+' · read only':'No fresh verified account telemetry');
      const quote=payload.quote;
      const headerPrice=document.getElementById('gold-current-price');
      const chartPrice=document.getElementById('gold-chart-price');
      const bidAsk=document.getElementById('gold-bid-ask');
      const status=document.getElementById('gold-feed-status');
      const tick=document.getElementById('gold-last-tick');
      const detail=document.getElementById('gold-status-text');
      const mid=brokerFresh?(Number(quote.bid)+Number(quote.ask))/2:refFresh?Number(ref.price):NaN;
      const text=usd(mid);
      if(headerPrice)headerPrice.textContent=text;
      if(chartPrice)chartPrice.textContent=text;
      if(bidAsk)bidAsk.textContent=brokerFresh?`Broker bid ${usd(quote.bid)} · ask ${usd(quote.ask)}`:refFresh?'Indicative USD / troy oz · no broker bid/ask':'Price unavailable';
      const stamp=brokerFresh?quote.tickAt:refFresh?ref.updatedAt:null;
      if(tick)tick.textContent=stamp?stamp.slice(0,19).replace('T',' ')+' UTC':'—';
      if(status){status.textContent=brokerFresh?'BROKER MT5':refFresh?'INDICATIVE · Gold API':'NO FRESH PRICE';status.className='status '+(brokerFresh?'positive':refFresh?'neutral':'negative');}
      const source=document.getElementById('gold-source-label');
      if(source)source.textContent=brokerFresh?'BROKER MT5':refFresh?'INDICATIVE · Gold API':'NO FRESH PRICE';
      if(detail)detail.textContent=brokerFresh?'BROKER FEED LIVE':refFresh?'REFERENCE ONLY · NOT EXECUTABLE':'OFFLINE / STALE';
      if(canvas.offsetParent)draw();
    }catch(error){
      const status=document.getElementById('gold-feed-status');
      if(status){status.textContent=authExpired?'SIGN IN AGAIN':'FEED UNAVAILABLE';status.className='status neutral';}
    }finally{snapshotRequest=false;}
  }
  window.addEventListener('treasury:workspace-view',()=>{if(canvas.offsetParent)draw();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshMarket();});
  setInterval(refreshMarket,2000);
  refreshMarket();
  draw();
})();
