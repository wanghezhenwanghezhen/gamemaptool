import {channels} from './style-channels.js';
import {identityRamps,toneKeys} from './architecture-profiles.js';
const el=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e;};
function toneReference(){
  const c=el('canvas');c.width=400;c.height=120;const g=c.getContext('2d');
  for(const [i,key] of ['stone','slate','wood','green'].entries()){
    for(const [j,k] of toneKeys.entries()){
      g.fillStyle=identityRamps[key].tones[k];g.fillRect(j*100,i*30,100,30);
    }
  }
  return c.toDataURL();
}
export function renderLooks(container,buildURL){
  const rows=[{id:'lowpoly',label:'Lowpoly 角色四阶',hint:'按材质角色分配亮、灰一、灰二、暗四个色阶。保留石材、木材和漆面的固有色，随受光选择明暗。'},...channels];
  container.replaceChildren(...rows.map(row=>{
    const card=el('section'),fig=el('figure'),img=el('img');card.className='profile';img.className='look-reference';
    img.src=row.id==='lowpoly'?toneReference():'assets/style-thumbs/'+row.id+'.webp';
    img.alt=row.id==='lowpoly'?'材质参考 · 石材、板岩、木材、绿色的四阶绑定色板':row.label+' · Three.js 实机样张';
    fig.append(img,el('figcaption',img.alt));card.append(el('h3',row.label),el('h4','Prompt · 风格描述'),el('p',row.hint),fig);
    const url=buildURL(row.id);if(url){const a=el('a',row.id==='lowpoly'?'在着色工具查看 ↗':'在后处理工具查看 ↗');a.href=url;card.append(a);}return card;
  }));
}
