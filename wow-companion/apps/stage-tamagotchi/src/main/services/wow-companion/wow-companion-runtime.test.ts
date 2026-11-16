import type { Server } from 'node:http'

import process from 'node:process'

import { copyFile, cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { companionBridgeFiles } from '../../../shared/wow-delivery'
import { CompanionBridgeRuntime } from './wow-companion-runtime'

const python = process.env.WOW_COMPANION_WOW_RUNTIME_TEST_PYTHON
const embeddedPython = process.env.WOW_COMPANION_WOW_RUNTIME_TEST_EMBEDDED
const bridgeSource = process.env.WOW_COMPANION_WOW_RUNTIME_TEST_BRIDGE
const integration = it.runIf(process.platform === 'win32' && Boolean(python))
const embeddedIntegration = it.runIf(process.platform === 'win32' && Boolean(embeddedPython))
const bundledBridgeIntegration = it.runIf(process.platform === 'win32' && Boolean(embeddedPython) && Boolean(bridgeSource))
const health = { ok: true, service: 'wow-companion-bridge', protocol: 'WCP1', version: '2.19.0', instanceId: 'test-instance' }
const script = `import argparse,json,os,pathlib,sys,threading,time
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
p=argparse.ArgumentParser()
p.add_argument('--port',type=int)
p.add_argument('--config')
p.add_argument('--game',choices=['retail','forever'],default='retail')
p.add_argument('--managed-stdin',action='store_true')
a=p.parse_args()
root=pathlib.Path(__file__).parent
mode=(root/'mode.txt').read_text() if (root/'mode.txt').exists() else ''
with (root/'starts.txt').open('a') as f: f.write('start\\n')
(root/'arguments.json').write_text(json.dumps(vars(a)))
if mode=='fail':
    print('controlled start failure',file=sys.stderr)
    sys.exit(2)
if mode=='delay': time.sleep(3)
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.end_headers()
        self.wfile.write(json.dumps({'ok':True,'service':'wow-companion-bridge','protocol':'WCF1' if a.game=='forever' else 'WCP1','game':a.game,'version':'2.19.0','instanceId':'test'}).encode())
        if self.path=='/crash':
            self.wfile.flush()
            os._exit(2)
    def log_message(self,*args): pass
server=ThreadingHTTPServer(('127.0.0.1',a.port),Handler)
def monitor():
    sys.stdin.buffer.read()
    server.shutdown()
threading.Thread(target=monitor,daemon=True).start()
server.serve_forever(poll_interval=.05)
server.server_close()
`

describe('managed WoW bridge runtime', () => {
  let directory: string
  let source: string
  let appPath: string
  let resourcesPath: string
  let userDataPath: string
  let baseUrl: string
  let runtime: CompanionBridgeRuntime
  let external: Server | undefined

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'wow-companion-wow-runtime-'))
    appPath = join(directory, 'wow-companion', 'apps', 'stage-tamagotchi')
    resourcesPath = join(directory, 'resources')
    userDataPath = join(directory, 'data')
    source = join(directory, 'WOWAddons', 'WoWCompanionBridge')
    await mkdir(source, { recursive: true })
    const reservation = createServer()
    await new Promise<void>(resolve => reservation.listen(0, '127.0.0.1', resolve))
    const address = reservation.address()
    if (!address || typeof address === 'string')
      throw new Error('Expected a loopback test port')
    baseUrl = `http://127.0.0.1:${address.port}`
    await new Promise<void>(resolve => reservation.close(() => resolve()))
    runtime = new CompanionBridgeRuntime({ appPath, resourcesPath, userDataPath, platform: 'win32' }, baseUrl)
  })

  afterEach(async () => {
    await runtime.dispose()
    if (external) {
      external.closeAllConnections()
      await new Promise<void>(resolve => external?.close(() => resolve()))
      external = undefined
    }
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    const target = resolve(directory)
    if (!target.startsWith(resolve(tmpdir(), 'wow-companion-wow-runtime-')))
      throw new Error('Refusing to remove a directory outside the runtime test prefix')
    await rm(target, { recursive: true, force: true })
  })

  async function serve(value: unknown) {
    external = createServer((_request, response) => {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify(value))
    })
    await new Promise<void>(resolve => external?.listen(Number(new URL(baseUrl).port), '127.0.0.1', resolve))
  }

  async function prepareOwned(mode = '') {
    if (!python)
      throw new Error('Set WOW_COMPANION_WOW_RUNTIME_TEST_PYTHON to an installed Python executable')
    vi.stubEnv('PATH', dirname(python))
    await writeFile(join(source, 'server.py'), script)
    await writeFile(join(source, 'mode.txt'), mode)
  }

  integration('passes macro text through stdin without executing it as a command', async () => {
    await prepareOwned()
    await writeFile(join(source, 'macro_import.py'), `import json,sys,pathlib
request=json.loads(sys.stdin.readline())
pathlib.Path(__file__).with_name('macro-request.json').write_text(json.dumps(request))
print(json.dumps({'ok':True,'code':'saved','macroName':'WCP Import'}),flush=True)
`)
    const request = { game: 'retail' as const, body: '/run print("$HOME $(whoami) `test`")' }
    const window = { handle: '123', processId: 456, processStartedAt: '789', path: 'test.exe', title: 'test', visible: true, minimized: false }
    const result = await runtime.runMacroImport(request, window)
    expect(result).toEqual({ ok: true, code: 'saved', macroName: 'WCP Import' })
    expect(JSON.parse(await readFile(join(source, 'macro-request.json'), 'utf8'))).toEqual({ ...request, window })
  })

  integration('cancels macro input by closing the parent lease on stop', async () => {
    await prepareOwned()
    await writeFile(join(source, 'macro_import.py'), `import json,sys,pathlib
json.loads(sys.stdin.readline())
pathlib.Path(__file__).with_name('macro-started').write_text('started')
sys.stdin.read()
pathlib.Path(__file__).with_name('macro-stopped').write_text('stopped')
print(json.dumps({'ok':False,'code':'cancelled'}),flush=True)
`)
    const window = { handle: '123', processId: 456, processStartedAt: '789', path: 'test.exe', title: 'test', visible: true, minimized: false }
    const operation = runtime.runMacroImport({ game: 'retail', body: '/cast Test' }, window)
    const rejected = expect(operation).rejects.toThrow('macro-import-cancelled-or-failed')
    await vi.waitFor(async () => expect(await readFile(join(source, 'macro-started'), 'utf8')).toBe('started'))
    await runtime.stop()
    await rejected
    expect(await readFile(join(source, 'macro-stopped'), 'utf8')).toBe('stopped')
  })

  it('reuses a compatible external bridge and never stops it', async () => {
    await serve(health)
    await Promise.all([runtime.ensureReady(), runtime.ensureReady()])
    expect(runtime.read()).toEqual({ status: 'external', error: null })
    await runtime.stop()
    expect(runtime.read().status).toBe('stopped')
    expect((await fetch(`${baseUrl}/health`)).ok).toBe(true)
    await runtime.ensureReady()
    expect(runtime.read().status).toBe('external')
    await runtime.dispose()
    expect((await fetch(`${baseUrl}/health`)).ok).toBe(true)
    await expect(runtime.ensureReady()).rejects.toThrow('bridge-stopped')
  })

  it.each([
    { ...health, service: 'unrelated' },
    { ...health, version: '1.0.0' },
    { ...health, version: '2.6.0' },
    { ...health, version: '2.9.0' },
    { ...health, version: '2.10.0' },
    { ...health, version: '2.11.0' },
    { ...health, version: '2.15.0' },
    { ...health, version: '2.16.0' },
    { ...health, version: '2.17.0' },
    { ...health, version: '2.18.0' },
    { ...health, version: '3.0.0' },
    { ...health, protocol: 'OTHER' },
  ])('rejects incompatible listeners without replacing them: $version $service $protocol', async (value) => {
    await serve(value)
    await expect(runtime.ensureReady()).rejects.toThrow('incompatible')
    expect(runtime.read().status).toBe('error')
    await runtime.dispose()
    expect(await (await fetch(`${baseUrl}/health`)).json()).toEqual(value)
  })

  it('reports missing files and retains the error during retry backoff', async () => {
    await expect(runtime.ensureReady()).rejects.toThrow('bridge-files-missing')
    const error = runtime.read().error
    await writeFile(join(source, 'server.py'), '')
    await expect(runtime.ensureReady()).rejects.toThrow(error ?? '')
    expect(runtime.read().error).toBe(error)
  })

  it('reuses an external Forever bridge without stopping it', async () => {
    await runtime.dispose()
    runtime = new CompanionBridgeRuntime({ appPath, resourcesPath, userDataPath, platform: 'win32', game: 'forever' }, baseUrl)
    const forever = { ...health, protocol: 'WCF1', game: 'forever', version: '2.19.0' }
    await serve(forever)
    await runtime.ensureReady()
    expect(runtime.read().status).toBe('external')
    await runtime.stop()
    expect(await (await fetch(`${baseUrl}/health`)).json()).toEqual(forever)
  })

  it.each([
    { selected: 'forever' as const, value: health },
    { selected: 'retail' as const, value: { ...health, protocol: 'WCF1', game: 'forever', version: '2.19.0' } },
    { selected: 'retail' as const, value: { ...health, game: 'forever', version: '2.19.0' } },
    { selected: 'forever' as const, value: { ...health, protocol: 'WCF1', version: '2.19.0' } },
  ])('rejects a listener from another game for $selected', async ({ selected, value }) => {
    await runtime.dispose()
    runtime = new CompanionBridgeRuntime({ appPath, resourcesPath, userDataPath, platform: 'win32', game: selected }, baseUrl)
    await serve(value)
    await expect(runtime.ensureReady()).rejects.toThrow('incompatible')
    expect(await (await fetch(`${baseUrl}/health`)).json()).toEqual(value)
  })

  it('reports a missing Python without running Windows Store aliases', async () => {
    await writeFile(join(source, 'server.py'), script)
    const aliases = join(directory, 'Microsoft', 'WindowsApps')
    await mkdir(aliases, { recursive: true })
    await writeFile(join(aliases, 'python.exe'), 'not executable')
    vi.stubEnv('PATH', aliases)
    await expect(runtime.ensureReady()).rejects.toThrow('bridge-python-missing')
    expect(runtime.read().status).toBe('error')
  })

  it('rejects an incomplete bundled interpreter instead of trying PATH', async () => {
    await writeFile(join(source, 'server.py'), script)
    await mkdir(join(resourcesPath, 'wow-companion-python'), { recursive: true })
    await expect(runtime.ensureReady()).rejects.toThrow('bridge-python-missing')
    expect(runtime.read().status).toBe('error')
  })

  it('rejects a missing packaged interpreter instead of using an installed Python', async () => {
    await runtime.dispose()
    const bridge = join(resourcesPath, 'wow-companion-bridge')
    await mkdir(bridge, { recursive: true })
    await writeFile(join(bridge, 'server.py'), script)
    runtime = new CompanionBridgeRuntime({ appPath: join(resourcesPath, 'app.asar'), resourcesPath, userDataPath, platform: 'win32' }, baseUrl)
    await expect(runtime.ensureReady()).rejects.toThrow('bridge-python-missing')
    expect(runtime.read().status).toBe('error')
  })

  embeddedIntegration('starts a bundled interpreter with an empty PATH and no source checkout', async () => {
    if (!embeddedPython)
      throw new Error('Set WOW_COMPANION_WOW_RUNTIME_TEST_EMBEDDED to the prepared embedded python.exe')
    const bundled = join(resourcesPath, 'wow-companion-python')
    await cp(dirname(embeddedPython), bundled, { recursive: true })
    const bridge = join(resourcesPath, 'wow-companion-bridge')
    await mkdir(bridge, { recursive: true })
    await writeFile(join(bridge, 'server.py'), script)
    await writeFile(join(bridge, 'macro_import.py'), `import json,sys
request=json.loads(sys.stdin.readline())
assert request['body']=='/say 中文测试'
print(json.dumps({'ok':True,'code':'saved','macroName':'中文宏'},ensure_ascii=False),flush=True)
`)
    await runtime.dispose()
    runtime = new CompanionBridgeRuntime({ appPath: join(resourcesPath, 'app.asar'), resourcesPath, userDataPath, platform: 'win32' }, baseUrl)
    vi.stubEnv('PATH', '')
    const environment = await runtime.inspectEnvironment()
    expect(environment.pythonPath).toBe(join(bundled, 'python.exe'))
    expect(environment.python.status).toBe('passed')
    await runtime.ensureReady()
    expect(runtime.read().status).toBe('running')
    expect(await (await fetch(`${baseUrl}/health`)).json()).toMatchObject({ ok: true, game: 'retail' })
    const window = { handle: '123', processId: 456, processStartedAt: '789', path: 'test.exe', title: 'test', visible: true, minimized: false }
    expect(await runtime.runMacroImport({ game: 'retail', body: '/say 中文测试' }, window)).toEqual({ ok: true, code: 'saved', macroName: '中文宏' })
    await runtime.stop()
    await expect(fetch(`${baseUrl}/health`)).rejects.toThrow()
  }, 20_000)

  bundledBridgeIntegration('runs the real packaged bridge with a paused profile and no machine Python or source tree', async () => {
    if (!embeddedPython || !bridgeSource)
      throw new Error('Set the prepared embedded interpreter and bridge source test paths')
    const bundled = join(resourcesPath, 'wow-companion-python')
    const bridge = join(resourcesPath, 'wow-companion-bridge')
    await cp(dirname(embeddedPython), bundled, { recursive: true })
    await mkdir(bridge, { recursive: true })
    for (const file of companionBridgeFiles)
      await copyFile(join(bridgeSource, file), join(bridge, file))
    const profile = join(userDataPath, 'wow-companion-bridge')
    await mkdir(profile, { recursive: true })
    await writeFile(join(profile, 'bridge-config.json'), '{"paused":true}')
    await runtime.dispose()
    runtime = new CompanionBridgeRuntime({ appPath: join(resourcesPath, 'app.asar'), resourcesPath, userDataPath, platform: 'win32' }, baseUrl)
    vi.stubEnv('PATH', '')
    expect((await runtime.inspectEnvironment()).resources.status).toBe('passed')
    await runtime.ensureReady()
    expect(runtime.read().status).toBe('running')
    const health = await (await fetch(`${baseUrl}/health`)).json()
    expect(health).toMatchObject({ ok: true, service: 'wow-companion-bridge', protocol: 'WCP1', game: 'retail' })
    const status = await (await fetch(`${baseUrl}/api/status`)).json()
    expect(status.config.paused).toBe(true)
    expect(status.snapshot).toBe(null)
    await expect(stat(join(bridge, '__pycache__'))).rejects.toMatchObject({ code: 'ENOENT' })
    await runtime.stop()
    await expect(fetch(`${baseUrl}/health`)).rejects.toThrow()
  }, 20_000)

  it('cancels a start requested just before stop and allows a later start', async () => {
    await serve(health)
    const start = runtime.ensureReady()
    const rejected = expect(start).rejects.toThrow('bridge-cancelled')
    await runtime.stop()
    await rejected
    await runtime.ensureReady()
    expect(runtime.read().status).toBe('external')
  })

  it('waits for a pending stop before a new enable connects', async () => {
    await serve(health)
    await runtime.ensureReady()
    const stop = runtime.stop()
    const enable = runtime.ensureReady()
    await Promise.all([stop, enable])
    expect(runtime.read().status).toBe('external')
  })

  it('cancels a queued enable when disabled again during the same stop', async () => {
    await serve(health)
    await runtime.ensureReady()
    const firstStop = runtime.stop()
    const enable = runtime.ensureReady()
    const rejected = expect(enable).rejects.toThrow('bridge-cancelled')
    const secondStop = runtime.stop()
    await Promise.all([firstStop, secondStop, rejected])
    expect(runtime.read().status).toBe('stopped')
    await runtime.ensureReady()
    expect(runtime.read().status).toBe('external')
  })

  it('rejects automatic capture on unsupported systems', async () => {
    await runtime.dispose()
    runtime = new CompanionBridgeRuntime({ appPath, resourcesPath, userDataPath, platform: 'linux' }, baseUrl)
    await expect(runtime.ensureReady()).rejects.toThrow('bridge-windows')
  })

  integration('starts one owned helper and preserves source settings across stop and restart', async () => {
    await prepareOwned()
    const config = join(source, 'bridge-config.json')
    await writeFile(config, '{"x":8,"y":32,"cellSize":1}')
    await Promise.all([runtime.ensureReady(), runtime.ensureReady()])
    expect(runtime.read()).toEqual({ status: 'running', error: null })
    expect(await readFile(join(source, 'starts.txt'), 'utf8')).toBe('start\r\n')
    expect(JSON.parse(await readFile(join(source, 'arguments.json'), 'utf8'))).toMatchObject({ config, managed_stdin: true })
    await runtime.stop()
    await expect(fetch(`${baseUrl}/health`)).rejects.toThrow()
    await runtime.ensureReady()
    expect(runtime.read().status).toBe('running')
    expect(await readFile(join(source, 'starts.txt'), 'utf8')).toBe('start\r\nstart\r\n')
    expect(await readFile(config, 'utf8')).toBe('{"x":8,"y":32,"cellSize":1}')
    await runtime.dispose()
    await expect(fetch(`${baseUrl}/health`)).rejects.toThrow()
  }, 15_000)

  integration('uses bundled files and copies calibration only when writable settings are absent', async () => {
    await prepareOwned()
    const bundled = join(resourcesPath, 'wow-companion-bridge')
    await mkdir(bundled, { recursive: true })
    await writeFile(join(bundled, 'server.py'), script)
    await writeFile(join(source, 'bridge-config.json'), '{"x":8,"y":32,"cellSize":1}')
    await runtime.ensureReady()
    const config = join(userDataPath, 'wow-companion-bridge', 'bridge-config.json')
    expect(await readFile(config, 'utf8')).toBe('{"x":8,"y":32,"cellSize":1}')
    expect(JSON.parse(await readFile(join(bundled, 'arguments.json'), 'utf8'))).toMatchObject({ config })
    await runtime.stop()
    await writeFile(config, '{"x":20}')
    await runtime.ensureReady()
    expect(await readFile(config, 'utf8')).toBe('{"x":20}')
  }, 15_000)

  integration('reports an early exit and backs off before retrying', async () => {
    await prepareOwned('fail')
    await expect(runtime.ensureReady()).rejects.toThrow('controlled start failure')
    await expect(runtime.ensureReady()).rejects.toThrow('bridge-retry')
    expect(await readFile(join(source, 'starts.txt'), 'utf8')).toBe('start\r\n')
    await writeFile(join(source, 'mode.txt'), '')
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + 31_000)
    await runtime.ensureReady()
    expect(runtime.read().status).toBe('running')
  }, 15_000)

  integration('starts Forever with its own source calibration and game argument', async () => {
    await runtime.dispose()
    runtime = new CompanionBridgeRuntime({ appPath, resourcesPath, userDataPath, platform: 'win32', game: 'forever' }, baseUrl)
    await prepareOwned()
    const retailConfig = join(source, 'bridge-config.json')
    const foreverConfig = join(source, 'bridge-config-forever.json')
    await writeFile(retailConfig, '{"x":8,"y":32,"cellSize":1}')
    await writeFile(foreverConfig, '{"x":80,"y":64,"cellSize":2}')
    await runtime.ensureReady()
    expect(runtime.read().status).toBe('running')
    expect(JSON.parse(await readFile(join(source, 'arguments.json'), 'utf8'))).toMatchObject({ game: 'forever', config: foreverConfig })
    expect(await readFile(retailConfig, 'utf8')).toBe('{"x":8,"y":32,"cellSize":1}')
    expect(await readFile(foreverConfig, 'utf8')).toBe('{"x":80,"y":64,"cellSize":2}')
  }, 15_000)

  integration('keeps bundled Forever calibration separate from existing Retail calibration', async () => {
    await runtime.dispose()
    runtime = new CompanionBridgeRuntime({ appPath, resourcesPath, userDataPath, platform: 'win32', game: 'forever' }, baseUrl)
    await prepareOwned()
    const bundled = join(resourcesPath, 'wow-companion-bridge')
    await mkdir(bundled, { recursive: true })
    await writeFile(join(bundled, 'server.py'), script)
    await writeFile(join(source, 'bridge-config.json'), '{"x":8}')
    await writeFile(join(source, 'bridge-config-forever.json'), '{"x":80}')
    const directory = join(userDataPath, 'wow-companion-bridge')
    await mkdir(directory, { recursive: true })
    await writeFile(join(directory, 'bridge-config.json'), '{"x":16}')
    await runtime.ensureReady()
    const config = join(directory, 'bridge-config-forever.json')
    expect(await readFile(config, 'utf8')).toBe('{"x":80}')
    expect(await readFile(join(directory, 'bridge-config.json'), 'utf8')).toBe('{"x":16}')
    expect(JSON.parse(await readFile(join(bundled, 'arguments.json'), 'utf8'))).toMatchObject({ game: 'forever', config })
  }, 15_000)

  integration('cancels startup without leaving a listener behind', async () => {
    await prepareOwned('delay')
    const start = runtime.ensureReady()
    const rejected = expect(start).rejects.toThrow('bridge-cancelled')
    await expect.poll(async () => readFile(join(source, 'starts.txt'), 'utf8')).toBe('start\r\n')
    await runtime.dispose()
    await rejected
    expect(runtime.read().status).toBe('stopped')
    await expect(fetch(`${baseUrl}/health`)).rejects.toThrow()
  }, 15_000)

  integration('detects a crash, waits for backoff, and starts a new owned helper', async () => {
    await prepareOwned()
    await runtime.ensureReady()
    await fetch(`${baseUrl}/crash`)
    await expect.poll(() => runtime.read().status).toBe('error')
    await expect(runtime.ensureReady()).rejects.toThrow('bridge-retry')
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + 31_000)
    await runtime.ensureReady()
    expect(runtime.read().status).toBe('running')
    expect(await readFile(join(source, 'starts.txt'), 'utf8')).toBe('start\r\nstart\r\n')
  }, 15_000)
})
