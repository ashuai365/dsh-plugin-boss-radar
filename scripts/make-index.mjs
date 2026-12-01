/**
 * 生成 DSH 插件索引（format 1）。
 *
 * 用法：
 *   node scripts/make-index.mjs --ref v0.1.1   # 索引指向某个 tag / 提交（发版就该这么做）
 *   node scripts/make-index.mjs                # 不传 --ref 时用当前 HEAD
 *   node scripts/make-index.mjs --npm          # 版本来源写 npm（需已发布到 npm）
 *
 * 注意：同一个 version 只能指向一个提交。文档、截图这类不升版本的提交
 * 不要重新指向 HEAD，否则市场会把它显示成「有新提交（未发版）」。
 *
 * 生成的 market/ 目录可以直接丢到 GitHub Pages / 任意静态主机，
 * 然后把 https://…/market/index.json 添加为 Discover 的索引源。
 */
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const useNpm = process.argv.includes('--npm')

const readMeta = (file) => {
  try {
    return JSON.parse(readFileSync(join(root, file), 'utf8')).meta || {}
  } catch {
    return {}
  }
}

const zh = readMeta('locale/zh.json')
const en = readMeta('locale/en.json')

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()

const refIndex = process.argv.indexOf('--ref')
const ref = refIndex >= 0 ? process.argv[refIndex + 1] : 'HEAD'

const commit = (() => {
  try {
    return git('rev-parse', `${ref}^{commit}`)
  } catch {
    throw new Error(`解析不了 ref「${ref}」：确认这个 tag / 提交存在，且目录是 git 仓库。`)
  }
})()

const repositoryUrl = (() => {
  try {
    const remote = git('remote', 'get-url', 'origin')
    return remote.replace(/^git@github\.com:/, 'https://github.com/').replace(/\.git$/, '')
  } catch {
    throw new Error('还没有 origin 远端：先推到一个公开仓库（GitHub / GitLab / Gitea 都可以）。')
  }
})()

const publishTimestamp = Number(git('show', '-s', '--format=%ct', commit)) || Math.floor(Date.now() / 1000)

const engineDsh = pkg.engines?.dsh

const version = {
  version: pkg.version,
  publishTimestamp,
  source: useNpm
    ? { type: 'npm' }
    : { type: 'git', url: repositoryUrl, commit },
  ...(engineDsh ? { engines: { dsh: engineDsh } } : {}),
}

const index = {
  format: 1,
  title: { en: en.title ?? pkg.name, zh: zh.title ?? pkg.name },
  plugins: [
    {
      name: pkg.name,
      title: { en: en.title ?? pkg.name, zh: zh.title ?? pkg.name },
      description: { en: en.description ?? '', zh: zh.description ?? '' },
      icon: 'icons/icon.svg',
      author: 'yangsh',
      homepage: `${repositoryUrl}#readme`,
      repository: { url: repositoryUrl },
      versions: [version],
    },
  ],
}

const out = join(root, 'market')
mkdirSync(join(out, 'icons'), { recursive: true })
copyFileSync(join(root, 'icon.svg'), join(out, 'icons/icon.svg'))
writeFileSync(join(out, 'index.json'), `${JSON.stringify(index, null, 2)}\n`)
console.log(`写入 ${join(out, 'index.json')}`)
console.log(`来源：${version.source.type === 'npm' ? 'npm' : `${repositoryUrl}@${commit.slice(0, 8)}`}`)
