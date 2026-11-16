# v3 动作组装工具

此工具准备 v3 动作文件与运行包结构。当前尚未提供真实 v3 Editor 导出，本说明不代表 v3 模型或运行检查通过。

`assemble-runtime-v3.py` 使用 Python 3.10+ 标准库，复用现有组装器的资源引用、ZIP 与原始字节检查。原组装器仅增加可选的动作定义输入边界，旧 CLI 和默认 v1/v2 方案不变。

## 输入与参数白名单

先在 Cubism Editor 完成绑定，并真实导出 `.model3.json`、MOC3 和贴图。物理设置由 Editor 导出并通过模型设置引用，工具只保留该资源，不会生成或模拟物理绑定。

再准备 JSON 数组白名单，只填写已经通过实际绑定检查的参数。例子只展示文件格式，不证明任何参数已经绑定：

```json
[
  "ParamAngleX",
  "ParamAngleY",
  "ParamAngleZ",
  "ParamEyeLOpen",
  "ParamEyeROpen",
  "ParamEyeBallX",
  "ParamEyeBallY",
  "ParamBrowLY",
  "ParamBrowRY",
  "ParamBrowLAngle",
  "ParamBrowRAngle",
  "ParamMouthOpenY",
  "ParamMouthForm",
  "ParamBodyAngleX",
  "ParamBodyAngleY",
  "ParamBodyAngleZ",
  "ParamBreath",
  "ParamHairFront",
  "ParamHairSide",
  "ParamHairBack",
  "ParamCapeBack"
]
```

工具不会根据模型默认参数表判断是否完成绑定。它拒绝未知、重复、空白名单，以及只有实时或物理参数的白名单。

## 参数所有权

| 参数 | 驱动 |
| --- | --- |
| `ParamAngleX/Y/Z` | 小幅头部待机、哈欠和轻微点头 |
| `ParamBodyAngleX/Y/Z` | 小幅身体待机与动作姿态 |
| `ParamEyeLOpen/ROpen`、`ParamMouthOpenY` | 普通眨眼、哈欠与轻微招呼 |
| `ParamBrowLY/RY`、`ParamBrowLAngle/RAngle`、`ParamMouthForm` | 低幅度表情变化 |
| `ParamBreath` | 呼吸与单次动作中的轻微吸气 |
| `ParamEyeBallX/Y` | 留给实时鼠标驱动，动作始终不写入 |
| `ParamHairFront/Side/Back`、`ParamCapeBack` | 留给物理输出，动作始终不写入 |

动作只保留白名单中的可驱动参数，不加入新手臂参数。曲线的参数幅度不是模型转动角度，最终外观仍需浏览器与实际应用检查。

## 动作内容

- `Idle`：48 秒循环，延续四秒呼吸、内置普通眨眼与第 35 秒哈欠。头部参数不超过 ±3，身体参数不超过 ±1.5。
- `Yawn`：5.2 秒非循环哈欠，带轻微头身姿态与眉嘴变化，4.8 秒提前恢复静息值。
- `Greeting`：4.2 秒非循环轻微点头与表情变化，3.8 秒提前恢复静息值，不包含挥手。

静息值为眼开闭 1、其余动作参数 0。两个单次动作的末尾平台覆盖 0.3 秒淡出，避免动作结束后留下姿态或微张嘴值。

v3 的普通眨眼写入 Idle 动作。日常使用开启眨眼并选择“自动”模式，空闲动作选择 `Idle`。空闲动画选择器会重复播放所选动作，因此 `Yawn` 和 `Greeting` 不作为日常循环待机。

## 组装

以下命令仅为路径示例。输入必须是真实 Editor 导出，三个输出路径必须尚不存在：

```powershell
python assets/sylvanas-live2d/tools/assemble-runtime-v3.py `
  --model "PATH/TO/REAL-EDITOR-EXPORT/sylvanas-chibi-v3.model3.json" `
  --parameters "PATH/TO/verified-parameters.json" `
  --output-dir "PATH/TO/NEW-RUNTIME" `
  --zip "PATH/TO/NEW-MODEL.live2d.zip" `
  --report "PATH/TO/NEW-ASSEMBLY-REPORT.json"
```

组装成功输出 `PACKAGED`，不表示 MOC 绑定或运行效果通过。报告记录明确参数白名单、动作实际写入参数、被排除的实时/物理参数和原始资源哈希。

旧 v1/v2 产物和历史报告不会被此工具修改。已核对的 v2 组装、Core 与浏览器报告没有记录组装器源文件哈希，因此新增调用边界不改变这些历史报告的来源哈希。

## 回归检查

```powershell
python assets/sylvanas-live2d/tools/test-assemble-runtime.py
python assets/sylvanas-live2d/tools/test-assemble-runtime-v3.py
```

检查使用真实 v1/v2 Editor 导出验证资源保持、旧版本 ZIP 字节、白名单、尾部归位及曲线所有权。临时 v3 动作封装只用于工具检查，不能证明尚未提供的 v3 模型完成绑定。

真实 v3 导出生成后，还需使用 Core 检查各白名单参数的可见效果，并检查动作、鼠标与物理组合的实际渲染。
