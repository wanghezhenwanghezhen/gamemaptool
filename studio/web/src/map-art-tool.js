import {examples,testMaps,chosenMap,rememberMap,mapOptions} from './test-maps.js';
import {renderLooks} from './look-gallery.js';
const $=id=>document.getElementById(id);
const catalog=await fetch('map-art-profiles.json').then(r=>{if(!r.ok)throw Error('风格清单载入失败');return r.json();});
const styles=catalog.styles;
const initial=new URLSearchParams(location.search).get('styles')?.split(',')??['soft'];
const make=(tag,txt)=>{const el=document.createElement(tag);if(txt)el.textContent=txt;return el;};
const picks=()=>styles.filter(s=>document.getElementById('pick-'+s.code).checked);
const stages=()=>Array.from(document.querySelectorAll('[name=stage]:checked'),el=>el.value);
let active=null,assetURL='';
const targetSelect=$('target');mapOptions(targetSelect);targetSelect.add(new Option('本机 GLB 模型','asset'));targetSelect.value=chosenMap();
targetSelect.addEventListener('change',()=>{if(testMaps[targetSelect.value]||Object.hasOwn(examples,targetSelect.value)){rememberMap(targetSelect.value);const u=new URL(location.href);u.searchParams.delete('sample');u.searchParams.set('map',targetSelect.value);history.replaceState(null,'',u);}});
$('asset').onchange=()=>{
  if(assetURL)URL.revokeObjectURL(assetURL);
  const file=$('asset').files[0];assetURL=file?URL.createObjectURL(file):'';refresh();
};
function urlFor(s,target,stageList){
  const u=new URL('index.html',location.href);
  if(testMaps[target])u.searchParams.set('map',target);
  if(Object.hasOwn(examples,target))u.searchParams.set('sample',target);
  if(target==='asset'&&assetURL){u.searchParams.set('model',assetURL);u.searchParams.set('name',$('asset').files[0].name);}
  u.searchParams.set('tool',stageList.at(-1)||'geometry');
  u.searchParams.set('art',s.code);u.searchParams.set('stages',stageList.join(','));return u;
}
function refresh(){
  const selection=picks(),stageList=stages();
  for(const control of document.querySelectorAll('aside fieldset input,aside fieldset select,aside fieldset button'))control.disabled=Boolean(active);
  const needFile=$('target').value==='asset'&&!assetURL; $('pickFile').hidden=$('target').value!=='asset';
  $('run').disabled=Boolean(active)||!selection.length||!stageList.length||needFile;
  for(const a of document.querySelectorAll('header [data-tool]')){
    const url=urlFor({code:'soft'},targetSelect.value,['geometry','shader','post']);url.searchParams.delete('art');url.searchParams.delete('stages');url.searchParams.set('tool',a.dataset.tool);a.href=url;
  }
  const s=selection[0];$('walk').hidden=!s||!stageList.length||needFile;
  if(s){$('walk').href=urlFor(s,$('target').value,stageList);
    $('walk').textContent=$('target').value==='asset'?'打开已选模型 ↗':'打开'+(testMaps[targetSelect.value]?.name||examples[targetSelect.value])+' ↗';}
  const cards=styles.map(s=>{
    const card=make('section');card.className='profile';card.append(make('h3',s.name));
    const pair=make('div');pair.className='pair';
    if(s.refs)for(const [field,caption] of [['smallScene','参考场景'],['projectImage',s.code==='letter'?'屋顶俯视':'故宫同机位']]){
      if(!s.refs[field])continue;
      const fig=make('figure'),img=make('img'),link=make('a');img.alt=s.name+' · '+caption;img.src=s.refs[field];link.href=img.src;link.target='_blank';link.rel='noopener';link.append(img);fig.append(link,make('figcaption',caption));pair.append(fig);
    }
    const skill=make('p',s.skills.join(' · '));skill.className='skills';
    const link=make('a','在所选场景查看 ↗');link.href=urlFor(s,$('target').value,stageList);link.target='_blank';link.rel='noopener';
    const prompt=make('div'),reference=make('div');prompt.className=reference.className='interpretation';
    prompt.append(make('h4','Prompt · 风格描述'),make('p',s.prompt));reference.append(make('h4','Reference · 参考依据'),make('p',s.reference));
    if(s.originalReferences?.length){
      const strip=make('div');strip.className='source-refs';
      for(const ref of s.originalReferences){
        const link=make('a'),photo=make('img');photo.src=ref.src;photo.alt=s.name+' · 原始参考图 '+ref.number;
        link.href=ref.src;link.target='_blank';link.rel='noopener';link.append(photo,make('span','图 '+ref.number));strip.append(link);
      }
      reference.append(strip);
    }
    const editors=make('nav');editors.className='editor-links';editors.setAttribute('aria-label',s.name+'调节阶段');
    if(!needFile)for(const [id,title] of [['geometry','几何'],['shader','着色'],['post','后处理']]){
      const action=make('a',title),url=urlFor(s,$('target').value,['geometry','shader','post']);
      url.searchParams.set('tool',id);url.searchParams.set('view','iso');action.href=url.href;editors.append(action);
    }
    const sample=make('details');sample.hidden=!s.refs;sample.append(make('summary','已有工程样张'),pair);card.append(prompt,reference,sample,editors,skill);
    if(!needFile)card.append(link);
    return card;
  });$('profiles').replaceChildren(...cards);
  renderLooks($('lookGallery'),id=>{if(needFile)return null;
    const u=urlFor({code:'lowpoly'},targetSelect.value,['geometry','shader','post']);u.searchParams.set('tool',id==='lowpoly'?'shader':'post');
    if(id!=='lowpoly'){u.searchParams.delete('art');u.searchParams.set('look',id);}return u;
  });
}
for(const s of styles){
  const l=make('label'),check=make('input');check.type='checkbox';check.id='pick-'+s.code;check.checked=initial.includes(s.code);l.append(check,s.name);$('picks').append(l);
}
document.querySelector('aside').addEventListener('change',refresh);
function selectGroup(all){for(const s of styles)$('pick-'+s.code).checked=all||s.code!=='letter';refresh();}
$('six').onclick=()=>selectGroup(false);$('all').onclick=()=>selectGroup(true);
function drawFrame(style,url,signal){
  return new Promise((resolve,reject)=>{
    const frame=make('iframe'),run=crypto.randomUUID();
    frame.className='runner';frame.title=style.name+' 实时渲染';frame.tabIndex=-1;
    const cleanup=()=>{clearTimeout(timeout);removeEventListener('message',receive);signal.removeEventListener('abort',stop);frame.remove();};
    const stop=()=>{cleanup();reject(Error('已停止'));};
    const receive=e=>{
      if(e.source!==frame.contentWindow||e.origin!==url.origin||e.data?.run!==run||e.data.style!==style.code||e.data.type!=='map-art-frame')return;
      const image=e.data.frame;cleanup();resolve(image);
    };
    const timeout=setTimeout(()=>{cleanup();reject(Error('预览未返回画面，请检查本地服务'));},90000);
    addEventListener('message',receive);signal.addEventListener('abort',stop,{once:true});
    url.searchParams.set('artRun',run);frame.src=url;$('results').insertBefore(frame,$('frames'));
  });
}
$('run').onclick=async()=>{
  const batch=picks(),stageList=stages(),target=$('target').value;
  active=new AbortController();const {signal}=active;refresh();$('cancel').hidden=false;
  $('frames').replaceChildren();$('results').hidden=false;let done=0,failed=0;
  try{
    for(const s of batch){
      if(signal.aborted)break;
      const url=urlFor(s,target,stageList),fig=make('figure'),link=make('a','打开此结果 ↗');link.href=url.href;link.target='_blank';link.rel='noopener';$('frames').append(fig);
      $('status').textContent='正在渲染 '+s.name+'（'+(done+failed+1)+' / '+batch.length+'）';
      try{const data=await drawFrame(s,new URL(url),signal);const img=make('img');img.src=data;img.alt=s.name+' 本次渲染';fig.append(img,make('figcaption',s.name+' · '+stageList.join(' / ')),link);done++;}
      catch(err){fig.textContent=s.name+' · '+err.message;if(signal.aborted)break;failed++;}
    }
    $('status').textContent=(signal.aborted?'已停止，':'')+'已出图 '+done+' / '+batch.length+(failed?'，失败 '+failed:'');
  }finally{active=null;$('cancel').hidden=true;refresh();}
};
$('cancel').onclick=()=>active?.abort();refresh();
