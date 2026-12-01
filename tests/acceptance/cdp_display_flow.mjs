/**
 * 多显示器策略端到端回归（WebView2 CDP）：
 * 默认 per-monitor：全屏截图只抓「当前显示器」（应用窗口所在屏）；
 * 切到 virtual：全屏截图抓整个虚拟桌面。
 *
 * 用法: node cdp_display_flow.mjs <port> <per-monitor|virtual> <expected-out-dir>
 * 退出码 0 表示通过。
 */
import fs from 'node:fs'
import path from 'node:path'

const port = Number(process.argv[2] || 9371)
const mode = process.argv[3] || 'per-monitor'
const expectedOutDir = process.argv[4] ? path.resolve(process.argv[4]) : ''
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function targets() {
  const res = await fetch(`http://127.0.0.1:${port}/json/list`)
  if (!res.ok) throw new Error(`CDP list HTTP ${res.status}`)
  return res.json()
}
async function waitTarget(match, timeout = 25000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const hit = (await targets()).find(match)
    if (hit) return hit
    await sleep(120)
  }
  throw new Error('CDP target not found')
}
function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl)
    const pending = new Map()
    let id = 0
    ws.addEventListener('open', () => resolve({
      send(method, params = {}) {
        return new Promise((res, rej) => {
          const msgId = ++id
          pending.set(msgId, { res, rej })
          ws.send(JSON.stringify({ id: msgId, method, params }))
        })
      },
      close() { ws.close() },
    }))
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data))
      if (!msg.id) return
      const p = pending.get(msg.id)
      if (!p) return
      pending.delete(msg.id)
      msg.error ? p.rej(new Error(msg.error.message)) : p.res(msg.result)
    })
    ws.addEventListener('error', () => reject(new Error('CDP websocket error')))
  })
}
async function evaluate(cdp, expression) {
  const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
  return r.result.value
}
async function waitEval(cdp, expression, timeout = 20000) {
  const deadline = Date.now() + timeout
  let last
  while (Date.now() < deadline) {
    try { last = await evaluate(cdp, expression); if (last) return last } catch (e) { last = String(e) }
    await sleep(120)
  }
  throw new Error(`condition timed out: ${expression}; last=${JSON.stringify(last)}`)
}
function pngSize(p) {
  const b = fs.readFileSync(p)
  if (b.length < 24 || b.toString('ascii', 1, 4) !== 'PNG') throw new Error('not a PNG')
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), bytes: b.length }
}

try {
  const mainTarget = await waitTarget((t) => t.type === 'page' && t.url.includes('view=settings'))
  const main = await connect(mainTarget.webSocketDebuggerUrl)
  await main.send('Runtime.enable')
  await waitEval(main, `(async () => {
    try { await window.__TAURI_INTERNALS__.invoke('get_settings'); return true } catch (_) { return null }
  })()`, 20000)

  const settings = await evaluate(main, `(async () => await window.__TAURI_INTERNALS__.invoke('get_settings'))()`)
  console.log(`SETTINGS multi_monitor=${settings.capture.multi_monitor}`)
  if (settings.capture.multi_monitor !== mode) {
    throw new Error(`expected multi_monitor=${mode}, got ${settings.capture.multi_monitor}`)
  }

  const displays = await evaluate(main, `(async () => await window.__TAURI_INTERNALS__.invoke('list_displays'))()`)
  const current = await evaluate(main, `(async () => await window.__TAURI_INTERNALS__.invoke('current_display'))()`)
  const vd = await evaluate(main, `(async () => await window.__TAURI_INTERNALS__.invoke('get_virtual_desktop'))()`)
  console.log(`DISPLAYS=${displays.length} current=${current.rect.width}x${current.rect.height} virtual=${vd.width}x${vd.height}`)

  if (!(await evaluate(main, `(() => {
    const b = [...document.querySelectorAll('button.entry-card')].find(x => x.textContent.includes('全屏'))
    if (!b) return false
    b.click(); return true
  })()`))) throw new Error('full-screen entry not found')

  const editorTarget = await waitTarget((t) => t.url.includes('view=editor'), 20000)
  const editor = await connect(editorTarget.webSocketDebuggerUrl)
  await editor.send('Runtime.enable')
  await waitEval(editor, `(() => {
    const c = document.querySelector('canvas');
    return c && c.width > 1 && !!document.querySelector('.saved-path')
  })()`, 30000)
  const saved = await evaluate(editor, `document.querySelector('.saved-path')?.textContent?.trim() || ''`)
  const savedPath = saved.replace(/^✓\s*/, '').trim()
  if (expectedOutDir) {
    const rel = path.relative(expectedOutDir, path.resolve(savedPath))
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new Error(`saved outside isolated output dir: ${savedPath}`)
    }
  }
  const size = pngSize(savedPath)
  console.log(`CAPTURE ${size.width}x${size.height} ${size.bytes}B`)

  const expected = mode === 'per-monitor'
    ? { width: current.rect.width, height: current.rect.height }
    : { width: vd.width, height: vd.height }
  if (size.width !== expected.width || size.height !== expected.height) {
    throw new Error(`${mode}: captured ${size.width}x${size.height}, expected ${expected.width}x${expected.height}`)
  }

  console.log(`E2E DISPLAY FLOW PASS (${mode})`)
  main.close(); editor.close(); process.exit(0)
} catch (e) {
  console.error(`E2E DISPLAY FLOW FAIL: ${e.stack || e}`)
  process.exit(1)
}
