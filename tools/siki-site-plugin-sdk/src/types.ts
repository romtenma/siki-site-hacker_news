// Contract between Siki and an external read-only site plugin (apiVersion 1).
// See docs/Site_Plugin_V1_Plan.md §5.

export const SITE_PLUGIN_API_VERSION = 1

export type BoardRef = { type: 'board', host: string, board: string }
/**
 * `res` is the 1-based post number the URL points at. `postId` is the site's own id of
 * that post (Post.postId), for URLs that name a post by id rather than by number.
 */
export type ThreadRef = { type: 'thread', host: string, board: string, threadkey: string, res?: number, postId?: string }
export type SiteRef = BoardRef | ThreadRef

export type BoardInfo = {
  /** Defaults to the board key. */
  title?: string
  /** Name shown for anonymous posts. */
  noname?: string
  /** Maximum posts per thread; a thread at this count is read-only. */
  threadLimit?: number
}

export type ThreadRow = {
  threadkey: string
  /** Plain text. */
  title: string
  resCount: number
  /** Milliseconds. Used to compute the thread's momentum. */
  createdAt?: number
  /** Milliseconds. */
  updatedAt?: number
  /** Used only when createdAt is absent. */
  speed?: number
  /**
   * http(s) URL of the thread when it is not buildUrl's, such as a thread on another
   * site listed by an aggregator. Siki opens it with whichever interpreter serves it.
   */
  url?: string
  /** Plain text. Who started the thread; shown in the publisher column. */
  author?: string
  /** Plain text. The thread's board, for lists that span boards. Defaults to the board title. */
  boardName?: string
  /** http(s) URL of a thumbnail image. */
  thumbnail?: string
}

export type ThreadFetchOptions = {
  /** Posts already stored, for deciding an incremental fetch. */
  knownCount: number
  /** True when Siki asks for the whole thread again. */
  retry: boolean
  /**
   * The postId of each stored post, by position (index num - 1); undefined for a post
   * stored without one. Always knownCount long. See numberPosts.
   */
  knownPostIds?: (string | undefined)[]
  /** Milliseconds. When this thread was last fetched, if it is stored. */
  lastFetchedAt?: number
}

export type Post = {
  /** 1-based post number. */
  num: number
  /** HTML, as in a dat name field: a trip is written `name </b>◆trip<b>`. */
  name: string
  mail?: string
  /** Milliseconds. */
  postedAt?: number
  /** Date shown to the user. Built from postedAt when absent. */
  dateText?: string
  /** Poster ID without the "ID:" prefix. */
  id?: string
  /** HTML. Line breaks are <br>; raw newlines are dropped. */
  body: string
  deleted?: boolean
  /**
   * The site's own id for the post, for sites whose posts are not numbered 1, 2, 3…:
   * [A-Za-z0-9_.-], at most 128 characters. Siki links to the post with it (buildUrl
   * receives it as ThreadRef.postId) and jumps to it when a URL names it.
   */
  postId?: string
}

export type ThreadPage = {
  /** Kept from stored data when absent. Applied through post 1 only. */
  title?: string
  /** May be partial: posts go to their number's position and stored posts fill the gaps. */
  posts: Post[]
  /** The thread can no longer receive posts (past log). */
  archived?: boolean
}

export type FetchInit = {
  method?: 'GET' | 'HEAD'
  headers?: Record<string, string>
  /** Response encoding such as 'utf8' or 'cp932'; 'auto' detects it. Defaults to 'utf8'. */
  encoding?: string
}

export type FetchResult = {
  status: number
  /** Final URL after redirects. */
  url: string
  headers: Record<string, string>
  text: string
}

export interface SiteStore {
  get<T = unknown>(key: string): Promise<T | undefined>
  set(key: string, value: unknown): Promise<void>
  delete(key: string): Promise<void>
}

export interface SiteLogger {
  debug(...args: unknown[]): void
  info(...args: unknown[]): void
  warn(...args: unknown[]): void
  error(...args: unknown[]): void
}

export interface SiteContext {
  plugin: { id: string, version: string }
  hostApiVersion: number
  fetch(url: string, init?: FetchInit): Promise<FetchResult>
  store: SiteStore
  log: SiteLogger
  date: {
    /** Parses local time with a date-fns style format; returns milliseconds. */
    parse(text: string, format: string): number | undefined
  }
  errors: {
    /** The thread or board does not exist (HTTP 404). */
    notFound(message?: string): Error
    /** The thread is in the past log and no longer served. */
    gone(message?: string): Error
    /** Nothing changed since the last fetch (HTTP 304). */
    unchanged(): Error
  }
}

export interface SitePlugin {
  /** Return null for URLs the plugin does not handle. */
  resolveUrl(url: URL, ctx: SiteContext): SiteRef | null | Promise<SiteRef | null>
  buildUrl(ref: SiteRef): string
  getBoardInfo?(ref: BoardRef, ctx: SiteContext): Promise<BoardInfo>
  getThreadList(ref: BoardRef, ctx: SiteContext): Promise<ThreadRow[]>
  getThread(ref: ThreadRef, opts: ThreadFetchOptions, ctx: SiteContext): Promise<ThreadPage>
}

export type SitePluginManifest = {
  id: string
  apiVersion: number
  title: string
  description?: string
  domains: string[]
  homepage?: string
  repository?: string
  /** package.json version. */
  version: string
  /** package.json main, relative to the plugin folder. */
  main: string
}
