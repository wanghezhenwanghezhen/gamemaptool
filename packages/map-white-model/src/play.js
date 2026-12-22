'use strict';
(()=>{
const el=id=>document.getElementById(id),data=JSON.parse(el('data').textContent);
const notes=data.map(p=>({policy:p.policy,revision:p.revision,decision:'待审',comment:''})),roles=['名片','商店','居住','服务'];
const colors=['#bd542f','#0a7b69','#8c9f8c','#517fbb'],states=new Map();
const rules={
 choice:['内外环接十字干道，优先把店铺摆在最短路径汇聚处。把住宅留在外圈，让玩家回城办事时多次经过店铺。','代价是外围商店容易被略过。'],
 district:['四个街坊各自成环。按区轮流分配商店、居住和服务，每区两条路通往邻区。','近处就能办齐事务，跨区动机要靠集章。'],
 trade:['两条纵向市场街串起横向通道。先布店，再把服务和居住放到商店周围。落在服务点补货，到住宅交付。','经营点密度高，地标之间可能缺少停顿。'],
 axis:['一条南北主街贯穿外环。指定轴线锚点按顺序落位，东西向安排商街，支环绕行后回主街。','方向感强，沿轴走到底的路线较容易预测。'],
 quest:['大环连接捷径与绕路线。先在岔路布关键点，再在远离已有事件的位置追加寻宝点。','探索奖励多，进店和补货的步数更难控制。']
};
let i=0,p,nodes,buildings,s,mode='flat',selected;
const txt=(id,v)=>el(id).textContent=v;
function add(parent,tag,text){const n=document.createElement(tag);n.textContent=text;parent.append(n);return n}
function svg(tag,attrs,label){
 const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
 for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
 if(label!=null)n.textContent=label;
 el('map').append(n);return n
}
function show(b){
 selected=b.id;el('choice').value=b.id;
 txt('info',b.name+' · '+b.role+' · '+b.id+'。'+b.reason+'。'+(b.evidence?.length?b.evidence.join('、')+'。':'')+'原型按全图归一后，与试排入口相距 '+b.offsetTiles+' 个路块。入口在 '+b.station+'，相对经过率 '+b.centrality+'。');
 draw()
}
function draw(){
 for(const k of ['flat','mass','reach','traffic'])el(k).setAttribute('aria-pressed',String(mode===k));
 const map=el('map');map.hidden=mode==='mass';map.style.display=mode==='mass'?'none':'';el('image').hidden=mode!=='mass';
 map.replaceChildren();el('legend').replaceChildren();
 if(mode==='mass')return;
 const onRoute=new Set(s.trail);
 function legend(c,t){
  const node=add(el('legend'),'span',''),dot=add(node,'i','');dot.style.background=c;node.append(t)
 }
 if(mode==='traffic')for(const [t,c] of new Map(p.roads.map(r=>[r.info.grade,r.info.color])))legend(c,t);
 else if(mode==='reach'){legend('#c5532d','经过率高');legend('#b8c7bd','经过率低')}
 else{roles.forEach((r,k)=>legend(colors[k],r));legend('#dc9512','玩家')}
 svg('rect',{width:270,height:290,rx:3,fill:'#fafbf6',stroke:'#afc3b5','stroke-width':.5});
 for(const [index,n] of p.stations.entries()){
  const info=p.roads[index].info;
  const fill=mode==='traffic'?info.color:mode==='reach'?'hsl('+(135-122*n.choice)+' '+(10+60*n.choice)+'% '+(80-34*n.choice)+'%)':onRoute.has(n.id)?'#efc461':'#b3c6bd';
  const tile=svg('rect',{x:n.x*5,y:n.y*5,width:5,height:5,fill,stroke:'#f5faf6','stroke-width':.24});
  const label=document.createElementNS(tile.namespaceURI,'title');
  label.textContent=info.grade+' · '+info.sourceRoad+' · 参考 '+info.sourceWidthM+' m · 试排 15 m · '+(n.event||'通行');tile.append(label);
  if(n.event&&mode==='flat')svg('circle',{cx:n.x*5+2.5,cy:n.y*5+2.5,r:n.next.length>2?1.65:1.15,fill:n.event==='寻宝'?'#d88a24':'white',stroke:'#517168','stroke-width':.35});
 }
 const labels=[];
 for(const b of p.parcels){
  const [x,y,w,h]=b.rect,active=selected===b.id;
  const block=svg('rect',{x:x+.5,y:y+.5,width:w-1,height:h-1,rx:1,fill:colors[roles.indexOf(b.role)],opacity:mode==='flat'||active?1:.32,
   stroke:active?'#152f29':'white','stroke-width':active?1.25:.35,'data-stop':b.id});
  block.onclick=()=>show(b);
  const t=document.createElementNS(block.namespaceURI,'title');t.textContent=b.name;block.append(t);
  if(active||mode==='flat'&&p.anchors.includes(b.id))labels.push(b);
 }
 const used=[];
 for(const b of labels.sort((a,b)=>Number(b.id===selected)-Number(a.id===selected))){
  const text=b.name.slice(0,9),[x,y,w,h]=b.rect,width=text.length*4.4+4,u=Math.max(width/2,Math.min(270-width/2,x+w/2)),v=y+h/2;
  if(used.some(([a,b,l])=>Math.abs(v-b)<7&&Math.abs(u-a)<(l+width)/2))continue;
  used.push([u,v,width]);
  svg('rect',{x:u-width/2,y:v-3.3,width,height:6.6,fill:'#fffffff0',rx:1,'pointer-events':'none'});
  svg('text',{x:u,y:v+1.55,'font-size':4.2,'text-anchor':'middle',fill:'#183930','pointer-events':'none'},text)
 }
 const here=nodes.get(s.pos);
 svg('circle',{cx:here.x*5+2.5,cy:here.y*5+2.5,r:3.2,fill:'#ffc452',stroke:'#633c0b','stroke-width':1});
}
function init(){return {pos:p.start,previous:null,coins:12,stock:0,stamps:new Set(),shops:new Set(),remaining:0,trail:[],turn:0,msg:'从南侧出发，每步 15 米。'}}
function move(next){
 s.previous=s.pos;s.pos=next;s.trail.push(next);s.remaining--;
 const n=nodes.get(next),b=buildings.get(n.building);
 if(n.role==='名片')s.stamps.add(n.id);
 if(!s.remaining){
  let event=n.event||'通行';
  if(event==='开店'){
    if(s.shops.has(n.id)){s.coins+=4;event='再访自营店，收入 4 币'}
    else if(s.coins>=3){s.coins-=3;s.shops.add(n.id);event='开店，支出 3 币'}
    else event='余额不足，保留店址'
  }else if(event==='补货'){s.stock+=2;event='补货 2 件'}
  else if(event==='交付'){
    if(s.stock){s.stock--;s.coins+=s.shops.size?5:2;event='交付 1 件，收入 '+(s.shops.size?5:2)+' 币'}
    else event='暂无货物，先找服务点'
  }else if(event==='寻宝'){s.coins+=2;event='寻宝，收入 2 币'}
  else if(event==='休整'){s.coins++;event='休整，补贴 1 币'}
  s.msg='第 '+s.turn+' 回合 · '+(b?.name||'路口 '+n.id)+' · '+event;
  if(b)show(b)
 }
}
function advance(steps=0,first=null){
 if(steps){s.turn++;s.remaining=steps;s.roll=steps;s.trail=[s.pos]}
 if(first)move(first);
 el('branches').replaceChildren();
 while(s.remaining>0){
  const n=nodes.get(s.pos),opts=n.next.filter(id=>id!==s.previous);
  if(opts.length===1){move(opts[0]);continue}
  for(const id of opts){
   const q=nodes.get(id),dir=q.x>n.x?'东':q.x<n.x?'西':q.y>n.y?'南':'北';
   let t=q,prev=n.id,d=1;
   while(!t.event&&t.next.length===2&&d<12){const next=t.next.find(k=>k!==prev);prev=t.id;t=nodes.get(next);d++}
   const btn=add(el('branches'),'button',dir+' · '+d+' 步到'+(t.event||'岔口'));
   btn.onclick=()=>advance(0,id)
  }
  break
 }
 txt('status',s.remaining?'请选择方向，还剩 '+s.remaining+' 步':s.turn?'本轮走了 '+s.roll+' 步':'准备出发');
 txt('ledger',s.coins+' 币　库存 '+s.stock+'　自营 '+s.shops.size+'　印章 '+s.stamps.size);
 txt('log',s.msg);el('step').disabled=el('roll').disabled=!!s.remaining;draw();
}
function select(index){
 i=index;p=data[i];nodes=new Map(p.stations.map(n=>[n.id,n]));buildings=new Map(p.parcels.map(b=>[b.id,b]));
 if(!states.has(i))states.set(i,init());s=states.get(i);
 txt('city',(p.city||'城市')+' · 玩法试排');txt('credit',p.attribution);
 txt('title',p.title);txt('goal',p.goal);txt('rule',rules[p.policy][0]);txt('risk',rules[p.policy][1]);
 el('vote').value=notes[i].decision;el('note').value=notes[i].comment;
 [...el('plans').children].forEach((b,j)=>b.setAttribute('aria-pressed',String(j===i)));
 [...el('table').children].forEach((b,j)=>b.classList.toggle('active',j===i));
 el('white').href=p.policy+'/preview.html';el('cards').href=p.policy+'/production-review.html';el('roster').href=p.policy+'/roster.json';el('image').src=p.policy+'/massing.png';
 el('metrics').replaceChildren();
 for(const [k,v] of [...roles.map((r,j)=>[r,p.stats.counts[j]]),['建筑入口',p.gates],['独立环',p.stats.cycles],['距最近事件最远',p.stats.maxEventDistance+' 步']]){
  const row=add(el('metrics'),'div',k);row.className='metric';add(row,'b',v)
 }
 const menu=el('choice');menu.replaceChildren();
 for(const b of p.parcels)menu.add(new Option(b.name,b.id));
 show(buildings.get(nodes.get(s.pos).building)??p.parcels[0]);advance()
}
data.forEach((plan,j)=>{
 const b=add(el('plans'),'button',(j+1)+'　'+plan.title);b.onclick=()=>select(j);
 const st=plan.stats,row=add(el('table'),'tr','');
 for(const x of [plan.title,plan.parcels.length,st.tiles,st.cycles,st.junctions,st.events,st.homeToShop??'—',st.shopChoice??'—'])add(row,'td',x)
});
el('choice').onchange=()=>show(buildings.get(el('choice').value));
el('vote').onchange=e=>notes[i].decision=e.target.value;
el('note').oninput=e=>notes[i].comment=e.target.value;
el('export').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({schema:'game-review/1',parent:data[0].parent,notes},null,2)],{type:'application/json'}));a.download='游戏地图意见.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)};
for(const k of ['flat','mass','reach','traffic'])el(k).onclick=()=>{mode=k;draw()};
el('reset').onclick=()=>{states.delete(i);select(i)};
el('roll').onclick=()=>advance(1+Math.floor(Math.random()*6));el('step').onclick=()=>advance(1);
select(0)
})();
