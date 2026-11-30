const $ = (id) => document.getElementById(id)
const state = { bots: [], groups: [], messages: [], running: [] }
let selected = null
let lastSnapshot = ''
let dialogKind = 'bot'

function node(tag, className, text) {
  const element = document.createElement(tag)
  if (className) {
    element.className = className
  }
  if (text !== undefined) {
    element.textContent = text
  }
  return element
}

function face(name) {
  const element = node('span', 'face', name.slice(0, 1).toUpperCase())
  let code = 0
  for (const character of name) {
    code = (code * 31 + character.charCodeAt(0)) % 360
  }
  element.style.setProperty('--face-hue', String(code))
  return element
}

function current() {
  return selected?.scope === 'group'
    ? state.groups.find((group) => group.id === selected.id)
    : state.bots.find((bot) => bot.id === selected?.id)
}

function roster() {
  const group = current()
  return selected?.scope === 'group'
    ? group.botIds.map((id) => state.bots.find((bot) => bot.id === id)).filter(Boolean)
    : group
      ? [group]
      : []
}

function select(scope, id) {
  selected = { scope, id }
  localStorage.setItem('task-manager-selection', JSON.stringify(selected))
  render()
}

function sidebarRow(scope, item, subtitle) {
  const button = node(
    'button',
    `sidebar-row ${selected?.scope === scope && selected?.id === item.id ? 'selected' : ''}`
  )
  button.type = 'button'
  button.append(face(item.name))
  const copy = node('span', 'sidebar-copy')
  copy.append(node('strong', '', item.name), node('small', '', subtitle))
  button.append(copy)
  button.onclick = () => select(scope, item.id)
  return button
}

function renderSidebar() {
  const list = $('sidebar-list')
  list.replaceChildren()
  if (state.groups.length) {
    list.append(node('div', 'sidebar-section-label', '群组'))
    for (const group of state.groups) {
      const names = group.botIds
        .map((id) => state.bots.find((bot) => bot.id === id)?.name)
        .filter(Boolean)
      list.append(sidebarRow('group', group, names.join('、')))
    }
  }
  if (state.bots.length) {
    list.append(node('div', 'sidebar-section-label', 'Bot'))
    for (const bot of state.bots) {
      list.append(sidebarRow('bot', bot, bot.agent === 'claude' ? 'Claude Code' : 'Codex'))
    }
  }
  if (!state.bots.length) {
    const empty = node('div', 'sidebar-empty', '还没有 Bot')
    const create = node('button', 'sidebar-create', '新建 bot')
    create.onclick = () => openDialog('bot')
    empty.append(create)
    list.append(empty)
  }
}

function renderMessages() {
  const messages = $('messages')
  const atBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 90
  messages.replaceChildren()
  if (!selected || !current()) {
    const empty = node('div', 'empty-chat')
    empty.append(
      node('div', 'empty-icon', '◈'),
      node('h2', '', '让 Bot 开始工作'),
      node('p', '', '创建 Bot，并把需要处理的事项发给它。')
    )
    messages.append(empty)
    return
  }
  const conversation = state.messages.filter(
    (message) => message.scope === selected.scope && message.conversationId === selected.id
  )
  if (!conversation.length) {
    const empty = node('div', 'empty-chat')
    empty.append(
      node('div', 'empty-icon', '✧'),
      node('h2', '', current().name),
      node(
        'p',
        '',
        selected.scope === 'group'
          ? '开始与此群组对话。使用 @名称 或 @everyone 提及 bots。'
          : '开始聊天，把任务交给这个 Bot。'
      )
    )
    messages.append(empty)
  }
  for (const message of conversation) {
    const author =
      message.author.kind === 'human'
        ? '你'
        : message.author.kind === 'bot'
          ? (state.bots.find((bot) => bot.id === message.author.botId)?.name ?? 'Bot')
          : '系统'
    const row = node('article', `message ${message.author.kind}`)
    row.append(face(author))
    const content = node('div', 'message-content')
    const heading = node('div', 'message-heading')
    heading.append(
      node('strong', '', author),
      node(
        'time',
        '',
        new Date(message.createdAt).toLocaleTimeString('zh-CN', {
          hour: '2-digit',
          minute: '2-digit'
        })
      )
    )
    content.append(heading, node('div', 'message-text', message.text))
    row.append(content)
    messages.append(row)
  }
  if (state.running.includes(`${selected.scope}:${selected.id}`)) {
    messages.append(node('div', 'working', '●  Bot 正在回复…'))
  }
  if (atBottom) {
    messages.scrollTop = messages.scrollHeight
  }
}

function renderDetails() {
  const details = $('details')
  details.replaceChildren()
  if (!selected || !current()) {
    return
  }
  const item = current()
  details.append(node('div', 'details-title', selected.scope === 'group' ? '群组' : 'Bot'))
  const header = node('div', 'details-hero')
  header.append(face(item.name), node('strong', '', item.name))
  details.append(header)
  if (selected.scope === 'group') {
    details.append(node('div', 'detail-label', '成员'))
    for (const bot of roster()) {
      const row = node('div', 'member-row')
      row.append(face(bot.name), node('span', '', bot.name))
      if (bot.id === item.defaultBotId) {
        row.append(node('small', '', '默认回复'))
      }
      details.append(row)
    }
  } else {
    details.append(
      node('div', 'detail-label', '身份'),
      node('p', 'identity', item.identity || '未设置身份')
    )
    details.append(
      node('div', 'detail-label', '智能体'),
      node('p', 'identity', item.agent === 'claude' ? 'Claude Code' : 'Codex')
    )
  }
}

function render() {
  if (selected && !current()) {
    selected = null
  }
  const item = current()
  $('current-name').textContent = item?.name ?? 'Bots'
  $('current-subtitle').textContent = !item
    ? '选择或创建 Bot'
    : selected.scope === 'group'
      ? `${roster().length} 个成员 · 本地群组`
      : `${item.agent === 'claude' ? 'Claude Code' : 'Codex'} · 本地 Bot`
  $('current-icon').textContent = item?.name.slice(0, 1) ?? '◈'
  $('composer').hidden = !item
  $('recipient-label').textContent =
    selected?.scope === 'group'
      ? `回复：${state.bots.find((bot) => bot.id === item.defaultBotId)?.name ?? '群组'}`
      : '本地聊天'
  renderSidebar()
  renderMessages()
  renderDetails()
}

async function request(path, data) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(data)
  })
  const result = await response.json()
  if (!response.ok) {
    throw new Error(result.error ?? '请求失败')
  }
  return result
}

async function refresh() {
  try {
    const response = await fetch('/api/state', { cache: 'no-store' })
    if (!response.ok) {
      throw new Error('状态读取失败')
    }
    const result = await response.json()
    const snapshot = JSON.stringify(result)
    if (snapshot === lastSnapshot) {
      return
    }
    Object.assign(state, result)
    lastSnapshot = snapshot
    if (!selected) {
      selected = state.groups[0]
        ? { scope: 'group', id: state.groups[0].id }
        : state.bots[0]
          ? { scope: 'bot', id: state.bots[0].id }
          : null
    }
    render()
  } catch (error) {
    $('current-subtitle').textContent = `连接失败：${error.message}`
  }
}

function openDialog(kind) {
  dialogKind = kind
  $('create-form').reset()
  $('dialog-error').hidden = true
  $('dialog-title').textContent = kind === 'bot' ? '新建 bot' : '新建群组'
  $('bot-fields').hidden = kind !== 'bot'
  $('group-fields').hidden = kind !== 'group'
  const members = $('member-list')
  members.replaceChildren()
  if (kind === 'group') {
    for (const bot of state.bots) {
      const label = node('label', 'member-option')
      const box = node('input')
      box.type = 'checkbox'
      box.value = bot.id
      label.append(box, face(bot.name), node('span', '', bot.name))
      members.append(label)
    }
  }
  $('create-dialog').showModal()
}

function showNewMenu() {
  const old = document.querySelector('.new-menu')
  if (old) {
    return old.remove()
  }
  const menu = node('div', 'new-menu')
  for (const [name, kind] of [
    ['新建 bot', 'bot'],
    ['新建群组', 'group']
  ]) {
    const button = node('button', '', name)
    button.onclick = () => {
      menu.remove()
      openDialog(kind)
    }
    menu.append(button)
  }
  $('new-menu').after(menu)
}

function updateMentions() {
  const list = $('mention-list')
  list.replaceChildren()
  if (selected?.scope !== 'group') {
    return (list.hidden = true)
  }
  const input = $('message-input')
  const before = input.value.slice(0, input.selectionStart)
  const match = /@([^\s@]*)$/u.exec(before)
  if (!match) {
    return (list.hidden = true)
  }
  const names = ['everyone', ...roster().map((bot) => bot.name)].filter((name) =>
    name.toLocaleLowerCase().includes(match[1].toLocaleLowerCase())
  )
  for (const name of names) {
    const button = node('button', '', `@${name}`)
    button.type = 'button'
    button.onmousedown = (event) => event.preventDefault()
    button.onclick = () => {
      const cursor = input.selectionStart
      input.value = `${input.value.slice(0, cursor - match[0].length)}@${name} ${input.value.slice(cursor)}`
      list.hidden = true
      input.focus()
    }
    list.append(button)
  }
  list.hidden = names.length === 0
}

try {
  selected = JSON.parse(localStorage.getItem('task-manager-selection'))
} catch {}
$('new-menu').onclick = showNewMenu
$('dialog-close').onclick = () => $('create-dialog').close()
$('dialog-cancel').onclick = () => $('create-dialog').close()
$('message-input').oninput = updateMentions
$('message-input').onkeydown = (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    if (!$('mention-list').hidden) {
      $('mention-list').querySelector('button')?.click()
    } else {
      $('composer').requestSubmit()
    }
  }
}
$('composer').onsubmit = async (event) => {
  event.preventDefault()
  const input = $('message-input')
  const text = input.value.trim()
  if (!text || !selected) {
    return
  }
  try {
    await request('/api/messages', { ...selected, text })
    input.value = ''
    $('mention-list').hidden = true
    await refresh()
  } catch (error) {
    alert(error.message)
  }
}
$('create-form').onsubmit = async (event) => {
  event.preventDefault()
  try {
    const name = $('create-name').value
    const created =
      dialogKind === 'bot'
        ? await request('/api/bots', {
            name,
            identity: $('create-identity').value,
            agent: $('create-agent').value
          })
        : await request('/api/groups', {
            name,
            botIds: [...$('member-list').querySelectorAll('input:checked')].map((box) => box.value)
          })
    $('create-dialog').close()
    await refresh()
    select(dialogKind, created.id)
  } catch (error) {
    $('dialog-error').textContent = error.message
    $('dialog-error').hidden = false
  }
}
refresh()
setInterval(refresh, 1200)
