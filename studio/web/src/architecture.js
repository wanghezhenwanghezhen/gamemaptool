import {identities as roleIdentities} from './role-palette.js';
import {archControls,profiles,validateArchValues,identityRamps,candidateTones,toneKeys} from './architecture-profiles.js';
import {createBuildingLabels} from './building-labels.js';
import {installArchitectureShader} from './architecture-shader.js';
export {archControls,profiles} from './architecture-profiles.js';

const labels={facade:'主立面',housing:'住宅墙体',shop:'商店墙体',hall:'大厅墙体',tower:'塔身',porch:'门廊',roof:'屋顶',
  shopRoof:'商店屋顶',wingRoof:'侧翼屋顶',canopy:'雨棚',fascia:'檐口',entryTrim:'门框',cap:'压顶',ridge:'屋脊',
  window:'窗框',glass:'玻璃',steps:'台阶',road:'路面',shoulder:'路肩',paving:'铺地',accent:'点色'};
const walls=new Set(['facade','housing','shop','hall','tower']),roadBody=new Set(['road','shoulder']);
const ids={facade:'stone',housing:'stone',shop:'wood',hall:'white',tower:'stone',porch:'wood',roof:'slate',shopRoof:'red',
  wingRoof:'green',canopy:'green',fascia:'white',entryTrim:'wood',cap:'charcoal',ridge:'gold',window:'charcoal',glass:'blueglass',
  steps:'stone',road:'slate',shoulder:'gray',paving:'stone',accent:'red'};
const postboxSlots={
  'Bottle green vitreous enamel':['facade','green'],'Dark green seams':['window','green'],'Satin brass mouldings':['entryTrim','gold'],
  'Cast iron foot':['steps','charcoal'],'Letter aperture':['cap','charcoal'],'Lettered enamel plaque':['fascia','white']
};
const aliases={wall:'facade',walls:'facade',building:'facade',wall_main:'facade',housingwall:'housing',residence:'housing',
  roofing:'roof',windows:'window',windowframe:'window',windowglass:'glass',door:'entryTrim',trim:'fascia',asphalt:'road',pavement:'paving',
  sidewalk:'paving',ground:'paving',roof_main:'roof',wall_secondary:'housing',wall_accent:'accent'};
const roleMap=new Map([...Object.keys(labels).map(k=>[k.toLowerCase(),k]),...Object.entries(aliases)]);
const isHex=v=>typeof v==='string'&&/^#[a-f\d]{6}$/i.test(v);
const hex=c=>c?.isColor?'#'+c.getHexString().toUpperCase():null;
const diagnosticIds={color:0,unlit:1,normals:2,regions:3,silhouette:4};
const localKeys=archControls.filter(c=>c.group==='localLighting').map(c=>c.key);
function normalizedRole(v){return typeof v==='string'?roleMap.get(v.trim().toLowerCase()):undefined;}
function roleFromName(name=''){
  const clean=name.trim().replace(/\.\d{3}$/,'');
  const direct=normalizedRole(clean);if(direct)return direct;
  // Only unambiguous full tokens qualify. An unknown material remains an individually selectable slot.
  const parts=clean.replace(/([a-z])([A-Z])/g,'$1_$2').toLowerCase().split(/[\s_.:/-]+/);
  for(const key of ['glass','window','roof','asphalt','pavement','facade','wall','canopy','porch','steps','door']){
    if(parts.includes(key))return normalizedRole(key);
  }
  const cjk=[['玻璃','glass'],['窗框','window'],['立面','facade'],['屋顶','roof'],['屋脊','ridge'],['雨棚','canopy'],['墙体','facade'],['台阶','steps']];
  return cjk.find(([k])=>clean.includes(k))?.[1];
}
function classify(value,name=''){
  const raw=String(value||'').toLowerCase(),t=raw+' '+name.toLowerCase();
  if(['shop','residential','landmark','ground','prop','building'].includes(raw))return raw;
  if(/住宅|公寓|公房|residen|housing|apartmen/.test(t))return 'residential';
  if(/店|铺|shop|store|book|market/.test(t))return 'shop';
  if(/地标|报时|博物|landmark|museum|tower/.test(t))return 'landmark';
  if(/铺地|道路|street|ground|paving/.test(t))return 'ground';
  if(/邮筒|postbox|prop|furniture/.test(t))return 'prop';return 'building';
}
function explicitGroup(o){
  const u=o.userData;
  return u.semanticEntityGroup??u.entityId??u.entity_id??u.buildingId??u.building_id??u.group_id??null;
}
function discover(root){
  const groups=new Map(),owner=new WeakMap();
  function bind(id,r,name,category){
    if(!groups.has(id))groups.set(id,{id,root:r,name,category,members:[],roots:[]});
    const group=groups.get(id);if(!group.roots.includes(r))group.roots.push(r);return group;
  }
  let container=root;
  while(container.children.length===1&&container.children[0].isGroup&&explicitGroup(container)===null&&!container.userData.category)
    container=container.children[0];
  const grouping=container.children.filter(o=>o.isGroup && o.children.length && !o.isBone);
  const defaultGroups=grouping.length>=2&&container.children.every(o=>o.isGroup||o.isLight||o.isCamera);
  let isPostbox=false;
  root.traverse(o=>{if(o.isMesh&&[o.material].flat().some(m=>m?.name==='Bottle green vitreous enamel'))isPostbox=true;});
  function visit(o,inherited,path){
    let group=inherited;
    const u=o.userData,raw=explicitGroup(o);
    if(raw!==null || (!group&&o!==root&&!o.isMesh&&(u.category||u.entityName)) || (!group&&o.parent===container&&defaultGroups)){
      const groupName=String(u.entityName??u.buildingName??(raw!==null&&o.isMesh?String(raw):o.name||path));
      const id=String(raw??('group/'+path+'/'+groupName));group=bind(id,o,groupName,classify(u.category??u.building_category,groupName));
    }
    if(o.isMesh){
      if(!group){const n=isPostbox?'搪瓷邮筒':root.userData.entityName||root.name||'导入模型';
        group=bind(isPostbox?'postbox':'model',root,n,isPostbox?'prop':classify(root.userData.category,n));}
      group.members.push(o);owner.set(o,group);
    }
    for(let i=0;i<o.children.length;i++)visit(o.children[i],group,path+'.'+i);
  }
  visit(root,null,'0');
  const entities=[...groups.values()].filter(g=>g.members.length);
  return {entities,owner,isPostbox};
}
function profileColor(profile,role){
  if(!role)return null;
  const direct=profile.componentColors?.[role];if(direct)return direct;
  const surface=role==='shoulder'?'road':role;
  return profile.surfaceOverrides?.[surface]??profile.palette?.[profile.roleIds?.[surface]]??null;
}
function grade(T,color,values,group){
  const saturation=values[group+'Saturation']/100,hue=values[group+'Hue'],l=values[group+'Lightness']/100;
  if(saturation===1&&!hue&&!l)return;
  const hsl=color.getHSL({},T.SRGBColorSpace),neutral=Math.max(0,1-hsl.s/.09);
  const tint=neutral*(.22*Math.min(1,Math.abs(hue)/45)+.26*Math.max(0,saturation-1));
  color.setHSL((neutral===1?210/360:hsl.h)+hue/360,Math.min(1,(hsl.s+tint)*saturation),
    l<0?hsl.l*(1+l):hsl.l+(1-hsl.l)*l,T.SRGBColorSpace);
}
function tonesFrom(v){
  if(!v||typeof v!=='object')return null;
  if(toneKeys.every(k=>isHex(v[k])))return Object.fromEntries(toneKeys.map(k=>[k,v[k].toUpperCase()]));
  if(['L','M','D'].every(k=>isHex(v[k])))return {L:v.L.toUpperCase(),M:v.M.toUpperCase(),D:v.D.toUpperCase()};
  return null;
}
function boundsInEntity(T,entity){
  entity.root.updateWorldMatrix(true,true);
  const inv=entity.root.matrixWorld.clone().invert(),bounds=new T.Box3().makeEmpty();
  for(const mesh of entity.members){
    if(mesh.isInstancedMesh){if(!mesh.boundingBox)mesh.computeBoundingBox();}
    else if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
    const b=(mesh.isInstancedMesh?mesh.boundingBox:mesh.geometry.boundingBox);
    if(b)bounds.union(b.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(inv,mesh.matrixWorld)));
  }return bounds;
}

export function createArchitecture(T,root,annotationBounds=null){
  const namesLayer=createBuildingLabels(T);
  const {entities,owner,isPostbox}=discover(root),records=new Map(),byId=new Map(entities.map(e=>[e.id,e]));
  let diagnostic='color',closed=false;
  for(const e of entities){
    const u=e.root.userData,ground=e.category==='ground';
    e.geometryState=String(u.geometryState??u.geometry_state??'unknown');
    const rig=e.roots.length===1&&u.architectureRig===true&&e.geometryState==='baseline'&&!u.appliedRecipe;
    const slots=[],originals=new Map(),extents=boundsInEntity(T,e);
    const names=new Map(),unknownMats=new Map();
    const inverse=e.root.matrixWorld.clone().invert();
    for(const mesh of e.members){
      originals.set(mesh,mesh.material);
      const relative=new T.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld);
      const stack=Array.isArray(mesh.material)?mesh.material:[mesh.material];
      stack.forEach((original,index)=>{
        if(!original?.isMaterial)return;
        const md=original.userData,ud=mesh.userData,bind=ud.materialRoles?.[index]??ud.material_roles?.[index];
        const supplied=typeof bind==='object'?bind:undefined;
        const post=isPostbox?postboxSlots[original.name]:null;
        const raw=supplied?.role??bind??md.architectureRole??md.component??md.role??ud.architectureRole??ud.component??ud.palette_base??ud.display_surface;
        const role=ud.compositeLayer?null:(normalizedRole(raw)??post?.[0]??roleFromName(original.name)??roleFromName(mesh.name));
        let key=supplied?.key??md.bindingId??role;
        if(!supplied?.key&&!md.bindingId&&(!key||post||!root.userData.architectureDistrict)){
          if(!unknownMats.has(original)){
            const n=original.name.trim()||'材质',count=(names.get(n)??0)+1;names.set(n,count);
            unknownMats.set(original,'material:'+n+(count>1?' ('+count+')':''));
          }key=unknownMats.get(original);
        }
        const locked=Boolean(ud.compositeLayer||md.protected||ud.protected||supplied?.protected||mesh.geometry.userData?.protected||['marking','黄线','标线','sign'].includes(raw));
        const hook=original.onBeforeCompile.environmentOriginal??original.onBeforeCompile;
        const cacheKey=original.customProgramCacheKey.environmentOriginal??original.customProgramCacheKey;
        const programVariant=cacheKey===T.Material.prototype.customProgramCacheKey?hook.toString():cacheKey.call(original);
        const native=original.isShaderMaterial||original.isRawShaderMaterial||hook!==T.Material.prototype.onBeforeCompile;
        const archRole=role??null;
        const identity=supplied?.identityFamily??md.identityFamily??md.identity_family??ud.identity_family??post?.[1]??ids[archRole]??roleIdentities[archRole];
        const tones=tonesFrom(supplied?.tones??md.requested_tones??md.tones??ud.requested_tones);
        const wall=walls.has(archRole)&&!locked&&e.category!=='prop'&&!ground;
        slots.push({mesh,index,original,role:archRole,key,label:post||!role?original.name||key:labels[key]||key,locked,native,
          wall,mapLabel:Boolean(ud.compositeLayer&&!ground&&!ud.protected),identity,sourceTones:tones&&tones.bright?tones:null,relative,hook,cacheKey,programVariant,material:null,uniforms:null});
      });
    }
    const paintable=u.buildingAnnotation??slots.some(s=>(s.wall||s.mapLabel)&&!s.native&&s.original.isMeshStandardMaterial);
    const paint=paintable;
    e.paint=paint;e.roles=[...new Set(slots.filter(s=>!s.locked&&s.original.color?.isColor).map(s=>s.key))];
    const controls=style=>{
      const set=new Set();
      if(slots.some(s=>(!s.locked||s.mesh.userData.compositeLayer)&&!s.native&&s.original.isMeshStandardMaterial)){
        set.add('objectContrast');for(const key of localKeys)set.add(key);
      }
      if(rig&&u.mapEditable){for(const key of ['rise','shoulder','lean'])set.add(key);if(e.category==='landmark')set.add('landmark');}
      if(style==='none')return [...set];
      if(style==='verse'&&paint){set.add('graffitiScale');set.add('graffitiOpacity');}
      const support=slots.filter(s=>!s.locked&&!s.native&&s.role);
      if(style==='lowpoly'){
        if(!ground&&slots.some(s=>!s.locked&&!s.native&&(s.sourceTones||identityRamps[s.identity]))){set.add('toneVariant');set.add('light');}
        return [...set];
      }
      if(!support.length)return [...set];
      if(ground){if(support.some(s=>roadBody.has(s.role)))for(const k of ['roadSaturation','roadHue','roadLightness'])set.add(k);}
      else{
        for(const k of ['roughness','light','buildingHue','buildingSaturation','buildingLightness'])set.add(k);
        if(support.some(s=>['glass','window','fascia','entryTrim'].includes(s.role)))set.add('detail');
        if(support.some(s=>s.role==='tower'))set.add('ink');
        if(rig){for(const k of ['rise','shoulder','lean'])set.add(k);if(e.category==='landmark')set.add('landmark');}
      }return [...set];
    };
    e.controls=controls;e.capabilities={rig,graffiti:paintable,letterRoof:u.glyph==='M',eligibleRoles:e.roles.length};
    records.set(e,{slots,originals,paint,extents,scale:e.root.scale.clone(),position:e.root.position.clone(),rig,
      styleId:'none',values:validateArchValues('none'),overrides:{},annotation:paint&&annotationBounds?.(e),readSlots:[],appliedGraffiti:false});
  }
  function assigned(slot,rec){
    if(!slot.material){
      slot.material=slot.original.clone();
      slot.material.onBeforeCompile=slot.hook;
      if(Number.isFinite(slot.original.onBeforeCompile.environmentLightMapIntensity))
        slot.material.lightMapIntensity=slot.original.onBeforeCompile.environmentLightMapIntensity;
      if(slot.native)slot.material.customProgramCacheKey=slot.cacheKey;
      else if(slot.material.isMeshStandardMaterial)slot.uniforms=installArchitectureShader(T,slot.material,slot,Boolean(root.userData.ringWorld));
    }
    const original=rec.originals.get(slot.mesh);
    if(Array.isArray(original)){
      if(slot.mesh.material===original)slot.mesh.material=original.slice();
      slot.mesh.material[slot.index]=slot.material;
    }else slot.mesh.material=slot.material;
    return slot.material;
  }
  function resolve(target){return typeof target==='string'?byId.get(target):target;}
  function apply(target,styleId='none',provided={},overrides={},formStyle=styleId){
    if(closed)throw Error('建筑绑定已关闭');
    const e=resolve(target),r=records.get(e);if(!r)throw Error('未知建筑对象');
    if(!Object.hasOwn(profiles,styleId))throw Error('未知建筑配方 '+styleId);
    const style=profiles[styleId],v=validateArchValues(styleId,provided),ground=e.category==='ground';
    const localGrade=localKeys.some(k=>v[k]!==profiles.none.values[k]);
    for(const [mesh,material] of r.originals)mesh.material=material;
    if(r.rig){
      e.root.position.copy(r.position);e.root.scale.copy(r.scale);
      if(e.root.userData.mapEditable||(formStyle!=='none'&&formStyle!=='lowpoly')){
        e.root.position.x+=v.lean*(e.root.userData.gridUnit||1);
        e.root.scale.x*=1+v.shoulder*.081;e.root.scale.z*=1+v.shoulder*.045;
        e.root.scale.y*=v.rise*(e.category==='landmark'?1+v.landmark*.20:1);
      }
      e.root.updateMatrixWorld(true);
    }
    r.styleId=styleId;r.formStyle=formStyle;r.values=v;r.overrides=overrides&&typeof overrides==='object'?overrides:{};
    const hasGraffiti=Boolean(styleId==='verse'&&r.paint&&v.graffitiOpacity>0&&diagnostic==='color');
    namesLayer.set(e,r.annotation?.owner??e.root,r.annotation?.box??r.extents,hasGraffiti,v.graffitiOpacity,v.graffitiScale);
    const receipts=new Map();
    for(const slot of r.slots){
      const {original,role,key}=slot;
      const change=Object.hasOwn(r.overrides,key)?r.overrides[key]:role&&Object.hasOwn(r.overrides,role)?r.overrides[role]:undefined;
      const targetHex=typeof change==='string'?change:change?.hex,refTones=tonesFrom(change?.tones);
      const sourceHex=hex(original.color),known=Boolean(role&&!slot.locked&&!slot.native);
      const explicit=isHex(targetHex)||Boolean(refTones);
      const surface=known&&styleId!=='none'&&styleId!=='lowpoly';
      const basis=slot.sourceTones??identityRamps[slot.identity]?.tones;
      let tones=refTones;
      if(!tones&&!explicit&&styleId==='lowpoly'&&!slot.native&&!slot.locked&&!ground&&basis)
        tones=v.toneVariant&&identityRamps[slot.identity]?candidateTones(basis,slot.identity):basis;
      const diagnosticActive=diagnostic!=='color'&&!slot.native&&original.isMeshStandardMaterial;
      const active=Boolean(slot.mesh.userData.bakedDayGain)||(explicit&&!slot.locked&&sourceHex)||surface||Boolean(tones&&!slot.locked&&!slot.native)||diagnosticActive||
        (!slot.locked&&!slot.native&&(v.objectContrast!==1||localGrade));
      let effective=sourceHex,boundTones=null;
      if(active){
        const mat=assigned(slot,r),sh=slot.uniforms;
        if(mat.color&&original.color)mat.color.copy(original.color);
        if('roughness' in mat)mat.roughness=surface&&!ground?v.roughness:original.roughness;
        const baked=Boolean(slot.mesh.userData.bakedDayGain);
        let target=surface&&!(baked&&ground)?profileColor(style,role):null;
        if(explicit&&isHex(targetHex))target=targetHex;
        if(!slot.locked&&target&&mat.color){
          mat.color.set(target);
          // On the palace map, tint the existing material instead of flattening all
          // materials sharing a role. A manually selected swatch stays exact here.
          if(root.userData.testMapId==='palace'&&!explicit&&original.color)
            mat.color.lerp(original.color,.40);
        }
        if(!slot.locked&&surface&&mat.color){
          if(!ground&&(role==='glass'||role==='window'||role==='fascia'||role==='entryTrim')){
            const gain=role==='glass'?-.32:role==='window'?-.52:.18;
            mat.color.multiplyScalar((1+gain*(v.detail-.5))/(1+gain*(.3-.5)));
          }
          if(!ground||roadBody.has(role))grade(T,mat.color,v,ground?'road':'building');
        }
        effective=hex(mat.color);
        if(sh){
          if(baked){
            sh.aLayerTint.value=slot.locked?0:explicit&&isHex(targetHex)?2:target?1:0;
            sh.aLayerLightness.value=surface&&!ground&&!explicit?v.buildingLightness/100:0;
          }
          // A composite can carry an object-wide grade and an independent name annotation. It has no editable facade slots.
          const gradeLocked=slot.locked&&!slot.mesh.userData.compositeLayer;
          sh.aInk.value=surface&&role==='tower'?v.ink:0;sh.aContrast.value=gradeLocked?1:v.objectContrast;
          sh.aLit.value.set(gradeLocked?1:v.localLightIntensity,gradeLocked?0:v.localLightWarmth/100);
          sh.aShade.value.set(gradeLocked?1:v.localShadowStrength,gradeLocked?0:v.localShadowWarmth/100,gradeLocked?1:v.localShadowContrast);
          sh.aDiagnostic.value=diagnosticIds[diagnostic];sh.aTone.value=0;sh.aSun.value=v.light;
          if(!slot.locked&&tones){
            const four=Boolean(tones.bright);const t=four?toneKeys.map(k=>tones[k]):[tones.L,tones.M,tones.M,tones.D];
            t.forEach((h,i)=>sh['aTone'+i].value.set(h));sh.aTone.value=four?4:3;effective=t[0];boundTones=tones;
          }
          sh.aRelative.value.copy(slot.relative);
        }
      }
      if(!slot.locked&&sourceHex){
        const current=active?slot.material:original;
        const canTone=!slot.native&&Boolean(original.isMeshStandardMaterial);
        const shaderLinear=boundTones&&Object.fromEntries(Object.entries(boundTones).map(([k,h])=>[k,new T.Color(h).toArray()]));
        const entry={mesh:slot.mesh.name||slot.mesh.type,material:original.name||slot.label,index:slot.index,sourceHex,
          sourceLinear:original.color.toArray(),materialHex:hex(current.color),materialLinear:current.color.toArray(),hex:effective,
          shaderToneLinear:shaderLinear,toneCapable:canTone};
        const rec=receipts.get(key)??{role:key,label:slot.label,hex:effective,sourceHex,tones:boundTones,count:0,
          materialHex:entry.materialHex,materialLinear:entry.materialLinear,sourceLinear:entry.sourceLinear,
          shaderToneLinear:shaderLinear,entries:[],toneCapable:true,toneCapableCount:0,
          sourceId:boundTones&&!refTones?(slot.sourceTones?'GLB extras':identityRamps[slot.identity]?.source):null,
          component:role,native:slot.native};
        rec.entries.push(entry);rec.count++;rec.toneCapableCount+=Number(canTone);rec.toneCapable&&=canTone;receipts.set(key,rec);
      }
    }
    r.appliedGraffiti=hasGraffiti;r.readSlots=[...receipts.values()];return read(e);
  }
  function read(target){
    const e=resolve(target),r=records.get(e);if(!r)return null;
    return {id:e.id,name:e.name,category:e.category,styleId:r.styleId,values:{...r.values},slots:structuredClone(r.readSlots),
      geometryState:e.geometryState,capabilities:{...e.capabilities},graffiti:r.appliedGraffiti,graffitiName:r.appliedGraffiti?e.name:null};
  }
  function setDiagnostic(mode='color'){
    if(!Object.hasOwn(diagnosticIds,mode))throw Error('未知建筑诊断通道');
    diagnostic=mode;for(const e of entities){const r=records.get(e);apply(e,r.styleId,r.values,r.overrides,r.formStyle);}
  }
  function dispose(){
    if(closed)return;closed=true;
    for(const [e,r] of records){
      for(const [mesh,m] of r.originals)mesh.material=m;
      if(r.rig){e.root.position.copy(r.position);e.root.scale.copy(r.scale);e.root.updateMatrixWorld(true);}
      for(const s of r.slots)s.material?.dispose();
    }
    namesLayer.dispose();records.clear();byId.clear();
  }
  for(const e of entities)apply(e);
  return {entities,apply,read,dispose,get hasLabels(){return namesLayer.count>0;},renderLabels:namesLayer.render,readLabels:namesLayer.read,setDiagnostic,get diagnostic(){return diagnostic;},
    pick(hit){let obj=hit?.object??hit;while(obj){if(owner.has(obj))return owner.get(obj);obj=obj.parent;}return null;}};
}
