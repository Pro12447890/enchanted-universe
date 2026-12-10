/* Label the existing achievements destination without changing the map's i18n dictionary. */
(function () {
  'use strict';
  function label() {
    const link = document.getElementById('achievements');
    if (!link) return;
    const text = window.EUI18N?.current() === 'en' ? 'Advancements' : 'Достижения';
    const span = link.querySelector('span');
    if (span) span.textContent = text;
    link.title = text;
    link.setAttribute('aria-label', text);
  }
  window.addEventListener('eu-lang', label);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', label, { once: true });
  else label();
})();
