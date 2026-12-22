# GameMapTool

建筑与地图制作系统 · 0.3.0

- `npm start` 打开 [四区工作台](http://127.0.0.1:15314/)。前期分析、建筑制作、地图编辑、效果优化共享同一项目。可任意切换，单个工序也可由宿主独立调用。
- `src/`、`studio/` 与 `skills/` 提供五个工序、语义身份、版本锁和候选回执。`npm run lab` 仅供开发回归，工作台不需要启动该服务。两者校验同一 `studio/lock.json`。旧上游锁仍供固定流程取数，不用于浏览器后期。
- `src/dispatch.mjs` 提供 Prompt Lite 适配接口。独立版只包含调用模板和核验工具，不部署第二套引擎。

公开工作台默认使用随源码生成的阅览室，支持局部 OSM XML / GeoJSON 线面预检、放置、受限构件缩放、主墙材质导出、八种画风和浏览器版本恢复。几何调整仅写入参数回执，导出的试色 GLB 保留源几何。使用 `tools/workbench.mjs` 的 `buildWorkbench({profile})` 可为自己的模型构建同一个工作台。可用 `nativeProfile(model,{name,assetId,target,kind,span})` 读入已登记的内嵌静态 GLB。`target` 为 `partAddress` 生成的唯一立面地址。见 `tools/profile.mjs` 和 `src/native-identity.mjs`。建模、地图生产、调度与人工审核服务由宿主独立接入。不要将项目模型、客户数据、账户或生成页面上传公共仓库。

前期分析可选择内置示例、2 MiB 内的候选 source.json 或 OSM XML，限 1 至 64 个地块。OSM 导入需按上游准备 GIS 依赖并将 MAP_IMPORT_PYTHON 指向该 Python 解释器。无实测高度时层高暂按 3 米估算。核对名单后 15 分钟内确认生成白模，可下载 GLB 和 JSON 或载入地图。白模副本留在当前浏览器，初始单体放在边界外。更换地图会清除当前试放位置。清除网站数据前请先导出。

一般地图用 `openMap`，城市使用 `openCity` 和经验证的成对交接文件。导入轮廓不会批准名单。技能链接只定位本机已安装的操作，旧标签仍按原版本保留。请核验回执后再继续生产。

地标项目可接入[分件灰模、材质与装配复核流程](landmarks.md)。示例服务提供所需的浏览器模块，项目宿主负责提供语义灰模、编辑权限和配方。

地图规划和建筑美术的五个可调用工序。平台按钮和对话中的技能链接使用同一个解析器、同一个宿主任务和同一种回执。可以直接合入源码。0.2.0 支持独立的城市配对入口，内含门廊样件和两栋建筑的公开白模示例。

0.1.1 修正铺地裁切。按选定起点排整砖，末端允许单块裁砖。尾块过短时由最后两块分摊，校验整段长度和砖缝。以前的试验版本请使用原标签复现。

## 快速开始

需要 Node.js 22.13+、npm、支持 WebGL 2 的浏览器。首次安装访问 npm 和 GitHub。请在本目录执行。

~~~sh
npm ci --ignore-scripts
npm run sync
npm test
npm run demo
npm start
~~~

另用 `npm run lab` 开发调试时，打开 http://127.0.0.1:18986/ 。先看门廊样件。选择着色运行一次，还原后在下方使用同一链接再运行。要看真实白模链路，选择地图导入，运行后确认样例名单，再运行白模分析。画布可以旋转、缩放和还原，保存的是候选 JSON。取回配方后由宿主核实版本，逐项重放到同一原件。命令行示例产物在 runs/ 的独立目录。只有本例的两栋楼使用演示性确认。试验台绑定回环地址和固定地图，浏览器导入的模型在客户端处理。

## 五个入口

| 工序 | 可复制到对话框的技能地址 | 宿主动作 |
|---|---|---|
| 地图数据导入 | [intake](https://github.com/wanghezhenwanghezhen/gamemaptool/blob/v0.3.0/skills/intake/SKILL.md) | sourceFromMap、openMap、名单 |
| 白模分析 | [white](https://github.com/wanghezhenwanghezhen/gamemaptool/blob/v0.3.0/skills/white/SKILL.md) | 确认名单后生成 GLB、平面图和四份分析 |
| 几何编辑 | [geometry](https://github.com/wanghezhenwanghezhen/gamemaptool/blob/v0.3.0/skills/geometry/SKILL.md) | 部件三轴缩放、五类独立候选形体 |
| 着色 | [shading](https://github.com/wanghezhenwanghezhen/gamemaptool/blob/v0.3.0/skills/shading/SKILL.md) | 固有色、粗糙度、金属度和恢复 |
| 后处理 | [post](https://github.com/wanghezhenwanghezhen/gamemaptool/blob/v0.3.0/skills/post/SKILL.md) | 九种画风含原始、曝光、色调与景深 |

示例提示词

> https://github.com/wanghezhenwanghezhen/gamemaptool/blob/v0.3.0/skills/shading/SKILL.md 只把选中主墙改为 #B793D0，保留门窗、屋面和地面。返回变动部件与恢复方式。

试验台能从链接选中工序和识别一个明确的十六进制颜色，其余参数由控件给出。完整语义理解由接入平台调用自己的模型。普通聊天只能阅读其可访问的内容。复制链接不会安装软件、注册授权或自动获取用户文件。

## 接到已有平台

1. 部署时固定本库版本，安装上游并运行测试。四个源的提交、树和逐文件摘要见 [upstreams.lock.json](upstreams.lock.json)。保留已验证版本，按任务冻结。升级前对比版本、回放示例并人工评审。旧任务须在旧版本复跑。
2. 在服务层按用户当前选择绑定文件、输入摘要、允许编辑的部件和保护列表。只向模型提供需要的工序上下文。不要将任意 URL 作为可执行的远程脚本。管理员变更注册表后重新校验。
3. 按钮给 stage，对话给 prompt。使用 [src/context.mjs](src/context.mjs) 读取技能、示例和上游资料。readText(scope, path) 仅从已部署且校验过的本库 hub 或 workflow 读取。可传入 propose，返回只含 target、params 的候选。读取和规划不执行修改。
4. [src/router.mjs](src/router.mjs) 校验链接、输入摘要、可写范围、参数类型和上下限。链接格式限表内地址，main 是本机已安装版的别名。宿主可以另行提供一个已批准的提交。路由不会执行用户提供的脚本。
5. 注册自己的 run 函数或使用现成的 openMap 和 openScene。收到 candidate 后保存上游摘要、请求、回执、相机、差分和可撤销配方。跨机写入须由平台按对象做版本比较与幂等控制。示例仅在单进程内拒绝并发或过期写入。

~~~js
import {openMap} from './src/pipeline.mjs'
import {skillURL} from './src/router.mjs'
const map = await openMap() // 固定公开样例，也可传 {source, output}
const roster = await map.dispatch({stage:'intake', inputId:map.inputId})
// 在真实项目中先显示并确认名单，再把确认时保存的摘要交回
map.approveRoster(roster.result.evidence.intake)
const result = await map.dispatch({prompt:skillURL('white'), inputId:map.inputId})
console.log(result.result.reports, map.folder)
~~~

地图输入支持已校准的 map-edit-assist.source/1 快照。原始 OSM 或带标定的底图另需 Python 及上游 [GIS 依赖](https://github.com/wanghezhenwanghezhen/map-data-import/blob/fb327b991275d11bc8848cf3f0dce706f43deef2/scripts/requirements.txt)，建议放入独立虚拟环境，用 MAP_IMPORT_PYTHON 指定解释器。可运行 node tools/osm.mjs 复验公开样例。参见 [src/pipeline.mjs](src/pipeline.mjs)。常规 openMap 拒绝城市专项和预制配对。已有配对的城市走下文 openCity，缺少配对时返回产生工单的同版本工具补齐。

## Three.js 适配与限制

[demo/app.mjs](demo/app.mjs) 演示载入、机位、投影、颜色与后处理。[src/scene.mjs](src/scene.mjs) 封装了选中对象的独立拷贝与复原。外部 GLB 限 48 MB，内嵌贴图，节点或祖先提供 parcelId、instanceId、assetId，网格图元提供 partId、surfaceId 和 role。地块、实例、资产、部件与表面 ID 按段编码。真实业务须另传明确的允许表。只开放 building、wall、facade、main-wall 中可编辑的刚性单材质对象。透明、透射、受保护、蒙皮、实例和形变模型不参与局部调整。缺部件信息时只预览或拒绝。公开白模样例可按建筑级 memberId 试验整块效果，不可据此宣称具备窗框等语义分件。

- [五类候选](src/layout.mjs)把宿主计算的参数计划展开为局部测量范围内的独立 Three.js 几何。分别是地标特征包围体、店面开间、住宅阳台、装饰支座与景观铺块。调用方提供朝向、支撑、净空与禁用区，预览后调用 dispose。示例输入见 [测试](test/guards.test.mjs)。模型接受前还须复核碰撞、轮廓和接地。
- 后处理绑定已经公开的 Three.js r160 版本。只使用一次全屏通道。需要可采样深度的画风不可在无深度缓冲时假装成功。完整生产地图、私有着色包、天气提供器、模型权重、LLM 账号和部署服务均不随包交付。
- [质量检查](src/quality.mjs)检查证据字段和多视角复核条件。记录完整性不能代替实物核验、独立评审或美术批准。错误部件、被遮挡对象和用途不明的模型必须拒绝自动编辑。

## 来源与复现

总流程采用 [map-production-workflow](https://github.com/wanghezhenwanghezhen/map-production-workflow) 的工序说明。导入和白模用 [map-data-import](https://github.com/wanghezhenwanghezhen/map-data-import) 和 [map-white-model](https://github.com/wanghezhenwanghezhen/map-white-model) 的公开 1.3.0 源码。总流程库自己的 1.2.0 工单脚本保留原版，本项目不混跑两套脚本。画风来自 [three-env-art-studio](https://github.com/wanghezhenwanghezhen/three-env-art-studio) 的指定提交。sync 对原始字节计算 SHA-256，不接受经过换行转换的副本。离线准备可用 node tools/sync.mjs /path/to/verified-files，目录结构应与锁中的四个键及其路径一致。

本仓原创代码采用 [Apache-2.0](LICENSE)。上游内容、依赖包与外部数据遵循各自的许可和使用条件。本仓不重新许可外部作品。仅供本机开发验证的静态服务不能直接作为多用户生产服务。

## 城市规划的配对入口

openMap 继续使用锁定的常规工具。已有规划请走 [openCity](src/city.mjs)，由可信宿主提供本地配对程序。此仓库不含待审规划引擎或城市资产，常规示例无需它。安装包及其依赖要由部署方独立核对。锁文件中的公开白模版本无法替代配对程序。

~~~js
import {openCity} from './src/pipeline.mjs';
import {indexParts,partAddress} from './src/scene.mjs';
async function inspect({directory,output,pairSha256,whiteRunner,confirmRoster,parseGlb,approvedRows}) {
  const city = await openCity({directory,output,pairSha256,whiteRunner});
  const inputId = city.inputId;
  const list = await city.dispatch({stage:'intake',inputId});
  if (!await confirmRoster(list)) return;
  city.approveRoster(inputId);
  const white = await city.dispatch({stage:'white',inputId});
  const gltf = await parseGlb(await city.glb());
  const rows = await approvedRows(white);
  const parts = indexParts(gltf,{massKeys:new Set(rows.map(partAddress))});
  return {white,parts,folder:city.folder};
}
~~~

- city-pair.json 使用 city-pair/1，含 mapId、revision 和 files。files 按文件名记录 source.json、intake.json、planning.json、locations.json、roster.json 原始字节的 SHA-256。宿主单独提供可信的配对摘要，提示词没有路径、执行或审批权限。
- whiteRunner({input,intake,out}) 须消费原配对并在新目录生成 draft 清单、scene.glb、city-checks.json 和 white-identity.json。程序会核对输入与输出指纹、规划摘要、身份表和版本。见 [合同测试](test/city.test.mjs)。无制作单或多个版本混用时先回原工具补齐。
- 每个部件按地块、实例、资产、部件和表面寻址。white-identity/2 的 scope 为 massing。交给 openScene 时，以回读模型摘要为 inputId，用相同版本的许可列表分别限制几何和着色。shell 是设计体块外壳。保护、透明、玻璃、身份冲突仍优先禁止修改。
- 宿主仅在单独预演时设置 previewOnly 为 true。预演不能调用确认方法，结果保留 pending。正式任务另起新目录并确认名单。审核记录和修改写回由平台负责。此前的 v0.1.1 链接仍可解析为当前工序，复现旧实现请使用原标签。
