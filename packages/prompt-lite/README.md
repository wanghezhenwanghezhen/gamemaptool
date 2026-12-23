# GameMapTool Prompt Lite

[主仓](https://github.com/wanghezhenwanghezhen/gamemaptool/tree/v0.8.1) 提供已固定的执行器和唯一的 dispatch 实现。用 [五条示例](examples.json) 中的一条作为提示，按 [使用说明](SKILL.md) 绑定宿主。链接用于选择已安装的工序，不会通过提示词下载或执行远程代码。缺少宿主、地图、选区或权限时只做规划。

在主仓完成 npm ci 后运行 `npm run test:lite`。也可在独立空目录运行 `node <本目录>/verify.mjs <主仓路径> [playwright-core目录]`。最后一个参数启用 Edge 浏览器验证。结果写入当前目录的独立 prompt-check 文件夹。核心文件需与 core.lock.json 完全匹配。`npm run export:packages` 生成兼容的独立目录，带适配器与 SHA256SUMS.txt。
