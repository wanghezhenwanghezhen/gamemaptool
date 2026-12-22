// A portable test basin in metres. The local Finance Street mesh is loaded separately.
export function makeSpecimen() {
  const meshes = [];
  function quad(id, slot, x, y, w, h, z) {
    meshes.push({id, slot, positionXYZM:[[x,y,z],[x+w,y,z],[x+w,y+h,z],[x,y+h,z]],
      triangles:[[0,1,2],[0,2,3]]});
  }
  const width=2, height=1.1, gap=.013, rim=.085;
  quad('MORTAR','fine-bed-grout',0,0,width,height,-.15);
  for (let x=0; x<6; x++) {
    for (let y=0; y<4; y++) {
      const w=width/6, h=height/4;
      quad('BED-SLAB-'+(x*4+y),'submerged-honed-stone',x*w+gap/2,y*h+gap/2,w-gap,h-gap,-.09-x*.009);
    }
  }
  const corners=[[0,0],[width,0],[width,height],[0,height]];
  for (let i=0;i<4;i++) {
    const a=corners[i], b=corners[(i+1)%4];
    meshes.push({id:'WALL-'+i,slot:'shore-stone',positionXYZM:[[...a,-.15],[...b,-.15],[...b,.05],[...a,.05]],triangles:[[0,1,2],[0,2,3]]});
  }
  quad('NORTH','dry-shore-stone',-rim,height,width+2*rim,rim,.05);
  quad('SOUTH','dry-shore-stone',-rim,-rim,width+2*rim,rim,.05);
  quad('EAST','dry-shore-stone',width,0,rim,height,.05);
  quad('WEST','dry-shore-stone',-rim,0,rim,height,.05);
  quad('SURFACE','liquid',0,0,width,height,0);
  return {schema:'finance-b-waterland/1.0.0',frame:{up:'+Z',sharedPatternAnchorXYM:[0,0]},
    water:{waterZM:0,lipZM:.05,bedModule:{nominalXYM:[width/6,height/4]},
      provider:{surfaceMeshID:'SURFACE',sceneZUp:{up:[0,0,1],axisU:[1,0,0],metersPerUnit:1},localRipple:{centerM:[1,.55]}}},
    meshes};
}
