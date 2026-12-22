# 资料路由与联网取证

资料不足、身份含混或需要确认设计证据时才走此分支。商店查店铺档案与同构原型，装饰建筑查模块与排列规则，居民区查住宅资料，公共景观查场地任务和预制。按楼栋 ID、版本和摘要核对资源，缺库或冲突时报告。只有已明确身份的地标使用分阶段联网取证。无需联网时直接按原工单做有依据的候选。

完整导入命令来自[包内导入模块](../../map-data-import)，以 `node <GameMapTool>/packages/map-data-import/bin/map-data-import.js` 代替下方 map-data-import。取证使用 curl、执行端已授权配置的中转及 GPTSAPI_API_KEY 环境变量。不得打印凭据。只有在允许将选定对象的公开名称和问题发送给该服务且允许调用付费接口时才执行 research。不要把内部地名、原图、工作目录、账号或整张工单发送给它。

1. 创建 roster.json，含当前 binding、可选 city、buildings 数组。每行有 id、name、memberId、classification（含逐轴 basis）及可选 use。此时不需体量和坐标。保留 ID 到最终方案。
2. 运行以下命令。替换 B、M 为该楼和主体构件 ID。可给 intake 追加对应当前修订的 --production 文件。先读 initial.json 的 route、gaps、conflicts。缺少授权时止于本地资料，不发请求。

```sh
node .map-tools/work-order.mjs --roster roster.json --constraints review.json --strict --out roster-source.json
map-data-import intake --input roster-source.json --out initial.json
map-data-import research --input roster-source.json --report initial.json --parcel B --member M --stage white --session session.json
```

按阶段选择 parcel、white、detail、style，共用同楼同构件会话。只查该阶段未解且无冲突的问题。上一轮有结果时先核对原网页，避免重复请求。HTTP 504 仅重试当前轮，使用高、高、中推理。不得把示例当作实际模型返回。

3. 依据 session.json 形成 citations.json。填 revision、parcelId（此处为楼栋 ID）、memberId、reviewer 和 claims 数组。每项写 round（从 1 起）、supportIndex、chunkIndex（从 0 起）、url、field、value、unit、quote、interpretation、scope 和 scopeKind。单体事实用 member，区域信息用 shared-context。仅确指整栋的事实将 scope 填为 whole-building。来源必须是该轮引用的 HTTPS 原网页，核对原文和上下文。按原始站点分批执行。

```sh
map-data-import evidence --input roster-source.json --parcel B --member M --session session.json --claims citations.json --source-host example.org --out evidence.json
map-data-import intake --input roster-source.json --evidence evidence.json --review acceptance.json --out reviewed.json
```

4. 第二条命令前针对 evidence.json 生成 acceptance.json，填写 revision、evidenceSha256（文件原字节 SHA-256）、entityId、memberId、actorType（human 或 agent）、actor、reason、accept（仅选 facts 的零基索引）。contextFacts 不能提升为楼栋事实。需要人工确认的冲突必须等真实决定，不能伪造审核人。继续采纳另一份资料时，将上一次 reviewed.json 的 claims 对象单独保存为 accepted.json，再加 --claims accepted.json。逐轮核对冲突。

5. 根据已采纳事实设计。最终导入追加 --roster-source roster-source.json --intake reviewed.json。保留名单中的楼栋 ID、名称与 memberId。设计高度和核实的实物高度分栏，差异写入理由。没有核验资料时不得将检索摘要当成已核事实。
