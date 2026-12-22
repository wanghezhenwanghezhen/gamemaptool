# 城市规划和白模

GameMapTool 主仓同时维护 [地图数据导入](../packages/map-data-import/README.md) 和 [白模分析](../packages/map-white-model/README.md)。常规快照使用 `openMap`。包含城市设计的快照依赖同一批生成的地块名单、规划、位置和制作单，使用 `openLocalCity`。

## 在主仓准备运行环境

在根目录用 Node.js 22.13+ 执行 `npm ci`，两个模块共用根目录的依赖与锁文件。渲染使用 `@resvg/resvg-js` 2.6.2 和同版平台组件。执行 OSM 解析、城市调查或规划时，给 Python 3.11+ 虚拟环境安装 [GIS 依赖](../packages/map-data-import/scripts/requirements.txt)，将 `MAP_IMPORT_PYTHON` 指向该环境中的解释器。

仅可信宿主可设置输入、输出路径、解释器、审核人和审批记录。以下示例在主仓根目录的 ES 模块中执行，使用含景观与道路的原始地图快照。每次使用新的输出目录。操作前保留原始文件和来源说明。需要解析时可先执行下列命令。

```sh
node packages/map-data-import/bin/map-data-import.js osm --input local.osm --city SAMPLE --map-id sample --landscape --floor-height 3 --out base.json
```

每层 3 米是示例估计值。使用项目认可的高度依据，记录缺项，并核查道路及水面。调查只产生决策模板。

```js
import {makeRoadView,surveyCity,planCity,openLocalCity} from './src/city-tools.mjs';

const input='base.json',roadView='roads.json';
await makeRoadView({input,out:roadView});
await surveyCity({input,roadView,out:'survey'});
```

结合调查和项目要求审查 `survey/brief.json` 的方向、地块、剧情、路线和保留项，将核对后的设计单另存为 `design.json`。据此生成配对并把返回的摘要、地图修订号和任务编号记录在宿主的可信存储中。

```js
const pair=await planCity({input,roadView,brief:'design.json',out:'layout'});
const city=await openLocalCity({
  directory:pair.out,output:'candidates',pairSha256:pair.pairSha256
});
const intake=await city.dispatch({stage:'intake',inputId:city.inputId});
```

`layout/` 中的 `city-pair.json` 固定了 `source.json`、`intake.json`、`planning.json`、`roster.json` 和 `locations.json`。接收已有交接时，从可信记录读取摘要，拒绝只由来件自报的摘要。主控应展示 `intake.result.entities`，让审核人对照本次任务、修订和配对摘要核对名单。直到收到对应的确认记录，再调用后续操作。

```js
async function buildAfterApproval(city,approval){
  if(approval?.accepted!==true||approval.pairSha256!==city.inputId)
    throw Error('本次名单尚未确认');
  city.approveRoster(approval.pairSha256);
  const receipt=await city.dispatch({stage:'white',inputId:city.inputId});
  return {receipt,bytes:await city.glb()};
}
```

生成结果仍需审核。白模任务会验证配对、场景摘要和构件身份，保留保护状态。设置 `previewOnly:true` 的会话只用于预览，不能在该会话中批准名单。独立兼容仓从本仓同步，源码更新在 GameMapTool 完成。

## 合成测试

配置 GIS 解释器后，运行 `node --test test/city-tools.test.mjs`。自动化用例在临时目录创建 36 个合成地块，按固定的测试设计选择 12 个对象，核对 35 个构件。它会验证缺失授权、跨修订混用以及白模变化被拒绝。未设置解释器时，测试报告明确跳过含 GIS 的部分。该样例的批准记录仅用于测试。
