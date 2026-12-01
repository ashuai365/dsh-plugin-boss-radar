window.__ModuleLoader__.load({
  id: 'dsh-plugin-boss-radar',
  factory(require) {
    const { createElement: h, useCallback, useEffect, useMemo, useRef, useState } = require('react')
    const panel = 'boss-radar'
    const API = '/api/boss-radar'
    const DEFAULT_LABEL = '求职雷达'
    const LABEL_PRESETS = ['行业情报', '资料库', '收藏夹', '工作台', '学习笔记', '数据看板']

    let uiLabel = DEFAULT_LABEL
    let uiTitle = DEFAULT_LABEL
    let rootCtx = null
    let iconDispose = null

    function iconComponent({ size = 20 } = {}) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.7',
        'stroke-linecap': 'round',
      },
        h('circle', { cx: 12, cy: 12, r: 8.2, opacity: .45 }),
        h('circle', { cx: 12, cy: 12, r: 4.6, opacity: .7 }),
        h('circle', { cx: 12, cy: 12, r: 1.4, fill: 'currentColor', stroke: 'none' }),
        h('path', { d: 'M12 12 L18.2 6.4' }),
        h('circle', { cx: 19.2, cy: 5.6, r: 1.5, fill: 'currentColor', stroke: 'none' }))
    }

    function registerIcon() {
      if (!rootCtx) return
      if (iconDispose) {
        try { iconDispose() } catch { /* already gone */ }
        iconDispose = null
      }
      iconDispose = rootCtx.slots.register({
        name: 'sidebar.panellist',
        id: panel,
        order: 72,
        label: () => uiLabel,
      }, iconComponent)
    }

    function applyDisguise(settings) {
      const label = (settings && settings.label) || DEFAULT_LABEL
      const title = (settings && settings.title) || label
      const changed = label !== uiLabel
      uiLabel = label
      uiTitle = title
      if (changed) registerIcon()
    }

    const DIRECTION_TONES = {
      'AI / 大模型': '#6d7bf7',
      '电商 / 零售': '#e08a3c',
      '供应链 / 物流': '#3fa774',
      '金融 / 支付': '#3aa0a8',
      '企业服务 / SaaS': '#8a7ae0',
      '数据 / BI': '#4e7fd0',
      '教育 / 培训': '#c08a2e',
      '出海 / 国际化': '#9a6b4f',
      '本地生活 / 出行': '#7aa63c',
      '医疗 / 健康': '#3ba9a0',
      '游戏 / 内容': '#c25f8f',
      '汽车 / 硬件': '#7d8794',
      其他: '#8b929c',
    }

    const ACTIVE_LABELS = { 刚刚: 5, 今日: 4, '3日内': 3, 本周: 2, 本月: 1 }

    const STEPS = [
      {
        title: '先在右上角连一次 BOSS',
        hint: '点「连接 BOSS」，在面板里扫一次码，不用打开别的浏览器。',
      },
      {
        title: '再说一句「更新求职雷达」',
        hint: '我在对话里按关注条件翻 BOSS，抓岗位、薪资和招聘者活跃度。',
      },
      {
        title: '采完自动回到这里',
        hint: '岗位、薪资、招聘者活跃度、首次发现时间都会写进下面的列表。',
      },
      {
        title: '想定时就再补一句',
        hint: '比如「每天早上 9 点更新求职雷达」，我会建一个定时任务，到点自动采一轮。',
      },
    ]

    const CSS = `
.br { display:flex; flex-direction:column; height:100%; min-height:0; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); font-size:13px; line-height:1.5; }
.br-head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; padding:16px 20px 12px; }
.br-head h1 { margin:0; font-size:15px; font-weight:600; letter-spacing:.01em; }
.br-sub { margin-top:3px; color:var(--dsw-alias-label-secondary); font-size:12px; }
.br-actions { display:flex; gap:8px; flex-shrink:0; align-items:center; }
.br-chip { display:inline-flex; align-items:center; gap:6px; height:30px; padding:0 11px; border-radius:999px; border:1px solid var(--dsw-alias-border-l2); background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-secondary); font-size:12.5px; cursor:pointer; font-family:inherit; }
.br-chip:hover { background: var(--dsw-alias-bg-layer-2); }
.br-chip[data-ok="1"] { color: var(--dsw-alias-state-success-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 38%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 8%, transparent); }
.br-chip[data-ok="0"] { color: var(--dsw-alias-state-warn-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 42%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 9%, transparent); }
.br-dot { width:6px; height:6px; border-radius:50%; background:currentColor; flex-shrink:0; }
.br-banner { display:flex; align-items:center; gap:10px; margin:0 20px 12px; padding:10px 12px; border-radius:9px; border:1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 34%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, transparent); }
.br-banner .br-banner-text { flex:1; min-width:0; font-size:12.5px; color: var(--dsw-alias-label-primary); }
.br-banner .br-banner-text span { color: var(--dsw-alias-label-secondary); }
.br-login-done { margin: 2px 0 14px; padding: 12px 14px; border-radius: 9px; border: 1px solid color-mix(in srgb, var(--dsw-alias-state-success-primary) 30%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 7%, transparent); font-size: 13px; color: var(--dsw-alias-label-primary); }
.br-modal-card.wide { width:min(720px,100%); }
.br-live { margin:12px 0 10px; border:1px solid var(--dsw-alias-border-l2); border-radius:10px; overflow:hidden; background:var(--dsw-alias-bg-layer-2); }
.br-live img { display:block; width:100%; cursor:crosshair; }
.br-live-hint { padding:8px 10px; font-size:12px; line-height:1.6; color:var(--dsw-alias-label-secondary); background:var(--dsw-alias-bg-layer-1); border-top:1px solid var(--dsw-alias-border-l2); }
.br-live-wait { display:flex; align-items:center; gap:8px; padding:30px 12px; font-size:12px; color:var(--dsw-alias-label-secondary); }
.br-live-spin { width:12px; height:12px; border-radius:50%; border:2px solid var(--dsw-alias-border-l2); border-top-color:var(--dsw-alias-brand-primary); animation:br-spin .8s linear infinite; }
@keyframes br-spin { to { transform:rotate(360deg); } }
.br-login-steps { margin:0; padding-left:18px; color:var(--dsw-alias-label-secondary); font-size:12.5px; line-height:1.9; }
.br-login-steps b { color:var(--dsw-alias-label-primary); font-weight:600; }
.br-login-status { display:flex; align-items:center; gap:8px; padding:10px 12px; border-radius:8px; background:var(--dsw-alias-bg-layer-1); border:1px solid var(--dsw-alias-border-l2); font-size:13px; color:var(--dsw-alias-label-primary); }
.br-btn { display:inline-flex; align-items:center; gap:6px; height:28px; padding:0 11px; border-radius:7px; border:1px solid var(--dsw-alias-border-l2); background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); font-size:12px; cursor:pointer; transition:background .15s, border-color .15s; white-space:nowrap; }
.br-btn:hover { background:var(--dsw-alias-bg-layer-2); }
.br-btn.primary { border-color:transparent; background:var(--dsw-alias-brand-primary); color:#fff; }
.br-btn.ghost { background:transparent; }
.br-btn.danger { color:var(--dsw-alias-state-error-primary); }
.br-btn:disabled { opacity:.45; cursor:default; }
.br-stats { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:10px; padding:0 20px 14px; }
.br-stat { padding:11px 12px 10px; border-radius:10px; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); }
.br-stat b { display:block; font-size:20px; font-weight:600; letter-spacing:-.01em; font-variant-numeric:tabular-nums; }
.br-stat span { display:block; margin-top:2px; font-size:11px; color:var(--dsw-alias-label-secondary); }
.br-stat i { display:block; margin-top:5px; font-size:11px; font-style:normal; color:var(--dsw-alias-label-secondary); }
.br-tabs { display:flex; gap:2px; padding:0 20px; border-bottom:1px solid var(--dsw-alias-border-l1); }
.br-tab { position:relative; padding:8px 10px 9px; border:0; background:none; color:var(--dsw-alias-label-secondary); font-size:12.5px; cursor:pointer; }
.br-tab[data-on="1"] { color:var(--dsw-alias-label-primary); font-weight:600; }
.br-tab[data-on="1"]::after { content:""; position:absolute; left:10px; right:10px; bottom:-1px; height:2px; border-radius:2px 2px 0 0; background:var(--dsw-alias-brand-primary); }
.br-tab em { margin-left:5px; font-style:normal; font-size:11px; color:var(--dsw-alias-label-secondary); font-variant-numeric:tabular-nums; }
.br-body { position:relative; flex:1; min-height:0; display:flex; }
.br-main { flex:1; min-width:0; display:flex; flex-direction:column; }
.br-filters { display:flex; flex-wrap:wrap; align-items:center; gap:8px; padding:12px 20px; }
.br-search { display:flex; align-items:center; gap:6px; flex:1 1 180px; min-width:150px; height:30px; padding:0 10px; border-radius:7px; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); }
.br-search input { flex:1; min-width:0; border:0; outline:0; background:none; color:inherit; font-size:12.5px; }
.br-select { height:30px; padding:0 8px; border-radius:7px; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); color:inherit; font-size:12px; cursor:pointer; }
.br-check { display:inline-flex; align-items:center; gap:5px; font-size:12px; color:var(--dsw-alias-label-secondary); cursor:pointer; user-select:none; }
.br-list { flex:1; min-height:0; overflow:auto; padding:0 12px 18px; }
.br-listhead { position:sticky; top:0; z-index:2; display:grid; grid-template-columns:minmax(0,1fr) 88px 104px 96px; gap:8px; padding:7px 10px; background:var(--dsw-alias-bg-base); border-bottom:1px solid var(--dsw-alias-border-l1); font-size:11px; color:var(--dsw-alias-label-secondary); }
.br-row { display:grid; grid-template-columns:minmax(0,1fr) 88px 104px 96px; gap:8px; align-items:center; width:100%; padding:9px 10px; border:0; border-bottom:1px solid var(--dsw-alias-border-l1); background:none; color:inherit; text-align:left; cursor:pointer; }
.br-row:hover { background:var(--dsw-alias-bg-layer-1); }
.br-row[data-on="1"] { background:var(--dsw-alias-bg-layer-2); }
.br-row[data-gone="1"] { opacity:.5; }
.br-jobtitle { display:flex; align-items:center; gap:7px; min-width:0; font-size:13px; font-weight:500; }
.br-jobtitle span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.br-cometa { display:flex; gap:6px; margin-top:2px; font-size:11.5px; color:var(--dsw-alias-label-secondary); overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
.br-salary { font-size:12.5px; font-weight:600; font-variant-numeric:tabular-nums; color:var(--dsw-alias-label-primary); }
.br-salary small { display:block; font-size:11px; font-weight:400; color:var(--dsw-alias-label-secondary); }
.br-dir { display:inline-flex; align-items:center; gap:5px; font-size:11.5px; color:var(--dsw-alias-label-secondary); overflow:hidden; white-space:nowrap; }
.br-dot { width:6px; height:6px; border-radius:50%; flex-shrink:0; }
.br-signals { display:flex; flex-wrap:wrap; gap:4px; justify-content:flex-end; }
.br-badge { display:inline-flex; align-items:center; gap:4px; height:19px; padding:0 6px; border-radius:5px; font-size:10.5px; white-space:nowrap; border:1px solid transparent; }
.br-badge.new { color:#2f7a4f; background:rgba(63,167,116,.13); border-color:rgba(63,167,116,.3); }
.br-badge.week { color:var(--dsw-alias-label-primary); background:var(--dsw-alias-bg-layer-2); }
.br-badge.month, .br-badge.old { color:var(--dsw-alias-label-secondary); border-color:var(--dsw-alias-border-l1); }
.br-badge.live { color:#2f7a4f; background:rgba(63,167,116,.1); }
.br-badge.warm { color:#a06a1f; background:rgba(224,138,60,.13); }
.br-badge.cold { color:var(--dsw-alias-label-secondary); border-color:var(--dsw-alias-border-l1); }
.br-empty { display:flex; flex-direction:column; align-items:center; gap:9px; padding:44px 24px; text-align:center; }
.br-empty b { font-size:13.5px; }
.br-empty p { margin:0; max-width:360px; font-size:12px; color:var(--dsw-alias-label-secondary); }
/* full-page detail */
.br-dp { flex:1; min-height:0; display:flex; flex-direction:column; background:var(--dsw-alias-bg-base); }
.br-dp-head { display:flex; align-items:center; gap:12px; padding:12px 20px; border-bottom:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); }
.br-dp-title { min-width:0; flex:1; }
.br-dp-title h2 { margin:0; font-size:16px; font-weight:600; letter-spacing:-.01em; }
.br-dp-sub { margin-top:3px; font-size:12px; color:var(--dsw-alias-label-secondary); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.br-dp-nav { display:flex; gap:6px; flex-shrink:0; }
.br-dp-body { flex:1; min-height:0; overflow:auto; padding:20px 24px 48px; }
.br-dp-inner { max-width:1000px; margin:0 auto; display:grid; grid-template-columns:minmax(0,1fr) 280px; gap:28px; align-items:start; }
.br-dp-main { min-width:0; }
.br-dp-side { position:sticky; top:0; }
.br-dp-badges { display:flex; gap:6px; flex-wrap:wrap; }
.br-dp-salary { margin-top:14px; display:flex; align-items:baseline; gap:10px; flex-wrap:wrap; }
.br-dp-salary b { font-size:22px; font-weight:650; letter-spacing:-.02em; }
.br-dp-salary span { font-size:12px; color:var(--dsw-alias-label-secondary); }
.br-kv-wide { grid-template-columns:64px minmax(0,1fr); }
.br-dp-jd { white-space:pre-wrap; font-size:13px; line-height:1.85; max-width:74ch; color:var(--dsw-alias-label-primary); }
.br-dp-jd.empty { color:var(--dsw-alias-label-secondary); }
.br-dp-card { padding:12px 14px; border:1px solid var(--dsw-alias-border-l1); border-radius:10px; background:var(--dsw-alias-bg-layer-1); }
.br-dp-note { margin-top:12px; font-size:11.5px; line-height:1.7; color:var(--dsw-alias-label-secondary); padding:0 2px; }
.br[data-layout="narrow"] .br-dp-inner, .br[data-layout="tight"] .br-dp-inner { grid-template-columns:1fr; gap:18px; }
.br[data-layout="tight"] .br-dp-body { padding:16px 14px 40px; }
.br[data-layout="tight"] .br-dp-head { padding:10px 12px; flex-wrap:wrap; }
.br-detail { width:min(400px,46%); flex-shrink:0; display:flex; flex-direction:column; min-height:0; border-left:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); }
.br-detail-head { display:flex; align-items:flex-start; justify-content:space-between; gap:10px; padding:14px 16px 10px; }
.br-detail-scroll { flex:1; min-height:0; overflow:auto; padding:0 16px 20px; }
.br-detail h2 { margin:0; font-size:14px; font-weight:600; }
.br-detail .co { margin-top:3px; font-size:12px; color:var(--dsw-alias-label-secondary); }
.br-kv { display:grid; grid-template-columns:auto 1fr; gap:6px 12px; margin:12px 0; font-size:12px; }
.br-kv dt { color:var(--dsw-alias-label-secondary); white-space:nowrap; }
.br-kv dd { margin:0; word-break:break-word; }
.br-chips { display:flex; flex-wrap:wrap; gap:5px; margin:8px 0 4px; }
.br-chip { padding:2px 7px; border-radius:5px; font-size:11px; color:var(--dsw-alias-label-secondary); background:var(--dsw-alias-bg-layer-2); }
.br-jd { margin-top:10px; font-size:12px; white-space:pre-wrap; word-break:break-word; color:var(--dsw-alias-label-primary); }
.br-sect { margin:14px 0 6px; font-size:11px; font-weight:600; letter-spacing:.04em; color:var(--dsw-alias-label-secondary); }
.br-risk { margin-top:14px; padding:11px 12px; border:1px solid var(--dsw-alias-border-l2); border-radius:10px; background:var(--dsw-alias-bg-layer-2); font-size:11.5px; line-height:1.75; color:var(--dsw-alias-label-secondary); }
.br-risk b { display:block; margin-bottom:4px; font-size:12px; color:var(--dsw-alias-label-primary); }
.br-risk div + div { margin-top:3px; }
.br-risk em { font-style:normal; font-weight:600; color:var(--dsw-alias-label-primary); }
.br-note { margin:0 20px 16px; padding:10px 12px; border-radius:9px; border:1px dashed var(--dsw-alias-border-l2); font-size:11.5px; color:var(--dsw-alias-label-secondary); }
.br-card { margin:12px 20px; padding:12px 14px; border-radius:10px; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); }
.br-card b { font-size:12.5px; }
.br-step { display:flex; gap:9px; padding:7px 0; }
.br-step i { display:flex; align-items:center; justify-content:center; width:18px; height:18px; flex-shrink:0; border-radius:50%; background:var(--dsw-alias-bg-layer-2); font-size:10.5px; font-style:normal; color:var(--dsw-alias-label-secondary); }
.br-step p { margin:1px 0 0; font-size:11.5px; color:var(--dsw-alias-label-secondary); }
.br-runs { padding:0 20px 20px; }
.br-run { display:grid; grid-template-columns:112px minmax(0,1fr) auto; gap:10px; padding:9px 0; border-bottom:1px solid var(--dsw-alias-border-l1); font-size:12px; }
.br-run time { color:var(--dsw-alias-label-secondary); font-variant-numeric:tabular-nums; }
.br-delta { display:flex; gap:8px; font-size:11.5px; color:var(--dsw-alias-label-secondary); white-space:nowrap; }
.br-delta em { font-style:normal; color:var(--dsw-alias-label-primary); }
.br-form { padding:4px 20px 24px; }
.br-field { display:flex; flex-direction:column; gap:5px; margin-bottom:11px; }
.br-field label { font-size:11.5px; color:var(--dsw-alias-label-secondary); }
.br-field input, .br-field select, .br-field textarea { width:100%; box-sizing:border-box; padding:7px 9px; border-radius:7px; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); color:inherit; font-size:12.5px; font-family:inherit; }
.br-field textarea { resize:vertical; min-height:52px; }
.br-grid2 { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
.br-formfoot { display:flex; gap:8px; margin-top:14px; }
.br-spec { display:flex; align-items:flex-start; justify-content:space-between; gap:10px; }
.br-spec p { margin:3px 0 0; font-size:11.5px; color:var(--dsw-alias-label-secondary); }
.br-warn { color:var(--dsw-alias-state-error-primary); font-size:12px; padding:0 20px 10px; }
.br[data-layout="narrow"] .br-detail, .br[data-layout="tight"] .br-detail { position:absolute; inset:0; width:100%; z-index:5; box-shadow:-10px 0 28px rgba(16,22,34,.10); }
.br[data-layout="tight"] .br-stats { grid-template-columns:repeat(2,minmax(0,1fr)); }
.br[data-layout="tight"] .br-listhead { display:none; }
.br[data-layout="tight"] .br-row { grid-template-columns:minmax(0,1fr) auto; }
.br[data-layout="tight"] .br-dir { display:none; }
.br-modal { position:fixed; inset:0; z-index:60; display:flex; align-items:center; justify-content:center; padding:24px; background:rgba(14,18,28,.42); }
.br-modal-card { width:min(420px,100%); max-height:100%; overflow:auto; box-sizing:border-box; padding:16px 16px 14px; border-radius:12px; border:1px solid var(--dsw-alias-border-l2); background:var(--dsw-alias-bg-layer-1); box-shadow:0 18px 48px rgba(12,16,26,.22); }
.br-modal-card h2 { margin:0; font-size:14px; font-weight:600; }
.br-modal-card .br-sub { margin:4px 0 14px; }
.br-presets { display:flex; flex-wrap:wrap; gap:6px; margin:-4px 0 12px; }
.br-preset { height:24px; padding:0 9px; border-radius:12px; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-secondary); font-size:11.5px; cursor:pointer; }
.br-preset:hover { border-color:var(--dsw-alias-brand-primary); color:var(--dsw-alias-label-primary); }
`

    async function request(path, body, method) {
      const res = await fetch(API + path, {
        method,
        ...(method === 'GET' ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }),
      })
      const text = await res.text()
      let payload = null
      try { payload = text ? JSON.parse(text) : null } catch { payload = null }
      return { res, text, payload }
    }

    async function call(path, body) {
      const method = body === undefined ? 'GET' : 'POST'
      let attempt = await request(path, body, method)
      if (!attempt.res.ok && method === 'GET' && [400, 404, 405, 500].includes(attempt.res.status)) {
        attempt = await request(path, {}, 'POST')
      }
      const { res, text, payload } = attempt
      if (!res.ok) {
        const detail = (payload?.error || text || '').slice(0, 80)
        throw new Error(`请求失败（${res.status}）${detail ? '：' + detail : ''}`)
      }
      return payload
    }

    async function copyText(text) {
      try {
        await navigator.clipboard.writeText(text)
        return true
      } catch {
        try {
          const area = document.createElement('textarea')
          area.value = text
          area.style.position = 'fixed'
          area.style.opacity = '0'
          document.body.appendChild(area)
          area.select()
          const ok = document.execCommand('copy')
          document.body.removeChild(area)
          return ok
        } catch {
          return false
        }
      }
    }

    function formatTime(ms) {
      if (!ms) return '还没有采集过'
      const date = new Date(ms)
      const now = Date.now()
      const diff = now - ms
      const time = `${date.getMonth() + 1}月${date.getDate()}日 ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
      if (diff < 3600000) return `${Math.max(1, Math.floor(diff / 60000))} 分钟前 · ${time}`
      if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前 · ${time}`
      return `${Math.floor(diff / 86400000)} 天前 · ${time}`
    }

    function dayText(ms) {
      if (!ms) return '—'
      const days = Math.floor((Date.now() - ms) / 86400000)
      if (days <= 0) return '今天'
      if (days === 1) return '昨天'
      if (days < 30) return `${days} 天前`
      return `${Math.floor(days / 30)} 个月前`
    }

    function shortDate(ms) {
      if (!ms) return ''
      const date = new Date(ms)
      return `${date.getMonth() + 1}月${date.getDate()}日`
    }

    function freshness(job) {
      if (job.fresh === 'new') return { text: '新发现', tone: 'new' }
      if (job.fresh === 'week') return { text: '7 天内', tone: 'week' }
      if (job.fresh === 'month') return { text: '30 天内', tone: 'month' }
      return { text: job.ageDays === null ? '时间未知' : '较早', tone: 'old' }
    }

    function activity(job) {
      const text = job.bossActive || ''
      if (job.activeLevel >= 5) return { text: text || '刚刚活跃', tone: 'live' }
      if (job.activeLevel === 4) return { text: text || '今日活跃', tone: 'live' }
      if (job.activeLevel === 3) return { text: text || '3 日内活跃', tone: 'warm' }
      if (job.activeLevel > 0) return { text: text || '本周活跃', tone: 'cold' }
      return { text: text || '活跃未知', tone: 'cold' }
    }

    function Badge({ text, tone }) {
      return h('span', { className: `br-badge ${tone}` }, text)
    }

    function StatCard({ value, label, hint }) {
      return h('div', { className: 'br-stat' },
        h('b', null, value),
        h('span', null, label),
        hint ? h('i', null, hint) : null)
    }

    function EmptyState({ onGuide }) {
      const [copied, setCopied] = useState(false)
      async function copyPrompt() {
        const ok = await copyText('更新求职雷达')
        setCopied(ok)
        setTimeout(() => setCopied(false), 2000)
      }
      return h('div', { className: 'br-empty' },
        h('b', null, '还没有岗位数据'),
        h('p', null, '求职雷达不会自己去抓 BOSS —— 由我在对话里用浏览器采集，再把结果存进来。第一次用先登录 BOSS，之后一句「更新求职雷达」就能跑一轮。'),
        h('div', { style: { display: 'flex', gap: '8px', marginTop: '4px' } },
          h('button', { className: 'br-btn primary', onClick: copyPrompt }, copied ? '已复制，去对话里粘贴' : '复制：更新求职雷达'),
          h('button', { className: 'br-btn', onClick: onGuide }, '看采集说明')))
    }
    function JobDetail({ job, onClose, onPrev, onNext, hasPrev, hasNext }) {
      const bodyRef = useRef(null)
      const fresh = freshness(job)
      const act = activity(job)
      const months = job.salaryMonths || 12
      const annualLow = job.salaryLow ? Math.round((job.salaryLow * months) / 10) : 0
      const annualHigh = job.salaryHigh ? Math.round((job.salaryHigh * months) / 10) : 0
      const salaryHint = job.salaryLow
        ? `年包约 ${annualLow}${annualHigh && annualHigh !== annualLow ? `–${annualHigh}` : ''}W（${months} 薪）`
        : ''
      const kv = row => [h('dt', { key: 'k' }, row[0]), h('dd', { key: 'v' }, row[1])]
      useEffect(() => {
        if (bodyRef.current) bodyRef.current.scrollTop = 0
      }, [job.id])
      useEffect(() => {
        const onKey = event => {
          if (event.key === 'Escape') onClose()
          if (event.key === 'ArrowUp' && onPrev && hasPrev) onPrev()
          if (event.key === 'ArrowDown' && onNext && hasNext) onNext()
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [job.id])

      const head = h('div', { className: 'br-dp-head' },
        h('button', { className: 'br-btn ghost', onClick: onClose, title: '返回列表（Esc）' }, '← 返回'),
        h('div', { className: 'br-dp-title' },
          h('h2', null, job.title),
          h('div', { className: 'br-dp-sub' }, [job.company, job.industry, job.companyScale].filter(Boolean).join(' · ') || '公司信息缺失')),
        h('div', { className: 'br-dp-nav' },
          h('button', { className: 'br-btn ghost', disabled: !hasPrev, onClick: onPrev, title: '上一条（↑）' }, '上一条'),
          h('button', { className: 'br-btn ghost', disabled: !hasNext, onClick: onNext, title: '下一条（↓）' }, '下一条'),
          job.url ? h('a', { className: 'br-btn', href: job.url, target: '_blank', rel: 'noreferrer', style: { textDecoration: 'none' } }, '在 BOSS 打开') : null))

      const badges = h('div', { className: 'br-dp-badges' },
        Badge({ text: act.text, tone: act.tone }),
        Badge({ text: fresh.text, tone: fresh.tone }),
        job.status === 'gone' ? Badge({ text: '已下架', tone: 'month' }) : null,
        job.match ? Badge({ text: `匹配 ${job.match}`, tone: 'week' }) : null)

      const salary = h('div', { className: 'br-dp-salary' },
        h('b', null, job.salary || '薪资未提供'),
        salaryHint ? h('span', null, salaryHint) : null)

      const meta = h('dl', { className: 'br-kv br-kv-wide' },
        kv(['地点', [job.city, job.district].filter(Boolean).join(' · ') || '—']),
        kv(['要求', [job.experience || '经验不限', job.education].filter(Boolean).join(' · ')]),
        kv(['方向', job.direction || '—']),
        kv(['职级', job.seniority || '—']),
        kv(['招聘者', [job.bossName, job.bossTitle].filter(Boolean).join(' · ') || '—']),
        kv(['地址', job.address || '—']))

      const skills = (job.skills || []).length
        ? h('div', null, h('div', { className: 'br-sect' }, '技能标签'), h('div', { className: 'br-chips' }, job.skills.map(item => h('span', { key: item, className: 'br-chip' }, item))))
        : null

      const welfare = (job.welfare || []).length
        ? h('div', null, h('div', { className: 'br-sect' }, '福利'), h('div', { className: 'br-chips' }, job.welfare.map(item => h('span', { key: item, className: 'br-chip' }, item))))
        : null

      const jd = h('div', null,
        h('div', { className: 'br-sect' }, '岗位描述'),
        job.jd
          ? h('div', { className: 'br-dp-jd' }, job.jd)
          : h('div', { className: 'br-dp-jd empty' }, '这条岗位还没有抓到 JD。再采一轮，或者去 BOSS 上打开看。'))

      const main = h('div', { className: 'br-dp-main' },
        badges,
        salary,
        meta,
        skills,
        welfare,
        jd)

      const side = h('aside', { className: 'br-dp-side' },
        h('div', { className: 'br-dp-card' },
          h('div', { className: 'br-sect' }, '线索'),
          h('dl', { className: 'br-kv' },
            kv(['招聘者活跃', act.text]),
            kv(['首次发现', job.firstSeenAt ? `${shortDate(job.firstSeenAt)} · ${dayText(job.firstSeenAt)}` : '—']),
            kv(['最近确认', job.lastSeenAt ? `${shortDate(job.lastSeenAt)} · ${dayText(job.lastSeenAt)}` : '—']),
            kv(['出现次数', `${job.seenCount || 1} 次`]),
            kv(['薪资区间', job.salaryLow ? `${job.salaryLow}${job.salaryHigh ? `–${job.salaryHigh}` : ''}K` : '—']))),
        h('div', { className: 'br-dp-note' }, '「首次发现」是插件第一次看到这条岗位的时间 —— BOSS 不提供发布时间，两者要一起看：既新、招聘者又在线的，最值得先聊。'))

      return h('div', { className: 'br-dp' },
        head,
        h('div', { className: 'br-dp-body', ref: bodyRef },
          h('div', { className: 'br-dp-inner' }, main, side)))
    }


    function JobsView({ data, onGuide }) {
      const [filters, setFilters] = useState({ q: '', city: '', direction: '', active: '', gone: false })
      const [selectedId, setSelectedId] = useState(null)
      const jobs = data.jobs || []
      const specs = data.specs || []
      const allDirections = useMemo(() => {
        const set = new Set(jobs.map(job => job.direction).filter(Boolean))
        for (const spec of specs) for (const item of spec.directions || []) set.add(item)
        return [...set].sort()
      }, [jobs, specs])
      const allCities = useMemo(() => [...new Set(jobs.map(job => job.city).filter(Boolean))].sort(), [jobs])

      const filtered = useMemo(() => {
        const keyword = filters.q.trim().toLowerCase()
        const minLevel = filters.active ? ACTIVE_LABELS[filters.active] : -1
        return jobs.filter(job => {
          if (!filters.gone && job.status !== 'active') return false
          if (filters.city && job.city !== filters.city) return false
          if (filters.direction && job.direction !== filters.direction) return false
          if (filters.active && job.activeLevel < minLevel) return false
          if (keyword) {
            const text = [job.title, job.company, job.jd, (job.skills || []).join(' ')].join(' ').toLowerCase()
            if (!text.includes(keyword)) return false
          }
          return true
        })
      }, [jobs, filters])

      const selected = filtered.find(job => job.id === selectedId) || jobs.find(job => job.id === selectedId) || null

      if (!jobs.length) return h(EmptyState, { onGuide })

      function update(patch) { setFilters(prev => ({ ...prev, ...patch })) }

      if (selected) {
        const index = filtered.findIndex(job => job.id === selected.id)
        return h('div', { className: 'br-body' },
          h(JobDetail, {
            job: selected,
            onClose: () => setSelectedId(null),
            hasPrev: index > 0,
            hasNext: index >= 0 && index < filtered.length - 1,
            onPrev: () => { if (index > 0) setSelectedId(filtered[index - 1].id) },
            onNext: () => { if (index >= 0 && index < filtered.length - 1) setSelectedId(filtered[index + 1].id) },
          }))
      }

      return h('div', { className: 'br-body' },
        h('div', { className: 'br-main' },
          h('div', { className: 'br-filters' },
            h('div', { className: 'br-search' },
              h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '12px' } }, '⌕'),
              h('input', { value: filters.q, placeholder: '搜职位、公司、技能', onChange: event => update({ q: event.target.value }) })),
            h('select', { className: 'br-select', value: filters.city, onChange: event => update({ city: event.target.value }) },
              h('option', { value: '' }, '全部城市'),
              allCities.map(city => h('option', { key: city, value: city }, city))),
            h('select', { className: 'br-select', value: filters.direction, onChange: event => update({ direction: event.target.value }) },
              h('option', { value: '' }, '全部方向'),
              allDirections.map(direction => h('option', { key: direction, value: direction }, direction))),
            h('select', { className: 'br-select', value: filters.active, onChange: event => update({ active: event.target.value }) },
              h('option', { value: '' }, '活跃不限'),
              Object.keys(ACTIVE_LABELS).map(label => h('option', { key: label, value: label }, `${label}活跃`))),
            h('label', { className: 'br-check' },
              h('input', { type: 'checkbox', checked: filters.gone, onChange: event => update({ gone: event.target.checked }) }),
              '含已下架')),
          h('div', { className: 'br-list' },
            h('div', { className: 'br-listhead' },
              h('span', null, `岗位 · ${filtered.length} 条`),
              h('span', null, '薪资'),
              h('span', null, '方向'),
              h('span', { style: { textAlign: 'right' } }, '活跃 / 新旧')),
            filtered.length === 0
              ? h('div', { className: 'br-empty' }, h('b', null, '没有符合条件的岗位'), h('p', null, '放宽筛选看看，或者让 agent 再采一轮。'))
              : filtered.map(job => {
                const act = activity(job)
                const fresh = freshness(job)
                return h('button', {
                  key: job.id,
                  className: 'br-row',
                  'data-on': job.id === selectedId ? '1' : '0',
                  'data-gone': job.status === 'gone' ? '1' : '0',
                  onClick: () => setSelectedId(job.id === selectedId ? null : job.id),
                },
                  h('div', { style: { minWidth: 0 } },
                    h('div', { className: 'br-jobtitle' },
                      job.salaryLow >= 30 ? h('span', { className: 'br-dot', style: { background: '#3fa774' } }) : null,
                      h('span', null, job.title)),
                    h('div', { className: 'br-cometa' }, [job.company, job.city, job.experience].filter(Boolean).join(' · '))),
                  h('div', { className: 'br-salary' }, job.salary || '—', h('small', null, `匹配 ${job.match ?? '—'}`)),
                  h('div', { className: 'br-dir' },
                    h('span', { className: 'br-dot', style: { background: DIRECTION_TONES[job.direction] || DIRECTION_TONES['其他'] } }),
                    job.direction || '其他'),
                  h('div', { className: 'br-signals' },
                    Badge({ text: act.text, tone: act.tone }),
                    Badge({ text: fresh.text, tone: fresh.tone })))
              }))))
    }

    function RunsView({ data }) {
      const [copied, setCopied] = useState(false)
      const runs = data.runs || []
      async function copyPrompt() {
        const ok = await copyText('更新求职雷达')
        setCopied(ok)
        setTimeout(() => setCopied(false), 2000)
      }
      return h('div', { style: { flex: 1, minHeight: 0, overflow: 'auto' } },
        h('div', { className: 'br-card' },
          h('b', null, '怎么采集'),
          STEPS.map((step, index) => h('div', { key: step.title, className: 'br-step' },
            h('i', null, index + 1),
            h('div', null, h('div', { style: { fontSize: '12px' } }, step.title), h('p', null, step.hint)))),
          h('div', { style: { display: 'flex', gap: '8px', marginTop: '10px' } },
            h('button', { className: 'br-btn primary', onClick: copyPrompt }, copied ? '已复制，去对话里粘贴' : '复制：更新求职雷达')),
          h('div', { className: 'br-risk' },
            h('b', null, '使用提醒与免责声明'),
            h('div', null, '本插件是个人自用的辅助工具，与 BOSS 直聘官方无关，不修改、也不绕过 BOSS 的登录和风控机制。'),
            h('div', null,
              '采集频率由你决定。插件默认已限速（翻页约 2 秒、详情之间再停 1–2 秒、一轮结束 ', h('em', null, '8 分钟内不允许再采'),
              '），但这只能降低、无法消除被风控的可能。'),
            h('div', null, '高频访问可能导致验证码、登录限制甚至账号封禁，由此产生的后果由使用者自行承担；建议一天 1–2 轮、两轮间隔 10 分钟以上。'),
            h('div', null, '登录态只保存在本机（~/.dsh/boss-radar/chrome-profile），插件不上传任何数据，也不收集你的手机号或密码。'))),
        h('div', { style: { padding: '4px 20px 8px', fontSize: '12px', fontWeight: 600 } }, `采集记录 · ${data.stats?.runCount || 0} 次`),
        runs.length === 0
          ? h('div', { className: 'br-empty' }, h('b', null, '还没有采集记录'), h('p', null, '采集一次之后，每一轮的增减都会记在这里。'))
          : h('div', { className: 'br-runs' },
            runs.map(run => h('div', { key: run.id, className: 'br-run' },
              h('time', null, formatTime(run.at).split(' · ')[0]),
              h('div', { style: { minWidth: 0 } },
                h('div', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, run.specName || run.specId),
                run.note
                  ? h('div', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)', marginTop: '2px' } }, run.note)
                  : null),
              h('div', { className: 'br-delta' },
                h('span', null, '新 ', h('em', null, run.added)),
                h('span', null, '更 ', h('em', null, run.updated)),
                h('span', null, '下 ', h('em', null, run.gone)),
                run.complete ? null : h('span', { style: { color: 'var(--dsw-alias-state-warn-primary)' } }, '未翻完'))))),
        h('div', { className: 'br-note' },
          'BOSS 直聘本身不提供职位发布时间。这里的「新发现」指插件第一次看到它的时间，「活跃」指招聘者的最近在线——两者一起看，比发布时间更能判断这个岗位还在不在招。'))
    }

    function SpecEditor({ spec, onCancel, onSave }) {
      const [form, setForm] = useState({
        id: spec?.id || '',
        name: spec?.name || '',
        keywords: (spec?.keywords || []).join('、'),
        cities: (spec?.cities || []).join('、'),
        salaryMin: spec?.salaryMin ?? 20,
        directions: (spec?.directions || []).join('、'),
        exclude: (spec?.exclude || []).join('、'),
        activeWithin: spec?.activeWithin || '本周',
        pageLimit: spec?.pageLimit ?? 3,
        detailLimit: spec?.detailLimit ?? 12,
      })
      const [saving, setSaving] = useState(false)
      const [error, setError] = useState('')
      function update(patch) { setForm(prev => ({ ...prev, ...patch })) }
      async function save() {
        setSaving(true)
        setError('')
        try {
          await onSave({
            ...form,
            keywords: form.keywords.split(/[、,，\n]/).map(item => item.trim()).filter(Boolean),
            cities: form.cities.split(/[、,，\s]/).map(item => item.trim()).filter(Boolean),
            directions: form.directions.split(/[、,，\n]/).map(item => item.trim()).filter(Boolean),
            exclude: form.exclude.split(/[、,，\n]/).map(item => item.trim()).filter(Boolean),
            salaryMin: Number(form.salaryMin) || 0,
            pageLimit: Number(form.pageLimit) || 3,
            detailLimit: Number(form.detailLimit) || 0,
          })
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause))
        } finally {
          setSaving(false)
        }
      }
      return h('div', { className: 'br-form' },
        h('div', { style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '10px', padding: '12px 0 10px' } },
          h('b', { style: { fontSize: '13px' } }, spec?.id ? '编辑关注条件' : '新建关注条件'),
          h('span', { style: { fontSize: '11.5px', color: 'var(--dsw-alias-label-secondary)' } }, '采集按这里的条件走，改完下一轮生效')),
        h('div', { className: 'br-field' },
          h('label', null, '条件名称'),
          h('input', { value: form.name, placeholder: '例如：产品经理 · 北京天津 · 25K 以上', onChange: event => update({ name: event.target.value }) })),
        h('div', { className: 'br-field' },
          h('label', null, '搜索关键词（顿号或逗号分隔，每个词各搜一轮）'),
          h('input', { value: form.keywords, placeholder: '产品经理、AI 产品经理', onChange: event => update({ keywords: event.target.value }) })),
        h('div', { className: 'br-grid2' },
          h('div', { className: 'br-field' },
            h('label', null, '城市（用 BOSS 的城市名）'),
            h('input', { value: form.cities, placeholder: '北京、天津', onChange: event => update({ cities: event.target.value }) })),
          h('div', { className: 'br-field' },
            h('label', null, '薪资下限（K，月薪）'),
            h('input', { type: 'number', min: 0, value: form.salaryMin, onChange: event => update({ salaryMin: event.target.value }) }))),
        h('div', { className: 'br-field' },
          h('label', null, '关注方向（留空表示不限）'),
          h('input', { value: form.directions, placeholder: 'AI / 大模型、电商 / 零售、供应链 / 物流', onChange: event => update({ directions: event.target.value }) })),
        h('div', { className: 'br-field' },
          h('label', null, '排除词（标题或 JD 里出现就降权）'),
          h('input', { value: form.exclude, placeholder: '销售、外包、驻场', onChange: event => update({ exclude: event.target.value }) })),
        h('div', { className: 'br-grid2' },
          h('div', { className: 'br-field' },
            h('label', null, '只看多少天内活跃的招聘者'),
            h('select', { value: form.activeWithin, onChange: event => update({ activeWithin: event.target.value }) },
              ['刚刚', '今日', '3日内', '本周', '本月'].map(label => h('option', { key: label, value: label }, label + '活跃')))),
          h('div', { className: 'br-field' },
            h('label', null, '每个词翻几页'),
            h('input', { type: 'number', min: 1, max: 10, value: form.pageLimit, onChange: event => update({ pageLimit: event.target.value }) }))),
        h('div', { className: 'br-field' },
          h('label', null, '每轮补几条 JD 详情'),
          h('input', { type: 'number', min: 0, max: 40, value: form.detailLimit, onChange: event => update({ detailLimit: event.target.value }) })),
        error ? h('div', { className: 'br-warn', style: { padding: 0 } }, error) : null,
        h('div', { className: 'br-formfoot' },
          h('button', { className: 'br-btn primary', onClick: save, disabled: saving }, saving ? '保存中…' : '保存'),
          h('button', { className: 'br-btn', onClick: onCancel, disabled: saving }, '取消')))
    }

    function SpecsView({ data, onChanged }) {
      const [editing, setEditing] = useState(null)
      const specs = data.specs || []
      async function save(spec) {
        await call('.spec', spec)
        setEditing(null)
        await onChanged()
      }
      async function remove(spec) {
        await call('.spec', { op: 'remove', id: spec.id })
        await onChanged()
      }
      if (editing) {
        return h(SpecEditor, {
          spec: editing === 'new' ? null : editing,
          onCancel: () => setEditing(null),
          onSave: save,
        })
      }
      return h('div', { style: { flex: 1, minHeight: 0, overflow: 'auto' } },
        h('div', { style: { padding: '14px 20px 4px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
          h('div', { style: { fontSize: '12px', fontWeight: 600 } }, `关注条件 · ${specs.length} 组`),
          h('button', { className: 'br-btn primary', onClick: () => setEditing('new') }, '新建条件')),
        specs.map(spec => h('div', { key: spec.id, className: 'br-card' },
          h('div', { className: 'br-spec' },
            h('div', { style: { minWidth: 0 } },
              h('b', null, spec.name),
              h('p', null, `${(spec.keywords || []).join('、') || '无关键词'}　·　${(spec.cities || []).join('、') || '不限城市'}　·　${spec.salaryMin || 0}K 以上　·　${spec.activeWithin}活跃`),
              h('p', null, `方向：${(spec.directions || []).join('、') || '不限'}${(spec.exclude || []).length ? `　排除：${spec.exclude.join('、')}` : ''}`)),
            h('div', { style: { display: 'flex', gap: '6px', flexShrink: 0 } },
              h('button', { className: 'br-btn', onClick: () => setEditing(spec) }, '编辑'),
              h('button', { className: 'br-btn danger', onClick: () => remove(spec) }, '删除'))),
          h('div', { style: { marginTop: '8px', fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } },
            `每词 ${spec.pageLimit || 3} 页　·　补 ${spec.detailLimit ?? 12} 条详情`))),
        h('div', { className: 'br-note' },
          '条件变了之后，新采集按新条件走；已经存下来的岗位不会因为改条件被删掉，只是不再匹配新的筛选。'))
    }


    function LoginBox({ settings, onChecked, onClose }) {
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const [result, setResult] = useState(null)
      const [live, setLive] = useState(null)
      const [tick, setTick] = useState(0)
      const busyRef = useRef(false)
      const login = result?.login || (settings && settings.login) || {}
      const ok = login.ok === true
      const reason = ok ? '' : (login.reason || '')
      const checked = Number(login.checkedAt) || 0
      const clock = checked ? new Date(checked).toTimeString().slice(0, 5) : ''
      const page = live?.page || null
      const guide = ok
        ? ''
        : page && (page.verify || page.security)
          ? 'BOSS 要求先过安全验证：直接在上面这张图里点「点击按钮进行验证」，过完再扫码。'
          : page && page.wall
            ? '这是 BOSS 的登录页：用手机 BOSS 或微信扫上面这张图里的二维码，扫完这里会自动变绿。'
            : page && page.loggedOut
              ? '页面还显示未登录，扫码还没完成。'
              : ''

      useEffect(() => {
        if (ok) return undefined
        let alive = true
        const pull = async () => {
          if (!alive || busyRef.current) return
          busyRef.current = true
          try {
            const next = await call('.screen')
            if (!alive) return
            setLive(next)
            if (next?.page?.ok) {
              const done = { login: { ok: true, name: next.page.name, reason: '' }, page: next.page }
              setResult(done)
              if (onChecked) onChecked(done)
            }
          } catch (cause) {
            if (alive) setError(cause instanceof Error ? cause.message : String(cause))
          } finally {
            busyRef.current = false
          }
        }
        pull()
        const timer = setInterval(pull, 2400)
        return () => { alive = false; clearInterval(timer) }
      }, [ok, tick])

      const check = async () => {
        setBusy('check')
        setError('')
        try {
          const next = await call('.login', { raise: false })
          setResult(next)
          if (onChecked) onChecked(next)
          if (!next?.login?.ok) setTick(n => n + 1)
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause))
        } finally {
          setBusy('')
        }
      }

      const tapImage = async event => {
        if (!live?.viewport) return
        const rect = event.currentTarget.getBoundingClientRect()
        if (!rect.width || !rect.height) return
        const x = ((event.clientX - rect.left) / rect.width) * live.viewport.w
        const y = ((event.clientY - rect.top) / rect.height) * live.viewport.h
        try {
          await call('.click', { x, y })
          setTick(n => n + 1)
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause))
        }
      }

      return h('div', null,
        h('h2', null, ok ? 'BOSS 账号已连接' : '在工作台里登录 BOSS'),
        h('div', { className: 'br-sub', style: { marginBottom: '12px' } },
          ok ? '采集要用这个账号的数据，登录态保存在本地，不用重复登。' : '不用打开别的浏览器：下面就是 BOSS 的登录页，直接在这里扫码。'),
        h('div', { className: 'br-login-status', 'data-ok': ok ? '1' : '0' },
          h('i', { className: 'br-dot', style: { color: ok ? 'var(--dsw-alias-state-success-primary)' : reason === 'verify' ? 'var(--dsw-alias-state-error-primary)' : 'var(--dsw-alias-state-warn-primary)' } }),
          h('span', { style: { flex: 1 } }, busy === 'check' ? '正在检查…' : ok ? '已登录' + (login.name ? '（' + login.name + '）' : '') : page ? (page.verify || page.security ? '需要过安全验证' : page.wall ? '等待扫码' : '未登录') : '正在打开 BOSS…'),
          checked && ok ? h('span', { className: 'br-sub' }, '上次检查 ' + clock) : null),
        ok
          ? h('div', { className: 'br-login-done' },
            h('b', null, result ? '登录成功，可以开始采集了。' : '账号已经连着，随时可以采集。'),
            h('div', { className: 'br-sub', style: { marginTop: '4px' } }, '要采集就在对话里说一句「更新雷达」，我会按关注条件跑一轮。'))
          : h('div', { className: 'br-live' },
            live?.image
              ? h('img', { src: live.image, alt: 'BOSS 登录页实时画面', onClick: tapImage })
              : h('div', { className: 'br-live-wait' },
                h('div', { className: 'br-live-spin' }),
                h('span', null, '正在打开 BOSS 登录页，大约几秒…')),
            guide ? h('div', { className: 'br-live-hint' }, guide) : null),
        error ? h('div', { className: 'br-warn', style: { padding: '0 0 10px' } }, error) : null,
        h('div', { className: 'br-formfoot' },
          ok
            ? h('button', { className: 'br-btn primary', onClick: () => onClose && onClose() }, '好，去采集')
            : h('button', { className: 'br-btn primary', disabled: !!busy, onClick: check }, busy === 'check' ? '检查中…' : '我已经登录了'),
          ok
            ? h('button', { className: 'br-btn', disabled: !!busy, onClick: check }, '重新检查')
            : h('button', { className: 'br-btn', disabled: !!busy, onClick: () => { setBusy(true); call('.screen', { refresh: true }).then(next => setLive(next)).catch(error => setError(String(error))).finally(() => setBusy(false)) } }, '刷新画面'),
          h('button', { className: 'br-btn ghost', onClick: () => onClose && onClose() }, ok ? '关掉' : '稍后再说')))
    }

    function Panel() {
      const [data, setData] = useState(null)
      const [error, setError] = useState('')
      const [loading, setLoading] = useState(true)
      const [tab, setTab] = useState('jobs')
      const [uiOpen, setUiOpen] = useState(false)
      const [uiDraftLabel, setUiDraftLabel] = useState(DEFAULT_LABEL)
      const [uiDraftTitle, setUiDraftTitle] = useState('')
      const [uiSaving, setUiSaving] = useState(false)
      const [uiError, setUiError] = useState('')
      const [loginOpen, setLoginOpen] = useState(false)
      const rootRef = useRef(null)
      const [width, setWidth] = useState(0)

      useEffect(() => {
        const el = rootRef.current
        if (!el || typeof ResizeObserver === 'undefined') return undefined
        const observer = new ResizeObserver(entries => {
          const box = entries[entries.length - 1]
          if (box) setWidth(Math.round(box.contentRect.width))
        })
        observer.observe(el)
        return () => observer.disconnect()
      }, [])

      const refresh = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
          const next = await call('.state')
          setData(next)
          if (next?.settings) applyDisguise(next.settings)
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause))
        } finally {
          setLoading(false)
        }
      }, [])

      useEffect(() => { refresh() }, [refresh])

      const openUi = () => {
        setUiDraftLabel(uiLabel)
        setUiDraftTitle(uiTitle === uiLabel ? '' : uiTitle)
        setUiError('')
        setUiOpen(true)
      }

      const saveUi = async () => {
        setUiSaving(true)
        setUiError('')
        try {
          const result = await call('.settings', { label: uiDraftLabel, title: uiDraftTitle })
          applyDisguise(result?.settings || { label: uiDraftLabel, title: uiDraftTitle })
          setUiOpen(false)
        } catch (cause) {
          setUiError(cause instanceof Error ? cause.message : String(cause))
        } finally {
          setUiSaving(false)
        }
      }

      const resetUi = async () => {
        setUiSaving(true)
        setUiError('')
        try {
          const result = await call('.settings', { label: '', title: '' })
          applyDisguise(result?.settings || { label: DEFAULT_LABEL, title: DEFAULT_LABEL })
          setUiOpen(false)
        } catch (cause) {
          setUiError(cause instanceof Error ? cause.message : String(cause))
        } finally {
          setUiSaving(false)
        }
      }

      const stats = data?.stats
      const lastRunText = stats?.lastRunAt ? `上次采集 ${shortDate(stats.lastRunAt)} ${new Date(stats.lastRunAt).toTimeString().slice(0, 5)}（${dayText(stats.lastRunAt)}）` : '还没有采集过'
      const sub = stats
        ? `${lastRunText}　·　在招 ${stats.active} 条 / 库内 ${stats.total} 条`
        : error || '读取中…'

      const layout = width > 0 && width < 680 ? 'tight' : (width > 0 && width < 920 ? 'narrow' : 'wide')
      return h('div', { className: 'br', ref: rootRef, 'data-layout': layout },
        h('style', null, CSS),
        h('div', { className: 'br-head' },
          h('div', { style: { minWidth: 0 } },
            h('h1', null, uiTitle),
            h('div', { className: 'br-sub' }, sub)),
          h('div', { className: 'br-actions' },
            (() => {
              const login = data?.settings?.login || {}
              const label = login.ok === true ? 'BOSS 已登录' : login.checkedAt ? 'BOSS 未登录' : '连接 BOSS'
              return h('button', {
                className: 'br-chip',
                'data-ok': login.ok === true ? '1' : login.checkedAt ? '0' : 'none',
                title: '登录 BOSS 账号，采集前需要',
                onClick: () => setLoginOpen(true),
              }, h('i', { className: 'br-dot' }), label)
            })(),
            h('button', { className: 'br-btn ghost', onClick: openUi, title: '换个名字，免得同事瞄一眼就知道你在看机会' }, '换个名字'),
            h('button', { className: 'br-btn', onClick: refresh, disabled: loading }, loading ? '刷新中…' : '刷新'),
            h('button', { className: 'br-btn primary', onClick: () => setTab('runs') }, '怎么采集'))),
        data?.settings && data.settings.login && data.settings.login.ok !== true
          ? h('div', { className: 'br-banner' },
            h('i', { className: 'br-dot', style: { color: 'var(--dsw-alias-state-warn-primary)' } }),
            h('div', { className: 'br-banner-text' },
              '还没登录 BOSS，',
              h('span', null, '登录只需要一次，之后采集都直接用这个账号。')),
            h('button', { className: 'br-btn primary', onClick: () => setLoginOpen(true) }, '去登录'))
          : null,
        h('div', { className: 'br-stats' },
          StatCard({ value: stats ? stats.active : '—', label: '在招岗位', hint: stats ? `其中已下架 ${stats.gone}` : '' }),
          StatCard({ value: stats ? stats.fresh7 : '—', label: '近 7 天新发现', hint: '按首次入库时间算' }),
          StatCard({ value: stats && stats.total ? `${stats.hotShare}%` : '—', label: '今日活跃占比', hint: '招聘者今日在线' }),
          StatCard({ value: stats && stats.medianSalary ? `${stats.medianSalary}K` : '—', label: '薪资中位数', hint: '月薪，不含年终奖' })),
        h('div', { className: 'br-tabs' },
          [['jobs', '岗位', stats?.active], ['runs', '采集记录', stats?.runCount], ['specs', '关注条件', data?.specs?.length]]
            .map(([key, label, count]) => h('button', {
              key,
              className: 'br-tab',
              'data-on': tab === key ? '1' : '0',
              onClick: () => setTab(key),
            }, label, count ? h('em', null, count) : null))),
        error ? h('div', { className: 'br-warn', style: { paddingTop: '10px' } }, error) : null,
        loading && !data
          ? h('div', { className: 'br-empty' }, h('b', null, '正在读取…'))
          : tab === 'jobs'
            ? h(JobsView, { data: data || { jobs: [], specs: [] }, onGuide: () => setTab('runs') })
            : tab === 'runs'
              ? h(RunsView, { data: data || {} })
              : h(SpecsView, { data: data || { specs: [] }, onChanged: refresh }),
        loginOpen
          ? h('div', { className: 'br-modal', onMouseDown: event => { if (event.target === event.currentTarget) setLoginOpen(false) } },
            h('div', { className: 'br-modal-card wide' },
              h(LoginBox, {
                settings: data?.settings,
                onChecked: next => {
                  if (next?.login) refresh()
                },
                onClose: () => setLoginOpen(false),
              })))
          : null,
        uiOpen
          ? h('div', { className: 'br-modal', onMouseDown: event => { if (event.target === event.currentTarget) setUiOpen(false) } },
            h('div', { className: 'br-modal-card' },
              h('h2', null, '换个名字'),
              h('div', { className: 'br-sub' }, '开会、投屏，或者同事路过瞄一眼的时候，左侧栏写着「求职雷达」等于把「我在看机会」摆在脸上。换个「行业情报」「资料库」这样的日常功能名，看着是个正经工具，功能和数据一样都不少。'),
              h('div', { className: 'br-field' },
                h('label', null, '左侧栏显示的名字'),
                h('input', {
                  value: uiDraftLabel,
                  maxLength: 12,
                  placeholder: DEFAULT_LABEL,
                  onChange: event => setUiDraftLabel(event.target.value),
                })),
              h('div', { className: 'br-presets' },
                LABEL_PRESETS.map(preset => h('button', {
                  key: preset,
                  className: 'br-preset',
                  onClick: () => setUiDraftLabel(preset),
                }, preset))),
              h('div', { className: 'br-field' },
                h('label', null, '页面里的标题（留空就跟左侧栏一致）'),
                h('input', {
                  value: uiDraftTitle,
                  maxLength: 16,
                  placeholder: uiDraftLabel || DEFAULT_LABEL,
                  onChange: event => setUiDraftTitle(event.target.value),
                })),
              uiError ? h('div', { className: 'br-warn', style: { padding: '0 0 8px' } }, uiError) : null,
              h('div', { className: 'br-note', style: { margin: '2px 0 10px' } }, '只改叫法：采集、数据和登录状态都不动。想换回原来的名字，点「恢复默认」。'),
              h('div', { className: 'br-formfoot' },
                h('button', { className: 'br-btn primary', onClick: saveUi, disabled: uiSaving }, uiSaving ? '保存中…' : '保存'),
                h('button', { className: 'br-btn ghost', onClick: resetUi, disabled: uiSaving }, '恢复默认'),
                h('button', { className: 'br-btn', onClick: () => setUiOpen(false) }, '取消'))))
          : null)
    }

    return {
      name: panel,
      inject: ['slots'],
      apply(ctx) {
        rootCtx = ctx
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: panel }, Panel))
        ctx.slots.inject('sidebar.panellist', () => {
          registerIcon()
          return () => {
            if (iconDispose) {
              try { iconDispose() } catch { /* already disposed */ }
              iconDispose = null
            }
          }
        })
      },
    }
  },
})
