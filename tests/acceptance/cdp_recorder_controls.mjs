/**
 * 录制控制台控制按钮端到端回归（WebView2 CDP）：
 * 在音频不可用（错误提示出现）且窗口较矮（380×520）时，断言暂停/停止按钮
 * 仍在可视区域内——防止错误卡片把控制按钮挤出屏幕导致无法停止录制。
 *
 * 用法: node cdp_recorder_controls.mjs <port>
 * 退出码 0 表示通过。
 */
const port = Number(process.argv[2] || 9381)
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

const probe = `(() => {
  const vh = window.innerHeight
  const pause = [...document.querySelectorAll('button')].find(b => b.textContent.includes('暂停') || b.textContent.includes('继续'))
  const stop = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === '停止')
  const err = document.querySelector('.error-card')
  const r = (el) => {
    if (!el) return null
    const box = el.getBoundingClientRect()
    return { top: Math.round(box.top), bottom: Math.round(box.bottom), visible: box.top < vh && box.bottom > 0 }
  }
  return {
    vh,
    state: document.querySelector('.status-badge')?.textContent?.trim() || '',
    errMsg: document.querySelector('.error-msg')?.textContent?.trim() || '',
    hasError: !!err,
    pause: r(pause),
    stop: r(stop),
  }
})()`

try {
  const recTarget = await waitTarget((t) => t.url.includes('view=recorder'))
  const rec = await connect(recTarget.webSocketDebuggerUrl)
  await rec.send('Runtime.enable')
  await waitEval(rec, `document.querySelector('.recorder-window')`, 20000)

  // 模拟矮窗口（收起/展开后录制台为 380×520）
  await rec.send('Emulation.setDeviceMetricsOverride', {
    width: 380, height: 520, deviceScaleFactor: 1, mobile: false,
  })
  await sleep(300)

  // 若已在录制则先停止
  const existing = await evaluate(rec, `(() => {
    const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === '停止')
    if (!b) return false
    b.click(); return true
  })()`)
  if (existing) await sleep(1500)

  // 从录制台开始录制（默认音频开启 -> 触发音频不可用错误）
  if (!(await evaluate(rec, `(() => {
    const b = [...document.querySelectorAll('button')].find(x => x.textContent.includes('开始录制'))
    if (!b) return false
    b.click(); return true
  })()`))) throw new Error('start button not found')

  // 等待录制状态与错误提示都出现
  await waitEval(rec, `(() => {
    const s = document.querySelector('.status-badge')?.textContent || ''
    return s.includes('正在录制') && !!document.querySelector('.error-card')
  })()`, 20000)
  await sleep(300)

  const state = await evaluate(rec, probe)
  console.log(`STATE=${JSON.stringify(state)}`)
  if (!state.hasError) throw new Error('expected audio-unavailable error card')
  if (!state.pause || !state.pause.visible) throw new Error('pause button not visible in viewport')
  if (!state.stop || !state.stop.visible) throw new Error('stop button not visible in viewport')

  // 验证停止按钮真正可用：点击后状态回到准备就绪
  await evaluate(rec, `(() => {
    const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === '停止')
    if (b) b.click()
  })()`)
  await waitEval(rec, `(() => {
    const s = document.querySelector('.status-badge')?.textContent || ''
    return s.includes('准备就绪')
  })()`, 20000)
  console.log('E2E RECORDER CONTROLS PASS')
  rec.close(); process.exit(0)
} catch (e) {
  console.error(`E2E RECORDER CONTROLS FAIL: ${e.stack || e}`)
  process.exit(1)
}
