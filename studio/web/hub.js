import {project} from './src/project.js';
const nav=document.querySelector('#projects');
for(const [label,url] of [['商店分件灰模','index.html?tool=geometry&map=gray-shop'],['商店主墙试色','index.html?tool=shader&map=repair-p08'],['整栋着色','index.html?tool=shader&map=repair-p08-building'],['故宫核心街区','index.html?tool=post&map=palace'],['旧地图分层','index.html?tool=geometry&map=old5313'],['实景水池','water.html?site=finance-b'],['字母屋顶','index.html?tool=geometry&sample=letter']]){
 const params=new URL(url,location.href).searchParams;
 if(!(project.maps.includes(params.get('map'))||project.water&&params.has('site')||project.letter&&params.get('sample')==='letter'))continue;
 const link=document.createElement('a');link.href=url;link.textContent=label;nav.append(link);
}
document.querySelector('#local').hidden=!nav.children.length;
const pins=await (await fetch('./src/palette-sources.json')).json();
document.querySelector('#sources').textContent=Object.entries(pins).map(([key,e])=>
 (key==='hkia'?'200 色':'48 色')+' · '+e.version+' · '+(project.palettes.includes(key)?'已配置，读取时核对摘要':'需宿主提供')).join('　/　');
