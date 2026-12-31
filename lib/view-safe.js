/**
 * 模板侧 CSS 值兜底清洗（纯函数）
 * ------------------------------------------------------------
 * 数据库写入端已有校验，但手工改库 / 旧数据可能带入异常值；
 * 模板渲染 style 属性与 <style> 变量时再过一层，防止破坏 CSS 结构或注入额外声明。
 */
'use strict';

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
// 与 app.js 的 CSS_URL_SAFE_RE 同口径：禁止引号、括号、分号、空白与换行
const CSS_URL_SAFE_RE = /^[A-Za-z0-9._~:/?#\[\]@!$&*+,=%-]+$/;

/**
 * 主题色：只接受 #RGB / #RGBA / #RRGGBB / #RRGGBBAA，其余回退默认色
 * @param {*} value
 * @param {string} [fallback]
 * @returns {string}
 */
function safeThemeColor(value, fallback) {
  const fb = fallback || '#e60012';
  const s = typeof value === 'string' ? value.trim() : '';
  return HEX_COLOR_RE.test(s) ? s : fb;
}

/**
 * CSS url() 中的地址：只允许站内相对路径（/ 开头）或 https:// 绝对地址，
 * 且只允许 URL 安全字符（与 app.js sanitizeCssUrl 同口径）。
 * @param {*} value
 * @returns {string} 不安全时返回 ''
 */
function safeCssUrl(value) {
  const s = typeof value === 'string' ? value.trim() : '';
  if (!s) return '';
  // 拒绝协议相对 URL（//host/x、/\host/x），与 app.js 的 sanitizeUrl 同口径
  if (/^[\/\\]{2}/.test(s)) return '';
  if (!(s.startsWith('/') || /^https:\/\//i.test(s))) return '';
  return CSS_URL_SAFE_RE.test(s) ? s : '';
}

module.exports = { safeThemeColor, safeCssUrl };
