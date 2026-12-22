# 地图数据导入 · Map Data Import

本模块由 [GameMapTool v0.5.0](https://github.com/wanghezhenwanghezhen/gamemaptool/tree/v0.5.0/packages/map-data-import) 维护。旧独立仓库仅作兼容分发。在 GameMapTool 仓库根目录执行 `npm ci`，使用本仓两包及同一份根依赖。以下版本小节说明功能沿革。

## 游戏城市地图规划 · 1.4.0-rc.2

随包提供 [游戏城市地图规划 Skill](skills/game-city-planning/SKILL.md) 和 [设计单字段与命令](skills/game-city-planning/references/contract.md)。启用 GIS 环境，使用 osm --landscape 导入水面和园林，再用 road-view、city-survey、city-plan。城市设计单绑定当前快照、道路文件和决策者，支持南北轴、东西轴、分区与滨水四种结构。输出 source.json 与 intake.json 交给白模分析，另存规划理由、选址清单和位置。原 game-map 的五种模板继续可用。

城市骨架由设计单和数据共同决定。路网为地面四邻格，原始道路只提供参照，不等同现实通行。水面按格心近似，跨层和细水道需复核。数据稀疏、狭长分区或离岛可能无法闭环、缺少临街候选或遗漏隔离分区。请检查缺口提示，不应以试排通过代替正式地图批准。


## 城市道路与玩法试排 · 1.3.0

[地图数据导入](https://github.com/wanghezhenwanghezhen/gamemaptool/tree/v0.5.0/packages/map-data-import)负责分级、宽度、校订、道路显示设置、建筑拣选和游戏拓扑。[白模分析](https://github.com/wanghezhenwanghezhen/gamemaptool/tree/v0.5.0/packages/map-white-model)按同一修订直接读取，输出白模、制作单、四图和可试走的审核页。两个完整包各自可独立使用。以下命令适用于 Node.js 22.13+，处理原始 OSM 另需按导入工具说明准备 GIS 环境。每次使用新的输出路径。

~~~sh
npm ci
node packages/map-data-import/bin/map-data-import.js osm --input city.osm.pbf --map-id city --city 城市名 --floor-height 3 --out source.json --road-preview roads.html
node packages/map-data-import/bin/map-data-import.js road-view --input source.json --out roads.json --road-network full --road-grade all
node packages/map-data-import/bin/map-data-import.js game-map --input source.json --road-view roads.json --out designs --policy all
node packages/map-white-model/bin/map-white-model.js compare --input designs --out review
~~~

1. **公制核查**。也可在 roads.html 中用「交给白模」保存当前设置，替代上面的 road-view 命令。道路文件 map-data-import.roads/1 包含源文件字节摘要、修订、等级、依据、宽度、颜色、可见性及最终格块。保留原始文件字节。全网按公制线宽绘制，半格和主路使用交接矩形。建筑和通行分析仍读原始网络，显示筛选不会改写源路由。只看公制结果时跳过 game-map 和 compare，改用下面两条命令。大区域先裁取样区，整城建议先做游戏筛选。
2. **设计试排**。game-map 要求二维范围内有可用的地面次干路或更高级道路、可选建筑。按导入路段长度与宽度的集中位置微调模板干道，沿直段选已有分级的代表线，路口保留邻近线。仅改变布局层，游戏地图 270×290 格，每格 3 米，路块固定 5×5 格，一步 15 米。游戏路面宽度与 sourceWidthM 分列，U 为游戏格。高度有据时按角色范围压缩，缺值采用角色占位。四种角色是玩法岗位，原始用途、坐标包围盒、来源 ID 与位移保存在 gameDecision。事件发生在游戏入口，不能用于实地导航。
3. **城市名片**。可选 --brief city-brief.json，格式为 {"revision":"与源一致","anchors":["way/1","relation/2"],"axisCount":2}。示例 ID 需换成本地真实建筑 ID。前 axisCount 项按北到南排列，其余为保留点。全部五案共用时最多十处。未指定时只按已有用途、名称、历史及旅游标签等证据选取，不会猜测城市中轴。剔除未独立设点的附属物、用途不明记录和同名候选，同一角色内考虑名称、高度证据、占地、原位置与路网机会。资源不足时如实少放。
4. **交接**。保留 designs.json 和每套目录中的 source.json、intake.json、roster.json。compare 读取整个目录并按方案逐个生成。只做一个版本可选择 --policy axis 或任一代号。游戏道路已经嵌入设计，不能再把公制 roads.json 套在游戏坐标上。调整源文件或设计后重建后续绑定。只调整公制可见性时可沿用公制 intake。
5. **验收**。离线打开 review/index.html，切换五案、查看原型、试走、选岔路、导出意见。名片经过盖章，商店、服务、住宅按落点开店、补货、交付。审核意见带每案修订，保留候选状态。preview.html 可旋转并切换分析图，scene.glb 和 road-display.json 可交付。此处不自动触发模型取证、生产或发布。

~~~sh
node packages/map-data-import/bin/map-data-import.js intake --input source.json --out intake.json
node packages/map-white-model/bin/map-white-model.js --input source.json --intake intake.json --road-view roads.json --out raw-review
~~~

| 代号 | 名片 / 商店 / 住处 / 服务上限 | 核心决策与检查重点 |
| --- | --- | --- |
| choice | 12 / 28 / 12 / 12 | 双环连十字，商店偏好最短路汇聚处，检查外围冷区 |
| district | 10 / 20 / 22 / 20 | 四坊分配名额，区内成环、邻区设连接，检查跨区动机 |
| trade | 10 / 34 / 16 / 8 | 两条市场街，住处与补货点靠近商店，检查经营周转 |
| axis | 22 / 18 / 10 / 10 | 名片沿轴排序，东西商街接支环，检查地标顺序与绕行 |
| quest | 14 / 18 / 8 / 12 | 岔路连接绕行奖励与捷径，检查选择频率与回程 |

经过率采用等步长最短路的归一化中介中心性，接近度采用平均深度的倒数。两者用于排布，未做转角句法或玩家客流模拟。住宅到店为沿路网至最近店的最短步数，不含随机掷骰。五案通用硬条件为连通、无死路、每点有入口、地块互不压路，最近事件距离最多三步，quest 为两步。主路参考线不赋予真实通行权限。

旧工单可沿用 1.2.0 协议。本版脚本的校验值见 [本模块工单说明](CODEX.md)。新试排使用完整包，不能用工单单文件替代。MCP 分别提供 road_view、game_map 与 compare_maps，source_analysis 的 roadView 接收公制交接路径。文件体积较大时只传路径。

### 道路修订、交叉与规划图

- road-preview 和 road-view 可带 --review review.json。例 {"revision":"源修订","changes":[{"id":"way/1","actor":"reviewer","reason":"复测","evidence":"图纸 A","rank":4,"widthM":14}]}。等级 0–5，宽度 0.1–150 米，至少修改一项。单独改等级会保留源宽度。校订只进入视图及其派生设计。源数据的 roadCrossings 标出无共享节点的投影交叉与异层情况，原网络不自动加边。
- 补楼提案可追加 --road-clearance 2，以已标注的地面道路半宽再外退 2 米。估宽、异层记录为待复核。省略时沿用原中心线规则。实际地图白模保留源建筑的压路情况。
- 规划图在 calibration 的 palette 增加颜色键，例如 main，并设置 "roadLegend":{"main":{"rank":4,"widthU":5,"evidence":"图例 A","reviewer":"复核人"}}。road-view 直接读取图例，不加 OSM 筛选参数。显示以校准格面为准，widthU 为标注值。未标注的 road 只保留路面。规划图沿用公制核查示例的 intake 与白模入口，单位以原图为准。五套玩法生成入口目前接收 OSM 快照。

## 道路分级与检查 · 1.3.0

可在 GameMapTool 根目录用 Node.js 22.13+ 执行下列命令。首次解析 OSM 前，按下方说明准备 Python GIS 环境。

```sh
node packages/map-data-import/bin/map-data-import.js example --out sample
node packages/map-data-import/bin/map-data-import.js osm --input sample/block.osm --map-id demo --floor-height 3 --out source.json --road-preview roads.html
node packages/map-data-import/bin/map-data-import.js road-preview --input source.json --out main.html --road-network main --road-grade main --meters-per-cell 10
node packages/map-data-import/bin/map-data-import.js intake --input source.json --out intake.json
```

- `osm` 支持 XML 和 PBF。每条路的结果写进 `source.network[].road`，汇总写进 `source.roadClassification`。原始 ID、节点、坐标和标签完整保留。顶层 `roads` 沿用规划图路面契约。只有道路的 OSM 请指定 `--road-preview`，输出会标记 `source.scope=road-preview-only`，仅供路网检查。
- 已有公制 OSM 快照可单独执行 `road-preview`，只需 Node。旧版缺少分级时在内存计算。新版按同版分级记录读取，核对数量和路宽。校准图、单地块工单没有足够的道路属性，继续走原入口。生成页面或改变视图均不修改快照。所有输出使用新路径。
- 双击 HTML 即可断网查看，也能在页面内换入 PBF、OSM 快照或 v7 文件。浏览器文件限制 256 MB，建议按城区裁剪。米制路宽、半格取整、5×5 主路均可分级着色。交叉处优先显示较高等级。压路只标出平面重叠，建筑保留原位。数据核查可按等级查看逐线编号、判定依据与路宽来源。
- `--road-network full` 默认保留全网，按米制路宽渲染。加 `--road-snap true` 可预览 0.5 格取整结果。`--road-network main` 按固定 5×5 格铺路，最低次干路，不能开启半格。比例尺 `--meters-per-cell` 为 10–200 的整数，默认 10。等级筛选是包含阈值的累计筛选。

| `--road-grade` | 最低显示等级 | 本级的 OSM 判断 |
| --- | --- | --- |
| all | 步行与骑行 | footway、cycleway、steps、pedestrian、path、corridor、bridleway |
| car | 其他车行道路 | residential、service 等剩余类型，未知类型需复核 |
| tertiary | 支路 | tertiary |
| main | 次干路 | secondary |
| primary | 主干路 | primary、普通 trunk |
| express | 快速路 | motorway、expressway=yes、快速路或高速公路等名称的 trunk、连接快速路的 trunk_link |

`_link` 默认跟随基础类别。快速路推定包括东、西、南、北二环等路名，并沿端点相接的 trunk_link 连续传播。分类由 OSM 信息推定，跨城使用请核对路名、通行属性与当地道路分级。道路面 `area=yes` 和 proposed、construction、abandoned 保留排除原因。节点不全的线记入 `source.issues`。

路宽优先取 `width:carriageway` 或 `width`，有效区间 0.1–150 米。随后参考 1–20 条车道，每车道按 3.25 米。最后按等级和类型估宽。每条入选记录含 `included, rank, grade, gradeBasis, widthM, widthBasis`。脚本按 `included` 与 `rank` 选择显示范围，不能据此判断步行权限。分级规则版本为 `osm-road-profile/1.4.2`。

**交接**　白模分析继续接收原字节的 `source.json` 和同修订 `intake.json`。重新解析 OSM 会将新增字段计入修订，请同步重做绑定。仅切换显示无需重建。保存设定下载扩展 v7，保留当前输入的完整路网和视角。导出 JSON 下载当前显示范围的纯 v7，米制路面会落到半格，无法还原原始拓扑。旧版已裁剪路网不能恢复低等级源线。

**Agent**　MCP 的 `source_import` 可附 `roadPreview` 路径。`road_preview` 接收 `input`、`out` 和可选的 `roadNetwork`、`roadGrade`、`metersPerCell`、`roadSnap`，返回修订、选中线数、路面单元数与压路计数。分级脚本和离线页面共用 `src/roads/grid.cjs`，不调用模型或在线底图服务。

## Codex 工单接入

推荐使用 [地图白模工作流](https://github.com/wanghezhenwanghezhen/gamemaptool/tree/v0.5.0/packages/map-production-workflow)。将 [单链接说明](https://raw.githubusercontent.com/wanghezhenwanghezhen/gamemaptool/v0.5.0/packages/map-production-workflow/CODEX.md) 附在单次工单里即可查阅，无需全局安装。使用本仓同一版本的工单工具，先复核要求再设计。底模、地形和生产导出仍由宿主管理。

接收白模工单、场地约束与有依据的分体设计，生成带版本的地图快照。已有 Node.js 22.13+ 时，工单入口可以单文件运行。打开 [Codex 使用说明](CODEX.md) 获取可复制的提示词、离线入口及验证方法。

把 OSM XML/PBF 或带图例的规划图整理成带修订的地图清单。可按栋匹配制作资料、发现缺项、对地标按阶段提问，并将已有补楼提案交给人审。导完即可单独使用 JSON 清单；需要预览或建模时，把文件交给[白模分析](https://github.com/wanghezhenwanghezhen/gamemaptool/tree/v0.5.0/packages/map-white-model)。

### 从已有地图规划接单

在当前工单目录先执行 `node .map-tools/work-order.mjs --inspect --out review.json`。对照工单填写复核人、原因、原约束和人工项。按 [完整示例与命令](CODEX.md) 编写 `design.json`，为每栋指定稳定 ID，桥连接两栋楼的 ID。然后执行以下命令。

```sh
node .map-tools/work-order.mjs --strict --constraints review.json --design design.json --out source.json --sheets sheets.json
node .map-tools/work-order-model.mjs --strict --constraints review.json --input source.json --check
node .map-tools/work-order-model.mjs --strict --constraints review.json --input source.json
```

一个工单保留一份地块模型。`sheets.json` 为逐栋白模初单，完整包的 `intake` 与分析命令另出每栋四阶段制作单。平台使用 `output/model.mjs` 和仅含入口的 `output/manifest.json`。已有底模或返修时两次白模命令都加 `--out 新候选目录`，经复核后由宿主导出。数字识别覆盖部分明确表述，不能替代原文和设计检查。

如需先取证，导入时以 `--roster roster.json` 替代 `--design`，写 `roster-source.json`。可用完整包执行 `intake → research → evidence → intake --evidence … --review …`。按[逐栋取证流程](https://github.com/wanghezhenwanghezhen/gamemaptool/blob/v0.5.0/packages/map-production-workflow/references/research.md)复核来源和适用范围，设计阶段追加 `--roster-source roster-source.json --intake reviewed.json`。仅在获准时才使用付费接口。

## 安装

需要 Node.js 22.13 或更高版本。读取 OSM、识别规划图及导入商店总表时，还需 Python 3.11 或更高版本。

```sh
npm ci
node packages/map-data-import/bin/map-data-import.js --help
```

建议在 Python 虚拟环境里安装 GIS 依赖。Windows PowerShell：

```powershell
python -m venv .venv
$env:MAP_IMPORT_PYTHON = (Resolve-Path .venv/Scripts/python.exe).Path
node packages/map-data-import/bin/map-data-import.js install-gis
```

macOS / Linux：

```sh
python3 -m venv .venv
export MAP_IMPORT_PYTHON="$PWD/.venv/bin/python"
node packages/map-data-import/bin/map-data-import.js install-gis
```

导入命令使用 Node 标准库。共享的白模渲染依赖由 GameMapTool 根目录统一安装。

## 跑一个街区

在空目录下执行。示例含两栋原创测试建筑、一条路和另一张可校准的规划图。

```sh
node packages/map-data-import/bin/map-data-import.js example --out sample
node packages/map-data-import/bin/map-data-import.js osm --input sample/block.osm --map-id demo --floor-height 3 --out source.json
node packages/map-data-import/bin/map-data-import.js intake --input source.json --out intake.json
```

第一栋有 8 米高度标签，第二栋只有 3 层。示例显式给出每层 3 米，所以其 9 米结果保留为楼层推估，实高仍在缺项中。规划图可独立走另一条入口：

```sh
node packages/map-data-import/bin/map-data-import.js plan-image --input sample/plan.png --calibration sample/calibration.json --map-id plan-demo --draft-height 2 --out plan-source.json
```

可用 `osm --help` 或 `plan-image --help` 查投影、候选排布规则和高度参数。输出须使用新路径。

## 和白模分析对接

| 交接文件 | 用途 |
|---|---|
| `source.json`（必需） | `map-edit-assist.source/1` 候选快照，含地图 ID、修订、轴向单位、地块和建筑 ID、来源与几何。 |
| `intake.json`（可选） | `map-edit-assist.intake/1`，含逐栋资料路由、已核字段、缺项及冲突。绑定原快照的修订和文件 SHA-256。 |
| `production.json` 与资源（按需） | 若导入时指定 `--production`，两端都传入相同的配置文件。将配置及其引用的模型、原型、图片和目录一并交接，保留相对路径。分析端按内容哈希再次核对。 |

文件名可以自定。跨机器传递时按原字节复制，保留编码和换行。修订或哈希不匹配会停止并提示重新导出。OSM 的水平和垂直单位是米，校准规划图保留游戏单位 `U`。

把上例的两个 JSON 交给安装了白模工具的同事，他们可运行：

```sh
node packages/map-white-model/bin/map-white-model.js --input source.json --intake intake.json --out result
```

对方可直接打开 `result/preview.html` 旋转白模、切换分析图，或打开 `result/production-review.html` 审阅逐栋制作单。[白模分析的安装与独立示例](https://github.com/wanghezhenwanghezhen/gamemaptool/tree/v0.5.0/packages/map-white-model#readme)

## 取证、补楼与 Agent

- `intake` 可接 `--claims` 和 `--production`。已核字段保留对象、范围、来源和审核人。地标按阶段查缺项，商店、装饰建筑、居民区、公共景观按固定版本查资料。
- `research --input source.json --report intake.json --parcel ID --stage white --session private-session.json` 为已分类的地标执行联网取证。支持 parcel、white、detail、style。此入口使用 api.gptsapi.net 的 Gemini 中转配置和本机环境变量 `GPTSAPI_API_KEY`。只有联网取证需要凭据。同一会话保留既有轮次，HTTP 504 时按高、高、中重试当前轮。`evidence` 可带 `--input --parcel --member --session --claims --source-host --out` 核对引文及原网页。
- `osm --infill-proposals` 导入已有的 ridge、wing、store 设计提案。`--infill-retained` 接上游净距筛选保留的 ID。`--infill-decisions` 从终端逐项确认当前批次的采纳或退回。输出分别记录原 OSM、设计候选与人工决定。
- `shop-catalog --input 表.csv --id 05 --version "完整版本" --out shop` 按稳定 ID 和版本整理商店资料，核对原型参考图、实渲图和模型。
- Agent 可启动 `map-data-import-mcp`，以 stdio 调用 `source_import`、`road_preview`、`source_intake`、`stage_research`、`research_intake`。

## 许可与来源

原创代码、文档和随包示例沿用 [Apache License 2.0](LICENSE)。本模块的首个独立版本从 [map-edit-assist v1.8.0](https://github.com/wanghezhenwanghezhen/map-edit-assist/tree/d0da17db41d26de55eb5781e70e6128656283ffe) 拆出，保留原有数据格式，重新组织命令、依赖和安装包。外部组件与输入资料按各自许可使用。[第三方说明](THIRD-PARTY-NOTICES.md)
