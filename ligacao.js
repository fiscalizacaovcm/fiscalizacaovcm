/* Ligação com o app de Assinaturas: a AES que chega lá para assinar entra aqui sozinha, e a obra mostra o que já foi assinado.
 * Tudo em segundo plano: ninguém espera por ela, e no máximo uma pergunta a cada 10 minutos. */
'use strict';
let LIG_INDO = false, LIG_TX = '';
const ligDe = pref => ((S.raw[pref] || {}).ligD || { docs: [], aes: [] });
const copelLigada = () => S.sess.filter(s => s.papel !== 'empreiteira' && (S.raw[s.pref] || {}).lig);
async function buscarLigacao(agora) {
  if (LIG_INDO) return; LIG_INDO = true; let novas = 0;
  try {
    for (const s of copelLigada()) {
      const raw = S.raw[s.pref], ant = ligDe(s.pref); if (!agora && Date.now() - (ant.t || 0) < 600000) continue;
      let j; try { j = await api(s, 'novidadesAssinaturas', agora ? { agora: 1 } : {}) } catch (e) { raw.ligD = Object.assign({}, ant, { t: Date.now(), erro: e.rede ? 'sem conexão' : e.message }); continue }
      const mudou = difere(ant.docs, j.docs); raw.ligD = { t: Date.now(), docs: j.docs || [], aes: ant.aes || [] };
      if (s.papel === 'gestor') novas += await lerAesNovas(s, raw, j.aes || []);
      IDB.set('cache:' + s.pref, raw).catch(() => { });
      if (mudou && ['inicio', 'obra', 'obras'].includes(S.view)) render(true);
    }
  } finally { LIG_INDO = false; LIG_TX = ''; pintarLigacao() }
  if (novas) { toast(novas === 1 ? 'Entrou 1 AES do app de Assinaturas' : `Entraram ${novas} AES do app de Assinaturas`); await sincronizar(); if (S.view === 'nova' && !NOVA) vNova($('#app')) }
}
/** Lê o PDF de cada AES nova e registra os projetos. A que não der para ler, ou de empreiteira que o app não conhece, fica na tela Empenhar para o gestor resolver. */
async function lerAesNovas(s, raw, L) {
  const pend = []; let n = 0;
  for (const a of L) {
    const ja = (raw.ligD.aes || []).find(x => x.id === a.id); if (ja && ja.motivo && !ja.denovo) { pend.push(ja); continue }
    LIG_TX = `Lendo a AES ${a.numero}, que chegou para assinar…`; pintarLigacao();
    try {
      const p = await api(s, 'aesLigada', { id: a.id }), A = await lerAes(new File([b64Bytes(p.b64)], p.nome || 'AES.pdf', { type: 'application/pdf' })), lista = S.emps[s.pref] || [];
      const emp = casarEmpreiteira(a.empreiteira, lista) || casarEmpreiteira(A.empreiteiraAes, lista);
      if (!emp) { pend.push(Object.assign({}, a, { motivo: 'empreiteira', nomeEmp: a.empreiteira || A.empreiteiraAes || '', A })); continue }
      await api(s, 'registrarAes', { aes: Object.assign({}, A, { empreiteira: emp }), assinar: false, origem: 'assinaturas' }); n++;
    } catch (e) { if (e.rede) break; console.warn('AES ligada', a.numero, e); pend.push(Object.assign({}, a, { motivo: 'leitura', erro: e.message || String(e) })) }
  }
  raw.ligD.aes = pend; return n;
}
/** O que o app de Assinaturas sabe desta obra, do mais novo para o mais velho. */
function docsLig(o) { const n = String(o.projeto || '').replace(/\D/g, ''); return n ? ligDe(o.pref).docs.filter(d => (d.projetos || []).includes(n)).sort((a, b) => String(b.enviadoEm).localeCompare(String(a.enviadoEm))) : [] }
const ligSit = d => d.status === 'assinado' ? `<span class="chip ok">assinad${/^(AES|FF|Vistoria)$/.test(d.tipo) ? 'a' : 'o'} em ${dBR(diaDe(d.assinadoEm))}</span>` : d.status === 'conferir' ? '<span class="chip">em conferência</span>' : '<span class="chip alt">espera a empreiteira</span>';
const diaDe = iso => { const d = new Date(iso); return isNaN(d) ? '' : new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10) };
/** Linha "Assinaturas" dos dados da obra. */
function ligLinha(o) { const L = docsLig(o); return L.length ? `<b>Assinaturas</b><span class="ligs">${L.slice(0, 8).map(d => `<span>${esc(d.tipo)} ${ligSit(d)}</span>`).join('')}</span>` : '' }
/** FF assinada lá: a obra terminou e pode sair das ativas. */
function ffAssinada(o) { const L = docsLig(o); return L.length && !L.some(d => d.status !== 'assinado') ? L.find(d => d.tipo === 'FF') : null }

/* ---------- tela Empenhar ---------- */
function ligHtml() {
  if (!copelLigada().some(s => s.papel === 'gestor')) return '';
  const P = S.sess.flatMap(s => ligDe(s.pref).aes.map(a => Object.assign({ pref: s.pref }, a))), er = copelLigada().map(s => ligDe(s.pref).erro).filter(Boolean)[0];
  return `<div class="ligc"><span id="ligt">${LIG_TX ? esc(LIG_TX) : er ? `<b class="r">Sem resposta do app de Assinaturas:</b> ${esc(er)}` : 'As AES que chegam no app de Assinaturas entram aqui sozinhas.'}</span><button type="button" class="btn sm lk" id="ligb" ${LIG_INDO ? 'disabled' : ''}>Buscar agora</button></div>
    ${P.map(a => `<div class="envr ligp" data-lp="${esc(a.id)}" data-pref="${esc(a.pref)}"><div><b>AES ${esc(a.numero)}</b><p>${a.motivo === 'empreiteira' ? `Qual empreiteira do app é ${a.nomeEmp ? `“${esc(a.nomeEmp)}”` : 'a desta AES'}?` : `Não consegui ler o PDF: ${esc(a.erro)}`}</p></div>${a.motivo === 'empreiteira' ? `<select class="i"><option value="">Escolher…</option>${(S.emps[a.pref] || []).map(e => `<option>${esc(e)}</option>`).join('')}</select>` : '<button class="btn sm" data-ldn>Tentar de novo</button>'}</div>`).join('')}`;
}
function pintarLigacao() {
  const el = $('#lig'); if (!el || S.view !== 'nova') return; el.innerHTML = ligHtml();
  $('#ligb', el) && ($('#ligb', el).onclick = () => { S.sess.forEach(s => ligDe(s.pref).aes.forEach(a => { if (a.motivo === 'leitura') a.denovo = 1 })); buscarLigacao(true); pintarLigacao() });
  $$('.ligp', el).forEach(r => {
    const s = sessDe(r.dataset.pref), a = ligDe(s.pref).aes.find(x => x.id === r.dataset.lp), sel = $('select', r), b = $('[data-ldn]', r);
    if (b) b.onclick = () => { a.denovo = 1; buscarLigacao(true) };
    if (sel) sel.onchange = async () => {
      if (!sel.value) return; sel.disabled = true;
      try { await api(s, 'registrarAes', { aes: Object.assign({}, a.A, { empreiteira: sel.value }), assinar: false, origem: 'assinaturas' }); ligDe(s.pref).aes = ligDe(s.pref).aes.filter(x => x !== a); toast('AES ' + a.numero + ' registrada'); await sincronizar(); if (S.view === 'nova' && !NOVA) vNova($('#app')) } catch (e) { toast(msgServidor(e), 1); sel.disabled = false }
    };
  });
}
setInterval(() => { if (document.visibilityState === 'visible') buscarLigacao() }, 60000);
