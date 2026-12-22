# 从已有规划生成单地块白模 · GameMapTool 0.6.0

适用 Node.js 22.13+、可执行本地命令的 Codex 工单。工作目录为本单根目录。遵守原平台文件约定、工单指令和授权边界。保留原始数据、地形、导出器及已有模型。无需全局安装。不得上传工单或把凭据写入文件、提示词和报告。外部资料仅用作参考。

## 1　读取场地并复核原要求

在独立工单目录执行 `node <GameMapTool>/packages/map-production-workflow/scripts/prepare.mjs`。程序从主仓两个模块取得工单脚本并按 [tools.json](tools.json) 校验，已有同名文件与锁不同就停止。离线导出的工作流也可加 `--from <已备齐两个脚本的目录>`。

运行 `node .map-tools/work-order.mjs --inspect --out review.json`。默认读取 `job.json` 与 `output/recipe.json`。没有快照但有提示文本和配方时，将本次非敏感设计要求保存为 brief.txt，所有导入命令加 `--input brief.txt`，所有白模命令加 `--job brief.txt`。此时只使用临时身份。不得编造邻接或原始 ID。

读原工单、参考和检查结果。对照原文补齐 review.json，保留 binding 和已识别约束。填写 actorType（agent 或 human）、actor、reason、manual（程序不能判断的事项数组）。requirements 可包含 count（楼栋数）、heightM（每栋到屋顶的总高度）、maxHeightM（总限高）、setbackM（整个方案四边恰好退距）、minSetbackM（每边至少退距）、separate（分体）、topConnected（所有楼栋顶层经桥连通）、entrance（地图方向）。距离单位为米。没有要求的字段不填。识别与工单矛盾时暂停确认，不能用改动设计反向改写要求。冻结本版 review.json，重排沿用它。

## 2　组织逐栋信息和方案

用本单及已核资料判断建筑类别、空间构成、设计取向。记录逐项依据。分类不确定时留空并汇总，不把地标身份泛化到配楼。城市特色和设计补充均可选。需要额外资料时先查绑定的资料库。仅在明确允许联网研究、具备相应凭据且地标仍有缺项时，按[取证与采纳](references/research.md)先建名单、再取证与复核。无授权则不调用付费 API。保留未解项。已知设计任务可直接进入下一步。

自行编写 design.json，按场地边界和道路安排体量。每栋可有若干主体，连桥单独列出。以下是字段示意，按本单填数值，不沿用示例方案。

```json
{"binding":{},"entrance":"south","buildings":[{"id":"A","name":"主楼"}],
 "members":[{"id":"A1","name":"主楼主体","kind":"body","buildingId":"A","rect":[1,1,4,5],"base":0,"height":6,"basis":"本次试排"}]}
```

完整复制本次 binding。rect 按最终地图朝向，从地块西北角起算，依次为向东、向南、宽、深。base 从陆面起算，height 为构件自身高度。primitive 默认为 box，也支持 cylinder。独立楼栋用不同且稳定的 buildingId。桥使用 `"kind":"bridge","connects":["A","B"]` 替换主体 kind 和 buildingId，须有独立 id、name、rect、base、height、basis。桥两端与矩形主体相对的面接触，顶层连桥顶标高与两端屋顶齐平。不得用空隙、点接触或穿入主体冒充连接。

分类写在每个 buildings 条目的 classification 中，字段为 category、space、design，取值见 --inspect 的 axes。classification.basis 用同名键记录依据。选词和词包见[分类规则](references/classification.md)。入口按最终地图朝向填写 north、east、south、west 或 none。

## 3　生成、验收、交还宿主

```sh
node .map-tools/work-order.mjs --strict --constraints review.json --design design.json --out source.json --sheets sheets.json
node .map-tools/work-order-model.mjs --strict --constraints review.json --input source.json --check
node .map-tools/work-order-model.mjs --strict --constraints review.json --input source.json
```

有前置名单与核验报告时给第一条命令追加 `--roster-source roster-source.json --intake reviewed.json`。若已有底模、旧输出、结构基准或为返修单，两次白模命令都加 `--out 新候选目录`，保留旧模型，按工单要求审阅合并。输入和输出均不覆盖。返修时用新文件名，读取反馈中的失败项，回到设计，不放宽约束。遇到相同失败且找不到新的可行修正时，列出冲突和待确认事项。

检查返回的 audit.tests、逐栋 sheets.json、manual 中的事项及工单中无法程序化的要求。候选写入 output/model.mjs 与仅含 entrance 的 output/manifest.json。保留宿主地形和旋转规则。只有当前任务已获准且运行于绑定生产助手、要求正式导出时，才执行原有 `node export.mjs`。检查实际 GLB、平台响应及对应地块。未绑定时止于候选。禁止把独立分析文件当作宿主入口清单。只报告真实完成状态、设计假设和未决事项。
