"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.checkFetchRequest = checkFetchRequest;
/**
 * The rules ctx.fetch applies in Siki and in the SDK test context: http(s) only,
 * GET or HEAD only, and utf8 unless an encoding is named. Throws TypeError otherwise.
 */
function checkFetchRequest(url, init = {}) {
  const method = init.method ?? 'GET';
  if (method !== 'GET' && method !== 'HEAD') throw new TypeError(`ctx.fetch does not support ${method}`);
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) throw new TypeError(`ctx.fetch accepts http(s) URLs only: ${url}`);
  return {
    method,
    encoding: init.encoding || 'utf8',
    headers: {
      ...init.headers
    }
  };
}