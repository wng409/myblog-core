(function () {
  'use strict';
  if (!window.BlogPlugins) return;

  function safeEmbedUrl(raw) {
    var u;
    try { u = new URL(raw, window.location.href); } catch (e) { return null; }
    if (u.protocol !== 'https:') return null;
    if (u.username || u.password) return null;
    if (u.hostname !== 'www.youtube-nocookie.com' && u.hostname !== 'www.youtube.com') return null;
    if (!/^\/embed\/[A-Za-z0-9_-]{11}$/.test(u.pathname)) return null;
    return u.toString();
  }

  window.BlogPlugins.register('youtube', {
    mount: function (el) {
      if (el.querySelector('iframe.plugin-youtube-frame')) return;
      var safe = safeEmbedUrl(el.getAttribute('data-src') || '');
      if (!safe) return; // 校验失败保留降级外链
      var frame = document.createElement('iframe');
      frame.className = 'plugin-youtube-frame';
      frame.src = safe;
      frame.title = el.getAttribute('data-title') || 'YouTube video';
      frame.setAttribute('allowfullscreen', '');
      frame.setAttribute('loading', 'lazy');
      frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      frame.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');
      var fallback = el.querySelector('.plugin-youtube-fallback');
      el.insertBefore(frame, fallback || null);
      if (fallback && fallback.parentNode) fallback.parentNode.removeChild(fallback);
      el.classList.add('is-mounted');
    }
  });
})();
