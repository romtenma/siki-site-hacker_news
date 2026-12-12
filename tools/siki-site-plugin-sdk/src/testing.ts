// Test helpers for plugin authors: a ctx that answers from fixtures, and runners that
// carry plugin results through the same checks and line conversion Siki applies.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { checkRef, toDatText, toSubjectText } from './convert'
import { siteErrors } from './errors'
import { checkFetchRequest } from './fetch'
import { parseLocalDate } from './date'
import { validateManifest, type ManifestResult } from './manifest'
import {
  SITE_PLUGIN_API_VERSION,
  type BoardRef, type FetchInit, type FetchResult, type SiteContext, type SitePlugin, type SiteRef,
  type ThreadFetchOptions, type ThreadPage, type ThreadRef, type ThreadRow,
} from './types'

export type MockResponse = string | { status?: number, text?: string, headers?: Record<string, string>, url?: string }
export type MockRoute = MockResponse | ((url: string, init: FetchInit) => MockResponse | Promise<MockResponse>)

export type TestContextOptions = {
  /** URL → response. A string is a 200 response body. Unlisted URLs answer 404. */
  routes?: Record<string, MockRoute>
  /** Initial ctx.store contents. */
  store?: Record<string, unknown>
  plugin?: { id: string, version: string }
  /** Reference time for date fields a pattern omits. */
  now?: Date | number
}

export type TestContext = SiteContext & {
  requests: { url: string, init: FetchInit }[]
  logs: { level: string, args: unknown[] }[]
  storeData(): Record<string, unknown>
}

const roundTrip = <T>(v: T): T => v === undefined ? v : JSON.parse(JSON.stringify(v))

export function createTestContext(opts: TestContextOptions = {}): TestContext {
  const requests: TestContext['requests'] = []
  const logs: TestContext['logs'] = []
  const data: Record<string, unknown> = roundTrip(opts.store ?? {})
  const routes = opts.routes ?? {}
  const log = (level: string) => (...args: unknown[]) => { logs.push({ level, args }) }
  return {
    plugin: opts.plugin ?? { id: 'test', version: '0.0.0' },
    hostApiVersion: SITE_PLUGIN_API_VERSION,
    requests,
    logs,
    storeData: () => roundTrip(data),
    log: { debug: log('debug'), info: log('info'), warn: log('warn'), error: log('error') },
    errors: siteErrors,
    date: { parse: (text, format) => parseLocalDate(text, format, opts.now ?? new Date()) },
    store: {
      async get(key) { return roundTrip(data[key]) as any },
      async set(key, value) { data[key] = value === undefined ? null : roundTrip(value) },
      async delete(key) { delete data[key] },
    },
    async fetch(url: string, init: FetchInit = {}): Promise<FetchResult> {
      checkFetchRequest(url, init)
      requests.push({ url, init })
      const route = routes[url]
      const answer = typeof route === 'function' ? await route(url, init) : route
      if (answer === undefined) return { status: 404, url, headers: {}, text: '' }
      if (typeof answer === 'string') return { status: 200, url, headers: {}, text: answer }
      return { status: answer.status ?? 200, url: answer.url ?? url, headers: answer.headers ?? {}, text: answer.text ?? '' }
    },
  }
}

/** Reads and validates the package.json in `dir`. */
export function readManifest(dir: string): ManifestResult {
  return validateManifest(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')))
}

/**
 * Runs resolveUrl as Siki does. `error` explains why Siki would ignore the result:
 * a host outside `domains`, or a board or thread key it cannot store.
 */
export async function runResolveUrl(plugin: SitePlugin, url: string, ctx: SiteContext, domains: string[]) {
  const ref: SiteRef | null = await plugin.resolveUrl(new URL(url), ctx)
  return { ref, error: ref ? checkRef(ref, domains) : undefined }
}

/** Runs getThreadList and returns the subject lines Siki would parse. */
export async function runThreadList(plugin: SitePlugin, ref: BoardRef, ctx: SiteContext) {
  const rows: ThreadRow[] = await plugin.getThreadList(ref, ctx)
  return { rows, ...toSubjectText(rows) }
}

/** Runs getThread and returns the dat text Siki would parse. */
export async function runThread(plugin: SitePlugin, ref: ThreadRef, ctx: SiteContext, opts: Partial<ThreadFetchOptions> = {}) {
  const page: ThreadPage = await plugin.getThread(ref, { knownCount: 0, retry: false, ...opts }, ctx)
  return { page, ...toDatText(page) }
}
