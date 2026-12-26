'use strict';

/**
 * 渲染相关公共实现
 * ------------------------------------------------------------
 * fmtTime 是唯一的时间格式化实现：app.js（页面渲染）与 scripts/export.js（SSG）
 * 都从这里引用，避免两边各写一份导致格式漂移（例如时区不一致）。
 * Intl.DateTimeFormat 实例提升到模块级，避免每次调用都新建。
 */

const SITE_TZ = process.env.SITE_TZ || 'Asia/Shanghai';

const TZ_FMT = new Intl.DateTimeFormat('zh-CN', {
  timeZone: SITE_TZ,
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  hourCycle: 'h23'
});

// 已带时区后缀（Z / ±HH:MM / ±HHMM）时不再追加 Z；负偏移不能被 /[Z+]/ 漏掉
const TZ_SUFFIX_RE = /[Zz]$|[+-]\d{2}:?\d{2}$/;

function parseDbTime(t) {
  if (t === null || t === undefined || t === '') return null;
  if (t instanceof Date) return isNaN(t.getTime()) ? null : t;
  let iso = String(t).trim();
  if (!iso) return null;
  if (!iso.includes('T')) iso = iso.replace(' ', 'T');
  if (!TZ_SUFFIX_RE.test(iso)) iso += 'Z';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? null : d;
}

function fmtTime(t) {
  if (!t) return '';
  const d = parseDbTime(t);
  if (!d) return t;

  const parts = TZ_FMT.formatToParts(d);
  let year = '', month = '', day = '', hour = '', minute = '', second = '';
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.type === 'year') year = p.value;
    else if (p.type === 'month') month = p.value;
    else if (p.type === 'day') day = p.value;
    else if (p.type === 'hour') hour = p.value;
    else if (p.type === 'minute') minute = p.value;
    else if (p.type === 'second') second = p.value;
  }
  return year + '-' + month + '-' + day + ' ' + hour + ':' + minute + ':' + second;
}

// 列表 / 首页摘要：去掉短代码标签但保留块内可读文字（callout 内容等），
// 避免纯短代码或图文文章摘要为空导致列表出现空白；再去掉 Markdown 标记与 HTML 标签后截断。
function toExcerpt(raw, max) {
  const limit = max || 150;
  const text = String(raw || '')
    .replace(/\[\[\/?[a-z][a-z0-9-]{1,31}(?:\s+[a-z][a-z0-9_-]{0,31}="[^"\n]*")*\s*\]\]/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    // 截断导致未闭合的 Markdown 图片 / 链接残片：去掉 URL 部分，只留可读文字
    .replace(/!\[[^\]]*\]\([^)]*$/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*$/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_`~]+/g, ' ')
    .replace(/(^|\s)-{3,}(?=\s|$)/g, ' ')
    .replace(/(^|\s)[-+]\s+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > limit ? text.slice(0, limit) + '…' : text;
}

module.exports = { fmtTime, toExcerpt, SITE_TZ, parseDbTime };
