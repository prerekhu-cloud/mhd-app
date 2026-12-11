import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {viteSingleFile} from 'vite-plugin-singlefile';

/* mhdGO 2 – React aplikace sestavená do jediného HTML souboru (jako dřív mhdgo.html).
   Jádro (data, spojení, živé polohy, rádce) jsou společné moduly z ../app/js. */
const noMapbox = {name: 'mhdgo-no-mapbox-token', transform: (code, id) => id.includes('/app/js/util.js') ? code.replace("'@MAPBOX@'", "''") : null};
export default defineConfig({
 plugins: [react(), noMapbox, viteSingleFile()],
 server: {fs: {allow: ['..']}, port: 5174},
 build: {outDir: 'dist', emptyOutDir: true, assetsInlineLimit: 100000000, chunkSizeWarningLimit: 4000, target: 'es2020'}
});
