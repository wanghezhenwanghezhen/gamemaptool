import {attachFinanceBWater} from './binding.js';
import {makeSpecimen} from './specimen.js';

const T=window.THREE, canvas=document.querySelector('#pool'), status=document.querySelector('#status');
const view=document.querySelector('#view'), play=document.querySelector('#play');
async function start() {
  const local=new URLSearchParams(location.search).get('site')==='finance-b';
  let site;
  if (local) {
    const response=await fetch('local-water/finance-b.json');
    if (!response.ok) throw new Error('本机金融街水池未安装。打开 water.html 可查看通用试池。');
    site=await response.json();
  } else site=makeSpecimen();
  const renderer=new T.WebGLRenderer({canvas,antialias:true});
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.03;
  const scene=new T.Scene();
  scene.background=new T.Color('#e5e6dc');
  const sky=new T.HemisphereLight(0xfff8e4,0xacbab5,1.9);
  sky.position.set(0,0,10);
  const sun=new T.DirectionalLight(0xfff3db,2.1);
  sun.position.set(-16.5,-1.5,24);
  scene.add(sky,sun,sun.target);
  const water=attachFinanceBWater(T,scene,renderer,site);
  const center=local?new T.Vector3(20.9,12.45,.085):new T.Vector3(1,.55,0);
  const near=new T.PerspectiveCamera(38,1,.025,130);
  near.up.set(0,0,1);
  near.position.copy(center).add(new T.Vector3(.88,-1.67,1.075));
  near.lookAt(center);
  const top=new T.OrthographicCamera(-1.35,1.35,1,-1,.025,140);
  const topCenter=local?new T.Vector3(20.87,12.44,.098):center;
  top.position.copy(topCenter).add(new T.Vector3(0,0,45));
  top.lookAt(topCenter);
  let mode='original', playing=false, seconds=0, last, frame=0, disposed=false;
  const source=local?'金融街 B 实地水池':'通用浅池试件';
  function schedule() {
    if (!disposed&&!document.hidden&&!frame) frame=requestAnimationFrame(draw);
  }
  function draw(now) {
    frame=0;
    if (playing && last!==undefined) seconds+=Math.min((now-last)/1000,.1);
    last=playing?now:undefined;
    const camera=view.value==='top'?top:near;
    const state=water.prepare(camera,{timeSeconds:seconds});
    renderer.render(scene,camera);
    status.textContent=source+' · '+(mode==='original'?'原材质':'金融街 B 水材')+' · '+(state.passes===0?'直接渲染':'池底颜色、深度与水域遮罩');
    if (playing) schedule();
  }
  function resize() {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if (!w||!h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.5,Math.sqrt(1400000/(w*h))));
    renderer.setSize(w,h,false);
    near.aspect=w/h;
    near.updateProjectionMatrix();
    top.right=Math.max(1.35,1.35*w/h/1.55);
    top.left=-top.right;
    top.top=top.right*h/w;
    top.bottom=-top.top;
    top.updateProjectionMatrix();
    schedule();
  }
  const observer=new ResizeObserver(resize);
  observer.observe(canvas);
  view.onchange=schedule;
  function motion(on) {
    playing=on;
    last=undefined;
    play.setAttribute('aria-pressed',String(on));
    play.textContent=on?'暂停水波':'播放水波';
    schedule();
  }
  for (const input of document.querySelectorAll('[name=water]')) input.onchange=()=>{
    mode=input.value;
    water.setMode(mode);
    seconds=0;
    motion(false);
    play.disabled=mode==='original';
  };
  play.onclick=()=>motion(!playing);
  function visible() {last=undefined;schedule();}
  document.addEventListener('visibilitychange',visible);
  window.addEventListener('pagehide',event=>{
    if (event.persisted) return;
    disposed=true;
    cancelAnimationFrame(frame);
    observer.disconnect();
    document.removeEventListener('visibilitychange',visible);
    water.dispose();
    renderer.dispose();
  });
  resize();
}
start().catch(e=>{status.textContent=e.message;});
