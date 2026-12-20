// 插件清单注册表：读取 plugins/plugins.json，校验、按 scope/page 过滤、生成视图模型
// 设计：fail-closed —— 清单缺失/损坏/版本不支持时视为「无插件」并告警，不影响应用与导出继续运行。
'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_MANIFEST_PATH = path.join(__dirname, '..', '..', 'plugins', 'plugins.json');
const ID_RE = /^[a-z][a-z0-9-]{1,31}$/;
const SCOPE_VALUES = new Set(['static', 'dynamic']);
const PAGE_VALUES = new Set(['all', 'home', 'post-detail', 'post-list', 'about']);

function validateEntryFile(value, id, ext) {
  if (typeof value !== 'string') return false;
  if (value.includes('..') || value.includes('//') || /[\\\s"']/.test(value)) return false;
  const re = new RegExp('^/plugins/' + id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/[A-Za-z0-9._/-]+\\.' + ext + '$');
  return re.test(value);
}

function validateScope(scope) {
  if (!Array.isArray(scope) || scope.length === 0) return false;
  return scope.every(s => SCOPE_VALUES.has(s));
}

function validatePages(pages) {
  if (pages === undefined) return ['post-detail'];
  if (!Array.isArray(pages) || pages.length === 0) return null;
  if (!pages.every(p => PAGE_VALUES.has(p))) return null;
  return pages.slice();
}

function validateApi(api) {
  if (api === undefined) return true;
  if (typeof api !== 'string' || !api) return false;
  // core 仅允许站内插件 API；外部服务（如私有 Worker）不纳入开源内核
  return api.startsWith('/api/') && !api.includes('..') && !/\s/.test(api);
}

/**
 * 校验单条插件定义，返回规范化对象或 null。
 */
function normalizePlugin(id, raw) {
  if (!ID_RE.test(id) || !raw || typeof raw !== 'object') return null;
  const scope = raw.scope;
  if (!validateScope(scope)) return null;
  const pages = validatePages(raw.pages);
  if (!pages) return null;
  if (!validateEntryFile(raw.entry, id, 'js')) return null;
  if (raw.style !== undefined && !validateEntryFile(raw.style, id, 'css')) return null;
  if (!validateApi(raw.api)) return null;

  // 短代码声明
  const shortcodes = [];
  const seenNames = new Set();
  if (Array.isArray(raw.shortcodes)) {
    for (const sc of raw.shortcodes) {
      if (!sc || typeof sc !== 'object') continue;
      const name = sc.name;
      if (typeof name !== 'string' || !ID_RE.test(name)) continue;
      if (seenNames.has(name)) {
        console.warn('[plugins] 短代码重名已忽略：' + name);
        continue;
      }
      const type = sc.type;
      if (!['inline', 'block', 'embed'].includes(type)) continue;
      seenNames.add(name);
      shortcodes.push({
        name,
        type,
        args: Array.isArray(sc.args) ? sc.args.filter(a => typeof a === 'string').slice(0, 12) : []
      });
    }
  }

  // 编辑器元数据（仅插入文本，不参与服务端执行）
  let editor = null;
  if (raw.editor && typeof raw.editor === 'object') {
    const insert = typeof raw.editor.insert === 'string' ? raw.editor.insert.slice(0, 400) : '';
    if (insert) {
      editor = {
        label: String(raw.editor.label || raw.name || id).slice(0, 40),
        icon: typeof raw.editor.icon === 'string' ? raw.editor.icon.slice(0, 40) : '',
        insert
      };
    }
  }

  return {
    id,
    name: String(raw.name || id).slice(0, 40),
    version: String(raw.version || '1.0.0').slice(0, 20),
    scope: Array.from(new Set(scope)),
    pages,
    entry: raw.entry,
    style: raw.style || '',
    shortcodes,
    editor,
    api: raw.api || ''
  };
}

/**
 * 解析清单对象 → 规范化注册表（仅含启用且合法的插件）。
 */
function parseManifest(manifest) {
  const empty = { enabled: [], plugins: {}, list: [] };
  if (!manifest || typeof manifest !== 'object') return empty;
  if (manifest.schemaVersion !== 1) {
    console.warn('[plugins] 清单 schemaVersion 不受支持，按无插件处理');
    return empty;
  }
  if (!manifest.plugins || typeof manifest.plugins !== 'object') return empty;
  if (!Array.isArray(manifest.enabled)) return empty;

  const enabledIds = [];
  const plugins = {};
  const usedShortcodeNames = new Set();

  for (const id of manifest.enabled) {
    if (typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(manifest.plugins, id)) continue;
    const normalized = normalizePlugin(id, manifest.plugins[id]);
    if (!normalized) {
      console.warn('[plugins] 插件定义非法已跳过：' + id);
      continue;
    }
    // 跨插件短代码重名：后启用者冲突的短代码跳过（整插件保留其余能力）
    normalized.shortcodes = normalized.shortcodes.filter(sc => {
      if (usedShortcodeNames.has(sc.name)) {
        console.warn('[plugins] 短代码名已被占用已跳过：' + sc.name);
        return false;
      }
      usedShortcodeNames.add(sc.name);
      return true;
    });
    if (normalized.shortcodes.length === 0 && !normalized.editor) {
      console.warn('[plugins] 插件无可用短代码与编辑器入口，已跳过：' + id);
      continue;
    }
    enabledIds.push(id);
    plugins[id] = normalized;
  }

  return { enabled: enabledIds, plugins, list: enabledIds.map(id => plugins[id]) };
}

let cache = { file: '', mtimeMs: -1, checkedAt: 0, registry: null, pipelineVersion: '' };
// 同一清单 2 秒内不重复 statSync：模板渲染与 Markdown 缓存键会高频调用本函数
const STAT_TTL_MS = 2000;

/**
 * 读取注册表（按 mtime 缓存；缺失/损坏 fail-closed）。
 */
function loadRegistry(manifestPath) {
  const file = manifestPath || DEFAULT_MANIFEST_PATH;
  const now = Date.now();
  if (cache.registry && cache.file === file && (now - cache.checkedAt) < STAT_TTL_MS) {
    return cache.registry;
  }
  try {
    const stat = fs.statSync(file);
    if (cache.registry && cache.file === file && cache.mtimeMs === stat.mtimeMs) {
      cache.checkedAt = now;
      return cache.registry;
    }
  } catch (e) {
    if (cache.registry && cache.file === file) {
      cache.checkedAt = now;
      return cache.registry;
    }
    console.warn('[plugins] 插件清单不存在，按无插件运行：' + file);
    return { enabled: [], plugins: {}, list: [] };
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    console.warn('[plugins] 插件清单解析失败，按无插件运行：' + e.message);
    return { enabled: [], plugins: {}, list: [] };
  }
  const registry = parseManifest(parsed);
  const pipelineVersion = computePipelineVersion(registry);
  try {
    cache = { file, mtimeMs: fs.statSync(file).mtimeMs, checkedAt: now, registry, pipelineVersion };
  } catch (e) { /* ignore */ }
  return registry;
}

function matchesPage(plugin, pageType) {
  return plugin.pages.includes('all') || plugin.pages.includes(pageType);
}

/**
 * 页面视图：返回需注入的样式/脚本与前端配置 JSON。
 * - styles：所有启用且 pages 匹配的插件（含 dynamic-only 的静态只读样式）
 * - scripts/config：仅 scope 与当前站点匹配的插件
 */
function getPluginView(registryOrOpts, maybeOpts) {
  let registry = registryOrOpts;
  let opts = maybeOpts;
  if (!registryOrOpts || !Array.isArray(registryOrOpts.list)) {
    opts = registryOrOpts || {};
    registry = loadRegistry(opts.manifestPath);
  }
  const scope = opts.scope === 'static' ? 'static' : 'dynamic';
  const pageType = opts.pageType || 'post-detail';
  const isStatic = scope === 'static';

  const styles = [];
  const scripts = [];
  const plugins = {};

  for (const p of registry.list) {
    if (!matchesPage(p, pageType)) continue;
    if (p.style) styles.push(p.style);
    if (!p.scope.includes(scope)) continue;
    scripts.push(p.entry);
    plugins[p.id] = {
      name: p.name,
      version: p.version,
      entry: p.entry,
      style: p.style,
      api: p.api
    };
  }

  return {
    styles,
    scripts,
    config: {
      isStatic,
      isLoggedIn: !isStatic && !!(opts.req && opts.req.user),
      pageType,
      postId: opts.postId != null ? Number(opts.postId) : null,
      slug: opts.slug ? String(opts.slug) : '',
      isPrivate: !!opts.isPrivate,
      plugins
    }
  };
}

/**
 * 编辑器按钮配置（仅 label/icon/insert，不含任何服务端路径）。
 */
function getEditorConfig(registry) {
  const reg = registry || loadRegistry();
  const items = [];
  for (const p of reg.list) {
    if (!p.editor) continue;
    items.push({ id: p.id, label: p.editor.label, icon: p.editor.icon, insert: p.editor.insert });
  }
  return items;
}

function getShortcodeSpecs(registry) {
  const reg = registry || loadRegistry();
  const specs = [];
  for (const p of reg.list) {
    for (const sc of p.shortcodes) specs.push({ name: sc.name, type: sc.type, args: sc.args });
  }
  return specs;
}

// 渲染管线版本：短代码集合变化时让 Markdown 缓存失效
function computePipelineVersion(reg) {
  return reg.list
    .map(p => p.id + ':' + p.shortcodes.map(s => s.name + '/' + s.type).join(','))
    .join('|');
}

function getPipelineVersion(registry) {
  if (!registry) {
    const reg = loadRegistry();
    // 缓存命中时直接返回随清单解析一起算好的版本，避免每次渲染重复拼串
    if (reg === cache.registry && cache.pipelineVersion) return cache.pipelineVersion;
    return computePipelineVersion(reg);
  }
  if (registry === cache.registry && cache.pipelineVersion) return cache.pipelineVersion;
  return computePipelineVersion(registry);
}

module.exports = {
  DEFAULT_MANIFEST_PATH,
  normalizePlugin,
  parseManifest,
  loadRegistry,
  getPluginView,
  getEditorConfig,
  getShortcodeSpecs,
  getPipelineVersion
};
