---
name: gamemap-post
description: 后处理。对 Three.js 已装配场景做一次全屏画风与光学调节，读取同机位结果。适用于 GameMapTool 的 post 工序。
---

# 后处理

对 Three.js 已装配场景做一次全屏画风与光学调节，读取同机位结果。

## 城市规划

配对地图保留原修订和上游审阅状态，后处理不能把预览转为已审核地图。

地标先装回同版地图，执行[景观复核](../../landmarks.md)。再次实测来路、承托、接地和遮挡。核实无未解决的入口冲突，再查看整图与局部同机位前后帧。绘制次数、实际通道及版本随帧记录。

## 执行

1. 检查宿主提供的输入和权限。场景、相机、WebGL 渲染器，深度效果另需可采样深度。生产图须先完成景观二审。
2. 阅读[本步提示词](prompt.md)和[结构化示例](example.json)。把示例标识替换为项目实际值。
3. 不修改材质或几何。不得重复曝光与显示转换。使用 src/router.mjs 的 parameters 和 styles 查询范围。像素对照时固定相机、尺寸、帧时与上游版本。
4. 使用[统一入口](../../src/router.mjs)的 execute 或绑定到本步的 dispatch。无执行器则只给计划与缺项，不能报告运行成功。
5. 核对当前通道、参数、画布和可回读的后处理配方。报告具体变化、保护、缺口和恢复路径。结果保留为候选。

## 资料

- [references/review.md](https://github.com/wanghezhenwanghezhen/map-production-workflow/blob/8db8010711805d90f320b6a25339461c65aae0eb/references/review.md)
- [references/order.md](https://github.com/wanghezhenwanghezhen/map-production-workflow/blob/8db8010711805d90f320b6a25339461c65aae0eb/references/order.md)
- [调用及版本说明](../../README.md)
- [工序清单](manifest.json)
