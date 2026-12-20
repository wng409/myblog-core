// ==================== 视口感知弹层定位（主题菜单等弹层共用） ====================
// 目标：菜单不再写死靠左/靠右/向上，而是在打开时根据锚点、菜单尺寸、视口和固定遮挡区
// 自动选择可见面积最大的落点；滚动/缩放时用 requestAnimationFrame 重算，不做长延时。
(function () {
  'use strict';

  var MARGIN = 12;
  var GAP = 8;
  // 弹层 portal 到 body 后与全屏层同级比较 z-index：需压过 header(10000) 与
  // 移动端全屏菜单(10001)，同时低于 toast(99999) 与全屏遮罩层。
  var Z_INDEX = 10002;
  // 触点锚点允许菜单边缘越过触点的像素，实现「从触点出现 / 覆盖一点点触点」。
  var TOUCH_OVERLAP = 6;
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
    return {
      width: Math.max(0, r ? r.width : num(el && el.offsetWidth, 0)),
      height: Math.max(0, r ? r.height : num(el && el.offsetHeight, 0))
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

  // 固定方向优先列表：默认右对齐，仅当被遮挡/越界才依次翻到左侧、上方。
  // 触点模式默认在触点下方居中，遮挡则翻到上方，再退到左右。
  var DEFAULT_ORDER = ['bottom-end', 'bottom-start', 'top-end', 'top-start'];
  var POINT_ORDER = ['center-bottom', 'center-top', 'bottom-start', 'bottom-end',
    'top-start', 'top-end'];

  function isBlocked(raw, viewport, margin, obstacles) {
    if (outOfViewport(raw, viewport, margin) > 0) return true;
    for (var i = 0; i < obstacles.length; i++) {
      if (overlapArea(raw, obstacles[i]) > 0) return true;
    }
    return false;
  }

  /**
   * 纯计算：默认固定在锚点右下方（触点模式为触点下方居中），不逐帧比较所有方向；
   * 只有该位置越界或与固定遮挡区重叠时，才按固定顺序换到反方向。
   */
  function compute(anchorRect, menuSize, viewport, options) {
    options = options || {};
    var margin = num(options.margin, MARGIN);
    var gap = num(options.gap, GAP);
    var obstacles = Array.isArray(options.obstacles) ? options.obstacles : [];
    var point = options.point;
    var hasPoint = point && typeof point.x === 'number' && typeof point.y === 'number' &&
      isFinite(point.x) && isFinite(point.y);
    if (hasPoint) {
      // 触点当作 0×0 锚点；负 gap 让菜单边缘越过触点一点点，从触点向外展开。
      anchorRect = { left: point.x, top: point.y, right: point.x, bottom: point.y, width: 0, height: 0 };
      gap = -num(options.overlap, TOUCH_OVERLAP);
    }
    var size = {
      width: Math.max(0, num(menuSize && menuSize.width, 0)),
      height: Math.max(0, num(menuSize && menuSize.height, 0))
    };
    var order = hasPoint ? POINT_ORDER : DEFAULT_ORDER;
    var anchor = anchorRect || {};

    // 取第一个未被遮挡的候选；全被遮挡时用第一个候选并钳制进视口。
    var kind = order[0];
    var chosen = null;
    for (var i = 0; i < order.length; i++) {
      var raw = candidateRect(order[i], anchor, size, gap);
      kind = order[i];
      chosen = raw;
      if (!isBlocked(raw, viewport, margin, obstacles)) break;
    }

    var fitted = fitRect(chosen, viewport, margin, size);
    var obstacleArea = 0;
    obstacles.forEach(function (o) { obstacleArea += overlapArea(fitted, o); });
    return {
      side: chosen.side,
      align: chosen.align,
      placement: kind,
      left: fitted.left,
      top: fitted.top,
      width: fitted.width,
      height: fitted.height,
      clipped: outOfViewport(fitted, viewport, margin),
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
    // 先读后写：避免写 style 再读 getBoundingClientRect 造成强制同步布局。
    var rawSize = sizeOf(panel);
    var capW = Math.max(0, viewport.width - margin * 2);
    var capH = Math.max(0, viewport.height - margin * 2);
    var size = { width: Math.min(rawSize.width, capW), height: Math.min(rawSize.height, capH) };
    var anchorRect = rectOf(entry.anchor);
    if (!anchorRect || (anchorRect.width === 0 && anchorRect.height === 0)) {
      anchorRect = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
    }
    var result = compute(anchorRect, size, viewport, {
      margin: margin,
      gap: num(options.gap, GAP),
      point: options.point,
      overlap: options.overlap,
      obstacles: obstacleRects(win, options.obstacles, entry.anchor)
    });
    if (!result) return;

    var maxW = Math.max(0, viewport.width - margin * 2);
    var maxH = Math.max(0, viewport.height - margin * 2);
    setStyle(panel, 'position', 'fixed');
    setStyle(panel, 'left', result.left + 'px');
    setStyle(panel, 'top', result.top + 'px');
    setStyle(panel, 'right', 'auto');
    setStyle(panel, 'bottom', 'auto');
    setStyle(panel, 'transform', 'none');
    setStyle(panel, 'margin', '0');
    setStyle(panel, 'maxWidth', maxW + 'px');
    setStyle(panel, 'minWidth', '0');
    setStyle(panel, 'zIndex', String(num(options.zIndex, Z_INDEX)));
    if (rawSize.height > maxH) {
      setStyle(panel, 'maxHeight', maxH + 'px');
      setStyle(panel, 'overflowY', 'auto');
    } else {
      setStyle(panel, 'maxHeight', '');
      setStyle(panel, 'overflowY', '');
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
      usedPoint: !!(options.point && typeof options.point.x === 'number' && typeof options.point.y === 'number'),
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
        // 锚点与视口都未变化时跳过重算，避免滚动期间每帧写样式导致掉帧。
        var key = [r && r.left, r && r.top, r && r.right, r && r.bottom, vp.width, vp.height].join(',');
        if (key === entry.lastKey) return;
        entry.lastKey = key;
        // 触点定位只在打开的那一刻生效；之后的重算回到锚点矩形跟随。
        if (entry.usedPoint) {
          entry.usedPoint = false;
          entry.options = Object.assign({}, options, { point: null });
        }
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

    return function () { close(panel, { restore: options.restore !== false }); };
  }

  /**
   * 从事件提取触点坐标；仅在移动端/粗指针或触摸事件下返回。
   * 键盘触发的 click（0,0）与鼠标点击返回 null，桌面端保持锚点矩形定位。
   */
  function pointFromEvent(e, win) {
    win = win || window;
    if (!e) return null;
    var t = (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0]);
    var coarse = !!(win.matchMedia && win.matchMedia('(pointer: coarse)').matches);
    var touchLike = coarse || e.pointerType === 'touch' || e.pointerType === 'pen' || !!t;
    if (!touchLike) return null;
    var x = t ? t.clientX : e.clientX;
    var y = t ? t.clientY : e.clientY;
    if (typeof x !== 'number' || typeof y !== 'number' || !isFinite(x) || !isFinite(y)) return null;
    if (x === 0 && y === 0) return null;
    return { x: x, y: y };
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
