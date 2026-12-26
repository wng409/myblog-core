// ==================== 视口感知弹层定位（主题菜单 / 评论管理菜单共用） ====================
// 桌面端按锚点控件方向回退；移动端脱离触控点，仅对锚点控件做简单左/右判断，
// 默认侧无遮挡且越界则落在默认侧，否则换另一侧并保证在视口无裁切安全区内。
(function () {
  'use strict';

  var MARGIN = 12;
  var GAP = 8;
  // 弹层 portal 到 body 后与全屏层同级比较 z-index：需压过 header(10000) 与
  // 移动端全屏菜单(10001)，同时低于 toast(99999) 与微信遮罩(999999)。
  var Z_INDEX = 10002;
  var registry = [];

  function num(value, fallback) {
    return typeof value === 'number' && isFinite(value) ? value : fallback;
  }

  function rectOf(el) {
    if (!el || typeof el.getBoundingClientRect !== 'function') return null;
    var r = el.getBoundingClientRect();
    var left = num(r.left, 0);
    var top = num(r.top, 0);
    var right = num(r.right, left);
    var bottom = num(r.bottom, top);
    return {
      left: left,
      top: top,
      right: right,
      bottom: bottom,
      width: num(r.width, right - left),
      height: num(r.height, bottom - top)
    };
  }

  function sizeOf(el) {
    var r = rectOf(el);
    // 优先取不受 CSS transform: scale 影响的布局尺寸，避免打开缩放动画期间把菜单量小、导致定位后超出屏幕
    var ow = num(el && el.offsetWidth, 0);
    var oh = num(el && el.offsetHeight, 0);
    return {
      width: ow > 0 ? ow : Math.max(0, r ? r.width : 0),
      height: oh > 0 ? oh : Math.max(0, r ? r.height : 0)
    };
  }

  function clamp(value, min, max) {
    if (max < min) return min;
    return Math.max(min, Math.min(max, value));
  }

  function overlapArea(a, b) {
    if (!a || !b) return 0;
    var w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    var h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return w > 0 && h > 0 ? w * h : 0;
  }

  function viewportOf(win) {
    var w = num(win.innerWidth, 0) || num(win.document.documentElement.clientWidth, 0);
    var h = num(win.innerHeight, 0) || num(win.document.documentElement.clientHeight, 0);
    return { width: Math.max(0, w), height: Math.max(0, h) };
  }

  // 生成某个固定方向的候选矩形。只有上下 + 居中六种，配合固定顺序使用。
  function candidateRect(kind, anchor, size, gap) {
    var w = num(size.width, 0);
    var h = num(size.height, 0);
    var l = num(anchor.left, 0);
    var t = num(anchor.top, 0);
    var r = num(anchor.right, l + num(anchor.width, 0));
    var b = num(anchor.bottom, t + num(anchor.height, 0));
    var cx = l + (r - l) / 2;

    switch (kind) {
      case 'right': return { left: r + gap, top: t, right: r + gap + w, bottom: t + h, side: 'right', align: 'start' };
      case 'left': return { left: l - gap - w, top: t, right: l - gap, bottom: t + h, side: 'left', align: 'end' };
      case 'bottom-start': return { left: l, top: b + gap, right: l + w, bottom: b + gap + h, side: 'bottom', align: 'start' };
      case 'bottom-end': return { left: r - w, top: b + gap, right: r, bottom: b + gap + h, side: 'bottom', align: 'end' };
      case 'top-start': return { left: l, top: t - gap - h, right: l + w, bottom: t - gap, side: 'top', align: 'start' };
      case 'top-end': return { left: r - w, top: t - gap - h, right: r, bottom: t - gap, side: 'top', align: 'end' };
      case 'center-top': return { left: cx - w / 2, top: t - gap - h, right: cx + w / 2, bottom: t - gap, side: 'top', align: 'center' };
      case 'center-bottom': return { left: cx - w / 2, top: b + gap, right: cx + w / 2, bottom: b + gap + h, side: 'bottom', align: 'center' };
      default: return { left: r - w, top: b + gap, right: r, bottom: b + gap + h, side: 'bottom', align: 'end' };
    }
  }

  function outOfViewport(rect, viewport, margin) {
    var l = Math.max(0, margin - rect.left);
    var t = Math.max(0, margin - rect.top);
    var r = Math.max(0, rect.right - (viewport.width - margin));
    var b = Math.max(0, rect.bottom - (viewport.height - margin));
    return l + t + r + b;
  }

  function fitRect(raw, viewport, margin, size) {
    var w = Math.min(num(size.width, raw.right - raw.left), Math.max(0, viewport.width - margin * 2));
    var h = Math.min(num(size.height, raw.bottom - raw.top), Math.max(0, viewport.height - margin * 2));
    var left = clamp(raw.left, margin, Math.max(margin, viewport.width - margin - w));
    var top = clamp(raw.top, margin, Math.max(margin, viewport.height - margin - h));
    return { left: left, top: top, right: left + w, bottom: top + h, width: w, height: h };
  }

  // 桌面锚点模式固定方向优先列表：默认右对齐，仅当被遮挡/越界才依次翻到左侧、上方（不再使用触点候选）
  var DEFAULT_ORDER = ['bottom-end', 'bottom-start', 'top-end', 'top-start'];

  function isMobileLike(win, options) {
    if (options && typeof options.mobile === 'boolean') return options.mobile;
    var coarse = !!(win && win.matchMedia && win.matchMedia('(pointer: coarse)').matches);
    return coarse || (win ? viewportOf(win).width <= 768 : false);
  }

  function isBlocked(raw, viewport, margin, obstacles) {
    if (outOfViewport(raw, viewport, margin) > 0) return true;
    for (var i = 0; i < obstacles.length; i++) {
      if (overlapArea(raw, obstacles[i]) > 0) return true;
    }
    return false;
  }

  // 计算锚点控件上方固定条（header）与下方固定条（底部评论栏）之间的安全纵向区间，避免菜单落入遮挡区
  function safeVerticalBand(viewport, margin, obstacles, anchor, h) {
    var top = margin;
    var bottom = Math.max(margin, viewport.height - margin);
    var aTop = num(anchor.top, 0);
    var aBottom = num(anchor.bottom, aTop);
    obstacles.forEach(function (o) {
      if (!o || o.width === 0 || o.height === 0) return;
      if (o.bottom <= aTop + 1) top = Math.max(top, o.bottom + 4);
      else if (o.top >= aBottom - 1) bottom = Math.min(bottom, o.top - 4);
    });
    if (bottom - top < h) {
      return { minTop: margin, maxBottom: Math.max(margin, viewport.height - margin) };
    }
    return { minTop: top, maxBottom: bottom };
  }

  /**
   * 纯计算：
   * - options.mobile === true（移动端）：忽略 options.point 触控点，仅对锚点控件做左/右判断。
   *   默认侧取 options.side（控件默认位置，不传默认 right）：该侧无遮挡且不越界则在默认侧出现，
   *   否则换到另一侧；两侧均受阻时钳制进视口无裁切安全区。
   * - 非移动端（桌面鼠标）：保持原锚点矩形方向规则（默认右下，被遮挡再依次换方向）。
   */
  function compute(anchorRect, menuSize, viewport, options) {
    options = options || {};
    var margin = num(options.margin, MARGIN);
    var gap = num(options.gap, GAP);
    var obstacles = Array.isArray(options.obstacles) ? options.obstacles : [];
    var size = {
      width: Math.max(0, num(menuSize && menuSize.width, 0)),
      height: Math.max(0, num(menuSize && menuSize.height, 0))
    };
    var anchor = anchorRect || {};

    if (options.mobile === true) {
      var preferred = options.side === 'left' ? 'left' : 'right';
      var sideOrder = preferred === 'left' ? ['left', 'right'] : ['right', 'left'];
      var band = safeVerticalBand(viewport, margin, obstacles, anchor, size.height);
      var alignInBand = function (raw) {
        var maxTop = Math.max(band.minTop, band.maxBottom - size.height);
        var top = clamp(raw.top, band.minTop, maxTop);
        return { left: raw.left, top: top, right: raw.right, bottom: top + size.height, side: raw.side, align: raw.align };
      };

      var chosenRaw = null;
      var kind = sideOrder[0];
      for (var i = 0; i < sideOrder.length; i++) {
        var cand = alignInBand(candidateRect(sideOrder[i], anchor, size, gap));
        if (!isBlocked(cand, viewport, margin, obstacles)) {
          chosenRaw = cand;
          kind = sideOrder[i];
          break;
        }
      }
      if (!chosenRaw) {
        var bestScore = Infinity;
        sideOrder.forEach(function (k) {
          var c = alignInBand(candidateRect(k, anchor, size, gap));
          var area = 0;
          obstacles.forEach(function (o) { area += overlapArea(c, o); });
          var score = area + outOfViewport(c, viewport, margin) * 1000;
          if (score < bestScore) { bestScore = score; chosenRaw = c; kind = k; }
        });
      }

      var w = Math.min(size.width, Math.max(0, viewport.width - margin * 2));
      var left = clamp(chosenRaw.left, margin, Math.max(margin, viewport.width - margin - w));
      var fitted = {
        left: left, top: chosenRaw.top, width: w, height: size.height,
        right: left + w, bottom: chosenRaw.top + size.height
      };
      var sideObstacleArea = 0;
      obstacles.forEach(function (o) { sideObstacleArea += overlapArea(fitted, o); });
      return {
        side: chosenRaw.side,
        align: chosenRaw.align,
        placement: kind,
        left: fitted.left,
        top: fitted.top,
        width: fitted.width,
        height: fitted.height,
        clipped: outOfViewport(fitted, viewport, margin),
        obstacleArea: sideObstacleArea
      };
    }

    // 桌面鼠标：始终锚定控件矩形，不使用触控点
    var order = DEFAULT_ORDER;
    var kind = order[0];
    var chosen = null;
    for (var j = 0; j < order.length; j++) {
      var raw = candidateRect(order[j], anchor, size, gap);
      kind = order[j];
      chosen = raw;
      if (!isBlocked(raw, viewport, margin, obstacles)) break;
    }

    var fittedDesktop = fitRect(chosen, viewport, margin, size);
    var obstacleArea = 0;
    obstacles.forEach(function (o) { obstacleArea += overlapArea(fittedDesktop, o); });
    return {
      side: chosen.side,
      align: chosen.align,
      placement: kind,
      left: fittedDesktop.left,
      top: fittedDesktop.top,
      width: fittedDesktop.width,
      height: fittedDesktop.height,
      clipped: outOfViewport(fittedDesktop, viewport, margin),
      obstacleArea: obstacleArea
    };
  }

  function entryOf(panel) {
    for (var i = 0; i < registry.length; i++) {
      if (registry[i].panel === panel) return registry[i];
    }
    return null;
  }

  function raf(win, fn) {
    if (win.requestAnimationFrame) return win.requestAnimationFrame(fn);
    return win.setTimeout(fn, 16);
  }

  function cancelRaf(win, id) {
    if (!id) return;
    if (win.cancelAnimationFrame) win.cancelAnimationFrame(id);
    else win.clearTimeout(id);
  }

  function obstacleRects(win, selectors, anchor) {
    if (!Array.isArray(selectors)) return [];
    var list = [];
    selectors.forEach(function (selector) {
      var nodes = typeof selector === 'string' ? win.document.querySelectorAll(selector) : [selector];
      Array.prototype.forEach.call(nodes, function (node) {
        // 锚点所在容器不算遮挡物（例如顶部导航里的主题按钮）。
        if (anchor && node.contains && node.contains(anchor)) return;
        var r = rectOf(node);
        if (r && r.width > 0 && r.height > 0) list.push(r);
      });
    });
    return list;
  }

  // 只在值变化时写入，避免滚动重算每帧都让样式表失效/触发过渡。
  function setStyle(panel, prop, value) {
    if (panel.style[prop] !== value) panel.style[prop] = value;
  }

  function place(entry) {
    var win = entry.win;
    var panel = entry.panel;
    var options = entry.options;
    var margin = num(options.margin, MARGIN);
    var viewport = viewportOf(win);
    var maxW = Math.max(0, viewport.width - margin * 2);
    var maxH = Math.max(0, viewport.height - margin * 2);

    // 1) 先写入定位中性基础样式，让面板进入与最终完全一致的 fixed 布局状态后再量尺寸。
    //    否则 append 到 body 后仍带原容器的 absolute/right/top/width 规则，会量出错误的临时宽高。
    setStyle(panel, 'position', 'fixed');
    setStyle(panel, 'left', '0px');
    setStyle(panel, 'top', '0px');
    setStyle(panel, 'right', 'auto');
    setStyle(panel, 'bottom', 'auto');
    setStyle(panel, 'transform', 'none');
    setStyle(panel, 'margin', '0');
    setStyle(panel, 'maxWidth', maxW + 'px');
    setStyle(panel, 'maxHeight', '');
    setStyle(panel, 'overflowY', '');
    setStyle(panel, 'zIndex', String(num(options.zIndex, Z_INDEX)));

    // 2) 测量稳定后的布局尺寸（sizeOf 用 offsetWidth/offsetHeight，不受 scale 动画影响），保留菜单原有 min-width。
    var rawSize = sizeOf(panel);
    var size = { width: Math.min(rawSize.width, maxW), height: Math.min(rawSize.height, maxH) };
    if (rawSize.height > maxH) {
      setStyle(panel, 'maxHeight', maxH + 'px');
      setStyle(panel, 'overflowY', 'auto');
    }

    var anchorRect = rectOf(entry.anchor);
    if (!anchorRect || (anchorRect.width === 0 && anchorRect.height === 0)) {
      anchorRect = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
    }
    var mobile = isMobileLike(win, options);
    var computeOptions = {
      mobile: mobile,
      side: options.side,           // 控件默认位置对应的首选侧（不传默认右侧）
      margin: margin,
      gap: num(options.gap, GAP),
      point: mobile ? null : options.point,
      overlap: options.overlap,
      obstacles: obstacleRects(win, options.obstacles, entry.anchor)
    };
    var result = compute(anchorRect, size, viewport, computeOptions);
    if (!result) return;

    // 3) 写最终坐标，并复测一次真实布局尺寸：若与计算时有偏差则按真实尺寸再收敛一次，确保不被视口裁切
    setStyle(panel, 'left', result.left + 'px');
    setStyle(panel, 'top', result.top + 'px');
    var settledRaw = sizeOf(panel);
    if (Math.abs(settledRaw.width - size.width) > 0.5 || Math.abs(settledRaw.height - size.height) > 0.5) {
      size = { width: Math.min(settledRaw.width, maxW), height: Math.min(settledRaw.height, maxH) };
      result = compute(anchorRect, size, viewport, computeOptions);
      setStyle(panel, 'left', result.left + 'px');
      setStyle(panel, 'top', result.top + 'px');
    }
    if (panel.getAttribute('data-placement') !== result.placement) {
      panel.setAttribute('data-placement', result.placement);
    }
    return result;
  }

  function close(panel, options) {
    var entry = entryOf(panel);
    if (!entry) return false;
    var win = entry.win;
    if (entry.raf) cancelRaf(win, entry.raf);
    win.removeEventListener('resize', entry.onResize);
    win.removeEventListener('orientationchange', entry.onResize);
    entry.doc.removeEventListener('scroll', entry.onScroll, true);
    if (win.visualViewport && entry.onVisual) {
      win.visualViewport.removeEventListener('resize', entry.onVisual);
    }
    if (entry.ro && typeof entry.ro.disconnect === 'function') entry.ro.disconnect();
    registry.splice(registry.indexOf(entry), 1);

    panel.classList.remove('hm-popover');
    if (entry.openClass) panel.classList.remove(entry.openClass);
    panel.removeAttribute('data-placement');
    panel.style.cssText = entry.styleText;
    var restore = options && typeof options.restore === 'boolean'
      ? options.restore
      : entry.options.restore !== false;
    if (restore && entry.originalParent) {
      if (entry.nextSibling && entry.nextSibling.parentNode === entry.originalParent) {
        entry.originalParent.insertBefore(panel, entry.nextSibling);
      } else {
        entry.originalParent.appendChild(panel);
      }
    } else if (!restore && panel.parentNode) {
      panel.parentNode.removeChild(panel);
    }
    return true;
  }

  function closeByAnchor(anchor, options) {
    var found = null;
    registry.forEach(function (entry) { if (entry.anchor === anchor) found = entry; });
    if (!found) return false;
    var passed = options || {};
    if (typeof passed.restore !== 'boolean') passed.restore = found.options.restore !== false;
    return close(found.panel, passed);
  }

  function closeAll(options) {
    registry.slice().forEach(function (entry) {
      if (options && options.except === entry.panel) return;
      var passed = {};
      if (options) {
        Object.keys(options).forEach(function (key) { passed[key] = options[key]; });
      }
      if (typeof passed.restore !== 'boolean') passed.restore = entry.options.restore !== false;
      close(entry.panel, passed);
    });
  }

  /**
   * 打开并托管一个弹层：移到 body 顶层，避免祖先 overflow/transform 裁切。
   * 返回关闭函数；调用方销毁动态创建的菜单时应传 restore:false。
   */
  function open(panel, anchor, options) {
    if (!panel || !anchor) return null;
    options = options || {};
    var win = options.window || window;
    var doc = win.document;
    closeAll({ except: panel });

    var entry = {
      panel: panel,
      anchor: anchor,
      win: win,
      doc: doc,
      options: options,
      openClass: options.openClass || '',
      originalParent: panel.parentNode,
      nextSibling: panel.nextSibling,
      styleText: panel.getAttribute('style') || '',
      lastKey: '',
      raf: 0
    };

    panel.classList.add('hm-popover');
    if (entry.openClass) panel.classList.add(entry.openClass);
    doc.body.appendChild(panel);
    registry.push(entry);
    place(entry);
    var vp0 = viewportOf(win);
    var a0 = rectOf(anchor);
    entry.lastKey = [a0 && a0.left, a0 && a0.top, a0 && a0.right, a0 && a0.bottom,
      vp0.width, vp0.height].join(',');

    var schedule = function () {
      if (entry.raf) return;
      entry.raf = raf(win, function () {
        entry.raf = 0;
        if (!doc.body.contains(panel)) { close(panel, { restore: false }); return; }
        var vp = viewportOf(win);
        var r = rectOf(anchor);
        if (r && (r.right < 0 || r.bottom < 0 || r.left > vp.width || r.top > vp.height)) {
          // 锚点滚出视口：按调用方的 restore 语义关闭（默认还原到原父节点，
          // restore:false 时由 close 内部直接移除），不再二次 removeChild。
          close(panel, { restore: options.restore !== false });
          return;
        }
        // 锚点与视口都未变化且弹层自身尺寸也未变化时跳过重算；尺寸异步变化（字体换入等）强制重算
        var key = [r && r.left, r && r.top, r && r.right, r && r.bottom, vp.width, vp.height].join(',');
        var panelChanged = entry.forceResize;
        entry.forceResize = false;
        if (!panelChanged && key === entry.lastKey) return;
        entry.lastKey = key;
        // 始终跟随锚点控件矩形重算（移动端左右规则同样基于控件位置，不再回到触点）
        place(entry);
      });
    };
    entry.onResize = schedule;
    entry.onScroll = schedule;
    entry.onVisual = schedule;
    win.addEventListener('resize', schedule);
    win.addEventListener('orientationchange', schedule);
    doc.addEventListener('scroll', schedule, true);
    if (win.visualViewport && win.visualViewport.addEventListener) {
      win.visualViewport.addEventListener('resize', schedule);
    }
    // 监听弹层自身尺寸变化（如 webfont 换入导致高度改变）：一旦高度变了立即按新尺寸重算安全落点
    if (typeof win.ResizeObserver === 'function') {
      entry.ro = new win.ResizeObserver(function () {
        if (!doc.body.contains(panel)) return;
        entry.forceResize = true;
        schedule();
      });
      entry.ro.observe(panel);
    }

    return function () { close(panel, { restore: options.restore !== false }); };
  }

  /**
   * 兼容保留的旧接口：移动端弹层已改为按锚点控件做左右定位，不再基于触控点，
   * 因此统一返回 null，避免旧调用方把触点坐标再传给定位器。
   */
  function pointFromEvent() {
    return null;
  }

  window.HmPopover = {
    compute: compute,
    place: place,
    open: open,
    close: close,
    closeByAnchor: closeByAnchor,
    closeAll: closeAll,
    pointFromEvent: pointFromEvent
  };
})();
