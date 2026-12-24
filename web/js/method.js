import { startI18n, t } from './i18n.js';

const title = () => { document.title = `${t('nav.method')} — ${t('title')}`; };
startI18n(title).then(title);
