// One station is one 5x5 game tile. Every connector is bidirectional.
export const policies={
  choice:{title:'十字商心',quota:[12,28,12,12],goal:'客流最短路径',spacing:4},
  district:{title:'四坊生活圈',quota:[10,20,22,20],goal:'每坊有店、有家、有服务',spacing:4},
  trade:{title:'双市经营环',quota:[10,34,16,8],goal:'补货、经营、消费串联',spacing:3},
  axis:{title:'中轴游城',quota:[22,18,10,10],goal:'按南北次序辨认城市',spacing:4},
  quest:{title:'岔路寻宝',quota:[14,18,8,12],goal:'绕行换奖励，短路快回城',spacing:3}
};
export const roles=['名片','商店','居住','服务'];
const key=(x,y)=>x+','+y;
export function makeGraph(policy,lines,network,bounds){
  const [x0,y0,dx,dy]=bounds;
  const nodes=new Map(),byId=new Map(network.map(r=>[r.id,r]));
  // Align free rails with concentrations of imported higher-order streets.
  const hist=[new Map(),new Map()],seeds=[];
  for(const line of lines){
    const r=byId.get(line.id);
    if(!r||line.rank<3||(line.level??'surface')!=='surface'||(line.layer??0)!==0)continue;
    seeds.push({...line,xy:r.xy});
    for(let i=1;i<r.xy.length;i++){
      const [a,b]=r.xy[i-1],[c,d]=r.xy[i],vertical=Math.abs(d-b)>Math.abs(c-a);
      const index=vertical?0:1,col=Math.round(vertical?(a+c-2*x0)/dx*26.5:(b+d-2*y0)/dy*28.5);
      const weight=Math.hypot(c-a,d-b)*line.widthM;
      hist[index].set(col,(hist[index].get(col)||0)+weight)
    }
  }
  if(!seeds.length)throw Error('Need visible surface roads at secondary rank or higher');
  const peak=(i,x)=>[x,x-1,x+1].sort((a,b)=>(hist[i].get(b)||0)-(hist[i].get(a)||0))[0];
  const X=peak(0,26),Y=peak(1,29),L=peak(0,13),R=peak(0,40),T=peak(1,15),B=peak(1,43);
  function get(x,y){
    const id=key(x,y);
    if(!nodes.has(id))nodes.set(id,{id,x,y,next:[],choice:0});
    return nodes.get(id);
  }
  function rail(x,y,u,v){
    const a=Math.sign(u-x),b=Math.sign(v-y);
    if(a&&b)throw Error('Road must follow grid');
    while(x!==u||y!==v){
      const p=get(x,y),q=get(x+a,y+b);
      if(!p.next.includes(q.id)){p.next.push(q.id);q.next.push(p.id)}
      x+=a;y+=b;
    }
  }
  function loop(x,y,u,v){rail(x,y,u,y);rail(u,y,u,v);rail(u,v,x,v);rail(x,v,x,y)}
  if(policy==='choice'){
    loop(3,3,50,54);loop(L,T,R,B);
    rail(3,Y,50,Y);rail(X,3,X,54);
  }else if(policy==='district'){
    for(const [a,c] of [[3,X-3],[X+3,50]])for(const [b,d] of [[3,Y-3],[Y+3,54]])loop(a,b,c,d);
    for(const x of [L,R])rail(x,Y-3,x,Y+3);
    for(const y of [T,B])rail(X-3,y,X+3,y);
  }else if(policy==='trade'){
    loop(4,6,49,51);rail(4,Y,49,Y);rail(L,6,L,51);rail(R,6,R,51);
    rail(L,T,R,T);rail(L,B,R,B);
  }else if(policy==='axis'){
    loop(6,5,47,52);rail(X,5,X,52);rail(6,Y,47,Y);
    rail(6,T,X,T);rail(X,B,47,B);
    loop(X-6,Y-6,X+6,Y+6);
  }else{
    loop(4,4,49,53);rail(4,Y,49,Y);rail(X,4,X,Y);
    rail(L,Y,L,B);rail(L,B,R,B);rail(R,B,R,Y);
    rail(R,4,R,T);rail(X,T,R,T)
  }
  const list=[...nodes.values()];
  // Unweighted shortest-path betweenness and mean-depth inverse on the playable graph.
  for(const start of list){
    const q=[start],dist=new Map([[start,0]]),pred=new Map(),ways=new Map([[start,1]]),dep=new Map();
    let sum=0;
    for(const n of q)for(const id of n.next){
      const t=nodes.get(id),d=dist.get(n)+1;
      if(!dist.has(t)){dist.set(t,d);q.push(t);pred.set(t,[]);ways.set(t,0);sum+=d}
      if(dist.get(t)===d){pred.get(t).push(n);ways.set(t,ways.get(t)+ways.get(n))}
    }
    if(q.length!==list.length||start.next.length<2)throw Error('Disconnected route or dead end');
    start.access=(list.length-1)/sum;
    for(const n of q.reverse()){
      if(n===start)continue;
      n.choice+=dep.get(n)||0;
      for(const p of pred.get(n))dep.set(p,(dep.get(p)||0)+ways.get(p)/ways.get(n)*(1+(dep.get(n)||0)))
    }
  }
  const mc=Math.max(...list.map(n=>n.choice)),ma=Math.max(...list.map(n=>n.access));
  for(const n of list){
    n.choice=+(n.choice/mc).toFixed(4);n.access=+(n.access/ma).toFixed(4);
    n.district=(n.x<X?'西':'东')+(n.y<Y?'北':'南');
    const x=x0+(n.x+.5)/54*dx,y=y0+(n.y+.5)/58*dy;
    let best=Infinity,match;
    for(const r of seeds)for(let i=1;i<r.xy.length;i++){
      const [a,b]=r.xy[i-1],[c,d]=r.xy[i],u=c-a,v=d-b;
      const t=Math.max(0,Math.min(1,((x-a)*u+(y-b)*v)/(u*u+v*v||1)));
      const sq=(x-a-t*u)**2+(y-b-t*v)**2;
      if(sq<best){best=sq;match=r}
    }
    n.sourceRoad=match.id;n.referenceDistanceM=Math.round(Math.sqrt(best))
  }
  return {list,X,Y,cycles:list.reduce((s,n)=>s+n.next.length,0)/2-list.length+1}
}
export function distanceMap(list,startIds){
  const nodes=new Map(list.map(n=>[n.id,n])),dist=new Map(startIds.map(i=>[i,0]));
  const queue=[...startIds];
  for(const id of queue)for(const j of nodes.get(id).next)if(!dist.has(j)){queue.push(j);dist.set(j,dist.get(id)+1)}
  return dist;
}
