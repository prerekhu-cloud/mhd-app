import fs from 'node:fs';
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {viteSingleFile} from 'vite-plugin-singlefile';

/* mhdGO 2 – React aplikace sestavená do jediného HTML souboru (jako dřív mhdgo.html).
   Jádro (data, spojení, živé polohy, rádce) jsou společné moduly z ../app/js.
   Mapbox token do repozitáře nepatří (GitHub push protection): běžné sestavení ho vynechá;
   `npm run build:mapbox` (token z MAPBOX_TOKEN nebo app/.mapbox-token) vytvoří ../dist/mhdgo.html s tokenem – dist/ není v gitu. */
const tokFile = new URL('../app/.mapbox-token', import.meta.url);
const TOKEN = process.env.MHDGO_WITH_TOKEN ? (process.env.MAPBOX_TOKEN || (fs.existsSync(tokFile) ? fs.readFileSync(tokFile, 'utf8').trim() : '')) : '';
if (process.env.MHDGO_WITH_TOKEN && !/^pk\./.test(TOKEN)) throw new Error('Chybí Mapbox token (MAPBOX_TOKEN nebo app/.mapbox-token)');
/* datum sestavení (Praha) – v Nastavení → O aplikaci, aby šlo poznat, jestli běží nová verze */
const BUILD = new Intl.DateTimeFormat('cs-CZ', {timeZone: 'Europe/Prague', day: 'numeric', month: 'numeric', year: 'numeric'}).format(new Date());
const mapbox = {name: 'mhdgo-mapbox-token', transform: (code, id) => id.includes('/app/js/util.js') ? code.replace("'@MAPBOX@'", JSON.stringify(TOKEN)) : null};
export default defineConfig({
 plugins: [react(), mapbox, viteSingleFile()],
 define: {__MHDGO_BUILD__: JSON.stringify(BUILD), __I18N_PACKS__: fs.readFileSync(new URL('./src/i18n/packs.json', import.meta.url), 'utf8')},
 server: {fs: {allow: ['..']}, port: 5174},
 build: {outDir: TOKEN ? '../dist/web' : 'dist', emptyOutDir: true, assetsInlineLimit: 100000000, chunkSizeWarningLimit: 4000, target: 'es2020'}
});
