import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export class Store {
  constructor(directory) {
    this.directory = directory
    this.path = join(directory, 'state.json')
    mkdirSync(directory, { recursive: true, mode: 0o700 })
    this.state = existsSync(this.path)
      ? JSON.parse(readFileSync(this.path, 'utf8'))
      : { version: 1, bots: [], groups: [], messages: [] }
    if (
      this.state.version !== 1 ||
      !Array.isArray(this.state.bots) ||
      !Array.isArray(this.state.groups) ||
      !Array.isArray(this.state.messages)
    ) {
      throw new Error('本地状态文件格式不受支持。')
    }
  }

  save(next) {
    const temporary = join(this.directory, `state.${process.pid}.${randomUUID()}.tmp`)
    writeFileSync(temporary, JSON.stringify(next, null, 2), { mode: 0o600 })
    renameSync(temporary, this.path)
    this.state = next
  }

  createBot({ name, identity, agent }) {
    if (this.state.bots.some((bot) => bot.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      throw new Error('Bot 名称已存在。')
    }
    const bot = { id: randomUUID(), name, identity, agent, createdAt: Date.now() }
    this.save({ ...this.state, bots: [...this.state.bots, bot] })
    return bot
  }

  createGroup({ name, botIds }) {
    if (
      this.state.groups.some((group) => group.name.toLocaleLowerCase() === name.toLocaleLowerCase())
    ) {
      throw new Error('群组名称已存在。')
    }
    const group = {
      id: randomUUID(),
      name,
      botIds,
      defaultBotId: botIds[0],
      createdAt: Date.now()
    }
    this.save({ ...this.state, groups: [...this.state.groups, group] })
    return group
  }

  appendMessage({ scope, conversationId, author, text, rootId }) {
    const message = {
      id: randomUUID(),
      scope,
      conversationId,
      author,
      text,
      rootId,
      createdAt: Date.now()
    }
    message.rootId ??= message.id
    this.save({ ...this.state, messages: [...this.state.messages, message] })
    return message
  }

  conversation(scope, id) {
    return this.state.messages.filter(
      (message) => message.scope === scope && message.conversationId === id
    )
  }

  context(scope, id, rootId) {
    const messages = this.conversation(scope, id)
    const rootIndex = messages.findIndex((message) => message.id === rootId)
    const allowedRoots = new Set(
      messages
        .slice(0, rootIndex + 1)
        .filter((message) => message.author.kind === 'human')
        .map((message) => message.id)
    )
    return messages.filter((message) => allowedRoots.has(message.rootId)).slice(-16)
  }
}
