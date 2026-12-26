/* Módulos: o app sobe aos poucos. Obras (empenho, painel, mapa e 3D) está sempre ligado; os outros o gestor libera
 * em Conta, para todas as empreiteiras ou só para algumas. O que está desligado não aparece na tela. */
'use strict';
const MODULOS = [
  ['campo', 'Campo', 'O encarregado fotografa o poste e o fiscal aprova. Com ele o app passa a prever quando a obra termina.', 'camera'],
  ['pde', 'PDE e PLV', 'A empreiteira pede o desligamento e o fiscal analisa pelo app.', 'raio'],
  ['medicao', 'Medição e documentos', 'BMD, FF, vistoria e TCO dentro da obra, com a assinatura da empreiteira.', 'assinar'],
  ['mods', 'Modificação de projeto', 'A empreiteira propõe a mudança na planta e a Copel decide.', 'lapis']
];
/** Módulo liberado? Com a obra, vale a empreiteira dela; sem obra, basta estar ligado para alguém. */
function mod(k, o) {
  const ve = (s, emp) => { const M = (S.raw[s.pref] || {}).modulos; if (!M) return true; const v = M[k]; if (v === 'todas') return true; if (!Array.isArray(v) || !v.length) return false; return !emp || v.some(x => normNome(x) === normNome(emp)) };
  if (o) { const s = sessObra(o); return s ? ve(s, o.empreiteira) : false }
  return S.sess.some(s => ve(s, s.papel === 'empreiteira' ? s.empresa : ''));
}
/** Quadro do gestor, na tela Conta: o que já está liberado e para quem. */
function modulosHtml(s) {
  const M = (S.raw[s.pref] || {}).modulos || {}, E = S.emps[s.pref] || [];
  return `<div class="modq" data-mp="${esc(s.pref)}"><h2>Módulos liberados${S.sess.length > 1 ? ' na ' + esc(s.div) : ''}</h2><p class="muted">O que está desligado não aparece para ninguém. Dá para começar com uma empreiteira e depois abrir para todas.</p>
    <div class="modr"><span>${ic('poste', 24)}</span><div><b>Obras</b><p>Empenho pelo PDF, painel, mapa da rede, 3D e BDO.</p></div><span class="chip ok">sempre ligado</span></div>
    ${MODULOS.map(([k, t, d, i]) => { const v = M[k] === undefined ? 'todas' : M[k], st = v === 'todas' ? 'todas' : Array.isArray(v) && v.length ? 'alg' : ''; return `<div class="modr" data-mk="${k}"><span>${ic(i, 24)}</span><div><b>${t}</b><p>${d}</p><div class="modemps" ${st === 'alg' ? '' : 'hidden'}>${E.length ? E.map(e => `<label><input type="checkbox" value="${esc(e)}" ${Array.isArray(v) && v.some(x => normNome(x) === normNome(e)) ? 'checked' : ''}>${esc(e)}</label>`).join('') : '<span class="small muted">Nenhuma empreiteira na aba chaves.</span>'}</div></div>
      <div class="seg">${[['', 'Desligado'], ['alg', 'Algumas'], ['todas', 'Todas']].map(([x, n]) => `<button type="button" data-mv="${x}" class="${st === x ? 'on' : ''}">${n}</button>`).join('')}</div></div>` }).join('')}</div>`;
}
function ligarModulos(app) {
  $$('.modq', app).forEach(q => {
    const s = sessDe(q.dataset.mp), raw = S.raw[s.pref] || {}; let tm = null;
    const le = () => { const m = {}; $$('[data-mk]', q).forEach(r => { const v = ($('.seg .on', r) || { dataset: {} }).dataset.mv; m[r.dataset.mk] = v === 'alg' ? $$('input:checked', r).map(i => i.value) : v || '' }); return m };
    const salva = () => { clearTimeout(tm); tm = setTimeout(async () => { const m = le(); try { const j = await api(s, 'salvarModulos', { modulos: m }); raw.modulos = j.modulos; IDB.set('cache:' + s.pref, raw).catch(() => { }); reindex(); aplicarModulos(); contadoresMenu(); toast('Módulos salvos') } catch (e) { toast(msgServidor(e), 1) } }, 500) };
    $$('[data-mk]', q).forEach(r => { $$('[data-mv]', r).forEach(b => b.onclick = () => { $$('[data-mv]', r).forEach(x => x.classList.toggle('on', x === b)); $('.modemps', r).hidden = b.dataset.mv !== 'alg'; if (b.dataset.mv !== 'alg' || $$('input:checked', r).length) salva() }); $$('input', r).forEach(i => i.onchange = salva) });
  });
}
/** Tira do menu o que ainda não foi liberado. */
function aplicarModulos() {
  const vis = (id, v) => { const e = $(id); if (e) e.classList.toggle('hidden', !v) };
  vis('#nav [data-v=pdes]', mod('pde')); vis('#nav [data-v=docs]', QUADRO || mod('medicao')); vis('#naveq', mod('campo') && S.sess.some(x => ['dono', 'supervisor_emp'].includes(funcaoDe(x))));
  const soCampo = S.sess.length && !souCopel() && innerWidth < 760; $$('.top .modesw').forEach(m => m.classList.toggle('hidden', !!soCampo || !mod('campo') || innerWidth < 760));
}
