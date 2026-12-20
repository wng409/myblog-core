(function () {
  'use strict';
  if (!window.BlogPlugins) return;
  window.BlogPlugins.register('callout', {
    mount: function (el) {
      el.setAttribute('role', 'note');
      if (!el.classList.contains('plugin-callout')) el.classList.add('plugin-callout');
    }
  });
})();
