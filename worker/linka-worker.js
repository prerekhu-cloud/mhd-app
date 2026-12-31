/**
 * mhdGO – pan Linka (AI rádce), účty a oznámení – Cloudflare Worker „mhdgo-linka“
 *
 * Stejně jako Pávek v OpavaGO běží všechno jen na Cloudflare: aplikace nepotřebuje žádný klíč.
 *  • AI rádce pan Linka – Cloudflare Workers AI (model GLM-4.7-Flash, bez klíče Anthropic),
 *    nebo Claude, pokud je nastavené tajemství ANTHROPIC_API_KEY,
 *  • živý hlasový rozhovor s panem Linkou: přepis řeči (/ai/stt, Whisper na Workers AI) pro prohlížeče,
 *    které samy řeč nerozpoznají (Firefox…) – nahrávka se jen přepíše a nikam neukládá,
 *  • účty mhdGO (oblíbené napříč zařízeními) – stejné rozhraní jako účty OpavaGO,
 *  • upozornění na odjezd a výstup jako push oznámení – přijdou i po zavření aplikace a prohlížeče
 *    a každou minutu se aktualizují (odpočet, zpoždění).
 *
 * NASAZENÍ (vše přes web dash.cloudflare.com, bez instalace):
 *  1. Workers & Pages → mhdgo-linka → Edit code → smaž obsah editoru → vlož celý tento soubor → Deploy.
 *  2. Workers AI: mhdgo-linka → Settings → Bindings → Add binding → Workers AI → Variable name: AI → Add.
 *  3. Databáze pro účty a oznámení: Storage & Databases → D1 SQL database → Create → název „mhdgo“ → Create.
 *     Pak mhdgo-linka → Settings → Bindings → Add binding → D1 database → Variable name: DB, databáze mhdgo → Add.
 *     (Tabulky si worker vytvoří sám.)
 *  4. Oznámení každou minutu: mhdgo-linka → Settings → Trigger events (Triggers) → Add → Cron Triggers →
 *     „* * * * *“ (každou minutu) → Add.
 *  5. Živá zpoždění v oznámeních: mhdgo-linka → Settings → Bindings → Add binding → Service binding →
 *     Variable name: LIVE, Service: mhdgo-live → Add; a znovu Service binding ODIS → opavago
 *     (workery na stejném účtu na sebe přes adresu workers.dev nedosáhnou; bez vazeb chodí oznámení podle jízdního řádu).
 *  6. Ověření: https://mhdgo-linka.prerekhu.workers.dev/ai/status → {"enabled":true,"engine":"cloudflare",…}
 *             https://mhdgo-linka.prerekhu.workers.dev/push/stav → {"db":true,"vapid":true,…}
 *
 * Volitelné proměnné (Settings → Variables and Secrets):
 *  CF_MODEL        jiný model Workers AI (výchozí @cf/zai-org/glm-4.7-flash)
 *  ANTHROPIC_API_KEY (Secret) – když je nastavený, pan Linka používá Claude místo Workers AI
 *  AI_MODEL        vynutí model Claude (claude-opus-5-5, claude-sonnet-5-5, claude-haiku-5-5)
 *  AI_CODE         (Secret) přístupový kód – rádce pak funguje jen tomu, kdo kód zadá
 *  AI_IP_LIMIT     dotazů na rádce z jedné IP adresy za 10 minut (výchozí 40)
 *  STT_MODEL       model přepisu řeči pro živý rozhovor (výchozí @cf/openai/whisper-large-v3-turbo; stačí vazba AI)
 *  STT_IP_LIMIT    přepisů řeči z jedné IP adresy za 10 minut (výchozí 80)
 *  AI_HOUR_LIMIT   dotazů na rádce za hodinu na instanci workeru (výchozí 600)
 *  MAPBOX_TOKEN    Mapbox token pk.… – mapa a 3D mapa pak jedou přes Mapbox i ve verzi z GitHubu
 *  LIVE_URL        worker živých poloh (výchozí https://mhdgo-live.prerekhu.workers.dev/)
 *  ODIS_URL        živé polohy ODIS (výchozí https://opavago.prerekhu.workers.dev/, "" = vypnout)
 *  ALLOWED_ORIGINS čárkami oddělené adresy, ze kterých smí aplikace volat; bez ní odkudkoli
 *  Místo vazeb z kroku 5 jde použít příznak kompatibility global_fetch_strictly_public (nasazení přes wrangler).
 *
 * Rozhraní:
 *  GET  /ai/status                → {enabled, open, code, engine, model, mapbox, accounts, push}
 *  POST /ai/v1/messages           → rádce (formát Claude Messages API, SSE stream)
 *  POST /registrace {email,heslo} → {email, token}      POST /prihlaseni {email,heslo} → {email, token}
 *  GET  /data  (Bearer token)     → {data, updated}     PUT  /data {data}  → {ok, updated}
 *  POST /odhlaseni                 POST /smazat-ucet {heslo}
 *  GET  /push/klic                → {klic}  (veřejný klíč VAPID, vytvoří se sám při prvním použití)
 *  POST /push/cesta {sub,id,lead,exit,dark,legs} – živé upozornění na spojení
 *  POST /push/zrusit {endpoint,id}  POST /push/test {sub}  GET /push/stav
 *  Aplikace pro Android posílá místo odběru Web Push sub = {fcm: token} – oznámení pak jdou přes
 *  Firebase Cloud Messaging (HTTP v1). Potřebuje tajemství FCM_SA = JSON servisního účtu Firebase
 *  (wrangler secret put FCM_SA < mhdgo-firebase-adminsdk.json); bez něj se FCM odběry odmítnou.
 *  Bez Firebase a bez prohlížeče: sub = {ntfy: 'https://ntfy.sh/<tajné téma>'} – oznámení jdou do aplikace ntfy
 *  (open source, Android/iPhone, https://ntfy.sh). Posílají se jen hlasitá oznámení (odjezd, přestup, výstup, cíl),
 *  ne minutové obnovy. Volitelně: NTFY_HOSTS = vlastní servery ntfy (https://ntfy.example.cz, čárkou),
 *  NTFY_TOKEN = přístupový token účtu na ntfy.sh (vyšší limity), APP_URL = adresa webu pro klepnutí na oznámení.
 */
const CF_MODEL = '@cf/zai-org/glm-4.7-flash';
const AI_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']);
const AI_TOOLS = new Set(['plan_trip', 'get_departures', 'nearby_stops', 'walking_route', 'get_weather', 'get_ticket_info', 'list_favorites', 'web_search']);
const SYSTEM_PREFIX = 'Jsi Rádce mhdGO';
const HITS = new Map(), AUTH_HITS = new Map(), STT_HITS = new Map(), TTS_HITS = new Map(), EFA_HITS = new Map(), DL_HITS = new Map(); let HOUR = {t: 0, n: 0};
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|android\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com|push\.api\.chromium\.org)$/;
const enc = new TextEncoder();

export default {
 async fetch(req, env, ctx) {
  const url = new URL(req.url), h = corsHeaders(req, env);
  const json = (o, st) => new Response(JSON.stringify(o), {status: st || 200, headers: Object.assign({'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'}, h)});
  const err = (st, type, message) => json({type: 'error', error: {type, message}}, st);
  const fail = (st, msg) => json({error: msg}, st);
  if (req.method === 'OPTIONS') return new Response(null, {headers: h});
  if (!originOk(req, env)) return err(403, 'permission_error', 'Origin not allowed');
  const engine = env.ANTHROPIC_API_KEY ? 'claude' : env.AI ? 'cloudflare' : null;
  const on = !!engine, open = on && !env.AI_CODE;
  const mapbox = env.MAPBOX_TOKEN && /^pk\./.test(env.MAPBOX_TOKEN) ? env.MAPBOX_TOKEN : null;
  const p = url.pathname.replace(/\/+$/, '') || '/';
  try {
   if (p === '/' && req.method === 'GET') return new Response('mhdGO – pan Linka (AI rádce), účty a oznámení.\nRádce: ' + (engine === 'claude' ? 'Claude' : engine === 'cloudflare' ? 'Cloudflare Workers AI (' + (env.CF_MODEL || CF_MODEL) + ')' : 'vypnutý – přidej vazbu Workers AI s názvem AI') + '\nÚčty a oznámení: ' + (env.DB ? 'zapnuté' : 'chybí vazba D1 s názvem DB') + '\n', {headers: Object.assign({'Content-Type': 'text/plain; charset=utf-8'}, h)});
   if (p === '/ai/status' || p === '/status') return json({enabled: on, open, code: on && !open, engine, model: engine === 'cloudflare' ? (env.CF_MODEL || CF_MODEL) : env.AI_MODEL || null, mapbox, accounts: !!env.DB, push: !!env.DB, tts: !!env.ELEVENLABS_API_KEY, efa: true});
   if (p === '/config') return json({mapbox});

   /* ---------- AI rádce ---------- */
   if (p === '/ai/v1/messages' && req.method === 'POST') {
    if (!on) return err(403, 'permission_error', 'AI advisor is not enabled on this worker (add the Workers AI binding AI)');
    if (!open) {
     const auth = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '') || req.headers.get('x-api-key') || '';
     if (!safeEq(auth, env.AI_CODE)) return err(401, 'authentication_error', 'Invalid access code');
    }
    const raw = await req.text();
    if (raw.length > 400000) return err(413, 'request_too_large', 'Request too large');
    let body; try { body = JSON.parse(raw); } catch (_) { return err(400, 'invalid_request_error', 'Invalid JSON'); }
    if (!body.stream) return err(400, 'invalid_request_error', 'Only streaming requests are allowed');
    const sys = sysText(body.system);
    if (!sys.startsWith(SYSTEM_PREFIX)) return err(403, 'permission_error', 'Only the mhdGO advisor may use this worker');
    if (!Array.isArray(body.tools) || body.tools.some(t => !t || !AI_TOOLS.has(t.name))) return err(403, 'permission_error', 'Tools not allowed');
    if (!Array.isArray(body.messages) || body.messages.length > 80) return err(400, 'invalid_request_error', 'Too many messages');
    if (open) { const lim = limit(HITS, req, +env.AI_IP_LIMIT || 40, true, env); if (lim) return err(429, 'rate_limit_error', lim); }
    if (engine === 'cloudflare') return cfMessages(body, sys, env, ctx, h);
    return claudeProxy(req, body, env, h, err);
   }

   /* ---------- překlad rozhraní aplikace (jednou za jazyk, uloží se pro všechny) ---------- */
   if (p === '/ai/nahlasit' && req.method === 'POST') return aiReport(req, env, json, fail);
   if (p === '/ai/stt' && req.method === 'POST') return aiStt(req, env, json, fail);
   if (p === '/ai/tts' && req.method === 'POST') return aiTts(req, env, ctx, h, fail);
   if (p.startsWith('/efa/') && req.method === 'GET') return efa(p.slice(5), url, req, env, ctx, h, fail);
   if (p === '/tr' && req.method === 'POST') return trPost(req, env, json, fail);
   if (p.startsWith('/tr/') && req.method === 'GET') return trPack(p.slice(4), req, env, ctx, h, fail);

   /* ---------- účty (stejné rozhraní jako OpavaGO) ---------- */
   if (['/registrace', '/prihlaseni', '/data', '/odhlaseni', '/smazat-ucet'].includes(p)) {
    if (!env.DB) return fail(503, 'Účty nejsou na serveru zapnuté.');
    await initDb(env);
    return accounts(p, req, env, json, fail);
   }

   /* ---------- push oznámení ---------- */
   if (p.startsWith('/push/')) {
    if (!env.DB) return fail(503, 'Oznámení nejsou na serveru zapnutá.');
    await initDb(env);
    return pushApi(p, req, env, ctx, json, fail, url);
   }
   return err(404, 'not_found_error', 'Not found');
  } catch (e) {
   return fail(500, 'Chyba serveru: ' + String(e && e.message || e).slice(0, 200));
  }
 },
 async scheduled(ev, env, ctx) {
  if (!env.DB) return;
  ctx.waitUntil(initDb(env).then(() => pushTick(env)).catch(e => console.log('push tick', e)));
  /* jednou za hodinu: nahlášené odpovědi pana Linky starší než 12 měsíců se smažou (uvedeno v soukromi.html) */
  if (new Date(ev && ev.scheduledTime || Date.now()).getUTCMinutes() === 17) ctx.waitUntil(purgeOld(env).catch(() => {}));
 }
};
export const REPORT_DAYS = 365;
export async function purgeOld(env, nowArg) {
 const t = (nowArg || Date.now()) - REPORT_DAYS * 864e5;
 try { await env.DB.prepare('DELETE FROM reports WHERE t < ?').bind(t).run(); } catch (_) { /* tabulka reports ještě neexistuje */ }
}

/* =====================================================================
   AI: Claude (průchozí proxy) nebo Cloudflare Workers AI (převod formátu)
   ===================================================================== */
const sysText = s => typeof s === 'string' ? s : Array.isArray(s) ? s.map(b => b && b.text || '').join('') : '';

async function claudeProxy(req, body, env, h, err) {
 if (env.AI_MODEL) body.model = env.AI_MODEL;
 if (!AI_MODELS.has(body.model)) return err(400, 'invalid_request_error', 'Model not allowed');
 for (const t of body.tools) if (t.name === 'web_search') t.max_uses = Math.min(+t.max_uses || 3, 3);
 body.max_tokens = Math.min(+body.max_tokens || 4000, 16000);
 const fh = {'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': req.headers.get('anthropic-version') || '2023-06-01'};
 const beta = req.headers.get('anthropic-beta'); if (beta) fh['anthropic-beta'] = beta;
 if (body.model === 'claude-haiku-5-5') { /* Haiku nemá záložní model na serveru */
  delete body.fallbacks;
  if (beta) { const b = beta.split(',').map(x => x.trim()).filter(x => !/^server-side-fallback/.test(x)); if (b.length) fh['anthropic-beta'] = b.join(','); else delete fh['anthropic-beta']; }
 }
 const r = await fetch('https://api.anthropic.com/v1/messages', {method: 'POST', headers: fh, body: JSON.stringify(body)});
 const oh = new Headers(h);
 oh.set('Content-Type', r.headers.get('content-type') || 'text/event-stream'); oh.set('Cache-Control', 'no-store');
 const rid = r.headers.get('request-id'); if (rid) oh.set('request-id', rid);
 return new Response(r.body, {status: r.status, headers: oh});
}

const CF_EXTRA = '\n\nPravidla odpovědi: piš vždy česky a spisovně, bez úvah nahlas. Když potřebuješ data, zavolej nástroj (argumenty přesně podle schématu, jen uvedená pole). Po výsledku nástroje odpověz uživateli stručně a věcně. Nikdy si nevymýšlej časy odjezdů, linky ani zpoždění.';
const trunc = (s, n) => (s = String(s == null ? '' : s)).length > n ? s.slice(0, n) + '…' : s;
const rid = (pre) => pre + Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');

/* zprávy ve formátu Claude → chat completions (OpenAI) pro Workers AI */
function toChat(body, sys) {
 const out = [{role: 'system', content: sys + CF_EXTRA}];
 for (const m of body.messages) {
  const blocks = typeof m.content === 'string' ? [{type: 'text', text: m.content}] : Array.isArray(m.content) ? m.content : [];
  if (m.role === 'user') {
   const txt = [];
   for (const b of blocks) {
    if (!b) continue;
    if (b.type === 'text') txt.push(b.text || '');
    else if (b.type === 'tool_result') {
     const c = typeof b.content === 'string' ? b.content : Array.isArray(b.content) ? b.content.map(x => x && x.text || '').join('') : '';
     out.push({role: 'tool', tool_call_id: b.tool_use_id, content: trunc((b.is_error ? 'CHYBA: ' : '') + c, 14000)});
    }
   }
   if (txt.length) out.push({role: 'user', content: txt.join('\n\n')});
  } else if (m.role === 'assistant') {
   const txt = [], calls = [];
   for (const b of blocks) {
    if (!b) continue;
    if (b.type === 'text') txt.push(b.text || '');
    else if (b.type === 'tool_use') calls.push({id: b.id, type: 'function', function: {name: b.name, arguments: JSON.stringify(b.input || {})}});
   }
   const o = {role: 'assistant', content: txt.join('')};
   if (calls.length) o.tool_calls = calls;
   if (o.content || calls.length) out.push(o);
  }
 }
 return out;
}
function cleanSchema(s) {
 if (!s || typeof s !== 'object') return s;
 if (Array.isArray(s)) return s.map(cleanSchema);
 const o = {};
 for (const [k, v] of Object.entries(s)) if (k !== 'additionalProperties' && k !== 'cache_control') o[k] = cleanSchema(v);
 return o;
}
function parseArgs(a) {
 if (a && typeof a === 'object') return a;
 try { const v = JSON.parse(String(a || '{}')); return v && typeof v === 'object' ? v : {}; } catch (_) { return null; }
}
async function cfMessages(body, sys, env, ctx, h) {
 const model = env.CF_MODEL || CF_MODEL;
 const tools = body.tools.filter(t => t.input_schema && t.name !== 'web_search').map(t => ({type: 'function', function: {name: t.name, description: t.description || '', parameters: cleanSchema(t.input_schema)}}));
 const input = {messages: toChat(body, sys), max_completion_tokens: 2048, temperature: 0.3};
 if (tools.length) input.tools = tools;
 if (!env.CF_THINKING) input.chat_template_kwargs = {enable_thinking: false};
 let out;
 try { out = await env.AI.run(model, input); }
 catch (e) {
  const msg = String(e && e.message || e);
  const st = /limit|quota|neuron|capacity|429/i.test(msg) ? 429 : 529;
  return new Response(JSON.stringify({type: 'error', error: {type: st === 429 ? 'rate_limit_error' : 'overloaded_error', message: 'Workers AI: ' + msg.slice(0, 300)}}), {status: st, headers: Object.assign({'Content-Type': 'application/json'}, h)});
 }
 const ch = out && Array.isArray(out.choices) ? out.choices[0] : null, msg = ch ? (ch.message || {}) : (out || {});
 let text = typeof msg.content === 'string' ? msg.content : typeof out.response === 'string' ? out.response : '';
 text = text.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^[\s\S]*<\/think>/, '').trim();
 const calls = [];
 for (const c of (msg.tool_calls || out.tool_calls || [])) {
  const name = c.function ? c.function.name : c.name, input = parseArgs(c.function ? c.function.arguments : c.arguments);
  if (!name || !AI_TOOLS.has(name) || name === 'web_search' || !input) continue;
  calls.push({id: 'toolu_' + String(c.id || rid('')).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40), name, input});
 }
 const stop = calls.length ? 'tool_use' : ch && ch.finish_reason === 'length' ? 'max_tokens' : 'end_turn';
 const usage = out.usage || {};
 const {readable, writable} = new TransformStream(), w = writable.getWriter();
 const ev = (type, data) => w.write(enc.encode('event: ' + type + '\ndata: ' + JSON.stringify(Object.assign({type}, data)) + '\n\n'));
 const run = (async () => {
  try {
   await ev('message_start', {message: {id: rid('msg_'), type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage: {input_tokens: usage.prompt_tokens || 0, output_tokens: 1}}});
   let i = 0;
   if (text) {
    await ev('content_block_start', {index: i, content_block: {type: 'text', text: ''}});
    const parts = text.match(/\S+\s*|\s+/g) || [text];
    for (let k = 0; k < parts.length; k += 3) { await ev('content_block_delta', {index: i, delta: {type: 'text_delta', text: parts.slice(k, k + 3).join('')}}); if (parts.length < 400) await new Promise(r => setTimeout(r, 12)); }
    await ev('content_block_stop', {index: i}); i++;
   }
   for (const c of calls) {
    await ev('content_block_start', {index: i, content_block: {type: 'tool_use', id: c.id, name: c.name, input: {}}});
    await ev('content_block_delta', {index: i, delta: {type: 'input_json_delta', partial_json: JSON.stringify(c.input)}});
    await ev('content_block_stop', {index: i}); i++;
   }
   await ev('message_delta', {delta: {stop_reason: stop, stop_sequence: null}, usage: {output_tokens: usage.completion_tokens || 1}});
   await ev('message_stop', {});
  } finally { try { await w.close(); } catch (_) {} }
 })();
 if (ctx && ctx.waitUntil) ctx.waitUntil(run);
 const oh = new Headers(h); oh.set('Content-Type', 'text/event-stream; charset=utf-8'); oh.set('Cache-Control', 'no-store');
 return new Response(readable, {headers: oh});
}

/* =====================================================================
   Databáze (D1)
   ===================================================================== */
let DB_READY = null;
function initDb(env) {
 if (!DB_READY) DB_READY = env.DB.batch([
  env.DB.prepare('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)'),
  env.DB.prepare('CREATE TABLE IF NOT EXISTS users (email TEXT PRIMARY KEY, salt TEXT, hash TEXT, it INTEGER, created INTEGER)'),
  env.DB.prepare('CREATE TABLE IF NOT EXISTS tokens (th TEXT PRIMARY KEY, email TEXT, exp INTEGER)'),
  env.DB.prepare('CREATE TABLE IF NOT EXISTS udata (email TEXT PRIMARY KEY, data TEXT, updated INTEGER)'),
  env.DB.prepare('CREATE TABLE IF NOT EXISTS alerts (ep TEXT, id TEXT, sub TEXT, cfg TEXT, f TEXT, t0 INTEGER, t1 INTEGER, PRIMARY KEY (ep, id))'),
  env.DB.prepare('CREATE INDEX IF NOT EXISTS alerts_t0 ON alerts (t0)')
 ]).catch(e => { DB_READY = null; throw e; });
 return DB_READY;
}
const kvGet = async (env, k) => { const r = await env.DB.prepare('SELECT v FROM kv WHERE k = ?').bind(k).first(); return r ? r.v : null; };
const kvSet = (env, k, v) => env.DB.prepare('INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind(k, v).run();

/* =====================================================================
   Překlad rozhraní: aplikace pošle české texty, které ještě nemá přeložené; worker je přeloží
   modelem Workers AI a uloží do D1 (kv „tr:<jazyk>:<hash>“ = [čeština, překlad]), takže každý text
   se v každém jazyce překládá jen jednou. GET /tr/<jazyk> vrátí vše, co už je přeložené.
   ===================================================================== */
const TR_LANGS = {en: 'English', de: 'German', sk: 'Slovak', pl: 'Polish', uk: 'Ukrainian', fr: 'French', es: 'Spanish', it: 'Italian', pt: 'Portuguese (Portugal)', nl: 'Dutch', hu: 'Hungarian', ro: 'Romanian', hr: 'Croatian', sl: 'Slovenian', sr: 'Serbian (Latin script)', bs: 'Bosnian', mk: 'Macedonian', bg: 'Bulgarian', el: 'Greek', sq: 'Albanian', ru: 'Russian', be: 'Belarusian', lt: 'Lithuanian', lv: 'Latvian', et: 'Estonian', fi: 'Finnish', sv: 'Swedish', da: 'Danish', no: 'Norwegian (Bokmål)', is: 'Icelandic', ga: 'Irish', cy: 'Welsh', mt: 'Maltese', lb: 'Luxembourgish', ca: 'Catalan', eu: 'Basque', gl: 'Galician', tr: 'Turkish'};
const TR_HITS = new Map();

/* Nahlášení odpovědi pana Linky (pravidla Google Play pro generativní AI): dotaz a odpověď se uloží do D1
   tabulky reports (bez vazby na účet; po 12 měsících je smaže purgeOld). Prohlížení: Cloudflare → D1 → mhdgo → Console: SELECT * FROM reports ORDER BY t DESC */
const REP_HITS = new Map();
async function aiReport(req, env, json, fail) {
 if (!env.DB) return fail(503, 'Nahlášení není na serveru zapnuté (chybí vazba D1 s názvem DB).');
 if (limit(REP_HITS, req, 10, false, env)) return fail(429, 'Příliš mnoho nahlášení, zkuste to za pár minut.');
 const raw = await req.text();
 if (raw.length > 20000) return fail(413, 'Příliš dlouhé.');
 let b; try { b = JSON.parse(raw); } catch (_) { return fail(400, 'Neplatný JSON.'); }
 const s = (x, n) => String(x || '').slice(0, n);
 const a = s(b && b.a, 8000); if (!a.trim()) return fail(400, 'Chybí odpověď.');
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, t INTEGER, why TEXT, q TEXT, a TEXT, lang TEXT)').run();
 await env.DB.prepare('INSERT INTO reports (t, why, q, a, lang) VALUES (?, ?, ?, ?, ?)').bind(Date.now(), s(b.why, 40), s(b.q, 2000), a, s(b.lang, 8)).run();
 return json({ok: true});
}
const trKey = async (lang, s) => 'tr:' + lang + ':' + (await sha(s)).slice(0, 24);
async function trPost(req, env, json, fail) {
 if (!env.DB) return fail(503, 'Překlady nejsou na serveru zapnuté (chybí vazba D1 s názvem DB).');
 const raw = await req.text();
 if (raw.length > 40000) return fail(413, 'Příliš mnoho textu.');
 let b; try { b = JSON.parse(raw); } catch (_) { return fail(400, 'Neplatný JSON.'); }
 const lang = String(b && b.lang || ''), items = Array.isArray(b && b.items) ? [...new Set(b.items.filter(x => typeof x === 'string' && x.trim() && x.length <= 600))].slice(0, 60) : [];
 if (!TR_LANGS[lang]) return fail(400, 'Nepodporovaný jazyk.');
 if (!items.length) return json({tr: {}});
 await initDb(env);
 const keys = await Promise.all(items.map(s => trKey(lang, s))), out = {}, have = new Set();
 for (let i = 0; i < keys.length; i += 50) {
  const part = keys.slice(i, i + 50);
  const r = await env.DB.prepare('SELECT v FROM kv WHERE k IN (' + part.map(() => '?').join(',') + ')').bind(...part).all();
  for (const row of (r.results || [])) { try { const [src, dst] = JSON.parse(row.v); out[src] = dst; have.add(src); } catch (_) {} }
 }
 const miss = items.filter(s => !have.has(s));
 if (!miss.length || !env.AI) return json({tr: out});
 const lim = limit(TR_HITS, req, +env.TR_IP_LIMIT || 60, false, env);
 if (lim) return json({tr: out, more: true});
 const done = await trAI(env, lang, miss);
 const st = [];
 for (const [src, dst] of done) { out[src] = dst; st.push(env.DB.prepare('INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind(await trKey(lang, src), JSON.stringify([src, dst]))); }
 if (st.length) await env.DB.batch(st);
 return json({tr: out});
}
async function trAI(env, lang, items) {
 const sys = 'You are a professional software localizer. Translate user-interface strings of mhdGO, a Czech public transport app (departures, connections, stops, lines, live vehicles, maps, weather, alerts), from Czech into ' + TR_LANGS[lang] + '.\n' +
  'Rules:\n- Keep placeholders such as {0} and {1} exactly as they are, and keep leading or trailing symbols (·, –, ×, brackets, colons, ellipsis).\n' +
  '- Do not translate brand and system names: mhdGO, Mapbox, Wear OS, Android, iPhone, IDOS, CIS JŘ, PID, ODIS, IDS JMK, GTFS, OpenStreetMap, Open-Meteo, Oběhy.\n' +
  '- Keep Czech proper names of towns, stops, regions and companies untranslated.\n' +
  '- "pan Linka" is the name of the app mascot ("Mr Line"): translate both the title and the word for a public-transport line, e.g. Mr Line, Herr Linie, Señor Línea, Signor Linea, Monsieur Ligne, Pan Linia; decline it naturally.\n' +
  '- Many strings are fragments of a longer sentence; translate them so that they still fit together. Use short, natural wording used in transport apps in that language.\n' +
  '- Reply with only a JSON array of strings: the same number of items in the same order as the input array.';
 const out = [];
 const run = async (list) => {
  const input = {messages: [{role: 'system', content: sys}, {role: 'user', content: JSON.stringify(list)}], max_completion_tokens: 6000, temperature: 0.1};
  if (!env.CF_THINKING) input.chat_template_kwargs = {enable_thinking: false};
  let res; try { res = await env.AI.run(env.TR_MODEL || env.CF_MODEL || CF_MODEL, input); } catch (_) { return false; }
  const ch = res && Array.isArray(res.choices) ? res.choices[0] : null;
  let txt = ch && ch.message && typeof ch.message.content === 'string' ? ch.message.content : typeof (res && res.response) === 'string' ? res.response : Array.isArray(res && res.response) ? JSON.stringify(res.response) : '';
  txt = txt.replace(/<think>[\s\S]*?<\/think>/g, '');
  const a = txt.indexOf('['), z = txt.lastIndexOf(']');
  let arr; try { arr = JSON.parse(txt.slice(a, z + 1)); } catch (_) { return false; }
  if (!Array.isArray(arr) || arr.length !== list.length) return false;
  list.forEach((src, i) => {
   const dst = typeof arr[i] === 'string' ? arr[i].trim() : '';
   const ph = s => (s.match(/\{\d+\}/g) || []).sort().join();
   if (dst && dst.length <= src.length * 4 + 40 && ph(dst) === ph(src)) out.push([src, /^\s/.test(src) && !/^\s/.test(dst) ? ' ' + dst : dst]);
  });
  return true;
 };
 /* když model nevrátí stejně dlouhé pole, zkusí to po menších dávkách */
 if (!(await run(items)) && items.length > 1) for (let i = 0; i < items.length; i += 15) await run(items.slice(i, i + 15));
 return out;
}
async function trPack(lang, req, env, ctx, h, fail) {
 if (!TR_LANGS[lang]) return fail(400, 'Nepodporovaný jazyk.');
 if (!env.DB) return new Response('{"tr":{}}', {headers: Object.assign({'Content-Type': 'application/json'}, h)});
 const cache = caches.default, ck = new Request(new URL(req.url).origin + '/tr/' + lang);
 let hit = await cache.match(ck);
 if (!hit) {
  await initDb(env);
  const r = await env.DB.prepare('SELECT v FROM kv WHERE k >= ? AND k < ?').bind('tr:' + lang + ':', 'tr:' + lang + ';').all(), tr = {};
  for (const row of (r.results || [])) { try { const [src, dst] = JSON.parse(row.v); tr[src] = dst; } catch (_) {} }
  hit = new Response(JSON.stringify({tr}), {headers: {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=600'}});
  ctx.waitUntil(cache.put(ck, hit.clone()));
 }
 return new Response(hit.body, {headers: Object.assign({'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=600'}, h)});
}

/* =====================================================================
   Účty
   ===================================================================== */
const b64u = buf => { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = s => { s = String(s || '').replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const bin = atob(s), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; };
const sha = async s => b64u(await crypto.subtle.digest('SHA-256', enc.encode(s)));
async function pwHash(pw, salt, it) {
 const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
 return b64u(await crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256', salt: unb64u(salt), iterations: it}, key, 256));
}
const TOKEN_DAYS = 180;
async function newToken(env, email) {
 const tok = b64u(crypto.getRandomValues(new Uint8Array(32)));
 await env.DB.prepare('INSERT INTO tokens (th, email, exp) VALUES (?, ?, ?)').bind(await sha(tok), email, Date.now() + TOKEN_DAYS * 864e5).run();
 return tok;
}
async function who(req, env) {
 const tok = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
 if (!tok || tok.length > 100) return null;
 const r = await env.DB.prepare('SELECT email, exp FROM tokens WHERE th = ?').bind(await sha(tok)).first();
 if (!r || r.exp < Date.now()) return null;
 return {email: r.email, th: await sha(tok)};
}
async function accounts(p, req, env, json, fail) {
 const body = req.method === 'POST' || req.method === 'PUT' ? await req.json().catch(() => ({})) : {};
 if (p === '/registrace' || p === '/prihlaseni') {
  if (req.method !== 'POST') return fail(405, 'Použij POST.');
  const lim = limit(AUTH_HITS, req, 12, false, env); if (lim) return fail(429, 'Příliš mnoho pokusů. Zkuste to za pár minut.');
  const email = String(body.email || '').trim().toLowerCase(), heslo = String(body.heslo || '');
  if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(email)) return fail(400, 'Zadejte platný e-mail.');
  if (heslo.length < 8 || heslo.length > 200) return fail(400, 'Heslo musí mít aspoň 8 znaků.');
  const it = Math.min(100000, Math.max(5000, +env.PW_ITER || 20000));
  if (p === '/registrace') {
   const ex = await env.DB.prepare('SELECT email FROM users WHERE email = ?').bind(email).first();
   if (ex) return fail(409, 'Účet s tímto e-mailem už existuje. Přihlaste se.');
   const salt = b64u(crypto.getRandomValues(new Uint8Array(16)));
   await env.DB.prepare('INSERT INTO users (email, salt, hash, it, created) VALUES (?, ?, ?, ?, ?)').bind(email, salt, await pwHash(heslo, salt, it), it, Date.now()).run();
   return json({email, token: await newToken(env, email)});
  }
  const u = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  if (!u || !safeEq(await pwHash(heslo, u.salt, u.it || it), u.hash)) return fail(401, 'Špatný e-mail nebo heslo.');
  return json({email, token: await newToken(env, email)});
 }
 const me = await who(req, env);
 if (!me) return fail(401, 'Přihlášení vypršelo. Přihlaste se znovu.');
 if (p === '/data') {
  if (req.method === 'GET') { const r = await env.DB.prepare('SELECT data, updated FROM udata WHERE email = ?').bind(me.email).first(); return json({data: r ? JSON.parse(r.data) : {}, updated: r ? r.updated : 0}); }
  if (req.method !== 'PUT' && req.method !== 'POST') return fail(405, 'Použij GET nebo PUT.');
  const d = body && body.data;
  if (!d || typeof d !== 'object' || Array.isArray(d)) return fail(400, 'Chybí data.');
  const s = JSON.stringify(d); if (s.length > 300000) return fail(413, 'Uložených dat je příliš mnoho.');
  const now = Date.now();
  await env.DB.prepare('INSERT INTO udata (email, data, updated) VALUES (?, ?, ?) ON CONFLICT(email) DO UPDATE SET data = excluded.data, updated = excluded.updated').bind(me.email, s, now).run();
  return json({ok: true, updated: now});
 }
 if (p === '/odhlaseni') { await env.DB.prepare('DELETE FROM tokens WHERE th = ?').bind(me.th).run(); return json({ok: true}); }
 if (p === '/smazat-ucet') {
  const u = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(me.email).first();
  if (!u || !safeEq(await pwHash(String(body.heslo || ''), u.salt, u.it || 20000), u.hash)) return fail(401, 'Špatné heslo.');
  await env.DB.batch([env.DB.prepare('DELETE FROM users WHERE email = ?').bind(me.email), env.DB.prepare('DELETE FROM tokens WHERE email = ?').bind(me.email), env.DB.prepare('DELETE FROM udata WHERE email = ?').bind(me.email)]);
  return json({ok: true});
 }
 return fail(404, 'Not found');
}

/* =====================================================================
   Push oznámení (Web Push: RFC 8291 šifrování, RFC 8292 VAPID)
   ===================================================================== */
async function vapid(env) {
 let raw = await kvGet(env, 'vapid');
 if (!raw) {
  const kp = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey), pub = b64u(await crypto.subtle.exportKey('raw', kp.publicKey));
  await env.DB.prepare('INSERT OR IGNORE INTO kv (k, v) VALUES (?, ?)').bind('vapid', JSON.stringify({jwk, pub})).run();
  raw = await kvGet(env, 'vapid');
 }
 const v = JSON.parse(raw);
 if (!v.key) v.key = await crypto.subtle.importKey('jwk', v.jwk, {name: 'ECDSA', namedCurve: 'P-256'}, false, ['sign']);
 return v;
}
const JWT_CACHE = new Map();
async function vapidAuth(env, endpoint) {
 const aud = new URL(endpoint).origin, c = JWT_CACHE.get(aud);
 if (c && c.exp - Date.now() > 3600e3) return c.h;
 const v = await vapid(env), exp = Math.floor(Date.now() / 1000) + 12 * 3600;
 const head = b64u(enc.encode(JSON.stringify({typ: 'JWT', alg: 'ES256'}))), claims = b64u(enc.encode(JSON.stringify({aud, exp, sub: env.VAPID_SUB || 'https://mhdgo-linka.prerekhu.workers.dev/'})));
 const sig = await crypto.subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, v.key, enc.encode(head + '.' + claims));
 const hv = 'vapid t=' + head + '.' + claims + '.' + b64u(sig) + ', k=' + v.pub;
 JWT_CACHE.set(aud, {h: hv, exp: exp * 1000});
 return hv;
}
const cat = (...a) => { const n = a.reduce((s, x) => s + x.length, 0), o = new Uint8Array(n); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
async function hkdf(salt, ikm, info, len) {
 const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
 return new Uint8Array(await crypto.subtle.deriveBits({name: 'HKDF', hash: 'SHA-256', salt, info}, k, len * 8));
}
export async function encryptPush(sub, payload) {
 const ua = unb64u(sub.keys.p256dh), auth = unb64u(sub.keys.auth);
 const as = await crypto.subtle.generateKey({name: 'ECDH', namedCurve: 'P-256'}, true, ['deriveBits']);
 const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
 const uaKey = await crypto.subtle.importKey('raw', ua, {name: 'ECDH', namedCurve: 'P-256'}, false, []);
 const secret = new Uint8Array(await crypto.subtle.deriveBits({name: 'ECDH', public: uaKey}, as.privateKey, 256));
 const ikm = await hkdf(auth, secret, cat(enc.encode('WebPush: info\0'), ua, asPub), 32);
 const salt = crypto.getRandomValues(new Uint8Array(16));
 const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
 const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
 const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
 const ct = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv: nonce}, key, cat(enc.encode(payload), new Uint8Array([2]))));
 const head = new Uint8Array(21); head.set(salt, 0); new DataView(head.buffer).setUint32(16, 4096); head[20] = 65;
 return cat(head, asPub, ct);
}
/* ---------- Firebase Cloud Messaging (aplikace pro Android) ---------- */
let FCM_AUTH = null;
const pemDer = pem => Uint8Array.from(atob(String(pem).replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), c => c.charCodeAt(0));
export async function fcmAuth(env, fetchFn) {
 if (FCM_AUTH && FCM_AUTH.exp - Date.now() > 300e3) return FCM_AUTH;
 const sa = JSON.parse(env.FCM_SA), now = Math.floor(Date.now() / 1000), aud = sa.token_uri || 'https://oauth2.googleapis.com/token';
 const head = b64u(enc.encode(JSON.stringify({alg: 'RS256', typ: 'JWT'})));
 const claims = b64u(enc.encode(JSON.stringify({iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud, iat: now, exp: now + 3600})));
 const key = await crypto.subtle.importKey('pkcs8', pemDer(sa.private_key), {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, false, ['sign']);
 const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(head + '.' + claims));
 const r = await (fetchFn || fetch)(aud, {method: 'POST', headers: {'content-type': 'application/x-www-form-urlencoded'},
  body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + head + '.' + claims + '.' + b64u(sig)});
 const j = await r.json().catch(() => ({}));
 if (!r.ok || !j.access_token) throw Error('FCM přihlášení ' + r.status + ' ' + String(j.error_description || j.error || '').slice(0, 80));
 FCM_AUTH = {t: j.access_token, exp: Date.now() + (+j.expires_in || 3600) * 1000, project: env.FCM_PROJECT || sa.project_id};
 return FCM_AUTH;
}
/* datová zpráva (vždy ji zpracuje aplikace – i když běží na pozadí); until = kdy má oznámení samo zmizet */
export function fcmBody(token, msg, opt) {
 const data = {title: String(msg.title || ''), body: String(msg.body || ''), tag: String(msg.tag || 'mhdgo'), loud: msg.silent ? '0' : '1',
  phase: String(msg.phase || ''), ts: String(msg.ts || Date.now()), until: String(msg.until || Date.now() + 5 * 60e3)};
 if (Array.isArray(msg.dl)) data.dl = JSON.stringify(msg.dl.map(x => x == null ? null : Math.round(x)));
 const android = {priority: 'HIGH', ttl: ((opt && opt.ttl) || 90) + 's'};
 if (opt && opt.topic) android.collapse_key = String(opt.topic).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
 return {message: {token, data, android}};
}
export async function sendFcm(env, token, msg, opt, fetchFn) {
 const a = await fcmAuth(env, fetchFn);
 const r = await (fetchFn || fetch)('https://fcm.googleapis.com/v1/projects/' + encodeURIComponent(a.project) + '/messages:send',
  {method: 'POST', headers: {authorization: 'Bearer ' + a.t, 'content-type': 'application/json'}, body: JSON.stringify(fcmBody(token, msg, opt))});
 if (r.status === 401) FCM_AUTH = null;
 if (r.status === 404) return 410;                                  /* UNREGISTERED – aplikace odinstalovaná, token neplatí */
 if (r.status === 400) { const t = await r.text().catch(() => ''); if (/registration token|UNREGISTERED/i.test(t)) return 410; }
 return r.status;
}
const epOf = sub => sub && sub.fcm ? 'fcm:' + sub.fcm : sub && sub.ntfy ? 'ntfy:' + sub.ntfy : sub && sub.endpoint;

/* ---------- ntfy: oznámení přes aplikaci ntfy (bez Firebase, i při zavřeném prohlížeči i aplikaci mhdGO) ---------- */
const NTFY_DEF = 'https://ntfy.sh';
const ntfyHosts = env => [NTFY_DEF].concat(String((env && env.NTFY_HOSTS) || '').split(',').map(x => x.trim().replace(/\/+$/, '').toLowerCase()).filter(x => /^https:\/\/[a-z0-9.-]+(:\d+)?$/.test(x)));
const NTFY_RE = /^(https:\/\/[^/]+)\/([A-Za-z0-9_-]{20,64})$/;
const ntfyOk = (u, env) => { const m = NTFY_RE.exec(String(u || '')); return !!m && ntfyHosts(env).includes(m[1].toLowerCase()); };
export function ntfyBody(topic, msg, app) {
 const loud = !msg.silent;
 return {topic, title: String(msg.title || 'mhdGO').slice(0, 200), message: String(msg.body || ' ').slice(0, 1000), priority: loud ? 4 : 2, tags: ['bus'],
  click: app + '?go=upozorneni', icon: app + 'icon-192.png'};
}
async function sendNtfy(env, u, msg, fetchFn) {
 if (msg.silent && msg.tag !== 'mhdgo-test') return 204;   /* minutové obnovy ntfy neumí přepsat – posílat jen hlasitá */
 const m = NTFY_RE.exec(u); if (!m) return 410;
 const hd = {'content-type': 'application/json'};
 if (env.NTFY_TOKEN && m[1].toLowerCase() === NTFY_DEF) hd.authorization = 'Bearer ' + env.NTFY_TOKEN;
 const app = String(env.APP_URL || 'https://mhdgo.vercel.app/').replace(/\/?$/, '/');
 const r = await (fetchFn || fetch)(m[1] + '/', {method: 'POST', headers: hd, body: JSON.stringify(ntfyBody(m[2], msg, app))});
 return r.status === 404 ? 500 : r.status;   /* 404 by smazalo všechna upozornění – u ntfy znamená spíš chybný server */
}

async function sendPush(env, sub, msg, opt) {
 if (sub.fcm) return sendFcm(env, sub.fcm, msg, opt);
 if (sub.ntfy) return sendNtfy(env, sub.ntfy, msg);
 const body = await encryptPush(sub, JSON.stringify(msg));
 const hd = {'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String((opt && opt.ttl) || 90), Urgency: 'high', Authorization: await vapidAuth(env, sub.endpoint)};
 if (opt && opt.topic) hd.Topic = String(opt.topic).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
 const r = await fetch(sub.endpoint, {method: 'POST', headers: hd, body});
 return r.status;
}
function validSub(s, env) {
 if (s && typeof s.fcm === 'string') return !!(env && env.FCM_SA) && /^[A-Za-z0-9_:\-]{60,600}$/.test(s.fcm);
 if (s && typeof s.ntfy === 'string') return ntfyOk(s.ntfy, env);
 try {
  if (!s || typeof s.endpoint !== 'string' || !s.keys || !s.keys.p256dh || !s.keys.auth) return false;
  const u = new URL(s.endpoint); if (u.protocol !== 'https:' || !PUSH_HOSTS.test(u.hostname)) return false;
  return unb64u(s.keys.p256dh).length === 65 && unb64u(s.keys.auth).length >= 16;
 } catch (_) { return false; }
}
const num = x => Number.isFinite(+x) ? +x : null;
function cleanLegs(legs) {
 if (!Array.isArray(legs) || !legs.length || legs.length > 8) return null;
 const out = [];
 for (const g of legs) {
  if (!g) return null;
  const dep = num(g.dep), arr = num(g.arr);
  if (dep == null || arr == null || arr < dep) return null;
  const s = x => trunc(String(x == null ? '' : x), 60);
  const lv = g.lv && typeof g.lv === 'object' ? {n: s(g.lv.n), cis: Array.isArray(g.lv.cis) ? g.lv.cis.slice(0, 6).map(s) : [], spoj: num(g.lv.spoj), line: s(g.lv.line), sys: s(g.lv.sys), city: s(g.lv.city), head: s(g.lv.head), odis: !!g.lv.odis} : null;
  const pts = Array.isArray(g.pts) ? g.pts.slice(0, 80).filter(q => Array.isArray(q) && q.length === 3 && q.every(Number.isFinite)) : [];
  const tz = typeof g.tz === 'string' && /^[A-Za-z]+(\/[A-Za-z_+-]+){1,2}$/.test(g.tz) && g.tz.length < 40 ? g.tz : undefined;
  out.push({kind: s(g.kind), line: s(g.line), from: s(g.from), to: s(g.to), head: s(g.head), dep, arr, lv, pts, cont: g.cont ? 1 : undefined, tz});
 }
 return out;
}
/* přepis řeči pro živý rozhovor s panem Linkou v prohlížečích bez rozpoznávání řeči (Firefox…):
   aplikace pošle krátkou nahrávku jedné věty (WAV 16 kHz, nejvýš ~25 s), Whisper na Workers AI ji přepíše.
   Nahrávka se nikam neukládá. */
async function aiStt(req, env, json, fail) {
 if (!env.AI) return fail(501, 'Přepis řeči potřebuje vazbu Workers AI (AI) u workeru.');
 const lim = limit(STT_HITS, req, +env.STT_IP_LIMIT || 80, false, env); if (lim) return fail(429, lim);
 const ct = (req.headers.get('content-type') || '').toLowerCase();
 if (!/^audio\//.test(ct)) return fail(415, 'Pošlete zvuk (audio/wav).');
 const buf = new Uint8Array(await req.arrayBuffer());
 if (buf.length < 800) return json({text: ''});
 if (buf.length > 1600000) return fail(413, 'Nahrávka je příliš dlouhá.');
 let bin = ''; for (let i = 0; i < buf.length; i += 32768) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 32768));
 const lang = (new URL(req.url).searchParams.get('lang') || '').slice(0, 2).toLowerCase();
 const input = {audio: btoa(bin), task: 'transcribe', vad_filter: true, condition_on_previous_text: false};
 if (/^[a-z]{2}$/.test(lang)) input.language = lang;
 let r; try { r = await env.AI.run(env.STT_MODEL || '@cf/openai/whisper-large-v3-turbo', input); } catch (e) { return fail(502, 'Přepis řeči se nepodařil.'); }
 const text = String((r && (r.text || (r.transcription_info && r.transcription_info.text))) || '').replace(/\s+/g, ' ').trim().slice(0, 600);
 return json({text});
}
/* hlas pana Linky: ElevenLabs s vlastním klíčem (tajná proměnná ELEVENLABS_API_KEY). Bez klíče aplikace mluví
   mužským hlasem telefonu. ELEVENLABS_VOICE = id jiného hlasu, TTS_IP_LIMIT = vět na adresu za 10 min,
   TTS_DAY_CHARS = přibližný strop znaků za den (počítá se zvlášť v každé instanci workeru). Stejná věta se bere z mezipaměti. */
const TTS_FLASH = new Set('en de pl es it fr pt hr sk cs uk ru bg ro el fi sv da no hu nl tr'.split(' '));
let TTS_DAY = {d: '', n: 0};
async function aiTts(req, env, ctx, h, fail) {
 if (!env.ELEVENLABS_API_KEY) return fail(501, 'Hlas není nastavený (chybí ELEVENLABS_API_KEY).');
 let b; try { b = JSON.parse(await req.text()); } catch (_) { return fail(400, 'Špatný požadavek.'); }
 const text = String(b.text || '').replace(/\s+/g, ' ').trim(), lang = String(b.lang || 'cs').slice(0, 2).toLowerCase();
 if (!text || text.length > 600) return fail(400, 'Text chybí nebo je delší než 600 znaků.');
 const voice = /^[A-Za-z0-9]{10,40}$/.test(env.ELEVENLABS_VOICE || '') ? env.ELEVENLABS_VOICE : 'JBFqnCBsd6RMkjVDRYzb';
 const model = TTS_FLASH.has(lang) ? 'eleven_flash_v2_5' : 'eleven_v3';
 const dig = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode([voice, model, lang, text].join('|'))))].map(x => x.toString(16).padStart(2, '0')).join('');
 const ck = new Request('https://tts.mhdgo/' + dig), cache = typeof caches !== 'undefined' && caches.default;
 const out = (body, hit) => new Response(body, {headers: Object.assign({'Content-Type': 'audio/mpeg', 'Cache-Control': 'private, max-age=86400', 'X-Cache': hit}, h)});
 if (cache) { const c = await cache.match(ck); if (c) return out(c.body, 'HIT'); }
 const lim = limit(TTS_HITS, req, +env.TTS_IP_LIMIT || 60, false, env); if (lim) return fail(429, lim);
 const day = new Date().toISOString().slice(0, 10); if (TTS_DAY.d !== day) TTS_DAY = {d: day, n: 0};
 if (TTS_DAY.n + text.length > (+env.TTS_DAY_CHARS || 20000)) return fail(429, 'Dnešní limit hlasu je vyčerpaný.');
 TTS_DAY.n += text.length;
 const body = {text, model_id: model}; if (model === 'eleven_flash_v2_5') body.language_code = lang;
 const r = await fetch('https://api.elevenlabs.io/v1/text-to-speech/' + voice + '?output_format=mp3_44100_64', {method: 'POST', headers: {'xi-api-key': env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json'}, body: JSON.stringify(body)});
 if (!r.ok) return fail(502, 'Hlas teď nefunguje (' + r.status + ').');
 const buf = await r.arrayBuffer();
 if (cache) ctx.waitUntil(cache.put(ck, new Response(buf, {headers: {'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=2592000'}})));
 return out(buf, 'MISS');
}
/* vyhledávače spojení dopravních svazů a zemí (EFA). Jen pevný seznam adres a jen hledání spojení;
   odpověď se 60 s drží v mezipaměti, ať se svazy zbytečně nezatěžují. */
const EFA = {mvv: 'https://efa.mvv-muenchen.de/ng/', vgn: 'https://efa.vgn.de/vgn/', vrr: 'https://efa.vrr.de/standard/', bw: 'https://www.efa-bw.de/nvbw3L/', gvh: 'https://app.efa.de/mdv_server/app_gvh/', rlp: 'https://mandanten.vrn.de/takt2/', vmv: 'https://fahrplanauskunft-mv.de/vmv3/', linz: 'https://www.linzag.at/linz2/'};
async function efa(reg, url, req, env, ctx, h, fail) {
 const base = Object.hasOwn(EFA, reg) && EFA[reg], q = url.searchParams, co = k => /^-?\d{1,2}\.\d{1,6}:\d{2}\.\d{1,6}$/.test(q.get(k) || '') ? q.get(k) : null;
 if (!base) return fail(404, 'Neznámá oblast.');
 const from = co('from'), to = co('to'), date = q.get('date') || '', time = q.get('time') || '';
 if (!from || !to || !/^\d{8}$/.test(date) || !/^\d{4}$/.test(time)) return fail(400, 'Špatný požadavek.');
 const u = base + 'XML_TRIP_REQUEST2?' + new URLSearchParams({outputFormat: 'rapidJSON', version: '10.4.18.18', language: 'de', coordOutputFormat: 'WGS84[dd.ddddd]', type_origin: 'coord', name_origin: from + ':WGS84[dd.ddddd]', type_destination: 'coord', name_destination: to + ':WGS84[dd.ddddd]',
  itdDate: date, itdTime: time, itdTripDateTimeDepArr: 'dep', calcNumberOfTrips: '6', useRealtime: '1', locationServerActive: '1'});
 const ck = new Request(u), cache = typeof caches !== 'undefined' && caches.default, H = Object.assign({'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60'}, h);
 if (cache) { const c = await cache.match(ck); if (c) return new Response(c.body, {headers: H}); }
 const lim = limit(EFA_HITS, req, 60, false, env); if (lim) return fail(429, lim);
 const ctl = new AbortController(), to_ = setTimeout(() => ctl.abort(), 12000); let t = '';
 try { const r = await fetch(u, {signal: ctl.signal, headers: {'User-Agent': 'mhdgo-worker/1.0', Accept: 'application/json'}}); if (!r.ok) return fail(502, reg + ' HTTP ' + r.status); t = await r.text(); JSON.parse(t); }
 catch (_) { return fail(502, 'Zdroj ' + reg + ' neodpovídá.'); } finally { clearTimeout(to_); }
 if (cache) ctx.waitUntil(cache.put(ck, new Response(t, {headers: {'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60'}})));
 return new Response(t, {headers: H});
}
async function pushApi(p, req, env, ctx, json, fail, url) {
 if (p === '/push/klic') { const v = await vapid(env); return json({klic: v.pub}); }
 if (p === '/push/stav') {
  const st = JSON.parse(await kvGet(env, 'stav') || '{}'), n = await env.DB.prepare('SELECT COUNT(*) AS n FROM alerts').first();
  let v = false; try { v = !!(await vapid(env)).pub; } catch (_) {}
  return json({db: true, vapid: v, fcm: !!env.FCM_SA, ntfy: ntfyHosts(env), cron: st.at ? new Date(st.at).toISOString() : null, cronOk: !!st.at && Date.now() - st.at < 180e3, alerts: n ? n.n : 0, live: st.live || null, odis: st.odis || null, sent: st.sent || 0});
 }
 if (req.method !== 'POST') return fail(405, 'Použij POST.');
 /* zpoždění si aplikace pro Android obnovuje každou minutu cesty – má vlastní, volnější limit */
 const lim = p === '/push/zpozdeni' ? limit(DL_HITS, req, 300, false, env) : limit(AUTH_HITS, req, 60, false, env); if (lim) return fail(429, 'Příliš mnoho požadavků.');
 const b = await req.json().catch(() => null); if (!b) return fail(400, 'Neplatný požadavek.');
 if (p === '/push/zpozdeni') {
  const legs = cleanLegs(b.legs); if (!legs) return fail(400, 'Neplatné spojení.');
  return json({dl: await delaysNow(env, legs, Array.isArray(b.dl) ? b.dl : [], Date.now())});
 }
 if (p === '/push/zrusit') {
  if (typeof b.endpoint !== 'string') return fail(400, 'Chybí endpoint.');
  await env.DB.prepare('DELETE FROM alerts WHERE ep = ? AND id = ?').bind(b.endpoint, String(b.id || '')).run();
  return json({ok: true});
 }
 if (!validSub(b.sub, env)) return fail(400, b.sub && b.sub.fcm ? 'Server nemá nastavený Firebase (tajemství FCM_SA).' : b.sub && b.sub.ntfy ? 'Neplatná adresa ntfy (server ntfy není povolený).' : 'Neplatný odběr oznámení.');
 const ep = epOf(b.sub);
 if (p === '/push/test') {
  const tx = cleanTx(b.tx), st = await sendPush(env, b.sub, {title: Tx(tx, 'Oznámení mhdGO fungují'), body: Tx(tx, 'Upozornění na odjezd přijde i po zavření aplikace.'), tag: 'mhdgo-test', dark: !!b.dark, until: Date.now() + 10 * 60e3}, {ttl: 300});
  return st >= 200 && st < 300 ? json({ok: true}) : fail(502, 'Push služba odpověděla ' + st);
 }
 if (p === '/push/cesta') {
  const legs = cleanLegs(b.legs), id = String(b.id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  if (!legs || !id) return fail(400, 'Neplatné spojení.');
  const lead = Math.min(120, Math.max(0, Math.round(+b.lead || 10)));
  const last = legs[legs.length - 1];
  if (last.arr < Date.now() - 300e3) return fail(400, 'Spojení už proběhlo.');
  const cfg = {lead, exit: !!b.exit, dark: !!b.dark, legs, dl: Array.isArray(b.dl) ? b.dl.slice(0, 8).map(x => num(x)) : [], tx: cleanTx(b.tx)};
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM alerts WHERE ep = ?').bind(ep).first();
  if (n && n.n >= 20) return fail(429, 'Příliš mnoho upozornění najednou.');
  const old = await env.DB.prepare('SELECT f FROM alerts WHERE ep = ? AND id = ?').bind(ep, id).first();
  await env.DB.prepare('INSERT INTO alerts (ep, id, sub, cfg, f, t0, t1) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(ep, id) DO UPDATE SET sub = excluded.sub, cfg = excluded.cfg, t0 = excluded.t0, t1 = excluded.t1')
   .bind(ep, id, JSON.stringify(b.sub), JSON.stringify(cfg), old ? old.f : '{}', legs[0].dep - (lead + 1) * 60e3, last.arr + 120 * 60e3).run();
  return json({ok: true, id});
 }
 return fail(404, 'Not found');
}

/* ---------- texty oznámení ---------- */
const TZ = 'Europe/Prague';
const HMF = new Map();
/* čas v pásmu zastávky (spojení mimo ČR mají tz u jízdy), jinak pražský */
const hm = (ms, tz) => { const k = tz || TZ; if (!HMF.has(k)) { try { HMF.set(k, new Intl.DateTimeFormat('cs-CZ', {timeZone: k, hour: 'numeric', minute: '2-digit'})); } catch (_) { HMF.set(k, new Intl.DateTimeFormat('cs-CZ', {timeZone: TZ, hour: 'numeric', minute: '2-digit'})); } } return HMF.get(k).format(new Date(ms)); };
const minOf = ms => Math.floor(ms / 60000);
/* texty v jazyce aplikace: aplikace posílá překlady šablon v tx (chybí → česky) */
const TXK = ['za {0} min odjezd', 'teď odjezd', 'za {0} min příjezd', 'teď příjezd', 'za {0} min přestup', 'teď přestup', 'za {0} min pokračuje jako {1}', 'teď pokračuje jako {1}',
 'včas', 'zpoždění {0} min', 'příjezd do cíle', 'pak {0}', 'Vlak', 'Lanovka', 'Loď', 'Oznámení mhdGO fungují', 'Upozornění na odjezd přijde i po zavření aplikace.'];
const cleanTx = tx => { if (!tx || typeof tx !== 'object') return undefined; const o = {}; for (const k of TXK) if (typeof tx[k] === 'string' && tx[k].length <= 120) o[k] = tx[k].replace(/[<>\n]/g, ''); return Object.keys(o).length ? o : undefined; };
const Tx = (tx, k, ...a) => ((tx && tx[k]) || k).replace(/\{(\d+)\}/g, (x, n) => a[n] != null ? a[n] : x);
/* u přestupního spojení: aktuální jízda a za ní ta další, každá s vlastními časy
   „Bus 243 / 10:57 Opava, Nemocnice → 11:02 Opava, Východní nádraží / pak 201 / 11:04 … → 11:06 …“ */
const tmx = (ms, dd, tz) => hm(ms, tz) + (dd > 0 ? ' (+' + dd + ')' : '');
const legLine = (g, dd) => tmx(g.dep, dd, g.tz) + ' ' + g.from + ' → ' + tmx(g.arr, dd, g.tz) + ' ' + g.to;
export function alertState(cfg, now, delays) {
 const L = cfg.legs, tx = cfg.tx, d = i => delays[i] == null ? null : Math.round(delays[i]), pos = x => Math.max(0, x || 0);
 const nowM = minOf(now), multi = L.length > 1;
 const stavTxt = d => d == null ? '' : d <= 0 ? Tx(tx, 'včas') : Tx(tx, 'zpoždění {0} min', d);
 const zaT = (m, ph, x) => Tx(tx, (m <= 0 ? 'teď ' : 'za {0} min ') + ph, m, x);
 const kindT = k => k ? Tx(tx, k) : '';
 const lowK = k => { const v = kindT(k); return v === k ? v.toLowerCase() : v; };   /* česky malým písmenem, v překladu jak je (Zug) */
 const nextLab = (g, nx) => (nx.kind && nx.kind !== g.kind ? lowK(nx.kind) + ' ' : '') + nx.line;
 const trip = i => { const g = L[i], nx = L[i + 1]; return (g.kind ? kindT(g.kind) + ' ' : '') + g.line + '\n' + legLine(g, pos(d(i))) + (nx ? '\n' + Tx(tx, 'pak {0}', nextLab(g, nx)) + '\n' + legLine(nx, pos(d(i + 1))) : ''); };
 for (let i = 0; i < L.length; i++) {
  const g = L[i], di = d(i), depM = minOf(g.dep) + pos(di), arrM = minOf(g.arr) + pos(di);
  if (nowM <= depM && !g.cont) {   /* cont: vůz pokračuje z předchozí jízdy, cestující sedí dál */
   const m = depM - nowM, st = stavTxt(di);
   return {phase: i ? 'prestup-odjezd' : 'odjezd', i, m, title: zaT(m, 'odjezd') + (st ? ' ' + st : ''),
    body: multi ? trip(i) : (g.kind ? kindT(g.kind) + ' ' : '') + g.line + '\n' + tmx(g.dep, pos(di), g.tz) + ' ' + g.from + '\n' + tmx(g.arr, pos(di), g.tz) + ' ' + g.to};
  }
  if (nowM < arrM) {
   const m = arrM - nowM, st = stavTxt(di), nx = L[i + 1];
   return {phase: nx ? 'jizda-prestup' : 'jizda', i, m, title: (nx ? (nx.cont ? zaT(m, 'pokračuje jako {1}', nextLab(g, nx)) : zaT(m, 'přestup')) : zaT(m, 'příjezd')) + (st ? ' ' + st : ''),
    body: multi ? trip(i) : '→ ' + tmx(g.arr, pos(di), g.tz) + ' ' + g.to};
  }
 }
 const g = L[L.length - 1];
 return {phase: 'cil', i: L.length - 1, m: 0, title: Tx(tx, 'příjezd do cíle'), body: hm(g.arr) + ' ' + g.to};
}

/* ---------- živá zpoždění pro oznámení ---------- */
const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const dist = (a, b, c, d) => { const R = 6371000, p = Math.PI / 180, x = (d - b) * p * Math.cos((a + c) / 2 * p), y = (c - a) * p; return R * Math.sqrt(x * x + y * y); };
async function getJson(env, bind, url, ms) {
 const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms || 8000);
 try {
  const r = bind ? await bind.fetch(url, {signal: ctl.signal}) : await fetch(url, {signal: ctl.signal, cf: {cacheTtl: 0}});
  if (!r.ok) throw Error('HTTP ' + r.status);
  return await r.json();
 } finally { clearTimeout(t); }
}
/* plánovaná poloha spoje v minutě t (pts = [[lat, lon, min od odjezdu z první zastávky úseku]]) */
function planPos(g, t) {
 const P = g.pts; if (!P || !P.length) return null;
 const m = (t - g.dep) / 60000;
 if (m <= P[0][2]) return [P[0][0], P[0][1]];
 for (let i = 1; i < P.length; i++) if (m <= P[i][2]) { const a = P[i - 1], b = P[i], f = (m - a[2]) / ((b[2] - a[2]) || 1); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; }
 const z = P[P.length - 1]; return [z[0], z[1]];
}
function matchDelay(g, live, now) {
 const lv = g.lv; if (!lv) return undefined;
 if (lv.n) { const t = (live.trains || []).find(x => String(x.num) === lv.n); return t ? (t.delay == null ? null : +t.delay) : undefined; }
 const V = live.vehicles || [];
 for (const v of V) {
  if (lv.spoj && v.spoj && +v.spoj === lv.spoj && ((v.cis && lv.cis.includes(String(v.cis))) || (v.src === 'PID' && String(v.line) === lv.line) || (v.city && lv.city && v.city === lv.city && String(v.line) === lv.line)))
   return v.delay == null ? null : +v.delay;
 }
 /* bez přesného klíče: stejná linka a směr, nejblíž plánované poloze posunuté o hlášené zpoždění */
 let best = null, bd = 1e9;
 const hf = fold(lv.head || g.head).split(' ').pop();
 for (const v of V) {
  if (String(v.line) !== lv.line || (v.cis && v.spoj) || v.delay == null) continue;
  const q = planPos(g, now - Math.max(-5, +v.delay) * 60000); if (!q) continue;
  const vf = fold(v.head), ok = !hf || vf.includes(hf);
  const dd = dist(v.lat, v.lon, q[0], q[1]) * (ok ? 1 : 4);
  if (dd < bd) { bd = dd; best = v; }
 }
 return best && bd < 2500 ? +best.delay : undefined;
}
function bboxOf(g, pad) {
 let s = 90, w = 180, n = -90, e = -180;
 for (const q of (g.pts || [])) { s = Math.min(s, q[0]); n = Math.max(n, q[0]); w = Math.min(w, q[1]); e = Math.max(e, q[1]); }
 if (s > n) return null;
 return [w - pad, s - pad, e + pad, n + pad].map(x => x.toFixed(2)).join(',');
}

const areaOf = g => !g || !g.lv ? null : g.lv.n ? 'trains' : bboxOf(g, .04);
const liveNow = (env, bb) => { const base = String(env.LIVE_URL || 'https://mhdgo-live.prerekhu.workers.dev/').replace(/\/?$/, '/');
 return getJson(env, env.LIVE, bb === 'trains' ? base + '?bbox=12,48.5,18.9,51.1' : base + '?bbox=' + bb + '&trains=0', 9000); };
async function odisNow(env) {
 const url = env.ODIS_URL == null ? 'https://opavago.prerekhu.workers.dev/' : env.ODIS_URL, out = []; if (!url) return out;
 const j = await getJson(env, env.ODIS, url, 8000), list = Array.isArray(j) ? j : (j.transmitters || j.odis || []);
 for (const t of list) {
  if (!t || !Number.isFinite(t.x) || t.cat === 1 || (t.t && t.t !== 'H')) continue;
  const f = String(t.cn || '').split('|'), cis = /^\d{6}$/.test(f[0]) ? f[0] : '';
  out.push({src: 'ODIS', cis, line: cis ? String(+cis.slice(3)) : f[0], spoj: +f[2] || 0, lat: t.x, lon: t.y, delay: Number.isFinite(t.dm) ? t.dm : null, head: f[9] || ''});
 }
 return out;
}
/* zpoždění aktuální jízdy (aplikace pro Android si o něj říká sama, i bez Firebase); neznámé zůstává, jak bylo */
export async function delaysNow(env, legs, dl, now) {
 const out = legs.map((_, i) => dl[i] == null ? null : num(dl[i])), i = alertState({legs}, now, out).i, g = legs[i], bb = areaOf(g);
 if (!g || !g.lv || now < g.dep - 45 * 60e3) return out;
 const [src, od] = await Promise.all([bb ? liveNow(env, bb).catch(() => null) : null, g.lv.odis ? odisNow(env).catch(() => []) : []]);
 const d = matchDelay(g, {trains: src ? src.trains || [] : [], vehicles: (src ? src.vehicles || [] : []).concat(od)}, now);
 if (d != null) out[i] = Math.round(d);
 return out;
}

/* ---------- každou minutu (Cron Trigger) ---------- */
export async function pushTick(env, nowArg) {
 const now = nowArg || Date.now();
 const rows = (await env.DB.prepare('SELECT * FROM alerts WHERE t0 <= ?').bind(now + 30e3).all()).results || [];
 const stat = {at: now, sent: 0, live: null, odis: null};
 if (!rows.length) { await kvSet(env, 'stav', JSON.stringify(stat)); return stat; }
 const jobs = [];
 for (const r of rows) {
  let cfg, f, sub; try { cfg = JSON.parse(r.cfg); f = JSON.parse(r.f || '{}'); sub = JSON.parse(r.sub); } catch (_) { jobs.push({r, drop: true}); continue; }
  if (now > r.t1) { jobs.push({r, drop: true}); continue; }
  jobs.push({r, cfg, f, sub});
 }
 /* živá data: jeden dotaz na oblast aktuálního úseku každého upozornění */
 const need = new Map(); let odis = false;
 for (const j of jobs) {
  if (j.drop) continue;
  const st0 = alertState(j.cfg, now, j.cfg.dl || []), g = j.cfg.legs[st0.i];
  j.li = st0.i;
  if (!g || !g.lv || st0.phase === 'cil') continue;
  if (g.lv.odis) odis = true;
  const bb = g.lv.n ? 'trains' : bboxOf(g, .04);
  if (bb && !need.has(bb)) need.set(bb, null);
 }
 await Promise.all([...need.keys()].slice(0, 30).map(async bb => {
  try {
   need.set(bb, await liveNow(env, bb)); stat.live = 'ok';
  } catch (e) { stat.live = 'chyba: ' + String(e.message || e).slice(0, 80); }
 }));
 let odisList = [];
 if (odis) { try { odisList = await odisNow(env); stat.odis = 'ok'; } catch (e) { stat.odis = 'chyba: ' + String(e.message || e).slice(0, 80); } }
 const sends = [], writes = [];
 for (const j of jobs) {
  if (j.drop) { writes.push(env.DB.prepare('DELETE FROM alerts WHERE ep = ? AND id = ?').bind(j.r.ep, j.r.id)); continue; }
  const {cfg, f, sub} = j, delays = (cfg.dl || []).slice();
  const g = cfg.legs[j.li];
  if (g && g.lv) {
   const src = g.lv.n ? need.get('trains') : need.get(bboxOf(g, .04));
   const live = {trains: src ? src.trains || [] : [], vehicles: (src ? src.vehicles || [] : []).concat(g.lv.odis ? odisList : [])};
   const d = matchDelay(g, live, now);
   if (d !== undefined) delays[j.li] = d;
   if (d != null && d !== cfg.dl[j.li]) { cfg.dl[j.li] = d; j.dirty = true; }
  }
  const s = alertState(cfg, now, delays);
  let loud = false;
  if (s.phase === 'odjezd') {
   if (s.m > cfg.lead) continue;               /* ještě není čas */
   if (!f.lead) { f.lead = 1; loud = true; }
   else if (s.m <= 1 && !f.j1 && cfg.lead > 2) { f.j1 = 1; loud = true; }
  } else if (s.phase === 'jizda' || s.phase === 'jizda-prestup') {
   if (cfg.exit && s.m <= 2 && !f['v' + s.i]) { f['v' + s.i] = 1; loud = true; }
  } else if (s.phase === 'prestup-odjezd') {
   if (cfg.exit && s.m <= 1 && !f['p' + s.i]) { f['p' + s.i] = 1; loud = true; }
  } else if (s.phase === 'cil') {
   if (f.cil) { writes.push(env.DB.prepare('DELETE FROM alerts WHERE ep = ? AND id = ?').bind(j.r.ep, j.r.id)); continue; }
   f.cil = 1; loud = !!cfg.exit;
  }
  /* until: když další zpráva nepřijde (server, síť), oznámení v aplikaci pro Android samo zmizí a nezůstane viset */
  const msg = {title: s.title, body: s.body, tag: 'mhdgo-' + j.r.id, silent: !loud, renotify: loud, dark: !!cfg.dark, ts: now, phase: s.phase, until: now + (s.phase === 'cil' ? 3 : 5) * 60e3, dl: delays};
  sends.push(sendPush(env, sub, msg, {topic: 'mg' + j.r.id, ttl: 75}).then(st => {
   stat.sent++;
   if (st === 404 || st === 410) writes.push(env.DB.prepare('DELETE FROM alerts WHERE ep = ?').bind(j.r.ep));
  }).catch(() => {}));
  if (loud || j.dirty || s.phase === 'cil') writes.push(env.DB.prepare('UPDATE alerts SET f = ?, cfg = ? WHERE ep = ? AND id = ?').bind(JSON.stringify(f), JSON.stringify(cfg), j.r.ep, j.r.id));
 }
 await Promise.all(sends);
 if (writes.length) await env.DB.batch(writes);
 await kvSet(env, 'stav', JSON.stringify(stat));
 return stat;
}

/* =====================================================================
   pomocné
   ===================================================================== */
function corsHeaders(req, env) {
 const o = req.headers.get('Origin') || '*', list = allowed(env);
 return {'Access-Control-Allow-Origin': list.length ? (list.includes(o) ? o : list[0]) : '*', 'Vary': 'Origin',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  'Access-Control-Allow-Headers': req.headers.get('Access-Control-Request-Headers') || 'authorization, content-type, anthropic-version, anthropic-beta, x-api-key',
  'Access-Control-Max-Age': '86400'};
}
const allowed = env => String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
function originOk(req, env) { const list = allowed(env); if (!list.length) return true; const o = req.headers.get('Origin'); return !o || list.includes(o); }
function safeEq(a, b) { a = String(a || ''); b = String(b || ''); let r = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) r |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return r === 0; }
function limit(map, req, per, hourly, env) {
 const now = Date.now(), ip = req.headers.get('cf-connecting-ip') || 'x';
 const a = (map.get(ip) || []).filter(t => now - t < 600000);
 if (a.length >= per) return 'Too many requests from this address, try again in a few minutes';
 if (hourly) {
  const hour = +(env && env.AI_HOUR_LIMIT) || 600;
  if (now - HOUR.t > 3600000) HOUR = {t: now, n: 0};
  if (HOUR.n >= hour) return 'The advisor is busy, try again later';
  HOUR.n++;
 }
 a.push(now); map.set(ip, a);
 if (map.size > 5000) map.clear();
 return '';
}
