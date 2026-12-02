# 求职雷达（boss-radar）

![求职雷达面板](docs/preview.svg)

在 DSH 里盯住 BOSS 直聘上指定岗位的动向：定期采集、按方向归类、看清「岗位是新的还是老的」「招聘者还活不活跃」。

## 安装

插件已发布在自建索引里，地址：

```
https://ashuai365.github.io/dsh-plugin-boss-radar/market/index.json
```

在 DSH 里打开 **插件 → 发现 → 索引源**，把上面这个地址加进去，就能搜到并一键安装。

也可以直接用 git 装，把版本号换成想装的 tag：

```sh
dsh plugin --profile desktop add git+https://github.com/ashuai365/dsh-plugin-boss-radar.git#v0.2.0
```

当前版本 **0.2.0**（macOS / Windows / Linux），装完左侧栏显示「求职雷达」。用 `#v0.1.0`、`#v0.1.1` 这些旧 tag 装的话，显示的还是旧名字「招聘雷达」，也不带 Windows 支持——插件显示名和能力都跟着版本走，跟市场索引里指哪一版无关。可用版本见 [tag 列表](https://github.com/ashuai365/dsh-plugin-boss-radar/tags) / [Releases](https://github.com/ashuai365/dsh-plugin-boss-radar/releases)。

## 它怎么工作

采集和存数据是分开的两件事：

- **采集由插件自己开浏览器做**：插件自带一个 Chrome（用独立 profile，窗口在屏幕外），`boss_radar` 的 `collect` 会自己打开列表页和详情页，抓职位/公司/薪资/城市/HR 活跃度/JD，去重后直接入库。agent 只负责触发和汇报。
- **这个插件负责记忆和分析**：去重、解析薪资、判断业务方向和职级、算匹配度、记录每条岗位「第一次被看到」的时间、连续两轮没出现就标为已下架，并在左侧栏面板里给你可筛选的列表和整页详情。

为什么用本机 Chrome 而不用内置无头浏览器：BOSS 的登录页会识别 Playwright/Electron 这类自动化环境，被识别后直接变成空白页（这正是之前「点登录只看到空白」的原因）。换成真实 Chrome + CDP 之后登录页可以正常停留，而窗口放在屏幕外，用户不需要切窗口。登录这一步仍然只能人来做（扫码/短信/安全验证）。

## 平台支持

macOS、Windows、Linux 都走同一条路：找本机的 Chromium 内核浏览器 → 用独立 profile 启动 → 通过 CDP 驱动。窗口默认挪到屏幕外；Windows 上如果被系统把窗口夹回可见区域，会自动退化成最小化，画面照常投到面板里。

- **Windows**：自动找 `Program Files` / `Program Files (x86)` / `%LOCALAPPDATA%` 下的 Chrome、Edge、Brave、Chromium。装在别处就用环境变量指定：

  ```powershell
  setx BOSS_RADAR_CHROME "D:\Apps\Chrome\chrome.exe"
  ```

  采集窗口是独立的 `chrome-profile`，不会碰你平时用的 Chrome 配置。想彻底关掉它：任务管理器里结束带 `boss-radar\chrome-profile` 的 chrome.exe。
- **macOS**：`/Applications` 下的 Chrome / Chromium / Edge / Brave。
- **Linux**：`/usr/bin` 下的 google-chrome、chromium、microsoft-edge、brave-browser（含 snap 的 chromium）。
- 调试端口默认 9333；被占用时用 `BOSS_RADAR_CDP_PORT` 换一个。
- CDP 状态会写到 `chrome.json`（`profileDir`、`port`、`window` 等），排查启动问题时先看它。

## 关于「发布新旧」

BOSS 直聘本身**不提供职位发布时间**。插件用两件事代替：

1. **首次发现时间**——`新发现` = 第一次入库（24 小时内）、`7 天内`、`30 天内`、`较早`。你自己盯得越勤，这个信号越准。
2. **招聘者活跃度**——`刚刚活跃 / 今日活跃 / 3 日内 / 本周 / 本月`，直接抓自搜索结果里的 HR 状态。一个 30 天前就见过、但 HR 今天还在线的岗位，通常比一个昨天发布、HR 一周没上线的更值得投。

## 面板

左侧栏点雷达图标进入「求职雷达」：

- **岗位**：搜索、按城市/方向/活跃度筛选，行内直接看薪资、匹配度、活跃与新旧。
- **岗位详情**：点任意一条整页展开（不是窄侧栏）——左上角「← 返回」回列表且筛选条件保留，右侧一栏是线索（招聘者活跃、首次发现、最近确认、出现次数），主体是薪资、地点/要求/方向/职级/招聘者/地址、技能、福利和完整 JD。顶部可「上一条 / 下一条」翻，「在 BOSS 打开」跳原页；键盘 `Esc` 返回、`↑`/`↓` 翻条。
- **采集记录**：每轮新增/更新/下架多少条，以及「怎么采集」的三步说明。
- **关注条件**：关键词、城市、薪资下限、方向、排除词、翻页深度，可以新建多组。

### 使用提醒与免责声明

- 本插件是个人自用的辅助工具，与 BOSS 直聘官方无关；不修改、也不绕过 BOSS 的登录与风控机制，登录要你自己在面板里完成。
- 采集频率由使用者决定。插件默认已限速（列表页约 2.2 秒一页、详情页之间随机停 1–2 秒、一轮结束后 8 分钟内不允许再采），但这只能降低、无法消除被风控的可能。
- 高频访问可能导致验证码、登录限制甚至账号封禁，由此产生的后果由使用者自行承担。建议一天 1–2 轮、两轮间隔 10 分钟以上；出现「安全验证」就停下来人工过掉。
- 登录态只保存在本机数据目录下的 `chrome-profile`（`~/.dsh/boss-radar/` 或 Windows 的 `%USERPROFILE%\.dsh\boss-radar\`）；插件不上传任何数据，也不收集手机号或密码。

### 登录 BOSS

采集要在浏览器里打开 BOSS，所以第一次用之前先登录一次。全部在面板里完成，不用切到别的窗口：

1. 点右上角的状态按钮（「连接 BOSS」/「BOSS 未登录」/「BOSS 已登录」），或点黄色提示条里的「去登录」。
2. 弹层里会直接出现 BOSS 的登录页（插件实时截取采集浏览器那一页的画面），在图里点一下也能操作。
3. 扫码或用手机号登录；遇到「安全验证」就在弹层里点掉。
4. 登录成功后弹层会自己变绿（每 2.4 秒检查一次）。

登录状态记在 `store.json` 的 `settings.login`（`checkedAt / ok / name / reason`）。被拦时 agent 会停在这一步等你，不会自己在那儿翻页等，也不会去试 cookie 或接口绕过登录。

右上角「换个名字」就是菜单伪装：开会投屏、或者同事路过瞄一眼时，左侧栏写着「求职雷达」等于把「我在看机会」摆在脸上，改成「行业情报」「资料库」「学习笔记」这类日常功能名，看着就像个正经工具。可以分别设左侧栏名字和页面标题，存在 `store.json` 的 `settings.label/title` 里，重启后仍然生效；点「恢复默认」就换回来。它只改显示名，图标、数据、工具都不变。

## 给 agent 的工具

`boss_radar`，operation：

- `state`：关注条件 + 统计 + 最近几轮记录（开工前先调它）
- `jobs`：按城市/方向/关键词/活跃度筛选
- `ingest`：写入一轮采集结果（`complete: true` 才会更新下架状态）
- `collect`：按关注条件真采一轮（自带浏览器打开列表页 + 详情页，自动去重入库）
- `import`：从本地 JSON 批量导入历史数据（`path` 指向数组或 `{ collectedAt, jobs }`）
- `browse`：手动打开某个页面或执行页面脚本（调试用）
- `spec`：新建或修改关注条件
- `reset`：清空岗位与记录

采集细则见插件目录里的 `skill.md`，工具描述里带了它的绝对路径。

仓库里还带了 `scripts/import-workbench.mjs`，把早先手工整理的 `boss-workbench/data.js` 转成可导入的 JSON（110 条，2026-11-21 采集）。

## 数据在哪

`$DSH_HOME/boss-radar/store.json`（macOS/Linux 默认 `~/.dsh/boss-radar/store.json`，Windows 默认 `%USERPROFILE%\.dsh\boss-radar\store.json`），纯 JSON，可以直接备份或迁移。采集浏览器的 profile 和 `chrome.json` 也在这个目录里。

## 定时

想让它自己跑，可以在对话里说「每天早上九点更新求职雷达」，agent 会用 DSH 的定时任务把这句话排进日程；到点它会照常采集并汇报。
