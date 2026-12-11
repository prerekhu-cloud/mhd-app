/**
 * mhdGO – pan Linka (AI rádce) – Cloudflare Worker
 *
 * Stejně jako Pávek v OpavaGO: klíč k AI je jen tady na Cloudflare, aplikace žádný klíč nepotřebuje
 * a pan Linka funguje všem uživatelům automaticky.
 *
 * NASAZENÍ (přes web, bez instalace):
 *  1. dash.cloudflare.com → Workers & Pages → Create → Create Worker
 *     → název přesně „mhdgo-linka“ (aplikace ho hledá na https://mhdgo-linka.prerekhu.workers.dev/) → Deploy.
 *  2. Edit code → smaž celý obsah editoru → vlož celý tento soubor → Deploy.
 *  3. Settings → Variables and Secrets → Add:
 *       typ Secret, název ANTHROPIC_API_KEY, hodnota = klíč z console.anthropic.com (začíná sk-ant-) → Deploy.
 *  4. (volitelně) Add → typ Text, název MAPBOX_TOKEN, hodnota = Mapbox token pk.… (stejný jako v OpavaGO)
 *     → mapa a 3D mapa v mhdGO pak jedou přes Mapbox i ve verzi z GitHubu, kde token být nesmí.
 *  5. Ověření: otevři https://mhdgo-linka.prerekhu.workers.dev/ai/status → {"enabled":true,"open":true,…}
 *  6. Doporučeno: v console.anthropic.com → Limits nastav měsíční limit útraty.
 *
 * Volitelné proměnné:
 *  AI_MODEL       vynutí model (výchozí podle aplikace claude-opus-5-5; levnější: claude-sonnet-5-5, claude-haiku-5-5)
 *  AI_CODE        (Secret) přístupový kód – pak rádce funguje jen tomu, kdo kód zadá; bez něj je otevřený všem
 *  AI_IP_LIMIT    dotazů z jedné IP adresy za 10 minut (výchozí 40)
 *  AI_HOUR_LIMIT  dotazů za hodinu na instanci workeru (výchozí 600)
 *  ALLOWED_ORIGINS čárkami oddělené adresy, ze kterých smí aplikace volat (např. https://prerekhu-cloud.github.io);
 *                 bez ní smí odkudkoli (i soubor otevřený z disku nebo z Netlify)
 *
 * Co worker propustí: jen streamované dotazy pana Linky (jeho systémová výzva a nástroje aplikace), povolené modely
 * a omezený počet tokenů – není to obecná brána na Claude API. Klíč se do aplikace nikdy nedostane.
 *
 * Rozhraní (stejné jako /ai u workeru mhdgo-live, aplikace používá oficiální Anthropic SDK s baseURL …/ai):
 *  GET  /ai/status        → {enabled, open, code, model, mapbox}
 *  POST /ai/v1/messages   → průchozí proxy na https://api.anthropic.com/v1/messages (SSE stream)
 */
const AI_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']);
const AI_TOOLS = new Set(['plan_trip', 'get_departures', 'nearby_stops', 'walking_route', 'get_weather', 'get_ticket_info', 'list_favorites', 'web_search']);
const SYSTEM_PREFIX = 'Jsi Rádce mhdGO';
const HITS = new Map(); let HOUR = {t: 0, n: 0};

export default {
 async fetch(req, env) {
  const url = new URL(req.url), h = corsHeaders(req, env);
  const json = (o, st) => new Response(JSON.stringify(o), {status: st || 200, headers: Object.assign({'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'}, h)});
  const err = (st, type, message) => json({type: 'error', error: {type, message}}, st);
  if (req.method === 'OPTIONS') return new Response(null, {headers: h});
  if (!originOk(req, env)) return err(403, 'permission_error', 'Origin not allowed');
  const on = !!env.ANTHROPIC_API_KEY, open = on && !env.AI_CODE;
  const mapbox = env.MAPBOX_TOKEN && /^pk\./.test(env.MAPBOX_TOKEN) ? env.MAPBOX_TOKEN : null;

  if (url.pathname === '/' && req.method === 'GET') return new Response('mhdGO – pan Linka (AI rádce). Stav: ' + (on ? 'zapnutý' : 'chybí tajemství ANTHROPIC_API_KEY') + '\n', {headers: Object.assign({'Content-Type': 'text/plain; charset=utf-8'}, h)});
  if (url.pathname === '/ai/status' || url.pathname === '/status') return json({enabled: on, open, code: on && !open, model: env.AI_MODEL || null, mapbox});
  if (url.pathname === '/config') return json({mapbox});
  if (url.pathname !== '/ai/v1/messages' || req.method !== 'POST') return err(404, 'not_found_error', 'Not found');
  if (!on) return err(403, 'permission_error', 'AI advisor is not enabled on this worker (missing ANTHROPIC_API_KEY)');
  if (!open) {
   const auth = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '') || req.headers.get('x-api-key') || '';
   if (!safeEq(auth, env.AI_CODE)) return err(401, 'authentication_error', 'Invalid access code');
  }
  const raw = await req.text();
  if (raw.length > 400000) return err(413, 'request_too_large', 'Request too large');
  let body; try { body = JSON.parse(raw); } catch (_) { return err(400, 'invalid_request_error', 'Invalid JSON'); }
  if (env.AI_MODEL) body.model = env.AI_MODEL;
  if (!AI_MODELS.has(body.model)) return err(400, 'invalid_request_error', 'Model not allowed');
  if (!body.stream) return err(400, 'invalid_request_error', 'Only streaming requests are allowed');
  const sys = typeof body.system === 'string' ? body.system : Array.isArray(body.system) ? body.system.map(b => b && b.text || '').join('') : '';
  if (!sys.startsWith(SYSTEM_PREFIX)) return err(403, 'permission_error', 'Only the mhdGO advisor may use this worker');
  if (!Array.isArray(body.tools) || body.tools.some(t => !t || !AI_TOOLS.has(t.name))) return err(403, 'permission_error', 'Tools not allowed');
  for (const t of body.tools) if (t.name === 'web_search') t.max_uses = Math.min(+t.max_uses || 3, 3);
  if (!Array.isArray(body.messages) || body.messages.length > 80) return err(400, 'invalid_request_error', 'Too many messages');
  if (open) { const lim = limit(req, env); if (lim) return err(429, 'rate_limit_error', lim); }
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
};

function corsHeaders(req, env) {
 const o = req.headers.get('Origin') || '*', list = allowed(env);
 return {'Access-Control-Allow-Origin': list.length ? (list.includes(o) ? o : list[0]) : '*', 'Vary': 'Origin',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': req.headers.get('Access-Control-Request-Headers') || 'authorization, content-type, anthropic-version, anthropic-beta, x-api-key',
  'Access-Control-Max-Age': '86400'};
}
const allowed = env => String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
function originOk(req, env) { const list = allowed(env); if (!list.length) return true; const o = req.headers.get('Origin'); return !o || list.includes(o); }
function safeEq(a, b) { a = String(a || ''); b = String(b || ''); let r = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) r |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return r === 0; }
function limit(req, env) {
 const now = Date.now(), ip = req.headers.get('cf-connecting-ip') || 'x', per = +env.AI_IP_LIMIT || 40, hour = +env.AI_HOUR_LIMIT || 600;
 const a = (HITS.get(ip) || []).filter(t => now - t < 600000);
 if (a.length >= per) return 'Too many requests from this address, try again in a few minutes';
 if (now - HOUR.t > 3600000) HOUR = {t: now, n: 0};
 if (HOUR.n >= hour) return 'The advisor is busy, try again later';
 a.push(now); HITS.set(ip, a); HOUR.n++;
 if (HITS.size > 5000) HITS.clear();
 return '';
}
