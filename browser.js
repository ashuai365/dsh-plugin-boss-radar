import { spawn } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const CHROME_CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
]

const DEFAULT_PORT = 9333

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

export function chromeBinary() {
  return CHROME_CANDIDATES.find(path => existsSync(path)) || ''
}

async function fetchJson(url, timeoutMs = 1500) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { signal: controller.signal })
    if (!response.ok) return null
    return await response.json()
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/**
 * 独立的采集浏览器：用本机 Chrome + 单独 profile + CDP 驱动。
 * 不用 agent 浏览器，因为 BOSS 会识破自动化环境、把登录页打回 about:blank。
 */
export function createBrowser(options = {}) {
  const dataDir = options.dataDir
  const port = Number(options.port || DEFAULT_PORT)
  const profileDir = join(dataDir, 'chrome-profile')
  const stateFile = join(dataDir, 'chrome.json')

  let socket = null
  let sessionId = null
  let targetId = ''
  let messageId = 0
  const pending = new Map()
  let launching = null

  const endpoint = `http://127.0.0.1:${port}`

  async function ensureChrome() {
    if (launching) {
      await launching
    }
    const version = await fetchJson(`${endpoint}/json/version`)
    if (version) return version

    if (!launching) {
      launching = (async () => {
        const binary = chromeBinary()
        if (!binary) throw new Error('本机没找到 Chrome / Chromium / Edge，没法打开采集浏览器')
        mkdirSync(profileDir, { recursive: true })
        const child = spawn(
          binary,
          [
            `--user-data-dir=${profileDir}`,
            `--remote-debugging-port=${port}`,
            '--no-first-run',
            '--no-default-browser-check',
            '--disable-features=Translate,MediaRouter',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
            '--window-size=1280,900',
            '--window-position=-2400,-2400',
            'about:blank',
          ],
          { detached: true, stdio: 'ignore' },
        )
        child.unref()
        for (let i = 0; i < 80; i++) {
          await sleep(250)
          const ready = await fetchJson(`${endpoint}/json/version`)
          if (ready) return ready
        }
        throw new Error('采集浏览器启动失败，检查一下 Chrome 是否被系统拦住了')
      })()
    }
    try {
      return await launching
    } finally {
      launching = null
    }
  }

  async function attach() {
    if (socket && sessionId) return
    const version = await ensureChrome()
    const list = (await fetchJson(`${endpoint}/json/list`)) || []
    let page = list.find(item => item.type === 'page' && !item.url.startsWith('devtools://'))
    if (!page) {
      const created = await fetchJson(`${endpoint}/json/new?about:blank`, 3000).catch(() => null)
      page = created || null
    }
    if (!page) throw new Error('采集浏览器里没有可用的标签页')

    socket = new WebSocket(version.webSocketDebuggerUrl)
    await new Promise((resolve, reject) => {
      socket.onopen = resolve
      socket.onerror = () => reject(new Error('连不上采集浏览器的调试端口'))
      socket.onclose = () => {
        socket = null
        sessionId = null
      }
    })
    socket.onmessage = event => {
      let message
      try {
        message = JSON.parse(event.data)
      } catch {
        return
      }
      if (message.id && pending.has(message.id)) {
        pending.get(message.id)(message)
        pending.delete(message.id)
      }
    }
    const attached = await send('Target.attachToTarget', { targetId: page.id, flatten: true })
    sessionId = attached?.result?.sessionId || ''
    targetId = page.id
    if (!sessionId) throw new Error('连不上采集浏览器的页面')
    await send('Page.enable', {}, sessionId)
  }

  function send(method, params = {}, session) {
    return new Promise((resolve, reject) => {
      if (!socket) {
        reject(new Error('采集浏览器没连上'))
        return
      }
      const id = ++messageId
      const timer = setTimeout(() => {
        pending.delete(id)
        reject(new Error(`采集浏览器没响应（${method}）`))
      }, 30000)
      pending.set(id, message => {
        clearTimeout(timer)
        if (message.error) {
          reject(new Error(message.error.message || method))
          return
        }
        resolve(message)
      })
      socket.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }))
    })
  }

  async function evaluate(expression) {
    await attach()
    const { result } = await send(
      'Runtime.evaluate',
      { expression, returnByValue: true, awaitPromise: true },
      sessionId,
    )
    if (result?.exceptionDetails) {
      const details = result.exceptionDetails
      const reason = details.exception?.description || details.exception?.value || details.text
      throw new Error(String(reason || '页面脚本执行失败').slice(0, 300))
    }
    return result?.result?.value
  }

  async function navigate(url, settleMs = 1200) {
    await attach()
    await send('Page.navigate', { url }, sessionId)
    await sleep(settleMs)
    return evaluate('location.href')
  }

  async function click(x, y) {
    await attach()
    const point = { x: Math.round(x), y: Math.round(y) }
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point, button: 'none' }, sessionId)
    await sleep(80)
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 }, sessionId)
    await sleep(70)
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 }, sessionId)
    await sleep(600)
    return true
  }

  async function screenshot() {
    await attach()
    const { result } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80, fromSurface: false }, sessionId)
    const data = result?.data || ''
    if (!data) throw new Error('没截到采集浏览器的画面')
    return `data:image/jpeg;base64,${data}`
  }

  async function viewport() {
    await attach()
    const { result } = await send('Runtime.evaluate', {
      expression: '({ w: window.innerWidth, h: window.innerHeight })',
      returnByValue: true,
    }, sessionId)
    return result?.result?.value || { w: 1280, h: 900 }
  }

  return {
    dataDir,
    port,
    profileDir,
    stateFile,
    endpoint,
    attach,
    ensureChrome,
    evaluate,
    navigate,
    click,
    screenshot,
    viewport,
    close() {
      try {
        socket?.close()
      } catch {}
      socket = null
      sessionId = null
    },
  }
}
