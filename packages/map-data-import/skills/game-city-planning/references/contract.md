# 命令与文件契约 · 1.4.0-rc.2

需要两个配套工具、Node 22.13+ 和导入工具的 GIS 环境。工具随包附带本 Skill，可将本目录放入 Codex 的 skills 目录。路径改为当前项目路径。每次选择全新输出目录。

~~~sh
map-data-import osm --input city.osm.pbf --city CITY --map-id my-city --landscape --floor-height 3 --draft-height 6 --out base.json
map-data-import road-view --input base.json --out roads.json
map-data-import city-survey --input base.json --road-view roads.json --out survey
# 从 survey/brief.json 复制出 design.json，结合 survey/survey.json 做城市设计决策
map-data-import city-plan --input base.json --road-view roads.json --brief design.json --out layout
map-white-model --input layout/source.json --intake layout/intake.json --out preview
~~~

示例层高和缺高草模值以米计，仅在项目接受时沿用。原始快照必须启用 --landscape。部分 OSM 只有建筑、没有可用道路，需补充范围。若规模超过导入能力可先做城市范围裁剪。

## design.json

- 保留模板的 schema、revision、inputSha256 和 roadsSha256，分别绑定版本、原始快照与道路视图。变更道路审核后重做 survey。
- title、author、reason 填写地图名、决策者、城市结构选择依据。结构 structure 取 north-south、east-west、districts 或 coastal。前两种至少两站，后两种可不设剧情。
- story 按剧情顺序列建筑 ID。highlights 指补充地标，markets 指重点商店。exclude 为不纳入的建筑。四组 ID 不能重复，必须来自当前快照。crossings 仅接受同一道路视图中标注桥梁的道路 ID。允许桥位不代表一定使用。
- forms 为可选字典，用建筑 ID 指定草模原型。可用公共组团、站房双翼、台阶柱廊、圆形层台、椭圆穹顶、门楼台基、重檐台基、退台商厦、院落、沿街店面。仅影响体块，不代替入选决策。桥位从 survey 的 bridgeWays 选择。
- quotas 按名片、商店、居住、服务给预算，各 0 至 300，合计 1 至 400。剧情与补充地标合计不能超过名片数，重点店不超过商店数。
- grid 两个整数，90 至 400 且为 5 的倍数。metersPerCell 为 0.25 至 100。一步占 5 格，真实宽度另存。spacing 取整数 5 至 14，maxGap 为 2 至 20 步。eventsPerKind 为 0 至 60，seed 为无符号 32 位整数。距离为道路格步数，并非骰子结算。
- 已有工具 game-map 的旧 brief 不兼容。新单仅用于 city-plan。规则默认稿可先试跑，归属 rules，不视为人工批准。

## 回读

layout/source.json 和 layout/intake.json 成对交接，保留 planning.json、locations.json、roster.json。白模输出自动多出 city-checks.json，记录同修订的入口、街道、剧情、事件、到店距离与未满足项。白模不重复判道路等级或重画主路。旧五套模板继续走原 game-map 和 compare。
