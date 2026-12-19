const scale = 400/Math.log(10);

export function interpolate(a,b,t) {
  return Array.from({length:Math.max(a.length,b.length)},(_,i) => {
    const v=a[i]??0;
    const value = i===0 ? v*(b[i]/v)**t : v+((b[i]??0)-v)*t;
    return i<2 ? Math.round(value) : +value.toFixed(6);
  });
}

export function grid(rows) {
  return rows.flatMap((row,i) => i===rows.length-1 ? [row] :
    [row,interpolate(row,rows[i+1],1/3),interpolate(row,rows[i+1],2/3)]);
}

// Bradley-Terry log likelihood with half a point per side per observed edge.
// Solve the information system with the last candidate fixed at zero.
export function ratings(n,games) {
  const edges = new Map();
  for (const {lo,hi,score} of games) {
    if (score===null) continue;
    const id = lo+':'+hi;
    if (!edges.has(id)) edges.set(id,{lo,hi,wins:0.5,total:1});
    const e=edges.get(id);
    e.wins+=score;
    e.total++;
  }
  const r=Array(n).fill(0);
  for (let iter=0;iter<60;iter++) {
    const A=Array.from({length:n},()=>Array(n+1).fill(0));
    for (const {lo,hi,wins,total} of edges.values()) {
      const p=1/(1+Math.exp(r[lo]-r[hi]));
      const w=total*p*(1-p);
      A[lo][lo]+=w; A[hi][hi]+=w;
      A[lo][hi]-=w; A[hi][lo]-=w;
      A[hi][n]+=wins-total*p; A[lo][n]-=wins-total*p;
    }
    let change=0;
    for(let j=0;j<n-1;j++) {
      const pivot=A[j][j];
      if(pivot<1e-10) throw Error('Disconnected ratings. Increase the ply cap or number of games.');
      for(let k=j;k<=n;k++) A[j][k]/=pivot;
      for(let i=0;i<n-1;i++) if(i!==j) {
        const f=A[i][j];
        for(let k=j;k<=n;k++) A[i][k]-=f*A[j][k];
      }
    }
    for(let i=0;i<n-1;i++) {
      r[i]+=A[i][n];
      change=Math.max(change,Math.abs(A[i][n]));
    }
    if(change<1e-8) return r.map(x=>x*scale);
  }
  throw Error('Rating fit failed to converge');
}

// Minimise squared adjacent gap errors, preserving the full-strength endpoint.
export function select(r,count=14) {
  let paths=r.map((_,i)=>({cost:0,ids:[i]}));
  for(let length=2;length<=count;length++) {
    paths=r.map((value,i)=>{
      let best;
      for(let j=0;j<i;j++) {
        if(!paths[j]) continue;
        const cost=paths[j].cost+(value-r[j]-200)**2;
        if(!best || cost<best.cost) best={cost,ids:[...paths[j].ids,i]};
      }
      return best;
    });
  }
  return paths.at(-1).ids;
}

export function report(games, count=14) {
  return Array.from({length:count-1},(_,lo)=>{
    const all=games.filter(g=>g.lo===lo);
    const played=all.filter(g=>g.score!==null);
    const n=played.length;
    const points=played.reduce((s,g)=>s+g.score,0);
    const gap=p=>Math.round(scale*Math.log(p/(1-p)));
    const p=points/n;
    const completePairs=new Map();
    for(const g of played) {
      if(!completePairs.has(g.round)) completePairs.set(g.round,[]);
      completePairs.get(g.round).push(g.score);
    }
    const pairs=[...completePairs.values()].filter(a=>a.length===2).map(([x,y])=>(x+y)/2);
    const k=pairs.length;
    const mean=pairs.reduce((a,b)=>a+b,0)/k;
    const se=Math.sqrt(pairs.reduce((s,v)=>s+(v-mean)**2,0)/(k*(k-1)));
    return {levels:[lo+1,lo+2],games:n,capped:all.length-n,points,
      score:n?+p.toFixed(4):null,elo:p>0&&p<1?gap(p):null,
      paired95:k>=30 && se>0 && mean>1.96*se && mean<1-1.96*se ?
        [gap(mean-1.96*se),gap(mean+1.96*se)] : null};
  });
}
