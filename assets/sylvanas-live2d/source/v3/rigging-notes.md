# v3 绑定接续记录

29 层 PSD 已导入真实 [v3 CMO3](sylvanas-layers-v3.cmo3)。静态网格、自动变形器、面部 XY 与基础视线关键形已制作，尚未完成眨眼、口型、物理及最新动作导出验证。当前不能作为完成的 v3 运行包使用。

## 本地编辑器

- 编辑器为 5.3.04。每次输入前重新核对当前进程、主窗口、前台、焦点与矩形，不沿用旧 PID、HWND 或弹窗状态。
- 当前制作目标为本目录 `sylvanas-layers-v3.cmo3`，不是先前的 `v3-rig-probe.cmo3` 能力检查副本。
- JAB 工具为 `D:/CodexData/visualizations/2026/10/28/01a180d2-2bfb-70d3-802b-10423a349d51/cubism-access-bridge-server.py`。服务与焦点状态以本次实际检查为准。
- 原始 PNG、PSD 及 PSD 打包工具未因 Editor 网格与绑定操作而改写。v1/v2 源工程与运行包未修改。

## 已完成的编辑器工作

- 全部图层已生成网格。`LipUpper`、`LipLower` 的自动网格曾缺失；重置四角、将网格局部化并四等份后，两层各有 9 个顶点、24 个索引。
- `IrisL` 的剪贴 ID 指向 `EyeWhiteL`，`IrisR` 指向 `EyeWhiteR`。L/R 均表示角色自身左右。
- 项目外 `D:/CodexData/visualizations/2026/11/04/sylvanas-v3/static-runtime-check/` 保存了真实 SDK 5.0 静态诊断导出。Core 检查确认 29 个绘制对象有效。
- 已执行真实自动生成变形器，并人工修正 `UpperArmL → 左臂`、`LegL → 下身`、`EarL → 左耳` 的归属。
- 面部动作生成器直接使用已有的相应 warp。角度 X 和角度 Y 分别以移动级别 4、变形级别 4 生成，并已生成四角关键形。
- `IrisL`、`IrisR` 网格绑定 `ParamEyeBallX[-1, 0, 1]`。在 104.3% 显示倍率下，水平极值为约 ±12 屏幕像素，约合 ±11.5 源像素。
- 两个虹膜 warp 绑定 `ParamEyeBallY[-1, 0, 1]`。垂直极值为约 ±8 屏幕像素，负值向下、正值向上。

静态诊断检查发生在上述后续动作绑定之前，不能用它证明最新面部和视线关键形已经通过运行验证。这些关键形尚未完成导出、Core 参数效果或真实浏览器组合检查。

## 后续建模顺序

1. 保持面部 XY warp 独立，不再次叠加生成面部变形器。
2. 以独立眼白、上睫毛、下眼线制作自然闭眼，虹膜视线 warp 与眼白闭眼 warp 保持平级。
3. 检查虹膜同侧剪贴、闭眼与视线组合，随后制作独立眉毛表情。
4. 打开 MouthInner 的部件可见性，制作零态透明与开口形状。上下唇只是轮廓线，不能当作皮肤遮挡层。
5. 制作头部 Z、身体旋转和呼吸，再为发束及披风生成摆动关键形与物理组。
6. 导出最新模型，完成实际参数与动作验证后再打包。

自动面部生成只支持标准 `-30、0、30` 键。视觉转头减幅通过移动级别与变形级别控制，不能只把参数范围改为 ±15。

自动变形器候选名：面部曲面、嘴部曲面、左/右眼曲面、左/右眼珠曲面、左/右眉毛曲面。不要误选面部旋转或眉毛位置/角度旋转器。

静态统一缩放入口为“建模 → 形状编辑 → 放大缩小指定倍率”。该弹窗只有统一百分比，独立横纵比例需包围框或 warp。

平移网格全部顶点时，使用顶点信息右侧的移动量 X/Y。左侧绝对坐标会将多选顶点压到同一点。

## 眼部模板候选

已准备官方 [Epsilon 样本](https://www.live2d.com/en/learn/sample/epsilon/)，尚未用于 v3。

- 下载地址：`https://cubism.live2d.com/sample-data/bin/epsilon/epsilon_ja.zip`。
- ZIP SHA-256：`a2e4d747bb0fca4f5920637ac8acc350b08c46e3275344a273cb9c37d405f9e1`。
- Free 源工程：`D:/CodexData/visualizations/2026/11/04/sylvanas-v3/template-reference/extracted/epsilon_free/Epsilon_free_t02.cmo3`。
- 来源和当前许可审查：同级 `template-reference/reference-review.json`。

Free 贴图已目视确认包含独立虹膜、眼白、上下眼线与额外肤色眼睑。其闭眼依赖额外遮盖结构，不直接对应 v3 的四层眼。当前采用自有眼层手工闭合与眼白剪贴，不套用该模板。

实际使用后，必须记录 Live2D 来源、作者、[素材协议](https://www.live2d.com/eula/live2d-free-material-license-agreement_en.html)和[现行署名要求](https://www.live2d.com/eula/live2d-sample-model-terms_en.html)。当前没有将第三方模型放入仓库。

Epsilon 使用旧参数 ID。需在真实编辑器中转换 `PARAM_EYE_L_OPEN`、`PARAM_EYE_R_OPEN`、`PARAM_EYE_BALL_X/Y` 等，再对应 wow-companion 的标准 ID。

## 验收目标

必须实际检查默认形状、头部九方向、闭眼与视线组合、眉毛、嘴开闭、身体极值、发束与披风摆动。

需要真实 Cubism 导出的 MOC3、纹理、物理文件与源工程，再用 Core 和真实浏览器验证。图层名称、空参数和静态截图不能代替绑定结果。
