const KEY = 'lang';
let dict = {};
export let lang = 'fr';

function initial() {
  try { const saved = new URLSearchParams(location.search).get('lang') || localStorage.getItem(KEY); if (saved === 'fr' || saved === 'en') return saved; } catch { /* storage blocked */ }
  return (navigator.language || 'fr').toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

export function t(key, params = {}) {
  return (dict[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => params[name] ?? '');
}

export function num(value, digits = 0) {
  return new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-GB',
    { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}

async function load(next) {
  const res = await fetch(`i18n/${next}.json`);
  if (!res.ok) throw new Error(`i18n ${res.status}`);
  dict = await res.json();
  lang = next;
  document.documentElement.lang = next;
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll('[data-i18n-attr]')) {
    for (const pair of el.dataset.i18nAttr.split(',')) { const [attr, key] = pair.split(':'); el.setAttribute(attr, t(key)); }
  }
  for (const el of document.querySelectorAll('[data-only]')) el.hidden = el.dataset.only !== next;
  for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', String(b.dataset.lang === next));
}

export async function startI18n(onChange) {
  for (const b of document.querySelectorAll('[data-lang]')) {
    b.addEventListener('click', async () => {
      try { localStorage.setItem(KEY, b.dataset.lang); } catch { /* storage blocked */ }
      await load(b.dataset.lang);
      onChange?.();
    });
  }
  await load(initial());
}
