---
name: gamemap-geometry
description: 几何编辑。对一个明确授权的刚性部件做局部三轴缩放，固定本地底边高度和水平中心。适用于 GameMapTool 的 geometry 工序。
---

# 几何编辑

对一个明确授权的刚性部件做局部三轴缩放，固定本地底边高度和水平中心。

## 城市规划

规划体块 shell 默认保护。只允许对同版身份表中明确授权的 building 体块使用 massKeys，禁止推断精细构件。

拿到分件灰模后，按[地标接续流程](../../landmarks.md)校验上游成员，再使用 landmarkRunner 的独立分件配方。该入口支持限幅直角切边。装饰件由宿主提供几何和父件权限。下文的缩放参数只用于原 openScene。

## 执行

1. 检查宿主提供的输入和权限。静态内嵌 GLB，持久地块和成员标识、单材质活动槽、在宿主授权范围内的部件。
2. 阅读[本步提示词](prompt.md)和[结构化示例](example.json)。把示例标识替换为项目实际值。
3. 使用独立副本。宽、高、深为原件倍率，各 0.70 至 1.30。改后重查接地、邻接件、入口净宽及装配后的景观。此处没有自动开孔、倒角或碰撞求解。
4. 使用[统一入口](../../src/router.mjs)的 execute 或绑定到本步的 dispatch。无执行器则只给计划与缺项，不能报告运行成功。
5. 核对几何候选、原件引用、变换后本地包围盒和回退配方。报告具体变化、保护、缺口和恢复路径。结果保留为候选。

## 资料

- [references/massing.md](https://github.com/wanghezhenwanghezhen/map-production-workflow/blob/8db8010711805d90f320b6a25339461c65aae0eb/references/massing.md)
- [references/sheets.md](https://github.com/wanghezhenwanghezhen/map-production-workflow/blob/8db8010711805d90f320b6a25339461c65aae0eb/references/sheets.md)
- [调用及版本说明](../../README.md)
- [工序清单](manifest.json)
