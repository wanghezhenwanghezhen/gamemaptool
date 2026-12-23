# 白模分析 · Map White Model

本模块由 [GameMapTool v0.8.0](https://github.com/wanghezhenwanghezhen/gamemaptool/tree/v0.8.0/packages/map-white-model) 维护。旧独立仓库仅作兼容分发。在 GameMapTool 仓库根目录执行 `npm ci`，使用本仓两包及同一份根依赖。以下版本小节说明功能沿革。

## 游戏城市地图规划 · 1.4.0-rc.2

收到 city-plan 生成的同修订 source.json 和 intake.json 后运行 map-white-model --input layout/source.json --intake layout/intake.json --out white。白模端核对规划修订、临街入口、路线、水面和关卡，附加 city-checks.json。道路直接沿用导入阶段的参数。

两份同源、同尺度、带剧情与关卡的城市规划可用 map-white-model city-compare --baseline old/source.json --input new/source.json --before-view old/white --after-view new/white --out compare 生成离线对照。两份视图目录可省略。只传入可信的本地预览，程序会核对清单并复制其中的交互 HTML。

城市骨架由设计单和数据共同决定。路网为地面四邻格，原始道路只提供参照，不等同现实通行。水面按格心近似，跨层和细水道需复核。数据稀疏、狭长分区或离岛可能无法闭环、缺少临街候选或遗漏隔离分区。请检查缺口提示，不应以试排通过代替正式地图批准。



## 城市道路与玩法试排 · 1.3.0

[地图数据导入](https://github.com/wanghezhenwanghezhen/gamemaptool/tree/v0.8.0/packages/map-data-import)负责分级、宽度、校订、道路显示设置、建筑拣选和游戏拓扑。[白模分析](https://github.com/wanghezhenwanghezhen/gamemaptool/tree/v0.8.0/packages/map-white-model)按同一修订直接读取，输出白模、制作单、四图和可试走的审核页。两个完整包各自可独立使用。以下命令适用于 Node.js 22.13+，处理原始 OSM 另需按导入工具说明准备 GIS 环境。每次使用新的输出路径。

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

## Codex 工单接入

推荐使用 [地图白模工作流](https://github.com/wanghezhenwanghezhen/gamemaptool/tree/v0.8.0/packages/map-production-workflow)。将 [单链接说明](https://raw.githubusercontent.com/wanghezhenwanghezhen/gamemaptool/v0.8.0/packages/map-production-workflow/CODEX.md) 附在单次工单里即可查阅，无需全局安装。使用本仓同一版本的工单工具，先复核要求再设计。底模、地形和生产导出仍由宿主管理。

把工单快照交付为宿主可读取的建模模块和入口清单。已有 Node.js 22.13+ 时，工单入口可以单文件运行。打开 [Codex 使用说明](CODEX.md) 获取可复制的提示词、离线入口及验证方法。

读取带修订的地图清单，生成平面、可旋转白模 GLB、四类分析图和逐栋制作单。可单独使用随包快照，也可接收[地图数据导入](https://github.com/wanghezhenwanghezhen/gamemaptool/tree/v0.8.0/packages/map-data-import)提供的 OSM 或规划图识别结果。

### 从已有地图规划接单

在当前工单目录先执行 `node .map-tools/work-order.mjs --inspect --out review.json`。对照工单填写复核人、原因、原约束和人工项。按 [完整示例与命令](CODEX.md) 编写 `design.json`，为每栋指定稳定 ID，桥连接两栋楼的 ID。然后执行以下命令。

```sh
node .map-tools/work-order.mjs --strict --constraints review.json --design design.json --out source.json --sheets sheets.json
node .map-tools/work-order-model.mjs --strict --constraints review.json --input source.json --check
node .map-tools/work-order-model.mjs --strict --constraints review.json --input source.json
```

一个工单保留一份地块模型。`sheets.json` 为逐栋白模初单，完整包的 `intake` 与分析命令另出每栋四阶段制作单。平台使用 `output/model.mjs` 和仅含入口的 `output/manifest.json`。已有底模或返修时两次白模命令都加 `--out 新候选目录`，经复核后由宿主导出。数字识别覆盖部分明确表述，不能替代原文和设计检查。

## 安装与独立使用

需要 Node.js 22.13 或更高版本。PNG 渲染的原生依赖由 npm 随当前平台安装。白模生成和离线审核均可在本机完成。

```sh
npm ci
node packages/map-white-model/bin/map-white-model.js example --out sample
node packages/map-white-model/bin/map-white-model.js --input sample/source.json --out result
```

打开 `result/preview.html` 查看可旋转白模及地图分析，打开 `result/production-review.html` 逐栋查看地块、白模、灰模细化和灰模风格化四阶段。示例快照来自原创两栋建筑与一条道路，可直接运行。从源码开发可克隆本仓库后执行 `npm ci`，用 `node bin/map-white-model.js` 替代已安装的命令。

## 和地图数据导入对接

| 交接文件 | 用途 |
|---|---|
| `source.json`（必需） | `map-edit-assist.source/1` 候选快照，含地图 ID、修订、轴向单位、地块和建筑 ID、来源与几何。 |
| `intake.json`（可选） | `map-edit-assist.intake/1`，含逐栋资料路由、已核字段、缺项及冲突。绑定原快照的修订和文件 SHA-256。 |
| `production.json` 与资源（按需） | 若导入时指定 `--production`，两端都传入相同的配置文件。将配置及其引用的模型、原型、图片和目录一并交接，保留相对路径。分析端按内容哈希再次核对。 |

文件名可以自定。跨机器传递时按原字节复制，保留编码和换行。修订或哈希不匹配会停止并提示重新导出。OSM 的水平和垂直单位是米，校准规划图保留游戏单位 `U`。

**导入端**执行下列命令，然后把 `source.json` 和 `intake.json` 交给分析端。也可将 `osm` 换成带校准文件的 `plan-image`。[导入端安装说明](https://github.com/wanghezhenwanghezhen/gamemaptool/tree/v0.8.0/packages/map-data-import#readme)

```sh
node packages/map-data-import/bin/map-data-import.js example --out sample
node packages/map-data-import/bin/map-data-import.js osm --input sample/block.osm --map-id demo --floor-height 3 --out source.json
node packages/map-data-import/bin/map-data-import.js intake --input source.json --out intake.json
```

**分析端**在交接文件所在目录执行。每次使用新的输出目录：

```sh
node packages/map-white-model/bin/map-white-model.js --input source.json --intake intake.json --out result
```

若两端使用自定义生产资料，可给两端命令加 `--production catalog/config.json`。只有快照时直接传 `--input`。已有独立审核字段时可用 `--claims` 代替 `--intake`。

## 输出、返修与 Agent

| 文件 | 可以查看的结果 |
|---|---|
| `scene.glb`、`plan.png`、`massing.png`、`preview.html` | 全图白模、平面、静态图及可旋转的离线预览。 |
| `roofElevation`、`streetConnectivity`、`functionalZones`、`occlusion` 的 PNG / JSON | 高程关系、沿街入口经路网的空间联通、功能分区和信息遮挡。JSON 同时保留数据缺项。 |
| `inventory.json`、`production.json`、`production-review.html` | 建筑共用事实、各阶段新增和继承的资料、权重、来源与审核意见。灰模细化和风格化在此交付制作单，文件状态标明哪些模型已实际生成。 |
| `manifest.json` | 输入快照哈希、地图修订、单位和各输出文件的校验值。 |

复算时可传 `--previous 上一版/production.json`，同时保留上一版输出目录内的模型文件。带上审核页导出的 `--decisions 意见.json` 后，可检查哪些意见仍对应当前内容。`--expected-revision` 支持指定预期快照修订。Agent 可启动 `map-white-model-mcp`，以 stdio 调用 `source_analysis`。

## 许可与来源

原创代码、文档和随包示例沿用 [Apache License 2.0](LICENSE)。本模块的首个独立版本从 [map-edit-assist v1.8.0](https://github.com/wanghezhenwanghezhen/map-edit-assist/tree/d0da17db41d26de55eb5781e70e6128656283ffe) 拆出，保留原有数据格式，重新组织命令、依赖和安装包。外部组件与输入资料按各自许可使用。[第三方说明](THIRD-PARTY-NOTICES.md)


### 已确认白模进入可编辑灰模

白模和单栋制作单使用同一组 assetId、instanceId、partId、surfaceId。按 production 配置的 surfaces 准确匹配对象、原槽或面索引，写入 role、materialIntent 和来源。地图条件写在地块范围，研究事实与设计方案分别保留。intake 和 production 的 injection 按地块、白模、灰模、着色、景观、装配、成图阶段读取。阶段已有的证据复用，新的缺口再走已授权取证流程。

在完成白模分析的目录执行 `map-white-model gray --source 单栋.glb --sheet production.json --entity 楼栋ID --out 新灰模目录`。Blender 可从 PATH 或 BLENDER_BIN 取得。输出 gray.blend、gray.glb、surfaces.json 和指纹清单。已有原生 .blend 可用带源指纹与真实选区的单栋制作单执行同一命令。重复调用会回读同一版本。新增部件首次登记，结构性拆并保留沿革并复核已有着色。

列举可重放的灰模几何参数和技术依据可运行 `map-white-model geometry-profiles`，返回 JSON。技术验证通过的候选，由使用者在对应建筑和机位下确认美术用途。

逐栋制作单可以接回下游候选。在 production 配置中为对应楼栋登记 stageResults.detail（灰模 manifest.json）和可选的 stageResults.style（三维着色会话的 three-shading/1 快照）。两项均含相对本配置的 file 与 sha256。用同一配置重新生成 intake 和新的分析目录。系统复核源模型、灰模母版及实际表面、指纹和保护区；收到资产后仍保留独立的审核决定。
