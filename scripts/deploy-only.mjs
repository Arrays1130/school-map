import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash } from 'node:crypto'

const configPath = path.join(os.homedir(), 'AppData/Roaming/netlify/Config/config.json')
const cfg = JSON.parse(readFileSync(configPath, 'utf8'))
const token = Object.values(cfg.users || {})[0]?.auth?.token
const siteId = '52e49801-20f2-4ef3-950a-4689a4ec31fa'
const appDir = path.resolve('C:/xampp/htdocs/school map/app')

function walk(dir, base = dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    const st = statSync(full)
    if (st.isDirectory()) walk(full, base, out)
    else out.push({ full, rel: path.relative(base, full).split(path.sep).join('/') })
  }
  return out
}

const fileList = walk(appDir)
const filesMap = {}
const byPath = {}
for (const f of fileList) {
  const buf = readFileSync(f.full)
  const sha = createHash('sha1').update(buf).digest('hex')
  const webPath = `/${f.rel}`
  filesMap[webPath] = sha
  byPath[webPath] = buf
}

const createRes = await fetch(`https://api.netlify.com/api/v1/sites/${siteId}/deploys`, {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ files: filesMap }),
})
const deploy = await createRes.json()
if (!createRes.ok) {
  console.error(deploy)
  process.exit(1)
}
console.log('deploy_id', deploy.id)
console.log('state', deploy.state, 'required', (deploy.required || []).length)

const needed = new Set(deploy.required || [])
for (const [webPath, sha] of Object.entries(filesMap)) {
  // Netlify only wants digests listed in `required`. Empty = nothing to upload.
  if (!needed.has(sha)) continue
  const buf = byPath[webPath]
  const encoded = webPath
    .split('/')
    .map((p) => encodeURIComponent(p))
    .join('/')
  const res = await fetch(`https://api.netlify.com/api/v1/deploys/${deploy.id}/files${encoded}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/octet-stream',
    },
    body: buf,
  })
  if (!res.ok) {
    console.error('fail', webPath, res.status, await res.text())
    process.exit(1)
  }
  process.stdout.write('.')
}

const poll = await fetch(`https://api.netlify.com/api/v1/deploys/${deploy.id}`, {
  headers: { Authorization: `Bearer ${token}` },
})
const finalDep = await poll.json()
console.log('\nstate', finalDep.state)
console.log('LIVE_URL', finalDep.ssl_url || finalDep.url || 'https://ilink-campus-live.netlify.app')
