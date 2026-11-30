import assert from 'node:assert/strict'
import { mkdtempSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { Store } from '../src/store.mjs'

test('Bot、群组和聊天在重新打开状态文件后保留', () => {
  const directory = mkdtempSync(join(tmpdir(), 'task-manager-store-'))
  try {
    const first = new Store(directory)
    const a = first.createBot({ name: '甲', identity: '处理', agent: 'claude' })
    const b = first.createBot({ name: '乙', identity: '复核', agent: 'codex' })
    const group = first.createGroup({ name: '项目组', botIds: [a.id, b.id] })
    const message = first.appendMessage({
      scope: 'group',
      conversationId: group.id,
      author: { kind: 'human' },
      text: '@甲 开始'
    })
    first.appendMessage({
      scope: 'group',
      conversationId: group.id,
      author: { kind: 'bot', botId: a.id },
      text: '已收到',
      rootId: message.id
    })
    const reopened = new Store(directory)
    assert.deepEqual(reopened.state.bots, [a, b])
    assert.deepEqual(reopened.state.groups, [group])
    assert.equal(reopened.context('group', group.id, message.id).length, 2)
  } finally {
    unlinkSync(join(directory, 'state.json'))
    rmdirSync(directory)
  }
})
