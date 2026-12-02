/**
 * api/app.js · la app entera pasa por acá (página y llamadas), sin que el navegador hable con Google
 * VERSIÓN: 2026-12-02 v1
 *
 * Por qué: en Android, Chrome entra a la web con todas las cuentas de Google del teléfono. Con más de una, Google se
 * confunde y en vez de la app muestra «No se pudo abrir el archivo en este momento». Acá Vercel le habla a la app de
 * Apps Script sin cookies (como en incógnito), así que anda igual con cualquier cantidad de cuentas.
 *
 * - GET /app (vercel.json lo manda acá): la página de la app. Apps Script (Puente.gs) la arma; acá se le agrega lo que
 *   antes ponía Google (título, viewport, íconos) y el reemplazo de google.script.run, que manda cada llamada a POST.
 *   La página es la misma para todos (no lleva datos de nadie): se guarda 30 segundos para que abra más rápido.
 *   /app?fresco=1 la pide de nuevo sí o sí (para ver enseguida una versión recién publicada).
 * - POST /api/app { fn, args }: una llamada (api, ingresar, crearCuenta…). Se la pasa a Apps Script y devuelve
 *   { ok: true, r } o { ok: false, error } con el mismo texto de error que daba google.script.run.
 * - GET /api/app?estado=1: revisa la conexión con Apps Script (para probar después de instalar). No muestra claves.
 *
 * Usa las mismas variables de entorno que api/telegram.js: PUENTE_CLAVE y APPS_SCRIPT_URL.
 * Nunca se anotan en el registro los datos de las llamadas (ahí viajan la sesión y el PIN): solo el nombre de la función.
 */

const VERSION = 'v1';
const PAGINA_MS = 30000;            // cuánto se reusa la página ya armada
const PAGINA_VIEJA_MS = 86400000;   // si Apps Script no responde, se muestra la última que haya de hasta un día
const ESPERA_LLAMADA_MS = 55000;    // vercel.json le da 60 s a la función
const ESPERA_PAGINA_MS = 25000;
const MAX_CUERPO = 4 * 1024 * 1024; // Vercel acepta hasta 4,5 MB

let PAGINA = { html: '', titulo: '', t: 0 };

const SIN_CONEXION = 'No hay conexión con el servidor en este momento. Probá de nuevo en unos segundos.';

function esc(t) { return String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

// Pedido a Apps Script (doPost → Puente.gs). Devuelve el JSON que respondió, o tira un error con lo que se sabe.
async function alApp(puente, ms) {
  const env = process.env;
  if (!env.PUENTE_CLAVE || !env.APPS_SCRIPT_URL) throw Object.assign(new Error('Faltan PUENTE_CLAVE o APPS_SCRIPT_URL en las variables de entorno de Vercel'), { config: true });
  const ctl = new AbortController(), reloj = setTimeout(function () { ctl.abort(); }, ms);
  try {
    // Apps Script responde con una redirección: fetch la sigue sola y trae lo que devolvió doPost.
    const r = await fetch(String(env.APPS_SCRIPT_URL).trim(), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'follow', signal: ctl.signal,
      body: JSON.stringify({ clave: env.PUENTE_CLAVE, puente: puente })
    });
    const texto = await r.text();
    let j = null;
    try { j = JSON.parse(texto); } catch (e) { j = null; }
    if (j && j.p === 1) {
      if (!j.ok && j.error === 'PUENTE_CLAVE') throw Object.assign(new Error('La clave del puente no coincide: PUENTE_CLAVE en Vercel tiene que ser igual a TELEGRAM_PUENTE_CLAVE en Apps Script'), { config: true });
      return j;
    }
    if (j) throw Object.assign(new Error('Apps Script no reconoce el pedido: falta Puente.gs (o publicar la nueva versión), o la línea en doPost, o la clave no coincide'), { config: true });
    const titulo = (texto.match(/<title>([\s\S]*?)<\/title>/i) || [, ''])[1].trim();
    const visible = texto.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
    throw new Error('Apps Script respondió ' + r.status + ' sin JSON · ' + titulo + ' · ' + visible);
  } catch (e) {
    if (e && e.name === 'AbortError') throw new Error('Apps Script no respondió en ' + Math.round(ms / 1000) + ' s');
    throw e;
  } finally { clearTimeout(reloj); }
}

/* ---------- Lo que se le agrega a la página ---------- */

// Reemplazo de google.script (run, url, history, host). Corre antes que todo lo de la app.
const CLIENTE = String(function () {
  'use strict';
  var URL_API = '/api/app';
  var SIN_RED = 'NetworkError: no hay conexión. Revisá la señal y probá de nuevo.';
  var CONOCIDAS = ['api', 'ingresar', 'crearCuenta', 'pedirRecuperarPin', 'pedirRecordarUsuario', 'revisarEnlace',
    'cambiarPinConEnlace', 'trObtener', 'trTraducir', 'visitaOrigen'];

  // ?r= (enlace del correo para el PIN) y ?ref= (de qué red vino): Index.html los toma de acá.
  var q0 = new URLSearchParams(location.search);
  var ref = String(q0.get('ref') || '').trim().toLowerCase();
  var r = String(q0.get('r') || '').trim();
  window.PUENTE = { ref: /^[a-z0-9_-]{1,30}$/.test(ref) ? ref : '', r: /^[a-f0-9]{64}$/.test(r) ? r : '', version: '__VERSION__' };

  function despues(fn, a, b) { setTimeout(function () { fn(a, b); }, 0); }

  function formularioAObjeto(f) {
    var o = {};
    Array.prototype.forEach.call(f.elements, function (el) {
      if (!el.name || el.disabled || el.type === 'file') return;
      if ((el.type === 'checkbox' || el.type === 'radio') && !el.checked) return;
      if (el.tagName === 'SELECT' && el.multiple) { o[el.name] = Array.prototype.filter.call(el.options, function (x) { return x.selected; }).map(function (x) { return x.value; }); return; }
      if (o[el.name] === undefined) o[el.name] = el.value;
      else o[el.name] = [].concat(o[el.name], el.value);
    });
    return o;
  }
  function preparar(a) { return typeof HTMLFormElement !== 'undefined' && a instanceof HTMLFormElement ? formularioAObjeto(a) : a; }

  function llamar(fn, args, h) {
    var fallo = function (msj) {
      var e = new Error(msj);
      if (h.mal) despues(h.mal, e, h.obj); else console.error('google.script.run.' + fn + ': ' + msj);
    };
    var cuerpo;
    try { cuerpo = JSON.stringify({ fn: fn, args: args.map(preparar) }); }
    catch (e) { fallo('No se pudo mandar el pedido: ' + e.message); return; }
    fetch(URL_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: cuerpo, credentials: 'same-origin', cache: 'no-store' })
      .then(function (res) {
        return res.text().then(function (t) { var j = null; try { j = JSON.parse(t); } catch (e) {} return { estado: res.status, j: j }; });
      })
      .then(function (x) {
        if (x.j && x.j.ok) { if (h.ok) despues(h.ok, x.j.r, h.obj); return; }
        fallo(x.j && x.j.error ? x.j.error : 'No hay conexión con el servidor en este momento (' + x.estado + '). Probá de nuevo.');
      }, function () { fallo(SIN_RED); });
  }

  function corredor(h) {
    var base = {
      withSuccessHandler: function (f) { return corredor({ ok: f, mal: h.mal, obj: h.obj }); },
      withFailureHandler: function (f) { return corredor({ ok: h.ok, mal: f, obj: h.obj }); },
      withUserObject: function (o) { return corredor({ ok: h.ok, mal: h.mal, obj: o }); }
    };
    var funcion = function (nombre) { return function () { llamar(nombre, Array.prototype.slice.call(arguments), h); }; };
    if (typeof Proxy === 'function') {
      return new Proxy(base, { get: function (t, k) {
        if (k in t) return t[k];
        if (typeof k !== 'string' || k === 'then' || k === 'toJSON') return undefined;
        return funcion(k);
      } });
    }
    CONOCIDAS.forEach(function (n) { base[n] = funcion(n); });
    return base;
  }

  function ubicacion() {
    var q = new URLSearchParams(location.search), parameter = {}, parameters = {};
    q.forEach(function (v, k) { if (!(k in parameter)) parameter[k] = v; (parameters[k] = parameters[k] || []).push(v); });
    return { hash: location.hash.replace(/^#/, ''), parameter: parameter, parameters: parameters };
  }
  // params: { clave: valor o [valores] }. Sin params = deja los de ahora.
  function direccion(params, hash) {
    var qs = location.search.replace(/^\?/, '');
    if (params && typeof params === 'object') {
      var s = new URLSearchParams();
      Object.keys(params).forEach(function (k) { [].concat(params[k]).forEach(function (v) { s.append(k, v); }); });
      qs = s.toString();
    }
    var h = hash === undefined || hash === null ? location.hash.replace(/^#/, '') : String(hash);
    return location.pathname + (qs ? '?' + qs : '') + (h ? '#' + h : '');
  }

  window.google = window.google || {};
  window.google.script = {
    run: corredor({}),
    url: { getLocation: function (cb) { var u = ubicacion(); setTimeout(function () { cb(u); }, 0); } },
    history: {
      push: function (estado, params, hash) { history.pushState(estado, '', direccion(params, hash)); },
      replace: function (estado, params, hash) { history.replaceState(estado, '', direccion(params, hash)); },
      setChangeHandler: function (fn) { window.addEventListener('popstate', function (e) { fn({ state: e.state, location: ubicacion() }); }); }
    },
    host: { origin: location.origin, close: function () { window.close(); }, setHeight: function () {}, setWidth: function () {}, editor: { focus: function () {} } }
  };
}).replace(/^function \(\) \{/, '(function () {') + ')();';

function cabecera(titulo) {
  return '\n<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '\n<title>' + esc(titulo) + '</title>' +
    '\n<meta name="theme-color" content="#10110F">' +
    '\n<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">' +
    '\n<link rel="apple-touch-icon" href="/apple-touch-icon.png">' +
    '\n<link rel="manifest" href="/manifest.webmanifest">' +
    '\n<meta name="apple-mobile-web-app-capable" content="yes">' +
    '\n<meta name="apple-mobile-web-app-status-bar-style" content="black">' +
    '\n<meta name="robots" content="noindex">' +
    '\n<script>' + CLIENTE.replace('__VERSION__', VERSION) + '</script>\n';
}

function armarPagina(html, titulo) {
  const extra = cabecera(titulo), m = /<head[^>]*>/i.exec(html);
  if (m) return html.slice(0, m.index + m[0].length) + extra + html.slice(m.index + m[0].length);
  return '<!DOCTYPE html><html><head>' + extra + '</head><body>' + html + '</body></html>';
}

function paginaError(detalle) {
  return '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="robots" content="noindex"><title>No se pudo abrir la app</title><style>' +
    'body{margin:0;background:#10110F;color:#F2F0E8;font:400 1rem/1.45 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:center}' +
    '.c{max-width:380px;margin:0 auto;padding:56px 22px}h1{font-size:1.25rem;margin:0 0 10px}p{color:#A4A69E;margin:0 0 22px}' +
    'a{display:block;padding:14px;border-radius:12px;background:#B7F34A;color:#10110F;font-weight:700;text-decoration:none}' +
    '</style></head><body><div class="c"><h1>No se pudo abrir la app</h1><p>El servidor no respondió. Probá de nuevo en unos segundos.</p>' +
    '<a href="/app?fresco=1">Reintentar</a></div><!-- ' + esc(detalle).replace(/--/g, '- -') + ' --></body></html>';
}

/* ---------- Pedidos ---------- */

async function pagina(req, res) {
  const fresco = /(^|&)fresco=1(&|$)/.test(String(req.url || '').split('?')[1] || '');
  const ahora = Date.now();
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  if (!fresco && PAGINA.html && ahora - PAGINA.t < PAGINA_MS) {
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=60');
    return res.status(200).send(armarPagina(PAGINA.html, PAGINA.titulo));
  }
  try {
    const j = await alApp({ tipo: 'pagina' }, ESPERA_PAGINA_MS);
    if (!j.ok || !j.html) throw new Error('Apps Script no pudo armar la página: ' + (j.error || 'sin HTML'));
    PAGINA = { html: j.html, titulo: j.titulo || 'Community', t: Date.now() };
    res.setHeader('Cache-Control', fresco ? 'no-store' : 'public, max-age=0, s-maxage=30, stale-while-revalidate=60');
    return res.status(200).send(armarPagina(PAGINA.html, PAGINA.titulo));
  } catch (e) {
    console.error('Página: ' + e.message);
    res.setHeader('Cache-Control', 'no-store');
    if (PAGINA.html && ahora - PAGINA.t < PAGINA_VIEJA_MS) return res.status(200).send(armarPagina(PAGINA.html, PAGINA.titulo));
    return res.status(502).send(paginaError(e.message));
  }
}

async function llamada(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!/application\/json/i.test(String(req.headers['content-type'] || ''))) return res.status(415).json({ ok: false, error: 'Pedido inválido.' });
  let b = req.body;
  if (typeof b === 'string') { if (b.length > MAX_CUERPO) return res.status(413).json({ ok: false, error: 'El pedido es demasiado grande.' }); try { b = JSON.parse(b); } catch (e) { b = null; } }
  if (!b || typeof b !== 'object' || typeof b.fn !== 'string' || !/^[A-Za-z$][\w$]{0,80}$/.test(b.fn) || (b.args !== undefined && !Array.isArray(b.args)))
    return res.status(400).json({ ok: false, error: 'Pedido inválido.' });
  const que = b.fn + (b.fn === 'api' && Array.isArray(b.args) && typeof b.args[1] === 'string' ? '/' + b.args[1].slice(0, 40) : '');
  try {
    const j = await alApp({ tipo: 'llamar', fn: b.fn, args: b.args || [] }, ESPERA_LLAMADA_MS);
    return res.status(200).json(j.ok ? { ok: true, r: j.r } : { ok: false, error: String(j.error || 'Error del servidor.') });
  } catch (e) {
    console.error('Llamada ' + que + ': ' + e.message);
    return res.status(e.config ? 500 : 502).json({ ok: false, error: SIN_CONEXION });
  }
}

async function estado(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const env = process.env, out = { puente: 'app', version: VERSION, variables: !!(env.PUENTE_CLAVE && env.APPS_SCRIPT_URL) };
  const inicio = Date.now();
  try {
    const j = await alApp({ tipo: 'ping' }, 20000);
    out.appsScript = j.pong ? 'OK · Puente.gs ' + j.version : 'respondió sin pong';
  } catch (e) { out.appsScript = 'PROBLEMA: ' + e.message; }
  out.segundos = Math.round((Date.now() - inicio) / 100) / 10;
  return res.status(200).json(out);
}

module.exports = async function (req, res) {
  if (req.method === 'POST') return llamada(req, res);
  if (req.method === 'GET' || req.method === 'HEAD') {
    if (/(^|&)estado=1(&|$)/.test(String(req.url || '').split('?')[1] || '')) return estado(req, res);
    return pagina(req, res);
  }
  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ ok: false, error: 'Método no permitido' });
};

// Para las pruebas.
module.exports._armarPagina = armarPagina;
