import { readFileSync, writeFileSync } from 'node:fs'

const SOURCE = process.argv[2] || '/Users/yangsh/Documents/dsharness/boss-workbench/data.js'
const OUT = process.argv[3] || '/tmp/boss-radar-seed.json'

const text = readFileSync(SOURCE, 'utf8')
const sandbox = {}
new Function('window', text)(sandbox)
const meta = sandbox.META || {}
const rows = sandbox.JOBS || []

const jobs = rows.map(row => ({
  id: row.job_id,
  title: row.title,
  company: row.company,
  salary: row.salary,
  city: row.city,
  district: row.district,
  experience: row.experience,
  education: row.education,
  industry: row.industry,
  companyScale: row.scale,
  companyStage: row.stage,
  skills: row.skills || [],
  welfare: row.welfare || [],
  bossName: row.boss_name,
  bossTitle: row.boss_title,
  bossActive: row.active || row.boss_active || '',
  url: row.job_url,
  jd: row.jd || '',
  address: row.address || '',
}))

const collectedAt = meta.collectedAt
  ? `${meta.collectedAt.replace(' ', 'T')}:00+08:00`
  : new Date().toISOString()

writeFileSync(OUT, JSON.stringify({
  collectedAt,
  source: SOURCE,
  count: jobs.length,
  jobs,
}, null, 1))

console.log(`wrote ${jobs.length} jobs → ${OUT} (collectedAt ${collectedAt})`)
console.log('with jd:', jobs.filter(job => job.jd).length, '| active labels:', [...new Set(jobs.map(job => job.bossActive))].join(' / '))
