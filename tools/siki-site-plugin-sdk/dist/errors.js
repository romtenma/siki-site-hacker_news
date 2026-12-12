"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.siteErrors = exports.SitePluginError = void 0;
exports.sitePluginErrorCode = sitePluginErrorCode;
const CODES = ['not_found', 'gone', 'unchanged'];

/** An outcome a plugin reports to Siki by throwing; created through ctx.errors. */
class SitePluginError extends Error {
  code;
  constructor(code, message) {
    super(message || code);
    this.name = 'SitePluginError';
    this.code = code;
  }
}

/** Checks by shape, so an error from another copy of this module is recognized. */
exports.SitePluginError = SitePluginError;
function sitePluginErrorCode(e) {
  const code = e?.code;
  return e?.name === 'SitePluginError' && CODES.includes(code) ? code : undefined;
}
const siteErrors = exports.siteErrors = {
  notFound: message => new SitePluginError('not_found', message),
  gone: message => new SitePluginError('gone', message),
  unchanged: () => new SitePluginError('unchanged')
};