// On-device nearest-centroid text model. A prediction cannot authorize an edit.
;(()=>{
 const seed=[
 ['材质与颜色','换色 色调 调色 颜色 试色 涂装 变红 暗红 刷漆 蓝色 红色 灰色 橙色 浅一点 深色 材质 贴图 木纹 反光 粗糙度 着色 朱漆 瓦色 外观 主墙','限定到命中的材质槽，先在原光照下对照，检查相邻面有没有一起变色。'],
 ['建筑几何','高度 太高 高一点 宽度 宽一点 放大 缩小 挪动 调低 太窄 屋檐 厚度 门窗 比例 尺寸 圆角 造型 模型 形状 扩大 构件 对齐 分件 拉伸','核对构件的米制尺寸和相邻连接，保留地面锚点与原始轮廓。'],
 ['光影与后期','光影 阴影 光线 画风 滤镜 曝光 亮度 变亮 过曝 对比度 饱和度 景深 模糊 太阳 天气 后处理 光源 太暗 光照','固定机位，先关闭画风对照原始光照，再单独调整一项后期参数。'],
 ['地图与场地','地图 地面 台阶 道路 草地 树木 绿化 铺装 地砖 路面 入口通路 景观 铺地 地块 遮挡 边界 轮廓 白模 装配 位置 回装','核对要素身份、地面标高、边界和入口通路，分别检查建筑与铺装图层。'],
 ['界面与操作','按钮 点击 右键 菜单 找不到 功能 入口 文案 名字 改名 跳转 打开 提示 关闭 切换 窗口 操作 挪到 排列 分类 换位置 控件','检查当前工作区、控件名称和点击后的去向，记录预期行为。'],
 ['预览与机位','相机 镜头 旋转 机位 预览 视角 视野 缩放 看不清 网格 截图 复位 画面 对照','保持模型不动，复位机位后对照当前视角和缩放。'],
 ['保存与版本','导入 文件 上传 版本 审核 工单 保存 下载 导出 失败 草稿 恢复 撤销 参数包 同步','先核对当前版本与保存位置，区分本机草稿和待审工单。']
 ];
 const tokens=t=>[...String(t||'').toLowerCase().matchAll(/[\u3400-\u9fff]+|[a-z]+/g)].flatMap(([w])=>[...w,...[...w].slice(1).map((_,i)=>w.slice(i,i+2)),...(w.length>2?[w]:[])]);
 const train=seed.map(([,s])=>new Set(tokens(s)));
 const score=(t,v)=>{
  const words=new Set(tokens(t));
  let a=0,b=0,c=0;
  for(const w of new Set([...v,...words])){
   const weight=(w.length===1?.22:1)*Math.log(1+train.length/(1+train.filter(d=>d.has(w)).length));
   if(v.has(w))a+=weight;
   if(words.has(w))b+=weight;
   if(v.has(w)&&words.has(w))c+=weight;
  }
  return c/Math.sqrt(a*b||1);
 };
 const predict=p=>train.map((v,i)=>({i,s:score(p.note,v)+.3*score(p.label+' '+p.role,v)+.16*score(p.intent,v)})).sort((a,b)=>b.s-a.s)[0];
 window.gmtPointTopic=point=>{
  const {i,s}=predict(point);
  return s>.045?seed[i][0]:null;
 };
 window.gmtRuleCheckPins=async({points,instruction})=>({
  provider:'本机规则预检 · 未调用模型',
  analysis:points.map(p=>{
   const {i,s}=predict({...p,intent:instruction});
   const [topic,,advice]=s>.045?seed[i]:['需补充目标','','请补充希望改变的属性与预期结果。'];
   return p.number+'　'+p.label+' · '+topic+'\n'+p.role+'。'+p.access+'。\n'+(/只读|保护面/.test(p.access)?'先申请该部件的修改权限。':'')+advice;
  }).join('\n\n')
 });
 // Only hosts that explicitly register a same-origin, local inference service enable model analysis.
 window.gmtPinsUseModel=M.pinModel==='qwen3:4b'&&location.hostname==='127.0.0.1'&&location.protocol==='http:';
 window.gameMapToolAnalyzePins=window.gmtPinsUseModel?async({points,instruction},signal)=>{
  if(points.length>8)throw Error('一次分析最多 8 处，请在整体要求中指定编号分批分析。');
  const res=await fetch('/api/game-map-tool/pins/analyze',{
   method:'POST',mode:'same-origin',credentials:'same-origin',redirect:'error',signal,
   headers:{'content-type':'application/json'},body:JSON.stringify({points,instruction})
  });
  if(!res.headers.get('content-type')?.includes('application/json'))throw Error('本机标注接口不可用，请稍后重试或选择规则预检。');
  const data=await res.json();
  if(!res.ok)throw Error(data.error||'本机推理服务不可用。');
  if(data.model!==M.pinModel||!Number.isInteger(data.generated)||data.generated<1)throw Error('本机模型回执不匹配。');
  return data;
 }:window.gmtRuleCheckPins;
})();
