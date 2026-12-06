import { readFileSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const configPath = path.join(os.homedir(), 'AppData/Roaming/netlify/Config/config.json')
const cfg = JSON.parse(readFileSync(configPath, 'utf8'))
const token = Object.values(cfg.users || {})[0]?.auth?.token
const siteId = '52e49801-20f2-4ef3-950a-4689a4ec31fa'
const accountId = '6affec472419af52a29481fb'

async function api(method, urlPath, body) {
  const res = await fetch(`https://api.netlify.com/api/v1${urlPath}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(async () => ({ raw: await res.text() }))
  return { ok: res.ok, status: res.status, data }
}

for (const body of [
  { sso_login: false },
  { sso_login: false, sso_login_context: null },
  { password_context: null, sso_login: false },
]) {
  const r = await api('PATCH', `/sites/${siteId}`, body)
  console.log('site_patch', r.status, JSON.stringify(body), 'sso=', r.data.sso_login, 'pwctx=', r.data.password_context)
}

// Team defaults that force SSO/password on every site
for (const body of [
  { site_sso_login: false },
  { site_sso_login: false, site_password_context: null },
  { site_sso_login: false, site_sso_login_context: null, has_site_password: false },
]) {
  const r = await api('PUT', `/accounts/${accountId}`, body)
  console.log('account_put', r.status, JSON.stringify(body), r.data.site_sso_login, r.data.message || r.data.errors || 'ok')
}

const site = await api('GET', `/sites/${siteId}`)
console.log(
  'final_site',
  JSON.stringify({
    sso_login: site.data.sso_login,
    sso_login_context: site.data.sso_login_context,
    password: site.data.password,
    password_context: site.data.password_context,
  }),
)

const acct = await api('GET', `/accounts/${accountId}`)
console.log(
  'final_account',
  JSON.stringify({
    site_sso_login: acct.data.site_sso_login,
    site_sso_login_context: acct.data.site_sso_login_context,
    site_password_context: acct.data.site_password_context,
    has_site_password: acct.data.has_site_password,
  }),
)
