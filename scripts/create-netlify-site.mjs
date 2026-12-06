import { execFileSync } from 'node:child_process'

const data = JSON.stringify({
  account_slug: 'jayson-castillanes',
  name: 'ilink-campus-live',
  force_ssl: true,
})

const out = execFileSync(
  'npx',
  ['--yes', 'netlify', 'api', 'createSiteInTeam', '--data', data],
  { encoding: 'utf8', shell: true },
)
console.log(out)
