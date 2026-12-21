---
name: gamemap-shading
description: 着色。在允许的表面上修改固有色、粗糙度或金属度，保留原始 UV、贴图与其他材质。适用于 GameMapTool 的 shading 工序。
---

# 着色

在允许的表面上修改固有色、粗糙度或金属度，保留原始 UV、贴图与其他材质。

## 城市规划

城市白模的 shell 只允许在明确授权的体块上预演材质。逐面交付须另有语义灰模和对应表面表。

分件模式使用[地标接续流程](../../landmarks.md)。消费已核准的材质配方，基色用 sRGB，粗糙度和法线按数据通道读取。几何版与彩模必须同机位比较 ID、深度和保护面，重新加载导出的 GLB。

## 执行

1. 检查宿主提供的输入和权限。已核准的静态单材质部件。显式指定目标，不能仅凭检测框或建筑名称选面。
2. 阅读[本步提示词](prompt.md)和[结构化示例](example.json)。把示例标识替换为项目实际值。
3. 仅传要调整的字段。色值 #RRGGBB，粗糙度和金属度 0 到 1。保护玻璃和其他部件。检查共享材质是否已分开，区分玻璃透射与玻璃自身改色。
4. 使用[统一入口](../../src/router.mjs)的 execute 或绑定到本步的 dispatch。无执行器则只给计划与缺项，不能报告运行成功。
5. 核对目标材质副本、sRGB 十六进制颜色、粗糙度和金属度读回及回退配方。报告具体变化、保护、缺口和恢复路径。结果保留为候选。

## 资料

- [references/sheets.md](https://github.com/wanghezhenwanghezhen/map-production-workflow/blob/8db8010711805d90f320b6a25339461c65aae0eb/references/sheets.md)
- [references/review.md](https://github.com/wanghezhenwanghezhen/map-production-workflow/blob/8db8010711805d90f320b6a25339461c65aae0eb/references/review.md)
- [调用及版本说明](../../README.md)
- [工序清单](manifest.json)
