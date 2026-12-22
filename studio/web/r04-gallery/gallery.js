const get=id=>document.getElementById(id);
const modes=['无彩','试配一','试配二','试配三'];
const scopes=[['all','全部'],['indoor','室内材质'],['objects','物件材质']];
const slotNames={baseColor:'基色',secondaryColor:'副色',sheenColor:'绒光色',emissiveColor:'发光色'};
const byId=new Map(r04Materials.map(r=>[r.id,r]));
let activePath=null,scope='all',mode=0,active=null,detailMode=0,draw=null,live=false,pass='lit';
function buttons(parent,labels,selected,change){
 parent.replaceChildren(...labels.map((text,i)=>{const b=document.createElement('button');b.textContent=text;
  b.setAttribute('aria-pressed',String(i===selected));b.onclick=()=>change(i);return b}));
}
function swatch(color){const s=document.createElement('i');s.className='sw';s.style.setProperty('--c',color);return s}
function sample(r,i){return i?r.palettes[i-1].semantic_slots:{baseColor:'#B8B8B8',secondaryColor:'#8C8C8C'}}
function src(r,i){return r04Frame(r.id,i)}
function updateList(){
 if(!activePath) buttons(get('tabs'),scopes.map(s=>s[1]),scopes.findIndex(s=>s[0]===scope),i=>{scope=scopes[i][0];updateList()});
 buttons(get('filters'),modes,mode,i=>{mode=i;updateList()});
 const query=get('q').value.trim().toLowerCase(),rows=r04Materials.filter(r=>(activePath?activePath.matches(r.id):(scope==='all'||r.scope===scope))&&[r.id,r.name,r.subject,r.mechanism].join(' ').toLowerCase().includes(query));
 get('count').textContent=rows.length+' 项';
 get('list').replaceChildren(...rows.map(r=>{const b=document.createElement('button');b.className='card';b.dataset.id=r.id;
  const img=document.createElement('img');img.src=src(r,mode);img.loading='lazy';img.alt='';
  const meta=document.createElement('small');meta.append(r.id+'　',swatch(sample(r,mode).baseColor),modes[mode]);
  const name=document.createElement('b');name.textContent=r.name;b.append(img,meta,name);b.onclick=()=>openRow(r,mode);return b}));
}
function updateDetail(){
 get('key').textContent=active.id+'　/　'+active.subject;get('name').textContent=active.name;get('mech').textContent=active.mechanism;
 get('still').src=src(active,detailMode);get('still').hidden=live;get('canvas').hidden=!live;get('unlit').hidden=!live;
 get('live').textContent=live?'查看存档实帧':'打开实时试片';get('unlit').textContent=pass==='lit'?'切换至无光照':'切换至有光照';
 buttons(get('variants'),modes,detailMode,i=>{detailMode=i;updateDetail()});
 const slots={...sample(active,detailMode)};
 if(!detailMode && active.parameters.sheen)slots.sheenColor='#B8B8B8';
 if(!detailMode && active.parameters.emissiveIntensity)slots.emissiveColor='#555555';
 get('slots').replaceChildren(...Object.entries(slots).flatMap(([k,v])=>[swatch(v),(slotNames[k]||k)+' '+v+'　']));
 get('params').textContent=active.material_class+'　'+Object.entries(active.parameters).map(([k,v])=>k+' '+v).join('　');
 get('uv').textContent=active.uv_and_channel+'　粗糙度试验区间 '+active.roughness_sweep.join('–')+'。';
 get('readout').textContent='';
 if(live){try{draw??=createStudio(get('canvas'));const result=draw(active,detailMode,pass);get('readout').textContent='Three.js r'+result.version+' · '+pass+' · '+modes[detailMode];}
  catch(err){live=false;updateDetail();get('readout').textContent='WebGL 试片未运行。当前显示同机位存档实帧。'}}
}
function openRow(r,i){active=r;detailMode=i;live=false;pass='lit';updateDetail();if(!get('detail').open)get('detail').showModal()}
function route(){const query=new URLSearchParams(location.hash.slice(1)),r=byId.get(query.get('id'));
 if(query.has('scope')&&scopes.some(s=>s[0]===query.get('scope')))scope=query.get('scope');
 updateList();if(r)openRow(r,Math.min(3,Math.max(0,Number(query.get('p'))||0)))}
get('q').oninput=updateList;get('close').onclick=()=>get('detail').close();
get('live').onclick=()=>{live=!live;updateDetail()};get('unlit').onclick=()=>{pass=pass==='lit'?'unlit':'lit';updateDetail()};
if(window.materialDirectory && window.mountMaterialDirectory){
 const {entries,tree}=materialDirectory;
 mountMaterialDirectory({entries,tree:{indoor:tree.indoor,objects:tree.objects},available:r04Materials.map(r=>r.id),onChange(state){activePath=state;updateList()}});
}
window.addEventListener('hashchange',route);route();
