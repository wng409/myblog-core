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

function initEasyMDE() {
  const textarea = document.getElementById('markdown-editor');
  if (!textarea || typeof EasyMDE === 'undefined') return;

  const form = textarea.closest('form');

  const easyMDE = new EasyMDE({
    element: textarea,
    spellChecker: false,
    autoDownloadFontAwesome: false,
    autoFocus: true,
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
