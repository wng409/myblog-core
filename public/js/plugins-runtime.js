// 插件运行时（同源外部脚本，CSP 合规）
// 约定：先执行本脚本（定义 register），插件脚本随后 defer 执行注册，DOMContentLoaded 后统一扫描挂载。
(function () {
  'use strict';

  var registry = Object.create(null);

  function register(id, impl) {
    if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{1,31}$/.test(id)) {
      console.warn('[plugins] 非法插件 id：' + id);
      return false;
    }
    if (!impl || typeof impl !== 'object' || typeof impl.mount !== 'function') {
      console.warn('[plugins] 插件缺少 mount：' + id);
      return false;
    }
    if (registry[id]) {
      console.warn('[plugins] 重复注册已忽略：' + id);
      return false;
    }
    registry[id] = impl;
    return true;
  }

  function readConfig() {
    var el = document.getElementById('plugins-config');
    if (!el) return null;
    try {
      var data = JSON.parse(el.textContent || '{}');
      if (!data || typeof data !== 'object' || !data.plugins || typeof data.plugins !== 'object') return null;
      return data;
    } catch (e) {
      console.warn('[plugins] plugins-config 解析失败');
      return null;
    }
  }

  // data-args 使用 URL 编码串；仅接受合法 key 与长度限制，避免原型污染
  function parseArgs(raw) {
    var args = Object.create(null);
    if (!raw || typeof raw !== 'string' || raw.length > 600) return args;
    var params;
    try { params = new URLSearchParams(raw); } catch (e) { return args; }
    var count = 0;
    params.forEach(function (v, k) {
      if (count >= 16) return;
      if (!/^[a-z][a-z0-9_-]{0,31}$/.test(k)) return;
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
      if (typeof v !== 'string' || v.length > 200) return;
      args[k] = v;
      count++;
    });
    return args;
  }

  function baseContext(globalCtx, id) {
    return {
      isStatic: !!globalCtx.isStatic,
      pageType: globalCtx.pageType || '',
      postId: globalCtx.postId || null,
      slug: globalCtx.slug || '',
      isLoggedIn: !!globalCtx.isLoggedIn,
      isPrivate: !!globalCtx.isPrivate,
      config: (globalCtx.plugins && globalCtx.plugins[id]) || {}
    };
  }

  function mountAll() {
    var globalCtx = readConfig();
    if (!globalCtx) return;

    var slots = document.querySelectorAll('[data-plugin]');
    Array.prototype.forEach.call(slots, function (el) {
      // 服务端已标记为静态只读结果的 slot 不需要客户端接管
      if (el.getAttribute('data-static') === '1') return;
      var id = el.getAttribute('data-plugin');
      var impl = registry[id];
      if (!impl || typeof impl.mount !== 'function') {
        console.warn('[plugins] 未注册插件，跳过：' + id);
        return;
      }
      var args = parseArgs(el.getAttribute('data-args') || '');
      try {
        impl.mount(el, args, baseContext(globalCtx, id));
      } catch (e) {
        console.warn('[plugins] 插件挂载失败：' + id, e);
      }
    });

    Object.keys(registry).forEach(function (id) {
      var impl = registry[id];
      if (impl && typeof impl.onReady === 'function') {
        try {
          impl.onReady(baseContext(globalCtx, id));
        } catch (e) {
          console.warn('[plugins] 插件初始化失败：' + id, e);
        }
      }
    });
  }

  window.BlogPlugins = {
    register: register,
    parseArgs: parseArgs
  };

  if (document.readyState === 'complete') mountAll();
  else document.addEventListener('DOMContentLoaded', mountAll);
})();
