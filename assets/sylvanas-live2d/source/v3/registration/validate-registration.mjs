import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

const [repoArgument, toolchainArgument, browserArgument, outArgument] = process.argv.slice(2)
if (!repoArgument || !toolchainArgument || !browserArgument || !outArgument) {
  throw new Error('Usage: node validate-registration.mjs <repo> <node_modules> <chromium> <output-directory>')
}
const repo = path.resolve(repoArgument)
const out = path.resolve(outArgument)
const require = createRequire(path.join(path.resolve(toolchainArgument), 'registration-validator.cjs'))
const { chromium } = require('playwright')
const registration = 'assets/sylvanas-live2d/source/v3/registration'
const layoutFile = path.join(repo, registration, 'draft-layout.json')
const metadataFile = path.join(repo, registration, 'alpha-bounds.json')
const layout = JSON.parse(await readFile(layoutFile, 'utf8'))
const metadata = JSON.parse(await readFile(metadataFile, 'utf8'))
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const sources = await Promise.all(layout.layers_bottom_to_top.map(async layer => {
  const source = path.resolve(repo, registration, layer.source)
  return { path: source, sha256: hash(await readFile(source)) }
}))
await mkdir(out, { recursive: true })
const originalLayoutHash = hash(await readFile(layoutFile))
const report = {
  scope: 'Actual DOM image registration controls. No Live2D mesh, model, runtime, or rig validation.',
  ok: false,
  layout: { path: layoutFile, sha256: originalLayoutHash },
  metadata: { path: metadataFile, sha256: hash(await readFile(metadataFile)) },
  checks: [], sources, errors: [],
}
const mimeTypes = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png' }
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost')
    const target = path.resolve(repo, `.${decodeURIComponent(url.pathname)}`)
    const relative = path.relative(repo, target)
    if (relative.startsWith('..') || path.isAbsolute(relative) || !(await stat(target)).isFile()) {
      response.writeHead(404).end()
      return
    }
    response.writeHead(200, { 'Content-Type': mimeTypes[path.extname(target)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' })
    response.end(await readFile(target))
  }
  catch {
    response.writeHead(404).end()
  }
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const address = server.address()
let browser
try {
  browser = await chromium.launch({ executablePath: path.resolve(browserArgument), headless: true })
  const page = await browser.newPage({ viewport: { width: 1600, height: 1060 }, deviceScaleFactor: 1 })
  page.on('pageerror', error => report.errors.push(error.message))
  await page.goto(`http://127.0.0.1:${address.port}/${registration}/index.html`)
  await page.waitForFunction(() => document.body.dataset.ready === 'true')
  const loaded = await page.locator('#images img').evaluateAll(images => images.map(image => ({ name: image.dataset.name, width: image.naturalWidth, height: image.naturalHeight, complete: image.complete })))
  assert.equal(loaded.length, layout.layers_bottom_to_top.length)
  for (const image of loaded) {
    const layer = layout.layers_bottom_to_top.find(item => item.name === image.name)
    const source = metadata.layers.find(item => item.source === layer.source)
    assert.equal(image.complete, true)
    assert.deepEqual([image.width, image.height], source.size)
    const file = sources.find(item => item.path === path.resolve(repo, registration, layer.source))
    assert.equal(file.sha256, source.sha256)
  }
  report.checks.push({ name: 'Raw PNGs loaded at original dimensions', layers: loaded })
  await page.locator('#bounds-visible').uncheck()
  await page.screenshot({ path: path.join(out, 'registration-default.png'), fullPage: true })
  await page.locator('#scene').screenshot({ path: path.join(out, 'registration-scene.png') })
  await page.locator('#zoom').fill('100')
  await page.locator('#zoom').dispatchEvent('input')
  await page.locator('#scene-viewport').evaluate(element => {
    element.style.height = '620px'
    element.scrollLeft = 110
    element.scrollTop = 100
  })
  await page.locator('#scene-viewport').screenshot({ path: path.join(out, 'registration-face-detail.png') })
  await page.locator('#zoom').fill('50')
  await page.locator('#zoom').dispatchEvent('input')
  await page.locator('#scene-viewport').evaluate(element => {
    element.style.height = ''
    element.scrollLeft = 0
    element.scrollTop = 0
  })

  await page.locator('#reference-visible').check()
  assert.equal(await page.locator('#reference').isVisible(), true)
  await page.locator('#reference-opacity').fill('50')
  await page.locator('#reference-opacity').dispatchEvent('input')
  assert.equal(await page.locator('#reference').evaluate(element => getComputedStyle(element).opacity), '0.5')
  await page.screenshot({ path: path.join(out, 'registration-reference-overlay.png'), fullPage: true })
  await page.locator('#reference-visible').uncheck()
  report.checks.push({ name: 'Reference overlay visibility and opacity', passed: true })

  await page.locator('.layer-row[data-name="FaceSkin"] button').click()
  await page.locator('#origin-x').fill('45')
  await page.locator('#origin-y').fill('-20')
  await page.locator('#model-scale').fill('0.93')
  await page.locator('#model-mirror').check()
  const previewJson = JSON.parse(await page.locator('#json-preview').textContent())
  const changed = previewJson.layers_bottom_to_top.find(item => item.name === 'FaceSkin')
  assert.deepEqual(changed.origin, [45, -20])
  assert.deepEqual(changed.model_transform, { scale: 0.93, mirror_x: true })
  const matrix = await page.locator('#images img[data-name="FaceSkin"]').evaluate(image => {
    const matrix = new DOMMatrix(getComputedStyle(image).transform)
    return { a: matrix.a, d: matrix.d, width: image.naturalWidth, height: image.naturalHeight }
  })
  assert.equal(matrix.a, -0.93)
  assert.equal(matrix.d, 0.93)
  const originalFace = loaded.find(item => item.name === 'FaceSkin')
  assert.deepEqual([matrix.width, matrix.height], [originalFace.width, originalFace.height])
  report.checks.push({ name: 'Origin, model scale and mirror are recorded without changing raster dimensions', passed: true })

  await page.getByRole('checkbox', { name: 'FaceSkin 可见', exact: true }).uncheck()
  assert.equal(await page.locator('#images img[data-name="FaceSkin"]').isVisible(), false)
  await page.getByRole('checkbox', { name: 'FaceSkin 可见', exact: true }).check()
  assert.equal(await page.locator('#images img[data-name="FaceSkin"]').isVisible(), true)
  report.checks.push({ name: 'Individual layer visibility', passed: true })

  await page.locator('.layer-row[data-name="UpperArmL"] button').click()
  assert.match(await page.locator('#layer-note').inputValue(), /待修|需目视确认/)
  report.checks.push({ name: 'Upper arm follow-up remains explicit', note: await page.locator('#layer-note').inputValue() })

  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#export-button').click()])
  const exportedPath = path.join(out, 'exported-registration.json')
  await download.saveAs(exportedPath)
  const exported = JSON.parse(await readFile(exportedPath, 'utf8'))
  assert.deepEqual(exported.layers_bottom_to_top.find(item => item.name === 'FaceSkin').origin, [45, -20])
  assert.match(exported.model_transform_policy, /Preview only/)
  await page.locator('#reset-layout').click()
  await page.waitForFunction(() => document.body.dataset.ready === 'true')
  await page.locator('#import-file').setInputFiles(exportedPath)
  await page.waitForFunction(() => document.body.dataset.ready === 'true')
  const imported = JSON.parse(await page.locator('#json-preview').textContent())
  assert.deepEqual(imported.layers_bottom_to_top.find(item => item.name === 'FaceSkin').model_transform, { scale: 0.93, mirror_x: true })
  assert.equal(hash(await readFile(layoutFile)), originalLayoutHash)
  report.checks.push({ name: 'Real JSON download and file-input roundtrip, original manifest unchanged', passed: true })

  for (const source of sources) assert.equal(hash(await readFile(source.path)), source.sha256)
  assert.deepEqual(report.errors, [])
  report.checks.push({ name: 'Source PNG hashes unchanged', passed: true })
  report.ok = true
}
catch (error) {
  report.errors.push(error.stack ?? error.message)
  process.exitCode = 1
}
finally {
  await browser?.close()
  await new Promise(resolve => server.close(resolve))
  await writeFile(path.join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`)
}
console.log(JSON.stringify({ ok: report.ok, checks: report.checks.length, errors: report.errors, output: out }))
