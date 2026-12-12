// 操作日志页交互：设备识别 / 搜索过滤 / 筛选抽屉 / 详情抽屉（仅移动端）/ SSE 静默局部刷新
(function () {
  'use strict';

  // ==================== 设备 & 浏览器识别 ====================
  var OS_RULES = [
    { name: 'HarmonyOS', icon: 'fa-mobile-alt', re: /OpenHarmony|HarmonyOS|ArkWeb/i },
    { name: 'Android',   icon: 'fa-mobile-alt', re: /Android/i },
    { name: 'iOS',       icon: 'fa-mobile-alt', re: /iPhone|iPad|iPod|iOS/i },
    { name: 'Windows',   icon: 'fa-desktop',    re: /Windows NT|Windows/i },
    { name: 'macOS',     icon: 'fa-laptop',     re: /Macintosh|Mac OS X/i },
    { name: 'Linux',     icon: 'fa-linux',      re: /Linux|X11/i }
  ];
  var BROWSER_RULES = [
    { name: 'ArkWeb',  re: /ArkWeb/i },
    { name: 'Edge',    re: /Edg\//i },
    { name: 'Chrome',  re: /Chrome\/|CriOS/i },
    { name: 'Firefox', re: /Firefox\/|FxiOS/i },
    { name: 'Safari',  re: /Safari\//i },
    { name: 'curl',    re: /curl\//i },
    { name: 'Node',    re: /node|axios|undici/i }
  ];

  // 未知设备兜底文案由模板按语言注入（logs.ejs body data-*），此处英文仅作异常兜底
  var UNKNOWN_OS = { name: document.body.dataset.unknownSystem || 'Unknown OS', icon: 'fa-question-circle' };

  function detectOS(ua) {
    for (var i = 0; i < OS_RULES.length; i++) {
      if (OS_RULES[i].re.test(ua)) return OS_RULES[i];
    }
    return UNKNOWN_OS;
  }
  function detectBrowser(ua) {
    for (var i = 0; i < BROWSER_RULES.length; i++) {
      if (BROWSER_RULES[i].re.test(ua)) return BROWSER_RULES[i].name;
    }
    return document.body.dataset.unknownBrowser || 'Unknown browser';
  }

  function fillUA() {
    Array.prototype.forEach.call(document.querySelectorAll('.log-ua'), function (el) {
      var ua = el.getAttribute('data-ua') || '';
      var os = detectOS(ua);
      var br = detectBrowser(ua);
      var icon = el.querySelector('i');

      if (icon) {
        // 鸿蒙：Font Awesome 无对应图标，改用内联 SVG（官方品牌路径）
        // 注意：core 的 CSP 设置了 styleSrcAttr 'none'，因此这里不用内联 style，
        //       尺寸与对齐交给 .log-ua svg 的 CSS 控制。
        if (os.name === 'HarmonyOS') {
          icon.outerHTML = '<svg role="img" viewBox="0 0 24 24" width="14" height="14" fill="currentColor" xmlns="http://www.w3.org/2000/svg">'
            + '<path d="M1.861 0H3.59v3.548h3.861V0H9.19v8.883H7.458V5.136H3.59v3.746H1.858Zm8.248 8.883ZM13.854 0h1.706l2.809 4.7h.1L21.278 0h1.719v8.883h-1.719v-4.38l.1-1.489h-.1l-2.334 3.983h-1.039l-2.347-3.983h-.1l.1 1.489v4.38h-1.706Zm4.702 21.648a4.082 4.082 0 0 1-1.154-.161 3.417 3.417 0 0 1-1.01-.484 3.5 3.5 0 0 1-.8-.782 3.817 3.817 0 0 1-.538-1.092l1.666-.62a2.411 2.411 0 0 0 .643 1.116 1.683 1.683 0 0 0 1.207.434 2.173 2.173 0 0 0 .524-.062 1.749 1.749 0 0 0 .459-.2 1.02 1.02 0 0 0 .328-.335.88.88 0 0 0 .118-.459 1.052 1.052 0 0 0-.092-.447 1.031 1.031 0 0 0-.315-.373 2.538 2.538 0 0 0-.564-.335 8.135 8.135 0 0 0-.852-.335l-.577-.2a4.753 4.753 0 0 1-.774-.335 3.44 3.44 0 0 1-.7-.509 2.662 2.662 0 0 1-.525-.695 2.093 2.093 0 0 1-.2-.918 2.248 2.248 0 0 1 .21-.968 2.433 2.433 0 0 1 .616-.794 2.87 2.87 0 0 1 .957-.533 3.726 3.726 0 0 1 1.246-.2 3.57 3.57 0 0 1 1.22.186 2.783 2.783 0 0 1 .879.459 2.468 2.468 0 0 1 .59.608 2.9 2.9 0 0 1 .328.633l-1.56.62a1.55 1.55 0 0 0-.485-.67 1.387 1.387 0 0 0-.944-.3 1.655 1.655 0 0 0-.957.261.754.754 0 0 0-.38.658.843.843 0 0 0 .367.682 4.232 4.232 0 0 0 1.167.534l.59.186a6.271 6.271 0 0 1 1.023.434 2.948 2.948 0 0 1 .8.57 2.191 2.191 0 0 1 .511.769 2.44 2.44 0 0 1 .183.98 2.317 2.317 0 0 1-.3 1.2 2.559 2.559 0 0 1-.747.819 3.361 3.361 0 0 1-1.036.484 4.184 4.184 0 0 1-1.128.161Zm-13.028 0a4.441 4.441 0 0 1-3.23-1.34 4.757 4.757 0 0 1-.956-1.476 4.912 4.912 0 0 1-.339-1.824 4.813 4.813 0 0 1 .339-1.811 4.569 4.569 0 0 1 .956-1.477 4.38 4.38 0 0 1 1.427-.992 4.5 4.5 0 0 1 1.8-.36 4.417 4.417 0 0 1 1.79.36 4.343 4.343 0 0 1 1.44.992 4.418 4.418 0 0 1 .944 1.477 4.67 4.67 0 0 1 .351 1.811 4.765 4.765 0 0 1-.351 1.824 4.589 4.589 0 0 1-.944 1.476 4.495 4.495 0 0 1-3.23 1.34Zm0-1.588a2.822 2.822 0 0 0 1.125-.223 2.761 2.761 0 0 0 .92-.621 2.723 2.723 0 0 0 .617-.955 3.321 3.321 0 0 0 .23-1.253 3.227 3.227 0 0 0-.23-1.24 2.7 2.7 0 0 0-.617-.968 2.759 2.759 0 0 0-.92-.62 2.821 2.821 0 0 0-1.125-.223 2.856 2.856 0 0 0-2.057.844 2.946 2.946 0 0 0-.617.968 3.388 3.388 0 0 0-.218 1.24 3.488 3.488 0 0 0 .218 1.253 2.972 2.972 0 0 0 .617.955 2.856 2.856 0 0 0 2.057.843Zm4.972 1.389Zm-8.269 1.039h6.5V24h-6.5Z"/>'
            + '</svg>';
        } else {
          // Linux 图标在 Font Awesome 中属于品牌图标组（fab），用 fas 会渲染不出来
          var prefix = (os.icon === 'fa-linux') ? 'fab' : 'fas';
          icon.className = prefix + ' ' + os.icon;
        }
      }

      var label = el.querySelector('.ua-label');
      if (label) label.textContent = os.name + ' / ' + br;
    });
  }

  // ==================== 抽屉开关 ====================
  function bindSheet(openBtnId, sheetId, maskId, closeId) {
    var openBtn = document.getElementById(openBtnId);
    var sheet = document.getElementById(sheetId);
    var mask = document.getElementById(maskId);
    var closeBtn = closeId ? document.getElementById(closeId) : null;
    if (!sheet) return { open: function () {}, close: function () {} };

    function open() {
      sheet.classList.add('open');
      if (mask) mask.classList.add('show');
    }
    function close() {
      sheet.classList.remove('open');
      if (mask) mask.classList.remove('show');
    }
    if (openBtn) openBtn.addEventListener('click', open);
    if (closeBtn) closeBtn.addEventListener('click', close);
    if (mask) mask.addEventListener('click', close);
    return { open: open, close: close };
  }

  bindSheet('logFilterToggle', 'logFilterPanel', 'logFilterMask', 'logFilterClose');
  var detailSheet = bindSheet(null, 'logDetailSheet', 'logDetailMask', 'logDetailClose');

  // ==================== 详情（仅移动端） ====================
  function isMobileViewport() {
    return window.matchMedia('(max-width: 768px)').matches;
  }
  function setText(id, val) {
    var el = document.getElementById(id);
    if (el) el.textContent = val || '—';
  }
  function openDetail(row) {
    setText('detailId', row.getAttribute('data-id'));
    setText('detailUser', row.getAttribute('data-user'));
    setText('detailAction', row.getAttribute('data-action'));
    setText('detailTarget', row.getAttribute('data-target'));
    setText('detailIp', row.getAttribute('data-ip'));
    setText('detailTime', row.getAttribute('data-time'));
    setText('detailUa', row.getAttribute('data-ua'));

    var deviceEl = document.getElementById('detailDevice');
    if (deviceEl) {
      var ua = row.getAttribute('data-ua') || '';
      deviceEl.textContent = detectOS(ua).name + ' / ' + detectBrowser(ua);
    }
    detailSheet.open();
  }

  // 列表容器：静默刷新只替换它的 innerHTML，元素本身保留，故事件可安全委托到它上面
  var listWrapper = document.getElementById('logListWrapper');

  if (listWrapper) {
    listWrapper.addEventListener('click', function (e) {
      if (!isMobileViewport()) return;   // PC 端点击不弹窗
      var row = e.target.closest('.log-row');
      if (row) openDetail(row);
    });
  }

  // ==================== 搜索过滤（纯前端） ====================
  var searchInput = document.getElementById('logSearch');

  // 抽成可重跑的纯函数：静默刷新后需重新应用当前搜索词
  function applySearchFilter() {
    var logList = document.getElementById('logList');   // 实时取，防止刷新后引用失效
    if (!logList) return;
    var kw = ((searchInput && searchInput.value) || '').trim().toLowerCase();
    Array.prototype.forEach.call(logList.querySelectorAll('.log-row'), function (row) {
      var hay = (row.getAttribute('data-search') || '').toLowerCase();
      row.style.display = (!kw || hay.indexOf(kw) !== -1) ? '' : 'none';
    });
  }

  if (searchInput) searchInput.addEventListener('input', applySearchFilter);

  // 说明：core（开源版）不提供 SSE 接口，列表更新依赖整页刷新。

  // ==================== 初始化 ====================
  fillUA();
  applySearchFilter();
})();