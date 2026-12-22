import {readFileSync,mkdirSync,openSync,closeSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import Grid from './roads/grid.cjs';
import {snapshot} from './road-view.js';
import RoadInput from './roads/source.cjs';

const asset=file=>readFileSync(new URL('./roads/'+file,import.meta.url),'utf8');
const parse=bytes=>JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));
function render(data){
  const js=['grid.cjs','delivery.cjs','source.cjs','pbf.js','earcut.js','view.js','app.js'].map(asset).join('\n;\n');
  const licence=asset('LICENSE.txt').replaceAll('*/','* /');
  const json=JSON.stringify({schema:'map-data-import/road-view/1',...data}).replaceAll('<','\\u003c');
  // Literal replacement is necessary for names containing $& and other substitution tokens.
  return asset('index.html').replace('/*CSS*/',()=>asset('style.css'))
    .replace('/*JS*/',()=>('/*\n'+licence+'\n*/\n'+js))
    .replace("'/*DATA*/'",()=>json);
}
export function roadPreview(options){
  const {input,out,roadNetwork='full',roadGrade=roadNetwork==='main'?'main':'all',metersPerCell=10,roadSnap=false}=options;
  for(const k of Object.keys(options))if(!['input','out','review','roadNetwork','roadGrade','metersPerCell','roadSnap'].includes(k))throw Error('Unknown road option: '+k);
  if(!input||!out||!out.toLowerCase().endsWith('.html'))throw Error('Supply --input source.json --out roads.html');
  const scale=Number(metersPerCell);
  if(!Number.isInteger(scale)||scale<10||scale>200)throw Error('Use 10–200 whole metres per cell');
  if(![false,true,'true','false'].includes(roadSnap))throw Error('road-snap expects true or false');
  const snap=String(roadSnap)==='true';
  if(roadNetwork==='main'&&snap)throw Error('Main roads use 5×5 tiles, not half cells');
  const data=snapshot(readFileSync(input),options.review);
  Object.assign(data.opt,{network:roadNetwork,mode:roadGrade,scale,snap});
  const g=Grid.build(data.s,data.opt);
  const html=render(data);
  mkdirSync(dirname(out),{recursive:true});
  const fd=openSync(out,'wx');try{writeFileSync(fd,html)}finally{closeSync(fd)}
  return {out,revision:data.s.revision,network:roadNetwork,grade:roadGrade,scale,lines:g.activeRoads.length,
    display:g.fixed?'5x5':g.exact?'metric':'half-cell',cells:g.tiles.size,overlaps:g.counts.overlap}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const command=process.argv[2];
    if(command==='profiles'){
      const {rows,summary}=RoadInput.classify(parse(readFileSync(0)));
      process.stdout.write(JSON.stringify({rows,summary}));
    }else if(command==='page'){
      process.stdout.write(JSON.stringify(roadPreview(parse(readFileSync(0)))));
    }else throw Error('Use map-data-import road-preview');
  }catch(e){console.error(e.message);process.exitCode=1}
}
