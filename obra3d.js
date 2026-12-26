/* Obra em 3D: a planta do projeto deitada no chão e a rede subindo dela, na ordem em que foi feita.
 * Tudo sai do que o app já tem: posição dos postes, estruturas lidas do PDF, registros de campo, previsão, rede Copel e a chave.
 * Os postes ficam maiores que na vida real (senão sumiriam numa obra de 1 km); as distâncias no chão são as de verdade. */
'use strict';
const M3 = { fundo: 0xf6f6f4, cor: { ok: 0x17864a, alt: 0xe0a100, bad: 0xcc2f2b, rep: 0xcc2f2b, fis: 0x1565d8, prev: 0xff7a1f, '': 0xa4a7aa } };
function carregar3d() { return window.THREE ? Promise.resolve(window.THREE) : loadScript('./vendor/three/three.min.js').then(() => window.THREE) }
function temWebgl() { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')) } catch (e) { return false } }
const parado3d = () => { try { return matchMedia('(prefers-reduced-motion:reduce)').matches } catch (e) { return false } };

/** Postes em metros: x para leste, z para sul. Pelo mapa; sem mapa, pela planta com o vão médio valendo 40 m. */
function chao3d(o) {
  const G = o.projGeo && o.projGeo.postes, P = o.postes || [], pos = {};
  if (G && G.length && P.length) {
    const la0 = G.reduce((s, q) => s + q[1], 0) / G.length, lo0 = G.reduce((s, q) => s + q[2], 0) / G.length, k = Math.cos(la0 * Math.PI / 180), m = (la, lo) => [(lo - lo0) * k * 111320, -(la - la0) * 111320];
    G.forEach(([n, la, lo]) => pos[String(n)] = m(la, lo)); return { pos, m, la0, lo0, k };
  }
  const L = pontosObra(o); if (!L.length) return { pos }; const Q = {}; L.forEach(q => Q[String(q.n)] = q);
  const D = vaosObra(o).filter(v => Q[v.a] && Q[v.b]).map(v => Math.hypot(Q[v.a].x - Q[v.b].x, Q[v.a].y - Q[v.b].y)).sort((a, b) => a - b), e = D.length ? 40 / D[D.length >> 1] : .1, mx = L.reduce((s, q) => s + q.x, 0) / L.length, my = L.reduce((s, q) => s + q.y, 0) / L.length;
  L.forEach(q => pos[String(q.n)] = [(q.x - mx) * e, (q.y - my) * e]); return { pos };
}
/** Encaixa cada folha da planta no chão pelos postes (girar, aumentar e mover, sem deformar). */
function folhas3d(o, pos) {
  return (o.folhas || []).map((f, i) => {
    const P = (o.postes || []).filter(p => (p.f || 0) === i && pos[String(p.n)] && p.x != null).map(p => ({ u: p.x * f.w, v: p.y * f.h, x: pos[String(p.n)][0], z: pos[String(p.n)][1] })); if (!P.length) return null;
    const n = P.length, M = k => P.reduce((s, q) => s + q[k], 0) / n, mu = M('u'), mv = M('v'), mx = M('x'), mz = M('z'); let a = 0, b = 0, d = 0;
    P.forEach(q => { const u = q.u - mu, v = q.v - mv, x = q.x - mx, z = q.z - mz; a += u * x + v * z; b += u * z - v * x; d += u * u + v * v });
    if (n > 1 && d) { a /= d; b /= d } else { a = 230 / f.w; b = 0 }   // um poste só: folha com o norte para cima
    const T = (u, v) => [mx + a * (u - mu) - b * (v - mv), mz + b * (u - mu) + a * (v - mv)], erro = Math.sqrt(P.reduce((s, q) => { const [x, z] = T(q.u, q.v); return s + (x - q.x) ** 2 + (z - q.z) ** 2 }, 0) / n);
    return { i, f, T, erro, esc: Math.hypot(a, b), u0: Math.min(...P.map(q => q.u)), u1: Math.max(...P.map(q => q.u)), v0: Math.min(...P.map(q => q.v)), v1: Math.max(...P.map(q => q.v)) };
  }).filter(F => F && F.esc > 0);
}
/** Quando cada poste e cada vão ficou pronto (ou deve ficar, pela previsão). */
function datas3d(o) {
  if (!mod('campo', o) && !o.historico) { const q = { em: hoje(), real: true, tipo: '' }, p = {}, v = {}; (o.postes || []).forEach(x => p[x.n] = q); vaosObra(o).forEach(w => v[w.key] = q); return { p, v, hj: hoje(), d0: hoje(), d1: hoje(), sem: true } }   // sem o módulo Campo: a obra pronta, como no projeto
  const I = S.idx[o.id], V = previsao(o), hj = hoje(), ex = extrasDe(o), p = {}, v = {}, falta = [], P = (o.postes || []).slice().sort((a, b) => a.n - b.n);
  for (const q of P) {
    const st = I.postes.get('P' + q.n), feito = st && st.last && EXEC.has(st.last.tipo), f = feito ? fiscPoste(I, 'P' + q.n) : '';
    if (feito) p[q.n] = { em: st.first || hj, real: true, tipo: st.last.tipo === 'alterado' ? 'alt' : 'ok', fis: f, fisEm: f ? diaLocal(st.fisc.em) : '' }; else { p[q.n] = { em: '', nao: !!(st && st.last && st.last.tipo === 'nao') }; falta.push(q.n) }
  }
  if (V && V.fim && falta.length && V.st !== 'executada' && V.st !== 'fim') {
    const M = {}; todasPdes().filter(d => d.obra === o.id && (d.status === 'aprovado' || d.status === 'solicitado') && String(d.data) >= hj).forEach(d => d.postes.forEach(k => { const n = String(k).slice(1); if (!M[n] || d.data < M[n]) M[n] = String(d.data) }));
    const U = []; for (let d = somarUteis(hj, 1, ex); d <= V.fim && U.length < 300; d = somarUteis(d, 1, ex)) U.push(d); if (!U.length) U.push(V.fim);
    const L = falta.filter(n => !M[n]); falta.forEach(n => p[n].em = M[n] || U[Math.min(U.length - 1, Math.ceil((L.indexOf(n) + 1) / L.length * U.length) - 1)]);
  }
  const IV = I.vaos || {}, semVao = !Object.keys(IV).length;
  vaosObra(o).forEach(w => { const r = IV[w.key], a = p[w.a], b = p[w.b]; if (!a || !b) return; if (r && r.tipo === 'cabo') v[w.key] = { em: r.dataExec || diaLocal(r.em), real: true }; else if (semVao && a.real && b.real) v[w.key] = { em: a.em > b.em ? a.em : b.em, real: true }; else { const e = [a.em, b.em, pgMais(hj, 1)].sort().pop(); v[w.key] = { em: a.em && b.em ? e : '' } } });
  const R = Object.values(p).filter(q => q.real).map(q => q.em).sort(), ini = [o.empenhoEm && String(o.empenhoEm).slice(0, 10), R[0], hj].filter(Boolean).sort()[0], F = Object.values(p).map(q => q.em).filter(Boolean).sort().pop() || hj;
  return { p, v, hj, d0: ini < pgMais(hj, -90) ? pgMais(R[0] || hj, -5) : pgMais(ini, -1), d1: [F, hj].sort().pop(), prev: F > hj };
}
const dias3d = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/* ---------- peças ---------- */
/** Junta caixas, cilindros e cabos numa malha só, com cor por vértice (um desenho por poste). */
function malha3d(T) {
  const p = [], nr = [], c = [], q = new T.Color(); const cor = h => q.setHex(h).convertSRGBToLinear();
  const poe = (g, h, m) => { g = g.index ? g.toNonIndexed() : g; if (m) g.applyMatrix4(m); const a = g.attributes, k = cor(h); for (let i = 0; i < a.position.count; i++) { p.push(a.position.getX(i), a.position.getY(i), a.position.getZ(i)); nr.push(a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i)); c.push(k.r, k.g, k.b) } g.dispose() };
  const em = (x, y, z, ry, rx, rz) => new T.Matrix4().makeRotationFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0, 'YXZ')).setPosition(x, y, z);
  return { caixa: (l, a, f, h, x, y, z, ry) => poe(new T.BoxGeometry(l, a, f), h, em(x, y, z, ry)), cil: (r1, r2, a, h, x, y, z, s) => poe(new T.CylinderGeometry(r1, r2, a, s || 10), h, em(x, y, z)), poe, em,
    fim: () => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nr, 3)); g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); return g } };
}
/** O que o poste carrega, pelas estruturas do projeto. */
function tipo3d(p) {
  const E = (p.estruturas || []).filter(e => !e.r).map(e => norm(e.t)), tem = rx => E.some(e => rx.test(e));
  return { u: tem(/^U\d/), tri: tem(/^(N|B|M|T|HT|CE|P)\d/), beco: tem(/^B\d/), duplo: tem(/^(N|B|M)[4]/), bt: tem(/^(S\d|SI-?\d)/), trafo: tem(/^TRAFO/), estai: tem(/^ESTAI/), lido: E.length > 0, ret: p.acao === 'retirar' };
}
function poste3d(T, t, H) {
  const M = malha3d(T), C = 0x96968f, F = 0x3f3f3a, I = 0x5a3d78; M.cil(H * .019, H * .034, H, C, 0, H / 2, 0, 14);
  if (t.tri) { const x = t.beco ? H * .08 : 0, a = H * .3;[0, t.duplo ? 1 : null].forEach(k => k != null && M.caixa(a, H * .027, H * .024, F, x, H * .92, k ? H * .04 : 0)); [-1, 0, 1].forEach(k => { const px = x + k * a * .43, py = H * .933; M.cil(H * .011, H * .015, H * .045, I, px, py + H * .022, 0, 9); M.cil(H * .02, H * .02, H * .011, I, px, py + H * .026, 0, 9) }) }
  if (t.u || !(t.tri || t.bt)) { M.cil(H * .011, H * .015, H * .05, I, 0, H * 1.02, 0, 9); M.cil(H * .021, H * .021, H * .012, I, 0, H * 1.022, 0, 9) }
  if (t.bt) [0, 1, 2].forEach(k => M.cil(H * .014, H * .014, H * .02, I, H * .036, H * (.735 - k * .038), 0, 9));
  if (t.trafo) { M.cil(H * .052, H * .052, H * .125, 0x68737a, 0, H * .75, H * .086, 18); M.cil(H * .057, H * .057, H * .012, 0x4b5459, 0, H * .816, H * .086, 18);[-1, 1].forEach(k => M.cil(H * .008, H * .01, H * .045, I, k * H * .022, H * .843, H * .086, 8)); M.caixa(H * .07, H * .016, H * .08, F, 0, H * .7, H * .05) }
  if (t.estai) { const g = new T.CylinderGeometry(H * .0045, H * .0045, H * .98, 6); M.poe(g, F, new T.Matrix4().makeRotationX(.42).setPosition(0, H * .45, -H * .2)) }
  return M.fim();
}
/** Cabos de um vão, com barriga; triângulos na ordem do comprimento (dá para "lançar" o cabo aos poucos). */
function cabos3d(T, fios, r, tracejado) {
  const p = [], nr = [], N = 18, lado = [[0, 1], [.866, -.5], [-.866, -.5]];
  const pt = (f, t) => { const s = 4 * t * (1 - t) * f.b; return [f.a[0] + (f.z[0] - f.a[0]) * t, f.a[1] + (f.z[1] - f.a[1]) * t - s, f.a[2] + (f.z[2] - f.a[2]) * t] };
  for (let j = 0; j < N; j++) { if (tracejado && j % 2) continue; for (const f of fios) { const A = pt(f, j / N), B = pt(f, (j + (tracejado ? .9 : 1)) / N), dx = B[0] - A[0], dz = B[2] - A[2], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l; for (let k = 0; k < 3; k++) { const a = lado[k], b = lado[(k + 1) % 3], q = (P, s) => [P[0] + nx * s[0] * r, P[1] + s[1] * r, P[2] + nz * s[0] * r], v = [q(A, a), q(B, a), q(B, b), q(A, a), q(B, b), q(A, b)], n = [(a[0] + b[0]) * nx, a[1] + b[1], (a[0] + b[0]) * nz]; v.forEach(x => { p.push(...x); nr.push(...n) }) } } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nr, 3)); return g;
}
/** Fitas da rede existente (uma na horizontal e outra em pé, para aparecer de qualquer lado). */
function fitas3d(T, L, y, w) {
  const p = [], idx = []; L.forEach((l, i) => { idx.push(p.length / 3); for (let k = 1; k < l.length; k++) { const [x1, z1] = l[k - 1], [x2, z2] = l[k], d = Math.hypot(x2 - x1, z2 - z1) || 1, nx = -(z2 - z1) / d * w, nz = (x2 - x1) / d * w; p.push(x1 - nx, y, z1 - nz, x2 - nx, y, z2 - nz, x2 + nx, y, z2 + nz, x1 - nx, y, z1 - nz, x2 + nx, y, z2 + nz, x1 + nx, y, z1 + nz, x1, y - w, z1, x2, y - w, z2, x2, y + w, z2, x1, y - w, z1, x2, y + w, z2, x1, y + w, z1) } }); idx.push(p.length / 3);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(p.length), 3)); return { g, idx };
}
const imagem3d = (...us) => new Promise((ok, ko) => { const tenta = i => { if (i >= us.length) return ko(new Error('imagem')); const m = new Image(); if (!/^(blob|data):/.test(us[i])) m.crossOrigin = 'anonymous'; m.onload = () => ok(m); m.onerror = () => tenta(i + 1); m.src = us[i] }; tenta(0) });
/** Planta para o 3D: o endereço do Drive que libera uso em 3D; se a rede não deixar, pede a imagem ao servidor da divisão. */
async function planta3d(o, f) { const w = Math.min(2400, Math.max(f.w, f.h)); try { return await imagem3d(driveImg2(f.id, w)) } catch (e) { const j = await api(sessObra(o), 'imagemPlanta', { id: o.id, arquivo: f.id }); return imagem3d('data:' + (j.mime || 'image/jpeg') + ';base64,' + j.b64) } }

/* ---------- a maquete ---------- */
/** Monta a obra em 3D dentro de host. op: { onPoste(key), getSel(), tv, palco, foco, desliga, pronto(), lento() }. Devolve { refresh, irPara, fim }.
 *  palco = cena do Início: sem botões, com a obra à direita do texto. */
function maquete(host, o, op = {}) {
  const est = { vivo: true, api: {} }, R = { obraId: o.id, est, refresh: () => est.api.refresh && est.api.refresh(), irPara: k => est.api.irPara && est.api.irPara(k), focus() { }, fim() { est.vivo = false; est.api.limpa && est.api.limpa() } };
  host.innerHTML = op.palco ? '' : '<div class="car">Montando a maquete…</div>';
  if (!temWebgl()) { host.innerHTML = '<div class="car">Este aparelho não abre 3D. Use a planta ou o mapa.</div>'; return R }
  carregar3d().then(T => { if (est.vivo) montar3d(T, host, o, op, est) }).catch(e => { console.warn('3d', e); if (est.vivo) { if (op.palco) return op.lento && op.lento(); host.innerHTML = '<div class="car">A maquete não abriu. Use a planta ou o mapa.</div>' } });
  return R;
}
function montar3d(T, host, o, op, est) {
  const G = chao3d(o), pos = G.pos, N = (o.postes || []).filter(p => pos[String(p.n)]); if (!N.length) { host.innerHTML = '<div class="car">Esta obra ainda não tem os postes marcados.</div>'; return }
  const vs = vaosObra(o).filter(v => pos[v.a] && pos[v.b]), cmp = vs.map(v => Math.hypot(pos[v.a][0] - pos[v.b][0], pos[v.a][1] - pos[v.b][1])).sort((a, b) => a - b), med = cmp.length ? cmp[cmp.length >> 1] : 46, H = Math.max(15, Math.min(46, med * .66));
  const xs = N.map(p => pos[String(p.n)][0]), zs = N.map(p => pos[String(p.n)][1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2, ext = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs), H * 3.4);
  const quieto = parado3d(), lin = h => new T.Color(h).convertSRGBToLinear();
  host.innerHTML = '';
  const rd = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); rd.setPixelRatio(Math.min(window.devicePixelRatio || 1, op.tv || op.palco ? 1.5 : 2)); rd.shadowMap.enabled = true; rd.shadowMap.type = T.PCFSoftShadowMap; rd.outputEncoding = T.sRGBEncoding; host.appendChild(rd.domElement);
  const cena = new T.Scene(), cam = new T.PerspectiveCamera(34, 1, 1, ext * 14); cena.background = lin(M3.fundo); cena.fog = new T.Fog(lin(M3.fundo), ext * 2.4, ext * 6.5);
  cena.add(new T.HemisphereLight(lin(0xffffff), lin(0xd9d6cd), .92)); const sol = new T.DirectionalLight(lin(0xfffaf0), 1.05); sol.position.set(cx - ext * .5, ext * .95, cz - ext * .38); sol.target.position.set(cx, 0, cz); sol.castShadow = true; sol.shadow.mapSize.set(2048, 2048); { const c = sol.shadow.camera, e = ext * .75 + H * 2; c.left = c.bottom = -e; c.right = c.top = e; c.near = 1; c.far = ext * 3 } sol.shadow.bias = -.0006; cena.add(sol, sol.target);
  const chao = new T.Mesh(new T.CircleGeometry(ext * 7, 48).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: lin(M3.fundo) })); chao.position.set(cx, -.35, cz); cena.add(chao);
  const somb = new T.Mesh(new T.CircleGeometry(ext * 1.7, 48).rotateX(-Math.PI / 2), new T.ShadowMaterial({ opacity: .2 })); somb.position.set(cx, .12, cz); somb.receiveShadow = true; somb.renderOrder = 3; cena.add(somb);

  /* chão: a folha do projeto, o satélite ou limpo com malha de 50 m */
  const camada = {}, vista = { base: '' }; let sujo = true;
  const plano = (cantos, tex, y, op_) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap(i => [cantos[i][0], y, cantos[i][1]]), 3)); g.setAttribute('uv', new T.Float32BufferAttribute([0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 0, 0].length ? [0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0] : [], 2)); tex.encoding = T.sRGBEncoding; tex.anisotropy = rd.capabilities.getMaxAnisotropy(); const m = new T.Mesh(g, new T.MeshBasicMaterial({ map: tex, transparent: true, side: T.DoubleSide, depthWrite: false, opacity: op_ || 1 })); m.renderOrder = 1; return m };
  /** apaga as bordas da imagem aos poucos, para a folha não acabar num corte seco */
  const esfuma = (x, w, h, b) => { x.globalCompositeOperation = 'destination-in';[[0, 0, w, 0], [0, 0, 0, h]].forEach(([x0, y0, x1, y1], i) => { const g = x.createLinearGradient(x0, y0, x1, y1), f = b / (i ? h : w); g.addColorStop(0, 'transparent'); g.addColorStop(f, '#000'); g.addColorStop(1 - f, '#000'); g.addColorStop(1, 'transparent'); x.fillStyle = g; x.fillRect(0, 0, w, h) }); x.globalCompositeOperation = 'source-over' };
  const faz = {
    async projeto() {
      const g = new T.Group(), FF = folhas3d(o, pos).filter(F => F.erro < Math.max(25, ext * .12)); if (!FF.length) throw new Error('sem folha');
      for (const F of FF) {
        const im = await planta3d(o, F.f), kx = im.naturalWidth / F.f.w, mg = Math.max(F.f.w * .1, (F.u1 - F.u0) * .42, (F.v1 - F.v0) * .5, H * 2.6 / F.esc);
        const u0 = Math.max(0, F.u0 - mg), u1 = Math.min(F.f.w, F.u1 + mg), v0 = Math.max(0, F.v0 - mg), v1 = Math.min(F.f.h, F.v1 + mg), w = Math.min(2048, Math.round((u1 - u0) * kx)), h = Math.round(w * (v1 - v0) / (u1 - u0)), c = document.createElement('canvas'); c.width = w; c.height = h;
        const x = c.getContext('2d'); x.drawImage(im, u0 * kx, v0 * kx, (u1 - u0) * kx, (v1 - v0) * kx, 0, 0, w, h); esfuma(x, w, h, Math.min(w, h) * .13);
        g.add(plano([F.T(u0, v0), F.T(u1, v0), F.T(u1, v1), F.T(u0, v1)], new T.CanvasTexture(c), -.2 + F.i * .04));
      }
      return g;
    },
    async satelite() {
      if (!G.m) throw new Error('sem mapa'); const z = 17, n = 2 ** z, R = ext * .5 + H * 5, tx = lo => (lo + 180) / 360 * n, ty = la => (1 - Math.asinh(Math.tan(la * Math.PI / 180)) / Math.PI) / 2 * n, dla = R / 111320, dlo = R / (111320 * G.k), la = G.la0 - cz / 111320, lo = G.lo0 + cx / (111320 * G.k);
      let zz = z, f = 1, x0, x1, y0, y1; for (; ;) { x0 = Math.floor(tx(lo - dlo) / f); x1 = Math.floor(tx(lo + dlo) / f); y0 = Math.floor(ty(la + dla) / f); y1 = Math.floor(ty(la - dla) / f); if ((x1 - x0 + 1) * (y1 - y0 + 1) <= 42) break; f *= 2; zz-- }
      const c = document.createElement('canvas'); c.width = (x1 - x0 + 1) * 256; c.height = (y1 - y0 + 1) * 256; const x = c.getContext('2d'); let ok = 0;
      await Promise.all(Array.from({ length: (x1 - x0 + 1) * (y1 - y0 + 1) }, (_, i) => { const a = x0 + i % (x1 - x0 + 1), b = y0 + Math.floor(i / (x1 - x0 + 1)); return imagem3d(`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zz}/${b}/${a}`).then(m => { x.drawImage(m, (a - x0) * 256, (b - y0) * 256); ok++ }).catch(() => { }) }));
      if (!ok) throw new Error('satélite bloqueado'); esfuma(x, c.width, c.height, Math.min(c.width, c.height) * .12);
      const nn = 2 ** zz, LO = q => q / nn * 360 - 180, LA = q => Math.atan(Math.sinh(Math.PI * (1 - 2 * q / nn))) * 180 / Math.PI, a = G.m(LA(y0), LO(x0)), b = G.m(LA(y1 + 1), LO(x1 + 1)); const g = new T.Group(); g.add(plano([[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]], new T.CanvasTexture(c), -.2)); return g;
    },
    async limpa() {
      const e = ext * .5 + H * 5, c = document.createElement('canvas'); c.width = c.height = 1400; const x = c.getContext('2d'), k = 1400 / (2 * e), p = e > 900 ? 100 : 50; x.strokeStyle = '#d9d9d5'; x.lineWidth = 1.6; for (let q = -Math.floor(e / p) * p; q <= e; q += p) { x.beginPath(); x.moveTo((q + e) * k, 0); x.lineTo((q + e) * k, 1400); x.moveTo(0, (q + e) * k); x.lineTo(1400, (q + e) * k); x.stroke() }
      esfuma(x, 1400, 1400, 420); const g = new T.Group(); g.add(plano([[cx - e, cz - e], [cx + e, cz - e], [cx + e, cz + e], [cx - e, cz + e]], new T.CanvasTexture(c), -.2)); return g;
    }
  };
  const trocaBase = async k => {
    if (vista.base === k) return; const ant = vista.base; vista.base = k; $$('[data-b3]', host).forEach(b => b.classList.toggle('on', b.dataset.b3 === k));
    try { if (!camada[k]) { const g = await faz[k](); if (!est.vivo) return; camada[k] = g; cena.add(g) } } catch (e) { console.warn('3d base', k, e); if (!est.vivo) return; if (k === 'satelite') toast('O satélite não abriu nesta rede.', 1); vista.base = ''; return trocaBase(k !== 'limpa' && ant && ant !== k ? ant : 'limpa') }
    if (vista.base !== k) return; for (const q in camada) camada[q].visible = q === k; sujo = true;
  };

  /* postes do projeto */
  const viz = {}; vs.forEach(v => { (viz[v.a] = viz[v.a] || []).push(v.b); (viz[v.b] = viz[v.b] || []).push(v.a) });
  const ang = n => { const L = (viz[n] || []).map(m => { const dx = pos[m][0] - pos[n][0], dz = pos[m][1] - pos[n][1], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l] }); if (!L.length) return 0; let x = L[0][0], z = L[0][1]; if (L[1]) { x -= L[1][0]; z -= L[1][1]; if (Math.hypot(x, z) < .2) { x = L[0][0]; z = L[0][1] } } return Math.atan2(x, z) };
  const mat = { cheio: new T.MeshLambertMaterial({ vertexColors: true }), falta: new T.MeshLambertMaterial({ color: lin(0xb4b8bb), transparent: true, opacity: .62 }), prev: new T.MeshLambertMaterial({ color: lin(0xff9b55), transparent: true, opacity: .82 }), nao: new T.MeshLambertMaterial({ color: lin(0xe08582), transparent: true, opacity: .75 }) };
  const cabo = new T.MeshLambertMaterial({ color: lin(0x23231f) }), caboPrev = new T.MeshLambertMaterial({ color: lin(0xff7a1f) }), tracej = new T.MeshBasicMaterial({ color: lin(0xa9adb0) });
  const post = {}, disco = new T.CircleGeometry(H * .115, 32).rotateX(-Math.PI / 2), anel = new T.RingGeometry(H * .085, H * .112, 32).rotateX(-Math.PI / 2), l3 = document.createElement('div'); l3.className = 'l3'; host.appendChild(l3);
  N.forEach(p => {
    const [x, z] = pos[String(p.n)], t = tipo3d(p), g = poste3d(T, t, H), a = ang(String(p.n)), m = new T.Mesh(g, mat.falta), s = new T.Mesh(g, mat.falta), d = new T.Mesh(anel, new T.MeshBasicMaterial({ color: lin(M3.cor['']), transparent: true, depthWrite: false }));
    m.position.set(x, 0, z); m.rotation.y = a; m.castShadow = true; s.renderOrder = 5; m.renderOrder = 5; s.position.copy(m.position); s.rotation.y = a; d.position.set(x, .3, z); d.renderOrder = 4; cena.add(m, s, d);
    const b = document.createElement('b'); b.textContent = p.n; l3.appendChild(b); post[p.n] = { p, t, x, z, a, m, s, d, b, v: 0, alvo: 0, c: '' };
  });
  /* vãos */
  const vao = vs.map(v => {
    const A = post[v.a], B = post[v.b], tri = A.t.tri && B.t.tri, soBt = !(A.t.u || A.t.tri) && !(B.t.u || B.t.tri) && (A.t.bt || B.t.bt), L = Math.hypot(A.x - B.x, A.z - B.z), f = [], sag = Math.min(H * .13, L * .035);
    const lado = (q, k, dir) => { const s = Math.cos(q.a) * dir[0] + -Math.sin(q.a) * dir[1] >= 0 ? 1 : -1, r = k * s; return [q.x + Math.cos(q.a) * r, q.z - Math.sin(q.a) * r] }, dir = [-(B.z - A.z) / (L || 1), (B.x - A.x) / (L || 1)], braco = H * .3 * .43;
    if (tri)[-1, 0, 1].forEach(k => { const a = lado(A, k * braco, dir), b = lado(B, k * braco, dir); f.push({ a: [a[0], H * .972, a[1]], z: [b[0], H * .972, b[1]], b: sag }) });
    else if (!soBt) f.push({ a: [A.x, H * (A.t.tri ? .972 : 1.045), A.z], z: [B.x, H * (B.t.tri ? .972 : 1.045), B.z], b: sag });
    if (A.t.bt && B.t.bt || soBt) f.push({ a: [A.x, H * .705, A.z], z: [B.x, H * .705, B.z], b: sag * .9 });
    const g = cabos3d(T, f, H * .0075), m = new T.Mesh(g, cabo), tr = new T.Mesh(cabos3d(T, f, H * .0045, true), tracej); m.castShadow = true; cena.add(m, tr); return { v, m, tr, n: g.attributes.position.count, k: 0, alvo: 0 };
  });

  /* rede Copel em volta e a chave da obra */
  const rede = { off: false, pul: null };
  if (o.rede && G.m) redeDaObra(o).then(R => { if (est.vivo && R) try { redeMalha(R) } catch (e) { console.warn('3d rede', e) } }).catch(() => { });
  function redeMalha(R) {
    const M = L => L.map(([la, lo]) => G.m(la, lo)), lim = ext * .5 + H * 22, perto = ([x, z]) => Math.hypot(x - cx, z - cz) < lim, g = new T.Group(), desl = new Set((o.chave && o.chave.desl) || []);
    const mt = (R.t || []).map(([al, tr, bl, geo]) => ({ tr, off: desl.has(bl), l: M(geo) })).filter(q => q.l.some(perto)), bt = (R.b || []).map(q => M(q[2])).filter(l => l.some(perto)), vm = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, transparent: true, opacity: .9 });
    const FM = fitas3d(T, mt.map(q => q.l), H * .93, H * .013), FB = fitas3d(T, bt, H * .68, H * .008); g.add(new T.Mesh(FM.g, vm)); if (bt.length) { const c = lin(0x7fa9b3), a = FB.g.attributes.color; for (let i = 0; i < a.count; i++) a.setXYZ(i, c.r, c.g, c.b); g.add(new T.Mesh(FB.g, vm)) }
    const pt = (R.p || []).map(q => G.m(q[0], q[1])).filter(perto).slice(0, 1500), im = new T.InstancedMesh(new T.CylinderGeometry(H * .012, H * .021, H * .95, 7).translate(0, H * .475, 0), new T.MeshLambertMaterial({ color: lin(0xb3b4b0) }), Math.max(1, pt.length)), mm = new T.Matrix4(); pt.forEach(([x, z], i) => im.setMatrixAt(i, mm.makeTranslation(x, 0, z))); im.count = pt.length; g.add(im);
    const trf = (R.x || []).map(q => ({ q: G.m(q[0], q[1]), kva: q[3] })).filter(t => perto(t.q)), it = new T.InstancedMesh(new T.CylinderGeometry(H * .042, H * .042, H * .1, 14), new T.MeshLambertMaterial({ color: lin(0xffffff) }), Math.max(1, trf.length)); trf.forEach((t, i) => it.setMatrixAt(i, mm.makeTranslation(t.q[0], H * .75, t.q[1] + H * .066))); it.count = trf.length; g.add(it);
    // trafo desligado: o que está num trecho que a chave desliga
    const dseg = ([x, z], l) => { let m = 1e9; for (let i = 1; i < l.length; i++) { const [a, b] = l[i - 1], [c, d] = l[i], L2 = (c - a) ** 2 + (d - b) ** 2 || 1, t = Math.max(0, Math.min(1, ((x - a) * (c - a) + (z - b) * (d - b)) / L2)); m = Math.min(m, Math.hypot(x - a - t * (c - a), z - b - t * (d - b))) } return m };
    trf.forEach(t => { let b = 1e9; mt.forEach(q => { const d = dseg(t.q, q.l); if (d < b) { b = d; t.off = q.off } }); if (b > 60) t.off = false });
    const pinta = () => { const a = FM.g.attributes.color, on = lin(0x4d5154), ap = lin(0xe39a97), z = lin(0xff7a1f); mt.forEach((q, i) => { const c = q.off ? (rede.off ? ap : z) : on; for (let k = FM.idx[i]; k < FM.idx[i + 1]; k++) a.setXYZ(k, c.r, c.g, c.b) }); a.needsUpdate = true; trf.forEach((t, i) => it.setColorAt(i, t.off && rede.off ? lin(0xe39a97) : lin(0x858e93))); if (it.instanceColor) it.instanceColor.needsUpdate = true; sujo = true };
    pinta(); cena.add(g); camada.__rede = null; delete camada.__rede;
    // chave: etiqueta no lugar e a energia correndo no trecho que ela alimenta
    const alvo = o.chave && o.chave.chave ? norm(o.chave.chave).replace(/\s/g, '') : '', ch = alvo && (R.c || []).find(c => norm(c[2]).replace(/\s/g, '') === alvo); if (!ch) return;
    const [kx, kz] = G.m(ch[0], ch[1]), b = document.createElement('b'); b.className = 'ch'; b.textContent = o.chave.chave; l3.appendChild(b); rede.et = { b, x: kx, z: kz, y: H * 1.12 };
    const D = mt.filter(q => q.off); if (!D.length) return; const fila = [[kx, kz, 0]], resta = new Set(D), cam3 = [];
    while (fila.length && resta.size) { fila.sort((a, b) => a[2] - b[2]); const [x, z, d0] = fila.shift(); for (const q of [...resta]) { const l = q.l, a = Math.hypot(l[0][0] - x, l[0][1] - z), u = l[l.length - 1], c = Math.hypot(u[0] - x, u[1] - z); if (Math.min(a, c) > (d0 ? 4 : 30)) continue; resta.delete(q); const k = a <= c ? l : l.slice().reverse(); let s = 0; const ac = k.map((p, i) => i ? s += Math.hypot(p[0] - k[i - 1][0], p[1] - k[i - 1][1]) : 0); cam3.push({ k, ac, L: s, d0 }); fila.push([...k[k.length - 1], d0 + s]) } }
    const passo = H * 3.2, tot = cam3.reduce((n, q) => n + Math.max(1, Math.ceil(q.L / passo)), 0), pu = new T.InstancedMesh(new T.SphereGeometry(H * .034, 10, 8), new T.MeshBasicMaterial({ color: lin(0xff7a1f) }), Math.min(600, tot)); pu.frustumCulled = false; cena.add(pu); rede.pul = { pu, cam3, passo, t: 0 };
    if (op.palco) { if (op.desliga) setTimeout(() => { if (est.vivo) { rede.off = true; pinta() } }, 2600) }
    else if (!op.tv) { const bt3 = $('.o3', host), e = document.createElement('button'); e.type = 'button'; e.className = 'btn sm'; e.id = 'ch3'; const nt = D.length, nx = trf.filter(t => t.off).length, tx = () => { e.innerHTML = rede.off ? `${ic('raio', 18)}Religar a chave` : `${ic('chave', 18)}Desligar a chave`; e.classList.toggle('on', rede.off) }; tx(); bt3.appendChild(e); const av = document.createElement('div'); av.className = 'dica3'; av.hidden = true; bt3.appendChild(av); e.onclick = () => { rede.off = !rede.off; tx(); pinta(); av.hidden = !rede.off; av.innerHTML = `Com a chave <b>${esc(o.chave.chave)}</b> aberta, ${plural(nt, 'trecho de MT fica', 'trechos de MT ficam')}${nx ? ` e ${plural(nx, 'trafo', 'trafos')}` : ''} sem energia em volta da obra.` } }
  }

  /* câmera: arrastar gira, dois dedos ou botão direito move, roda aproxima */
  const tela = rd.domElement, dir0 = (() => { let a = 0, b = 0, c = 0; N.forEach(p => { const x = pos[String(p.n)][0] - cx, z = pos[String(p.n)][1] - cz; a += x * x; b += x * z; c += z * z }); return .5 * Math.atan2(2 * b, a - c) })();
  const C = { x: cx, y: H * .32, z: cz, d: ext, az: 0, el: .5 }, A = Object.assign({}, C), mn = H * 1.9, mx = ext * 5; let solta = 0, girando = !quieto;
  const poeCam = (c, q) => { const ce = Math.cos(q.el); c.position.set(q.x + Math.sin(q.az) * ce * q.d, q.y + Math.sin(q.el) * q.d, q.z + Math.cos(q.az) * ce * q.d); c.lookAt(q.x, q.y, q.z); c.updateMatrixWorld() }, prova = new T.PerspectiveCamera(cam.fov, 1, .1, 1e5), v4 = new T.Vector3();
  /** Ajusta distância e centro até todos os postes caberem na área livre da tela. */
  const enquadra = voltas => {
    const w = host.clientWidth || 700, h = host.clientHeight || 500, as = w / h, f = Math.tan(cam.fov * Math.PI / 360), lado = op.palco && w > 860, tp = op.tv ? .86 : op.palco ? .74 : 1 - 2 * 74 / h, bx = op.tv ? -.8 : op.palco ? lado ? -.6 : -.78 : -1 + 2 * 104 / h, xe = lado ? -.04 : -1 + 2 * 46 / w, xd = 1 - 2 * 46 / w; prova.aspect = as; prova.updateProjectionMatrix(); A.y = H * .35;
    for (let i = 0; i < (voltas || 14); i++) { poeCam(prova, A); let x0 = 9, x1 = -9, y0 = 9, y1 = -9, tras = false; N.forEach(p => { const [x, z] = pos[String(p.n)];[0, H * 1.25].forEach(y => { v4.set(x, y, z).project(prova); if (v4.z > 1) tras = true; x0 = Math.min(x0, v4.x); x1 = Math.max(x1, v4.x); y0 = Math.min(y0, v4.y); y1 = Math.max(y1, v4.y) }) }); if (tras) { A.d *= 1.5; continue }
      const k = Math.max((x1 - x0) / (xd - xe), (y1 - y0) / (tp - bx)), dx = (x0 + x1 - xe - xd) / 2, dy = (y0 + y1) / 2 - (tp + bx) / 2, sa = Math.sin(A.az), ca = Math.cos(A.az), r = dx * A.d * f * as, u = dy * A.d * f / Math.max(.2, Math.sin(A.el)); A.x += ca * r - sa * u; A.z += -sa * r - ca * u; A.d = Math.max(mn, A.d * (1 + (k - 1) * .8)) }
  };
  const quadro = () => { A.x = cx; A.z = cz; A.el = .4; A.d = ext * 1.6; let az = dir0 + Math.PI / 2; if (Math.cos(az) < -.1) az += Math.PI; A.az = az + .42; enquadra() };   // de frente para o traçado, meio de lado
  quadro(); Object.assign(C, A, { d: A.d * (quieto ? 1 : 1.35), az: A.az - (quieto ? 0 : .5) });
  const P2 = new Map(); let pin = null; const px = () => 2 * C.d * Math.tan(cam.fov * Math.PI / 360) / (host.clientHeight || 1);
  const move = (dx, dy) => { const k = px(), ca = Math.cos(A.az), sa = Math.sin(A.az); A.x += (-dx * ca - dy * sa / Math.sin(Math.max(.25, A.el)) * 1) * k * 1; A.z += (dx * sa * 1 - dy * ca / Math.sin(Math.max(.25, A.el))) * k };
  let mov = 0;
  const on = (e, f, q) => { tela.addEventListener(e, f, q); ouv.push([tela, e, f]) }, ouv = [];
  if (!op.tv) {
    on('pointerdown', e => { girando = false; tela.setPointerCapture(e.pointerId); P2.set(e.pointerId, [e.clientX, e.clientY]); mov = 0; if (P2.size === 2) { const [a, b] = [...P2.values()]; pin = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), D: A.d, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; mov = 99 } });
    on('pointermove', e => { const q = P2.get(e.pointerId); if (!q) return; const dx = e.clientX - q[0], dy = e.clientY - q[1]; P2.set(e.pointerId, [e.clientX, e.clientY]); mov += Math.abs(dx) + Math.abs(dy); if (P2.size === 2 && pin) { const [a, b] = [...P2.values()], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; A.d = Math.max(mn, Math.min(mx, pin.D * pin.d / Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])))); move(m[0] - pin.m[0], m[1] - pin.m[1]); pin.m = m } else if (e.buttons === 2 || e.shiftKey) move(dx, dy); else { A.az -= dx * .0062; A.el = Math.max(.08, Math.min(1.52, A.el + dy * .005)) } sujo = true });
    const solto = e => { const t = P2.delete(e.pointerId); pin = null; if (t && mov < 7 && e.type === 'pointerup') clica(e) }; on('pointerup', solto); on('pointercancel', solto); on('contextmenu', e => e.preventDefault());
    if (!op.palco) on('wheel', e => { e.preventDefault(); girando = false; A.d = Math.max(mn, Math.min(mx, A.d * Math.exp(e.deltaY * .0011))); sujo = true }, { passive: false });
  }
  const v3 = new T.Vector3(), naTela = (x, y, z) => { v3.set(x, y, z).project(cam); return [(v3.x * .5 + .5) * host.clientWidth, (-v3.y * .5 + .5) * host.clientHeight, v3.z] };
  function clica(e) { const r = tela.getBoundingClientRect(), X = e.clientX - r.left, Y = e.clientY - r.top; let m = null, md = 30; for (const n in post) { const q = post[n]; for (const y of [0, H * .5, H * .95, H * 1.2]) { const [a, b, c] = naTela(q.x, y, q.z), d = Math.hypot(a - X, b - Y); if (c < 1 && d < md) { md = d; m = q } } } if (m && op.onPoste) op.onPoste('P' + m.p.n) }

  /* controles */
  let D = datas3d(o), nd = dias3d(D.d0, D.d1), nh = dias3d(D.d0, D.hj), t = nh, toca = null; const dd = i => pgMais(D.d0, Math.round(i));
  const c3 = document.createElement('div'); c3.className = 'c3'; const temFilme = nd > 0 && Object.values(D.p).some(q => q.em);
  c3.innerHTML = op.tv ? '<div class="dt"></div>' : `<button type="button" class="pl" aria-label="Ver a obra sendo feita">${ic('play', 22)}</button><div class="dt"></div><div class="rg"><input type="range" min="0" max="${nd}" step="1" value="${nh}" aria-label="Dia da obra"><i style="left:${nd ? nh / nd * 100 : 100}%"></i></div>`; if (temFilme && !op.palco) host.appendChild(c3);
  const o3 = document.createElement('div'); o3.className = 'o3'; if (!op.tv && !op.palco) { o3.innerHTML = `<details class="cam3"><summary class="btn sm" aria-label="Fundo e ângulo">${ic('camadas', 19)}</summary><div>${[['limpa', 'Chão limpo'], ['projeto', 'Desenho do projeto'], ...(G.m ? [['satelite', 'Satélite']] : [])].map(([k, x]) => `<button type="button" data-b3="${k}">${x}</button>`).join('')}<button type="button" id="topo3">Ver de cima</button></div></details>`; host.appendChild(o3) }
  $$('[data-b3]', host).forEach(b => b.onclick = () => { trocaBase(b.dataset.b3); lsSet('fisc.base3d', b.dataset.b3); $('.cam3', host).open = false }); { const b = $('#topo3', host); b && (b.onclick = () => { const cima = A.el < 1.3; girando = false; if (cima) { A.el = 1.5; A.az = 0; enquadra(); b.textContent = 'Ver de lado' } else { quadro(); b.textContent = 'Ver de cima' } sujo = true }) }
  const rg = $('input', c3), bp = $('.pl', c3), dt = $('.dt', c3), tot = N.length;
  /** cor do poste no dia d */
  const classe = (q, d) => { if (q.real && q.em <= d) return q.fis && q.fisEm <= d ? (q.fis === 'aprovado' ? 'fis' : 'rep') : q.tipo; if (q.nao && d >= D.hj && !(q.em && q.em <= d && d > D.hj)) return 'bad'; return !q.real && q.em && q.em <= d && d > D.hj ? 'prev' : '' };
  const mostraDia = (i, ja) => {
    const d = dd(i); let n = 0, sel = op.getSel ? op.getSel() : null;
    for (const k in post) { const q = post[k], c = classe(D.p[k] || {}, d), sobe = D.sem || c && c !== 'bad' ? 1 : 0; n += sobe; if (q.c !== c || ja) { q.c = c; q.m.material = c === 'prev' ? mat.prev : c === 'bad' ? mat.nao : mat.cheio; q.s.visible = !sobe; q.s.material = c === 'bad' ? mat.nao : mat.falta; q.d.geometry = c ? disco : anel; q.d.material.color.copy(lin(M3.cor[c])) } q.alvo = sobe; if (ja) q.v = sobe; q.b.className = c + (sel === 'P' + k ? ' sel' : '') + (q.t.ret ? ' ret' : '') + (op.foco && op.foco.has('P' + k) ? ' foco' : '') }
    for (const w of vao) { const q = D.v[w.v.key] || {}, f = q.em && q.em <= d && (q.real || d > D.hj) ? 1 : 0; w.m.material = q.real ? cabo : caboPrev; w.alvo = f; if (ja) w.k = f; }
    if (dt) dt.innerHTML = `<b>${diaSem(d)}</b><small>${d === D.hj ? 'hoje, ' : d > D.hj ? 'previsto, ' : ''}${n} de ${tot} postes</small>`; if (rg && document.activeElement !== rg) rg.value = Math.round(i); sujo = true;
  };
  const icone = () => { if (bp) bp.innerHTML = ic(toca ? 'pausa' : 'play', 22) };
  const tocar = (de, ate, seg, fim) => { toca = { de, ate, seg: Math.max(.4, seg), t: 0, fim }; icone() };
  if (bp) bp.onclick = () => { girando = false; if (toca) { toca = null; icone(); return } const ini = t >= nd - .5 || t === nh && !D.prev ? 0 : t === nh ? 0 : t; tocar(ini, nd, Math.min(11, 2.5 + (nd - ini) * .16)) };
  if (rg) { rg.oninput = () => { toca = null; icone(); girando = false; t = +rg.value; mostraDia(t) } }
  mostraDia(0, true); if (quieto || !temFilme) { t = nh; mostraDia(nh, true) } else { t = 0; setTimeout(() => est.vivo && tocar(0, op.tv ? nd : nh, op.tv ? 13 : op.palco ? Math.max(2.4, Math.min(5, 1.8 + nh * .08)) : Math.min(3.4, 1.2 + nh * .07)), op.palco ? 250 : 650) }
  trocaBase(op.tv || op.palco ? 'limpa' : lsGet('fisc.base3d', 'limpa'));

  /* laço de desenho: só redesenha quando algo mudou */
  const mm = new T.Matrix4(), ajusta = () => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; rd.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); if (girando) quadro(); sujo = true }, ro = new ResizeObserver(ajusta); ro.observe(host); ajusta();
  const mola = x => x >= 1 ? 1 : 1 - Math.pow(1 - x, 3) * Math.cos(x * 7.2);
  function passo(dt_) {
    if (girando && !P2.size) { A.az += dt_ * (op.tv ? .05 : .035); enquadra(2); sujo = true }
    let mex = false; const k = quieto ? 1 : 1 - Math.exp(-dt_ * 6.5); for (const e of ['x', 'y', 'z', 'd', 'az', 'el']) { const df = A[e] - C[e]; if (Math.abs(df) > 1e-4) { C[e] += df * k; mex = true } }
    if (toca) { toca.t += dt_; const f = Math.min(1, toca.t / toca.seg); t = toca.de + (toca.ate - toca.de) * f; mostraDia(t); if (f >= 1) { const g = toca.fim; toca = null; icone(); g && g() } }
    for (const n in post) { const q = post[n]; if (q.v !== q.alvo) { q.v = q.alvo ? Math.min(1, q.v + dt_ * 1.5) : Math.max(0, q.v - dt_ * 3); sujo = true } const y = Math.max(.001, mola(q.v)); q.m.scale.y = y; q.m.visible = q.v > 0 }
    for (const w of vao) { if (w.k !== w.alvo) { w.k = w.alvo ? Math.min(1, w.k + dt_ * 1.3) : 0; sujo = true } w.m.visible = w.k > 0; w.tr.visible = w.k < 1; w.m.geometry.setDrawRange(0, Math.floor(w.n / 6 * w.k) * 6) }
    if (rede.pul && !rede.off && !quieto) { const Q = rede.pul; Q.t = (Q.t + dt_ * H * 1.9) % Q.passo; let i = 0; for (const q of Q.cam3) { let s = (Q.t - q.d0 % Q.passo + Q.passo) % Q.passo, j = 1; for (; s < q.L && i < Q.pu.instanceMatrix.count; s += Q.passo) { while (j < q.ac.length - 1 && q.ac[j] < s) j++; const f = (s - q.ac[j - 1]) / ((q.ac[j] - q.ac[j - 1]) || 1), a = q.k[j - 1], b = q.k[j]; Q.pu.setMatrixAt(i++, mm.makeTranslation(a[0] + (b[0] - a[0]) * f, H * .93, a[1] + (b[1] - a[1]) * f)) } } Q.pu.count = i; Q.pu.visible = true; Q.pu.instanceMatrix.needsUpdate = true; sujo = true } else if (rede.pul) Q0();
    if (mex || sujo) { desenha(); sujo = false; if (op.pronto) { const f = op.pronto; op.pronto = null; f() } }
  }
  function Q0() { if (rede.pul.pu.visible) { rede.pul.pu.visible = false; sujo = true } }
  function desenha() {
    poeCam(cam, C); rd.render(cena, cam);
    // números: o de trás some quando outro na frente ocupa o lugar
    const L = Object.values(post).map(q => { const [x, y, z] = naTela(q.x, H * (q.v > .5 || !q.t.lido ? 1.16 : 1.12) * (q.alvo || q.c === 'bad' ? Math.max(.35, q.v || 1) : 1), q.z); return { b: q.b, x, y, z, s: q.b.classList.contains('sel') } }); if (rede.et) { const [x, y, z] = naTela(rede.et.x, rede.et.y, rede.et.z); const hw = rede.et.b.offsetWidth / 2 + 6; L.push({ b: rede.et.b, x: x > -20 && x < host.clientWidth + 20 ? Math.max(hw, Math.min(host.clientWidth - hw, x)) : x, y, z, w: 46 }) }
    L.sort((a, b) => b.s - a.s || a.z - b.z); const oc = []; const W = host.clientWidth, HH = host.clientHeight; for (const q of L) { const fora = q.z > 1 || q.x < 8 || q.y < 8 || q.x > W - 8 || q.y > HH - 8, tapa = oc.some(p => Math.abs(p.x - q.x) < ((p.w || 0) + (q.w || 0) + 24) && Math.abs(p.y - q.y) < 21); if (fora || tapa && !q.s) { q.b.style.visibility = 'hidden'; continue } oc.push(q); q.b.style.visibility = ''; q.b.style.left = q.x.toFixed(1) + 'px'; q.b.style.top = q.y.toFixed(1) + 'px' }
  }
  // computador sem placa de vídeo: tira a sombra, desce a resolução e para o giro, para não travar
  let lento = 0, quadros = 0, leve = false; const alivia = ms => { if (leve || ++quadros < 6 || quadros > 90) return; lento += ms; if (quadros === 45 && lento / 39 > 48) { leve = true; if (op.palco && op.lento) return op.lento(); rd.shadowMap.enabled = false; sol.castShadow = false; somb.visible = false; rd.setPixelRatio(1); if (!op.tv) girando = false; cena.traverse(m => m.material && [].concat(m.material).forEach(x => x.needsUpdate = true)); ajusta() } };
  tela.addEventListener('webglcontextlost', e => { e.preventDefault(); if (!est.vivo) return; est.api.limpa(); host.innerHTML = '<div class="car">O 3D parou neste aparelho. Use a planta ou o mapa.</div>' });
  let ult = 0, raf = 0; const laco = ts => { if (!est.vivo) return; raf = requestAnimationFrame(laco); if (est.para) return; alivia(ts - ult); const q = Math.min(.05, (ts - ult) / 1000 || .016); ult = ts; if (host.isConnected) passo(q); else est.api.limpa() }; raf = requestAnimationFrame(laco);
  est.api = {
    refresh() { D = datas3d(getObra(o.id) || o); nd = dias3d(D.d0, D.d1); const h2 = dias3d(D.d0, D.hj); if (t === nh) t = h2; nh = h2; if (rg) { rg.max = nd } if (!toca) mostraDia(Math.min(t, nd)) },
    irPara(k) { const q = post[String(k).replace(/^P/, '')]; if (!q) return; girando = false; A.x = q.x; A.z = q.z; A.y = H * .5; A.d = Math.min(A.d, H * 5.2); A.el = Math.min(A.el, .5); this.refresh(); sujo = true },
    base: trocaBase, chave: () => { const b = $('#ch3', host); b && b.click() }, quadro: (n, seg) => { for (let i = 0; i < n; i++) passo((seg || 1) / n); desenha() }, dia: i => { toca = null; t = i; mostraDia(i, true) }, nd: () => nd, nh: () => nh, A, C,
    limpa() { est.vivo = false; cancelAnimationFrame(raf); ro.disconnect(); ouv.forEach(([a, e, f]) => a.removeEventListener(e, f)); cena.traverse(m => { m.geometry && m.geometry.dispose(); m.material && [].concat(m.material).forEach(x => { x.map && x.map.dispose(); x.dispose() }) }); rd.dispose(); rd.forceContextLoss && rd.forceContextLoss() }
  };
}
