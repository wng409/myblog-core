(function () {
  'use strict';
  if (!window.BlogPlugins) return;

  function safePlayerUrl(raw) {
    var u;
    try { u = new URL(raw, window.location.href); } catch (e) { return null; }
    if (u.protocol !== 'https:') return null;
    if (u.hostname !== 'player.bilibili.com' || u.pathname !== '/player.html') return null;
    if (u.username || u.password) return null;
    return u.toString();
  }

  window.BlogPlugins.register('bilibili', {
    mount: function (el) {
      if (el.querySelector('iframe.plugin-bilibili-frame')) return;
      var safe = safePlayerUrl(el.getAttribute('data-src') || '');
      if (!safe) return; // 校验失败保留降级外链
      var frame = document.createElement('iframe');
      frame.className = 'plugin-bilibili-frame';
      frame.src = safe;
      frame.title = el.getAttribute('data-title') || 'Bilibili 视频';
      frame.setAttribute('allowfullscreen', '');
      frame.setAttribute('loading', 'lazy');
      frame.setAttribute('referrerpolicy', 'no-referrer');
      var fallback = el.querySelector('.plugin-bilibili-fallback');
      el.insertBefore(frame, fallback || null);
      if (fallback && fallback.parentNode) fallback.parentNode.removeChild(fallback);
      el.classList.add('is-mounted');
    }
  });
})();
