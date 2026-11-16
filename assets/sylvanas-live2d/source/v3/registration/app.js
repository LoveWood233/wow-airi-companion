const byId = id => document.getElementById(id)
const manifestUrl = new URL('draft-layout.json', import.meta.url)
let layout
let initialLayout
let selectedName
let sourceMetadata
let renderGeneration = 0
const images = new Map()

function safeLayout(value) {
  if (value?.version !== 2 || !Array.isArray(value.canvas_size) || value.canvas_size.length !== 2
    || !value.canvas_size.every(number => Number.isInteger(number) && number > 0 && number <= 30000)
    || !Array.isArray(value.layers_bottom_to_top)) {
    throw new Error('注册 JSON 的版本、画布或图层列表无效。')
  }
  const names = new Set()
  for (const layer of value.layers_bottom_to_top) {
    if (typeof layer.name !== 'string' || names.has(layer.name) || typeof layer.source !== 'string'
      || typeof layer.visible !== 'boolean' || !Array.isArray(layer.origin) || layer.origin.length !== 2
      || !layer.origin.every(Number.isInteger)) {
      throw new Error('图层名称、源路径、可见性或原点无效。')
    }
    const url = new URL(layer.source, manifestUrl)
    if (url.origin !== manifestUrl.origin || !url.pathname.endsWith('.png')) {
      throw new Error('图层必须使用当前服务器上的 PNG 文件。')
    }
    const transform = layer.model_transform ?? { scale: 1, mirror_x: false }
    if (!Number.isFinite(transform.scale) || transform.scale < 0.05 || transform.scale > 5
      || typeof transform.mirror_x !== 'boolean') {
      throw new Error('模型缩放或镜像字段无效。')
    }
    layer.model_transform = transform
    names.add(layer.name)
  }
  return value
}

function metadataFor(layer) {
  return sourceMetadata.layers.find(item => item.source === layer.source)
}

function pivotFor(layer) {
  const source = metadataFor(layer)
  const bbox = source?.alpha_bbox_16
  return bbox ? [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2]
    : [(source?.size[0] ?? images.get(layer.name)?.naturalWidth ?? 0) / 2,
        (source?.size[1] ?? images.get(layer.name)?.naturalHeight ?? 0) / 2]
}

function transformPoint(layer, point) {
  const pivot = pivotFor(layer)
  const { scale, mirror_x: mirror } = layer.model_transform
  return [
    layer.origin[0] + pivot[0] + (point[0] - pivot[0]) * scale * (mirror ? -1 : 1),
    layer.origin[1] + pivot[1] + (point[1] - pivot[1]) * scale,
  ]
}

function renderBounds() {
  const layer = layout.layers_bottom_to_top.find(item => item.name === selectedName)
  const bbox = layer && metadataFor(layer)?.alpha_bbox_16
  const bounds = byId('selected-bounds')
  bounds.hidden = !bbox || !layer.visible || !byId('bounds-visible').checked
  if (bounds.hidden) return
  const first = transformPoint(layer, [bbox[0], bbox[1]])
  const last = transformPoint(layer, [bbox[2], bbox[3]])
  Object.assign(bounds.style, {
    left: `${Math.min(first[0], last[0])}px`, top: `${Math.min(first[1], last[1])}px`,
    width: `${Math.abs(last[0] - first[0])}px`, height: `${Math.abs(last[1] - first[1])}px`,
  })
}

function updateJson() {
  for (const layer of layout.layers_bottom_to_top) {
    layer.model_transform_pivot = pivotFor(layer)
    layer.source_png_sha256 = metadataFor(layer)?.sha256 ?? null
  }
  byId('json-preview').textContent = JSON.stringify(layout, null, 2)
  const missing = (layout.expected_layer_names ?? []).filter(name => !images.has(name))
  byId('missing-layers').textContent = missing.length
    ? `尚缺 ${missing.length} 层：${missing.join('、')}` : '预期图层均已列出，仍需检查实际对齐和遮挡。'
}

function applyLayer(layer) {
  const image = images.get(layer.name)
  const pivot = pivotFor(layer)
  const { scale, mirror_x: mirror } = layer.model_transform
  image.hidden = !layer.visible
  image.style.transform = `translate(${layer.origin[0]}px, ${layer.origin[1]}px) translate(${pivot[0]}px, ${pivot[1]}px) scale(${scale * (mirror ? -1 : 1)}, ${scale}) translate(${-pivot[0]}px, ${-pivot[1]}px)`
  renderBounds()
  updateJson()
}

function selectLayer(name) {
  selectedName = name
  const layer = layout.layers_bottom_to_top.find(item => item.name === name)
  const source = metadataFor(layer)
  byId('selected-name').textContent = name
  byId('layer-settings').disabled = false
  byId('origin-x').value = layer.origin[0]
  byId('origin-y').value = layer.origin[1]
  byId('model-scale').value = layer.model_transform.scale
  byId('model-mirror').checked = layer.model_transform.mirror_x
  byId('layer-note').value = layer.note ?? ''
  const rows = [
    ['源文件', layer.source], ['原始尺寸', source?.size.join(' × ') ?? '未知'],
    ['Alpha ≥16', source?.alpha_bbox_16?.join(', ') ?? '空或未知'],
    ['SHA-256', source?.sha256 ?? '未知'],
  ]
  byId('source-info').replaceChildren(...rows.flatMap(([title, text]) => {
    const term = document.createElement('dt')
    term.textContent = title
    const description = document.createElement('dd')
    description.textContent = text
    return [term, description]
  }))
  const pivot = pivotFor(layer)
  byId('transform-pivot').textContent = `缩放/镜像中心为源图 Alpha ≥16 边界中心 (${pivot.join(', ')})。`
  document.querySelectorAll('.layer-row').forEach(row => row.classList.toggle('selected', row.dataset.name === name))
  renderBounds()
}

function renderLayers() {
  const generation = ++renderGeneration
  document.body.dataset.ready = 'loading'
  images.clear()
  byId('images').replaceChildren()
  byId('layer-list').replaceChildren()
  byId('layer-count').textContent = `(${layout.layers_bottom_to_top.length})`
  const [width, height] = layout.canvas_size
  Object.assign(byId('scene').style, { width: `${width}px`, height: `${height}px` })
  const failures = []
  const promises = []
  for (const [index, layer] of layout.layers_bottom_to_top.entries()) {
    const image = new Image()
    image.alt = layer.name
    image.dataset.name = layer.name
    image.style.zIndex = index + 1
    const ready = new Promise(resolve => {
      image.onload = () => { if (generation === renderGeneration) applyLayer(layer); resolve() }
      image.onerror = () => { failures.push(layer.name); resolve() }
    })
    image.src = new URL(layer.source, manifestUrl).href
    images.set(layer.name, image)
    byId('images').append(image)
    promises.push(ready)
    const row = document.createElement('div')
    row.className = 'layer-row'
    row.dataset.name = layer.name
    const checkbox = document.createElement('input')
    checkbox.type = 'checkbox'
    checkbox.checked = layer.visible
    checkbox.setAttribute('aria-label', `${layer.name} 可见`)
    checkbox.addEventListener('change', () => { layer.visible = checkbox.checked; applyLayer(layer) })
    const button = document.createElement('button')
    button.textContent = layer.name
    button.addEventListener('click', () => selectLayer(layer.name))
    row.append(checkbox, button)
    if (layer.note) {
      const warning = document.createElement('span')
      warning.className = 'warning'
      warning.textContent = '待查'
      warning.title = layer.note
      row.append(warning)
    }
    byId('layer-list').prepend(row)
  }
  byId('reference').src = new URL(layout.reference_source, manifestUrl).href
  const fallback = layout.layers_bottom_to_top.find(item => item.name === selectedName) ?? layout.layers_bottom_to_top.find(item => item.name === 'FaceSkin') ?? layout.layers_bottom_to_top[0]
  if (fallback) selectLayer(fallback.name)
  setZoom()
  updateJson()
  Promise.all(promises).then(() => {
    if (generation !== renderGeneration) return
    byId('load-status').textContent = failures.length
      ? `加载失败：${failures.join('、')}`
      : `已读取 ${images.size} 张原始 PNG，画布 ${width} × ${height}。当前是未完成的注册草稿。`
    document.body.dataset.ready = failures.length ? 'error' : 'true'
  })
}

function setZoom() {
  if (!layout) return
  const scale = Number(byId('zoom').value) / 100
  byId('zoom-value').value = `${Math.round(scale * 100)}%`
  byId('scene').style.transform = `scale(${scale})`
  byId('scene-scale').style.width = `${layout.canvas_size[0] * scale}px`
  byId('scene-scale').style.height = `${layout.canvas_size[1] * scale}px`
}

function updateSelected() {
  const layer = layout.layers_bottom_to_top.find(item => item.name === selectedName)
  const origin = [Number(byId('origin-x').value), Number(byId('origin-y').value)]
  const scale = Number(byId('model-scale').value)
  if (!origin.every(Number.isInteger) || !Number.isFinite(scale) || scale < 0.05 || scale > 5) return
  layer.origin = origin
  layer.model_transform = { scale, mirror_x: byId('model-mirror').checked }
  layer.note = byId('layer-note').value
  applyLayer(layer)
}

for (const id of ['origin-x', 'origin-y', 'model-scale', 'model-mirror', 'layer-note']) {
  byId(id).addEventListener('input', updateSelected)
}
byId('zoom').addEventListener('input', setZoom)
byId('bounds-visible').addEventListener('change', renderBounds)
byId('reference-visible').addEventListener('change', () => { byId('reference').hidden = !byId('reference-visible').checked })
byId('reference-opacity').addEventListener('input', () => {
  const value = Number(byId('reference-opacity').value)
  byId('reference-value').value = `${value}%`
  byId('reference').style.opacity = value / 100
})
byId('reference').style.opacity = 0.35
for (const [id, visible] of [['show-all', true], ['hide-all', false]]) {
  byId(id).addEventListener('click', () => {
    for (const layer of layout.layers_bottom_to_top) layer.visible = visible
    renderLayers()
  })
}
byId('reset-layout').addEventListener('click', () => { layout = structuredClone(initialLayout); renderLayers() })
byId('export-button').addEventListener('click', () => {
  const result = structuredClone(layout)
  result.registration_status = 'draft-needs-Cubism-adjustment-and-validation'
  result.model_transform_policy = 'Preview only. Apply scale/mirror to meshes in Cubism. PSD packing preserves original raster pixels and uses origins only.'
  const url = URL.createObjectURL(new Blob([`${JSON.stringify(result, null, 2)}\n`], { type: 'application/json' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'sylvanas-v3-registration.json'
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
})
byId('import-button').addEventListener('click', () => byId('import-file').click())
byId('import-file').addEventListener('change', async event => {
  const file = event.target.files[0]
  if (!file) return
  try {
    layout = safeLayout(JSON.parse(await file.text()))
    renderLayers()
  }
  catch (error) {
    byId('load-status').textContent = `载入失败：${error.message}`
  }
  event.target.value = ''
})

try {
  const [manifestResponse, metadataResponse] = await Promise.all([fetch(manifestUrl), fetch(new URL('alpha-bounds.json', import.meta.url))])
  if (!manifestResponse.ok || !metadataResponse.ok) throw new Error('注册清单或尺寸检查 JSON 缺失。请通过本地 HTTP 服务打开。')
  layout = safeLayout(await manifestResponse.json())
  initialLayout = structuredClone(layout)
  sourceMetadata = await metadataResponse.json()
  renderLayers()
}
catch (error) {
  byId('load-status').textContent = `初始化失败：${error.message}`
  document.body.dataset.ready = 'error'
}
