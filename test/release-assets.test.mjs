import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const repo = fileURLToPath(new URL('..', import.meta.url))
const { version, name } = JSON.parse(readFileSync(join(repo, 'package.json')))

test('the release command ships the built tgz and its verified SHA256SUMS.txt', t => {
  const scratch = mkdtempSync(join(tmpdir(), 'nai-release-assets-'))
  t.after(() => rmSync(scratch, { recursive: true, force: true }))
  const output = join(scratch, 'release assets')
  execFileSync('npm', ['run', 'release:assets', '--', output], {
    cwd: repo,
    env: { ...process.env, npm_config_offline: 'true' },
  })
  const archive = `miint-sunny-dsh-nai-desk-${version}.tgz`
  assert.deepEqual(readdirSync(output).sort(), ['SHA256SUMS.txt', archive])
  const checksum = readFileSync(join(output, 'SHA256SUMS.txt'), 'utf8').match(/^[a-f0-9]{64}  ([^\n]+)\n$/)
  assert.equal(checksum?.[1], archive)
  execFileSync('shasum', ['-a', '256', '-c', 'SHA256SUMS.txt'], { cwd: output })
  const tar = join(output, archive)
  const pkg = JSON.parse(execFileSync('tar', ['-xOf', tar, 'package/package.json']))
  assert.equal(pkg.name, name)
  assert.equal(pkg.version, version)
  const files = execFileSync('tar', ['-tzf', tar], { encoding: 'utf8' })
  assert.match(files, /^package\/lib\/index\.js$/m)
})
