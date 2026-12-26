/* Service worker · Fiscalização de Obras
 * O app abre na hora com os arquivos guardados no aparelho, mesmo com sinal fraco; antes ele esperava a internet para conferir
 * cada arquivo. TODA versão publicada troca o número abaixo: é ele que faz o aparelho buscar os arquivos novos. */
const VERSAO = 'v78';
// a homologação (pasta /homolog/) tem o próprio cache, separado do da produção
const PREFIXO = 'fisc-app-' + (/\/homolog\/$/.test(self.registration.scope) ? 'homolog-' : '');
const APP = PREFIXO + VERSAO;
const IMGS = 'fisc-imgs';
const ARQUIVOS = ['./', 'index.html', 'css/app.css', 'assets/fonte/atkinson-next.woff2', 'visual.js', 'movimento.js', 'previsao.js', 'perguntas.js', 'modulos.js', 'envio.js', 'ligacao.js', 'telas.js', 'obra3d.js', 'foto.js', 'app.js', 'config.js', 'prmap.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
const meuCache = k => PREFIXO === 'fisc-app-' ? /^fisc-app-v\d+$/.test(k) : k.startsWith(PREFIXO);
const PESADO = /\/vendor\/|pdf-lib\.min\.js|cdnjs\.cloudflare\.com/;   // bibliotecas grandes, que não mudam de uma versão para a outra

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP).then(c => Promise.all(ARQUIVOS.map(a => fetch(a, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(a + ': ' + r.status); return c.put(a, r) })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const novo = await caches.open(APP);
    for (const k of await caches.keys()) {
      if (k === APP || !meuCache(k)) continue;
      const velho = await caches.open(k);
      for (const q of await velho.keys()) if (PESADO.test(q.url) && !(await novo.match(q))) { const r = await velho.match(q); if (r) await novo.put(q, r) }   // não baixa de novo o que não mudou
      await caches.delete(k);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;                       // envios ao servidor: sempre pela rede
  const u = new URL(req.url);
  if (u.hostname.endsWith('script.google.com') || u.hostname.endsWith('script.googleusercontent.com')) return;
  // plantas e fotos do Drive: guarda no celular para abrir sem sinal
  if (u.hostname === 'drive.google.com' || u.hostname.endsWith('googleusercontent.com')) {
    e.respondWith(caches.open(IMGS).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      try { const r = await fetch(req); if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone()); return r } catch (err) { return Response.error() }
    }));
    return;
  }
  // arquivos do app: o que está guardado primeiro; só vai à rede para o que ainda não tem
  e.respondWith(caches.open(APP).then(async c => {
    const hit = await c.match(req, { ignoreSearch: u.origin === location.origin });
    if (hit) return hit;
    try { const r = await fetch(req); if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone()); return r }
    catch (err) { return (req.mode === 'navigate' && await c.match('index.html')) || Response.error() }
  }));
});
