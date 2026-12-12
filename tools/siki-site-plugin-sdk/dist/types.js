"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.SITE_PLUGIN_API_VERSION = void 0;
// Contract between Siki and an external read-only site plugin (apiVersion 1).
// See docs/Site_Plugin_V1_Plan.md §5.

const SITE_PLUGIN_API_VERSION = exports.SITE_PLUGIN_API_VERSION = 1;

/**
 * `res` is the 1-based post number the URL points at. `postId` is the site's own id of
 * that post (Post.postId), for URLs that name a post by id rather than by number.
 */