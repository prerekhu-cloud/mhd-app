import './core.js';
import './i18n.js';
import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
createRoot(document.getElementById('root')).render(<App />);

/* offline: stejný service worker jako dřív (aplikace a knihovny z mezipaměti, data nejdřív ze sítě) */
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !/claude\.ai|claudeusercontent|localhost|127\.0\.0\.1/.test(location.host)) {
 fetch('sw.js', {method: 'HEAD'}).then(r => { if (r.ok) navigator.serviceWorker.register('sw.js').catch(() => {}); }).catch(() => {});
}
