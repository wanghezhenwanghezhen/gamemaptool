# 地图导入和白模专项测试

在 GameMapTool 仓库根目录执行。使用 Node.js 22.13 或更高版本。先在独立 Python 3.11+ 环境安装 [GIS 依赖](../packages/map-data-import/scripts/requirements.txt)，将 `MAP_IMPORT_PYTHON` 指向该环境的 Python 解释器。

~~~sh
npm ci --ignore-scripts
npm run sync
npm test
npm run test:maps
~~~

`npm test` 负责工作台和主仓接口。`npm run test:maps` 使用[专项测试入口](../tools/test-map-packages.mjs)，先核对模块锁，再分别运行两个包的 Node 与 Python 测试。缺少 GIS 环境会报错，不能将部分通过视为全量通过。测试读写合成数据、随包样例和临时目录。资料检索失败场景用本地模拟输入，不需要线上接口。灰模几何测试直接读取 Python 算法，不要求安装 Blender，也不包含 Blender 成图验收。

## [地图导入](../packages/map-data-import/test/)

| 文件 | 用例数 | 核对内容 |
|---|---:|---|
| `game.test.js` | 2 | 道路校订、玩法方案连通性及版本依赖 |
| `roads.test.js` | 6 | 级别、宽度、网格、路线筛选、独立预览、MCP、纯道路 OSM |
| `roster.test.js` | 3 | 需求约束、失败后恢复、按楼栋采纳资料 |
| `standalone.test.js` | 1 | OSM 与标定图片的独立命令行交接 |
| `work-order.test.js` | 4 | 高度依据、全局坐标、幂等、过期拒绝和纯文本工单 |
| `infill.py` | 1 | 补楼提案的旋转、间距、人工决定及冲突拦截 |
| `road_gis.py` | 2 | 道路分层投影和标定图例 |
| `source-import.py` | 2 | XML 与 PBF 一致性、缺失高度、孔洞及未匹配标注 |
| `city-identity.test.js` | 1 | 重排和拆分后的身份、保护及重复键 |
| `city.test.js` | 1 | 城市调查、规划要求、重复生成与错误输入 |

## [白模分析](../packages/map-white-model/test/)

| 文件 | 用例数 | 核对内容 |
|---|---:|---|
| `constraints.test.js` | 12 | 连桥、楼栋、退距、限高、入口、重叠及过期审核 |
| `roads.test.js` | 1 | 展示宽度与实际可通行几何独立 |
| `standalone.test.js` | 1 | 随包快照渲染与过期名单拦截 |
| `work-order.test.js` | 8 | 四方向、地形避让、输入变更、旧模型和返修保护 |
| `city-identity.test.js` | 2 | 作者键与拆分后 GLB 地块身份 |
| `city.test.js` | 1 | 城市图、场地、事件、入口及版本一致性 |
| `gray-geometry.test.js` | 2 | 三种旧配方、参数目录和拼写错误拒绝 |
| `gray_geometry.py` | 3 | 自动选型、面绕序、拓扑、外接尺寸、三角面预算及错误参数 |

迁入时共 18 份文件、53 个用例，其中 Node 45 项、Python 8 项。维护用例时须同步复核表格与模块锁。`infill.py` 不含直接运行入口，`source-import.py` 含连字符，统一入口使用显式模块名运行以免常规发现遗漏。
