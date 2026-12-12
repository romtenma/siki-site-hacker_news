export type SitePluginErrorCode = 'not_found' | 'gone' | 'unchanged'

const CODES: SitePluginErrorCode[] = ['not_found', 'gone', 'unchanged']

/** An outcome a plugin reports to Siki by throwing; created through ctx.errors. */
export class SitePluginError extends Error {
  code: SitePluginErrorCode
  constructor(code: SitePluginErrorCode, message?: string) {
    super(message || code)
    this.name = 'SitePluginError'
    this.code = code
  }
}

/** Checks by shape, so an error from another copy of this module is recognized. */
export function sitePluginErrorCode(e: unknown): SitePluginErrorCode | undefined {
  const code = (e as SitePluginError)?.code
  return (e as Error)?.name === 'SitePluginError' && CODES.includes(code) ? code : undefined
}

export const siteErrors = {
  notFound: (message?: string) => new SitePluginError('not_found', message),
  gone: (message?: string) => new SitePluginError('gone', message),
  unchanged: () => new SitePluginError('unchanged'),
}
