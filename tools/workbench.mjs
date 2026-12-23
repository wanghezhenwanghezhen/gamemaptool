import {studioSite} from './studio-site.mjs';
import {createAnalysis} from './analysis.mjs';
import {readFile,readdir} from 'node:fs/promises';
import {join,basename,extname} from 'node:path';
import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
import {root,runtime,revision,sha,verify} from './sync.mjs';
import {studioResources} from './studio.mjs';
import {pavilion} from './profile.mjs';
const text=p=>readFile(p,'utf8'),json=o=>JSON.stringify(o).replaceAll('<','\\u003c');
const source=p=>text(join(root,'workbench',p));

// A trusted host may bind a local document and append a local host adapter.
// Nothing is fetched from a URL supplied in an instruction or project file.
export async function buildWorkbench({profile=pavilion(),extension='',settings={}}={}){
  await verify();
  const {book,model}=profile;
  if(!model||sha(model)!==book.modelSHA||book.baselineSHA!==book.modelSHA)throw Error('Host supplied a different model');
  const modules={},imports={},docs={};
  for(const [name,rel] of Object.entries({three:'build/three.module',loader:'examples/jsm/loaders/GLTFLoader',
    utils:'examples/jsm/utils/BufferGeometryUtils',exporter:'examples/jsm/exporters/GLTFExporter',TextureUtils:'examples/jsm/utils/TextureUtils',orbit:'examples/jsm/controls/OrbitControls'}))
    modules[name]=await text(join(root,'node_modules/three',rel+'.js'));
  for(const name of ['router','scene','context','surfaces','dispatch'])modules[name]=await text(join(root,'src',name+'.mjs'));
  const studio=await studioResources();
  for(const [url,bytes] of studio)modules[basename(url,'.js')]=bytes.toString();
  for(const name of ['lighting-weather','environment-area-lut','solar-path','environment-shadows','environment-precipitation','style-sky','terrain-shadow'])
    modules[name]=await text(join(root,'studio/web/src',name+'.js'));
  modules['pack-shader']=await text(join(root,'studio/web/global-style/shader.mjs'));
  for(const name of Object.keys(modules)){
    const code=modules[name].replace(/from ['"]([^'"]+)['"]/g,(match,path)=>{
      if(!path.startsWith('.'))return match;
      const rel=path.split('?')[0],key=rel.includes('BufferGeometryUtils')?'utils':basename(rel,extname(rel));
      if(!Object.hasOwn(modules,key))throw Error('Unregistered module '+key);
      return "from '"+key+"'";
    });
    imports[name]='data:text/javascript;base64,'+Buffer.from(code).toString('base64');
  }
  for(const stage of ['geometry','shading','post','intake','white'])
    for(const f of ['SKILL.md','manifest.json','prompt.md','example.json'])docs['hub/skills/'+stage+'/'+f]=await text(join(root,'skills',stage,f));
  for(const f of await readdir(join(runtime,'map-production-workflow/references')))
    if(f.endsWith('.md'))docs['workflow/references/'+f]=await text(join(runtime,'map-production-workflow/references',f));
  const app=(await Promise.all(['app.js','actions.js','support.js','white.js','analysis.js','assist.js','pins.js','panels.js','flow.js','plans.js','scenes.js','pack-bridge.js','archive.js'].map(source))).join('\n');
  const meta={retired:[],previousSHA:"ffd0431788e77e1a629ed69f4514ad99e2b2cc4f312c8d0ef5f954a7b017a759",olderSHA:"75b72ca1b7a97931d448330c3075e19d3858733542b73694f9a3eb74887dfca2",legacySHA:"bb3aa7ad8e8bff819b7171a9d66c54019c4b5b2720aa0a8946b139596590e9db",...settings,book,docs,bookHash:sha(json(book)),postHash:sha(studio.get('/studio/post.js')),
    sha:sha(json([revision,app,modules,docs,extension])),revision};
  const pieces={'/*STYLE*/':(await Promise.all(['main.css','pins.css','panels.css','flow.css','plans.css'].map(source))).join('\n'),__MODULES__:json({imports}),__META__:json(meta),
    __MODEL__:model.toString('base64'),'/*APP*/':app+'\n'+extension+'\nboot().catch(e=>{$("loading").textContent="无法加载 · "+e.message;console.error(e)});'};
  return (await source('index.html')).replace(/\/\*(?:STYLE|APP)\*\/|__(?:MODULES|MODEL|META)__/g,k=>pieces[k]);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const port=Number(process.env.PORT||15314),host='127.0.0.1',html=await buildWorkbench();
  const site=await studioSite();
  const analysis=createAnalysis({origin:'http://'+host+':'+port});
  createServer(async(req,res)=>{
    if(req.headers.host===host+':'+port&&site(req,res))return;
    if(await analysis(req,res))return;
    if(req.headers.host!==host+':'+port||req.method!=='GET'||!['/','/index.html'].includes(req.url.split('?')[0])){
      res.writeHead(404);return res.end();
    }
    res.writeHead(200,{'content-type':'text/html;charset=utf-8','cache-control':'no-store','X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"default-src 'none'; frame-src 'self'; img-src blob: data:; style-src 'unsafe-inline'; script-src 'unsafe-inline' data:; connect-src 'self' blob: data:; frame-ancestors 'none'; base-uri 'none'"});
    res.end(html);
  }).listen(port,host,()=>console.log('GameMapTool http://'+host+':'+port+'/'));
}
