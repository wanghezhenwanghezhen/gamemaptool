import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
export async function verifyBrowser({sync,ex,root,output,glb,playwright}) {
  const {chromium}=createRequire(import.meta.url)(playwright);
  const body=new Map([
    ['/',Buffer.from('<!doctype html><meta charset="utf-8"><script type="importmap">{"imports":{"three":"/three/build/three.module.js"}}</script><body style="margin:0">')],
    ['/sample.glb',glb],
    ['/dispatch.mjs',await readFile(new URL('../../src/dispatch.mjs',import.meta.url))]
  ]);
  for(const name of ['src/router.mjs','src/scene.mjs']) body.set('/'+name,await readFile(join(root,name)));
  for(const name of ['build/three.module.js','examples/jsm/loaders/GLTFLoader.js','examples/jsm/utils/BufferGeometryUtils.js']) body.set('/three/'+name,await readFile(join(root,'node_modules/three',name)));
  const {studioResources,studioPath}=await import(pathToFileURL(join(root,'tools/studio.mjs')));
  for(const [url,bytes] of await studioResources(root))body.set(url,bytes);
  const browser=await chromium.launch({channel:process.env.GMT_BROWSER||'msedge',headless:true,args:['--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({viewport:{width:400,height:320},serviceWorkers:'block'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
    await page.route('**/*',route=>{
      const u=new URL(route.request().url());
      if(u.origin!=='https://fixture.invalid'||!body.has(studioPath(u.pathname+u.search,body)))return route.abort();
      return route.fulfill({status:200,contentType:u.pathname==='/'?'text/html':u.pathname.endsWith('.glb')?'model/gltf-binary':'text/javascript',body:body.get(u.pathname)});
    });
    await page.goto('https://fixture.invalid/');
    const observations=await page.evaluate(async ({ex,revision,model})=>{
      const T=await import('/three/build/three.module.js');
      const {GLTFLoader}=await import('/three/examples/jsm/loaders/GLTFLoader.js');
      const {openScene,indexParts,partAddress}=await import('/src/scene.mjs');
      const {createPost}=await import('/studio/post.js');
      const router=await import('/src/router.mjs');
      const {dispatchPrompt}=await import('/dispatch.mjs');
      const gltf=await new GLTFLoader().parseAsync(await (await fetch('/sample.glb')).arrayBuffer(),'');
      // Only the exact bundled two-building fixture is eligible for this test.
      if(model!=='3f1b0b10abe58be24de3208908adbcaf9b858557f15576d8de7dcca1076e966c')
        throw Error('Unexpected fixture');
      const massKeys=new Set(['way/101','way/102'].map(id=>partAddress({
        parcelId:id,instanceId:['demo',id,id].map(encodeURIComponent).join('/'),
        assetId:id,partId:id+'/m1',surfaceId:'shell'
      })));
      const locked=indexParts(gltf).parts;
      if(locked.size!==2||[...locked].some(([key,part])=>!massKeys.has(key)||!part.protected))
        throw Error('Expected two protected shells by default');
      const {parts}=indexParts(gltf,{massKeys});
      const [[selected,a],[other,b]]=[...parts],A=a.mesh,B=b.mesh;
      const old=[A.geometry,A.material,B.geometry,B.material];
      const renderer=new T.WebGLRenderer({preserveDrawingBuffer:true,antialias:false});
      renderer.setSize(400,320);
      document.body.append(renderer.domElement);
      const scene=new T.Scene(),light=new T.DirectionalLight(0xffffff,1.75);
      light.position.set(-20,40,15);
      scene.background=new T.Color(0xcddfec);
      scene.add(gltf.scene,light,new T.AmbientLight(0xf0f3fc,1.1));
      const bounds=new T.Box3().setFromObject(gltf.scene);
      const center=bounds.getCenter(new T.Vector3()),span=bounds.getSize(new T.Vector3()).length();
      const camera=new T.OrthographicCamera(-span*.70,span*.70,span*.56,-span*.56,.05,span*8);
      camera.position.copy(center).add(new T.Vector3(1.4,1.8,2.1).multiplyScalar(span));
      camera.lookAt(center);camera.updateProjectionMatrix();
      const post=createPost(T,renderer);
      const render=params=>post.render(scene,camera,params,[.05,span*8],{subject:gltf.scene,time:0});
      const session=openScene({parts,inputId:model,version:revision,allowed:{geometry:[selected],shading:[selected,other]},protectedIds:[other],render,post});
      const snapshot=()=>renderer.domElement.toDataURL();
      session.redraw();
      const frames={initial:snapshot()},rejected=[],receipts=[];
      const host=()=>({router,session,inputId:session.inputId,target:selected});
      const oldHost=host();
      async function reject(name,fn,expected){
        try{await fn()}catch(e){if(!expected.test(e.message))throw e;rejected.push(name);return}
        throw Error('Unexpected acceptance: '+name);
      }
      await reject('protected',()=>dispatchPrompt({...host(),target:other},ex.shading),/not writable/);
      await reject('unregistered',()=>dispatchPrompt({...host(),target:'other'},ex.geometry),/not writable/);
      await reject('invalid-color',()=>dispatchPrompt(host(),{...ex.shading,params:{color:'orange'}}),/Expected #RRGGBB/);
      await reject('wrong-scope',()=>dispatchPrompt(host(),ex.post),/scope/);
      await reject('bad-height',()=>dispatchPrompt(host(),{...ex.geometry,params:{height:2}}),/range/);
      receipts.push(await dispatchPrompt(host(),ex.geometry));frames.geometry=snapshot();
      await reject('stale-selection',()=>dispatchPrompt(oldHost,ex.shading),/revision changed/);
      receipts.push(await dispatchPrompt(host(),ex.shading));frames.shading=snapshot();
      receipts.push(await dispatchPrompt({...host(),target:undefined},ex.post));frames.post=snapshot();
      const protectedOriginal=B.geometry===old[2]&&B.material===old[3];
      const changed=A.geometry!==old[0]&&A.material!==old[1];
      old[0].computeBoundingBox();
      const y=g=>g.boundingBox.max.y-g.boundingBox.min.y;
      const height=y(A.geometry)/y(old[0]),baseDelta=A.geometry.boundingBox.min.y-old[0].boundingBox.min.y;
      const color=A.material.color.getHexString(),channels=post.read();
      session.reset();frames.reset=snapshot();
      const restored=A.geometry===old[0]&&A.material===old[1]&&!session.snapshot().ops.length;
      session.dispose();post.dispose();renderer.dispose();
      return {target:selected,objectScope:'public massing sample',rejected,receipts,protectedOriginal,changed,restored,height,baseDelta,color,channels,frames,three:T.REVISION};
    },{ex,revision:sync.revision,model:sync.sha(glb)});
    assert.deepEqual(errors,[]);
    const {frames,...m}=observations;
    assert(m.restored&&m.protectedOriginal&&m.changed);
    assert(Math.abs(m.height-1.05)<1e-5&&Math.abs(m.baseDelta)<1e-5);
    assert.equal(m.color,'b793d0');assert.equal(m.channels.style,'cinema');
    assert(m.channels.inputs.includes('depth')&&m.channels.inputs.includes('color'));
    assert.equal(m.channels.fullscreenDrawsPerFrame,1);
    assert.equal(new Set(Object.values(frames)).size,4);
    assert.equal(frames.initial,frames.reset);
    m.frames={};
    for(const [key,data] of Object.entries(frames)){
      const b=Buffer.from(data.split(',')[1],'base64');
      await writeFile(join(output,key+'.png'),b);
      m.frames[key]=sync.sha(b);
    }
    return {...m,browser:browser.version(),errors};
  }finally{await browser.close()}
}
