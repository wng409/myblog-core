/**
 * 独立静态页（错误页等）主题初始化
 * ------------------------------------------------------------
 * 与站点前台共用同一偏好键 localStorage.theme（'light' | 'dark' | 'system'），
 * 在首帧渲染前把结果写到 <html data-theme> 与 .dark 类，避免深浅色闪烁。
 *
 * 样式约定（四页 <style> 内）：
 *   - :root 为浅色默认值；@media (prefers-color-scheme: dark) 跟随系统；
 *   - html[data-theme="light"] / html[data-theme="dark"] 显式覆盖系统偏好；
 *   - data-theme="system"（或脚本未生效）回退到系统偏好。
 *
 * 以同源外部脚本加载（非内联），不改动 app.js / status-server.js 的 CSP 脚本哈希。
 */
(function () {
  'use strict';

  var KEY = 'theme';
  var mql = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function getTheme() {
    try {
      var t = localStorage.getItem(KEY);
      if (t === 'light' || t === 'dark') return t;
    } catch (e) { /* 存储不可用（无痕/禁用）则回退跟随系统 */ }
    return 'system';
  }

  function applyTheme() {
    var theme = getTheme();
    var dark = theme === 'dark' || (theme === 'system' && !!mql && mql.matches);
    var root = document.documentElement;
    root.setAttribute('data-theme', theme);
    root.classList.toggle('dark', dark);
  }

  applyTheme();

  // 其它标签页切换站点主题后同步（storage 仅在其他文档写入同一 key 时触发）
  window.addEventListener('storage', function (e) {
    if (e.key === KEY || e.key === null) applyTheme();
  });

  // 浏览器后台往返 / bfcache 恢复时重新读取，避免沿用旧主题
  window.addEventListener('pageshow', applyTheme);

  // system 模式下系统配色实时切换
  if (mql) {
    var onChange = function () { if (getTheme() === 'system') applyTheme(); };
    if (mql.addEventListener) mql.addEventListener('change', onChange);
    else if (mql.addListener) mql.addListener(onChange);
  }
})();
