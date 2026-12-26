/**
 * 鸿蒙风格全局弹窗（hm-ui.js）
 * ------------------------------------------------------------
 * 对外 API：
 *   showHmModal(options)   底层渲染入口，支持任意数量的按钮（actions 数组）
 *   hmAlert(desc, title, options)          单按钮提示，Promise<true>
 *   hmConfirm(desc, title, options)        确认框，Promise<boolean>
 *
 * actions 数组元素：
 *   { text: '暂不删除', value: false, type: 'cancel' }
 *   type 取 cancel | primary | danger | caution | success，决定按钮配色（鸿蒙语义色）
 *   autofocus: true 可指定默认聚焦的按钮
 *
 * 视觉标准（对齐 hmui.html）：
 *   - 无图标：不再根据 tone 渲染 Icon，tone 仅用于控制按钮颜色；
 *   - 标题 20px / 700，正文 15px 深色，纯色胶囊按钮 23px 圆角，背景毛玻璃。
 *
 * 内置能力：
 *   1. 接管全站原生 alert（window.HM_UI_CONFIG.noAlertOverride 可关闭）
 *   2. 接管 form[data-confirm] / 按钮[data-confirm] 二次确认（document 级事件委托，
 *      SSE 静默刷新重建 DOM 后依然生效；支持按钮上的 formaction/formmethod/formtarget）
 *   3. 外链离开本站前的提示 + 免责声明（可选关闭）
 *   4. 统一消费后端 ?msg= / ?err= 提示，弹一次后自动清理 URL
 *
 * 约束：
 *   - CSP 严格模式：不注入内联 script、不使用行内事件属性；
 *   - 弹窗 DOM 由 JS 按需注入，模板零侵入；
 *   - 静态站导出（SSG）同样可用，不依赖服务端变量；
 *   - 原生 <dialog> 不支持时（X5 / 老 Safari）自动降级为 window.alert / window.confirm。
 */
(function () {
  'use strict';

  if (window.__hmUiReady) return;
  window.__hmUiReady = true;

  // 界面文案内置字典（模式对齐 toast.js）：语言取自 body[data-lang]，缺词回落中文
  var LANG = (document.body && document.body.dataset.lang) || 'zh';
  var DICT = {
    zh: {
      tip: '提示', ok: '确认', confirmExec: '确认', cancel: '取消',
      dangerTitle: '危险操作', cautionTitle: '请确认',
      gotIt: '我知道了', fine: '好的', err: '错误',
      leaveTitle: '离开本站', leaveDesc: '您即将离开本站，前往以下外部网站：',
      stay: '取消', proceed: '前往',
      opFailed: '操作未完成', opDone: '操作成功',
      disclaimer: '请注意，外部网站的安全性和隐私政策与本博客无关。'
    },
    en: {
      tip: 'Notice', ok: 'Confirm', confirmExec: 'Confirm', cancel: 'Cancel',
      dangerTitle: 'Dangerous action', cautionTitle: 'Please confirm',
      gotIt: 'Got it', fine: 'Done', err: 'Error',
      leaveTitle: 'Leaving this site', leaveDesc: 'You are about to leave this site and visit:',
      stay: 'Cancel', proceed: 'Continue',
      opFailed: 'Action not completed', opDone: 'Action completed',
      disclaimer: 'Please note: the security and privacy practices of external websites are unrelated to this blog.'
    }
  };
  function tr(k) { return (DICT[LANG] && DICT[LANG][k]) || DICT.zh[k]; }

  var CONFIG = window.HM_UI_CONFIG || {};
  var INTERCEPT_EXTERNAL = CONFIG.interceptExternalLinks !== false;
  // 外链白名单（精确匹配，不整域放行）：
  // 目前只放行 GitCode 的静态站镜像仓库 —— RSS 入口在国内直达这里。
  // 站内同源链接由 hostname 判断直接放行，无需写进白名单；
  // 需要临时放行其他地址时用 window.HM_UI_CONFIG.safeUrls，而不是改这里。
  var SAFE_URLS = (Array.isArray(CONFIG.safeUrls)
    ? CONFIG.safeUrls
    : ['https://wng409.github.io/rss.xml']).slice();

  // URL 是否命中精确白名单：协议 + 主机一致，且路径相等或位于其子路径下
  // （按 pathname 边界比较，避免 myblog-pages.evil.com 之类的后缀绕过）
  function isSafeUrl(u) {
    for (var i = 0; i < SAFE_URLS.length; i++) {
      var base;
      try {
        base = new URL(SAFE_URLS[i]);
      } catch (err) {
        continue;
      }
      if (u.protocol !== base.protocol || u.hostname !== base.hostname) continue;
      var basePath = base.pathname.replace(/\/+$/, '');
      var target = u.pathname.replace(/\/+$/, '');
      if (target === basePath || target.indexOf(basePath + '/') === 0) return true;
    }
    return false;
  }

  var BYPASS_KEY = 'hm_ext_bypass_';
  var DISCLAIMER = CONFIG.disclaimer || tr('disclaimer');

  // 命中这些关键词的文案按「危险操作」渲染（红色主按钮；按钮反转、焦点落在取消）
  var DANGER_RE = /删除|清空|彻底|不可恢复|移除|注销|释放|覆盖|禁用|delete|purge|wipe|remove|disable|irreversible|destruct/i;
  var CAUTION_RE = /退出|重置|离开|切换|修改|sign out|reset|leave|switch|modify/i;

  // 原生 fallback 引用：必须在接管 window.alert 之前保存，避免降级时递归调用自己
  var NATIVE_ALERT = typeof window.alert === 'function' ? window.alert : null;
  var NATIVE_CONFIRM = typeof window.confirm === 'function' ? window.confirm : null;

  // ============ 原生 dialog 结构（无图标） ============
  var DIALOG_HTML = '' +
    '<dialog id="hm-modal-dialog" class="hm-modal-dialog"' +
    '        aria-labelledby="hm-title" aria-describedby="hm-desc">' +
    '  <div class="hm-modal-content" tabindex="-1">' +
    '    <div class="hm-modal-body">' +
    '      <h3 class="hm-modal-title" id="hm-title"></h3>' +
    '      <p class="hm-modal-desc" id="hm-desc"></p>' +
    '      <div class="hm-modal-url" id="hm-url-box" hidden></div>' +
    '      <div class="hm-modal-note" id="hm-note" hidden></div>' +
    '    </div>' +
    '    <div class="hm-modal-actions" id="hm-actions"></div>' +
    '  </div>' +
    '</dialog>';

  var dlg = null;
  var elContent = null;
  var elTitle = null;
  var elDesc = null;
  var elUrl = null;
  var elNote = null;
  var elActions = null;

  var resolver = null;
  var isOpen = false;
  var prevOverflow = '';
  var bodyLocked = false;
  var openToken = 0;
  var focusSchedule = { timer: null, handler: null };
  var closeSchedule = { timer: null, handler: null };
  var toastBridgeInstalled = false;

  function ready(fn) {
    if (document.body) fn();
    else document.addEventListener('DOMContentLoaded', fn);
  }

  function inject() {
    if (dlg) return;
    document.body.insertAdjacentHTML('beforeend', DIALOG_HTML);

    dlg = document.getElementById('hm-modal-dialog');
    elContent = dlg.querySelector('.hm-modal-content');
    elTitle = document.getElementById('hm-title');
    elDesc = document.getElementById('hm-desc');
    elUrl = document.getElementById('hm-url-box');
    elNote = document.getElementById('hm-note');
    elActions = document.getElementById('hm-actions');

    // 点击遮罩关闭：::backdrop 不是 DOM 元素，只能判断事件目标是否为 dialog 本身
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg) close(false);
    });

    // Esc = 取消：原生 cancel 事件可 preventDefault 后走统一的关闭动画
    dlg.addEventListener('cancel', function (e) {
      e.preventDefault();
      close(false);
    });

    // 外部 close() / 动画收尾后的统一清理兜底
    dlg.addEventListener('close', onDialogClose);
  }

  function onDialogClose() {
    // 若新弹窗已接管（dialog 仍处于 open），忽略旧 dialog 的 close 事件
    if (dlg && dlg.open) return;
    if (resolver) {
      var r = resolver;
      resolver = null;
      r(false);
    }
    isOpen = false;
    openToken += 1;
    clearFocusSchedule();
    clearCloseSchedule();
    restoreBodyScroll();
    restoreToastLayer();
    if (elActions) {
      elActions.innerHTML = '';
    }
  }

  function canUseDialog() {
    return !!(dlg && typeof dlg.showModal === 'function' && typeof dlg.close === 'function');
  }

  function visibleButtons() {
    if (!elActions) return [];
    return Array.prototype.slice.call(elActions.querySelectorAll('.hm-btn'));
  }

  function focusEl(el) {
    if (!el) return;
    try {
      el.focus({ preventScroll: true });
    } catch (err) {
      try { el.focus(); } catch (e) { /* 忽略 */ }
    }
  }

  // ---------- actions 归一化 ----------
  // 兼容旧调用：hideCancel / confirmText / cancelText / isDanger / reverseButtons
  // tone 只决定默认按钮颜色，不再决定图标
  // 双按钮文案支持自定义：默认「取消 / 确认」；中文模式下自动保证两个按钮字数一致
  // （优先保持两个字；主动作为 4 字且未指定取消文案时补「取消操作」）
  function pairLabels(okText, cancelText) {
    var zhMode = LANG !== 'en';
    var ok = (okText == null || okText === '') ? tr('ok') : String(okText);
    var cancel = (cancelText == null || cancelText === '')
      ? ((zhMode && ok.length > 2) ? '取消操作' : tr('cancel'))
      : String(cancelText);
    if (zhMode && ok.length !== cancel.length) return { okText: tr('ok'), cancelText: tr('cancel') };
    return { okText: ok, cancelText: cancel };
  }

  function normalizeActions(options) {
    var defaultType = options.tone || 'primary';
    if (Array.isArray(options.actions) && options.actions.length) {
      return options.actions.map(function (a) {
        return {
          text: a.text == null ? tr('ok') : String(a.text),
          value: typeof a.value === 'undefined' ? true : a.value,
          type: a.type || defaultType,
          autofocus: !!a.autofocus
        };
      });
    }

    var danger = !!options.isDanger;
    // 高危默认反转：左「确认（红）」右「取消」，让用户的手指/光标停不下来时落在安全出口
    var reverse = options.reverseButtons === true || danger;
    var pair = pairLabels(options.confirmText, options.cancelText);
    var list = [];
    if (!options.hideCancel) {
      list.push({ text: pair.cancelText, value: false, type: 'cancel' });
    }
    list.push({
      text: pair.okText,
      value: true,
      type: options.okType || (danger ? 'danger' : defaultType)
    });
    if (reverse && list.length === 2) list.reverse();
    return list;
  }

  function renderActions(actions) {
    elActions.innerHTML = '';
    // 超过两个按钮时纵向排列，避免中文按钮在窄屏被挤成两行字
    elActions.dataset.count = String(actions.length);

    actions.forEach(function (action, index) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hm-btn hm-btn-' + (action.type || 'primary');
      btn.textContent = action.text;
      btn.dataset.hmIndex = String(index);
      btn.addEventListener('click', function () { close(action.value); });
      elActions.appendChild(btn);
    });
  }

  function pickFocusTarget(actions) {
    var buttons = visibleButtons();
    if (!buttons.length) return null;

    // 显式 autofocus 优先（极少数需要指定入口的场景）
    for (var i = 0; i < actions.length; i++) {
      if (actions[i].autofocus && buttons[i]) return buttons[i];
    }
    // 防呆核心：始终聚焦 DOM 中最后一个按钮 = 视觉最右侧的按钮。
    //   常规（取消左 / 确认右）→ 聚焦确认，Enter = 确认；
    //   高危（确认红在左 / 取消在右）→ 聚焦取消，Enter = 取消，误按也不会执行危险操作。
    return buttons[buttons.length - 1];
  }

  function clearFocusSchedule() {
    if (focusSchedule.timer) {
      clearTimeout(focusSchedule.timer);
      focusSchedule.timer = null;
    }
    if (focusSchedule.handler && elContent) {
      elContent.removeEventListener('transitionend', focusSchedule.handler);
      elContent.removeEventListener('animationend', focusSchedule.handler);
      focusSchedule.handler = null;
    }
  }

  function clearCloseSchedule() {
    if (closeSchedule.timer) {
      clearTimeout(closeSchedule.timer);
      closeSchedule.timer = null;
    }
    if (closeSchedule.handler && elContent) {
      elContent.removeEventListener('transitionend', closeSchedule.handler);
      elContent.removeEventListener('animationend', closeSchedule.handler);
      closeSchedule.handler = null;
    }
  }

  // ===== 动画时序：入场 rAF 后加 .active；聚焦等过渡结束（transitionend / 400ms 兜底） =====
  function scheduleFocus(target, token) {
    clearFocusSchedule();
    if (!target) return;

    var reduce = window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      focusEl(target);
      return;
    }

    var done = false;
    var apply = function () {
      if (done) return;
      done = true;
      clearFocusSchedule();
      if (token !== openToken || !isOpen) return;
      focusEl(target);
    };

    var onEnd = function (e) {
      if (e.target !== elContent) return;
      apply();
    };

    elContent.addEventListener('transitionend', onEnd);
    elContent.addEventListener('animationend', onEnd);
    focusSchedule.handler = onEnd;
    // 兜底：后台标签页 / 旧内核可能不派发 transitionend
    focusSchedule.timer = setTimeout(apply, 400);
  }

  function lockBodyScroll() {
    if (bodyLocked) return;
    prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    bodyLocked = true;
  }

  function restoreBodyScroll() {
    if (!bodyLocked) return;
    document.body.style.overflow = prevOverflow;
    prevOverflow = '';
    bodyLocked = false;
  }

  // ===== 此处已处理 Top Layer：toast.js 固定挂 body，dialog 打开时移入 dialog 内部 =====
  function rescueToastLayer() {
    if (!dlg || !dlg.open) return;
    ['toast-container', 'toast-container-top'].forEach(function (id) {
      var container = document.getElementById(id);
      if (container && container.parentNode !== dlg) dlg.appendChild(container);
    });
  }

  function restoreToastLayer() {
    if (!dlg) return;
    ['toast-container', 'toast-container-top'].forEach(function (id) {
      var container = document.getElementById(id);
      if (container && dlg.contains(container)) document.body.appendChild(container);
    });
  }

  function installToastBridge() {
    if (toastBridgeInstalled || typeof window.showToast !== 'function') return;
    var original = window.showToast;
    var wrapped = function () {
      var result = original.apply(this, arguments);
      // Top Layer 拯救：每次 toast 生成后检查并搬进 dialog
      rescueToastLayer();
      return result;
    };
    wrapped.__hmUiWrapped = true;
    window.showToast = wrapped;
    toastBridgeInstalled = true;
  }

  // ===== 此处已处理并发：旧弹窗必须立即 resolve(false) 并强制关闭，防止 Promise 悬挂 =====
  function forceCloseOld() {
    if (resolver) {
      var oldResolve = resolver;
      resolver = null;
      oldResolve(false);
    }
    isOpen = false;
    openToken += 1;
    clearFocusSchedule();
    clearCloseSchedule();
    if (dlg) {
      dlg.classList.remove('active');
      if (dlg.open) {
        try { dlg.close(); } catch (e) { /* 忽略 */ }
      }
    }
    restoreBodyScroll();
    restoreToastLayer();
    if (elActions) elActions.innerHTML = '';
  }

  // ===== 旧设备降级：无 showModal（X5 / 老 Safari）时走原生 alert / confirm =====
  function fallbackOpen(options) {
    var actions = normalizeActions(options);
    var lines = [];
    if (options.title) lines.push(String(options.title));
    if (options.desc) lines.push(String(options.desc));
    if (options.url) lines.push(String(options.url));
    if (options.note) lines.push(String(options.note));
    var text = lines.join('\n');

    // 旧设备多按钮降级：原生 confirm 只能表达二元选择，不能静默吞掉自定义 actions。
    if (actions.length > 2) {
      console.warn('[hm-ui] 旧浏览器不支持多按钮弹窗，已强制返回 false。请升级浏览器。');
      return false;
    }

    if (actions.length <= 1) {
      if (NATIVE_ALERT) NATIVE_ALERT.call(window, text);
      return true;
    }

    var ok = NATIVE_CONFIRM ? NATIVE_CONFIRM.call(window, text) : false;
    if (!ok) return false;

    // 找到「确认」动作的 value；自定义 actions 无法在原生 confirm 中表达，取 true 项
    for (var i = 0; i < actions.length; i++) {
      if (actions[i].value === true) return true;
    }
    return true;
  }

  function openModal(options) {
    options = options || {};
    return new Promise(function (resolve) {
      ready(function () {
        inject();

        // 旧设备降级判断：必须放在创建内容之前
        if (!canUseDialog()) {
          resolve(fallbackOpen(options));
          return;
        }

        // 并发兜底：旧弹窗立即收尾（resolve false），不允许出现悬挂 Promise
        if (isOpen || dlg.open) forceCloseOld();

        resolver = resolve;
        openToken += 1;
        var token = openToken;

        var actions = normalizeActions(options);

        elTitle.textContent = options.title || tr('tip');

        var desc = options.desc == null ? '' : String(options.desc);
        if (options.url && !desc) desc = tr('leaveDesc');
        elDesc.textContent = desc;
        elDesc.hidden = !desc;

        if (options.url) {
          elUrl.textContent = String(options.url);
          elUrl.hidden = false;
        } else {
          elUrl.textContent = '';
          elUrl.hidden = true;
        }

        // 免责声明 / 补充说明（外链场景必显）
        if (options.note) {
          elNote.textContent = String(options.note);
          elNote.hidden = false;
          elNote.className = 'hm-modal-note hm-note-' + (options.noteType || 'danger');
        } else {
          elNote.textContent = '';
          elNote.hidden = true;
        }

        renderActions(actions);

        try {
          dlg.showModal();
        } catch (err) {
          // 浏览器状态异常时降级，避免 Promise 悬挂
          resolver = null;
          resolve(fallbackOpen(options));
          return;
        }

        lockBodyScroll();
        isOpen = true;
        dlg.setAttribute('aria-hidden', 'false');
        installToastBridge();
        rescueToastLayer();

        // 动画时序：下一帧再加 .active，确保 transition 有起点
        requestAnimationFrame(function () {
          if (token !== openToken || !isOpen || !dlg.open) return;
          dlg.classList.add('active');
        });

        focusEl(elContent);
        scheduleFocus(pickFocusTarget(actions), token);
      });
    });
  }

  // ===== 此处已处理动画时序：退场先移除 .active，等过渡结束（或 400ms）再 dlg.close() =====
  function close(result) {
    if (!isOpen) return;
    isOpen = false;
    openToken += 1;
    var closingToken = openToken;

    clearFocusSchedule();

    var resolve = resolver;
    resolver = null;
    if (resolve) resolve(result);

    dlg.classList.remove('active');
    dlg.setAttribute('aria-hidden', 'true');
    restoreBodyScroll();

    var done = false;
    var finish = function () {
      if (done) return;
      done = true;
      clearCloseSchedule();
      if (closingToken !== openToken) return; // 新弹窗已接管，不要误关
      if (dlg.open) {
        try { dlg.close(); } catch (e) { /* 忽略 */ }
      }
      elActions.innerHTML = '';
    };

    var onEnd = function (e) {
      if (e.target !== elContent) return;
      finish();
    };

    elContent.addEventListener('transitionend', onEnd);
    elContent.addEventListener('animationend', onEnd);
    closeSchedule.handler = onEnd;
    // 兜底：后台标签页 / 旧内核可能不派发 transitionend
    closeSchedule.timer = setTimeout(finish, 400);
  }

  function navigate(url, target) {
    if (!url) return;
    if (target === '_blank') window.open(url, '_blank', 'noopener,noreferrer');
    else window.location.href = url;
  }

  // ================= 公共 API =================

  window.showHmModal = function (options) {
    return openModal(options);
  };

  window.hmAlert = function (desc, title, options) {
    options = options || {};
    var tone = options.tone || 'primary';
    return openModal({
      title: title || tr('tip'),
      desc: desc == null ? '' : String(desc),
      tone: tone,
      actions: [{
        text: options.okText || tr('gotIt'),
        value: true,
        type: options.okType || tone
      }]
    });
  };

  // 第三参数兼容旧写法：true/false 视为 isDanger，对象则按新配置解析
  window.hmConfirm = function (desc, title, options) {
    var legacyDanger = options === true;
    var opts = (options && typeof options === 'object') ? options : {};

    var type = opts.type || opts.okType ||
      (legacyDanger || opts.isDanger ? 'danger' : (opts.tone || 'primary'));
    var danger = type === 'danger';
    var reverse = opts.reverseButtons === true || danger;

    var pair = pairLabels(opts.okText || (danger ? tr('confirmExec') : tr('ok')), opts.cancelText);
    var actions = [
      { text: pair.cancelText, value: false, type: 'cancel' },
      { text: pair.okText, value: true, type: type }
    ];
    if (reverse) actions.reverse();

    return openModal({
      title: title || opts.title || (danger ? tr('dangerTitle') : tr('cautionTitle')),
      desc: desc == null ? '' : String(desc),
      tone: opts.tone || type,
      actions: actions
    });
  };

  window.hmUi = {
    alert: window.hmAlert,
    confirm: window.hmConfirm,
    show: window.showHmModal
  };

  // ================= 接管 data-confirm =================
  // 用 document 级事件委托：SSE 静默刷新 / 动态插入的表单同样生效。

  function confirmTargetOf(form, submitter) {
    // 按钮级 data-confirm 优先（如「删除背景」按钮 = submit + formaction）
    if (submitter && submitter.getAttribute && submitter.getAttribute('data-confirm')) {
      return submitter;
    }
    if (form && form.getAttribute && form.getAttribute('data-confirm')) return form;
    return null;
  }

  function confirmOptionsFor(el, msg) {
    var type = el.getAttribute('data-confirm-type');
    if (!type) {
      if (DANGER_RE.test(msg)) type = 'danger';
      else if (CAUTION_RE.test(msg)) type = 'caution';
      else type = 'primary';
    }

    var title = el.getAttribute('data-confirm-title') ||
      (type === 'danger' ? tr('dangerTitle') : (type === 'caution' ? tr('cautionTitle') : tr('tip')));
    var pair = pairLabels(
      el.getAttribute('data-confirm-ok') || (type === 'danger' ? tr('confirmExec') : tr('ok')),
      el.getAttribute('data-confirm-cancel')
    );
    var okText = pair.okText;
    var cancelText = pair.cancelText;

    // 危险操作反转按钮：左「确认（红）」右「取消」。
    // 配合 pickFocusTarget（聚焦最后一个按钮），Enter 默认落在取消上。
    var dangerButtons = [
      { text: okText, value: true, type: 'danger' },
      { text: cancelText, value: false, type: 'cancel' }
    ];
    var normalButtons = [
      { text: cancelText, value: false, type: 'cancel' },
      { text: okText, value: true, type: type }
    ];

    return {
      title: title,
      desc: msg,
      tone: type === 'danger' ? 'caution' : (type === 'caution' ? 'caution' : 'primary'),
      reverseButtons: type === 'danger',
      actions: type === 'danger' ? dangerButtons : normalButtons
    };
  }

  // 提交表单：必须保留 submitter 上的 formaction / formmethod / formtarget
  // （站点设置页「删除背景」按钮就是 submit + formaction，用 form.submit() 会丢失目标地址）
  function submitForm(form, submitter) {
    if (typeof form.requestSubmit === 'function') {
      form.requestSubmit(submitter || undefined);
      return;
    }

    var attrs = ['action', 'method', 'target'];
    var patched = [];
    if (submitter) {
      var map = { action: 'formaction', method: 'formmethod', target: 'formtarget' };
      attrs.forEach(function (name) {
        var val = submitter.getAttribute(map[name]);
        if (val) {
          patched.push([name, form.getAttribute(name)]);
          form.setAttribute(name, val);
        }
      });
    }

    form.submit();

    patched.forEach(function (pair) {
      if (pair[1] === null) form.removeAttribute(pair[0]);
      else form.setAttribute(pair[0], pair[1]);
    });
  }

  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || form.nodeName !== 'FORM') return;
    if (e.defaultPrevented) return;
    if (form.dataset.hmConfirmed === '1') return;

    var submitter = e.submitter || null;
    var holder = confirmTargetOf(form, submitter);
    if (!holder) return;

    var msg = holder.getAttribute('data-confirm') || '';
    if (!msg) return;

    e.preventDefault();

    var opts = confirmOptionsFor(holder, msg);

    window.showHmModal(opts).then(function (result) {
      if (!result) return;

      form.dataset.hmConfirmed = '1';
      try {
        submitForm(form, submitter);
      } finally {
        // requestSubmit 会同步派发 submit 事件，事件结束后即可清除放行标记
        setTimeout(function () { delete form.dataset.hmConfirmed; }, 0);
      }
    });
  });

  // ================= 接管链接：data-confirm / 外链提示 =================

  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

    var target = e.target;
    if (!target || target.nodeType !== 1 || typeof target.closest !== 'function') return;

    var a = target.closest('a[href]');
    if (!a) return;
    if (a.hasAttribute('download') || a.hasAttribute('data-hm-allow')) return;

    var href = a.getAttribute('href') || '';
    if (!href || href.charAt(0) === '#' || /^(javascript|mailto|tel):/i.test(href)) return;

    // 1) 带 data-confirm 的链接：先确认再跳转
    var confirmMsg = a.getAttribute('data-confirm');
    if (confirmMsg) {
      e.preventDefault();
      window.showHmModal(confirmOptionsFor(a, confirmMsg)).then(function (ok) {
        if (ok) navigate(a.href, a.getAttribute('target'));
      });
      return;
    }

    // 2) 外链拦截
    if (!INTERCEPT_EXTERNAL) return;
    if (!/^(https?:)?\/\//i.test(href)) return;          // 站内相对路径直接放行
    if (window.location.protocol === 'file:') return;    // 本地双击打开不拦截

    var url;
    try {
      url = new URL(a.href, window.location.href);
    } catch (err) {
      return;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
    if (url.hostname === window.location.hostname) return;
    if (isSafeUrl(url)) return;

    try {
      if (sessionStorage.getItem(BYPASS_KEY + url.hostname)) return;
    } catch (err) { /* 隐私模式禁用 storage 时忽略 */ }

    e.preventDefault();
    a.setAttribute('rel', 'noopener noreferrer');

    var targetAttr = a.getAttribute('target');
    window.showHmModal({
      title: tr('leaveTitle'),
      desc: tr('leaveDesc'),
      url: url.href,
      note: DISCLAIMER,
      noteType: 'danger',
      tone: 'primary',
      actions: [
        { text: tr('stay'), value: false, type: 'cancel' },
        { text: tr('proceed'), value: true, type: 'primary' }
      ]
    }).then(function (ok) {
      if (!ok) return;
      try { sessionStorage.setItem(BYPASS_KEY + url.hostname, '1'); } catch (err) {}
      navigate(url.href, targetAttr);
    });
  });

  // ================= 统一消费后端 msg / err 提示 =================
  // 后端仍以 redirect + ?msg= / ?err= 的形式传话；这里弹出一次后把参数从地址栏抹掉，
  // 避免用户刷新页面时重复弹窗。

  function drainFlash() {
    var url;
    try {
      url = new URL(window.location.href);
    } catch (err) {
      return;
    }

    var msg = url.searchParams.get('msg');
    var err = url.searchParams.get('err');
    if (!msg && !err) return;

    url.searchParams.delete('msg');
    url.searchParams.delete('err');
    var clean = url.pathname + (url.search || '') + url.hash;
    try { window.history.replaceState(null, '', clean); } catch (e) { /* 忽略 */ }

    // 轻量反馈优先 toast.js（首页设置 / 站点设置 / 用户管理等统一走 toast），
    // toast.js 未加载时再回退到模态框，避免页面无任何反馈。
    if (typeof window.showToast === 'function') {
      // ===== 此处已处理 Top Layer：dialog 打开时 toast 自动搬进 dialog =====
      installToastBridge();
      if (err) window.showToast(tr('err'), err, 'error');
      else window.showToast(tr('tip'), msg, 'success');
      return;
    }

    if (err) {
      window.showHmModal({
        title: tr('opFailed'),
        desc: err,
        tone: 'danger',
        actions: [{ text: tr('gotIt'), value: true, type: 'danger' }]
      });
    } else {
      window.showHmModal({
        title: tr('opDone'),
        desc: msg,
        tone: 'success',
        actions: [{ text: tr('fine'), value: true, type: 'success' }]
      });
    }
  }

  // ================= 原生 alert 接管 =================
  if (!CONFIG.noAlertOverride) {
    window.alert = function (msg) {
      return window.hmAlert(msg == null ? '' : String(msg));
    };
  }

  ready(function () {
    installToastBridge();
    setTimeout(drainFlash, 0);
  });
})();
