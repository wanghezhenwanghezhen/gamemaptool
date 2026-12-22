;(()=>{
 const local=location.port==='5313'&&location.hostname==='127.0.0.1';
 const dialog=document.createElement('dialog');dialog.id='studioDialog';
 dialog.setAttribute('aria-labelledby','studioHeading');
 dialog.innerHTML='<div class="sideTitle"><b id="studioHeading">专业工具</b><button type="button" class="border">返回工作台</button></div><iframe title="专业工具参数包"></iframe>';
 document.body.append(dialog);
 const panel=dialog.querySelector('iframe');
 const leave=()=>dialog.close();
 dialog.querySelector('button').onclick=leave;
 $('studioTools').onclick=()=>{
  if(!panel.hasAttribute('src'))panel.src='./studio/hub.html?embedded=1';
  else panel.contentWindow?.gmtRefreshScenes?.();
  dialog.showModal();
 };
 const groups=[
  [ ...(local?[['旧地图分层','index.html?map=old5313&tool=geometry'],['故宫核心街区','index.html?map=palace&tool=geometry']]:[]) ],
  [ ['构件与材质','component-materials.html'], ...(local?[['商店分件灰模','index.html?map=gray-shop&tool=geometry'],['商店主墙试色','index.html?map=repair-p08&tool=shader'],['整栋着色','index.html?map=repair-p08-building&tool=shader']]:[]) ],
  [ ['水面试池','water.html'],['岸线复测','shoreline-review.html'] ],
  [ ...(local?[['北京二环 · 太学门','index.html?map=ring2&tool=post&look=none']]:[]),['批量对照','map-art.html'+(local?'?map=ring2':'')],['平面图对照','compare.html'],['材质目录','r04-gallery/directory/index.html'],['试片画廊','r04-gallery/index.html'],['色板版本','troubleshooting.html#paletteVersions'],['R04 查表','material-reference-r04.html'] ]
 ];
 const help=[['调用示例','example.html'],['故障排查','troubleshooting.html'],['材质署名与许可','r04-gallery/NOTICE.md']];
 const section=(name,links,open)=>links.length?'<details class="gmtLinks" '+(open?'open':'')+'><summary>'+name+'</summary><div>'+links.map(([key,url])=>'<a rel="noopener" target="_blank" href="./studio/'+url+'">'+key+' ↗</a>').join('')+'</div></details>':'';
 function paintLinks(){
  if($('resources'))return;
  const area=document.createElement('div');area.id='resources';
  area.innerHTML=section(['历史图层','构件与样本','水体与岸线','效果对照与材质'][zone],groups[zone],true)+section('帮助与许可',help,false);
  $('detail').append(area);
 }
 new MutationObserver(paintLinks).observe($('detail'),{childList:true});paintLinks();
 if(new URL(location.href).searchParams.get('panel')==='tools')$('studioTools').click();
})();
