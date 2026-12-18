import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

import { createTestContext, readManifest, runResolveUrl, runThread, runThreadList } from '@romtenma/siki-site-plugin-sdk/testing'
import plugin from '../src/index'

// The fixtures are small hand-written files in the shape of the HN Search API
// (hn.algolia.com); the official API's items are written inline.
const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8')
const { manifest } = readManifest(join(__dirname, '..'))
const domains = manifest?.domains ?? []

const SEARCH = 'https://hn.algolia.com/api/v1'
const FIREBASE = 'https://hacker-news.firebaseio.com/v0'
const board = { type: 'board', host: 'news.ycombinator.com', board: 'front' } as const
const thread = { type: 'thread', host: 'news.ycombinator.com', board: 'front', threadkey: '50852005' } as const
const ITEM = `${SEARCH}/items/50852005`

test('package.json is a valid manifest', () => {
  assert.deepEqual(readManifest(join(__dirname, '..')).errors, [])
  assert.deepEqual(domains, ['ycombinator.com'])
})

test('pages resolve to the front page; an item resolves to its story, and a comment to its post', async () => {
  const c = createTestContext({ routes: {
    [`${FIREBASE}/item/50852005.json`]: JSON.stringify({ id: 50852005, type: 'story' }),
    [`${FIREBASE}/item/50852400.json`]: JSON.stringify({ id: 50852400, type: 'comment', parent: 50852265 }),
    [`${FIREBASE}/item/50852265.json`]: JSON.stringify({ id: 50852265, type: 'comment', parent: 50852005 }),
    [`${FIREBASE}/item/1.json`]: 'null',
  } })
  const resolve = async (url: string) => {
    const { ref, error } = await runResolveUrl(plugin, url, c, domains)
    assert.equal(error, undefined, url)
    return ref
  }
  for (const url of ['https://news.ycombinator.com/', 'https://news.ycombinator.com/news?p=2', 'https://news.ycombinator.com/front?day=2026-12-10']) {
    assert.deepEqual(await resolve(url), board, url)
  }
  assert.equal(c.requests.length, 0)
  assert.deepEqual(await resolve('https://news.ycombinator.com/item?id=50852005'), thread)
  assert.deepEqual(await resolve('https://news.ycombinator.com/item?id=50852400&goto=x'), { ...thread, postId: '50852400' })
  assert.deepEqual(c.requests.map(r => r.url.replace(`${FIREBASE}/item/`, '')), ['50852005.json', '50852400.json', '50852265.json'])
  assert.deepEqual(await resolve('https://news.ycombinator.com/item?id=50852265'), { ...thread, postId: '50852265' })
  assert.equal(c.requests.length, 3, 'items met on the way are remembered')
  assert.equal(await resolve('https://news.ycombinator.com/item?id=1'), null)
  assert.equal(await resolve('https://news.ycombinator.com/item?id=abc'), null)
  assert.equal(await resolve('https://www.ycombinator.com/companies'), null)
})

test('buildUrl gives the front page and item pages', () => {
  assert.equal(plugin.buildUrl(board), 'https://news.ycombinator.com/front')
  assert.equal(plugin.buildUrl(thread), 'https://news.ycombinator.com/item?id=50852005')
  assert.equal(plugin.buildUrl({ ...thread, postId: '50852400' }), 'https://news.ycombinator.com/item?id=50852400')
})

test('the front page becomes the thread list', async () => {
  const c = createTestContext({ routes: { [`${SEARCH}/search?tags=front_page&hitsPerPage=100`]: fixture('front.json') } })
  const { rows, warnings } = await runThreadList(plugin, board, c)
  assert.deepEqual(warnings, [])
  assert.deepEqual(rows, [
    { threadkey: '50852005', title: 'Show HN: A "tiny" thing', resCount: 944, createdAt: 1796992085000, author: 'theorchid' },
    { threadkey: '50857431', title: 'Ask HN: What are you working on?', resCount: 1, createdAt: 1797000000000, author: 'whoishiring' },
  ])
  assert.deepEqual(await plugin.getBoardInfo!(board, c), { title: 'Hacker News' })
})

test('a story and its comments become posts in the order written; replies name their parent', async () => {
  const c = createTestContext({ routes: { [ITEM]: fixture('story.json') } })
  const { page, warnings } = await runThread(plugin, thread, c)
  assert.deepEqual(warnings, [])
  assert.equal(page.title, 'Show HN: A "tiny" thing')
  assert.deepEqual(page.posts, [
    {
      num: 1, name: 'theorchid', postId: '50852005', postedAt: 1796992085000,
      body: 'https://example.com/a?x=1&amp;y=2<br>See also https://news.ycombinator.com/item?id=1<br><br>Second paragraph.',
    },
    { num: 2, name: 'alice', postId: '50852265', postedAt: 1796993785000, body: 'First &gt; quoted<br><br>more' },
    { num: 3, name: '[deleted]', postId: '50852300', postedAt: 1796993900000, body: '[deleted]', deleted: true },
    { num: 4, name: 'bob', postId: '50852400', postedAt: 1796994000000, body: '&gt;&gt;2<br>Reply with code:<br><br>  let x = 1;<br>  x &lt; 2' },
  ])
})

test('updates keep stored numbers, report no change, and replace a log stored without ids', async () => {
  const c = createTestContext({ routes: { [ITEM]: fixture('story.json') } })
  // 50852300 was stored at 3 and 50852350 at 4 was since removed; 50852400 is new.
  const { page } = await runThread(plugin, thread, c, { knownCount: 4, knownPostIds: ['50852005', '50852265', '50852300', '50852350'] })
  assert.deepEqual(page.posts.map(p => [p.num, p.postId]), [[1, '50852005'], [2, '50852265'], [3, '50852300'], [5, '50852400']])
  await assert.rejects(runThread(plugin, thread, c, { knownCount: 4, knownPostIds: ['50852005', '50852265', '50852300', '50852400'] }), (e: any) => e.code === 'unchanged')
  const legacy = await runThread(plugin, thread, c, { knownCount: 4, knownPostIds: [undefined, undefined, undefined, undefined] })
  assert.deepEqual(legacy.page.posts.map(p => p.num), [1, 2, 3, 4])
  const retry = await runThread(plugin, thread, c, { knownCount: 4, retry: true, knownPostIds: ['50852005', '50852265', '50852300', '50852400'] })
  assert.equal(retry.page.posts.length, 4)
})

test('a missing item is not found', async () => {
  await assert.rejects(runThread(plugin, { ...thread, threadkey: '1' }, createTestContext()), (e: any) => e.code === 'not_found')
})
