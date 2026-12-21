# 地标分件与装配复核

本地宿主需安装锁定依赖、映射 three 与 three/addons/，并显式引入 src/landmark.mjs、src/surfaces.mjs。五个入口继续使用同一版 router。开箱演示只接普通刚性体。地标需要额外提供研究记录、分件模型、局部构件生成器和场地数据。本库不附带私有模型、推理权重或外部服务凭据。

1. 运行 openCity 导入和白模分析。保留修订、原始摘要和 white-identity 中单栋的全部成员。研究代理按需取得外观和构件资料。checkResearch 只核对记录是否指向同版对象与成员，事实附 sourceIds，设计推定另列，未实测尺寸保留缺项。没有来源的细节不能标为实测。
2. 由建模工具从白模范围重新制作带面集的母版。GLB 按米，Y 向上，地面 y=0，局部中心对地块中心。每个静态单材质网格的 extras 保留 entityId、parcelId、memberId、assetId、instanceId、partId、surfaceId、role、materialIntent。单独登记几何锁和受保护部件。宿主先计算实际 GLB SHA-256，再同制作单锁值比较。初设铺地保留边界、模数和来路。
3. validateBinding 核对成员覆盖与唯一性。createLandmark 只借用源几何和材质。landmarkRunner 给指定分件注册配方。几何与着色的权限由宿主独立给出，识别框不能授予权限。只处理局部坐标轴对齐、无已有 UV、封闭且可辨为长方体的灰模块。圆角半径按最短边 18% 限幅，复杂拓扑跳过。编辑后仍应核对空间关系、接触和面数。

~~~js
import {validateBinding} from './src/surfaces.mjs'
import {createLandmark, landmarkRunner} from './src/landmark.mjs'
import {partAddress} from './src/scene.mjs'

// 宿主提供已解析的 gltf、经验证的 pin 及允许编辑的 rows
validateBinding(rows, {revision, sha256: modelHash, sourceHash: measuredHash, parents})
const editor = createLandmark(gltf.scene, {modelHash, revision, parcelId, registrations: rows})
const runner = landmarkRunner({
  editor, rows, modelHash, revision, recipeId, // 由宿主计算配方摘要
  shape: key => trustedBevels.get(key),
  finish: key => trustedMaterials.get(key)
})
const target = partAddress(row)
const receipt = await runner.dispatch({inputId: runner.inputId, target, stage: 'geometry'})
// effect 为空表示未执行。着色传入与已注册材质一致的 color、roughness、metalness。
~~~

4. 新增构件用 attach，以父件地址和独立的 partId / surfaceId 登记，父件必须有 detail 权限。调用方持有新增网格、材质和纹理。新一轮着色需把新增件登记到独立的着色副本。无原始 UV 的不透明静态表面可用 metricUV 生成按米投影的副本。不得覆盖原始 UV 或套用于动画网格。保留旧版并回读导出件。reset 恢复既有引用并卸载附加件，调用方负责释放自己创建的资源。
5. placeOnMap 仅替换唯一匹配的地块，使用未挂接的两个根和宿主提供的同版修订。保留原件，undo 可解除。resolveApproach 只处理矩形种植带和矩形来路。生成后必须实际检查道路、门口和铺地，不允许以矩形不重叠代替三维复核。保护区冲突须退回。
6. 最终帧用 post 计划约束输入，再交给同一渲染宿主执行。保存相机矩阵、光照和实际通道。对同机位逐像素比对部件与深度，优先复核遮挡、缺材和轮廓。视觉模型给出复看区域，只有明确分件身份、绑定与写权限才能生成候选。个人审核与发布须单独记录。

示例服务已登记 /src/landmark.mjs 和 /src/surfaces.mjs。程序化调用须显式传入可信的成员和权限。默认演示保留原有流程，不自动对导入的 GLB 授权。

离线视觉复核可在 Node.js 端调用 tools/visual-frame.mjs 的 visualFrame(info, rgb, wire, registry)。输入包括同机位 PNG、zlib 压缩的 WebGL RGBA 读回和按原名称登记的部件表。info 须有 W、H、table、rgbSha256、wireSha256。RG 是大端 16 位拾取编号，BA 是大端 16 位深度，行从下到上。输出为 RGB24 编号和深度图，深度有效精度仍为 16 位。未登记对象输出背景编号，保留其遮挡深度。推理工具由宿主独立配置，本模块只转换缓冲。

运行 npm test 检查通用合同。模型生成、照片证据、着色配方、图像掩膜、场地二审和浏览器重载应由各项目独立验证。
