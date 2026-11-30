import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { startServer } from '../src/server.mjs'

test('本机服务使用空闲端口并隔离数据', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'task-manager-server-'))
  let service
  try {
    service = await startServer({ port: 0, dataDirectory: directory })
    const page = await fetch(service.url)
    assert.equal(page.status, 200)
    assert.match(page.headers.get('content-security-policy'), /default-src 'self'/)

    const rejected = await fetch(new URL('api/bots', service.url), {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://example.com' },
      body: JSON.stringify({ name: '甲', agent: 'codex' })
    })
    assert.equal(rejected.status, 403)

    const created = await fetch(new URL('api/bots', service.url), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: '甲', agent: 'codex' })
    })
    assert.equal(created.status, 201)
    const state = await (await fetch(new URL('api/state', service.url))).json()
    assert.equal(state.bots[0].name, '甲')
  } finally {
    if (service) await service.close()
    const statePath = join(directory, 'state.json')
    if (existsSync(statePath)) unlinkSync(statePath)
    rmdirSync(directory)
  }
})
