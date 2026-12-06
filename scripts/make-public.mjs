import { readFileSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const configPath = path.join(os.homedir(), 'AppData/Roaming/netlify/Config/config.json')
const cfg = JSON.parse(readFileSync(configPath, 'utf8'))
const token = Object.values(cfg.users || {})[0]?.auth?.token
const siteId = '52e49801-20f2-4ef3-950a-4689a4ec31fa'

async function api(method, urlPath, body) {
  const res = await fetch(`https://api.netlify.com/api/v1${urlPath}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, data }
}

const before = await api('GET', `/sites/${siteId}`)
const s = before.data
console.log(
  JSON.stringify(
    {
      name: s.name,
      ssl_url: s.ssl_url,
      password: s.password,
      password_context: s.password_context,
      sso_login: s.sso_login,
      sso_login_context: s.sso_login_context,
      published_deploy: s.published_deploy?.state,
    },
    null,
    2,
  ),
)

// Clear visitor password and force SSL
const updates = [
  { password: '' },
  { password: null },
  { password_context: null },
  { force_ssl: true, ssl: true },
]

for (const body of updates) {
  const r = await api('PATCH', `/sites/${siteId}`, body)
  console.log('patch', JSON.stringify(body), r.status, r.data?.password, r.data?.message || r.data?.errors || 'ok')
}

const after = await api('GET', `/sites/${siteId}`)
console.log(
  'after',
  JSON.stringify({
    password: after.data.password,
    password_context: after.data.password_context,
    ssl_url: after.data.ssl_url,
  }),
)
