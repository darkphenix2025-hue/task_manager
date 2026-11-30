// Adapted from Orca's src/shared/bots/bot-group-mentions.ts at 3effa6745a774bd8585e9d80d3d4070d2c36755a.
const MENTION_START = /(^|[^\p{L}\p{N}_.@])@/gu
const MENTION_END = /^(?:$|[\s,:;!?），、；：！？。]|\.(?:\s|$))/u
const REPLY_END = /^(?![\p{L}\p{N}_])/u
const LEADING_GAP = /^[\s,:!?，、：！？]*$/u
const QUOTED_ROOM_HISTORY = /<quoted_room_history>[\s\S]*?(?:<\/quoted_room_history>|(?![\s\S]))/gu
const UNADDRESSED_PROSE =
  /```[\s\S]*?(?:```|(?![\s\S]))|~~~[\s\S]*?(?:~~~|(?![\s\S]))|`[^`\n]*`|^[ \t]*>.*$|“[^”]*”|"[^"\n]*"/gmu
const FILE_REFERENCE = /@(?:[\\/~]|[a-z]:[\\/])\S*/giu

function blank(text, pattern) {
  return text.replace(pattern, (part) => ' '.repeat(part.length))
}

function mentions(text, bots, endPattern = MENTION_END, prosePattern = UNADDRESSED_PROSE) {
  const safe = blank(blank(text, FILE_REFERENCE), prosePattern)
  const found = []
  let leadingEnd = 0
  for (const match of safe.matchAll(MENTION_START)) {
    const start = match.index + match[1].length
    if (start < (found.at(-1)?.end ?? 0)) {
      continue
    }
    const rest = safe.slice(start)
    const leading = leadingEnd !== null && LEADING_GAP.test(safe.slice(leadingEnd, start))
    const named = bots.filter(
      (bot) =>
        rest.slice(1, 1 + bot.name.length).toLocaleLowerCase() === bot.name.toLocaleLowerCase() &&
        endPattern.test(rest.slice(1 + bot.name.length))
    )
    const longest = Math.max(0, ...named.map((bot) => bot.name.length))
    const best = named.filter((bot) => bot.name.length === longest)
    const everyone = /^@everyone/iu.test(rest) && endPattern.test(rest.slice(9))
    const clash = everyone && longest === 8
    const item =
      everyone && best.length === 0
        ? { start, end: start + 9, leading, match: 'everyone', ids: bots.map((bot) => bot.id) }
        : best.length > 0
          ? {
              start,
              end: start + 1 + longest,
              leading,
              match: best.length > 1 || clash ? 'ambiguous' : 'member',
              ids: best.map((bot) => bot.id)
            }
          : {
              start,
              end: start + (/^@[^\s@]*/u.exec(rest)?.[0].length ?? 1),
              leading,
              match: 'none',
              ids: []
            }
    found.push(item)
    leadingEnd = leading ? item.end : null
  }
  return found
}

export function groupAudience(text, bots, defaultBotId) {
  const addressed = mentions(text, bots)
  if (addressed.some((item) => item.match === 'ambiguous')) {
    throw new Error('提及的 Bot 名称有歧义。')
  }
  if (addressed.some((item) => item.leading && item.match === 'none')) {
    throw new Error('群组中没有被提及的 Bot。')
  }
  const ids = [...new Set(addressed.flatMap((item) => item.ids))]
  return ids.length > 0 ? ids : bots.some((bot) => bot.id === defaultBotId) ? [defaultBotId] : []
}

export function replyHandoffs(text, bots, speakerId) {
  const safe = blank(text, QUOTED_ROOM_HISTORY)
  return [
    ...new Set(
      mentions(safe, bots, REPLY_END)
        .filter((item) => item.match === 'member' && item.ids[0] !== speakerId)
        .map((item) => item.ids[0])
    )
  ]
}
