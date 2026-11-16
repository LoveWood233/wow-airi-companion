# v3 图层注册检查

本页直接叠放原始 PNG，检查拆层素材的位置、尺寸和遮挡关系。它不包含 Live2D 绑定或模型。

在仓库根目录启动只读本地服务：

```powershell
python -m http.server 8766 --bind 127.0.0.1
```

打开 `http://127.0.0.1:8766/assets/sylvanas-live2d/source/v3/registration/index.html`。

- 点击图层名称，输入画布 X/Y。数值为 PSD 图层原点。
- 模型缩放、水平镜像仅影响 DOM 预览。它们需在 Cubism 中应用到网格。
- 预览变换中心使用源图 Alpha ≥16 边界中心。
- 开关参考原画覆盖，检查各部件与原始概念的位置关系。
- 导出 JSON 会下载注册草稿，不会写回文件或改动 PNG。
- 载入 JSON 使用浏览器文件输入，可继续调整已导出的草稿。

`pack-psd-v3.py` 只执行原点放置，不执行 `model_transform`。包含非单位缩放或镜像的草稿仍需 Cubism 调整。

## 素材尺寸和透明边界

```powershell
python assets/sylvanas-live2d/source/v3/registration/inspect-layers.py --refresh-layout
```

脚本只读 PNG，写入 `alpha-bounds.json`。它记录原始尺寸、源文件哈希和 Alpha ≥1/16/128 的边界。

`--refresh-layout` 将新增 PNG 添加到清单，并保留已有原点、模型变换和说明。它不会删除清单里的旧项目。

## 真实浏览器检查

以下命令使用本地已有的 Playwright 与 Chromium，不安装或下载依赖：

```powershell
node assets/sylvanas-live2d/source/v3/registration/validate-registration.mjs `
  (Get-Location).Path `
  $env:LIVE2D_VALIDATION_NODE_MODULES `
  $env:LIVE2D_CHROMIUM_EXECUTABLE `
  '<截图和报告输出目录>'
```

检查覆盖原始图像尺寸、可见性、原画覆盖、平移、模型缩放/镜像，以及真实 JSON 下载和文件输入回读。

截图来自实际浏览器页面，没有用图像处理库拼合。PNG 哈希在检查前后必须一致。

当前清单仍是初始注册草稿。所有标记问题需要逐项解决，检查页不能作为模型制作完成的证据。
