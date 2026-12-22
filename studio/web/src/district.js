// The district is generated in metres. Each plot has its own material bindings and deformation root.
function signTexture(T,title,subtitle,bg,fg){
  const c=document.createElement('canvas');c.width=640;c.height=128;
  const ctx=c.getContext('2d');ctx.fillStyle=bg;ctx.fillRect(0,0,c.width,c.height);
  ctx.textAlign='center';ctx.fillStyle=fg;ctx.font='700 60px Georgia, "Microsoft YaHei", serif';
  ctx.fillText(title,320,70,600);ctx.font='600 19px Arial';ctx.fillText(subtitle,320,105,590);
  const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;return texture;
}
const colors={facade:'#e5c394',housing:'#b68062',shop:'#dfbf8c',hall:'#ead3ab',tower:'#bca494',porch:'#c19671',
  roof:'#717d7e',wingRoof:'#849391',shopRoof:'#c56b4f',canopy:'#397a73',fascia:'#f3d9ad',entryTrim:'#926032',
  cap:'#435451',ridge:'#ceb588',window:'#394f51',glass:'#719e9e',steps:'#b9ab91',paving:'#cfc3a9',
  road:'#777d78',marking:'#fff2c8',green:'#7c9960',greenDark:'#5e8054',bark:'#836e4f',site:'#918d78'};
const identities={facade:'stone',housing:'red',shop:'wood',hall:'white',tower:'stone',porch:'wood',roof:'slate',wingRoof:'green',shopRoof:'red',canopy:'green',fascia:'white',entryTrim:'wood',cap:'charcoal',ridge:'gold',window:'charcoal',glass:'blueglass',steps:'stone',paving:'stone',road:'slate'};
export function createDistrict(T){
  const district=new T.Group();district.name='南巷 · 城市街区';district.userData.architectureDistrict=true;
  const unit=new T.BoxGeometry(1,1,1);
  const materials=new Map(),batches=new Map();
  function material(role,hex=colors[role]){
    const key=role+'|'+hex;
    if(!materials.has(key)){
      const mat=new T.MeshStandardMaterial({color:hex,roughness:role==='glass'?.28:.81,metalness:role==='glass'?.19:.025});
      mat.name=role;mat.userData={architectureRole:role,identityFamily:identities[role],protected:!identities[role]};
      materials.set(key,mat);
    }return materials.get(key);
  }
  function plot(id,name,category,x,z,rig=false,extra={}){
    const g=new T.Group();g.name=name;g.position.set(x,0,z);
    g.userData={entityId:id,entityName:name,category,geometryState:'baseline',architectureRig:rig,...extra};
    district.add(g);return g;
  }
  function box(g,role,x,y,z,w,h,d,opts={}){
    const mat=material(role,opts.color),q=new T.Quaternion().setFromEuler(new T.Euler(opts.rx||0,opts.ry||0,opts.rz||0));
    const matrix=new T.Matrix4().compose(new T.Vector3(x,y,z),q,new T.Vector3(w,h,d));
    if(!batches.has(g))batches.set(g,new Map());
    const list=batches.get(g);if(!list.has(mat))list.set(mat,[]);
    list.get(mat).push(matrix);
  }
  function solid(g,role,geometry,x,y,z,rz=0,hex){
    const m=new T.Mesh(geometry,material(role,hex));m.name=role;m.position.set(x,y,z);m.rotation.z=rz;
    m.castShadow=true;m.receiveShadow=true;g.add(m);return m;
  }
  function sign(g,title,sub,bg,fg,x,y,z,w,h){
    const map=signTexture(T,title,sub,bg,fg),mat=new T.MeshStandardMaterial({map,roughness:.88});
    mat.name='商号字牌';mat.userData.protected=true;
    const p=new T.Mesh(new T.PlaneGeometry(w,h),mat);p.position.set(x,y,z);p.name=title;g.add(p);
  }
  function windows(g,front,x,y,z,w,h){
    function part(role,offsetX,offsetY,offsetZ,W,H,D){
      if(front)box(g,role,x+offsetX,y+offsetY,z+offsetZ,W,H,D);
      else box(g,role,x+offsetZ,y+offsetY,z+offsetX,D,H,W);
    }
    part('window',0,0,0,w,h,.10);part('glass',0,.008,.062,w-.11,h-.12,.045);
    part('window',0,.01,.10,.045,h-.06,.03);part('window',0,h*.22,.104,w-.08,.045,.035);
    part('fascia',0,-h/2-.04,.06,w+.13,.10,.19);
  }
  function door(g,x,z,w=1.08,h=1.64){
    box(g,'entryTrim',x,h/2,z,w+.20,h+.12,.14);box(g,'window',x,h/2,z+.085,w,h,.10);
    box(g,'glass',x,h*.64,z+.145,w-.15,h*.53,.045);
    box(g,'entryTrim',x+w*.26,h*.48,z+.19,.047,.20,.045);
    box(g,'steps',x,.09,z+.24,w+.42,.15,.51);
  }
  const ground=plot('south-lane','南巷街道','ground',0,0);
  box(ground,'site',0,-.30,0,17.6,.56,13.9);
  box(ground,'road',0,-.034,.38,17.44,.13,2.07);
  for(const [z,dep] of [[-3.82,6.25],[4.12,5.36]])box(ground,'paving',0,.005,z,17.44,.17,dep);
  for(const z of [-.71,1.46])box(ground,'steps',0,.11,z,17.45,.19,.15);
  for(let i=-4;i<=4;i++)if(Math.abs(i)>0)box(ground,'marking',i*1.80,.041,.38,.83,.015,.045);
  for(let i=0;i<7;i++)box(ground,'marking',.01,.042,-.48+i*.29,1.43,.018,.14);
  for(const z of [-5.1,-1.12,1.90,6.0])box(ground,'site',0,.094,z,17.36,.012,.026);
  for(let x=-8;x<9;x+=1.35)for(const [z,d] of [[-3.84,6.11],[4.1,5.18]])box(ground,'site',x,.094,z,.017,.013,d);

  const books=plot('m-bookshop','M 街角书店','shop',-4.15,3.85,true,{glyph:'M',graffitiAnchor:{side:'right',u:.50,v:.61,span:.72}});
  // A walkable M footprint. Both reading wings and the central covered entry belong to the letter.
  const outline=[[-3,2.2],[-3,-2.2],[-1.95,-2.2],[0,-.45],[1.95,-2.2],[3,-2.2],[3,2.2],[1.93,2.2],[1.93,-.75],[0,.97],[-1.93,-.75],[-1.93,2.2]];
  function letterSlab(role,y,h,factor=1){
    const sh=new T.Shape();outline.forEach(([x,z],i)=>sh[i?'lineTo':'moveTo'](x*factor,-z*factor));sh.closePath();
    const geo=new T.ExtrudeGeometry(sh,{depth:h,bevelEnabled:false});geo.rotateX(-Math.PI/2);
    solid(books,role,geo,0,y,0);
  }
  letterSlab('shop',.11,1.94,.965);letterSlab('fascia',1.95,.12);letterSlab('shopRoof',2.05,.19);
  for(const x of [-2.44,2.44])windows(books,true,x,1.08,2.14,.82,1.23);
  for(const z of [-1.36,-.37,.64,1.55])windows(books,false,2.905,1.08,z,.76,1.10);
  door(books,0,.75,.76,1.53);sign(books,'M 书 局','BOOKS  /  SOUTH LANE','#704c34','#ffe7ad',0,1.72,1.06,1.52,.36);
  const tea=plot('veranda-tea','廊下茶铺','shop',3.47,3.88,true,{graffitiAnchor:{side:'right',u:.50,v:.74,span:.74}});
  box(tea,'facade',0,1.63,0,4.85,3.05,3.55);box(tea,'steps',0,.21,0,5,.25,3.7);
  box(tea,'shop',0,1.06,1.82,4.79,1.8,.14);
  for(const x of [-1.64,-.60,1.60])windows(tea,true,x,1.08,1.93,.87,1.32);
  door(tea,.57,1.93,.75,1.55);
  for(const x of [-1.63,0,1.63])windows(tea,true,x,2.66,1.80,.90,.74);
  for(const z of [-1.07,.12,1.10])windows(tea,false,2.44,1.18,z,.71,1.08);
  box(tea,'canopy',0,1.92,2.09,5.02,.11,.72,{rx:.13});
  for(let i=0;i<14;i++)box(tea,i%2?'canopy':'fascia',-2.32+i*.356,1.82,2.43,.35,.18,.07);
  for(const x of [-2.28,2.28])box(tea,'porch',x,.94,2.33,.13,1.72,.13);
  box(tea,'fascia',0,3.21,0,5.09,.18,3.79);box(tea,'roof',0,3.33,0,4.94,.13,3.70);
  for(const z of [-1.83,1.83])box(tea,'ridge',0,3.48,z,5.04,.25,.12);
  for(const x of [-2.43,2.43])box(tea,'ridge',x,3.48,0,.12,.25,3.60);
  sign(tea,'廊 下 茶 铺','VERANDA  TEA  COMPANY','#295751','#fff2c6',0,2.10,1.92,2.69,.34);
  const home=plot('orchard-house','杏园公寓','residential',-4.24,-3.75,true,{graffitiAnchor:{side:'right',u:.55,v:.53,span:.60}});
  box(home,'housing',0,2.43,0,4.9,4.70,3.79);box(home,'steps',0,.20,0,5.05,.23,3.92);
  for(const y of [1.56,3.12,4.75])box(home,'fascia',0,y,0,5.0,.13,3.9);
  for(const x of [-1.61,0,1.61])for(const y of [2.38,3.93]){
    windows(home,true,x,y,1.91,1.07,.97);
    if(x!==0){
      box(home,'steps',x,y-.51,2.13,1.35,.12,.54);
      box(home,'cap',x,y-.21,2.38,1.29,.047,.047);
      for(let i=0;i<6;i++)box(home,'cap',x-.60+i*.24,y-.36,2.38,.035,.31,.035);
    }
  }
  for(const x of [-1.61,1.61])windows(home,true,x,.87,1.91,.91,.94);
  for(const z of [-1.16,.96])for(const y of [.89,2.42,3.95])windows(home,false,2.46,y,z,.64,.90);
  door(home,0,1.94,.91,1.49);
  box(home,'roof',0,4.88,0,5.20,.15,4.03);
  for(const z of [-.92,.92])box(home,'wingRoof',0,5.26,z,5.17,.15,2.12,{rx:z>0?.32:-.32});
  box(home,'ridge',0,5.59,0,5.19,.13,.19);
  box(home,'porch',-1.49,5.30,-.47,.46,.97,.49);box(home,'cap',-1.49,5.84,-.47,.58,.16,.61);
  const tower=plot('meridian-hall','子午报时馆','landmark',3.51,-3.44,true,{graffitiAnchor:{side:'right',u:.5,v:.28,span:.81}});
  box(tower,'steps',0,.25,0,5.12,.33,3.91);box(tower,'hall',-.48,1.52,0,3.99,2.60,3.45);
  box(tower,'fascia',-.48,2.83,0,4.20,.21,3.65);box(tower,'roof',-.48,2.97,0,4.01,.13,3.52);
  for(const x of [-1.71,-.77,.17])windows(tower,true,x,1.64,1.74,.69,1.17);
  const tx=1.52;box(tower,'tower',tx,2.83,0,1.86,5.38,2.90);
  for(const y of [.64,2.87,4.28,5.47])box(tower,'fascia',tx,y,0,2.04,.17,3.04);
  for(const x of [tx-.80,tx+.80])box(tower,'porch',x,2.48,1.49,.13,3.49,.12);
  door(tower,tx,1.48,.88,1.78);windows(tower,false,2.46,3.54,.02,.64,.97);
  for(const side of ['front','right']){
    const disk=solid(tower,'cap',new T.CylinderGeometry(.60,.60,.09,24),side==='front'?tx:2.47,4.85,side==='front'?1.50:0);
    const face=solid(tower,'fascia',new T.CylinderGeometry(.514,.514,.12,24),side==='front'?tx:2.53,4.85,side==='front'?1.56:0);
    for(const a of [disk,face])if(side==='front')a.rotation.x=Math.PI/2;else a.rotation.z=-Math.PI/2;
    function tick(u,v,w,h,angle){if(side==='front')box(tower,'cap',tx+u,4.85+v,1.638,w,h,.033,{rz:angle});else box(tower,'cap',2.609,4.85+v,u,.033,h,w,{rx:-angle});}
    for(let i=0;i<12;i++){const a=i*Math.PI/6;tick(-.438*Math.sin(a),.438*Math.cos(a),.032,.089,a);}
    tick(-.071,.11,.043,.30,.57);tick(.125,.015,.038,.30,-1.45);
  }
  const crown=solid(tower,'wingRoof',new T.ConeGeometry(1.61,1.14,4),tx,6.08,0);
  crown.rotation.y=Math.PI/4;crown.scale.z=1.39;
  solid(tower,'ridge',new T.ConeGeometry(.13,.57,8),tx,6.94,0);
  sign(tower,'子 午 館','MERIDIAN  HALL','#355956','#fbe4b0',-.63,2.52,1.78,2.17,.33);

  for(const [x,z] of [[-7.67,-4.72],[-7.4,2.83],[7.57,-4.14],[7.34,4.18],[-.36,-4.90]]){
    box(ground,'steps',x,.18,z,.93,.22,.93);
    solid(ground,'bark',new T.CylinderGeometry(.085,.125,1.17,7),x,.79,z);
    const leaf=solid(ground,'greenDark',new T.IcosahedronGeometry(.80,0),x,1.56,z);leaf.scale.set(.85,1.06,.86);
    const leaf2=solid(ground,'green',new T.IcosahedronGeometry(.62,0),x+.18,1.99,z-.06);leaf2.rotation.y=.51;
  }
  // Static boxes of the same role share one draw while keeping their original UVs / normals.
  for(const [g,group] of batches)for(const [mat,matrices] of group){
    const mesh=new T.InstancedMesh(unit,mat,matrices.length);
    matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));
    mesh.name=g.name+' · '+mat.name;mesh.castShadow=mesh.receiveShadow=true;
    mesh.computeBoundingBox();mesh.computeBoundingSphere();g.add(mesh);
  }
  district.updateMatrixWorld(true);return district;
}
