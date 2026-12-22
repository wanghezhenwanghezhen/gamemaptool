import {projectionFlight} from './projection-flight.js';
// Camera layer only. Gameplay coordinates, selection and rendering belong to the host.
export function createMapCamera(T,onChange=()=>{}){
  const iso=new T.OrthographicCamera(),roam=new T.PerspectiveCamera(36,1,.1,2000);
  const center=new T.Vector3(),pivot=new T.Vector3(),sphere=new T.Spherical(4);
  const flight=projectionFlight(T,onChange),poses=new Map();
  const right=new T.Vector3(),forward=new T.Vector3();
  let board=null,meters=false,isoYaw=Math.PI/4,boardRoll=0;
  const modes=['iso','plan','stardew','roam'];
  let mode='iso',active=iso,radius=1,aspect=1,height=1;
  function update(){
    if(board){sphere.theta=0;sphere.phi=Math.PI/2;}
    else if(mode==='plan'){sphere.theta=0;sphere.phi=1e-6;}
    else if(mode==='stardew'){sphere.theta=0;sphere.phi=Math.atan2(18.778,35.318);}
    else if(mode==='iso'){sphere.theta=isoYaw;sphere.phi=Math.acos(1/Math.sqrt(3));}
    const half=sphere.radius*Math.tan(Math.PI/10);
    iso.top=half;iso.bottom=-half;iso.left=-half*aspect;iso.right=half*aspect;
    roam.aspect=aspect;active.near=meters&&mode==='roam'?.08:Math.max(.0001,radius*.006);
    active.far=Math.max(sphere.radius+radius*25,pivot.distanceTo(center)+sphere.radius+radius*4);
    active.up.set(0,1,0);
    if(board&&mode==='iso')active.up.set(-Math.sin(boardRoll),Math.cos(boardRoll),0);
    active.position.setFromSpherical(sphere).add(pivot);active.lookAt(pivot);
    active.updateProjectionMatrix();active.updateMatrixWorld();onChange();
  }
  function home(){
    flight.stop();isoYaw=Math.PI/4;boardRoll=0;
    pivot.copy(center);sphere.set(radius*1.12/Math.sin(Math.PI/10)/Math.min(1,aspect),Math.PI*.38,.48);
    if(board)sphere.radius=Math.max(board[1],board[0]/aspect)*.53/Math.tan(Math.PI/10);
    update();
  }
  function move(dx,dz){
    if(board){const a=mode==='iso'?boardRoll:0;pivot.x+=dx*Math.cos(a)-dz*Math.sin(a);pivot.y+=dz*Math.cos(a)+dx*Math.sin(a);update();return;}
    right.set(Math.cos(sphere.theta),0,-Math.sin(sphere.theta));
    forward.set(-Math.sin(sphere.theta),0,-Math.cos(sphere.theta));
    pivot.addScaledVector(right,dx).addScaledVector(forward,dz);update();
  }
  return {
    get camera(){return flight.camera||active;},get mode(){return mode;},
    read:()=>({mode,position:active.position.toArray(),look:pivot.toArray(),...(board?{boardRoll}:{}),projectionMix:flight.mix}),
    resize(w,h){height=Math.max(1,h);aspect=Math.max(1,w)/height;update();},
    setBoard(size,metric=false){meters=metric;board=size??null;if(board&&mode==='roam'){mode='iso';active=iso;}},
    frame(point,boundingRadius){flight.stop();poses.clear();center.copy(point);radius=boundingRadius;home();},
    setMode(next,animate=true,anchor=null,sightline=null){
      if(!modes.includes(next))throw new RangeError('未知地图视角');
      if((board&&next==='roam')||next===mode)return;
      const from=flight.pose(active,anchor??pivot),fromMode=mode;
      poses.set(mode,{at:pivot.clone(),s:sphere.clone()});mode=next;active=mode==='roam'?roam:iso;
      const stored=poses.get(mode);
      if(anchor){
        pivot.copy(anchor);
        if(mode==='roam'){
          const distance=meters?Math.min(18,Math.max(3,sphere.radius*.18)):Math.max(radius*.2,sphere.radius*.36);
          const elevation=meters?Math.asin(Math.min(.65,1.65/distance)):.22;
          sphere.set(distance,Math.PI/2-elevation,sphere.theta);
          if(sightline)sphere.radius=sightline(anchor,new T.Vector3().setFromSpherical(sphere));
        }else if(stored)sphere.copy(stored.s);
      }else if(stored){pivot.copy(stored.at);sphere.copy(stored.s);}
      else if(mode==='roam'){
        pivot.set(center.x,center.y-radius*.12,center.z);
        sphere.set(radius*.92,Math.PI*.49,.16);
      }
      else if(fromMode==='roam'){home();}
      update();if(animate&&!board)flight.start(from,flight.pose(active,pivot),()=>aspect);else flight.stop();
    },
    restorePose(pose){
      if(!pose||![pose.position,pose.look].every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)))return;
      mode=modes.includes(pose.mode)&&!(board&&pose.mode==='roam')?pose.mode:'iso';active=mode==='roam'?roam:iso;
      pivot.fromArray(pose.look);sphere.setFromVector3(new T.Vector3().fromArray(pose.position).sub(pivot));
      // Stabilize JSON round-trips at rasterization edges in close-up comparisons.
      const stable=n=>Math.round(n*1e10)/1e10;
      if(mode==='iso'){isoYaw=sphere.theta;boardRoll=Number.isFinite(pose.boardRoll)?pose.boardRoll:0;}
      sphere.theta=stable(sphere.theta);sphere.phi=stable(sphere.phi);
      sphere.radius=T.MathUtils.clamp(stable(sphere.radius),meters&&mode==='roam'?.25:radius*.12,radius*24);update();
    },
    rotate(angle){
      if(mode!=='iso')return;
      flight.stop();
      if(board)boardRoll+=angle;else isoYaw+=angle;
      update();
    },
    home,move,
    step(right,forward){move(right*sphere.radius*.075,forward*sphere.radius*.075);},
    drag(dx,dy){
      if(active===roam){const eye=active.position.clone();sphere.theta-=dx*.006;sphere.phi=T.MathUtils.clamp(sphere.phi-dy*.006,.12,Math.PI-.12);pivot.copy(eye).sub(new T.Vector3().setFromSpherical(sphere));update();return;}
      if(active===iso){const scale=2*iso.top/height;move(-dx*scale,board?dy*scale:dy*scale/Math.cos(sphere.phi));}

    },
    zoom(factor){sphere.radius=T.MathUtils.clamp(sphere.radius*factor,radius*.12,radius*24);update();}
  };
}
