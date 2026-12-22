// Mount the upstream B waterland geometry verbatim in its native meters/Z-up frame.
// The host owns the two grass tops, vegetation and retirement of the four old meshes.
export function addFinanceWater(T,scene,renderer,site,waterModule,{sourceMaterials={},captureScale=1}={}){
  if(site?.schema!=='finance-b-waterland/1.0.0' || site.frame.up!=='+Z')throw Error('Expected finance-b-waterland/1.0.0, Z up');
  const group=new T.Group();group.name='金融街B水池';
  const created=new Set(), meshIDs=[], splitRows={};
  const colors={'dry-shore-stone':'#a9a89a','shore-stone':'#999b89','subgrade':'#666254',
    'submerged-honed-stone':'#aba998','fine-bed-grout':'#787966','emergent-stone':'#aaa894'};
  const slabTones=['#b3b19e','#acae9b','#b9b4a0','#b4b39f','#aaa896','#bcbaa7'];
  // This shallow B pool has only 9–15 cm of water above the floor. Select the
  // submerged stone finish by piece and keep the above-water cap and island warm.
  const submergedTones={realistic:['#839499','#85969a','#809297','#8b9898','#879c99','#829499'],
                        lowpoly:['#869e9f','#88a09e','#8ba2a0','#8aa2a2','#849b9c','#8da3a2']};
  const optics={realistic:{sigma:[2.7,1.12,.64],scatter:[.046,.24,.28],sky:[.49,.72,.81]},
                lowpoly:{sigma:[4.15,1.55,.84],scatter:[.052,.30,.32],sky:[.52,.80,.84]}};
  const switched=[];
  const own=m=>{created.add(m);return m;};
  const surfaceSlot=sourceMaterials.liquid??own(new T.MeshPhongMaterial({name:'原水槽-浅水',color:'#639f99',transparent:true,opacity:.40,depthWrite:false,side:T.DoubleSide,shininess:26}));
  function material(row,idx){
    if(row.slot==='liquid')return surfaceSlot;
    const chosen=sourceMaterials[row.slot];
    if(chosen)return chosen;
    const isSlab=row.slot==='submerged-honed-stone';
    const color=isSlab?slabTones[idx%slabTones.length]:colors[row.slot];
    if(!color)throw Error('Unknown waterland source slot '+row.slot);
    splitRows[row.slot+color]??=own(new T.MeshStandardMaterial({name:row.slot,color,roughness:isSlab?.72:.9,metalness:0,side:T.DoubleSide}));
    return splitRows[row.slot+color];
  }
  const anchor=site.frame.sharedPatternAnchorXYM;
  let surface;
  for(const row of site.meshes){
    if(['G-E','G-S'].includes(row.id))continue;
    const geo=new T.BufferGeometry(),pts=row.positionXYZM;
    geo.setAttribute('position',new T.Float32BufferAttribute(pts.flat(),3));
    const period=row.slot==='submerged-honed-stone'?site.water.bedModule.nominalXYM:[.6,.3];
    geo.setAttribute('uv',new T.Float32BufferAttribute(pts.flatMap(([x,y])=>[(x-anchor[0])/period[0],(y-anchor[1])/period[1]]),2));
    geo.setIndex(row.triangles.flat());geo.computeVertexNormals();geo.computeBoundingSphere();
    const ob=new T.Mesh(geo,material(row,meshIDs.length));ob.name=row.id;ob.userData={waterlandId:row.id,slot:row.slot,triangleCount:row.triangles.length};
    if(row.id.startsWith('BED-SLAB-')||row.slot==='fine-bed-grout'||row.id==='BANK-WET-SLOPE'){
      const slots={original:ob.material};
      for(const mode of ['realistic','lowpoly']){
        const tone=row.id.startsWith('BED-SLAB-')?submergedTones[mode][meshIDs.length%6]:
            row.slot==='fine-bed-grout'?(mode==='realistic'?'#6d807f':'#6d8989'):(mode==='realistic'?'#89948b':'#829a8e');
        const key=mode+row.slot+tone;
        if(!splitRows[key]){
          const m=own(ob.material.clone());m.color.set(tone);m.roughness=mode==='realistic'?.78:.87;splitRows[key]=m;
        }
        slots[mode]=splitRows[key];
      }
      switched.push([ob,slots]);
    }
    group.add(ob);meshIDs.push(row.id);if(row.id===site.water.provider.surfaceMeshID)surface=ob;
  }
  if(!surface)throw Error('Missing frozen water mesh');
  scene.add(group);
  const axes=site.water.provider.sceneZUp;
  const provider=waterModule.createWaterProvider(T,{renderer,scene,surface,...axes,captureScale});
  const localRipple=site.water.provider.localRipple;
  return {group,surface,meshIDs,
    prepare(camera,opts={}){
      const mode=opts.mode||'lowpoly';
      for(const [o,slots] of switched)o.material=slots[mode];
      const result=provider.prepare(camera,{...opts,ripple:{...localRipple,...opts.ripple}});
      if(mode!=='original'){
        for(const [name,rgb] of Object.entries(optics[mode]))surface.material.uniforms[name].value.fromArray(rgb);
        result.sceneOptics=optics[mode];result.wetMaterialSlots=switched.length;
      }
      return result;
    },
    readback(){return {waterZ:site.water.waterZM,lipZ:site.water.lipZM,bedPlane:site.water.bedTopPlane,meshIDs,surfaceId:surface.name,originalMaterial:surfaceSlot.name,provider:provider.readback()};},
    dispose(){provider.dispose();scene.remove(group);group.traverse(o=>o.geometry?.dispose());for(const m of created)m.dispose();}
  };
}
