export function sum(rows,key){
  return rows.every(row=>row[key]!=null&&Number.isFinite(Number(row[key])))
    ? rows.reduce((total,row)=>total+Number(row[key]),0)
    : null;
}

export function strategyComparison(sessions,family){
  const groups=new Map();
  for(const session of sessions){
    if(session.source!=='live_quote')continue;
    for(const leg of session.legs){
      if(family!=='all'&&leg.family!==family)continue;
      const key=JSON.stringify([session.author?.id??session.author?.name??null,session.kind,session.mode,leg.id,leg.version]);
      if(!groups.has(key))groups.set(key,{l:leg,r:session,rows:[],records:new Map()});
      const group=groups.get(key);
      group.rows.push(leg);
      group.records.set(session.kind+':'+session.id,session);
    }
  }
  const rows=[...groups.values()].map(({l,r,rows,records})=>{
    const trades=sum(rows,'trades'),wins=sum(rows,'wins'),realized=sum(rows,'realized');
    const grossWin=sum(rows,'grossWin'),grossLoss=sum(rows,'grossLoss');
    return {l,r,records:[...records.values()],metrics:{
      strategy:l.id,family:l.family??null,engine:r.mode??null,account:r.author?.name??null,sessions:records.size,trades,
      winRate:wins!==null&&trades>0?100*wins/trades:null,
      profitFactor:grossWin!==null&&grossLoss>0?grossWin/grossLoss:null,
      realized,marked:sum(rows,'marked'),expectancy:realized!==null&&trades>0?realized/trades:null
    }};
  });
  // Rank only available realized results within the current filtered population.
  const ranked=sortComparison(rows,'realized','descending');let rank=0,last=null;
  ranked.forEach((row,index)=>{const value=row.metrics.realized;if(value==null){row.metrics.rank=null;return;}if(index===0||value!==last)rank=index+1;row.metrics.rank=rank;last=value;});
  return rows;
}

export function sortComparison(rows,key,direction){
  return [...rows].sort((a,b)=>{
    const left=a.metrics[key],right=b.metrics[key];
    if(left==null||right==null)return Number(left==null)-Number(right==null);
    const difference=typeof left==='string'?left.localeCompare(right,undefined,{numeric:true}):left-right;
    return direction==='ascending'?difference:-difference;
  });
}
