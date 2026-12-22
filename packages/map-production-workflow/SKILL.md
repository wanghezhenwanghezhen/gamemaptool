---
name: map-production-workflow
description: 从已有地图规划和单地块白模工单组织逐栋资料、设计体量、核验退距和连桥，并交付 Three.js 模块及入口清单。用于平台白模新建、候选返修和离线复验。
---

# 地图白模制作

先阅读 [工单执行说明](CODEX.md)。保留原任务的目标、权限和地块身份。工作目录是当前工单根目录。可在该目录运行 `node <本技能目录>/scripts/prepare.mjs` 取得 [锁定的脚本](tools.json)，也可加 `--from <已有脚本目录>` 离线校验。它只准备脚本。

- 先读[平台输入](references/order.md)，划清规划约束、设计偏好与旧模型保护范围。
- 按[建筑判定](references/classification.md)逐栋确认三轴和可选标签，缺项按[取证与采纳](references/research.md)分流。无取证授权时保留待核项。
- 按[制作单](references/sheets.md)绑定地块、楼栋、主体和连接构件。按[体量设计](references/massing.md)试排并执行程序检查。
- 按[验收与返修](references/review.md)复核输出。分别报告已设计、检查通过、生成候选、实际导出、平台确认。没有平台回执时不要宣称入库。
