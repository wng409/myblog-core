// 插件短代码解析与渲染：markdown-it block/inline 规则 + 纯函数工具
// 开源内核仅内置纯内容插件（callout / bilibili），不依赖账号体系或外部 Worker。
'use strict';

const ID_RE = /^[a-z][a-z0-9-]{1,31}$/;
const KEY_RE = /^[a-z][a-z0-9_-]{0,31}$/;
const BV_RE = /^BV[0-9A-Za-z]{10}$/;
const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const MAX_VALUE_LEN = 200;
const MAX_ARGS_LEN = 500;

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeOptionText(text) {
  return String(text == null ? '' : text).normalize('NFKC').replace(/\s+/g, ' ').trim();
}

function isValidBvid(value) {
  return typeof value === 'string' && BV_RE.test(value);
}

/**
 * 校验并规范化 B 站播放器 URL；仅允许 https://player.bilibili.com/player.html
 */
function normalizeBilibiliSrc(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  let u;
  try { u = new URL(raw); } catch (e) { return null; }
  if (u.protocol !== 'https:') return null;
  if (u.hostname !== 'player.bilibili.com' || u.pathname !== '/player.html') return null;
  if (u.username || u.password || u.hash) return null;
  return u.toString();
}

/**
 * 解析短代码属性串（仅 key="value" 双引号形式）。
 * 返回 null 表示语法/长度非法；否则返回普通对象。
 */
function parseAttrs(raw) {
  const src = String(raw == null ? '' : raw);
  if (src.length > MAX_ARGS_LEN * 2) return null;
  const attrs = Object.create(null);
  let rest = src.trim();
  const re = /\s*([a-z][a-z0-9_-]{0,31})="([^"\n]*)"/y;
  let count = 0;
  while (rest.length > 0) {
    re.lastIndex = 0;
    const m = re.exec(rest);
    if (!m) return null;
    const key = m[1];
    const value = m[2];
    if (value.length > MAX_VALUE_LEN) return null;
    if (!(key in attrs)) attrs[key] = value;
    if (++count > 20) return null;
    rest = rest.slice(m[0].length);
    if (rest.trim() === '') break;
  }
  if (encodeArgs(attrs).length > MAX_ARGS_LEN) return null;
  return attrs;
}

function encodeArgs(attrs) {
  const obj = attrs || {};
  return Object.keys(obj).map(function (k) {
    return encodeURIComponent(k) + '=' + encodeURIComponent(String(obj[k]));
  }).join('&');
}

function decodeArgs(raw) {
  const attrs = Object.create(null);
  if (!raw || typeof raw !== 'string') return attrs;
  try {
    const params = new URLSearchParams(raw);
    params.forEach(function (v, k) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
      if (KEY_RE.test(k) && v.length <= MAX_VALUE_LEN) attrs[k] = v;
    });
  } catch (e) { /* ignore */ }
  return attrs;
}

// 摘要/RSS 清洗：去掉短代码块与自闭合标签（避免列表/RSS 露出源码）
function stripShortcodes(text) {
  return String(text == null ? '' : text)
    .replace(/\[\[[a-z][a-z0-9-]{1,31}(?:\s+[a-z][a-z0-9_-]{0,31}="[^"\n]*")*\s*\]\][\s\S]*?\[\[\/[a-z][a-z0-9-]{1,31}\]\]/g, ' ')
    .replace(/\[\[[a-z][a-z0-9-]{1,31}(?:\s+[a-z][a-z0-9_-]{0,31}="[^"\n]*")*\s*\]\]/g, ' ');
}

function textOf(lang) {
  if (lang === 'en') {
    return {
      watch: 'Watch on Bilibili', title: 'Bilibili video',
      ytWatch: 'Watch on YouTube', ytTitle: 'YouTube video'
    };
  }
  return {
    watch: '在 B 站观看视频', title: 'Bilibili 视频',
    ytWatch: '在 YouTube 观看', ytTitle: 'YouTube 视频'
  };
}

function isValidYoutubeId(value) {
  return typeof value === 'string' && YT_ID_RE.test(value);
}

/**
 * 从 id 或常见 YouTube 链接提取 11 位视频 id；仅接受 https 与白名单域名。
 */
function extractYoutubeId(attrs) {
  if (attrs && isValidYoutubeId(attrs.id)) return attrs.id;
  if (!attrs || typeof attrs.url !== 'string' || !attrs.url) return null;
  let u;
  try { u = new URL(attrs.url); } catch (e) { return null; }
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  const allowed = ['www.youtube.com', 'youtube.com', 'm.youtube.com', 'youtu.be', 'www.youtube-nocookie.com'];
  if (!allowed.includes(host)) return null;
  let id = '';
  if (host === 'youtu.be') {
    const m = /^\/([A-Za-z0-9_-]{11})(?:\/|$)/.exec(u.pathname);
    id = m ? m[1] : '';
  } else if (u.pathname === '/watch') {
    id = u.searchParams.get('v') || '';
  } else {
    const m = /^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})(?:\/|$)/.exec(u.pathname);
    id = m ? m[1] : '';
  }
  return isValidYoutubeId(id) ? id : null;
}

function renderCallout(meta, md, env) {
  const attrs = meta.attrs;
  const type = ['tip', 'info', 'warn', 'danger'].includes(attrs.type) ? attrs.type : 'tip';
  const title = normalizeOptionText(attrs.title || '').slice(0, 80);
  const innerHtml = meta.inner ? md.render(meta.inner, env) : '';
  return '<div class="plugin-slot plugin-callout plugin-callout--' + type + '" data-plugin="callout" data-args="' +
    escapeHtml(encodeArgs(attrs)) + '">' +
    (title ? '<div class="plugin-callout-title">' + escapeHtml(title) + '</div>' : '') +
    '<div class="plugin-callout-body">' + innerHtml + '</div></div>';
}

function renderBilibili(meta, ctx) {
  const attrs = meta.attrs;
  let dataSrc = '';
  let watchUrl = '';
  if (isValidBvid(attrs.bvid)) {
    const p = parseInt(attrs.page, 10);
    const page = Number.isInteger(p) && p >= 1 && p <= 999 ? p : 1;
    dataSrc = 'https://player.bilibili.com/player.html?bvid=' + attrs.bvid + '&page=' + page + '&autoplay=0';
    watchUrl = 'https://www.bilibili.com/video/' + attrs.bvid;
  } else if (attrs.src) {
    const normalized = normalizeBilibiliSrc(attrs.src);
    if (normalized) {
      dataSrc = normalized;
      const m = /[?&]bvid=(BV[0-9A-Za-z]{10})(?:&|$)/.exec(normalized);
      watchUrl = m && isValidBvid(m[1]) ? 'https://www.bilibili.com/video/' + m[1] : normalized;
    }
  }
  if (!dataSrc) {
    console.warn('[plugins] bilibili 块缺少合法 bvid/src，已按普通文本处理');
    return '<p>' + escapeHtml(meta.raw || '[[bilibili]]') + '</p>';
  }
  const text = textOf(ctx && ctx.lang);
  const title = normalizeOptionText(attrs.title || '').slice(0, 80) || text.title;
  return '<div class="plugin-slot plugin-bilibili" data-plugin="bilibili" data-src="' + escapeHtml(dataSrc) +
    '" data-title="' + escapeHtml(title) + '" data-args="' + escapeHtml(encodeArgs(attrs)) + '">' +
    '<a class="plugin-bilibili-fallback" href="' + escapeHtml(watchUrl) + '" target="_blank" rel="noopener">' +
    escapeHtml(text.watch) + '</a></div>';
}

function renderYoutube(meta, ctx) {
  const attrs = meta.attrs;
  const id = extractYoutubeId(attrs);
  if (!id) {
    console.warn('[plugins] youtube 块缺少合法 id/url，已按普通文本处理');
    return '<p>' + escapeHtml(meta.raw || '[[youtube]]') + '</p>';
  }
  const text = textOf(ctx && ctx.lang);
  const title = normalizeOptionText(attrs.title || '').slice(0, 80) || text.ytTitle;
  const embedUrl = 'https://www.youtube-nocookie.com/embed/' + id;
  const watchUrl = 'https://www.youtube.com/watch?v=' + id;
  return '<div class="plugin-slot plugin-youtube" data-plugin="youtube" data-src="' + escapeHtml(embedUrl) +
    '" data-title="' + escapeHtml(title) + '" data-args="' + escapeHtml(encodeArgs(attrs)) + '">' +
    '<a class="plugin-youtube-fallback" href="' + escapeHtml(watchUrl) + '" target="_blank" rel="noopener">' +
    escapeHtml(text.ytWatch) + '</a></div>';
}

function renderSlot(meta, md, env) {
  const ctx = (env && env.pluginCtx) || {};
  switch (meta.name) {
    case 'callout': return renderCallout(meta, md, env);
    case 'bilibili': return renderBilibili(meta, ctx);
    case 'youtube': return renderYoutube(meta, ctx);
    default: return '<p>' + escapeHtml(meta.raw || '') + '</p>';
  }
}

const OPEN_RE = /^ {0,3}\[\[([a-z][a-z0-9-]{1,31})((?:\s+[a-z][a-z0-9_-]{0,31}="[^"\n]*")*)\s*\]\]\s*$/;
const CLOSE_RE = /^ {0,3}\[\[\/([a-z][a-z0-9-]{1,31})\]\]\s*$/;

/**
 * 生成 markdown-it 插件：按清单中的 shortcode 规格注册 block/inline 规则。
 * specs: [{ name, type: 'inline'|'block'|'embed', args? }]
 */
function createShortcodePlugin(specs) {
  const typeByName = new Map();
  (specs || []).forEach(function (s) {
    if (s && typeof s.name === 'string' && ID_RE.test(s.name)) typeByName.set(s.name, s.type);
  });

  return function pluginShortcodes(md) {
    if (typeByName.size === 0) return;

    function blockRule(state, startLine, endLine, silent) {
      if (state.sCount[startLine] - state.blkIndent > 3) return false;
      const start = state.bMarks[startLine] + state.tShift[startLine];
      const max = state.eMarks[startLine];
      const line = state.src.slice(start, max);
      if (line.slice(0, 2) !== '[[') return false;
      const open = OPEN_RE.exec(line);
      if (!open) return false;
      const name = open[1];
      const type = typeByName.get(name);
      if (type !== 'block' && type !== 'embed') return false;

      const attrs = parseAttrs(open[2] || '');
      if (attrs === null) {
        if (!silent) console.warn('[plugins] 短代码参数非法：' + name);
        return false;
      }

      if (type === 'embed') {
        if (silent) return true;
        const token = state.push('plugin_slot', '', 0);
        token.meta = { name, attrs, raw: line };
        state.line = startLine + 1;
        return true;
      }

      let closeLine = -1;
      for (let i = startLine + 1; i < endLine; i++) {
        const s2 = state.bMarks[i] + state.tShift[i];
        const e2 = state.eMarks[i];
        if (s2 >= e2) continue;
        const l2 = state.src.slice(s2, e2);
        const close = CLOSE_RE.exec(l2);
        if (close && close[1] === name) { closeLine = i; break; }
      }
      if (closeLine < 0) {
        if (!silent) console.warn('[plugins] 短代码未闭合，按普通文本处理：' + name);
        return false;
      }
      if (silent) return true;

      const inner = state.getLines(startLine + 1, closeLine, 0, false).replace(/\n$/, '');
      const rawEnd = state.eMarks[closeLine];
      const rawStart = state.bMarks[startLine] + state.tShift[startLine];
      const raw = state.src.slice(rawStart, rawEnd);
      const token = state.push('plugin_slot', '', 0);
      token.block = true;
      token.meta = { name, attrs, inner, raw };
      state.line = closeLine + 1;
      return true;
    }

    md.block.ruler.before('paragraph', 'plugin_shortcode', blockRule, {
      alt: ['paragraph', 'reference', 'blockquote', 'list']
    });

    function inlineRule(state, silent) {
      const pos = state.pos;
      if (state.src.charCodeAt(pos) !== 0x5B || state.src.charCodeAt(pos + 1) !== 0x5B) return false;
      const chunk = state.src.slice(pos, pos + MAX_ARGS_LEN + 80);
      const m = /^\[\[([a-z][a-z0-9-]{1,31})((?:\s+[a-z][a-z0-9_-]{0,31}="[^"\n]*")*)\s*\]\]/.exec(chunk);
      if (!m) return false;
      const name = m[1];
      if (typeByName.get(name) !== 'inline') return false;
      const attrs = parseAttrs(m[2] || '');
      if (attrs === null) return false;
      if (!silent) {
        const token = state.push('plugin_slot_inline', '', 0);
        token.meta = { name, attrs, raw: m[0] };
      }
      state.pos += m[0].length;
      return true;
    }

    md.inline.ruler.before('link', 'plugin_shortcode_inline', inlineRule);

    function rule(tokens, idx, options, env) {
      return renderSlot(tokens[idx].meta || {}, md, env || {});
    }

    md.renderer.rules.plugin_slot = rule;
    md.renderer.rules.plugin_slot_inline = rule;
  };
}

module.exports = {
  escapeHtml,
  normalizeOptionText,
  isValidBvid,
  normalizeBilibiliSrc,
  isValidYoutubeId,
  extractYoutubeId,
  parseAttrs,
  encodeArgs,
  decodeArgs,
  stripShortcodes,
  createShortcodePlugin
};
