---
name: gamemap-white
description: 白模分析。为已确认名单构造白模，计算屋顶高程、临街通达、功能分区和可见遮挡。适用于 GameMapTool 的 white 工序。
---

# 白模分析

为已确认名单构造白模，计算屋顶高程、临街通达、功能分区和可见遮挡。

## 城市规划

城市模式调用宿主固定的配对白模程序。保留 city-checks、white-identity、清单与待审状态。缺任一项立即停止。

地标分流后，使用[地标接续流程](../../landmarks.md)核对地块、分段和补录依据。不得用体量模板代替已分件的语义灰模。研究、可编辑母版和首次铺地设计均须有独立来源。

## 执行

1. 检查宿主提供的输入和权限。相同字节的地图快照和经宿主确认的 intake 摘要。
2. 阅读[本步提示词](prompt.md)和[结构化示例](example.json)。把示例标识替换为项目实际值。
3. 只在名单摘要匹配时运行。缺项计数大于零要显示出来。白模中没有的窗框不得推断为可改表面。
4. 使用[统一入口](../../src/router.mjs)的 execute 或绑定到本步的 dispatch。先由宿主按当前名单调用 approveRoster。无执行器则只给计划与缺项，不能报告运行成功。
5. 核对scene.glb、平面与轴测图、四项分析、缺项和版本清单。报告具体变化、保护、缺口和恢复路径。结果保留为候选。

## 资料

- [references/classification.md](https://github.com/wanghezhenwanghezhen/map-production-workflow/blob/8db8010711805d90f320b6a25339461c65aae0eb/references/classification.md)
- [references/massing.md](https://github.com/wanghezhenwanghezhen/map-production-workflow/blob/8db8010711805d90f320b6a25339461c65aae0eb/references/massing.md)
- [调用及版本说明](../../README.md)
- [工序清单](manifest.json)
