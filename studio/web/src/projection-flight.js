// Both runtimes use a frustum whose denominator changes continuously from 1 to depth / focus distance.
// The view-plane height at the focus point is independent of projection during the transition.
export function projectionFlight(T,onFrame){
  const bridge=new T.PerspectiveCamera(),back=new T.Vector3(0,0,1);
  let flight=null,request=0,shown=null;
  function pose(camera,target){
    const distance=Math.max(.001,camera.position.distanceTo(target));
    return {target:target.clone(),rotation:camera.quaternion.clone(),distance,
      half:camera.isOrthographicCamera?(camera.top-camera.bottom)/(2*camera.zoom):distance*Math.tan(camera.getEffectiveFOV()*Math.PI/360),
      mix:camera.isOrthographicCamera?0:1,near:camera.near,far:camera.far};
  }
  function stop(){cancelAnimationFrame(request);request=0;flight=null;shown=null;}
  function start(from,to,aspect){
    const source=shown||from;stop();
    if(matchMedia('(prefers-reduced-motion: reduce)').matches){onFrame();return;}
    const started=performance.now(),duration=980;
    flight={};
    function tick(time){
      const fraction=Math.min(1,Math.max(0,(time-started)/duration));
      if(fraction===1){stop();onFrame();return;}
      const t=fraction*fraction*(3-2*fraction),lerp=(a,b)=>a+(b-a)*t;
      const pos=source.target.clone().lerp(to.target,t),rot=source.rotation.clone().slerp(to.rotation,t);
      const dist=Math.exp(lerp(Math.log(source.distance),Math.log(to.distance)));
      const half=Math.exp(lerp(Math.log(source.half),Math.log(to.half)));
      const k=lerp(source.mix,to.mix),near=lerp(source.near,to.near),far=lerp(source.far,to.far);
      const wn=1-k+k*near/dist,wf=1-k+k*far/dist,a=(wf+wn)/(far-near);
      bridge.near=near;bridge.far=far;bridge.aspect=aspect();
      bridge.position.copy(back).applyQuaternion(rot).multiplyScalar(dist).add(pos);bridge.quaternion.copy(rot);
      bridge.projectionMatrix.set(1/(half*bridge.aspect),0,0,0, 0,1/half,0,0, 0,0,-a,-wn-a*near, 0,0,-k/dist,1-k);
      bridge.projectionMatrixInverse.copy(bridge.projectionMatrix).invert();bridge.updateMatrixWorld();
      shown={target:pos,rotation:rot,distance:dist,half,mix:k,near,far};onFrame();request=requestAnimationFrame(tick);
    }
    tick(started);
  }
  return {pose,start,stop,get camera(){return flight?bridge:null;},get mix(){return shown?.mix??null;}};
}
