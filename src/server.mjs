import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { groupAudience, replyHandoffs } from './mentions.mjs'
import { runAgent } from './agent.mjs'
import { Store } from './store.mjs'

const root = dirname(import.meta.dirname)
let store
const running = new Map()
const queues = new Map()
const MAX_HANDOFFS = 8
let address

function reply(response, status, data) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store'
  })
  response.end(JSON.stringify(data))
}

function requiredString(value, label, max) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new Error(`${label}必须是 1–${max} 个字符。`)
  }
  return value.trim()
}

async function body(request) {
  const chunks = []
  let bytes = 0
  for await (const chunk of request) {
    bytes += chunk.length
    if (bytes > 64_000) {
      throw new Error('请求内容过长。')
    }
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new Error('请求必须是 JSON。')
  }
}

function conversation(scope, id) {
  if (scope === 'bot') {
    const bot = store.state.bots.find((item) => item.id === id)
    if (!bot) {
      throw new Error('Bot 不存在。')
    }
    return { bots: [bot], defaultBotId: bot.id }
  }
  if (scope === 'group') {
    const group = store.state.groups.find((item) => item.id === id)
    if (!group) {
      throw new Error('群组不存在。')
    }
    return {
      bots: group.botIds
        .map((botId) => store.state.bots.find((bot) => bot.id === botId))
        .filter(Boolean),
      defaultBotId: group.defaultBotId
    }
  }
  throw new Error('未知聊天类型。')
}

async function processMessage(scope, id, rootMessage) {
  const key = `${scope}:${id}`
  running.set(key, rootMessage.id)
  try {
    const { bots, defaultBotId } = conversation(scope, id)
    const pending = scope === 'bot' ? [id] : groupAudience(rootMessage.text, bots, defaultBotId)
    const visited = new Set()
    while (pending.length > 0 && visited.size < MAX_HANDOFFS) {
      const botId = pending.shift()
      if (visited.has(botId)) {
        continue
      }
      visited.add(botId)
      const bot = bots.find((member) => member.id === botId)
      if (!bot) {
        throw new Error('群组成员已不存在。')
      }
      const text = await runAgent(bot, store.context(scope, id, rootMessage.id), bots)
      store.appendMessage({
        scope,
        conversationId: id,
        author: { kind: 'bot', botId },
        text,
        rootId: rootMessage.id
      })
      if (scope === 'group') {
        for (const target of replyHandoffs(text, bots, botId)) {
          if (!visited.has(target) && !pending.includes(target)) {
            pending.push(target)
          }
        }
      }
    }
    if (pending.length > 0) {
      throw new Error('群组接力达到本地上限，请从聊天中继续。')
    }
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error)
    console.error('[bot-run]', text)
    store.appendMessage({
      scope,
      conversationId: id,
      author: { kind: 'system' },
      text: `运行失败：${text}`,
      rootId: rootMessage.id
    })
  } finally {
    running.delete(key)
  }
}

function queueMessage(scope, id, message) {
  const key = `${scope}:${id}`
  const previous = queues.get(key) ?? Promise.resolve()
  const next = previous.catch(() => {}).then(() => processMessage(scope, id, message))
  queues.set(key, next)
  const done = () => {
    if (queues.get(key) === next) {
      queues.delete(key)
    }
  }
  void next.then(done, (error) => {
    console.error('[bot-queue]', error)
    done()
  })
}

const staticFiles = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8']
}

const server = createServer(async (request, response) => {
  try {
    if (
      request.headers.host !== address ||
      (request.method === 'POST' &&
        request.headers.origin &&
        request.headers.origin !== `http://${address}`)
    ) {
      return reply(response, 403, { error: '仅允许本机页面访问。' })
    }
    const path = new URL(request.url, 'http://localhost').pathname
    if (request.method === 'GET' && path === '/api/state') {
      return reply(response, 200, { ...store.state, running: [...running.keys()] })
    }
    if (request.method === 'POST' && path === '/api/bots') {
      const input = await body(request)
      const agent = input.agent
      if (!['claude', 'codex'].includes(agent)) {
        throw new Error('请选择 Claude 或 Codex。')
      }
      const bot = store.createBot({
        name: requiredString(input.name, '名称', 64),
        identity: typeof input.identity === 'string' ? input.identity.slice(0, 4000).trim() : '',
        agent
      })
      return reply(response, 201, bot)
    }
    if (request.method === 'POST' && path === '/api/groups') {
      const input = await body(request)
      const botIds = input.botIds
      if (
        !Array.isArray(botIds) ||
        botIds.length < 2 ||
        new Set(botIds).size !== botIds.length ||
        botIds.some((id) => !store.state.bots.some((bot) => bot.id === id))
      ) {
        throw new Error('群组需要至少两个不同的现有 Bot。')
      }
      return reply(
        response,
        201,
        store.createGroup({ name: requiredString(input.name, '名称', 64), botIds })
      )
    }
    if (request.method === 'POST' && path === '/api/messages') {
      const input = await body(request)
      conversation(input.scope, input.id)
      const message = store.appendMessage({
        scope: input.scope,
        conversationId: input.id,
        author: { kind: 'human' },
        text: requiredString(input.text, '消息', 16_000)
      })
      queueMessage(input.scope, input.id, message)
      return reply(response, 202, message)
    }
    const staticFile = staticFiles[path]
    if (request.method === 'GET' && staticFile) {
      response.writeHead(200, {
        'content-type': staticFile[1],
        'cache-control': 'no-store',
        'content-security-policy': "default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
      })
      return response.end(readFileSync(join(root, 'public', staticFile[0])))
    }
    return reply(response, 404, { error: '未找到。' })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    reply(response, 400, { error: message })
  }
})

export function startServer({
  port = Number(process.env.TASK_MANAGER_PORT ?? 4173),
  dataDirectory = process.env.TASK_MANAGER_DATA_DIR || join(root, '.local')
} = {}) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('TASK_MANAGER_PORT 必须是有效端口。')
  }
  if (server.listening) {
    throw new Error('本地服务已启动。')
  }
  store = new Store(dataDirectory)
  return new Promise((resolveReady, rejectReady) => {
    const failed = (error) => rejectReady(error)
    server.once('error', failed)
    server.listen(port, '127.0.0.1', () => {
      server.off('error', failed)
      address = `127.0.0.1:${server.address().port}`
      const url = `http://${address}/`
      console.log(`task_manager 已启动：${url}`)
      resolveReady({
        url,
        close: async () => {
          await new Promise((resolveClosed, rejectClosed) => {
            server.close((error) => (error ? rejectClosed(error) : resolveClosed()))
          })
          await Promise.allSettled([...queues.values()])
        }
      })
    })
  })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer().catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
}
