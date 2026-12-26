/* Campo pela câmera: abre a câmera, o GPS diz em que poste a pessoa está, tira a foto e responde como ficou.
 * "Conforme o projeto" salva na hora e volta para a câmera. A foto sai com o carimbo da obra, do poste, da data e do lugar. */
'use strict';
const mDist = (a, b) => Math.hypot((a.lat - b.lat) * 111320, (a.lon - b.lon) * 111320 * Math.cos(a.lat * Math.PI / 180));
const distTx = m => m < 1000 ? `${Math.max(1, Math.round(m / (m < 50 ? 1 : 10)) * (m < 50 ? 1 : 10))} m` : `${fmt1(m / 1000)} km`;
/** Postes da obra com a distância até a pessoa, os mais perto primeiro. Sem mapa ou sem GPS, na ordem do projeto. */
function postesPerto(o, g) {
  const G = o.projGeo && o.projGeo.postes, M = {}; if (G && g) G.forEach(([n, la, lo]) => M[String(n)] = mDist(g, { lat: la, lon: lo }));
  return (o.postes || []).map(p => ({ p, k: 'P' + p.n, m: M[String(p.n)] ?? null, f: /^(ok|alt)\b/.test(statusPoste(o, 'P' + p.n)) })).sort((a, b) => a.m != null && b.m != null ? a.m - b.m : a.p.n - b.p.n);
}
/** Obra mais perto da pessoa: { o, m }. */
function obraPerto(L, g) {
  if (!g) return null; let r = null;
  for (const o of L) { const P = o.projGeo && o.projGeo.postes, q = posObra(o); let m = P && P.length ? Math.min(...P.map(([, la, lo]) => mDist(g, { lat: la, lon: lo }))) : q ? mDist(g, { lat: +q.lat, lon: +q.lon }) : null; if (m != null && (!r || m < r.m)) r = { o, m } }
  return r;
}
const obraAnterior = L => { const u = lsGet('fisc.ultObra', ''); return L.find(o => o.id === u) || null };
/** Cartão do início: a obra e o poste perto da pessoa (só pergunta a localização se ela já deixou antes ou tocar no botão). */
async function cartaoPerto(el, L, ) {
  L = L.filter(o => mod('campo', o)); if (!el || !L.length) return;
  const desenha = (r, tit) => {
    if (!el.isConnected || !r) return; const o = r.o, px = r.g ? postesPerto(o, r.g).find(q => !q.f && q.m != null && q.m < 400) : null, p = px ? px.p : proximoPoste(o), w = Math.min(700, innerWidth) - 72;
    el.innerHTML = `<div class="perto"><span class="l0">${tit}</span><h2>${esc(o.projeto)}</h2><p>${esc(o.local || o.municipio || o.descricao || '')}</p>${tracado(o, { w, h: 96, r: 7 })}<p>${p ? `<b>Poste ${p.n}</b>${px ? `, a ${distTx(px.m)}` : ''}${fazerTx(p) ? ': ' + esc(fazerTx(p)) : px ? '' : ' é o próximo'}.` : 'Todos os postes já têm registro.'}</p>
      <div class="bts"><button type="button" class="btn pri gr" data-pc>${ic('camera', 24)}Fotografar${p ? ' poste ' + p.n : ''}</button><button type="button" class="btn gr" data-pp aria-label="Ver a planta">${ic('mapa', 24)}</button></div>${r.g || !navigator.geolocation ? '' : '<button type="button" class="btn lk sm" data-pg style="margin-top:8px">Achar pelo GPS</button>'}</div>`;
    $('[data-pc]', el).onclick = () => abrirCamera(o, p && 'P' + p.n, r.g); $('[data-pp]', el).onclick = () => go('campo-' + o.id); const b = $('[data-pg]', el); b && (b.onclick = () => { b.textContent = 'Procurando…'; pelogps(true) });
  };
  const pelogps = async avisa => { const g = await pegarGps(), r = obraPerto(L, g); if (r && r.m < 30000) desenha(Object.assign(r, { g }), r.m < 400 ? `Você está na obra, a ${distTx(r.m)} do poste mais perto` : `Obra mais perto, a ${distTx(r.m)}`); else if (avisa) toast(g ? 'Nenhuma obra perto daqui.' : 'Não consegui a localização. Ative o GPS para este app.', 1) };
  const ult = obraAnterior(L), W = ult ? null : previsoes(L).find(V => V.faltam && V.exec) || previsoes(L)[0];
  if (ult || W) desenha({ o: ult || W.o }, ult ? 'Continue de onde parou' : 'Comece por aqui');
  try { const p = navigator.permissions && await navigator.permissions.query({ name: 'geolocation' }); if (p && p.state === 'granted') pelogps() } catch (e) { }
}

/* ---------- registro ---------- */
/** Foto com carimbo embaixo: obra, poste, data, hora, lugar e quem fez. Assim ela se explica fora do app. */
async function carimbarFoto(src, L) {
  const im = src instanceof HTMLCanvasElement ? src : await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('imagem inválida')); i.src = src }), w0 = im.naturalWidth || im.width, h0 = im.naturalHeight || im.height, s = Math.min(1, 1280 / Math.max(w0, h0)), w = Math.round(w0 * s), h = Math.round(h0 * s), c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); x.drawImage(im, 0, 0, w, h); const f = Math.max(15, Math.round(Math.min(w, h) * .027)), p = Math.round(f * .7), fz = (b, t) => `${b} ${t}px Atkinson,Arial,sans-serif`; x.font = fz(700, f * 1.18);
  const H = p * 2 + f * 1.25 + (L.length - 1) * f * 1.35, g = x.createLinearGradient(0, h - H - f * 2, 0, h); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.45, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,.78)'); x.fillStyle = g; x.fillRect(0, h - H - f * 2, w, H + f * 2);
  x.fillStyle = '#ff7a1f'; x.fillRect(p, h - H + p * .9, Math.max(4, f * .22), H - p * 1.7); x.fillStyle = '#fff'; x.textBaseline = 'top'; L.forEach((t, i) => { x.font = i ? fz(500, f) : fz(700, f * 1.18); x.fillText(t, p + f * .7, h - H + p * .8 + (i ? f * 1.45 + (i - 1) * f * 1.32 : 0), w - p * 2 - f) });
  return new Promise(r => c.toBlob(r, 'image/jpeg', .8));
}
/** Guarda no aparelho e manda em seguida. Espera uns segundos antes de enviar, para dar tempo de desfazer. */
async function guardarRegistro(o, F) {
  const reg = { id: uid(), obra: o.id, poste: F.key, tipo: F.tipo, alt: F.alt || [], obs: String(F.obs || '').trim(), gps: F.gps || null, dataExec: F.dataExec || hoje(), marcadoEm: new Date().toISOString(), nome: S.nome, empresa: empresaCampo(o) };
  const fotoB64 = F.blob ? await blobB64(F.blob) : null, item = { pref: o.pref, registro: reg, fotoB64, fotoLocal: fotoB64 ? 'data:image/jpeg;base64,' + fotoB64 : null, segura: Date.now() + 6000 };
  try { await IDB.set('fila:' + reg.id, item) } catch (e) { } S.fila.push(item); reindex(); render(true); setTimeout(() => enviarFila(), 6300); return reg.id;
}
async function desfazerRegistro(id) {
  const it = S.fila.find(x => x.registro.id === id); if (!it) return false; await IDB.del('fila:' + id).catch(() => { }); S.fila = S.fila.filter(x => x !== it); reindex(); render(true); return true;
}

/* ---------- câmera ---------- */
async function abrirCamera(o, key, gps) {
  if (!S.nome) { pedirNome(() => abrirCamera(o, key, gps)); return }
  const L = obrasCampo().filter(x => mod('campo', x)); if (!o && !L.length) { toast('Nenhuma obra em andamento para registrar.', 1); return }
  const st = { o: o || obraAnterior(L) || (previsoes(L)[0] || {}).o, fixa: !!o, key: key || null, gps: gps || null, stream: null, vivo: true, tq: null, fotos: 0 };
  const cx = document.createElement('div'); cx.className = 'cr'; document.body.appendChild(cx);
  cx.innerHTML = `<div class="cr-t"><button type="button" data-x aria-label="Fechar">${ic('x', 26)}</button><div data-tit></div><button type="button" data-ob aria-label="Trocar de obra">${ic('lista', 24)}</button></div><div class="cr-v"><video playsinline autoplay muted></video><div class="sem" hidden></div><div data-ok></div><div class="cr-p" data-ps></div></div>
    <div class="cr-b"><label class="lat" aria-label="Escolher da galeria">${ic('imagem', 26)}<input type="file" accept="image/*" hidden data-gal></label><button type="button" class="shutter" aria-label="Tirar a foto"></button><button type="button" class="lat" data-pl aria-label="Ver a planta">${ic('mapa', 26)}</button></div><input type="file" accept="image/*" capture="environment" hidden data-nat>`;
  const q = s => $(s, cx), vid = q('video');
  const fim = () => { st.vivo = false; st.stream && st.stream.getTracks().forEach(t => t.stop()); if (st.w != null) navigator.geolocation.clearWatch(st.w); cx.remove(); removeEventListener('hashchange', fim); render(true) }; addEventListener('hashchange', fim); q('[data-x]').onclick = fim;
  const escolhe = () => { const P = postesPerto(st.o, st.gps); if (st.key && P.some(x => x.k === st.key)) return; const a = P.find(x => !x.f && x.m != null && x.m < 80) || P.find(x => x.m != null && x.m < 30); st.key = a ? a.k : (x => x ? 'P' + x.n : P[0] && P[0].k)(proximoPoste(st.o)); st.auto = true };
  const topo = () => {
    const o = st.o, P = postesPerto(o, st.gps), s = P.find(x => x.k === st.key); q('[data-tit]').innerHTML = `<b>${esc(o.projeto)}</b><small>${esc([o.local || o.descricao, o.municipio].filter(Boolean).join(', '))}</small>`;
    const f = P.slice(0, 14); if (s && !f.includes(s)) f.unshift(s); const at = q('[data-ps]'); at.innerHTML = f.map(x => `<button type="button" data-k="${x.k}" class="${x.k === st.key ? 'on' : ''}"><b>${x.p.n}</b><span>${x.m != null ? 'a ' + distTx(x.m) : 'Poste ' + x.p.n}<small>${x.f ? 'já registrado' : esc(fazerTx(x.p)).slice(0, 34) || 'a fazer'}</small></span></button>`).join('');
    $$('[data-k]', at).forEach(b => b.onclick = () => { st.key = b.dataset.k; st.auto = false; topo() }); const on = $('.on', at); on && at.scrollTo({ left: on.offsetLeft - (at.clientWidth - on.clientWidth) / 2, behavior: 'smooth' });
  };
  const achaObra = () => { if (st.fixa || !st.gps) return; const r = obraPerto(L, st.gps); if (r && r.m < 1500 && r.o !== st.o) { st.o = r.o; st.key = null } };
  if (navigator.geolocation) st.w = navigator.geolocation.watchPosition(p => { st.gps = { lat: +p.coords.latitude.toFixed(6), lon: +p.coords.longitude.toFixed(6), precisao: Math.round(p.coords.accuracy), origem: 'celular' }; if (st.tq || !st.vivo) return; achaObra(); if (st.auto) st.key = null; escolhe(); topo() }, () => { }, { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 });
  achaObra(); st.auto = !st.key; escolhe(); topo();
  q('[data-pl]').onclick = () => { const id = st.o.id; fim(); go('campo-' + id) };
  q('[data-ob]').onclick = () => {
    const d = document.createElement('div'); d.className = 'cr-q cr-l'; d.innerHTML = `<h2>Em qual obra você está?</h2>${L.map(o => ({ o, r: obraPerto([o], st.gps) })).sort((a, b) => (a.r ? a.r.m : 1e9) - (b.r ? b.r.m : 1e9)).map(({ o, r }) => `<button type="button" class="cobr" data-to="${esc(o.id)}"><span class="l1"><b>${esc(o.projeto)}</b><span>${r ? distTx(r.m) : ''}</span></span><p>${esc([o.descricao, o.municipio].filter(Boolean).join(', '))}</p></button>`).join('')}`;
    troca(d); $$('[data-to]', d).forEach(b => b.onclick = () => { st.o = getObra(b.dataset.to); st.fixa = true; st.key = null; st.auto = true; escolhe(); vivo() });
  };
  /** Confirmação que dá para ver de longe, sem ler: o certo se desenha no meio da tela. */
  const feito = t => { navigator.vibrate && navigator.vibrate([18, 40, 30]); if (semMov()) return; const e = document.createElement('div'); e.className = 'cr-feito ' + (/^(nao|reprovado)$/.test(t) ? 'nao' : t === 'alterado' ? 'alt' : ''); e.innerHTML = `<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54"/><path pathLength="1" d="${/^(nao|reprovado)$/.test(t) ? 'M42 42L78 78M78 42L42 78' : 'M36 62L53 79L86 43'}"/></svg>`; q('.cr-v').appendChild(e); setTimeout(() => e.remove(), 1000) };
  const troca = d => { const b = q('.cr-b') || q('.cr-q'); b.replaceWith(d) }, barra = q('.cr-b');
  const vivo = () => { st.tq = null; const im = q('.cr-v img'); im && im.remove(); vid.hidden = false; q('[data-ps]').hidden = false; const b = q('.cr-q'); b && b.replaceWith(barra); topo() };
  // a foto vai para a tela com a pergunta "como ficou?"
  const pergunta = (cv, ex) => {
    const o = st.o, key = st.key, p = o.postes.find(p => 'P' + p.n === key) || {}, I = S.idx[o.id], s0 = I.postes.get(key), ja = s0 && s0.last && EXEC.has(s0.last.tipo), fisc = papelObra(o) !== 'empreiteira' && ja, ret = p.acao === 'retirar', F = { key, tipo: null, alt: [], obs: '' }; st.tq = cv;
    if (papelObra(o) === 'empreiteira' && fiscPoste(I, key) === 'aprovado') { toast('Este poste já foi aprovado e medido. Escolha outro poste.', 1); vivo(); return }
    const im = document.createElement('img'); im.alt = 'Foto tirada'; im.src = cv.toDataURL('image/jpeg', .7); vid.hidden = true; q('[data-ps]').hidden = true; q('[data-ok]').innerHTML = ''; q('.cr-v').prepend(im);
    const d = document.createElement('div'); d.className = 'cr-q'; troca(d);
    const OP = fisc ? [['aprovado', 'b1', 'ok', 'Aprovar'], ['reprovado', 'b3', 'x', 'Reprovar'], ['foto', 'b0', 'imagem', 'Só guardar a foto']] : [['conforme', 'b1', 'ok', ret ? 'Retirado conforme o projeto' : 'Conforme o projeto'], ['alterado', 'b2', 'lapis', 'Com alteração'], ['nao', 'b3', 'x', ret ? 'Não foi retirado' : 'Não executado']];
    const passo1 = () => { d.innerHTML = `<h2>Poste ${esc(String(key).slice(1))}: como ficou?</h2><p>${esc(fazerTx(p)) || 'O projeto não trouxe a estrutura deste poste.'}</p><div class="bigbtns">${OP.map(([t, c, i, x]) => `<button type="button" class="${c}" data-t="${t}">${ic(i, 26)}${x}</button>`).join('')}</div><button type="button" class="btn lk" data-dn style="margin-top:10px">${ic('refaz', 19)}Tirar outra foto</button>`; $('[data-dn]', d).onclick = vivo; $$('[data-t]', d).forEach(b => b.onclick = () => { F.tipo = b.dataset.t; ['conforme', 'aprovado', 'foto'].includes(F.tipo) ? salva() : passo2() }) };
    const passo2 = () => {
      const T = { alterado: ['O que mudou?', ALTERACOES], nao: ['Por que não foi feito?', PENDENCIAS], reprovado: ['Por que reprovar?', MOTIVOS_REP] }[F.tipo];
      d.innerHTML = `<h2>${T[0]}</h2><div class="chips">${T[1].map(a => `<button type="button" data-a="${esc(a)}">${esc(a)}</button>`).join('')}</div><label class="f" for="crobs">Quer explicar?</label><textarea class="i" id="crobs" rows="2"></textarea><div style="display:grid;grid-template-columns:auto 1fr;gap:10px;margin-top:14px"><button type="button" class="btn gr" data-vt>Voltar</button><button type="button" class="btn pri gr" data-sv disabled>Salvar</button></div>`;
      const v = () => $('[data-sv]', d).disabled = !F.alt.length; $$('[data-a]', d).forEach(b => b.onclick = () => { const a = b.dataset.a; F.alt = F.alt.includes(a) ? F.alt.filter(x => x !== a) : [...F.alt, a]; b.classList.toggle('on'); v() }); $('#crobs').oninput = e => F.obs = e.target.value; $('[data-vt]', d).onclick = passo1; $('[data-sv]', d).onclick = salva;
    };
    const salva = async () => {
      $$('button', d).forEach(b => b.disabled = true); const g = st.gps || (ex && ex.gps ? Object.assign({ origem: 'foto' }, ex.gps) : null), ag = new Date(), dia = ex && ex.data && ex.data <= hoje() ? ex.data : hoje();
      const L3 = [`Obra ${o.projeto}  Poste ${String(key).slice(1)}`, `${dBR(dia)}${dia === hoje() ? ' ' + ag.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''}  ${S.nome || ''}, ${empresaCampo(o)}`]; if (g) L3.push(`${(+g.lat).toFixed(6)}, ${(+g.lon).toFixed(6)}${g.precisao ? `  (${g.precisao} m de precisão)` : ''}`);
      let blob; try { blob = await carimbarFoto(cv, L3) } catch (e) { blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', .78)) }
      const id = await guardarRegistro(o, Object.assign(F, { blob, gps: g, dataExec: dia })); lsSet('fisc.ultObra', o.id); st.fotos++; const n = String(key).slice(1), tx = { conforme: 'registrado', alterado: 'registrado com alteração', nao: 'marcado como não executado', aprovado: 'aprovado', reprovado: 'reprovado', foto: 'com foto guardada' }[F.tipo]; st.key = null; st.auto = true; feito(F.tipo); escolhe(); vivo();
      const ok = document.createElement('div'); ok.className = 'cr-ok'; ok.innerHTML = `${ic('ok', 24)}<span>Poste ${esc(n)} ${tx}</span><button type="button">Desfazer</button>`; q('[data-ok]').replaceChildren(ok); $('button', ok).onclick = async () => { const f = await desfazerRegistro(id); ok.remove(); toast(f ? 'Registro desfeito' : 'Já foi enviado. Registre o poste de novo para corrigir.', !f); st.key = key; st.auto = false; topo() }; setTimeout(() => ok.remove(), 6000);
    };
    passo1();
  };
  const emTela = (im, w, h) => { const s = Math.min(1, 1600 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return c };
  const deArq = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const ex = lerExif(await f.arrayBuffer()), u = URL.createObjectURL(f), i = await new Promise((ok, ko) => { const m = new Image(); m.onload = () => ok(m); m.onerror = ko; m.src = u }); pergunta(emTela(i, i.naturalWidth, i.naturalHeight), ex); URL.revokeObjectURL(u) } catch (er) { toast('Não consegui ler essa foto.', 1) } };
  q('[data-gal]').onchange = deArq; q('[data-nat]').onchange = deArq;
  q('.shutter').onclick = () => { if (st.stream && vid.videoWidth) { navigator.vibrate && navigator.vibrate(25); pergunta(emTela(vid, vid.videoWidth, vid.videoHeight)) } else q('[data-nat]').click() };
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('sem câmera'); const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
    if (!st.vivo) { s.getTracks().forEach(t => t.stop()); return } st.stream = s; vid.srcObject = s;
  } catch (e) { const sm = q('.sem'); sm.hidden = false; sm.innerHTML = '<div><p style="font-size:19px;font-weight:650">A câmera não abriu aqui dentro.</p><p style="margin-top:6px">Toque no botão laranja para usar a câmera do celular, ou escolha uma foto da galeria.</p></div>' }
}
