# 从 GameMapTool 导出兼容包

GameMapTool 是唯一维护源。旧仓库只接收经过审核的兼容副本。工具离线工作，只负责创建本地文件和核对内容，不连接 Git、上传、发布、修改旧仓或删除文件。

## 生成清单

在 GameMapTool 根目录执行以下命令，使用 Node.js 22.13 或更高版本。

```sh
node tools/export-packages.mjs
```

默认位置为 `runs/export-<UUID>/`。指定目录可用 `node tools/export-packages.mjs --out runs/review-01`。目录必须不存在，重复执行请换名。仓内只写入 `runs/`，仓外可选已有本地父目录下的新目录。不要指向旧仓库、网络共享或符号链接。只有默认的 `runs/` 父目录可以自动创建。

成功时终端输出清单位置、清单 SHA-256 和导出文件总数。先核对命令退出码和 `manifest.json` 摘要。遇到源文件变化、摘要不符或目录冲突时应停止同步。保留不完整目录供检查，修复后重新导出。

## 下游范围

| 主仓来源 | 导出目录与下游路径 | 范围 |
|---|---|---|
| `packages/map-data-import/` | `map-data-import/` | 整包 |
| `packages/map-white-model/` | `map-white-model/` | 整包 |
| `packages/map-production-workflow/` | `map-production-workflow/` | 整包 |
| `packages/prompt-lite/` 与 `src/dispatch.mjs` | `gamemaptool-prompt-lite/` | 整包 |
| `studio/` | `three-env-art-studio/web/src/` | 仅七个脚本 |

整包 `full-package` 只包含本轮分发文件。三个地图包使用 `modules.lock.json` 列出的路径和摘要，忽略未登记的本机文件。增量 `overlay` 仅允许逐项检查和更新清单所列的七个脚本，保留下游其余内容。Studio 的 `lock.json` 仅用于核对，连同主仓说明一起留在主仓。

Lite 保留十个源文件。工具按 `core.lock.json` 核验宿主文件，将唯一的 `src/dispatch.mjs` 复制到导出包根目录，把两个验证脚本的引用改为 `./dispatch.mjs` 并生成 `SHA256SUMS.txt`。勿将这两个生成文件拷回主仓 Lite 目录。

## 手工同步

1. 固定主仓提交和下游当前提交，确认唯一操作人、目标仓库与本次范围。如决定停用某个旧仓，跳过该目标。停用与删除需另行决定。
2. 检查 `manifest.json` 的 `source`。其中记录主仓版本、模块锁摘要和每份输入的 SHA-256。`source.sha256` 是将按路径排序的 `source.files` 以紧凑 JSON 编码后计算的 SHA-256。它标识导出输入。提交号另从本次主仓版本记录核对。
3. 按 `targets[].repository` 和 `mode` 逐一比对。每项 `output` 相对于导出目录，`path` 相对于下游仓库，`source` 相对于主仓。比对 `sourceSha256` 与最终 `sha256`，核对变换和新增文件。生成的校验清单没有单一源文件。
4. 在隔离副本复核差异和许可。只处理本次获准的清单路径。遇到下游独有修改或版本漂移时暂停该目标，回主仓解决需求后重新导出。保留所有未列出的文件，禁止整仓镜像或反向同步。
5. 在候选副本核对文件摘要、运行相应测试，两个城市包一起验证。Lite 配对同一版主仓。记录基准提交、清单摘要、差异与测试结果。推送或发布按目标另行授权，完成后回读目标版本。

单测可用 `node --test test/export-packages.test.mjs`。测试只使用 `runs/` 下新建的小型样例。
