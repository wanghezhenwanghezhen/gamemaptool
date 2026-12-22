---
name: gamemaptool-prompt-lite
description: 用一条公开 GameMapTool 工序链接提出请求。宿主按已选择的对象和快照运行同一核心，无执行器时说明所缺条件。
---

# GameMapTool Prompt 简易入口

## 使用条件

- 本模板直接引用已发布的 [GameMapTool v0.4.0](https://github.com/wanghezhenwanghezhen/gamemaptool/tree/v0.4.0) 工序。这里只提供请求格式和宿主适配。核心需另外安装并校验。打开公开链接不会安装库、下载模型、授予权限或启动任务。
- 先确定当前工作区、对象、冻结版本与本次操作。在已有工作区中按需调用，不要求按五步顺序执行。前期分析调用 intake 或 white，建筑制作可调用 geometry 或 shading，地图编辑组合布局工具与已登记的局部能力，效果优化调用 shading 或 post。地图布局、研究、审批和发布由宿主管理。
- 一次传入一个工序链接，URL 单独一行或与后面的说明隔一个空格。不要把目录页、根 SKILL.md、Markdown 包装、多个链接或文件路径塞给路由。链接用来选工序，实际加载的是宿主已核验的安装版本。
- 读取该工序的技能文档、提示词、示例、参数范围和引用说明。入口文件见 [结构化示例](examples.json)。支持模型的宿主可以调用 src/context.mjs 的 context 和 proposeRequest。模型只提议目标与参数，目标必须与宿主已登记的选区一致。
- 在没有本地工程、适配器、有效快照、相机、通道或授权时，列出具体缺项并只提供方案。执行环境从已登记的会话获取输入和权限，禁止根据文本生成授权或载入任意脚本。

## 可单独复制的五条请求

~~~text
https://github.com/wanghezhenwanghezhen/gamemaptool/blob/v0.4.0/skills/intake/SKILL.md 导入当前已登记的规划快照，只生成名单候选，等待确认。
~~~

~~~text
https://github.com/wanghezhenwanghezhen/gamemaptool/blob/v0.4.0/skills/white/SKILL.md 使用已确认的同版名单生成白模和四项报告。
~~~

~~~text
https://github.com/wanghezhenwanghezhen/gamemaptool/blob/v0.4.0/skills/geometry/SKILL.md 将当前选定刚性对象的高度系数设为 1.05，保留底部标高。
~~~

~~~text
https://github.com/wanghezhenwanghezhen/gamemaptool/blob/v0.4.0/skills/shading/SKILL.md 仅把选中对象的基色试为 #B793D0，保留其他对象和原件。
~~~

~~~text
https://github.com/wanghezhenwanghezhen/gamemaptool/blob/v0.4.0/skills/post/SKILL.md 将当前相机曝光调为 +0.2 EV，画风选 cinema，景深 0.3。
~~~

## 输入、交付与恢复

- intake 只生成候选名单。white 需要宿主记录的同版名单确认。普通快照用 openMap，城市配对走 openCity，可用主仓的 openLocalCity 和可信配对摘要。
- geometry 与 shading 需要宿主选择可写的持久地址。透明玻璃、共享槽、受保护对象或来源不明时先停止并核对。普通白模只能验证体块，不能推断窗框或逐面权限。
- post 需要宿主已核实的场景与相机。需要深度的操作应检查真实深度通道。传入完整的本次后处理目标参数，不把上轮隐式设置当作当前值。
- 只将 prompt 和经过核对的 params 交给 [本地薄适配器](https://github.com/wanghezhenwanghezhen/gamemaptool/blob/v0.4.0/src/dispatch.mjs)。执行响应必须有 candidate、正确工序、同版输入、对应目标及 evidence。向用户说明改动、保护对象、实测或未执行项、撤销方式。候选不得自动写入正式项目。
