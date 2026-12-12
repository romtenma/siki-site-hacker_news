"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.createTestContext = createTestContext;
exports.readManifest = readManifest;
exports.runResolveUrl = runResolveUrl;
exports.runThread = runThread;
exports.runThreadList = runThreadList;
var _nodeFs = require("node:fs");
var _nodePath = require("node:path");
var _convert = require("./convert");
var _errors = require("./errors");
var _fetch = require("./fetch");
var _date = require("./date");
var _manifest = require("./manifest");
var _types = require("./types");
// Test helpers for plugin authors: a ctx that answers from fixtures, and runners that
// carry plugin results through the same checks and line conversion Siki applies.

const roundTrip = v => v === undefined ? v : JSON.parse(JSON.stringify(v));
function createTestContext(opts = {}) {
  const requests = [];
  const logs = [];
  const data = roundTrip(opts.store ?? {});
  const routes = opts.routes ?? {};
  const log = level => (...args) => {
    logs.push({
      level,
      args
    });
  };
  return {
    plugin: opts.plugin ?? {
      id: 'test',
      version: '0.0.0'
    },
    hostApiVersion: _types.SITE_PLUGIN_API_VERSION,
    requests,
    logs,
    storeData: () => roundTrip(data),
    log: {
      debug: log('debug'),
      info: log('info'),
      warn: log('warn'),
      error: log('error')
    },
    errors: _errors.siteErrors,
    date: {
      parse: (text, format) => (0, _date.parseLocalDate)(text, format, opts.now ?? new Date())
    },
    store: {
      async get(key) {
        return roundTrip(data[key]);
      },
      async set(key, value) {
        data[key] = value === undefined ? null : roundTrip(value);
      },
      async delete(key) {
        delete data[key];
      }
    },
    async fetch(url, init = {}) {
      (0, _fetch.checkFetchRequest)(url, init);
      requests.push({
        url,
        init
      });
      const route = routes[url];
      const answer = typeof route === 'function' ? await route(url, init) : route;
      if (answer === undefined) return {
        status: 404,
        url,
        headers: {},
        text: ''
      };
      if (typeof answer === 'string') return {
        status: 200,
        url,
        headers: {},
        text: answer
      };
      return {
        status: answer.status ?? 200,
        url: answer.url ?? url,
        headers: answer.headers ?? {},
        text: answer.text ?? ''
      };
    }
  };
}

/** Reads and validates the package.json in `dir`. */
function readManifest(dir) {
  return (0, _manifest.validateManifest)(JSON.parse((0, _nodeFs.readFileSync)((0, _nodePath.join)(dir, 'package.json'), 'utf8')));
}

/**
 * Runs resolveUrl as Siki does. `error` explains why Siki would ignore the result:
 * a host outside `domains`, or a board or thread key it cannot store.
 */
async function runResolveUrl(plugin, url, ctx, domains) {
  const ref = await plugin.resolveUrl(new URL(url), ctx);
  return {
    ref,
    error: ref ? (0, _convert.checkRef)(ref, domains) : undefined
  };
}

/** Runs getThreadList and returns the subject lines Siki would parse. */
async function runThreadList(plugin, ref, ctx) {
  const rows = await plugin.getThreadList(ref, ctx);
  return {
    rows,
    ...(0, _convert.toSubjectText)(rows)
  };
}

/** Runs getThread and returns the dat text Siki would parse. */
async function runThread(plugin, ref, ctx, opts = {}) {
  const page = await plugin.getThread(ref, {
    knownCount: 0,
    retry: false,
    ...opts
  }, ctx);
  return {
    page,
    ...(0, _convert.toDatText)(page)
  };
}