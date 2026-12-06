import { readFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import os from 'node:os'

const configPath = path.join(os.homedir(), 'AppData/Roaming/netlify/Config/config.json')
const cfg = JSON.parse(readFileSync(configPath, 'utf8'))
const user = Object.values(cfg.users || {})[0]
const token = user?.auth?.token
if (!token) {
  console.error('No Netlify token found. Run: npx netlify login')
  process.exit(1)
}

const accountSlug = 'jayson-castillanes'
const siteName = 'ilink-campus-live'
const appDir = path.resolve('C:/xampp/htdocs/school map/app')

async function api(method, urlPath, body) {
  const res = await fetch(`https://api.netlify.com/api/v1${urlPath}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  let data
  try {
    data = JSON.parse(text)
  } catch {
    data = { raw: text }
  }
  if (!res.ok) {
    const err = new Error(`${method} ${urlPath} -> ${res.status}`)
    err.data = data
    throw err
  }
  return data
}

let site
try {
  site = await api('POST', `/${accountSlug}/sites`, {
    name: siteName,
    force_ssl: true,
  })
  console.log('created_site', site.ssl_url || site.url, site.id)
} catch (e) {
  if (e.data?.errors?.name || String(e.data?.message || '').includes('name')) {
    const sites = await api('GET', `/${accountSlug}/sites`)
    site = (Array.isArray(sites) ? sites : []).find((s) => s.name === siteName) || sites?.[0]
    if (!site) throw e
    console.log('using_existing_site', site.ssl_url || site.url, site.id)
  } else if (e.data) {
    console.error(JSON.stringify(e.data))
    throw e
  } else {
    throw e
  }
}

// Ensure no visitor password / identity gate on free public site
try {
  await api('PUT', `/sites/${site.id}`, {
    password: null,
    force_ssl: true,
  })
  console.log('password_cleared')
} catch (e) {
  console.log('password_clear_skip', e.message)
}

if (!existsSync(appDir)) {
  console.error('Missing app dir', appDir)
  process.exit(1)
}

const out = execFileSync(
  'npx',
  ['--yes', 'netlify', 'deploy', '--dir', appDir, '--prod', '--site', site.id],
  {
    encoding: 'utf8',
    env: { ...process.env, NETLIFY_AUTH_TOKEN: token },
    shell: true,
  },
)
console.log(out)
console.log('LIVE_URL', site.ssl_url || site.url || `https://${siteName}.netlify.app`)
