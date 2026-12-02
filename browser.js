import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { platform as osPlatform } from 'node:os'
import { join, win32 as winPath } from 'node:path'

const DEFAULT_PORT = 9333

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

/**
 * 各平台常见的 Chromium 内核浏览器位置。
 * 优先用环境变量覆盖（BOSS_RADAR_CHROME / CHROME_PATH），方便装在非标准目录。
 */
export function chromeCandidates(options = {}) {
  const platform = options.platform || osPlatform()
  const env = options.env || process.env
  const list = []

  for (const key of ['BOSS_RADAR_CHROME', 'CHROME_PATH']) {
    const value = env[key]
    if (value) list.push(value)
  }

  if (platform === 'darwin') {
    list.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    )
  } else if (platform === 'win32') {
    const at = (...parts) => winPath.join(...parts)
    const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA, env['PROGRAMW6432']].filter(Boolean)
    for (const root of roots) {
      list.push(
        at(root, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        at(root, 'Google', 'Chrome Beta', 'Application', 'chrome.exe'),
        at(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        at(root, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
        at(root, 'Chromium', 'Application', 'chrome.exe'),
      )
    }
  } else {
    list.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/microsoft-edge',
      '/usr/bin/brave-browser',
      '/snap/bin/chromium',
    )
  }

  return [...new Set(list)]
}

export function chromeBinary(options = {}) {
  return chromeCandidates(options).find(path => path && existsSync(path)) || ''
}

function notFoundMessage(platform) {
  if (platform === 'win32') {
    return '本机没找到 Chrome / Edge。Windows 上一般装在 C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe；也可以设环境变量 BOSS_RADAR_CHROME 指向 chrome.exe。'
  }
  if (platform === 'darwin') {
    return '本机没找到 Chrome / Chromium / Edge。装一个 Chrome，或设 BOSS_RADAR_CHROME 指向可执行文件。'
  }
  return '本机没找到 Chrome / Chromium / Edge。用包管理器装一个（如 sudo apt install chromium），或设 BOSS_RADAR_CHROME 指向可执行文件。'
}

async function fetchJson(url, timeoutMs = 1500, init = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { ...init, signal: controller.signal })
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
  const platform = options.platform || osPlatform()
  const env = options.env || process.env
  const port = Number(options.port || env.BOSS_RADAR_CDP_PORT || DEFAULT_PORT)
  const profileDir = join(dataDir, 'chrome-profile')
  const stateFile = join(dataDir, 'chrome.json')

  function remember(patch) {
    try {
      let previous = {}
      try {
        previous = JSON.parse(readFileSync(stateFile, 'utf8'))
      } catch {}
      writeFileSync(stateFile, JSON.stringify({ ...previous, ...patch, at: Date.now() }, null, 2))
    } catch {}
  }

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
    if (version) {
      remember({ port, endpoint, platform, profileDir, dataDir, reused: true })
      return version
    }

    if (!launching) {
      launching = (async () => {
        const binary = chromeBinary({ platform, env })
        if (!binary) throw new Error(notFoundMessage(platform))
        mkdirSync(profileDir, { recursive: true })
        const child = spawn(
          binary,
          [
            `--user-data-dir=${profileDir}`,
            `--remote-debugging-port=${port}`,
            '--no-first-run',
            '--no-default-browser-check',
            // CalculateNativeWinOcclusion 会让 Windows 认为窗口被遮挡后暂停渲染，
            // 而我们把窗口挪到屏幕外，正好会触发它。
            '--disable-features=Translate,MediaRouter,CalculateNativeWinOcclusion',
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
          if (ready) {
            remember({ pid: child.pid || 0, binary, port, endpoint, platform, profileDir, dataDir, reused: false })
            return ready
          }
        }
        throw new Error(
          '采集浏览器启动失败：Chrome 没能打开调试端口 ' + port +
          '。如果机器是公司管控的，远程调试可能被策略禁用；也可以先手动关掉残留的采集浏览器再试。',
        )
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
      // Chrome 111+ 只接受 PUT；老版本只认 GET，两种都试一遍。
      page =
        (await fetchJson(`${endpoint}/json/new?about:blank`, 3000, { method: 'PUT' }).catch(() => null)) ||
        (await fetchJson(`${endpoint}/json/new?about:blank`, 3000).catch(() => null))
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
    await parkWindow(page.id)
  }

  /**
   * 把采集窗口挪到屏幕外，用户在桌面上看不到它。
   * Windows 有时会把负坐标夹回可见区域，夹住就退化成最小化。
   */
  async function parkWindow(target) {
    const wanted = { left: -2400, top: -2400, width: 1280, height: 900 }
    try {
      const found = await send('Browser.getWindowForTarget', { targetId: target })
      const windowId = found?.result?.windowId
      if (!windowId) return
      await send('Browser.setWindowBounds', { windowId, bounds: wanted })
      const after = await send('Browser.getWindowBounds', { windowId })
      const left = after?.result?.bounds?.left
      if (typeof left === 'number' && left > -1000) {
        await send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } })
        remember({ window: 'minimized' })
      } else {
        remember({ window: 'offscreen' })
      }
    } catch {
      remember({ window: 'unknown' })
    }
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
