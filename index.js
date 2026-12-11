import { homedir } from 'node:os'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { appendFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { CITY_CODES, createStore } from './store.js'
import { createBrowser } from './browser.js'

export const name = 'boss-radar'
export const inject = ['connection', 'tools']

const ROOT = fileURLToPath(new URL('.', import.meta.url))
const DATA_DIR = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'boss-radar')
const PLAYBOOK = join(ROOT, 'skill.md')
const HTTP_LOG = join(DATA_DIR, 'http.log')
const plain = value => JSON.parse(JSON.stringify(value === undefined ? null : value))

function logHit(line) {
  appendFile(HTTP_LOG, `${new Date().toISOString()} ${line}\n`).catch(() => {})
}

const json = (data, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })

function failure(error) {
  const message = error instanceof Error ? error.message : String(error)
  return json({ error: message }, 400)
}

function playbookText() {
  try {
    const text = readFileSync(PLAYBOOK, 'utf8')
    return text.replace(/^---\n[\s\S]*?\n---\n/, '').trim()
  } catch {
    return '采集流程见插件目录里的 skill.md。'
  }
}


const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

// BOSS 按访问频率风控：一轮采集之后至少隔这么久才允许再跑（可用 force 绕过）。
const COLLECT_COOLDOWN_MS = 8 * 60 * 1000

const browser = createBrowser({ dataDir: DATA_DIR })

const READ_EXPR = String.raw`(() => {
  const body = document.body ? document.body.innerText : ''
  const href = location.href
  const security = href.includes('_security_check')
  const wall = /验证码登录|扫码登录|APP扫码登录/.test(body) || href.includes('/web/user')
  const list = !!document.querySelector('a[href*="/job_detail/"]')
  const loggedOut = body.indexOf('立即登录') >= 0 || body.indexOf('登录/注册') >= 0 || !!document.querySelector('.header-login, .login-btn, [ka*="header-login"]')
  const verify = /安全验证|异常访问行为|完成验证/.test(body) || href.indexOf('/verify') >= 0
  const nameNode = document.querySelector('.nav-figure .name, .user-nav .name, [class*=nav-figure] .name')
  const ok = list && !wall && !loggedOut && !verify
  return { url: href, security, verify, wall, list, loggedOut, ok, name: nameNode ? String(nameNode.textContent || '').trim().slice(0, 20) : '' }
})()`

const READ_CARDS_EXPR = String.raw`(() => {
  const norm = t => String(t || '').replace(/\s+/g, ' ').trim()
  const items = []
  document.querySelectorAll('li.job-card-box').forEach(li => {
    const a = li.querySelector('a.job-name')
    const href = a ? a.getAttribute('href') || '' : ''
    const tags = [...li.querySelectorAll('ul.tag-list li')].map(x => norm(x.textContent))
    const locNode = li.querySelector('.company-location')
    const loc = norm(locNode ? locNode.textContent : '')
    const parts = loc.split('·')
    items.push({
      id: (href.match(/job_detail\/([^.]+)\.html/) || [])[1] || '',
      title: norm(a ? a.textContent : ''),
      company: norm((li.querySelector('.boss-name') || {}).textContent),
      city: parts[0] || '',
      district: parts[1] || '',
      experience: tags[0] || '',
      education: tags[1] || '',
      skills: tags.slice(2),
      url: href ? 'https://www.zhipin.com' + href : ''
    })
  })
  return items.filter(x => x.id)
})()`

const READ_DETAIL_EXPR = String.raw`(() => {
  const norm = t => String(t || '').replace(/\s+/g, ' ').trim()
  const uniq = list => list.filter((x, i) => list.indexOf(x) === i)
  const lines = sel => {
    const el = document.querySelector(sel)
    return el ? el.innerText.split('\n').map(x => x.trim()).filter(Boolean) : []
  }
  const banner = lines('.job-banner')
  const bannerText = banner.join(' ')
  const salaryMatch = bannerText.match(/(\d+(?:-\d+)?K)/)
  const salary = salaryMatch ? salaryMatch[1] : ''
  const headLine = banner.find(x => /\dK/.test(x)) || ''
  const title = norm(headLine.replace(/\d+(?:-\d+)?K.*$/, '').replace(/招聘中/g, '')) || norm((document.querySelector('.job-title') || {}).innerText)
  const metaLine = banner.find(x => /年|应届|经验不限/.test(x) && /本科|大专|硕士|博士|中专|高中|学历不限/.test(x)) || ''
  const tokens = metaLine.split(/\s+/).filter(Boolean)
  const experience = tokens.find(x => /^(\d+-\d+年|经验不限|应届|\d+年以内)$/.test(x)) || ''
  const education = tokens.find(x => /^(本科|大专|硕士|博士|中专\/中技|高中|学历不限)$/.test(x)) || ''
  const city = tokens.find(x => /市$|^[\u4e00-\u9fa5]{2,4}$/.test(x) && x !== experience && x !== education) || ''
  const bossNameLines = lines('.job-boss-info .name')
  const bossAttr = lines('.boss-info-attr')
  const bossName = (bossNameLines[0] || '').split(/\s+/)[0] || ''
  const fromName = bossNameLines.join(' ')
  const bossAttrText = bossAttr.join(' ')
  const active = (fromName + ' ' + bossAttrText).match(/(刚刚活跃|今日活跃|3日内活跃|本周活跃|本月活跃|半年前活跃|离线|在线)/)
  const sider = lines('.sider-company').filter(x => x !== '公司基本信息' && x !== '查看全部职位')
  const companyName = sider[0] || ''
  const rest = sider.slice(1)
  const stage = rest.find(x => /未融资|不需要融资|天使轮|A轮|B轮|C轮|D轮|已上市|融资/.test(x)) || ''
  const companyScale = rest.find(x => /人以上|人以下|\d+-\d+人/.test(x)) || ''
  const industry = rest.find(x => x !== stage && x !== companyScale && x.length <= 12 && !/公司介绍|查看/.test(x)) || ''
  return {
    salary,
    title,
    experience,
    education,
    city,
    bossName,
    bossCompany: bossAttr[0] || '',
    bossTitle: bossAttr[bossAttr.length - 1] && bossAttr[bossAttr.length - 1] !== '·' ? bossAttr[bossAttr.length - 1] : '',
    bossActive: active ? active[1] : '',
    jd: (lines('.job-sec-text').join('\n') || '').slice(0, 3000),
    skills: uniq([...document.querySelectorAll('.job-keyword-list li')].map(x => norm(x.textContent)).filter(x => x && x.length <= 12 && !/直聘|kanzhun|BOSS/i.test(x))).slice(0, 12),
    welfare: uniq([...document.querySelectorAll('.job-tags span')].map(x => norm(x.textContent)).filter(Boolean)).slice(0, 12),
    industry,
    companyScale,
    companyStage: stage,
    address: lines('.job-location .location-address').join(' ') || lines('.location-address').join(' ')
  }
})()`

const CLICK_LOGIN_EXPR = String.raw`(() => {
  const a = document.querySelector('[ka*=header-login], .header-login, a[href*="/web/user"]')
  if (!a) return 'none'
  a.click()
  return 'clicked'
})()`

function loginReason(page) {
  if (!page) return 'unknown'
  if (page.ok) return ''
  if (page.verify || page.security) return 'verify'
  if (page.wall || page.loggedOut) return 'login'
  return 'unknown'
}

async function readPage() {
  return (await browser.evaluate(READ_EXPR)) || { url: '', ok: false, wall: false, verify: false }
}

/**
 * BOSS 直接打开登录地址会自毁成 about:blank；从首页点「登录/注册」进来才正常。
 */
async function openLoginPage() {
  const current = await readPage()
  if (String(current.url || '').includes('/web/user')) return current
  if (!String(current.url || '').includes('zhipin.com')) {
    await browser.navigate('https://www.zhipin.com/beijing/', 1500)
  }
  await browser.evaluate(CLICK_LOGIN_EXPR)
  await sleep(2200)
  return readPage()
}

async function captureScreen(store) {
  const page = await openLoginPage()
  const [image, size] = await Promise.all([browser.screenshot(), browser.viewport()])
  await store.setLogin({ ok: page.ok, name: page.name, reason: loginReason(page) })
  return { image, page, viewport: size }
}

async function sendClick(x, y) {
  await browser.click(x, y)
  return true
}

async function probeLogin(store, options = {}) {
  const raise = options.raise === true
  const page = raise ? await openLoginPage() : await readPage()
  const login = await store.setLogin({ ok: page.ok === true, name: page.name || '', reason: loginReason(page) })
  return {
    login,
    page: {
      url: page.url || '',
      wall: page.wall === true,
      list: page.list === true,
      security: page.security === true,
      verify: page.verify === true,
      loggedOut: page.loggedOut === true,
    },
  }
}

function formatValue(value) {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'number') return String(value)
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function jobLine(job) {
  const parts = [job.title, job.company, job.salary, job.city, job.bossActive].filter(Boolean)
  return `- ${parts.join(' · ')}${job.match ? `（匹配 ${job.match}）` : ''}`
}

function renderToolResult(value) {
  if (!value || typeof value !== 'object') return String(value ?? '')
  if (value.error) return `出错：${value.error}`
  if (value.operation === 'mark') {
    const label = { applied: '已投', maybe: '再看看', ignored: '不想投' }[value.mark]
    const marks = value.marks || {}
    const head = label ? `已标记：${label}。` : '已取消标记。'
    return `${head}未处理 ${marks.unmarked ?? 0}，再看看 ${marks.maybe ?? 0}，已投 ${marks.applied ?? 0}，不想投 ${marks.ignored ?? 0}。`
  }
  if (value.operation === 'auto') {
    const auto = value.auto || {}
    if (auto.enabled === false) return '每日自动采集：关。'
    const last = auto.lastRunAt ? `上次自动跑：${new Date(auto.lastRunAt).toLocaleString('zh-CN')}` : '今天还没跑过'
    return `每日自动采集：开，每天 ${auto.time} 跑一轮；${last}${auto.lastError ? `；上次没跑成：${auto.lastError}` : ''}。`
  }
  if (value.operation === 'ingest' || value.operation === 'import') {
    const lines = [
      `已写入：新增 ${value.added}，更新 ${value.updated}，标记下架 ${value.gone}，跳过 ${value.skipped}；库内共 ${value.stored} 条。`,
    ]
    if (value.fresh?.length) lines.push('本轮首次出现：', ...value.fresh.map(item => `- ${item}`))
    if (value.hint) lines.push(value.hint)
    return lines.join('\n')
  }
  if (value.operation === 'state' || value.operation === 'jobs') {
    const stats = value.stats || {}
    const marks = stats.marks || {}
    const stale = stats.lastRunDays === null ? '还没采过' : stats.lastRunDays >= 1 ? `上次采集 ${stats.lastRunDays} 天前` : '今天采过'
    const lines = [
      `在招 ${stats.active ?? 0} / 库内 ${stats.total ?? 0}；今天新增 ${stats.todayNew ?? 0}，采集时在线 ${stats.hotToday ?? 0}（${stale}）；已投 ${marks.applied ?? 0}，再看看 ${marks.maybe ?? 0}，不想投 ${marks.ignored ?? 0}。`,
    ]
    if (value.specs?.length) {
      lines.push('关注条件：')
      for (const spec of value.specs) {
        lines.push(`- [${spec.id}] ${spec.name}｜${spec.keywords.join('、')}｜${spec.cities.join('、')}｜${spec.salaryMin}K 以上｜${spec.activeWithin}活跃`)
      }
    }
    if (value.jobs?.length) {
      lines.push(`岗位（${value.jobs.length} 条）：`, ...value.jobs.map(jobLine))
    }
    if (value.runs?.length) {
      const last = value.runs[0]
      lines.push(`最近一次采集：${new Date(last.at).toLocaleString('zh-CN')}，新增 ${last.added}，更新 ${last.updated}，下架 ${last.gone}`)
    }
    return lines.join('\n')
  }
  if (value.operation === 'login') {
    const login = value.login || {}
    if (login.ok) return `BOSS 账号已登录${login.name ? `（${login.name}）` : ''}，可以直接采集。`
    if (login.reason === 'verify') {
      return 'BOSS 现在返回的是安全验证页（当前 IP 被判定异常访问，需要人点验证）：请让用户点左侧栏「资料库」（改过名字就是他改的名字）右上角「连接 BOSS」，在弹出的面板里把安全验证点掉、再扫码登录，然后回我一声。停下来等用户，不要自己反复刷新或换页面。'
    }
    return 'BOSS 账号未登录：请让用户点左侧栏「资料库」（改过名字就是他改的名字）右上角「连接 BOSS」，在弹出的面板里直接扫码登录（画面就在面板里，不用开别的浏览器），登录好回我一声。说完就停下来等用户，不要自己反复打开或切换 BOSS 页面。'
  }
  if (value.operation === 'spec') {
    return `关注条件已保存：${value.spec?.name ?? ''}（${value.spec?.id ?? ''}）`
  }
  if (value.operation === 'reset') return '数据已清空。'
  const entries = Object.entries(value).map(([key, item]) => `${key}: ${formatValue(item)}`)
  return entries.join('\n')
}

async function collectOnce(store, args = {}) {
  const snapshot = await store.state()
  const spec = snapshot.specs.find(item => item.id === args.specId) || snapshot.specs[0]
  if (!spec) throw new Error('还没有关注条件，先用 operation=spec 建一个')
  const page = await readPage()
  if (!page.ok) {
    await openLoginPage()
    const after = await readPage()
    await store.setLogin({ ok: after.ok, name: after.name, reason: after.ok ? '' : (after.verify ? 'verify' : 'login') })
    if (!after.ok) return { operation: 'collect', blocked: true, page: after, login: (await store.state()).settings.login }
  }
  const lastRunAt = Number(snapshot.settings?.lastRunAt) || 0
  const coolLeft = lastRunAt + COLLECT_COOLDOWN_MS - Date.now()
  if (coolLeft > 0 && args.force !== true) {
    return plain({
      operation: 'collect',
      cooling: true,
      waitMin: Math.ceil(coolLeft / 60000),
      hint: `刚采过一轮，休息 ${Math.ceil(coolLeft / 60000)} 分钟再采。BOSS 会按访问频率风控，连采容易触发验证码甚至限制账号；确实要立刻再采，传 force:true。`,
    })
  }
  const limit = Number(args.detailLimit) > 0 ? Math.min(Number(args.detailLimit), 30) : (spec.detailLimit || 12)
  const cities = Array.isArray(args.cities) && args.cities.length ? args.cities : spec.cities
  const latest = await store.state()
  const byId = new Map(latest.jobs.map(job => [job.id, job]))
  const collected = []
  const notes = []
  const listed = []
  let truncated = false
  for (const cityName of cities) {
    const code = CITY_CODES[cityName] || cityName
    let pageCount = 0
    for (const keyword of spec.keywords) {
      pageCount += 1
      if (pageCount > (spec.pageLimit || 3)) break
      const searchUrl = `https://www.zhipin.com/web/geek/jobs?query=${encodeURIComponent(keyword)}&city=${encodeURIComponent(code)}`
      await browser.navigate(searchUrl, 2200)
      const cards = (await browser.evaluate(READ_CARDS_EXPR)) || []
      const list = Array.isArray(cards) ? cards : []
      for (const card of list) listed.push(card.id)
      if (list.length >= 30 || list.length === 0) truncated = true
      const unknown = list.filter(card => !byId.has(card.id))
      const missing = list.filter(card => { const old = byId.get(card.id); return old && !old.salaryLow })
      const stale = list.filter(card => { const old = byId.get(card.id); return old && old.salaryLow && Date.now() - old.lastSeenAt > 3 * 86400000 })
      const fresh = [...unknown, ...missing, ...stale].slice(0, limit)
      notes.push(`${cityName}·${keyword}：列表 ${list.length} 条，取 ${fresh.length} 条（新 ${unknown.length}）`)
      for (const card of fresh) {
        await sleep(900 + Math.round(Math.random() * 1400))
        await browser.navigate(card.url, 1900)
        const detail = await browser.evaluate(READ_DETAIL_EXPR)
        const merged = {
          ...card,
          ...(detail || {}),
          id: card.id,
          title: (detail && detail.title) || card.title,
          company: card.company,
          city: card.city,
          district: card.district,
          url: card.url,
          skills: (detail && detail.skills && detail.skills.length ? detail.skills : card.skills),
        }
        collected.push(merged)
      }
      if (collected.length >= limit * 2) break
    }
  }
  const result = await store.ingest({ specId: spec.id, jobs: collected, seenIds: listed, complete: false, note: notes.join('；') })
  return plain({ operation: 'collect', collected: collected.length, spec: spec.name, notes, result })
}

// 同一时间只允许一轮采集：自动、定时、面板按钮共用一个开关
let collectBusy = false

/**
 * 每天自己采一轮。跑在插件进程里 —— DSH 开着才会跑，关机期间错过的那轮开机后补一次。
 * 登录状态不对就记一笔等人，不在后台硬撞 BOSS 的风控。
 */
async function runAuto(store) {
  if (collectBusy) return { skipped: "running" }
  collectBusy = true
  try {
    const current = await store.state()
    const login = current.settings.login || {}
    if (login.ok !== true) return await store.recordAuto({ ok: false, error: "BOSS 未登录，等你在面板里扫码" })
    const result = await collectOnce(store, {})
    const error = result?.blocked ? "BOSS 需要重新登录或安全验证" : result?.error || ""
    return await store.recordAuto({ ok: !error, error })
  } catch (error) {
    return await store.recordAuto({ ok: false, error: error instanceof Error ? error.message : String(error) })
  } finally {
    collectBusy = false
  }
}

function registerTool(ctx, store) {
  return ctx.tools.register({
    name: 'boss_radar',
    description: [
      'BOSS 求职雷达：保存和查询从 BOSS 直聘采集来的岗位数据。',
      'operation=state 读关注条件+岗位+统计；jobs 按条件筛选；ingest 批量写入；spec 新建/修改关注条件；',
      'collect 直接采一轮（插件自带的采集浏览器会自己打开列表页和详情页，返回新增/更新条数）；',
      'login 检查登录状态（未登录时把登录页留在面板里）；mark 标记岗位（applied 已投 / maybe 再看看 / ignored 不想投）；auto 看或改每日自动采集（默认每天 08:30 自己跑一轮）；browse 手动打开页面或执行页面脚本；reset 清空。',
      '采集不用你开浏览器、不用 read 别的文件，直接 collect；只有登录要人等（面板里扫码一次即可）。采集有频率保护：一轮结束后 8 分钟内再调会返回 cooling，只有用户明确要求立刻重采时才传 force。',
      '注意：BOSS 不提供发布时间，插件用「首次发现时间」表示新旧，不要自己编造发布时间。',
    ].join(''),
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['operation'],
      properties: {
        operation: { type: 'string', enum: ['state', 'jobs', 'ingest', 'spec', 'reset', 'import', 'login', 'browse', 'collect', 'mark', 'auto'], description: '要执行的动作；login 检查登录状态；collect 按关注条件真实采一轮（打开列表页 + 逐个详情页）；mark 标记已投/不想投/再看看；auto 看或改每日自动采集；browse 手动打开页面 / 执行页面脚本' },
        id: { type: 'string', description: 'mark：岗位 id' },
        mark: { type: 'string', enum: ['applied', 'maybe', 'ignored', ''], description: 'mark：applied 已投 / maybe 再看看 / ignored 不想投 / 空字符串取消标记；jobs：按标记过滤' },
        enabled: { type: 'boolean', description: 'auto：是否开启每日自动采集' },
        time: { type: 'string', description: 'auto：每天几点采，HH:MM，默认 08:30' },
        reset: { type: 'boolean', description: 'auto：重置今天已跑过的记录，让它马上可以再跑' },
        path: { type: 'string', description: 'import：本地 JSON 文件路径，内容为岗位数组或 { collectedAt, jobs }' },
        url: { type: 'string', description: 'browse：要打开的地址（留空表示不跳转）' },
        wait: { type: 'number', description: 'browse：跳转后等页面加载的毫秒数，默认 1600' },
        script: { type: 'string', description: 'browse：在页面里执行并返回 JSON 的 JS 表达式，例如 (() => document.title)()' },
        cities: { type: 'array', description: 'collect：要采的城市列表，留空用关注条件里的', items: { type: 'string' } },
        detailLimit: { type: 'number', description: 'collect：每个关键词最多打开几个详情页，默认 12' },
        force: { type: 'boolean', description: 'collect：忽略 8 分钟冷却立刻再采（会提高 BOSS 风控概率，慎用）' },
        specId: { type: 'string', description: '关注条件 id；state/jobs 不填表示全部，ingest 默认用第一条' },
        city: { type: 'string', description: 'jobs：按城市过滤' },
        direction: { type: 'string', description: 'jobs：按业务方向过滤' },
        keyword: { type: 'string', description: 'jobs：在职位/公司/JD 里搜关键词' },
        activeWithin: { type: 'string', enum: ['刚刚', '今日', '3日内', '本周', '本月'], description: 'jobs：招聘者活跃度下限' },
        includeGone: { type: 'boolean', description: 'jobs：是否包含已下架岗位' },
        limit: { type: 'number', description: 'jobs：最多返回多少条，默认 40' },
        complete: { type: 'boolean', description: 'ingest：本轮是否完整翻完了所有页' },
        jobs: {
          type: 'array',
          description: 'ingest：采集到的岗位。字段 id/title/company/salary/city/district/experience/education/industry/companyScale/skills/welfare/bossName/bossTitle/bossActive/url/jd/address',
          items: { type: 'object', additionalProperties: true },
        },
        note: { type: 'string', description: 'ingest：本轮采集说明' },
        spec: {
          type: 'object',
          additionalProperties: true,
          description: 'spec：关注条件。name/keywords/cities/salaryMin/directions/exclude/activeWithin/pageLimit/detailLimit；带 id 为修改，不带为新建',
        },
        scope: { type: 'string', enum: ['data', 'all'], description: 'reset：data 只清岗位和采集记录，all 连关注条件一起清' },
      },
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => [{ type: 'text', text: renderToolResult(value) }],
    },
    async execute(args = {}) {
      const operation = args.operation
      try {
        if (operation === 'state') {
          const state = await store.state()
          return { operation, specs: state.specs, stats: state.stats, runs: state.runs.slice(0, 5) }
        }
        if (operation === 'jobs') {
          const state = await store.state()
          const minLevel = { 刚刚: 5, 今日: 4, '3日内': 3, 本周: 2, 本月: 1 }[args.activeWithin] ?? -1
          const keyword = String(args.keyword || '').toLowerCase()
          const limit = Math.min(200, Math.max(1, Number(args.limit) || 40))
          const jobs = state.jobs
            .filter(job => (args.includeGone ? true : job.status === 'active'))
            .filter(job => (args.specId ? job.specIds?.includes(args.specId) : true))
            .filter(job => (args.city ? job.city === args.city : true))
            .filter(job => (args.direction ? job.direction === args.direction : true))
            .filter(job => (args.mark !== undefined && args.mark !== null ? (job.mark || '') === args.mark : true))
            .filter(job => (args.activeWithin ? job.activeLevel >= minLevel : true))
            .filter(job =>
              keyword
                ? [job.title, job.company, job.jd, (job.skills || []).join(' ')].join(' ').toLowerCase().includes(keyword)
                : true,
            )
            .slice(0, limit)
          return { operation, stats: state.stats, total: jobs.length, jobs }
        }
        if (operation === 'ingest') {
          const result = await store.ingest(args)
          return { operation, ...result }
        }
        if (operation === 'spec') {
          const spec = await store.upsertSpec(args.spec || args)
          return { operation, spec }
        }
        if (operation === 'import') {
          const path = String(args.path || '')
          if (!path) return { error: 'import 需要 path（本地 JSON 文件）' }
          const parsed = JSON.parse(readFileSync(path, 'utf8'))
          const jobs = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.jobs) ? parsed.jobs : []
          if (!jobs.length) return { error: '文件里没有岗位数组' }
          const result = await store.ingest({
            jobs,
            specId: args.specId,
            complete: args.complete === true,
            note: args.note || `从 ${path} 导入 ${jobs.length} 条`,
            collectedAt: args.collectedAt ?? parsed?.collectedAt,
          })
          return { operation, ...result }
        }
        if (operation === 'login') {
          let result = await probeLogin(store, { raise: args.raise === true })
          if (!result.login.ok && args.raise !== true) {
            result = await probeLogin(store, { raise: true })
          }
          return { operation, ...result }
        }
        if (operation === 'collect') {
          return plain(await collectOnce(store, args))
        }
        if (operation === 'mark') {
          const id = String(args.id || '')
          if (!id) return { error: 'mark 需要 id：岗位 id 从 state 或 jobs 里取' }
          const result = await store.markJob(id, args.mark)
          if (!result) return { error: `没有这条岗位：${id}` }
          return { operation, ...result }
        }
        if (operation === 'auto') {
          if (args.enabled === undefined && args.time === undefined && args.reset !== true) {
            const snapshot = await store.state()
            return { operation, auto: snapshot.stats.auto }
          }
          const auto = await store.updateAuto({ enabled: args.enabled, time: args.time, reset: args.reset })
          return { operation, auto }
        }
        if (operation === 'browse') {
          const url = typeof args.url === 'string' ? args.url.trim() : ''
          const wait = Number(args.wait) > 0 ? Math.min(Number(args.wait), 20000) : 1600
          if (url) await browser.navigate(url, wait)
          const page = await readPage()
          let result = null
          if (typeof args.script === 'string' && args.script.trim()) {
            result = await browser.evaluate(args.script)
          }
          return { operation, page, result }
        }
        if (operation === 'reset') {
          await store.reset(args.scope || 'data')
          return { operation, scope: args.scope || 'data' }
        }
        return { error: `未知的 operation: ${operation}` }
      } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) }
      }
    },
  })
}

function registerRoutes(ctx, store) {
  const routes = [
    {
      path: '/api/boss-radar.state',
      methods: ['GET', 'POST'],
      requestBody: 'buffered',
      async fetch() {
        return json(await store.state())
      },
    },
    {
      path: '/api/boss-radar.ingest',
      methods: ['POST'],
      requestBody: 'buffered',
      async fetch(request) {
        try {
          return json(await store.ingest(await request.json()))
        } catch (error) {
          return failure(error)
        }
      },
    },
    {
      path: '/api/boss-radar.spec',
      methods: ['POST'],
      requestBody: 'buffered',
      async fetch(request) {
        try {
          const body = await request.json()
          if (body?.op === 'remove') return json({ removed: await store.removeSpec(String(body.id || '')) })
          return json({ spec: await store.upsertSpec(body || {}) })
        } catch (error) {
          return failure(error)
        }
      },
    },
    {
      path: '/api/boss-radar.reset',
      methods: ['POST'],
      requestBody: 'buffered',
      async fetch(request) {
        try {
          const body = await request.json().catch(() => ({}))
          return json({ ok: await store.reset(body?.scope === 'all' ? 'all' : 'data') })
        } catch (error) {
          return failure(error)
        }
      },
    },
    {
      path: '/api/boss-radar.collect',
      methods: ['POST'],
      requestBody: 'buffered',
      async fetch(request) {
        try {
          const body = await request.json().catch(() => ({}))
          if (collectBusy) return json({ started: false, busy: true })
          collectBusy = true
          collectOnce(store, { force: body?.force === true })
            .catch(error => logHit('collect failed ' + (error instanceof Error ? error.message : String(error))))
            .finally(() => { collectBusy = false })
          return json({ started: true })
        } catch (error) {
          collectBusy = false
          return failure(error)
        }
      },
    },
    {
      path: '/api/boss-radar.mark',
      methods: ['POST'],
      requestBody: 'buffered',
      async fetch(request) {
        try {
          const body = await request.json().catch(() => ({}))
          const result = await store.markJob(String(body?.id || ''), String(body?.mark || ''))
          if (!result) return json({ error: '没有这条岗位' }, 404)
          return json(result)
        } catch (error) {
          return failure(error)
        }
      },
    },
    {
      path: '/api/boss-radar.auto',
      methods: ['POST'],
      requestBody: 'buffered',
      async fetch(request) {
        try {
          const body = await request.json().catch(() => ({}))
          return json({ auto: await store.updateAuto(body || {}) })
        } catch (error) {
          return failure(error)
        }
      },
    },
    {
      path: '/api/boss-radar.settings',
      methods: ['POST'],
      requestBody: 'buffered',
      async fetch(request) {
        try {
          const body = await request.json().catch(() => ({}))
          return json({ settings: await store.updateSettings(body || {}) })
        } catch (error) {
          return failure(error)
        }
      },
    },
    {
      path: '/api/boss-radar.login',
      methods: ['POST'],
      requestBody: 'buffered',
      async fetch(request) {
        try {
          const body = await request.json().catch(() => ({}))
          return json(await probeLogin(store, { raise: body?.raise === true }))
        } catch (error) {
          return failure(error)
        }
      },
    },
    {
      path: '/api/boss-radar.screen',
      methods: ['GET', 'POST'],
      requestBody: 'buffered',
      async fetch(request) {
        try {
          const body = await request.json().catch(() => ({}))
          if (body && body.refresh) {
            await browser.navigate('https://www.zhipin.com/beijing/', 1200)
            await openLoginPage()
          }
          return json(await captureScreen(store))
        } catch (error) {
          return failure(error)
        }
      },
    },
    {
      path: '/api/boss-radar.click',
      methods: ['POST'],
      requestBody: 'buffered',
      async fetch(request) {
        try {
          const body = await request.json().catch(() => ({}))
          const x = Number(body?.x)
          const y = Number(body?.y)
          if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('缺少点击坐标')
          await sendClick(x, y)
          return json({ ok: true })
        } catch (error) {
          return failure(error)
        }
      },
    },
    {
      path: '/api/boss-radar.playbook',
      methods: ['GET', 'POST'],
      requestBody: 'buffered',
      async fetch() {
        return json({ text: playbookText(), dataDir: DATA_DIR })
      },
    },
  ]

  return ctx.effect(() => {
    const disposers = routes.map(route =>
      ctx.connection.fetch.register({
        path: route.path,
        methods: route.methods,
        requestBody: route.requestBody || 'buffered',
        fetch: async request => {
          try {
            const response = await route.fetch(request)
            logHit(`${request.method} ${route.path} ${response.status}`)
            return response
          } catch (error) {
            logHit(`${request.method} ${route.path} throw ${error instanceof Error ? error.message : String(error)}`)
            throw error
          }
        },
      }),
    )
    return () => {
      for (const dispose of disposers) {
        if (typeof dispose === 'function') dispose()
      }
    }
  })
}

export function apply(ctx) {
  const store = createStore(DATA_DIR)
  registerRoutes(ctx, store)
  registerTool(ctx, store)
  ctx.effect(() => {
    const tick = () => {
      store.autoDue().then(due => { if (due) return runAuto(store) }).catch(() => {})
    }
    const timer = setInterval(tick, 60 * 1000)
    if (typeof timer.unref === "function") timer.unref()
    // 开机 / 插件加载后先补一次，处理关机期间错过的那轮
    const first = setTimeout(tick, 25 * 1000)
    if (typeof first.unref === "function") first.unref()
    return () => { clearInterval(timer); clearTimeout(first) }
  })
}
