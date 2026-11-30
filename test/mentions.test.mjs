import assert from 'node:assert/strict'
import test from 'node:test'
import { groupAudience, replyHandoffs } from '../src/mentions.mjs'

const bots = [
  { id: 'a', name: '甲' },
  { id: 'b', name: '乙' }
]

test('群组默认回复、指定成员和全员提及', () => {
  assert.deepEqual(groupAudience('请处理', bots, 'a'), ['a'])
  assert.deepEqual(groupAudience('@乙 请处理', bots, 'a'), ['b'])
  assert.deepEqual(groupAudience('@乙，请处理', bots, 'a'), ['b'])
  assert.deepEqual(groupAudience('@乙。', bots, 'a'), ['b'])
  assert.deepEqual(groupAudience('@everyone 请处理', bots, 'a'), ['a', 'b'])
  assert.throws(() => groupAudience('@不存在 请处理', bots, 'a'), /没有被提及/)
})

test('回复接力忽略引文、代码和自己', () => {
  assert.deepEqual(replyHandoffs('已完成，@乙 请复核。', bots, 'a'), ['b'])
  assert.deepEqual(replyHandoffs('已完成，请 @乙，复核。', bots, 'a'), ['b'])
  assert.deepEqual(replyHandoffs('`@乙`\n> @乙\n“@乙”\n@甲', bots, 'a'), [])
})
