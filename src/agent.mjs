import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const TIMEOUT_MS = 180_000
const MAX_OUTPUT = 256_000

function execute(command, args, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] })
    const stdout = []
    const stderr = []
    let stdoutBytes = 0
    let stderrBytes = 0
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGTERM')
      setTimeout(() => child.kill('SIGKILL'), 5_000).unref()
    }, TIMEOUT_MS)
    timer.unref()
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.stdout.on('data', (part) => {
      stdoutBytes += part.length
      if (stdoutBytes <= MAX_OUTPUT) {
        stdout.push(part)
      } else {
        child.kill('SIGTERM')
      }
    })
    child.stderr.on('data', (part) => {
      stderrBytes += part.length
      if (stderrBytes <= MAX_OUTPUT) {
        stderr.push(part)
      } else {
        child.kill('SIGTERM')
      }
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (timedOut) {
        reject(new Error(`${command} 运行超时。`))
      } else if (stdoutBytes > MAX_OUTPUT || stderrBytes > MAX_OUTPUT) {
        reject(new Error(`${command} 输出超过上限。`))
      } else if (code !== 0) {
        reject(
          new Error(
            `${command} 退出码 ${code}: ${Buffer.concat(stderr).toString('utf8').trim().slice(-800)}`
          )
        )
      } else {
        resolve(Buffer.concat(stdout).toString('utf8').trim())
      }
    })
    child.stdin.end(input ?? '')
  })
}

function transcript(messages, bots) {
  return messages
    .map((message) => {
      const speaker =
        message.author.kind === 'human'
          ? '用户'
          : message.author.kind === 'bot'
            ? (bots.find((bot) => bot.id === message.author.botId)?.name ?? 'Bot')
            : '系统'
      return `${speaker}: ${message.text}`
    })
    .join('\n\n')
    .slice(-16_000)
}

export async function runAgent(bot, messages, bots) {
  const team =
    bots.length > 1
      ? `群组成员：${bots.map((member) => member.name).join('、')}。需要交给其他成员时，在回复中写 @成员名。`
      : ''
  const identity = `你是 ${bot.name}。身份：${bot.identity || '负责回复用户交办的事项。'}。${team}请直接回复当前任务，不要重复整段聊天记录。`
  const prompt = `以下是最近的聊天记录。请回复最后一条需要你处理的消息。\n\n${transcript(messages, bots)}`
  let reply
  if (bot.agent === 'claude') {
    reply = await execute('claude', [
      '-p',
      '--output-format',
      'text',
      '--permission-mode',
      'plan',
      '--append-system-prompt',
      identity,
      prompt
    ])
  } else if (bot.agent === 'codex') {
    const output = join(tmpdir(), `task-manager-codex-${randomUUID()}.txt`)
    try {
      await execute(
        'codex',
        [
          'exec',
          '--sandbox',
          'read-only',
          '--skip-git-repo-check',
          '--ephemeral',
          '--output-last-message',
          output,
          '-'
        ],
        `${identity}\n\n${prompt}`
      )
      const outputFile = statSync(output, { throwIfNoEntry: false })
      if (!outputFile) {
        throw new Error('codex 未生成回复文件。')
      }
      if (outputFile.size > MAX_OUTPUT) {
        throw new Error('codex 回复超过上限。')
      }
      reply = readFileSync(output, 'utf8').trim()
    } finally {
      rmSync(output, { force: true })
    }
  } else {
    throw new Error(`不支持的智能体：${bot.agent}`)
  }
  if (!reply) {
    throw new Error(`${bot.agent} 没有返回内容。`)
  }
  return reply
}
