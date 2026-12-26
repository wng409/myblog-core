// 文章编辑器：图片上传 / 折叠面板 / Tagify 标签 / EasyMDE
async function uploadEditorImage(file) {
  const fd = new FormData();
  fd.append('image', file);
  const csrf = document.body.dataset.csrf ||
               (document.querySelector('input[name="_csrf"]') || {}).value || '';
  fd.append('_csrf', csrf);

  const res = await fetch('/admin/upload/image', {
    method: 'POST',
    headers: { 'X-CSRF-Token': csrf },
    body: fd
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const data = await res.json();
  if (!data.url) throw new Error(data.error || 'Malformed server response');
  return data.url;
}

document.addEventListener('DOMContentLoaded', function () {
  initFoldables();
  initTagify();
  initEasyMDE();
});

function initFoldables() {
  const slugToggle = document.getElementById('slugToggle');
  const slugWrapper = document.getElementById('slugWrapper');
  if (slugToggle && slugWrapper) {
    slugToggle.addEventListener('click', function () {
      slugWrapper.classList.toggle('show');
      if (slugWrapper.classList.contains('show')) {
        const input = slugWrapper.querySelector('input');
        if (input) input.focus();
      }
    });
  }

  const biliToggle = document.getElementById('biliToggle');
  const biliContent = document.getElementById('biliContent');
  if (biliToggle && biliContent) {
    const flip = function () {
      biliToggle.classList.toggle('active');
      biliContent.classList.toggle('show');
    };
    biliToggle.addEventListener('click', flip);
    biliToggle.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        flip();
      }
    });
  }
}

function initTagify() {
  const input = document.getElementById('tagInput');
  if (!input || typeof Tagify === 'undefined') return;

  let data = { postTags: [], allTags: [] };
  const dataEl = document.getElementById('tag-data');
  if (dataEl) {
    try {
      data = JSON.parse(dataEl.textContent);
    } catch (e) {
      console.error('[tagify] tag-data 解析失败', e);
    }
  }

  new Tagify(input, {
    whitelist: data.allTags || [],
    maxTags: 8,
    duplicates: false,
    trim: true,
    delimiters: /[,，、;；\s]+/,
    originalInputValueFormat: function (valuesArr) {
      return valuesArr.map(function (v) { return v.value; }).join(',');
    },
    dropdown: {
      maxItems: 20,
      classname: 'ed-tagify-suggest',
      enabled: 1,
      closeOnSelect: true
    }
  });
}

/**
 * 判断是否为移动端编辑环境（UA + 粗指针触摸设备）
 */
function isMobileEditorEnv() {
  var uaMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  var coarse = typeof window !== 'undefined' && typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  return !!(uaMobile || coarse);
}

function isEditorEnterEvent(e) {
  return !!e && (e.key === 'Enter' || e.code === 'Enter' || e.keyCode === 13);
}

/**
 * 编辑器回车与移动端键盘护栏（仅作用于 EasyMDE 内部，不影响表单其他字段）：
 * 1) 在 .CodeMirror 容器「冒泡阶段」监听 Enter：CodeMirror 在输入节点的 target 阶段先处理换行，
 *    这里只 stopPropagation，阻止外层/全局 keydown、keypress、keyup 把回车当成提交或快捷键。
 * 2) 绝不调用 preventDefault / return false，也绝不拦截 composition、beforeinput、input：
 *    中文输入法组合期间的 Enter（keyCode 229 / isComposing）原样交给 IME 选词，非组合期 Enter 原样换行。
 * 3) 显式设置 enterkeyhint="enter"，避免手机软键盘把回车显示成「完成/前往」而触发提交动作。
 */
function initEditorEnterGuard(easyMDE, textarea, opts) {
  opts = opts || {};
  var cm = easyMDE && easyMDE.codemirror;
  if (!cm || typeof cm.getWrapperElement !== 'function') return null;

  var wrapper = cm.getWrapperElement();
  var inputField = typeof cm.getInputField === 'function' ? cm.getInputField() : null;
  if (inputField && inputField.setAttribute) inputField.setAttribute('enterkeyhint', 'enter');
  if (textarea && textarea.setAttribute) textarea.setAttribute('enterkeyhint', 'enter');

  var composing = false;

  function stopOuterEnter(e) {
    if (!isEditorEnterEvent(e)) return;
    // 冒泡阶段调用：CodeMirror 自身的 keydown/keypress 处理器已经先执行过
    e.stopPropagation();
  }
  wrapper.addEventListener('keydown', stopOuterEnter, false);
  wrapper.addEventListener('keypress', stopOuterEnter, false);
  wrapper.addEventListener('keyup', stopOuterEnter, false);

  // 只被动记录合成状态，不阻止、不改写任何输入法事件
  wrapper.addEventListener('compositionstart', function () { composing = true; }, false);
  wrapper.addEventListener('compositionend', function () { composing = false; }, false);

  // 移动端软键盘弹起只压缩 visualViewport（Android resizes-visual），
  // 不清值、不 blur/refocus、不重置光标，只在光标被键盘或底部保存栏遮挡时最小幅度滚入可视区。
  if (opts.isMobile && !opts.locked && typeof window !== 'undefined' && window.visualViewport) {
    var vv = window.visualViewport;
    var pendingFrame = null;

    var keepCursorVisible = function () {
      pendingFrame = null;
      if (composing) return;
      if (typeof cm.hasFocus === 'function' && !cm.hasFocus()) return;
      if (typeof cm.getOption === 'function' && cm.getOption('fullScreen')) return;
      if (wrapper.classList && wrapper.classList.contains('CodeMirror-fullscreen')) return;
      if (typeof cm.cursorCoords !== 'function' || typeof cm.scrollIntoView !== 'function') return;

      var coords;
      try { coords = cm.cursorCoords(true, 'window'); } catch (err) { return; }
      if (!coords) return;

      var topEdge = vv.offsetTop + 16;
      var bottomEdge = vv.offsetTop + vv.height - 24;
      var actions = document.querySelector('.ed-actions');
      if (actions && typeof actions.getBoundingClientRect === 'function') {
        var ar = actions.getBoundingClientRect();
        if (ar.top > topEdge + 80 && ar.top < bottomEdge + 80) {
          bottomEdge = Math.min(bottomEdge, ar.top - 8);
        }
      }

      if (coords.bottom > bottomEdge || coords.top < topEdge) {
        try { cm.scrollIntoView(cm.getCursor(), 32); } catch (err) {}
        var wr = wrapper.getBoundingClientRect();
        var delta = 0;
        if (wr.top < topEdge) delta = Math.max(-120, wr.top - topEdge);
        else if (coords.bottom > bottomEdge) delta = Math.min(120, coords.bottom - bottomEdge);
        if (delta && typeof window.scrollBy === 'function') {
          try { window.scrollBy({ top: delta, left: 0, behavior: 'instant' }); }
          catch (err) { window.scrollBy(0, delta); }
        }
      }
    };

    vv.addEventListener('resize', function () {
      if (composing) return;
      if (typeof cm.hasFocus === 'function' && !cm.hasFocus()) return;
      if (pendingFrame !== null) return;
      if (typeof window.requestAnimationFrame === 'function') {
        pendingFrame = window.requestAnimationFrame(keepCursorVisible);
      } else {
        pendingFrame = setTimeout(keepCursorVisible, 60);
      }
    }, { passive: true });
  }

  return {
    wrapper: wrapper,
    isComposing: function () { return composing; }
  };
}

function initEasyMDE() {
  const textarea = document.getElementById('markdown-editor');
  if (!textarea || typeof EasyMDE === 'undefined') return;

  const form = textarea.closest('form');
  const isMobileEditor = isMobileEditorEnv();

  const easyMDE = new EasyMDE({
    element: textarea,
    // EasyMDE 默认在移动端改用 contenteditable，CM5 该模式对 <pre> 行内 <br>/IME 组合的 DOM 解析会丢换行；
    // 显式统一为 textarea 输入管线（桌面原本就是 textarea，桌面行为不变）。
    inputStyle: 'textarea',
    forceSync: true,                  // 内容变更即时同步回隐藏 textarea
    spellChecker: false,
    autoDownloadFontAwesome: false,
    // EasyMDE 只识别小写 autofocus；显式保持 false：移动端进页面不弹软键盘、不触发 visualViewport 滚动跳变
    autofocus: false,
    toolbar: [
      'bold', 'italic', 'heading', '|',
      'quote', 'code', 'unordered-list', 'ordered-list', '|',
      'link',
      {
        name: 'upload-local-image',
        action: function (editor) {
          const input = document.createElement('input');
          input.type = 'file';
          input.accept = 'image/jpeg,image/png,image/gif,image/webp';
          input.onchange = async () => {
            if (!input.files[0]) return;
            try {
              const url = await uploadEditorImage(input.files[0]);
              const cm = editor.codemirror;
              const pos = cm.getCursor();
              cm.replaceRange(`![${document.body.dataset.msgImageAlt || 'image'}](${url})`, pos);
            } catch (e) {
              const msg = (document.body.dataset.msgUploadFailed || 'Image upload failed: ') + e.message;
              if (typeof window.hmAlert === 'function') {
                window.hmAlert(msg, '', { tone: 'danger' });
              } else {
                window.alert(msg);
              }
            }
          };
          input.click();
        },
        className: 'fa fa-image',
        title: document.body.dataset.msgImageTitle || 'Upload image'
      },
      '|', 'preview', 'side-by-side', 'fullscreen'
    ]
  });

  initEditorEnterGuard(easyMDE, textarea, { isMobile: isMobileEditor });
  initPluginPicker(easyMDE);

  if (form) {
    form.addEventListener('submit', function (e) {
      if (form.dataset.hmConfirmed === '1') return;

      const titleInput = form.querySelector('input[name="title"]');
      const titleVal = titleInput ? titleInput.value.trim() : '';
      const bodyVal = easyMDE.value().trim();

      if (!titleVal) {
        e.preventDefault();
        if (titleInput) titleInput.focus();
        const msg = document.body.dataset.msgTitleRequired || 'The title is empty — give it a title before saving.';
        if (typeof window.hmAlert === 'function') {
          window.hmAlert(msg, '', { tone: 'caution' });
        } else {
          window.alert(msg);
        }
        return;
      }

      if (!bodyVal) {
        e.preventDefault();
        easyMDE.codemirror.focus();
        const msg = document.body.dataset.msgBodyRequired || 'The body is empty — write something before saving.';
        if (typeof window.hmAlert === 'function') {
          window.hmAlert(msg, '', { tone: 'caution' });
        } else {
          window.alert(msg);
        }
      }
    });
  }
}
/**
 * 插件插入选择器：工具栏单个入口，复用后台 hm-select 下拉组件（admin-ui.js）
 * 数据来自 #plugin-editor-data（不可执行 JSON）；仅插入短代码文本，不执行任何插件脚本。
 */
function initPluginPicker(easyMDE) {
  var dataEl = document.getElementById('plugin-editor-data');
  if (!dataEl) return;
  var items = [];
  try {
    var parsed = JSON.parse(dataEl.textContent || '[]');
    if (Array.isArray(parsed)) items = parsed.filter(function (it) {
      return it && typeof it.id === 'string' && typeof it.insert === 'string';
    });
  } catch (e) {
    console.warn('[plugin-picker] 数据解析失败', e);
    return;
  }
  if (!items.length) return;

  var toolbar = document.querySelector('.EasyMDEContainer .editor-toolbar') || document.querySelector('.editor-toolbar');
  if (!toolbar) return;

  var insertLabel = document.body.dataset.msgPluginInsert || 'Insert plugin';
  var wrapper = document.createElement('div');
  wrapper.className = 'hm-select-container plugin-insert-picker';

  var select = document.createElement('select');
  select.id = 'pluginInsertSelect';
  select.setAttribute('aria-label', insertLabel);
  var placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = insertLabel;
  select.appendChild(placeholder);
  items.forEach(function (it) {
    var opt = document.createElement('option');
    opt.value = it.id;
    opt.textContent = it.label || it.id;
    select.appendChild(opt);
  });

  var trigger = document.createElement('div');
  trigger.className = 'hm-select-trigger';
  trigger.setAttribute('role', 'button');
  trigger.tabIndex = 0;
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.title = insertLabel;
  var triggerText = document.createElement('span');
  triggerText.className = 'trigger-text';
  triggerText.textContent = insertLabel;
  var triggerIcon = document.createElement('span');
  triggerIcon.className = 'icon';
  triggerIcon.textContent = '▼';
  trigger.appendChild(triggerText);
  trigger.appendChild(triggerIcon);

  var list = document.createElement('ul');
  list.className = 'hm-select-options';
  list.setAttribute('role', 'listbox');

  wrapper.appendChild(select);
  wrapper.appendChild(trigger);
  wrapper.appendChild(list);
  toolbar.appendChild(wrapper);

  if (typeof window.initHarmonySelects === 'function') {
    window.initHarmonySelects(wrapper.parentNode || document);
  }

  var lastCursor = null;
  trigger.addEventListener('mousedown', function () {
    try { lastCursor = easyMDE.codemirror.getCursor(); } catch (e) { lastCursor = null; }
  });
  list.addEventListener('mousedown', function (e) { e.preventDefault(); });
  trigger.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      trigger.click();
    }
  });

  function randomToken() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function resetPicker() {
    select.value = '';
    wrapper.classList.remove('is-open');
    if (typeof wrapper._hmRender === 'function') wrapper._hmRender();
    else triggerText.textContent = insertLabel;
  }

  select.addEventListener('change', function () {
    var id = select.value;
    if (!id) return;
    var item = null;
    for (var i = 0; i < items.length; i++) {
      if (items[i].id === id) { item = items[i]; break; }
    }
    if (!item) { resetPicker(); return; }

    var text = item.insert.replace(/\{\{random\}\}/g, randomToken());
    var cm = easyMDE.codemirror;
    try {
      cm.focus();
      if (lastCursor) cm.setCursor(lastCursor);
      var cur = cm.getCursor();
      var line = cm.getLine(cur.line) || '';
      var prefix = line.trim() ? '\n' : '';
      cm.replaceSelection(prefix + text + '\n');
    } catch (e) {
      console.warn('[plugin-picker] 插入失败', e);
    }
    lastCursor = null;
    resetPicker();
    setTimeout(function () { try { cm.focus(); } catch (e) {} }, 0);
  });
}
