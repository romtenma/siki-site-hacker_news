// Siki site plugin for Hacker News (news.ycombinator.com).
//
// The front page comes from the HN Search API (hn.algolia.com), which also gives a whole
// story with its comment tree in one request. The official API (hacker-news.firebaseio.com)
// tells a story from a comment when a URL names an item. Posting is not supported.
//
//   https://news.ycombinator.com/[news|front|…]  → board "front" (the front page)
//   https://news.ycombinator.com/item?id=<story>   → thread
//   https://news.ycombinator.com/item?id=<comment> → the comment, in its story's thread
//
// Comments have ids but no numbers. Posts are numbered with numberPosts in the order they
// were written, so a number never moves once stored; the id is kept as the postId.

// Only types and the numbering helper come from the SDK, so the bundle holds this file's
// code and that one small module.
import { numberPosts } from '@romtenma/siki-site-plugin-sdk/numbering'
import type { BoardInfo, BoardRef, Post, SiteContext, SitePlugin, SiteRef, ThreadFetchOptions, ThreadPage, ThreadRef, ThreadRow } from '@romtenma/siki-site-plugin-sdk'

const HOST = 'news.ycombinator.com'
const ORIGIN = `https://${HOST}`
const BOARD = 'front'
const SEARCH = 'https://hn.algolia.com/api/v1'
const FIREBASE = 'https://hacker-news.firebaseio.com/v0'
/** Parent hops tolerated when a comment's story is looked up. */
const MAX_HOPS = 30

type Hit = { objectID: string, title?: string | null, url?: string | null, author?: string | null, created_at_i: number, num_comments?: number | null, points?: number | null }
type Item = {
  id: number
  type?: string
  author?: string | null
  created_at_i?: number
  title?: string | null
  url?: string | null
  text?: string | null
  parent_id?: number | null
  story_id?: number | null
  children?: Item[]
}
type FirebaseItem = { id?: number, type?: string, parent?: number, deleted?: boolean, dead?: boolean } | null

export const itemUrl = (id: string) => `${ORIGIN}/item?id=${id}`

/** Stories found for comment URLs, kept while Siki runs. */
const storyOf = new Map<string, string>()

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

/** Decodes character references. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, ref: string) => {
    if (ref[0] !== '#') return NAMED[ref.toLowerCase()] ?? all
    const code = ref[1] === 'x' || ref[1] === 'X' ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10)
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all
  })
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * Turns HN comment HTML into Siki body HTML: paragraphs and code lines become <br>, links
 * become their URL, other markup is dropped, keeping the text.
 */
export function textToHtml(text: string | null | undefined): string {
  let html = text ?? ''
  html = html.replace(/<a [^>]*?href="([^"]*)"[^>]*>[\s\S]*?<\/a>/g, (_, href: string) => escapeHtml(decodeEntities(href)))
  html = html.replace(/<pre>\s*<code>([\s\S]*?)<\/code>\s*<\/pre>/g, (_, code: string) => code.replace(/\r?\n$/, '').replace(/\r?\n/g, '<br>'))
  html = html.replace(/<p>/g, '<br><br>').replace(/<\/p>/g, '').replace(/<br\s*\/?>/gi, '\u0000').replace(/<[^>]*>/g, '').replace(/\u0000/g, '<br>')
  return html.replace(/[\r\n]+/g, ' ').replace(/^(?:<br>)+/, '')
}

/** Flattens the comment tree in the order the posts were written. */
export function flatten(story: Item): Item[] {
  const all: Item[] = []
  const walk = (item: Item) => {
    all.push(item)
    for (const child of item.children ?? []) walk(child)
  }
  for (const child of story.children ?? []) walk(child)
  all.sort((a, b) => (a.created_at_i ?? 0) - (b.created_at_i ?? 0) || a.id - b.id)
  return [story, ...all]
}

export function toThreadPage(story: Item, knownPostIds?: (string | undefined)[]): ThreadPage {
  const items = flatten(story)
  const numbers = numberPosts(items.map(i => String(i.id)), knownPostIds)
  const storyId = String(story.id)
  const posts = items.map((item, i): Post => {
    const id = String(item.id)
    const gone = i > 0 && !item.text
    let body = gone ? '[deleted]' : textToHtml(item.text)
    if (i === 0 && item.url) body = escapeHtml(item.url) + (body ? `<br>${body}` : '')
    // A reply names its parent comment the way Siki links a reply.
    const parent = item.parent_id !== undefined && item.parent_id !== null ? String(item.parent_id) : undefined
    if (i > 0 && parent && parent !== storyId && numbers.has(parent)) body = `&gt;&gt;${numbers.get(parent)}<br>${body}`
    const post: Post = { num: numbers.get(id)!, name: item.author ? escapeHtml(item.author) : '[deleted]', body, postId: id }
    if (item.created_at_i) post.postedAt = item.created_at_i * 1000
    if (gone) post.deleted = true
    return post
  })
  return { title: decodeEntities(story.title ?? '').trim() || `item ${storyId}`, posts }
}

export function toRows(hits: Hit[]): ThreadRow[] {
  return hits.filter(h => /^\d+$/.test(h.objectID) && h.title).map(h => {
    const row: ThreadRow = {
      threadkey: h.objectID,
      title: decodeEntities(h.title!).trim(),
      resCount: (h.num_comments ?? 0) + 1,
      createdAt: h.created_at_i * 1000,
    }
    if (h.author) row.author = h.author
    return row
  })
}

async function getJson<T>(ctx: SiteContext, url: string): Promise<T> {
  const res = await ctx.fetch(url)
  if (res.status === 404) throw ctx.errors.notFound(`${url} was not found`)
  if (res.status !== 200) throw new Error(`HTTP ${res.status} for ${url}`)
  try {
    return JSON.parse(res.text) as T
  } catch {
    throw new Error(`${url} did not return JSON`)
  }
}

/** The story an item belongs to: itself for a story, else found through its parents. */
async function storyFor(id: string, ctx: SiteContext): Promise<string | null> {
  let current = id
  const seen: string[] = []
  for (let hop = 0; hop < MAX_HOPS; hop++) {
    const known = storyOf.get(current)
    if (known) {
      for (const s of [id, ...seen]) storyOf.set(s, known)
      return known
    }
    const item = await getJson<FirebaseItem>(ctx, `${FIREBASE}/item/${current}.json`)
    if (!item) return null
    if (item.type !== 'comment' || !item.parent) {
      for (const s of [id, ...seen]) storyOf.set(s, current)
      return current
    }
    seen.push(current)
    current = String(item.parent)
  }
  return null
}

const plugin: SitePlugin = {
  async resolveUrl(url: URL, ctx: SiteContext): Promise<SiteRef | null> {
    if (url.hostname !== HOST) return null
    if (url.pathname === '/item') {
      const id = url.searchParams.get('id')
      if (!id || !/^\d{1,20}$/.test(id)) return null
      const story = await storyFor(id, ctx)
      if (!story) return null
      const ref: ThreadRef = { type: 'thread', host: HOST, board: BOARD, threadkey: story }
      return story === id ? ref : { ...ref, postId: id }
    }
    return { type: 'board', host: HOST, board: BOARD }
  },

  buildUrl(ref: SiteRef): string {
    if (ref.type === 'board') return `${ORIGIN}/front`
    return itemUrl(ref.postId ?? ref.threadkey)
  },

  async getBoardInfo(): Promise<BoardInfo> {
    return { title: 'Hacker News' }
  },

  async getThreadList(_ref: BoardRef, ctx: SiteContext): Promise<ThreadRow[]> {
    const { hits } = await getJson<{ hits?: Hit[] }>(ctx, `${SEARCH}/search?tags=front_page&hitsPerPage=100`)
    return toRows(Array.isArray(hits) ? hits : [])
  },

  async getThread(ref: ThreadRef, opts: ThreadFetchOptions, ctx: SiteContext): Promise<ThreadPage> {
    const story = await getJson<Item>(ctx, `${SEARCH}/items/${ref.threadkey}`)
    if (!story || story.type === 'comment') throw ctx.errors.notFound(`item ${ref.threadkey} is not a story`)
    const page = toThreadPage(story, opts.knownPostIds)
    // The search API has no conditional requests: report no change when every post is
    // already stored under its id. A log stored without ids is always replaced.
    const stored = new Set(opts.knownPostIds ?? [])
    if (!opts.retry && opts.knownCount > 0 && page.posts.every(p => stored.has(p.postId))) throw ctx.errors.unchanged()
    return page
  },
}

export default plugin
