---
name: gamemap-intake
description: 地图数据导入。从 OSM、已校准底图或已有的 source/1 接收地块、路网和名单。适用于 GameMapTool 的 intake 工序。
---

# 地图数据导入

从 OSM、已校准底图或已有的 source/1 接收地块、路网和名单。

## 城市规划

城市规划走 openCity。宿主提供配对摘要与五份同修订文件，保留原制作单、名单、规划和位置，禁止重新推导。

地标保留外部身份、名单与入口朝向。在[地标接续流程](../../landmarks.md)中，研究补录单独引用输入摘要，事实、推定和缺项分别记录。

## 执行

1. 检查宿主提供的输入和权限。地图单位、地块 ID、来源、版本和可核实的事实。原始地图先由 sourceFromMap 生成 source/1。
2. 阅读[本步提示词](prompt.md)和[结构化示例](example.json)。把示例标识替换为项目实际值。
3. 登记推定值来源，列出未确认的名称与方位，不把缺项补成事实。
4. 使用[统一入口](../../src/router.mjs)的 execute 或绑定到本步的 dispatch。无执行器则只给计划与缺项，不能报告运行成功。
5. 核对intake.json 与 inputSha256、建筑数量、来源记录。报告具体变化、保护、缺口和恢复路径。结果保留为候选。

## 资料

- [references/order.md](https://github.com/wanghezhenwanghezhen/map-production-workflow/blob/8db8010711805d90f320b6a25339461c65aae0eb/references/order.md)
- [references/research.md](https://github.com/wanghezhenwanghezhen/map-production-workflow/blob/8db8010711805d90f320b6a25339461c65aae0eb/references/research.md)
- [调用及版本说明](../../README.md)
- [工序清单](manifest.json)
