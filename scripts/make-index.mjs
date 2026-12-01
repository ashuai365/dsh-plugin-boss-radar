/**
 * 生成 DSH 插件索引（format 1）。
 *
 * 用法：
 *   node scripts/make-index.mjs            # 用当前 git HEAD 生成 market/index.json
 *   node scripts/make-index.mjs --npm      # 版本来源写 npm（需已发布到 npm）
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

const commit = (() => {
  try {
    return git('rev-parse', 'HEAD')
  } catch {
    throw new Error('这个目录还不是 git 仓库：先 git init / 提交，再生成索引。')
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

const publishTimestamp = Number(git('show', '-s', '--format=%ct', 'HEAD')) || Math.floor(Date.now() / 1000)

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
  title: { en: en.meta?.title ?? pkg.name, zh: zh.meta?.title ?? pkg.name },
  plugins: [
    {
      name: pkg.name,
      title: { en: en.meta?.title ?? pkg.name, zh: zh.meta?.title ?? pkg.name },
      description: { en: en.meta?.description ?? '', zh: zh.meta?.description ?? '' },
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
