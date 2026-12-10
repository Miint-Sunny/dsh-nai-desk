import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

try {
  const [destination, ...extra] = process.argv.slice(2)
  if (!destination || extra.length) throw new Error('Usage: npm run release:assets -- <new output directory>')
  const output = resolve(destination)
  if (existsSync(output)) throw new Error(`Output already exists: ${output}`)

  mkdirSync(dirname(output), { recursive: true })
  const staging = mkdtempSync(join(dirname(output), '.release-assets-'))
  try {
    execFileSync(process.execPath, [process.env.npm_execpath, 'pack', '--offline', '--pack-destination', staging], {
      cwd: new URL('../', import.meta.url), stdio: 'inherit',
    })
    const [file, ...unexpected] = readdirSync(staging)
    if (!file?.endsWith('.tgz') || unexpected.length) throw new Error('Expected one NAI Desk tgz from npm pack')
    const digest = createHash('sha256').update(readFileSync(join(staging, file))).digest('hex')
    writeFileSync(join(staging, 'SHA256SUMS.txt'), `${digest}  ${file}\n`)
    if (existsSync(output)) throw new Error(`Output already exists: ${output}`)
    renameSync(staging, output)
    console.log(join(output, file))
    console.log(join(output, 'SHA256SUMS.txt'))
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
