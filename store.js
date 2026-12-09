import { readFile, writeFile, rename, mkdir } from 'node:fs/promises'
import { join } from 'node:path'

const DAY = 86400000

/** BOSS 的城市编码；采集时拼进搜索地址，缺的城市按同一规则查一次即可。 */
export const CITY_CODES = {
  全国: '100010000',
  北京: '101010100',
  天津: '101030100',
  上海: '101020100',
  广州: '101280100',
  深圳: '101280600',
  杭州: '101210100',
  成都: '101270100',
  南京: '101190100',
  武汉: '101200100',
  苏州: '101190400',
  西安: '101110100',
  重庆: '101040100',
  长沙: '101250100',
  郑州: '101180100',
  青岛: '101120200',
  合肥: '101220100',
  厦门: '101230100',
}

const DIRECTIONS = [
  ['AI / 大模型', /AI\b|AIGC|人工智能|大模型|智能体|agent|llm|算法|机器学习|NLP|多模态|RAG|提示词|语料/i],
  ['电商 / 零售', /电商|零售|商城|店铺|商家|GMV|带货|跨境|DTC|会员/i],
  ['供应链 / 物流', /供应链|履约|仓储|物流|仓配|采购|运配|配送/i],
  ['金融 / 支付', /金融|支付|风控|信贷|保险|证券|银行|理财|交易|清结算/i],
  ['企业服务 / SaaS', /SaaS|B端|B 端|企业服务|ERP|CRM|协同|办公|低代码|PaaS|中台/i],
  ['数据 / BI', /数据产品|数据平台|数据治理|\bBI\b|指标|数仓|分析平台|报表/i],
  ['教育 / 培训', /教育|课程|学习|培训|K12|考试|教研/i],
  ['出海 / 国际化', /出海|国际化|海外|跨境/i],
  ['本地生活 / 出行', /本地生活|到店|外卖|酒旅|出行|打车|地图/i],
  ['医疗 / 健康', /医疗|医药|健康|问诊|医院|器械/i],
  ['游戏 / 内容', /游戏|内容|社区|短视频|直播/i],
  ['汽车 / 硬件', /汽车|座舱|自动驾驶|硬件|机器人|IoT/i],
]

const ACTIVE_LEVELS = [
  [/刚刚|在线/, 5],
  [/今日|今天/, 4],
  [/3日内|三日内|3 日内/, 3],
  [/本周|一周内/, 2],
  [/本月|一月内/, 1],
  [/半年前|更早/, 0],
]

function clampText(value, max) {
  if (typeof value !== 'string') return ''
  const text = value.trim()
  return text.length > max ? text.slice(0, max) : text
}

function stringList(value, max = 12, itemMax = 40) {
  if (!Array.isArray(value)) return []
  const out = []
  for (const item of value) {
    const text = clampText(item, itemMax)
    if (text && !out.includes(text) && out.length < max) out.push(text)
  }
  return out
}

/** "25-40K·14薪" / "20-35K" / "30K以上" / "面议" → 结构化薪资。 */
export function parseSalary(text) {
  const salary = clampText(text, 60)
  if (!salary) return {}
  const months = salary.match(/·\s*(\d{1,2})\s*薪/)
  const range = salary.match(/(\d+(?:\.\d+)?)\s*[-–—~至]\s*(\d+(?:\.\d+)?)\s*[Kk千]/)
  const above = salary.match(/(\d+(?:\.\d+)?)\s*[Kk千]\s*以上/)
  const single = salary.match(/^(\d+(?:\.\d+)?)\s*[Kk千]/)
  const base = { salaryMonths: months ? Number(months[1]) : 12 }
  if (range) return { ...base, salaryLow: Number(range[1]), salaryHigh: Number(range[2]) }
  if (above) return { ...base, salaryLow: Number(above[1]), salaryHigh: null }
  if (single) return { ...base, salaryLow: Number(single[1]), salaryHigh: Number(single[1]) }
  return {}
}

export function activityLevel(text) {
  const value = clampText(text, 30)
  if (!value) return -1
  for (const [pattern, level] of ACTIVE_LEVELS) if (pattern.test(value)) return level
  return 0
}

export function classifyDirection(job) {
  const haystack = [job.title, job.direction, ...(job.tags || []), ...(job.skills || []), job.jd?.slice(0, 600)]
    .filter(Boolean)
    .join(' ')
  if (!haystack) return '其他'
  for (const [name, pattern] of DIRECTIONS) if (pattern.test(haystack)) return name
  return '其他'
}

export function classifySeniority(title) {
  const value = clampText(title, 80)
  if (/总监|VP|副总裁|总经理|负责人|head|director/i.test(value)) return '总监 / 负责人'
  if (/高级|资深|专家|senior|staff|principal/i.test(value)) return '高级'
  if (/经理|主管|manager|leader/i.test(value)) return '经理级'
  if (/助理|专员|初级|实习|校招|junior/i.test(value)) return '初级'
  return '中级'
}

/**
 * 匹配分只回答一件事：按你的关注条件，一条岗位值不值得先看。
 * 标题关键词不加分 —— 采集时就是用这些关键词搜的，每条都命中，加了等于没加。
 * 分数只当筛选门槛用，排序看招聘者活跃，不看它。
 */
function scoreOf(job, spec) {
  if (!spec) return 50
  const title = clampText(job.title, 80).toLowerCase()
  const jd = clampText(job.jd, 4000).toLowerCase()
  const floor = Number(spec.salaryMin) || 0
  let score = 30
  if (typeof job.salaryLow === 'number') {
    const mid = typeof job.salaryHigh === 'number' ? (job.salaryLow + job.salaryHigh) / 2 : job.salaryLow
    if (floor > 0 && job.salaryLow >= floor) score += 25 + Math.min(15, Math.round((mid - floor) * 1.2))
    else if (floor > 0 && typeof job.salaryHigh === 'number' && job.salaryHigh >= floor) score += 12
    else if (floor > 0) score -= 8
  } else {
    score -= 4
  }
  if ((spec.directions || []).includes(job.direction)) score += 15
  if ((spec.cities || []).includes(job.city)) score += 10
  for (const word of spec.exclude || []) {
    const bad = String(word).toLowerCase().trim()
    if (bad && (title.includes(bad) || jd.includes(bad))) score -= 30
  }
  return Math.max(0, Math.min(100, Math.round(score)))
}

function normalizeJob(raw, previous, spec) {
  const url = clampText(raw.url || raw.jobUrl || raw.link, 600)
  const id = clampText(raw.id || raw.jobId || url, 160)
  const salary = clampText(raw.salary, 60) || (previous?.salary ?? '')
  const salaryParts = parseSalary(salary)
  const title = clampText(raw.title || raw.jobName, 120)
  const job = {
    id,
    title,
    company: clampText(raw.company, 120),
    salary,
    ...salaryParts,
    city: clampText(raw.city, 30),
    district: clampText(raw.district || raw.area, 60),
    experience: clampText(raw.experience, 40),
    education: clampText(raw.education, 40),
    industry: clampText(raw.industry, 60),
    companyScale: clampText(raw.companyScale || raw.scale, 40),
    companyStage: clampText(raw.companyStage || raw.stage, 40),
    skills: stringList(raw.skills, 20, 30),
    welfare: stringList(raw.welfare, 20, 30),
    tags: stringList(raw.tags, 20, 30),
    bossName: clampText(raw.bossName || raw.hrName, 40),
    bossTitle: clampText(raw.bossTitle || raw.hrTitle, 60),
    bossActive: clampText(raw.bossActive || raw.activeText, 30),
    url,
    jd: clampText(raw.jd || raw.description, 12000),
    address: clampText(raw.address, 200),
    direction: clampText(raw.direction, 30),
    seniority: clampText(raw.seniority, 30),
    specIds: stringList(raw.specIds, 20, 40),
    firstSeenAt: 0,
    lastSeenAt: 0,
    seenCount: 0,
    misses: 0,
    status: 'active',
    mark: '',
    markAt: 0,
    salaryHistory: [],
  }
  job.direction = job.direction || classifyDirection(job)
  job.seniority = job.seniority || classifySeniority(job.title)
  job.match = scoreOf(job, spec)
  return job
}

function tidyIndustry(value) {
  const text = clampText(value, 40)
  if (!text) return ''
  if (text.length > 16) return ''
  if (/公司介绍|专注于|成立于|致力于|查看全部/.test(text)) return ''
  return text
}

function tidyExperience(value) {
  const text = clampText(value, 40)
  const hit = text.match(/(\d+-\d+年|经验不限|应届|\d+年以内)/)
  return hit ? hit[1] : text.slice(0, 12)
}

function tidyEducation(value) {
  const text = clampText(value, 40)
  const hit = text.match(/(本科|大专|硕士|博士|中专\/中技|高中|学历不限|初中)/)
  return hit ? hit[1] : ''
}

function tidyList(list) {
  const items = stringList(list, 24, 30)
  return items.filter((item, index) => items.indexOf(item) === index)
}

export const MARKS = ['applied', 'maybe', 'ignored']

export function sanitizeJob(job) {
  const next = { ...job }
  next.mark = MARKS.includes(next.mark) ? next.mark : ''
  next.markAt = next.mark ? Number(next.markAt) || 0 : 0
  next.industry = tidyIndustry(next.industry)
  next.experience = tidyExperience(next.experience)
  next.education = tidyEducation(next.education)
  next.skills = tidyList(next.skills)
  next.welfare = tidyList(next.welfare)
  next.tags = tidyList(next.tags)
  next.bossName = clampText(String(next.bossName || '').split(/\s+/)[0], 40)
  const parts = String(next.bossTitle || '').split('·').map(part => part.trim()).filter(Boolean)
  next.bossTitle = [...new Set(parts)].join(' · ').slice(0, 60)
  if (next.industry && next.company && next.industry === next.company) next.industry = ''
  return next
}

function mergeJob(previous, next, at) {
  const merged = { ...previous }
  for (const [key, value] of Object.entries(next)) {
    if (value === '' || value === null || value === undefined) continue
    if (Array.isArray(value) && value.length === 0) continue
    merged[key] = value
  }
  merged.firstSeenAt = previous.firstSeenAt || at
  merged.lastSeenAt = at
  merged.seenCount = (previous.seenCount || 1) + 1
  merged.misses = 0
  merged.status = 'active'
  merged.specIds = [...new Set([...(previous.specIds || []), ...(next.specIds || [])])]
  if (next.salaryLow !== previous.salaryLow || next.salaryHigh !== previous.salaryHigh || next.salary !== previous.salary) {
    const history = Array.isArray(previous.salaryHistory) ? previous.salaryHistory.slice(-20) : []
    history.push({ at, salary: next.salary, low: next.salaryLow ?? null, high: next.salaryHigh ?? null })
    merged.salaryHistory = history
  }
  return merged
}

function freshOf(job, now) {
  if (!job.firstSeenAt) return 'unknown'
  const age = (now - job.firstSeenAt) / DAY
  if (age < 1) return 'new'
  if (age <= 7) return 'week'
  if (age <= 30) return 'month'
  return 'old'
}

function median(values) {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2)
}

function tally(values) {
  const counts = new Map()
  for (const value of values) {
    if (!value) continue
    counts.set(value, (counts.get(value) || 0) + 1)
  }
  return [...counts.entries()].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
}

export function defaultSpec(at = Date.now()) {
  return {
    id: 'default',
    name: '产品经理 · 北京天津 · 25K 以上',
    keywords: ['产品经理', 'AI 产品经理', 'B 端产品经理'],
    cities: ['北京', '天津'],
    salaryMin: 25,
    directions: ['AI / 大模型', '电商 / 零售', '供应链 / 物流'],
    exclude: ['销售', '外包', '驻场'],
    activeWithin: '本周',
    pageLimit: 3,
    detailLimit: 12,
    enabled: true,
    createdAt: at,
    updatedAt: at,
  }
}

export const DEFAULT_LABEL = '求职雷达'

export const DEFAULT_AUTO = { enabled: true, time: '08:30' }

function emptyData() {
  const at = Date.now()
  return {
    version: 2,
    createdAt: at,
    specs: [defaultSpec(at)],
    jobs: {},
    runs: [],
    settings: {
      lastRunAt: 0,
      label: '',
      title: '',
      login: { checkedAt: 0, ok: null, name: '', reason: '' },
      auto: { ...DEFAULT_AUTO, lastRunAt: 0, lastAttemptAt: 0, lastError: '', running: false },
    },
  }
}

export function createStore(dir) {
  const file = join(dir, 'store.json')
  let data = null
  let loading = null
  let writing = Promise.resolve()

  async function readDisk() {
    try {
      const text = await readFile(file, 'utf8')
      const parsed = JSON.parse(text)
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.specs)) return emptyData()
      parsed.jobs = parsed.jobs && typeof parsed.jobs === 'object' ? parsed.jobs : {}
      for (const [key, value] of Object.entries(parsed.jobs)) parsed.jobs[key] = sanitizeJob(value)
      parsed.runs = Array.isArray(parsed.runs) ? parsed.runs : []
      parsed.settings = parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : { lastRunAt: 0, label: '', title: '' }
      parsed.settings.label = typeof parsed.settings.label === 'string' ? parsed.settings.label : ''
      parsed.settings.title = typeof parsed.settings.title === 'string' ? parsed.settings.title : ''
      const login = parsed.settings.login && typeof parsed.settings.login === 'object' ? parsed.settings.login : {}
      parsed.settings.login = {
        checkedAt: Number(login.checkedAt) || 0,
        ok: login.ok === true ? true : login.ok === false ? false : null,
        name: typeof login.name === 'string' ? login.name : '',
      }
      const auto = parsed.settings.auto && typeof parsed.settings.auto === 'object' ? parsed.settings.auto : {}
      parsed.settings.auto = {
        enabled: auto.enabled !== false,
        time: /^\d{1,2}:\d{2}$/.test(String(auto.time)) ? String(auto.time) : DEFAULT_AUTO.time,
        lastRunAt: Number(auto.lastRunAt) || 0,
        lastAttemptAt: Number(auto.lastAttemptAt) || 0,
        lastError: typeof auto.lastError === 'string' ? auto.lastError.slice(0, 120) : '',
      }
      parsed.version = 2
      return parsed
    } catch {
      return emptyData()
    }
  }

  async function load() {
    if (data) return data
    if (!loading) loading = readDisk().then(value => { data = value; return value })
    return loading
  }

  function persist() {
    const snapshot = JSON.stringify(data, null, 2)
    writing = writing
      .then(async () => {
        await mkdir(dir, { recursive: true })
        const temp = join(dir, `store.${process.pid}.${Date.now()}.tmp`)
        await writeFile(temp, snapshot, 'utf8')
        await rename(temp, file)
      })
      .catch(() => {})
    return writing
  }

  function specById(id) {
    return data.specs.find(spec => spec.id === id) || null
  }

  /**
   * 招聘者活跃度是采集那一刻的快照，会过期：BOSS 只说「刚刚活跃」，没说那是几天前的刚刚。
   * 每过一天降一级，所以六天前采到的「在线」现在算 0 —— 面板上不能再假装它还在线。
   */
  function enrichJob(job, now) {
    const spec = (job.specIds || []).map(specById).find(Boolean) || data.specs[0] || null
    const seenDaysAgo = job.lastSeenAt ? Math.floor((now - job.lastSeenAt) / DAY) : null
    const rawActive = activityLevel(job.bossActive)
    const decay = rawActive < 0 ? 0 : Math.max(0, seenDaysAgo ?? 99)
    return {
      ...job,
      ageDays: job.firstSeenAt ? Math.floor((now - job.firstSeenAt) / DAY) : null,
      seenDaysAgo,
      fresh: freshOf(job, now),
      activeRaw: rawActive,
      activeLevel: rawActive < 0 ? -1 : Math.max(0, rawActive - decay),
      match: typeof job.match === 'number' ? job.match : scoreOf(job, spec),
    }
  }

  function markCounts(jobs) {
    const list = jobs || Object.values(data.jobs)
    const active = list.filter(job => job.status === 'active')
    return {
      applied: active.filter(job => job.mark === 'applied').length,
      maybe: active.filter(job => job.mark === 'maybe').length,
      ignored: active.filter(job => job.mark === 'ignored').length,
      unmarked: active.filter(job => !job.mark).length,
    }
  }

  function startOfDay(now) {
    const date = new Date(now)
    date.setHours(0, 0, 0, 0)
    return date.getTime()
  }

  function stats(now) {
    const jobs = Object.values(data.jobs).map(job => enrichJob(job, now))
    const active = jobs.filter(job => job.status === 'active')
    const today = startOfDay(now)
    const fresh7 = jobs.filter(job => job.fresh === 'new' || job.fresh === 'week')
    // 「今天新发现」和「采集时在线」都按今天算；上次采集要是六天前，这两个数都该是 0。
    const todayNew = active.filter(job => (job.firstSeenAt || 0) >= today).length
    const hotToday = active.filter(job => job.activeLevel >= 4).length
    const salaryMid = active
      .map(job => (typeof job.salaryLow === 'number' && typeof job.salaryHigh === 'number' ? (job.salaryLow + job.salaryHigh) / 2 : job.salaryLow))
      .filter(value => typeof value === 'number' && value > 0)
    const lastRun = data.runs[data.runs.length - 1] || null
    const lastRunAt = data.settings.lastRunAt || 0
    return {
      total: jobs.length,
      active: active.length,
      gone: jobs.length - active.length,
      fresh7: fresh7.length,
      todayNew,
      hotToday,
      hotShare: active.length ? Math.round((hotToday / active.length) * 100) : 0,
      medianSalary: median(salaryMid),
      lastRunAt,
      lastRunDays: lastRunAt ? Math.floor((now - lastRunAt) / DAY) : null,
      marks: markCounts(jobs),
      auto: autoView(),
      label: uiLabel(),
      lastRun,
      runCount: data.runs.length,
      byCity: tally(active.map(job => job.city)).slice(0, 8),
      byDirection: tally(active.map(job => job.direction)).slice(0, 8),
      bySeniority: tally(active.map(job => job.seniority)).slice(0, 8),
      byCompany: tally(active.map(job => job.company)).slice(0, 6),
    }
  }

  function cleanName(value, fallback) {
    const text = String(value ?? '')
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .trim()
      .slice(0, 24)
    return text || fallback
  }

  function uiLabel() {
    return cleanName(data.settings.label, DEFAULT_LABEL)
  }

  function uiTitle() {
    return cleanName(data.settings.title, uiLabel())
  }

  function loginView() {
    const login = data.settings.login || {}
    return {
      checkedAt: Number(login.checkedAt) || 0,
      ok: login.ok === true ? true : login.ok === false ? false : null,
      name: typeof login.name === 'string' ? login.name : '',
      reason: typeof login.reason === 'string' ? login.reason : '',
    }
  }

  async function setLogin(info = {}) {
    await load()
    const name = typeof info.name === 'string' ? info.name.slice(0, 40) : ''
    const reason = typeof info.reason === 'string' ? info.reason.slice(0, 20) : ''
    data.settings.login = {
      checkedAt: Date.now(),
      ok: info.ok === true,
      name: info.ok === true ? name : '',
      reason: info.ok === true ? '' : reason || 'login',
    }
    await persist()
    return loginView()
  }

  async function updateSettings(patch = {}) {
    await load()
    if ('label' in patch) data.settings.label = cleanName(patch.label, DEFAULT_LABEL) === DEFAULT_LABEL ? '' : cleanName(patch.label, '')
    if ('title' in patch) data.settings.title = cleanName(patch.title, uiLabel()) === uiLabel() ? '' : cleanName(patch.title, '')
    await persist()
    return { label: uiLabel(), title: uiTitle() }
  }

  function autoView() {
    const auto = data.settings.auto || {}
    return {
      enabled: auto.enabled !== false,
      time: auto.time || DEFAULT_AUTO.time,
      lastRunAt: Number(auto.lastRunAt) || 0,
      lastAttemptAt: Number(auto.lastAttemptAt) || 0,
      lastError: typeof auto.lastError === 'string' ? auto.lastError : '',
    }
  }

  async function updateAuto(patch = {}) {
    await load()
    if (!data.settings.auto) data.settings.auto = { ...DEFAULT_AUTO, lastRunAt: 0, lastAttemptAt: 0, lastError: '' }
    const auto = data.settings.auto
    if ('enabled' in patch) auto.enabled = patch.enabled !== false
    if ('time' in patch && /^\d{1,2}:\d{2}$/.test(String(patch.time || ''))) {
      const [hour, minute] = String(patch.time).split(':')
      auto.time = `${hour.padStart(2, '0')}:${minute}`
    }
    if (patch.reset === true) {
      auto.lastRunAt = 0
      auto.lastAttemptAt = 0
      auto.lastError = ''
    }
    await persist()
    return autoView()
  }

  /** 到点没有：过了今天该采的时间，且今天还没自动跑过。 */
  async function autoDue(now = Date.now()) {
    await load()
    const auto = data.settings.auto || {}
    if (auto.enabled === false) return false
    const [hour, minute] = String(auto.time || DEFAULT_AUTO.time).split(':').map(Number)
    const at = startOfDay(now) + (hour || 8) * 3600000 + (minute || 0) * 60000
    if (now < at) return false
    return (Number(auto.lastAttemptAt) || 0) < at
  }

  async function recordAuto(info = {}) {
    await load()
    if (!data.settings.auto) data.settings.auto = { ...DEFAULT_AUTO, lastRunAt: 0, lastAttemptAt: 0, lastError: '' }
    const auto = data.settings.auto
    const at = Date.now()
    auto.lastAttemptAt = at
    if (info.ok) auto.lastRunAt = at
    auto.lastError = info.ok ? '' : String(info.error || '').slice(0, 120)
    await persist()
    return autoView()
  }

  async function markJob(id, mark) {
    await load()
    const job = data.jobs[id]
    if (!job) return null
    const value = MARKS.includes(mark) ? mark : ''
    job.mark = value
    job.markAt = value ? Date.now() : 0
    await persist()
    return { id, mark: job.mark, markAt: job.markAt, marks: markCounts() }
  }

  async function state() {
    await load()
    const now = Date.now()
    // 排序：在招 → 标记（再看看浮上来、已投沉下去、不想投到底）→ 招聘者活跃 → 薪资 → 匹配 → 新旧。
    // 匹配分只当筛选门槛，不参与排序。
    const markRank = { '': 0, maybe: 1, applied: 2, ignored: 3 }
    const midOf = job =>
      typeof job.salaryLow === 'number' ? (typeof job.salaryHigh === 'number' ? (job.salaryLow + job.salaryHigh) / 2 : job.salaryLow) : -1
    const jobs = Object.values(data.jobs)
      .map(job => enrichJob(job, now))
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'active' ? -1 : 1
        const byMark = (markRank[a.mark] ?? 0) - (markRank[b.mark] ?? 0)
        if (byMark) return byMark
        if (b.activeLevel !== a.activeLevel) return b.activeLevel - a.activeLevel
        const bySalary = midOf(b) - midOf(a)
        if (bySalary) return bySalary
        if (b.match !== a.match) return b.match - a.match
        return b.firstSeenAt - a.firstSeenAt
      })
    return {
      specs: data.specs,
      jobs,
      runs: data.runs.slice(-60).reverse(),
      stats: stats(now),
      settings: { label: uiLabel(), title: uiTitle(), login: loginView(), lastRunAt: data.settings.lastRunAt || 0, auto: autoView() },
      storeFile: file,
    }
  }

  async function ingest(payload) {
    await load()
    const at = Date.now()
    const since = typeof payload.collectedAt === 'number' ? payload.collectedAt : Date.parse(payload.collectedAt)
    const baseAt = Number.isFinite(since) && since > 0 ? Math.min(since, at) : at
    const specId = clampText(payload.specId, 60) || data.specs[0]?.id || 'default'
    const spec = specById(specId) || data.specs[0] || null
    const incoming = Array.isArray(payload.jobs) ? payload.jobs : []
    const complete = payload.complete === true
    const seen = new Set()
    if (Array.isArray(payload.seenIds)) {
      for (const id of payload.seenIds) if (typeof id === 'string' && id) seen.add(id)
    }
    let added = 0
    let updated = 0
    let skipped = 0

    for (const raw of incoming) {
      if (!raw || typeof raw !== 'object') continue
      const next = sanitizeJob(normalizeJob(raw, null, spec))
      if (!next.id || !next.title) { skipped += 1; continue }
      if (next.specIds.length === 0) next.specIds = [specId]
      seen.add(next.id)
      const previous = data.jobs[next.id]
      if (previous) {
        data.jobs[next.id] = mergeJob(previous, next, at)
        updated += 1
      } else {
        data.jobs[next.id] = {
          ...next,
          firstSeenAt: baseAt,
          lastSeenAt: baseAt,
          seenCount: 1,
          misses: 0,
          status: 'active',
          salaryHistory: [],
        }
        added += 1
      }
    }

    let gone = 0
    if (complete) {
      for (const job of Object.values(data.jobs)) {
        if (seen.has(job.id)) continue
        if (!Array.isArray(job.specIds) || !job.specIds.includes(specId)) continue
        if (job.status === 'gone') continue
        job.misses = (job.misses || 0) + 1
        if (job.misses >= 2) {
          job.status = 'gone'
          gone += 1
        }
      }
    }

    const run = {
      id: `run-${at.toString(36)}`,
      at: baseAt,
      specId,
      specName: spec?.name || specId,
      added,
      updated,
      gone,
      total: seen.size,
      skipped,
      complete,
      imported: baseAt !== at,
      note: clampText(payload.note, 500),
    }
    data.runs.push(run)
    if (data.runs.length > 200) data.runs = data.runs.slice(-200)
    data.settings.lastRunAt = Math.max(data.settings.lastRunAt || 0, baseAt)
    await persist()

    const fresh = Object.values(data.jobs)
      .filter(job => job.specIds?.includes(specId) && job.firstSeenAt === baseAt)
      .slice(0, 12)
      .map(job => `${job.title} · ${job.company || '—'} · ${job.salary || '—'}`)

    return {
      ...run,
      stored: Object.keys(data.jobs).length,
      fresh,
      hint: complete ? undefined : '本次标记 complete=false，未核对在招状态，因此没有标记消失的岗位。',
    }
  }

  async function upsertSpec(input) {
    await load()
    const at = Date.now()
    const id = clampText(input.id, 60) || `spec-${at.toString(36)}`
    const existing = specById(id)
    const value = {
      id,
      name: clampText(input.name, 80) || existing?.name || '未命名关注条件',
      keywords: stringList(input.keywords, 10, 40),
      cities: stringList(input.cities, 10, 20),
      salaryMin: Number.isFinite(Number(input.salaryMin)) ? Math.max(0, Number(input.salaryMin)) : 0,
      directions: stringList(input.directions, 12, 30),
      exclude: stringList(input.exclude, 12, 30),
      activeWithin: clampText(input.activeWithin, 20) || '本周',
      pageLimit: Number.isFinite(Number(input.pageLimit)) ? Math.min(10, Math.max(1, Number(input.pageLimit))) : 3,
      detailLimit: Number.isFinite(Number(input.detailLimit)) ? Math.min(40, Math.max(0, Number(input.detailLimit))) : 12,
      enabled: input.enabled === false ? false : true,
      createdAt: existing?.createdAt || at,
      updatedAt: at,
    }
    if (existing) Object.assign(existing, value)
    else data.specs.push(value)
    await persist()
    return value
  }

  async function removeSpec(id) {
    await load()
    const before = data.specs.length
    data.specs = data.specs.filter(spec => spec.id !== id)
    if (data.specs.length === before) return false
    if (data.specs.length === 0) data.specs.push(defaultSpec())
    await persist()
    return true
  }

  async function reset(scope) {
    await load()
    if (scope === 'all') {
      const specs = data.specs
      data = emptyData()
      data.specs = specs
    } else {
      data.jobs = {}
      data.runs = []
      data.settings.lastRunAt = 0
    }
    await persist()
    return true
  }

  return {
    load,
    state,
    ingest,
    upsertSpec,
    removeSpec,
    updateSettings,
    setLogin,
    loginView,
    markJob,
    updateAuto,
    autoDue,
    recordAuto,
    reset,
    file,
  }
}
