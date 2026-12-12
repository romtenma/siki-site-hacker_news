import { SitePluginManifest } from './types'

export const ID_RE = /^[a-z0-9][a-z0-9_-]{1,39}$/
export const DOMAIN_RE = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/
export const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/

export type ManifestResult = { manifest?: SitePluginManifest, errors: string[] }

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0

/**
 * Validates a plugin's package.json. `reservedIds` lists ids the host already uses,
 * such as built-in interpreter keys.
 */
export function validateManifest(pkg: unknown, reservedIds: Iterable<string> = []): ManifestResult {
  const errors: string[] = []
  const p = pkg as Record<string, any>
  const s = p?.siki as Record<string, any>
  if (!p || typeof p !== 'object') return { errors: ['package.json is not an object'] }
  if (!s || typeof s !== 'object') return { errors: ['"siki" field is missing'] }
  if (s.type !== 'site') errors.push('siki.type must be "site"')

  const reserved = new Set(reservedIds)
  if (!isText(s.id) || !ID_RE.test(s.id)) errors.push('siki.id must match ^[a-z0-9][a-z0-9_-]{1,39}$')
  else if (s.id.startsWith('siki') || reserved.has(s.id)) errors.push(`siki.id "${s.id}" is reserved`)

  if (!Number.isInteger(s.apiVersion) || s.apiVersion < 1) errors.push('siki.apiVersion must be a positive integer')
  if (!isText(s.title)) errors.push('siki.title is required')
  if (s.description !== undefined && typeof s.description !== 'string') errors.push('siki.description must be a string')
  for (const k of ['homepage', 'repository']) {
    if (s[k] !== undefined && !(isText(s[k]) && /^https?:\/\//.test(s[k]))) errors.push(`siki.${k} must be an http(s) URL`)
  }

  if (!Array.isArray(s.domains) || s.domains.length === 0) errors.push('siki.domains must list at least one domain')
  else for (const d of s.domains) {
    if (typeof d !== 'string' || !DOMAIN_RE.test(d)) errors.push(`siki.domains has an invalid domain: ${JSON.stringify(d)}`)
  }
  if (Array.isArray(s.domains) && new Set(s.domains).size !== s.domains.length) errors.push('siki.domains has duplicates')

  if (!isText(p.version) || !SEMVER_RE.test(p.version)) errors.push('version must be semver')
  const main = p.main ?? 'index.js'
  if (!isText(main) || /^(?:[\\/]|[A-Za-z]:)/.test(main) || main.split(/[\\/]/).includes('..')) {
    errors.push('main must be a relative path inside the plugin folder')
  }

  if (errors.length) return { errors }
  return {
    errors,
    manifest: {
      id: s.id, apiVersion: s.apiVersion, title: s.title.trim(), description: s.description,
      domains: [...s.domains], homepage: s.homepage, repository: s.repository,
      version: p.version, main,
    }
  }
}

export type ApiCompatibility = 'ok' | 'host_too_old' | 'plugin_too_old'

export function checkApiVersion(apiVersion: number, min: number, max: number): ApiCompatibility {
  if (apiVersion > max) return 'host_too_old'
  if (apiVersion < min) return 'plugin_too_old'
  return 'ok'
}
