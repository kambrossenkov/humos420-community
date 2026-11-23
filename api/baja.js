/**
 * api/baja.js · HUMOS Community · dejar de recibir los correos de avisos
 * VERSIÓN: 2026-11-23 v1
 *
 * Cada correo de avisos trae el link «No quiero recibir más correos»: /api/baja?c=<cuenta>&f=<firma>.
 * - Al abrirlo (GET) se ve una página que pide confirmar con un botón. No da de baja sola: así los programas que revisan
 *   los links de los correos (antivirus, vista previa) no dan de baja a nadie sin querer.
 * - Al confirmar (POST) le pasa { clave, baja: { c, f } } a la app de Apps Script (doPost en Telegram.gs v12-C), que revisa la
 *   firma (nadie puede dar de baja a otro) y saca el Gmail de esa cuenta.
 *
 * Usa las mismas variables de entorno que api/telegram.js: PUENTE_CLAVE y APPS_SCRIPT_URL.
 */

const APP = 'https://communitygrow.vercel.app/';

function esc(t) { return String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

function pagina(titulo, cuerpo) {
  return '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="robots" content="noindex"><title>' + esc(titulo) + '</title><style>' +
    'body{margin:0;background:#0F0F0D;color:#F2F0EA;font-family:Inter,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;}' +
    '.c{max-width:480px;margin:0 auto;padding:48px 22px;text-align:center;}' +
    'h1{font-family:Anton,Impact,"Arial Black",sans-serif;font-weight:400;font-size:34px;letter-spacing:.5px;margin:0 0 14px;}' +
    'p{color:#9AA08F;font-size:16px;line-height:1.5;margin:0 0 22px;}' +
    '.b{display:inline-block;min-width:240px;padding:15px 28px;border:0;border-radius:999px;background:#B8F349;color:#11130E;font:inherit;font-size:16px;font-weight:700;text-decoration:none;cursor:pointer;}' +
    '.s{display:inline-block;margin-top:14px;color:#9AA08F;font-size:14px;}' +
    '.m{font-family:Anton,Impact,"Arial Black",sans-serif;color:#B8F349;letter-spacing:1px;font-size:14px;margin-top:36px;}' +
    '</style></head><body><div class="c">' + cuerpo + '<div class="m">HUMOS COMMUNITY</div></div></body></html>';
}

module.exports = async function (req, res) {
  const env = process.env;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  const q = req.method === 'POST' ? (typeof req.body === 'object' && req.body ? req.body : {}) : (req.query || {});
  const c = String(q.c || '').slice(0, 80), f = String(q.f || '').slice(0, 80);
  if (!c || !f) return res.status(400).send(pagina('Link incompleto', '<h1>LINK INCOMPLETO</h1><p>Abrí el link desde el correo, sin cortarlo.</p><a class="b" href="' + APP + '">Abrir la app</a>'));

  if (req.method === 'GET') {
    return res.status(200).send(pagina('Dejar de recibir correos',
      '<h1>¿NO QUERÉS MÁS CORREOS?</h1><p>Dejamos de mandarte el resumen y las alertas por correo. Los avisos siguen en la app y, si lo elegiste, por Telegram.</p>' +
      '<form method="POST"><input type="hidden" name="c" value="' + esc(c) + '"><input type="hidden" name="f" value="' + esc(f) + '">' +
      '<button class="b" type="submit">Sí, no quiero más correos</button></form>' +
      '<a class="s" href="' + APP + '">No, quiero seguir recibiéndolos</a>'));
  }
  if (req.method !== 'POST') return res.status(405).send(pagina('No permitido', '<h1>NO PERMITIDO</h1>'));
  if (!env.PUENTE_CLAVE || !env.APPS_SCRIPT_URL) return res.status(500).send(pagina('Error', '<h1>ALGO FALLÓ</h1><p>Probá de nuevo en un rato.</p>'));

  let r = null;
  try {
    const x = await fetch(String(env.APPS_SCRIPT_URL).trim(), { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clave: env.PUENTE_CLAVE, baja: { c: c, f: f } }), redirect: 'follow' });
    r = JSON.parse(await x.text());
  } catch (e) { console.error('Baja: ' + (e && e.message ? e.message : e)); r = null; }
  const b = r && r.baja;
  if (b && b.ok) return res.status(200).send(pagina('Listo',
    '<h1>LISTO' + (b.nombre ? ', ' + esc(String(b.nombre).toUpperCase()) : '') + '</h1><p>No te mandamos más correos. Si cambiás de idea: en la app, tuerca → Cómo te llegan los avisos.</p>' +
    '<a class="b" href="' + APP + '">Abrir la app</a>'));
  if (b && b.motivo === 'link') return res.status(400).send(pagina('Link no válido', '<h1>LINK NO VÁLIDO</h1><p>Abrí el link desde el último correo que te llegó, o desmarcá Gmail en la app: tuerca → Cómo te llegan los avisos.</p><a class="b" href="' + APP + '">Abrir la app</a>'));
  return res.status(502).send(pagina('No se pudo', '<h1>NO SE PUDO AHORA</h1><p>Probá de nuevo en un rato, o desmarcá Gmail en la app: tuerca → Cómo te llegan los avisos.</p><a class="b" href="' + APP + '">Abrir la app</a>'));
};
