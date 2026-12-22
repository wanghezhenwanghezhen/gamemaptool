# GameMapTool 专业工具

在仓库根部安装依赖并运行 `npm start`。从[GameMapTool 工作台](http://127.0.0.1:15314/)侧栏打开[专业工具](http://127.0.0.1:15314/?panel=tools)。也可直接使用下表入口。服务绑定本机回环地址。请通过服务打开，ES 模块、色板校验、跨页交接需要浏览器提供同源环境。

| 任务 | 入口 | 输入与输出 |
|---|---|---|
| 单体与场景 | [几何](http://127.0.0.1:15314/studio/index.html?tool=geometry) · [着色](http://127.0.0.1:15314/studio/index.html?tool=shader) · [后处理](http://127.0.0.1:15314/studio/index.html?tool=post) | 已登记的项目模型、本机 GLB。几何、表面材质、光照、后期按阶段保存为 env-art.stage/1，机位与文件可以交接 |
| 完整场景 | [场景编辑](http://127.0.0.1:15314/studio/index.html) · [接入示例](http://127.0.0.1:15314/studio/example.html) | 等距、顶视、漫游、太阳路径、天气、体块、材质、同机位采集。完整配方 three-env-art.editor.v2，宿主会话演示使用 session.js 与 state.js |
| 全局预览 | [几何](http://127.0.0.1:15314/studio/global-style/geometry.html) · [着色](http://127.0.0.1:15314/studio/global-style/shader.html) · [后处理](http://127.0.0.1:15314/studio/global-style/post.html) | 图片、GLB 或交付目录。按来源和材质槽验证 map-style/1，可导出配方与 PNG。图片不能补出真实的场景深度 |
| 同机位比较 | [批量运行](http://127.0.0.1:15314/studio/map-art.html) · [平面图](http://127.0.0.1:15314/studio/compare.html) | 七套跨阶段设计方案可组合三个工序。原平面图对照改为三组本机图片，支持天气、近看与 PNG |
| 材质与构件 | [目录](http://127.0.0.1:15314/studio/r04-gallery/directory/index.html) · [试片](http://127.0.0.1:15314/studio/r04-gallery/index.html) · [用法](http://127.0.0.1:15314/studio/component-materials.html) | 518 项目录，R03 查表，室内 120 与物件 120 项各有四张试片，另有 P03 米制 GLB。完整外部资源库仍按固定来源引用 |
| 水面与岸线 | [试池](http://127.0.0.1:15314/studio/water.html) · [复核方法](http://127.0.0.1:15314/studio/shoreline-review.html) · [排查](http://127.0.0.1:15314/studio/troubleshooting.html) | 通用水面参数预览。岸线页记录复核步骤，实际地块需要宿主提供 |

## 运行与保存

四区共享工作台项目，专业页另开标签，保留原工单。专业页以选择的场景或导入文件为准，不自动装入工作台选区。专业工具的试色、截图、配方和工作台候选分别保存。修改正式工程需要宿主按模型版本、身份、可编辑部件和审核结果处理。浏览器按来源隔离保存空间，换地址时先在旧页导出配方，在新页打开相同模型和工序后导入。保留旧记录供复核。

## 为什么只共用七个后期文件

[post.js](../studio/post.js) 负责渲染通道，直接加载 solar-film.js（光照及胶片映射）、map-art-kernel.js（距离分段与深度柔焦）、subject-depth.js（主体深度）、style-channels.js（画风注册与参数校验）。最后一个文件再导入 art-directions.js 的五套方案及 style-paint.js 的三套方案。合计七个文件，八种画风另加原始着色。批量台的七套建筑设计方案另行登记。

GameMapTool 工作台内嵌同一组代码，专业工具从 /studio/src/ 读取同一组字节。主编辑器与工作台使用 Three.js r160 系列。独立试片画廊在自己的页面中使用原版 r185 离线查看器，不共享 THREE 对象。图库来源与许可见 [NOTICE](../studio/web/r04-gallery/NOTICE.md) 和 [P03](../studio/web/r04-gallery/P03-source.md)。

## 宿主与核验

- 维护源在本仓 `studio/`。七个文件用 lock.json，完整站点用 site.lock.json，工作台模块用根部 modules.lock.json。变更后先审阅来源、内容和许可，再运行 `npm run lock`、`npm run sync`、`npm test` 和 [地图专项测试](map-package-tests.md)。
- `tools/studio-site.mjs` 只提供锁定的静态资源，/studio/ 对应 hub.html。嵌入宿主时可用 `siteResources()` 取得路径及字节，连同七个别名一起挂载在工作台入口的同级 studio 子目录。保留 MIME、同源和只读限制。专业工具无需另开工序试验台。
- 公开环境的 src/project.js 仅登记通用样件。宿主可以在隔离目录提供模型、面集、图层、场景、水池和已核验的色板。色板须匹配 src/palette-sources.json 的 SHA-256，主墙试色还须核对 GLB 与绑定清单。该类资料不放入公开目录。历史项目专用入口和启动服务不作为运行依赖。
- 兼容导出按目标限定文件。Studio 的兼容输出只供旧宿主更新七件模块，完整站点随主仓分发。兼容输出不会向旧仓写入或推送。

## 标注和交接

在主工作台右键标注按钮或画布，右键编号删除并重排。按数字编辑，在 Prompt 中可输入多个编号。控件读取名称和作用，三维画布用射线拾取表面。每个点都需人工说明。本机文本分类按字词与短语相似度提示处理方向，不使用远端大模型，不会执行改动。标注只在当前页面存在，刷新前请复制。专业工具窗口中的按钮和模型也能标注。独立打开的其他网页不共享编号。

规划默认按原始米制轮廓保留一栋的所有分片。游戏布局可平移轮廓，显式造型与未能容纳轮廓的地块禁止直接以单栋替换。生产使用 openCity 返回的 reviewReplacement(proposal, receipts) 复查身份、白模指纹、尺度、地面及审阅资料。参数与示例见 test/city-tools.test.mjs 与 test/placement.test.mjs。20% 面积偏差和 1 毫米碰撞容差是初筛默认值，不能替代几何复核。宿主负责测量重叠、校验独立回执文件和权限。缺少高度依据、朝向、共用铺地、景观、通行或前后对照时只可试产。ready-for-review 只表示可以送审。
