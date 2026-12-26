/* Telas do app: moldura, entrada, Início, Painel, Mapa, Obras, página da obra, lista do campo e modo TV.
 * Carrega antes do app.js (que tem os dados, o servidor e os formulários). */
'use strict';

/* ===================== moldura: barra de cima com a pergunta e menu ===================== */
function montarMoldura() {
  $$('[data-ic]').forEach(e => { e.outerHTML = ic(e.dataset.ic, +e.dataset.tam || 21) });
  S.pg = ligarPergunta($('#pg'));
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'k' && S.sess.length) { e.preventDefault(); S.pg.foca() }
    if (e.key === 'Escape' && S.view === 'tv') go('painel');
  });
  // qualquer pedaço de frase com data-q faz a pergunta e abre a resposta
  document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('[data-q]'); if (a) { e.preventDefault(); S.pg.faz(a.dataset.q) } });
  // linhas que levam a algum lugar (data-h) sem ser link: clique em qualquer ponto da linha
  document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('[data-ir-h]'); if (a && !e.target.closest('a,button:not([data-ir-h])')) go(a.dataset.irH) });
}
const iniciais = n => { const p = String(n || '').trim().split(/\s+/).filter(Boolean); return ((p[0] || '')[0] || '') + (p.length > 1 ? p[p.length - 1][0] : '') };
const primeiroNome = () => (S.nome || (S.sess[0] || {}).responsavel || '').trim().split(/\s+/)[0] || '';
function atualizarTopo() {
  const a = $('.acct'); if (!a) return; const n = S.nome || (S.sess[0] || {}).responsavel || '';
  a.innerHTML = `<i>${esc(iniciais(n).toUpperCase() || '?')}</i><span>${esc(primeiroNome() || 'Conta')}</span>`;
  const inp = $('#pg input'); if (inp) { const t = innerWidth < 760 ? 'Pergunte ou busque' : 'Pergunte ou busque: “quais obras vão atrasar?”'; inp.dataset.ph = t; if (document.activeElement !== inp) inp.placeholder = t }
}
/** Pedaço de frase que vira pergunta quando clicado. */
const liga = (q, tx) => `<a href="#" data-q="${esc(q)}">${tx}</a>`;
const naoEncerrada = o => o.status !== 'concluida' && o.status !== 'cancelada';
const ondeTx = o => [souCopel() ? o.empreiteira : o.encarregado, o.municipio].filter(Boolean).map(esc).join(', ');
const barraObra = (I, h) => `<div class="bar"${h ? ` style="height:${h}px"` : ''}><i class="b-ok" style="width:${I.ok / (I.tot || 1) * 100}%"></i><i class="b-alt" style="width:${I.alt / (I.tot || 1) * 100}%"></i><i class="b-bad" style="width:${I.bad / (I.tot || 1) * 100}%"></i></div>`;
/** "3 h", "2 dias" desde uma data gravada. */
const haTempo = v => { const h = Math.max(0, (Date.now() - new Date(v)) / 36e5); return h < 1 ? 'agora há pouco' : h < 24 ? `há ${Math.floor(h)} h` : `há ${plural(Math.floor(h / 24), 'dia', 'dias')}` };
const diaSem = d => { const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${SEMANA[new Date(d + 'T12:00:00').getDay()]}, ${diaCurto(d)}` : '—' };
/** P1, P2, P3, P5 → "1 a 3 e 5" */
function postesTx(L) {
  const N = L.map(k => +String(k).replace(/^P/, '')).filter(n => !isNaN(n)).sort((a, b) => a - b), G = [];
  for (const n of N) { const u = G[G.length - 1]; u && u[1] === n - 1 ? u[1] = n : G.push([n, n]) }
  const T = G.map(([a, b]) => a === b ? String(a) : b === a + 1 ? `${a} e ${b}` : `${a} a ${b}`);
  if (!T.length) return plural(L.length, 'poste', 'postes');
  return (N.length === 1 ? 'poste ' : 'postes ') + (T.length > 1 ? T.slice(0, -1).join(', ') + (T[T.length - 1].includes(' e ') ? ', ' : ' e ') + T[T.length - 1] : T[0]);
}

/* ===================== entrada ===================== */
/** Desenho da entrada: uma rede de verdade, com os postes numerados e pintados como no app. */
function arteEntrada() {
  const P = [[176, 764, 1.5, 'ok'], [354, 700, 1.18, 'ok'], [500, 648, .94, 'fis'], [620, 607, .75, 'prox'], [720, 576, .6, ''], [803, 553, .48, ''], [870, 536, .38, '']];
  const topo = ([x, y, e], d) => [x + (d || 0) * e, y - 372 * e], C = { ok: ['#17864a', '#fff'], fis: ['#1565d8', '#fff'], prox: ['#ff7a1f', '#1e1e1c'], '': ['#fff', '#1e1e1c'] };
  const cabo = (a, b, d) => { const [x1, y1] = topo(a, d), [x2, y2] = topo(b, d), f = 15 * (a[2] + b[2]) / 2; return `M${x1.toFixed(1)} ${y1.toFixed(1)}Q${((x1 + x2) / 2).toFixed(1)} ${((y1 + y2) / 2 + f * 1.6).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}` };
  let s = '<path d="M0 800C190 760 320 690 470 652C640 610 790 560 900 540L900 1000L0 1000Z" fill="#ebebe9"/><path d="M0 846C210 800 360 716 520 668C680 622 810 574 900 552" fill="none" stroke="#c4c4c0" stroke-width="2.5"/>';
  for (let i = 0; i < P.length - 1; i++) { const feito = i < 2, novo = i === 2; [-74, 0, 74].forEach(d => { s += `<path d="${cabo(P[i], P[i + 1], d)}" fill="none" style="--i:${i}" stroke="${feito ? '#1e1e1c' : novo ? '#ff7a1f' : '#c4c4c0'}" stroke-width="${(novo ? 3.6 : 2.2) * (P[i][2] * .5 + .5)}" ${feito || novo ? 'pathLength="1" class="cb"' : 'stroke-dasharray="7 7" class="fu"'}/>` }) }
  P.slice().reverse().forEach((p, k) => {
    const n = P.length - k, [x, y, e, st] = p, fut = st === '', t = fut ? '#a4a7aa' : '#1e1e1c', f = fut ? '#f5f5f4' : '#fff', w = 2.6 * (e * .5 + .5);
    s += `<g class="${fut ? 'fu' : 'ps'}" style="--i:${n - 1};transform-origin:${x}px ${y}px" stroke="${t}" stroke-width="${w}" ${fut ? 'stroke-dasharray="6 5"' : ''} fill="${f}"><path d="M${x - 9 * e} ${y}L${x - 5 * e} ${y - 356 * e}H${x + 5 * e}L${x + 9 * e} ${y}Z"/><path d="M${x - 88 * e} ${y - 346 * e}H${x + 88 * e}V${y - 334 * e}H${x - 88 * e}Z"/>${[-74, 0, 74].map(d => `<path d="M${x + (d - 5) * e} ${y - 346 * e}V${y - 366 * e}H${x + (d + 5) * e}V${y - 346 * e}Z"/>`).join('')}${n === 2 ? `<path d="M${x + 9 * e} ${y - 268 * e}h${40 * e}v${58 * e}h${-40 * e}z"/>` : ''}</g>`;
    const [cf, ct] = C[st], r = Math.max(13, 30 * e), cy = y + r * 1.45; s += `<g class="nm" style="--i:${n - 1};transform-origin:${x}px ${cy}px"><circle cx="${x}" cy="${cy}" r="${r}" fill="${cf}" stroke="${st ? '#fff' : '#a4a7aa'}" stroke-width="3"/><text x="${x}" y="${cy + r * .36}" text-anchor="middle" font-size="${r * 1.04}" font-weight="750" fill="${ct}" stroke="none">${n}</text></g>`;
  });
  // a energia chega até onde a obra já foi
  if (!semMov()) s += [0, 1.15, 2.3].map(d => `<circle r="7" fill="#ff7a1f" opacity="0"><animateMotion dur="3.45s" begin="${2.4 + d}s" repeatCount="indefinite" path="${[0, 1, 2].map(i => { const c = cabo(P[i], P[i + 1], 0); return i ? c.replace(/^M[^Q]+/, '') : c }).join('')}"/><animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.08;.9;1" dur="3.45s" begin="${2.4 + d}s" repeatCount="indefinite"/><animate attributeName="r" values="9;5" dur="3.45s" begin="${2.4 + d}s" repeatCount="indefinite"/></circle>`).join('');
  return `<svg viewBox="0 0 900 1000" preserveAspectRatio="xMidYMid slice" class="rede" aria-hidden="true">${s}</svg>`;
}
function vLogin(app, adicionando) {
  document.body.classList.remove('campo');
  app.innerHTML = `<div class="login"><div class="arte">${arteEntrada()}</div><div class="card">
    <div class="logo"><span class="mk0">${ic('poste', 25)}</span>Fiscalização de Obras</div>
    <label class="f" for="cod">${adicionando ? 'Código de acesso da outra divisão' : 'Seu código de acesso'}</label>
    <input class="i" id="cod" placeholder="CEP-AB12-CD34" maxlength="13" autocapitalize="characters" autocomplete="off" spellcheck="false">
    <button class="btn pri gr" id="entrar" style="margin-top:14px">Entrar</button>
    ${adicionando ? '<button class="btn" id="canc" style="margin-top:8px">Cancelar</button>' : ''}
    <div id="lmsg" style="margin-top:12px;min-height:22px;color:var(--bad);font-weight:600"></div>
    <p class="small muted" style="margin-top:18px">O código vem da fiscalização da sua divisão. Sem código, fale com o gestor da obra.</p>
    <p class="small muted" style="margin-top:6px">Versão ${VERSAO_APP}</p>
  </div></div>`;
  let entrando = false;   // Enter + clique no Entrar não pode logar duas vezes (aparecia tudo em dobro)
  const go_ = async () => {
    if (entrando) return;
    const c = $('#cod').value.trim().toUpperCase(); const msg = $('#lmsg');
    const d = divisaoDoCodigo(c);
    if (!d) { msg.textContent = 'Código não reconhecido. Confira as letras do início.'; return }
    if (!d.url) { msg.textContent = `A divisão ${d.sigla} ainda não está ligada ao app.`; return }
    if (sessDe(d.pref)) { msg.textContent = `Você já está conectado à ${d.sigla}.`; return }
    entrando = true; $('#entrar').disabled = true; $('#entrar').textContent = 'Entrando…'; msg.textContent = '';
    try {
      const j = await api({ url: d.url, chave: c }, 'login', { comDados: 1, v: 2 });
      if (j.dados && j.dados.ok !== false) PRE_DADOS[d.pref] = j.dados;
      S.sess = S.sess.filter(x => x.pref !== d.pref);   // uma conta por divisão
      S.sess.push({ pref: d.pref, div: j.perfil.divisao || d.sigla, url: d.url, chave: c, papel: j.perfil.papel, funcao: j.perfil.funcao, empresa: j.perfil.empresa, responsavel: j.perfil.responsavel });
      salvarSess(); garantirNome();
      if (j.perfil.papel === 'empreiteira') lsSet('fisc.modo', innerWidth < 760 ? 'campo' : 'gestao');
      irPara('inicio');
      await sincronizar(); route();
    } catch (e) { entrando = false; $('#entrar').disabled = false; $('#entrar').textContent = 'Entrar'; msg.textContent = e.rede ? 'Sem conexão com o servidor. Tente de novo com sinal.' : e.message }
  };
  $('#entrar').onclick = go_;
  $('#cod').oninput = e => { const i = e.target, v = fmtCodigo(i.value); if (v !== i.value) i.value = v };   // o traço entra sozinho: CEP-XXXX-XXXX
  $('#cod').onkeydown = e => { if (e.key === 'Enter') go_() };
  $('#canc') && ($('#canc').onclick = () => { irPara('painel'); route() });
  setTimeout(() => $('#cod') && $('#cod').focus(), 50);
}

/* ===================== o que pede ação ===================== */
/** Motivos de uma obra, do mais urgente para o menos: { p, tx, bt, h }. p menor = mais urgente. */
function motivosObra(o) {
  const I = S.idx[o.id], V = previsao(o), cp = mod('campo', o), copel = souCopel(), fisc = podeFiscalizar(o), L = [], campo = S.mode === 'campo', falta = I.tot - I.exec;
  const h = k => campo ? 'campo-' + o.id : 'obra-' + o.id + (k ? '/' + k : ''), nf = aFiscalizar(o).length;
  const faltaTx = cp && falta ? ` e ${falta === 1 ? 'falta 1 poste' : `faltam ${falta} postes`}` : '';
  if (V.st === 'vencida') L.push({ p: 1, tx: `<i class="r">Prazo venceu há ${plural(V.diasVenc, 'dia', 'dias')}</i>${faltaTx}.`, bt: 'Ver a obra', h: h('') });
  const reps = I.rep ? [...I.postes.keys()].filter(k => fiscPoste(I, k) === 'reprovado') : [];
  if (reps.length) L.push(copel ? { p: 3, tx: `${plural(reps.length, 'poste reprovado espera', 'postes reprovados esperam')} a empreiteira refazer (${esc(nomePostes(reps))}).`, bt: 'Ver os postes', h: h('campo') } : { p: 0, tx: `<i class="r">Refazer ${esc(postesTx(reps))}</i>: ${reps.length > 1 ? 'reprovados' : 'reprovado'} pelo fiscal.`, bt: 'Abrir', h: 'campo-' + o.id });
  if (nf && fisc) { const meu = !o.fiscal || meusNomes().includes(normNome(o.fiscal)); L.push({ p: meu ? 1 : 2, eu: meu, tx: meu ? `${plural(nf, 'poste executado espera', 'postes executados esperam')} a sua fiscalização.` : `${plural(nf, 'poste executado espera', 'postes executados esperam')} ${esc(o.fiscal.split(' ')[0])} fiscalizar.`, bt: 'Fiscalizar', h: h('campo') }) }
  const ff = copel && podeEditarObra(o) && ffAssinada(o); if (ff) L.push({ p: 1, tx: `A FF foi assinada em ${diaCurto(diaDe(ff.assinadoEm))}. A obra já pode ser encerrada.`, bt: 'Encerrar', h: h('') });
  if (cp && I.etapa === 'medida' && copel && !ff) L.push({ p: 1, tx: 'Todos os postes aprovados. Falta a medição final e a FF.', bt: 'Encerrar', h: h('docs') });
  if (V.st === 'atrasa') L.push({ p: 2, tx: `No ritmo de hoje <i class="r">passa ${plural(V.atraso, 'dia', 'dias')} do prazo</i>, termina por volta de ${diaCurto(V.fim)}.`, bt: 'Ver a obra', h: h('') });
  if (cp && I.bad) { const k = [...I.postes.keys()].find(k => statusPoste(o, k).startsWith('bad')), r = k && I.postes.get(k).last; L.push({ p: 3, tx: `${I.bad === 1 ? esc(rotuloPoste(o, k)) + ' não executado' : `${I.bad} postes não executados`}${r && r.alt && r.alt[0] ? `: ${esc(r.alt[0].toLowerCase())}` : ''}.`, bt: 'Ver os postes', h: h('campo') }) }
  const sem = I.ultimo ? Math.floor((Date.now() - new Date(I.ultimo)) / 864e5) : null, emp = o.empenhoEm && !I.exec ? -diasAte(String(o.empenhoEm).slice(0, 10)) : 0;
  if (cp && sem != null && sem >= 5 && falta) L.push({ p: 4, tx: `Sem registro de campo há ${sem} dias.`, bt: 'Ver a obra', h: h('') });
  if (cp && emp >= 7) L.push({ p: 4, tx: `Empenhada há ${emp} dias e nenhum poste ainda.`, bt: 'Ver a obra', h: h('') });
  if (V.st === 'justa') L.push({ p: 4, tx: V.sem ? `Prazo ${V.dias ? 'em ' + plural(V.dias, 'dia', 'dias') : 'hoje'}, ${diaCurto(V.prazo)}.` : `Prazo ${diaCurto(V.prazo)} quase sem folga.`, bt: 'Ver a obra', h: h('') });
  // cadastro incompleto só pesa enquanto a obra não anda pelo app
  if (!cp && copel && !campo) { const f = [!o.fiscal && 'o fiscal', !o.prazo && 'o prazo', !o.pep && 'o PEP', !(o.projGeo && o.projGeo.postes) && !posObra(o) && 'a localização'].filter(Boolean); if (f.length) L.push({ p: 5, tx: `Falta informar ${f.length > 1 ? f.slice(0, -1).join(', ') + ' e ' + f[f.length - 1] : f[0]}.`, bt: 'Completar', h: h('dados') }) }
  return L.sort((a, b) => a.p - b.p);
}
/** Uma linha por obra, com o motivo mais urgente e o que depende de quem está olhando (o resto aparece dentro da obra). */
function linhaObra(o) { const M = motivosObra(o); if (!M.length) return null; const b = M.find((x, i) => i && x.eu); return Object.assign({ o }, M[0], { cx: M[0].tx, tx: M[0].tx + (b ? ' ' + b.tx : ''), v: diasAte(o.prazo) ?? 999 }) }
/** Modificação de projeto proposta: linha própria, porque pede uma decisão. */
function modLinha(m) { const o = getObra(m.obra), T = { suprimir: 'tirar', deslocar: 'deslocar', acrescentar: 'acrescentar', alterar: 'mudar' }, i = m.itens || [], a = i[0] || {}; const quer = i.length > 1 ? `propôs ${i.length} mudanças no projeto` : `quer ${T[a.tipo] || 'mudar'} ${a.tipo === 'acrescentar' ? 'um poste' : 'o poste ' + esc(a.poste || '')}`; return { k: m.id, p: 1, o, cx: `A ${esc(m.empresa || 'empreiteira')} ${quer}.`, foco: a.poste ? ['P' + a.poste] : null, tx: `Modificação de projeto: ${i.length > 1 ? plural(i.length, 'mudança proposta', 'mudanças propostas') : `${T[a.tipo] || 'mudar'} ${a.tipo === 'acrescentar' ? 'um poste' : 'o poste ' + esc(a.poste || '')}`}${m.empresa ? ' pela ' + esc(m.empresa) : ''}.`, bt: 'Analisar', h: S.mode === 'campo' ? 'campo-' + m.obra : 'obra-' + m.obra + '/projeto', v: diasAte(o && o.prazo) ?? 999 } }
const SEMANA_LONGA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
function pdeLinha(d) {
  const o = getObra(d.obra), meu = meusNomes().includes(normNome(d.fiscal)), copel = souCopel(), tarde = Date.now() - new Date(d.solicitadoEm) > 864e5;
  const quando = `${esc(d.tipo)} para <b>${diaSem(d.data)}</b>, ${esc(d.horaIni)} às ${esc(d.horaFim)}, ${esc(postesTx(d.postes))}`;
  const tit = `${d.tipo === 'DEC Voluntário' ? 'DEC' : d.tipo} em ${diaCurto(d.data)}`, sem = SEMANA_LONGA[new Date(d.data + 'T12:00:00').getDay()], sub = [o && o.projeto, ondeTx(o || {})].filter(Boolean).join(', '), hora = `${sem}, das ${esc(d.horaIni)} às ${esc(d.horaFim)}, ${esc(postesTx(d.postes))}.`, extra = { tit, sub, foco: d.postes, desliga: true };
  if (d.status === 'devolvido') return { ...extra, cx: `<i class="r">Devolvido:</i> ${esc(d.motivo || 'ver com o fiscal')}.`, p: copel ? 5 : 0, o, tx: `${quando}. <i class="r">Devolvido:</i> ${esc(d.motivo || 'ver com o fiscal')}.`, bt: copel ? 'Ver' : 'Corrigir', at: copel ? `data-pdet="${esc(d.id)}"` : `data-pcor="${esc(d.id)}"`, v: diasAte(d.data) };
  return { ...extra, cx: `${hora} Pedido ${haTempo(d.solicitadoEm)}.`, p: meu ? 0 : copel ? 2 : 4, o, tx: `${quando}. Pedido ${tarde ? `<i class="r">${haTempo(d.solicitadoEm)}</i>` : haTempo(d.solicitadoEm)}${copel && !meu ? `, com ${esc(String(d.fiscal || '').split(' ')[0])}` : ''}.`, bt: meu || papelObra(o) === 'gestor' ? 'Analisar' : 'Ver', at: `data-pdet="${esc(d.id)}"`, v: diasAte(d.data) };
}
function fazHtml(x) {
  const at = x.at || (x.h ? `data-ir-h="${esc(x.h)}"` : '');
  return `<div class="faz" ${x.h ? `data-ir-h="${esc(x.h)}"` : ''}>${x.o ? tracado(x.o, { w: 148, h: 46 }) : `<span class="faz-i">${ic(x.ico || 'doc', 26)}</span>`}
    <div style="min-width:0"><b class="nu">${esc(x.o ? x.o.projeto : x.ti)}</b>${x.o ? ` <span class="de">${ondeTx(x.o)}</span>` : ''}<span class="pq">${x.tx}</span></div><button type="button" class="btn sm" ${at}>${x.bt}</button></div>`;
}
/* ===================== Início: uma coisa de cada vez ===================== */
const saudacao = () => { const h = new Date().getHours(); return h < 5 || h >= 18 ? 'Boa noite' : h < 12 ? 'Bom dia' : 'Boa tarde' };
/** Caixa de seção usada também na tela de equipe. */
const secIni = (id, tit, corpo, cls = '') => corpo ? `<div class="hsec ${cls}" id="${id}"><div class="hsec-t">${tit}</div>${corpo}</div>` : '';
const vazioIni = t => `<p class="vazio">${t}</p>`;
function abrirObraIni(id) { go(S.mode === 'campo' ? 'campo-' + id : 'obra-' + id) }
const avisoFila = () => S.fila.length ? `<div class="note" style="margin:10px 0;display:flex;gap:10px;align-items:center">${ic('semsinal', 22)}<span style="flex:1">${plural(S.fila.length, 'registro guardado', 'registros guardados')} no aparelho esperando sinal.</span><button class="btn sm" id="envf">Enviar agora</button></div>` : '';
const trocaModo = () => souCopel() && S.mode === 'campo' ? `<div class="modesw seg"><button data-m="gestao">Gestão</button><button data-m="campo" class="on">Campo</button></div>` : '';
function vInicio(app) {
  const f = minhaFuncao();
  if ((f === 'encarregado' || f === 'supervisor_emp') && !S.nome && !(S.sess[0] || {}).responsavel) { app.innerHTML = ''; pedirNome(() => render()); return }
  f === 'encarregado' && mod('campo') ? vInicioEnc(app) : vHoje(app);
  ligarPdeCards(app, pdesIni());
  $$('#app .modesw button').forEach(b => b.onclick = () => { lsSet('fisc.modo', b.dataset.m); go('inicio') });
  $('#envf') && ($('#envf').onclick = () => enviarFila());
  $('#inst') && mostrarInstalar($('#inst'));
}

/* O palco: a obra que mais precisa de você se monta na tela, com uma frase e um botão. "Depois" traz a próxima. */
const HJ = { L: [], i: 0, v: null, t: 0, sem3d: false };
const chaveHj = x => x ? [x.k || (x.o ? x.o.id : x.ti), x.bt, x.at || x.h].join('|') : '';
function dadosHoje() { const f = minhaFuncao(), B = f === 'dono' || f === 'supervisor_emp' ? iniEmpresa(f) : iniCopel(f); B.L = B.L.filter(Boolean).sort((a, b) => a.p - b.p || (a.v ?? 999) - (b.v ?? 999)); return B }
const numerosHj = N => N.map(n => `<a class="hj-k ${n.ruim ? 'ruim' : ''}" href="#${n.h}" data-pn="${n.pn || ''}"><b data-conta="${n.v}">${fmt(n.v)}</b><span>${n.t}</span></a>`).join('');
function vHoje(app) {
  const B = dadosHoje(), nome = primeiroNome(), campo = S.mode === 'campo'; HJ.L = B.L; if (HJ.i >= HJ.L.length) HJ.i = 0;
  app.innerHTML = `<section class="agora ${campo ? 'cel' : ''}" id="agora"><div class="hj-p" id="hjp"></div>
    <header class="hj-o"><p>${saudacao()}${nome ? ', ' + esc(nome) : ''}.</p>${trocaModo()}</header><div class="hj-t" id="hjt"></div><div class="hj-n" id="hjn">${numerosHj(B.nums)}</div></section>${avisoFila()}${campo ? `<div id="inst"></div>${B.baixo || ''}` : ''}`;
  ligarNumerosHj(); hjMostra(HJ.i, 0);
  // deslizar com o dedo passa para a próxima (ou volta)
  let x0 = null; const t = $('#hjt'); t.addEventListener('touchstart', e => { x0 = e.touches[0].clientX }, { passive: true }); t.addEventListener('touchend', e => { const d = e.changedTouches[0].clientX - (x0 ?? 0); if (x0 != null && Math.abs(d) > 60) hjPasso(d < 0 ? 1 : -1); x0 = null }, { passive: true });
}
const ligarNumerosHj = () => $$('#hjn [data-pn]').forEach(a => a.onclick = () => { if (a.dataset.pn) PN = a.dataset.pn });
/** Chegou dado novo do servidor: troca só o que mudou, sem recomeçar a cena. */
function hjAtualiza() {
  if (!$('#agora')) return; const B = dadosHoje(), at = HJ.L[HJ.i], k = chaveHj(at); HJ.L = B.L; const h = numerosHj(B.nums), n = $('#hjn'); if (n.dataset.h !== h) { n.innerHTML = h; n.dataset.h = h; ligarNumerosHj() }
  const i = B.L.findIndex(x => chaveHj(x) === k); if (i < 0) { hjMostra(Math.min(HJ.i, Math.max(0, B.L.length - 1)), 1); return } HJ.i = i; const t = hjTexto(B.L[i], i, B.L.length); if ($('#hjt').dataset.h !== t) hjEscreve();
}
function hjTexto(x, i, n) {
  if (!x) return `<h1 class="fr">Tudo em dia.</h1><p class="hj-x">Nada espera você agora.</p><div class="hj-b"><a class="btn pri gr" href="#${S.mode === 'campo' ? 'campo' : 'obras'}">Ver as obras</a></div>`;
  const sub = x.sub != null ? x.sub : x.o ? ondeTx(x.o) : '', at = x.at || (x.h ? `data-ir-h="${esc(x.h)}"` : '');
  return `${n > 1 ? `<button type="button" class="hj-q" id="hjl">${i + 1} de ${n}${ic('lista', 17)}</button>` : ''}<h1>${esc(x.tit || (x.o ? x.o.projeto : x.ti))}</h1>${sub ? `<p class="hj-s">${sub}</p>` : ''}<p class="hj-x">${x.cx || x.tx}</p>
    <div class="hj-b"><button type="button" class="btn pri gr" ${at}>${x.bt}</button>${n > 1 ? '<button type="button" class="btn gr lk" id="hjd">Depois</button>' : ''}</div>`;
}
function hjEscreve() {
  const t = $('#hjt'), h = hjTexto(HJ.L[HJ.i], HJ.i, HJ.L.length); t.innerHTML = h; t.dataset.h = h; ligarPdeCards(t, pdesIni());
  $('#hjd') && ($('#hjd').onclick = () => hjPasso(1)); $('#hjl') && ($('#hjl').onclick = hjLista);
}
const hjPasso = d => { const n = HJ.L.length; if (n > 1) hjMostra((HJ.i + d + n) % n, d) };
function hjMostra(i, dir) { HJ.i = i; trocarBloco($('#hjt'), dir, hjEscreve); hjCena(HJ.L[i]) }
function hjLista() {
  openLayer(`<div class="ov"><div class="box" style="max-width:760px"><div style="display:flex;align-items:center;gap:12px"><h2 style="flex:1;margin:0">${plural(HJ.L.length, 'coisa', 'coisas')} para resolver</h2><button class="btn sm lk" id="hjx" aria-label="Fechar">${ic('x', 22)}</button></div><div style="margin-top:10px">${HJ.L.map(fazHtml).join('')}</div></div></div>`);
  const l = $('#layer'); ligarPdeCards(l, pdesIni()); $('#hjx').onclick = closeLayer; $('.ov', l).onclick = e => { if (e.target.classList.contains('ov')) closeLayer() }; entrar(l);
}
/** A cena: primeiro o traçado se desenha (na hora, em qualquer aparelho); se der 3D, a obra sobe por cima dele. */
function hjCena(x) {
  const p = $('#hjp'); if (!p) return; clearTimeout(HJ.t); [...p.children].forEach(a => { a.classList.add('sai'); setTimeout(() => a.remove(), 450) }); if (HJ.v) { const v = HJ.v; HJ.v = null; setTimeout(() => v.fim(), 460) }
  const c = document.createElement('div'), r = p.getBoundingClientRect(), larga = r.width > 860; c.className = 'hj-c entra'; p.appendChild(c); setTimeout(() => c.classList.remove('entra'), 2200);
  if (!x || !x.o) { c.innerHTML = cenaSem(x); return }
  const n = pontosObra(x.o).length || 1, w = Math.round(larga ? r.width * .47 : r.width - 40), h = Math.round(r.height * (larga ? .56 : .74)); c.innerHTML = tracado(x.o, { w, h, r: Math.max(9, Math.min(19, w / n / 3)), num: true, foco: x.foco && x.foco.length ? new Set(x.foco) : null });
  if (HJ.sem3d || semMov() || !temWebgl()) return;
  HJ.t = setTimeout(() => {
    if (!c.isConnected || S.view !== 'inicio') return; const h3 = document.createElement('div'); h3.className = 'p3d palco3'; c.appendChild(h3);
    const v = HJ.v = maquete(h3, x.o, { palco: true, foco: x.foco && new Set(x.foco), desliga: !!x.desliga, onPoste: () => abrirObraIni(x.o.id), pronto: () => c.classList.add('tem3'), lento: () => { HJ.sem3d = true; c.classList.remove('tem3'); setTimeout(() => { v.fim(); h3.remove(); if (HJ.v === v) HJ.v = null }, 700) } });
  }, 900);
}
/** Cena do que não é obra: papel sendo lido, assinatura, equipe; e a rede ligada quando está tudo em dia. */
function cenaSem(x) {
  if (!x) return `<div class="hj-r">${arteEntrada()}</div>`; const L = (y, w) => `<path d="M150 ${y}h${w}" stroke="#c4c4c0" stroke-width="9" stroke-linecap="round"/>`, folha = `<path d="M96 40h240l74 74v336a16 16 0 0 1-16 16H96a16 16 0 0 1-16-16V56a16 16 0 0 1 16-16Z" fill="#fff" stroke="#1e1e1c" stroke-width="5"/><path d="M336 40v58a16 16 0 0 0 16 16h58" fill="none" stroke="#1e1e1c" stroke-width="5"/>`;
  if (x.ico === 'capacete') return `<div class="hj-i">${ic('capacete', 260)}</div>`;
  if (x.ico === 'assinar') return `<svg class="hj-d" viewBox="0 0 490 510" aria-hidden="true">${folha}${L(170, 180)}${L(212, 230)}${L(254, 140)}<path class="ass" pathLength="1" d="M140 392c30-64 56-88 62-60s-26 74-10 72 34-70 50-68-10 62 10 58 26-44 42-42-6 40 12 38 30-16 44-22" fill="none" stroke="#ff7a1f" stroke-width="8" stroke-linecap="round"/></svg>`;
  return `<svg class="hj-d" viewBox="0 0 490 510" aria-hidden="true">${folha}${L(170, 200)}${L(212, 150)}<g class="lido"><path d="M150 380L215 310L285 345L345 290" fill="none" stroke="#1e1e1c" stroke-width="5"/>${[[150, 380], [215, 310], [285, 345], [345, 290]].map(([a, b], i) => `<circle style="--i:${i};transform-origin:${a}px ${b}px" cx="${a}" cy="${b}" r="16" fill="#ff7a1f" stroke="#fff" stroke-width="5"/>`).join('')}</g><path class="leit" d="M70 60H420" stroke="#ff7a1f" stroke-width="6" stroke-linecap="round"/></svg>`;
}
/** Os três números do rodapé. */
function numerosIni(A, W) {
  const cp = mod('campo'), s = k => A.reduce((n, o) => n + S.idx[o.id][k], 0), r = W.filter(V => V.st === 'atrasa' || V.st === 'vencida').length, cel = S.mode === 'campo';
  return [{ v: A.length, t: A.length === 1 ? 'obra' : 'obras', h: cel ? 'campo' : 'obras' }, cp ? { v: s('exec'), t: `de ${fmt(s('tot'))} postes`, h: 'painel', pn: 'ritmo' } : { v: Math.round(s('usPrev')), t: 'US em carteira', h: 'painel', pn: 'emps' }, { v: r, t: 'fora do prazo', ruim: r > 0, h: 'painel', pn: 'prazos' }];
}

/* --- Copel: gestor, supervisor de obras e fiscal --- */
function iniCopel(f) {
  const T = ativasIni(), eu = meusNomes(), minhas = f === 'fiscal' ? T.filter(o => eu.includes(normNome(o.fiscal))) : [], A = minhas.length ? minhas : T, W = previsoes(A);
  const P = pdesIni().filter(d => A.some(o => o.id === d.obra) || eu.includes(normNome(d.fiscal))), hj = P.filter(d => d.status === 'aprovado' && d.data === hoje()).sort((a, b) => String(a.horaIni).localeCompare(b.horaIni)), aes = S.sess.filter(s => s.papel === 'gestor').flatMap(s => aesPendentes(s.pref));
  const L = P.filter(d => d.status === 'solicitado').map(pdeLinha).concat(modsPendentes().filter(m => A.some(o => o.id === m.obra)).map(modLinha), A.map(linhaObra), hj.map(d => ({ k: 'hoje' + d.id, p: 2, o: getObra(d.obra), tit: `Em campo hoje`, sub: [d.projeto, d.empreiteira].filter(Boolean).map(esc).join(', '), cx: `${esc(d.tipo)} das ${esc(d.horaIni)} às ${esc(d.horaFim)}, ${esc(postesTx(d.postes))}.`, tx: `${esc(d.tipo)} hoje, das ${esc(d.horaIni)} às ${esc(d.horaFim)}.`, foco: d.postes, desliga: true, bt: 'Ver', at: `data-pdet="${esc(d.id)}"`, v: 0 })));
  if (aes.length) L.push({ p: 1, ico: 'doc', ti: `AES ${[...new Set(aes.map(x => x.aes || x.numero).filter(Boolean))].slice(0, 2).join(', ')}`.trim(), tx: `${plural(aes.length, 'projeto espera', 'projetos esperam')} o PDF para empenhar.`, bt: 'Empenhar', h: 'nova' });
  return { L, nums: numerosIni(A, W) };
}

/* --- Empreiteira: dono e supervisor --- */
function iniEmpresa(f) {
  const A = ativasIni(), W = previsoes(A), P = pdesIni().filter(d => d.status !== 'cancelado'), ord = (a, b) => String(a.data + a.horaIni).localeCompare(String(b.data + b.horaIni)), dp = docsPend();
  // obras com poste por executar que não está em nenhum PDE de hoje em diante
  const cob = {}; P.filter(d => (d.status === 'aprovado' || d.status === 'solicitado') && String(d.data) >= hoje()).forEach(d => d.postes.forEach(k => cob[d.obra + '|' + k] = 1));
  const semPde = o => (o.postes || []).filter(p => { const st = S.idx[o.id].postes.get('P' + p.n); return !(st && st.last && EXEC.has(st.last.tipo)) && !cob[o.id + '|P' + p.n] }).length;
  const L = P.filter(d => d.status === 'devolvido').map(pdeLinha).concat(P.filter(d => d.status === 'solicitado').map(pdeLinha), A.map(o => { const x = linhaObra(o), n = mod('pde', o) ? semPde(o) : 0; if (!n) return x; const tx = `${plural(n, 'poste sem', 'postes sem')} PDE marcado.`; return x && x.p < 2 ? Object.assign(x, { tx: x.tx + ' ' + tx }) : { p: 2, o, cx: tx, tx: (x ? x.tx + ' ' : '') + tx, bt: 'Pedir PDE', at: `data-opde="${esc(o.id)}"`, v: diasAte(o.prazo) ?? 999 } }));
  const semEnc = mod('campo') && equipeMinha().some(e => e.ativo) ? A.filter(o => !o.encarregado) : [];
  if (dp) L.push({ p: 0, ico: 'assinar', ti: plural(dp, 'documento', 'documentos'), tx: 'AES, BMD, FF ou vistoria esperando a sua assinatura.', bt: 'Assinar', h: 'assinar' });
  else if (mod('medicao') && !assTotal()) L.push({ p: 5, ico: 'assinar', ti: 'Assinatura da empresa', tx: 'Cadastre uma vez e assine BMD e FF com um toque.', bt: 'Cadastrar', h: 'assinatura' });
  if (semEnc.length) L.push({ p: 3, ico: 'capacete', ti: plural(semEnc.length, 'obra sem encarregado', 'obras sem encarregado'), tx: 'Enquanto não despachar, toda a equipe vê a obra.', bt: 'Despachar', h: 'equipe' });
  const prox = P.filter(d => d.status === 'aprovado' && String(d.data) >= hoje() && String(d.data) <= diaMais(20)).sort(ord).slice(0, 2);
  return { L, nums: numerosIni(A, W), baixo: mod('pde') && prox.length ? `<div class="sec"><h2>Próximos desligamentos</h2>${prox.map(d => pdeCardHtml(d, 'sup')).join('')}</div>` : '' };
}

/* --- Encarregado: a obra perto dele e o desligamento do dia, com o número para a central --- */
function vInicioEnc(app) {
  const s0 = S.sess[0] || {}, eu = [normNome(S.nome), normNome(s0.responsavel)].filter(Boolean), nome = primeiroNome(), meu = d => { const a = normNome(d.encarregado); return a && eu.some(b => a === b || a.startsWith(b + ' ') || b.startsWith(a + ' ')) };
  const L = pdesIni().filter(d => d.status !== 'cancelado').sort((a, b) => String(a.data + a.horaIni).localeCompare(String(b.data + b.horaIni))), hj = L.filter(d => d.data === hoje()), mh = hj.filter(meu), H = mh.length ? mh : hj, dep = L.filter(d => d.data > hoje() && d.status === 'aprovado'), pr = dep.filter(meu)[0] || dep[0];
  const A = ativasIni(), rep = A.filter(o => S.idx[o.id].rep);
  app.innerHTML = `<div class="ini hini campo"><div class="fhead"><div class="ini-h hhead"><h1>${saudacao()}${nome ? ', ' + esc(nome) : ''}.</h1><p>${H.length ? `Hoje tem ${plural(H.length, 'desligamento', 'desligamentos')}${mh.length ? '' : ' da empresa'}.` : 'Hoje não tem desligamento.'}</p></div>${avisoFila()}<div id="inst"></div></div><div class="hcol">
    ${H.length ? `<div class="sec">${H.map(d => pdeCardHtml(d, 'enc')).join('')}</div>` : ''}<div id="perto"></div>${rep.length ? `<div class="sec"><h2>Refazer</h2>${rep.map(o => fazHtml(linhaObra(o))).join('')}</div>` : ''}${!H.length && pr ? `<div class="sec"><h2>Próximo desligamento</h2>${pdeCardHtml(pr, 'sup')}</div>` : ''}</div></div>`;
  cartaoPerto($('#perto'), A);
}

/* ===================== Painel: uma vista por vez, com uma frase que já diz o resultado (o mapa tem a tela dele) ===================== */
let PN = 'prazos';
function vPainel(app) {
  const base = obrasVisiveis(), A = base.filter(naoEncerrada), W = previsoes(A), cp = mod('campo'), n = A.length, T = W.filter(V => V.fim && V.st !== 'fim'), ra = W.filter(V => V.st === 'atrasa').length, rv = W.filter(V => V.st === 'vencida').length, E = {};
  A.forEach(o => { const I = S.idx[o.id], e = E[o.empreiteira || 'Sem empreiteira'] = E[o.empreiteira || 'Sem empreiteira'] || { n: 0, us: 0, x: 0, m: 0 }; e.n++; e.us += I.usPrev; e.x += I.usExec; e.m += I.usMed });
  const ks = Object.keys(E).sort((a, b) => cp ? E[b].x / (E[b].us || 1) - E[a].x / (E[a].us || 1) : E[b].us - E[a].us), pc = (a, b) => b ? Math.round(a / b * 100) : 0, num = v => `<b data-conta="${v}">${fmt(v)}</b>`;
  const V = {
    prazos: ['Prazos', () => ra + rv ? `${num(ra + rv)} de ${plural(n, 'obra', 'obras')} fora do prazo` : n ? 'Todas as obras dentro do prazo' : 'Nenhuma obra em andamento'],
    ritmo: [cp ? 'Ritmo' : 'Gente em campo', () => ''],
    emps: ['Empreiteiras', () => !ks.length ? 'Nenhuma obra em andamento' : cp ? `${esc(ks[0])} é a mais adiantada, com ${num(pc(E[ks[0]].x, E[ks[0]].us))}%` : `${num(Math.round(ks.reduce((s, k) => s + E[k].us, 0)))} US em carteira`]
  }; if (ks.length < 2 || !souCopel()) delete V.emps; if (!V[PN]) PN = 'prazos';
  app.innerHTML = `<div class="pnl"><header class="pn-h"><h1 id="pnf"></h1><div class="pn-a">${filtroDivHtml()}<div class="seg" id="pnseg">${Object.entries(V).map(([k, v]) => `<button type="button" data-pn="${k}">${v[0]}</button>`).join('')}</div><a class="btn" href="#tv" title="Modo TV: tela cheia que passa sozinha" aria-label="Modo TV">${ic('tv', 21)}</a></div></header><div class="pn-v" id="pnv"></div></div>`;
  const mostra = k => {
    PN = k; const v = $('#pnv'), f = $('#pnf'); $$('#pnseg button').forEach(b => b.classList.toggle('on', b.dataset.pn === k)); f.innerHTML = V[k][1](); v.className = 'pn-v v-' + k; v.innerHTML = '';
    if (k === 'prazos') { v.innerHTML = linhaDoTempo(T); v.style.setProperty('--hl', Math.round(Math.max(40, Math.min(66, (v.clientHeight - 72) / Math.max(1, T.length)))) + 'px'); $$('.ldt-l', v).forEach(b => b.onclick = () => go('obra-' + b.dataset.o)) }
    if (k === 'ritmo') { v.innerHTML = '<div id="graf" class="graf"></div>'; const r = cp ? graficoDias($('#graf'), A) : graficoDias($('#graf'), A, { por: (o, d) => bdoObra(o).filter(b => String(b.data).slice(0, 10) === d).reduce((n, b) => n + bdoLimpo(b).equipe, 0), um: 'pessoa', varios: 'pessoas', leg: 'Pelo efetivo que a empreiteira lança no BDO.' }); f.innerHTML = cp ? `${num(r.tot)} ${r.tot === 1 ? 'poste' : 'postes'} nos últimos ${r.dias} dias de trabalho` : `${num(r.max)} pessoas no dia mais cheio` }
    if (k === 'emps') { const mx = Math.max(...ks.map(q => E[q].us)) || 1; v.innerHTML = `<div class="pe">${ks.map((q, i) => { const e = E[q]; return `<button type="button" class="pe-l" data-emp="${esc(q)}" style="--i:${i}"><span><b>${esc(q)}</b><small>${plural(e.n, 'obra', 'obras')}</small></span><div class="pe-b">${cp ? `<i style="width:${pc(e.x, e.us)}%"></i><u style="width:${pc(e.m, e.us)}%"></u>` : `<i class="tp" style="width:${e.us / mx * 100}%"></i>`}</div><em>${cp ? `${num(pc(e.x, e.us))}%` : `${num(Math.round(e.us))} US`}</em></button>` }).join('')}${cp ? '<p class="muted small pe-g"><i></i>executado <i class="m"></i>medido</p>' : ''}</div>`; $$('[data-emp]', v).forEach(b => b.onclick = () => { FILT.emp = b.dataset.emp; FILT.fis = ''; go('obras') }) }
    entrar($('.pnl'));
  };
  ligarFiltroDiv(); alertaArmazenamento(app); $$('#pnseg button').forEach(b => b.onclick = () => mostra(b.dataset.pn)); mostra(PN);
}
/** Postes executados por dia nas últimas 4 semanas (só dias em que se trabalha), com o valor ao passar o mouse. */
function graficoDias(el, obras, op = {}) {
  if (!el) return; const dias = [], ex = obras[0] ? extrasDe(obras[0]) : '', por = op.por || ((o, d) => S.idx[o.id].porDia[d] || 0), um = op.um || 'poste', varios = op.varios || 'postes', soma = d => obras.reduce((s, o) => s + por(o, d), 0);
  for (let i = 0, d = hoje(); dias.length < 20 && i < 45; i++, d = pgMais(d, -1)) if (diaUtil(d, ex) || soma(d) || d === hoje()) dias.unshift(d);
  const v = dias.map(soma), mx = Math.max(3, ...v), tot = v.reduce((a, b) => a + b, 0), r = el.getBoundingClientRect(), W = Math.max(300, Math.round(r.width) || 520), H = Math.max(220, Math.min(560, Math.round(innerHeight - r.top - 78))), pb = 22, pt = 20, bw = W / dias.length, y = x => (H - pb) - (H - pb - pt) * x / mx, im = v.lastIndexOf(Math.max(...v));
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Por dia: ${tot} ${varios}"><line x1="0" x2="${W}" y1="${H - pb + .5}" y2="${H - pb + .5}" stroke="#c4c4c0"/>
    ${v.map((x, i) => { const X = i * bw + bw * .2, w = Math.min(46, bw * .62), y0 = y(x), h = H - pb - y0, hj = dias[i] === hoje(), rr = Math.min(4, h); return `<g data-i="${i}" style="--i:${i}"><rect x="${i * bw}" y="0" width="${bw}" height="${H - pb}" fill="transparent"/>${x ? `<path d="M${X} ${H - pb}V${y0 + rr}Q${X} ${y0} ${X + rr} ${y0}H${X + w - rr}Q${X + w} ${y0} ${X + w} ${y0 + rr}V${H - pb}Z" fill="${hj ? '#ff7a1f' : '#1e1e1c'}"/>` : ''}${x && (i === im || hj) ? `<text x="${X + w / 2}" y="${y0 - 6}" text-anchor="middle" font-size="14" font-weight="700" fill="#1e1e1c">${x}</text>` : ''}${i % 5 === 0 && i < dias.length - 3 || i === dias.length - 1 ? `<text x="${i === dias.length - 1 ? W : i === 0 ? 0 : X + w / 2}" y="${H - 5}" text-anchor="${i === dias.length - 1 ? 'end' : i === 0 ? 'start' : 'middle'}" font-size="13" fill="#5d5f60">${hj ? 'hoje' : diaCurto(dias[i])}</text>` : ''}</g>` }).join('')}</svg><p class="small muted" data-leg>${op.leg || `Média de ${fmt1(tot / dias.length)} por dia.`}</p>`;
  const leg = $('[data-leg]', el), padrao = leg.innerHTML;
  $$('g[data-i]', el).forEach(g => { const i = +g.dataset.i; g.onmouseenter = g.onclick = () => { $$('path', el).forEach(p => p.style.opacity = .3); $$('path', g).forEach(p => p.style.opacity = 1); leg.innerHTML = `<b style="color:var(--tx)">${diaSem(dias[i])}:</b> ${v[i] ? plural(v[i], um, varios) : 'sem registro'}${v[i] ? ' (' + obras.filter(o => por(o, dias[i])).map(o => `${esc(o.projeto)}: ${por(o, dias[i])}`).join(', ') + ')' : ''}` } });
  $('svg', el).onmouseleave = () => { $$('path', el).forEach(p => p.style.opacity = 1); leg.innerHTML = padrao };
  return { tot, dias: dias.length, max: Math.max(0, ...v) };
}

/* ===================== Mapa: a tela é o mapa ===================== */
function vMapa(app) {
  const base = obrasVisiveis(), A = base.filter(naoEncerrada);
  app.innerHTML = `<div class="mapcard"><div id="mapa" class="lmap"></div><aside class="mside" id="mside"><div class="mlist" id="mlist"></div>${filtroDivHtml()}</aside><details class="mcam" id="mcam"><summary>${ic('camadas', 19)}Camadas</summary><div><div id="mchips" class="mchips lat"></div><div id="mfundo" class="seg mfun"></div><div id="mapleg" class="mleg"></div></div></details><span id="mapinfo" class="minf"></span></div>`;
  ligarFiltroDiv(); const s = $('#mside'); s.addEventListener('focusin', e => { if (e.target.id === 'mbusca') s.classList.add('aberto') }); app.onpointerdown = e => { if (!s.contains(e.target)) s.classList.remove('aberto') };
  mapaPainel($('#mapa'), A.length ? A : base).catch(e => { console.warn('mapa', e); desenharMapa($('#mapa'), A.length ? A : base) });
}

/* ===================== Obras: um cartão por obra, com o desenho dela ===================== */
let FILT = { q: '', emp: '', fis: null, ord: 'risco', ab: false };
const meusNomes = () => S.sess.filter(s => s.papel !== 'empreiteira').map(s => normNome(s.responsavel)).filter(Boolean);
function vObras(app) {
  const base = obrasVisiveis().filter(naoEncerrada), copel = souCopel(), uni = k => [...new Set(base.map(o => o[k]).filter(Boolean))].sort();
  // fiscal abre já em "Só as minhas" (troca para outro fiscal em férias etc.); a escolha fica guardada
  if (FILT.fis == null) FILT.fis = lsGet('fisc.filtroFiscal', S.sess.some(s => s.papel === 'fiscal') && meusNomes().length ? '@meus' : '');
  const op = (v, t, a) => `<option value="${esc(v)}" ${a === v ? 'selected' : ''}>${esc(t)}</option>`;
  app.innerHTML = `<div class="ob-h"><h1>Obras</h1><span class="muted" id="obn"></span><input class="i" id="fq" type="search" placeholder="Buscar" aria-label="Buscar por projeto, cliente, município, PEP ou AES" value="${esc(FILT.q)}"><button type="button" class="btn" id="fbt" aria-expanded="${FILT.ab}">${ic('filtro', 19)}<span></span></button></div>
    <div class="ob-f" id="obf" ${FILT.ab ? '' : 'hidden'}>${filtroDivHtml()}
     ${copel ? `<select class="i" id="fe">${op('', 'Todas as empreiteiras', FILT.emp)}${uni('empreiteira').map(e => op(e, e, FILT.emp)).join('')}</select><select class="i" id="ffis">${op('', 'Todos os fiscais', FILT.fis)}${meusNomes().length ? op('@meus', 'Só as minhas', FILT.fis) : ''}${uni('fiscal').map(f => op(f, f, FILT.fis)).join('')}${op('@sem', 'Sem fiscal definido', FILT.fis)}</select>` : ''}
     <select class="i" id="ford">${op('risco', 'Maior risco primeiro', FILT.ord)}${op('prazo', 'Prazo mais perto', FILT.ord)}${op('nova', 'Empenhadas por último', FILT.ord)}${mod('campo') ? op('avanco', 'Mais adiantadas', FILT.ord) : ''}</select></div>
    <div id="tb"></div>`;
  ligarFiltroDiv();
  const draw = ent => {
    const q = pgLimpa(FILT.q), meus = meusNomes(), okF = o => !FILT.fis || (FILT.fis === '@meus' ? meus.includes(normNome(o.fiscal)) : FILT.fis === '@sem' ? !o.fiscal : o.fiscal === FILT.fis);
    let W = previsoes(base.filter(o => okF(o) && (!FILT.emp || o.empreiteira === FILT.emp) && (!q || pgLimpa([o.projeto, o.pep, o.cliente, o.descricao, o.municipio, o.local, o.aes, o.empreiteira].join(' ')).includes(q))));
    const I = V => S.idx[V.o.id]; if (FILT.ord === 'prazo') W.sort((a, b) => String(a.prazo || '9').localeCompare(b.prazo || '9')); if (FILT.ord === 'nova') W.sort((a, b) => String(b.o.criadoEm || '').localeCompare(a.o.criadoEm || '')); if (FILT.ord === 'avanco') W.sort((a, b) => I(b).pct - I(a).pct);
    const nf = [FILT.emp, FILT.fis].filter(Boolean); $('#obn').textContent = W.length === base.length ? '' : `${W.length} de ${base.length}`; $('#fbt span').textContent = nf.length ? nf.map(x => x === '@meus' ? 'Só as minhas' : x === '@sem' ? 'Sem fiscal' : x).join(', ') : 'Filtrar'; $('#fbt').classList.toggle('dk', !!nf.length);
    $('#tb').innerHTML = W.length ? `<div class="obs">${W.map(obraCartao).join('')}</div>` : `<p class="vazio" style="padding:30px 0">${base.length ? 'Nenhuma obra com esses filtros.' : 'Nenhuma obra em andamento.'}${souGestor() && !base.length ? ' <a href="#nova">Empenhar a primeira</a>.' : ''}</p>`;
    $$('#tb [data-o]').forEach(el => el.onclick = () => { decolar($('.trc', el)); go('obra-' + el.dataset.o) }); if (ent) entrar($('#tb'));
  };
  $('#fbt').onclick = e => { FILT.ab = !FILT.ab; $('#obf').hidden = !FILT.ab; e.currentTarget.setAttribute('aria-expanded', FILT.ab) };
  $('#fq').oninput = e => { FILT.q = e.target.value; draw() }; $('#fe') && ($('#fe').onchange = e => { FILT.emp = e.target.value; draw(1) });
  $('#ffis') && ($('#ffis').onchange = e => { FILT.fis = e.target.value; lsSet('fisc.filtroFiscal', FILT.fis); draw(1) });
  $('#ford').onchange = e => { FILT.ord = e.target.value; draw(1) };
  draw();
}
/** Etiqueta de prazo: só quando tem problema. */
const etqPrazo = V => V && /^(vencida|atrasa|justa)$/.test(V.st) ? prevChip(V) : '';
/** Uma obra num cartão: o desenho, o número, onde é e quanto já andou. A etiqueta só aparece quando tem problema de prazo. */
function obraCartao(V, i) {
  const o = V.o, I = S.idx[o.id], cp = mod('campo', o), etq = etqPrazo(V);
  return `<button type="button" class="obc" data-o="${esc(o.id)}" style="--i:${Math.min(i, 14)}" title="${esc([o.descricao, o.cliente].filter(Boolean).join(', '))}">${etq}<span class="ds">${tracado(o, { w: 300, h: 128, r: 7 })}</span><b class="nu">${esc(o.projeto)}</b><small>${ondeTx(o) || '&nbsp;'}</small><span class="av">${cp ? `${barraObra(I, 8)}<em>${I.exec} de ${I.tot}</em>` : `<em>${plural(I.tot, 'poste', 'postes')}${o.prazo ? `, até ${diaCurto(o.prazo)}` : ''}</em>`}</span></button>`;
}

/* ===================== página da obra ===================== */
let SEL = null, ABA_OBRA = 'resumo';
const OPTS_OBRA = { getSel: () => SEL, onMarker: k => { if (infoMarcaMod(k)) return; SEL = k; VIEWER.refresh(); renderObraSide() }, onPlace: p => { VIEWER.setPlacing(false); if (PLACE_CB) { const cb = PLACE_CB; PLACE_CB = null; cb(p) } } };
function vObra(app) {
  const o = getObra(S.obraId), hist = S.view === 'hobra';
  if (!o) { app.innerHTML = '<div class="empty">Obra não encontrada. <a href="#obras">Voltar para as obras</a></div>'; return }
  SEL = null; const nova = S.abaObraDe !== o.id; if (nova) { ABA_OBRA = 'resumo'; S.abaObraDe = o.id }
  if (['campo', 'projeto', 'docs', 'bdo', 'dados', 'resumo'].includes(S.sub)) ABA_OBRA = S.sub;
  // abre no 3D (a obra se montando); quem prefere a planta escolhe uma vez e o app lembra
  const ver = ['3d', 'mapa', 'planta'].includes(S.sub) ? S.sub : (!nova && S.verObra) || lsGet('fisc.vista', HJ.sem3d || !temWebgl() || (o.postes || []).length < 2 ? 'planta' : '3d');
  app.innerHTML = `<div class="obra"><div class="ob-top"><a class="vol" href="#${hist ? 'historico' : 'obras'}" aria-label="Voltar">${ic('voltar', 24)}</a>
     <div style="min-width:0"><h1>${esc(o.projeto)} ${hist ? `<span class="chip ok">encerrada em ${dBR(o.concluidaEm)}</span>` : ''}</h1><p>${[hist || souCopel() ? o.empreiteira : o.encarregado, o.municipio].filter(Boolean).map(esc).join(', ')}</p></div>
     <div class="ac">${!hist && !souCopel() && (mod('campo', o) || mod('pde', o)) ? `<a href="#campo-${esc(o.id)}" class="btn pri">${ic(mod('campo', o) ? 'camera' : 'raio', 20)}${mod('campo', o) ? 'Registrar em campo' : 'Pedir PDE'}</a>` : ''}</div></div>
   <div class="det"><div class="palco"><div class="palco-v seg" id="verseg">${[['planta', 'Planta', 'imagem'], ['3d', '3D', 'cubo'], ['mapa', 'Mapa', 'mapa']].map(([k, t, i]) => `<button type="button" data-ver="${k}">${ic(i, 18)}${t}</button>`).join('')}</div><div id="vw"></div>
     <div class="legend" id="legobra">${mod('campo', o) || hist ? '<span><i></i>a fazer</span><span><i class="ok"></i>conforme o projeto</span><span><i class="alt"></i>com alteração</span><span><i class="bad"></i>não executado</span><span><i class="fis"></i>aprovado pelo fiscal</span>' : '<span><i></i>poste do projeto</span>'}<span><i class="q"></i>quadrado é para retirar</span></div></div>
    <div id="side"></div></div></div>`;
  FOLHA = 0; $$('#verseg button').forEach(b => b.onclick = () => { lsSet('fisc.vista', b.dataset.ver); mostrarVista(b.dataset.ver) }); mostrarVista(ver); renderObraSide(); pousar($('#vw'));
}
/** Troca o palco da obra: planta do projeto, maquete 3D ou mapa. */
function mostrarVista(k) {
  const o = getObra(S.obraId); if (!o) return; S.verObra = k; $$('#verseg button').forEach(b => b.classList.toggle('on', b.dataset.ver === k)); $('#legobra').hidden = k !== 'planta';
  if (VIEWER && VIEWER.fim) VIEWER.fim(); const old = $('#vw'), nw = document.createElement('div'); nw.id = 'vw'; old.replaceWith(nw);
  if (k === 'planta') { VIEWER = montarPlanta(o, OPTS_OBRA); if (SEL) irParaPoste(o, SEL, OPTS_OBRA); return }
  // vista sem planta: quem pedir para marcar um ponto no desenho volta para a planta antes
  const base = { obraId: o.id, refresh() { }, focus() { }, irPara() { }, placing: false, setPlacing(v, h) { if (v) { mostrarVista('planta'); VIEWER.setPlacing(v, h) } } };
  if (k === 'mapa') { nw.className = 'pmapa lmap'; VIEWER = base; mapaPainel(nw, [o], { resumo: true, obra: true }).catch(e => { console.warn('mapa', e); nw.innerHTML = '<div class="empty">O mapa não abriu nesta rede.</div>' }); return }
  nw.className = 'p3d'; const v = maquete(nw, o, { onPoste: key => { SEL = key; VIEWER.refresh(); renderObraSide() }, getSel: () => SEL });
  VIEWER = Object.assign(base, v);
}
/** Seleciona um poste na vista que estiver aberta. */
function selecionarPoste(o, key) {
  SEL = key; if (VIEWER.irPara) { VIEWER.refresh(); VIEWER.irPara(key) } else irParaPoste(o, key, OPTS_OBRA); renderObraSide();
}
function renderObraSide() {
  const o = getObra(S.obraId); if (!o) return; const I = S.idx[o.id], side = $('#side'); if (!side) return; const hist = S.view === 'hobra', cp = hist || mod('campo', o), sm = simObra(o), d = diasAte(o.prazo), nf = !hist && podeFiscalizar(o) ? aFiscalizar(o).length : 0;
  const regs = [...I.regs].filter(r => !SEL || (r.tipo === 'novo' ? 'N:' + r.id : r.poste) === SEL).reverse(), V = previsao(o);
  const us = I.sim ? `${fmt1(I.usExec)} de ${fmt1(I.usCampoPrev)} US${I.usMob ? `, mais ${fmt1(I.usMob)} de mobilização` : ''}` : `${fmt(I.usExec)} de ${fmt(o.us)} US, pela proporção de postes`;
  const prazoTx_ = `${dBR(o.prazo)}${d != null && I.pct < 1 && !hist ? ` <span class="chip ${d < 0 ? 'bad' : d <= 10 ? 'alt' : ''}">${d < 0 ? `venceu há ${plural(-d, 'dia', 'dias')}` : d === 0 ? 'vence hoje' : `em ${plural(d, 'dia', 'dias')}`}</span>` : ''}`;
  const pSel = SEL && SEL.startsWith('P') ? (o.postes || []).find(p => 'P' + p.n === SEL) : null;
  side.innerHTML = `
   <div class="card prim" data-tab="resumo"><div class="rs-n"><b data-conta="${cp ? I.exec : I.tot}">${cp ? I.exec : I.tot}</b><span>${cp ? `de ${plural(I.tot, 'poste', 'postes')}` : I.tot === 1 ? 'poste' : 'postes'}</span></div>
    ${cp ? `<div class="rs-t">${barraObra(I, 14)}</div>` : ''}<p class="rs-p" title="${hist ? '' : esc(prevFrase(V))}">${hist ? esc(o.encerramento || '') : prevCurta(V)}</p>
    ${!hist && podeEditarObra(o) && ffAssinada(o) ? `<p class="rs-p" style="margin-top:18px"><b>A FF já foi assinada.</b> ${cp && I.exec < I.tot ? `Mas aqui ${I.tot - I.exec === 1 ? 'falta 1 poste' : `faltam ${I.tot - I.exec} postes`}: confira antes de encerrar.` : 'A obra pode sair das ativas.'}</p><button class="btn ${nf || (cp && I.exec < I.tot) ? '' : 'pri'} gr" id="concff" style="width:100%;margin-top:10px">Encerrar a obra</button>` : ''}
    ${nf ? `<button class="btn pri gr" id="flote" style="width:100%;margin-top:22px">${ic('ok', 22)}Aprovar ${plural(nf, 'poste', 'postes')}</button>` : ''}</div>
   <div class="card" data-tab="dados"><div class="kv">
    ${S.sess.length > 1 ? `<b>Divisão</b><span>${esc((sessObra(o) || {}).div || '')}</span>` : ''}${ligLinha(o)}
    <b>PEP</b><span>${esc(o.pep || '—')}${sm && sm.pep_status ? ` <span class="chip ${String(sm.pep_status).toUpperCase() === 'CANC' ? 'bad' : ''}">${esc(sm.pep_status)}</span>` : ''}</span><b>AES</b><span>${esc(o.aes || '—')}</span><b>OSE</b><span>${esc(o.ose || '—')}</span>
    <b>Empreiteira</b><span>${esc(o.empreiteira || '—')}</span><b>Encarregado</b><span>${esc(o.encarregado || 'Toda a equipe (sem despacho)')}</span><b>Fiscal</b><span>${esc(o.fiscal || 'Definir em Editar dados')}</span>
    <b>US</b><span>${cp ? us + `, ${fmt1(I.usMed)} medidas` : fmt1(o.us)}</span><b>Empenho</b><span>${dBR(o.empenhoEm)}</span><b>Prazo</b><span>${prazoTx_}</span>
    ${(() => { const t = tipoRedeObra(o); return t ? `<b>Rede</b><span><span class="chip">${t.tx}</span> <span class="small muted">${t.r ? [t.r.bt && fmt1(t.r.bt * 1000) + ' m BT', t.r.mt && fmt1(t.r.mt * 1000) + ' m MT', t.r.btmt && fmt1(t.r.btmt * 1000) + ' m MT+BT', t.r.tensao, t.r.tipo].filter(Boolean).map(esc).join(', ') : 'pelas estruturas do PDF'}</span></span>` : '' })()}
    <b>Cliente</b><span>${esc(o.cliente || '—')}</span><b>Local</b><span>${esc(o.local || '—')}</span><b>Município</b><span>${esc(o.municipio || '—')}</span><b>Localização</b><span>${esc(LOC_TX[o.locOrigem] || o.locOrigem || '—')}${o.lat && o.lon ? `, <a href="https://www.google.com/maps?q=${+o.lat},${+o.lon}" target="_blank" rel="noopener">abrir no Google Maps</a>` : ''}</span>${o.chave && o.chave.chave ? `<b>Chave</b><span>${esc(o.chave.chave)}${o.chave.end ? ', ' + esc(o.chave.end) : ''}</span>` : ''}<b>Projetista</b><span>${esc(o.projetista || '—')}</span></div>
    <div style="display:flex;gap:8px;margin-top:18px;flex-wrap:wrap">${o.pdf ? `<a class="btn sm" href="${esc(driveVer(o.pdf.id))}" target="_blank" rel="noopener">Abrir o PDF do projeto</a>` : ''}
     ${podeEditarObra(o) ? (hist ? '<button class="btn sm dk" id="reab">Reabrir obra</button>' : `<button class="btn sm" id="edob">Editar dados</button><button class="btn sm" id="addf">Adicionar folha</button>${o.pdf ? '<button class="btn sm" id="regp" title="Refaz a imagem da planta a partir do PDF guardado">Refazer imagem da planta</button>' : ''}<button class="btn sm" id="conc">Encerrar obra (manual)</button>`) : ''}</div></div>
   <div class="card" data-tab="campo"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h3 style="margin:0">${SEL ? esc(rotuloPoste(o, SEL)) : 'Postes'}</h3>${SEL ? '<button class="btn sm" id="clr">Ver todos</button>' : hist || !cp ? '' : `<button class="btn sm" id="fmassa">${ic('imagens', 18)}Fotos em massa</button>`}</div>
    ${pSel ? ((pSel.estruturas || []).length ? `<div style="margin:10px 0">${estHtml(pSel)}</div>` : pSel.nota ? `<p class="muted" style="margin:8px 0">Previsto: ${esc(pSel.nota)}</p>` : '') : ''}
    ${SEL || !cp ? '' : `<p class="muted" id="rcampo">${[I.fis && plural(I.fis, 'aprovado', 'aprovados'), I.alt && `${I.alt} com alteração`, I.bad && plural(I.bad, 'não executado', 'não executados'), I.rep && plural(I.rep, 'reprovado', 'reprovados'), I.novos.length && plural(I.novos.length, 'fora do projeto', 'fora do projeto'), I.vaosTot && `${I.vaosOk} de ${I.vaosTot} vãos com cabo`].filter(Boolean).join(', ') || 'Nenhum registro ainda.'}</p>`}
    ${SEL ? '' : listaPostesHtml(o)}${fiscalWebHtml(o)}
    ${!cp ? '</div>' : `${SEL ? '' : '<h3 style="margin-top:22px">Registros</h3>'}<div class="feed" style="margin-top:8px">${regs.length ? regs.map(r => regHtml(o, r)).join('') : `<p class="vazio">${SEL ? 'Nenhum registro deste poste.' : 'Nenhum registro de campo ainda.'}</p>`}</div></div>`}`;
  $('#clr') && ($('#clr').onclick = () => { SEL = null; VIEWER.refresh(); renderObraSide() });
  $$('[data-plst]', side).forEach(r => r.onclick = () => selecionarPoste(o, r.dataset.plst));
  $('#relest') && ($('#relest').onclick = e => relerEstruturas(o, e.currentTarget));
  $('#fmassa') && ($('#fmassa').onclick = () => fotosEmMassa(o));
  $('#edob') && ($('#edob').onclick = () => editarObra(o));
  $('#conc') && ($('#conc').onclick = async e => {
    const b = e.currentTarget; if (!b.dataset.conf) { b.dataset.conf = 1; b.textContent = 'Confirmar: encerrar e mover para o histórico'; b.style.cssText = 'background:var(--bad);border-color:var(--bad);color:#fff'; return }
    b.disabled = true; b.textContent = 'Encerrando…';
    try { await api(sessObra(o), 'concluir', { id: o.id }); toast('Obra encerrada e movida para o histórico'); await sincronizar(); go('historico') } catch (err) { b.disabled = false; b.textContent = 'Encerrar obra (manual)'; b.style.cssText = ''; delete b.dataset.conf; toast('Não foi possível encerrar: ' + err.message, 1) }
  });
  $('#concff') && ($('#concff').onclick = async e => {
    const b = e.currentTarget; b.disabled = true; b.textContent = 'Encerrando…';
    try { await api(sessObra(o), 'concluir', { id: o.id }); toast('Obra encerrada. Ela está em Encerradas, e dá para reabrir.'); await sincronizar(); go('obras') } catch (err) { b.disabled = false; b.textContent = 'Encerrar a obra'; toast(msgServidor(err), 1) }
  });
  $('#reab') && ($('#reab').onclick = async e => {
    const b = e.currentTarget; b.disabled = true; b.textContent = 'Reabrindo…';
    try { await api(sessObra(o), 'reabrir', { id: o.id }); toast('Obra reaberta'); S.hist = null; await sincronizar(); go('obra-' + o.id) } catch (err) { b.disabled = false; b.textContent = 'Reabrir obra'; toast('Não foi possível reabrir: ' + err.message, 1) }
  });
  $$('.reg img', side).forEach(im => { imgFallback(im); im.onclick = () => lightbox(im.dataset.full, im.dataset.id) });
  $$('[data-inv]', side).forEach(b => b.onclick = async () => {
    const r = S.regs.find(x => x.id === b.dataset.inv); if (!r) return; b.disabled = true;
    try { await api(sessObra(o), 'invalidar', { id: r.id, invalido: !r.invalido }); toast(r.invalido ? 'Registro restaurado' : 'Registro desconsiderado'); sincronizar() } catch (e) { b.disabled = false; toast('Não foi possível salvar: ' + e.message, 1) }
  });
  $$('[data-pk]', side).forEach(el => el.onclick = () => selecionarPoste(o, el.dataset.pk));
  $$('.ldt-l', side).forEach(b => b.disabled = true);
  ligarFiscalWeb(o, side);
  const cartao = (id, tab) => { const c = document.createElement('div'); c.className = 'card'; c.id = id; c.dataset.tab = tab; side.appendChild(c); return c };
  if (hist || mod('medicao', o)) { cartao('docsobra', 'docs'); cardDocsObra(o) }
  if (!hist) { cardAnexos(o, cartao('anxobra', 'docs')); if (mod('mods', o)) cardMods(o, cartao('modsobra', 'projeto')) }
  if (!o.historico) cardRede(o, cartao('redeobra', 'projeto'));
  if (!hist) cardBdo(o, cartao('bdoobra', 'bdo'));
  abasObra(o, side, hist);
  $('#addf') && ($('#addf').onclick = () => escolherPdf(f => processarPdf(f, o)));
  $('#regp') && ($('#regp').onclick = e => refazerPlanta(o, e.currentTarget));
}
/* O painel da direita em abas (sem rolar a tela toda). Clicou num poste → aba Campo. */
function abasObra(o, side, hist) {
  const I = S.idx[o.id], cp = hist || mod('campo', o), modP = mod('mods', o) ? modsObra(o).filter(m => m.status === 'proposta').length : 0; if (SEL) ABA_OBRA = 'campo';
  const abas = [['resumo', 'Resumo', 0], ['campo', cp ? 'Campo' : 'Postes', SEL || !cp ? 0 : I.regs.length], ['projeto', 'Projeto', modP, !!modP], ['docs', hist || mod('medicao', o) ? 'Docs' : 'Anexos', anexosObra(o).length], ['bdo', 'BDO', bdoObra(o).length], ['dados', 'Dados', 0]].filter(([k]) => $$(`[data-tab="${k}"]`, side).length);
  if (!abas.some(a => a[0] === ABA_OBRA)) ABA_OBRA = 'resumo';
  const d = diasAte(o.prazo), pend = [];
  if (modP) pend.push(['projeto', plural(modP, 'modificação de projeto para analisar', 'modificações de projeto para analisar')]);
  if (cp && I.bad) pend.push(['campo', plural(I.bad, 'poste não executado', 'postes não executados')]);
  if (cp && I.rep) pend.push(['campo', plural(I.rep, 'poste reprovado', 'postes reprovados')]);
  if (!hist && cp && I.etapa === 'medida' && souCopel() && !ffAssinada(o)) pend.push(['docs', 'Pronta para a medição final e a FF']);
  if (String((simObra(o) || {}).pep_status || '').toUpperCase() === 'CANC' && !hist && souCopel()) pend.push(['dados', 'PEP cancelado no SAP: confira se a obra deve ser encerrada']);
  if (!['qr', 'link', 'utm', 'coordenada'].includes(o.locOrigem) && souCopel() && !hist) pend.push(['projeto', 'Sem o ponto do projeto: a rede e a chave podem estar no lugar errado']);
  $('[data-tab="resumo"]', side).insertAdjacentHTML('beforeend', `${pend.length ? `<div class="opend">${pend.map(([t, x]) => `<button type="button" data-ir="${t}">${esc(x)}<span>${ic('dir', 18)}</span></button>`).join('')}</div>` : ''}`);
  const bar = document.createElement('div'); bar.className = 'otabs';
  bar.innerHTML = abas.map(([k, t, n, al]) => `<button type="button" data-aba="${k}" class="${k === ABA_OBRA ? 'on' : ''}">${t}${n ? ` <i class="${al ? 'al' : ''}">${n}</i>` : ''}</button>`).join(''); side.prepend(bar);
  const mostrar = k => { ABA_OBRA = k; $$('[data-aba]', bar).forEach(b => b.classList.toggle('on', b.dataset.aba === k)); $$('[data-tab]', side).forEach(c => c.style.display = c.dataset.tab === k ? '' : 'none'); side.scrollTop = 0 };
  $$('[data-aba]', bar).forEach(b => b.onclick = () => { if (b.dataset.aba !== 'campo' && SEL) { SEL = null; VIEWER && VIEWER.refresh(); ABA_OBRA = b.dataset.aba; return renderObraSide() } mostrar(b.dataset.aba) });
  $$('[data-ir]', side).forEach(b => b.onclick = () => mostrar(b.dataset.ir));
  mostrar(ABA_OBRA);
}

/* ===================== campo: lista das obras e a planta da obra ===================== */
function obraCampoHtml(o) {
  const I = S.idx[o.id], V = previsao(o), w = Math.min(700, innerWidth) - 36;
  return `<button type="button" class="cobr" data-oc="${esc(o.id)}"><span class="l1"><b>${esc(o.projeto)}</b><span>${I.exec} de ${I.tot}</span></span>${tracado(o, { w, h: 58, r: 6 })}<p>${[o.descricao, o.local || o.municipio, souCopel() && o.empreiteira].filter(Boolean).map(esc).join(', ')}</p><p>${prevChip(V)}${I.rep ? ` <span class="chip bad">${plural(I.rep, 'reprovado', 'reprovados')}</span>` : ''}${I.pend ? ` <span class="chip">${I.pend} a enviar</span>` : ''}</p></button>`;
}
function ligarObraCampo(app) { $$('[data-oc]', app).forEach(b => b.onclick = () => go('campo-' + b.dataset.oc)) }
function obrasCampo() { const A = obrasVisiveis().filter(o => naoEncerrada(o) && S.idx[o.id]); return (souCopel() || S.verTodas) ? A : A.filter(o => o.empreiteira === empresaCampo(o)) }
function vFlist(app) {
  if (!S.nome) { app.innerHTML = ''; pedirNome(() => render()); return }
  const copel = souCopel(), eu = meusNomes(); let L = obrasCampo(); if (copel && eu.length) L = L.slice().sort((a, b) => eu.includes(normNome(b.fiscal)) - eu.includes(normNome(a.fiscal)));
  const dp = !copel && minhaFuncao() !== 'encarregado' ? docsPend() : 0, pr = !copel ? pdeResumo() : {};
  app.innerHTML = `<div class="fhead"><h1>Obras</h1>${avisoFila()}${dp ? `<a class="fcard dst" href="#assinar"><b>${plural(dp, 'documento espera', 'documentos esperam')} a sua assinatura</b></a>` : ''}${pr.dev ? `<a class="fcard dst" href="#pdes"><b>${plural(pr.dev, 'PDE devolvido', 'PDEs devolvidos')} para corrigir</b></a>` : ''}<div id="inst"></div></div>
   <div id="perto"></div><div class="flist">${L.map(obraCampoHtml).join('') || `<p class="vazio">Nenhuma obra em andamento${copel ? '' : ' para a ' + esc(S.sess[0].empresa)}.</p>`}</div>`;
  $('#envf') && ($('#envf').onclick = () => enviarFila()); ligarObraCampo(app); mostrarInstalar($('#inst')); cartaoPerto($('#perto'), L, true);
}
function vFobra(app) {
  const o = S.obras.find(x => x.id === S.obraId);
  if (!o) { app.innerHTML = '<div class="empty">Obra não encontrada. <a href="#campo">Voltar para as obras</a></div>'; return }
  if (!S.nome) { pedirNome(() => render()); return }
  const foco = S.focoPde && S.focoPde.obra === o.id ? S.focoPde : null, nm = modsObra(o).filter(m => m.status === 'proposta').length, na = anexosObra(o).length, cp = mod('campo', o);
  app.innerHTML = `<div class="fobra"><div class="fbar"><a href="#campo" class="btn sm lk" aria-label="Voltar">${ic('voltar', 24)}</a><div style="flex:1;min-width:0"><b>${esc(o.projeto)}</b><div class="small muted" id="fsum" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis"></div></div>${o.pdf ? `<a class="btn sm" href="${esc(driveVer(o.pdf.id))}" target="_blank" rel="noopener">PDF</a>` : ''}</div>
   ${foco ? `<div class="pdefoco"><span><b>${esc(foco.rot)}</b>: ${plural(foco.postes.length, 'poste destacado', 'postes destacados')} na planta</span><button class="btn sm lk" id="fcx" aria-label="Tirar o destaque">${ic('x', 20)}</button></div>` : ''}
   <div id="vw"></div><div class="fbot"><div class="prox" id="fprox"></div>${cp ? `<button class="btn pri gr" id="fcamo">${ic('camera', 24)}Fotografar</button>` : ''}
    <div class="acs">${minhaFuncao() === 'encarregado' || !mod('pde', o) ? '' : `<button class="btn sm" id="pdebt">${ic('raio', 18)}${souCopel() ? 'DEC voluntário' : 'Pedir PDE/PLV'}</button>`}${cp ? `<button class="btn sm" id="fmbt">${ic('imagens', 18)}Fotos em massa</button>` : ''}${mod('mods', o) ? `<button class="btn sm" id="modbt">${ic('lapis', 18)}Modificar projeto${nm ? ' (' + nm + ')' : ''}</button>` : ''}<button class="btn sm" id="anxbt">${ic('clipe', 18)}Anexos${na ? ' (' + na + ')' : ''}</button>${cp ? `<button class="btn sm" id="novo">${ic('mais', 18)}Poste não previsto</button>` : ''}</div></div></div>`;
  FOLHA = 0; if (foco) { const f0 = folhaDe(o, foco.postes[0]); if (f0 > 0) FOLHA = f0 }
  const marcar = foco ? new Set(foco.postes) : null;
  VIEWER = montarPlanta(o, { onLine: k => abrirVao(o, k), onMarker: k => { if (!infoMarcaMod(k)) abrirPoste(o, k) }, onPlace: p => { VIEWER.setPlacing(false); if (PLACE_CB) { const cb = PLACE_CB; PLACE_CB = null; cb(p) } else abrirPoste(o, null, p) }, decorar: marcar ? (L => L.map(m => marcar.has(m.key) ? Object.assign({}, m, { cls: (m.cls || '') + ' pdesel' }) : m)) : null });
  $('#fcx') && ($('#fcx').onclick = () => { S.focoPde = null; render() });
  if (S.abrirPde === o.id) { S.abrirPde = null; setTimeout(() => iniciarPde(o), 50) }
  $('#novo') && ($('#novo').onclick = () => { VIEWER.setPlacing(!VIEWER.placing, 'Toque na planta onde ficou o poste novo') });
  $('#pdebt') && ($('#pdebt').onclick = () => iniciarPde(o)); $('#modbt') && ($('#modbt').onclick = () => painelMods(o)); $('#anxbt').onclick = () => painelAnexos(o); $('#fmbt') && ($('#fmbt').onclick = () => fotosEmMassa(o));
  $('#fcamo') && ($('#fcamo').onclick = () => abrirCamera(o, foco && foco.postes.find(k => !/\b(ok|alt)\b/.test(statusPoste(o, k)))));
  updFbot();
  if (PDE_CORRIGIR && PDE_CORRIGIR.obra === o.id) { const b = PDE_CORRIGIR; PDE_CORRIGIR = null; iniciarPde(o, b); return }
  const rasc = lsGet('fisc.rascunho', null);
  if (rasc && rasc.obra === o.id && Date.now() - rasc.t < 20 * 60000) setTimeout(() => { if (rasc.folha != null) FOLHA = rasc.folha; abrirPoste(o, rasc.key, rasc.novoPos, rasc) }, 300);
}
/** Próximo poste a fazer: o primeiro sem execução, na ordem do projeto (os de PDE em destaque primeiro). */
function proximoPoste(o) {
  const L = (o.postes || []).slice().sort((a, b) => a.n - b.n), f = S.focoPde && S.focoPde.obra === o.id ? new Set(S.focoPde.postes) : null, livre = p => !/^(ok|alt)\b/.test(statusPoste(o, 'P' + p.n));
  return (f && L.find(p => f.has('P' + p.n) && livre(p))) || L.find(livre) || null;
}
const fazerTx = p => { const e = (p && p.estruturas) || [], i = e.filter(x => !x.r && !x.ex).map(x => x.t), r = e.filter(x => x.r).map(x => x.t); return [i.length && 'Instalar ' + i.join(', '), r.length && 'retirar ' + r.join(', ')].filter(Boolean).join('; ') || (p && p.acao === 'retirar' ? 'Retirar o poste' : (p && p.nota) || '') };
function updFbot() {
  const o = S.obras.find(x => x.id === S.obraId), el = $('#fsum'); if (!o || !el) return; const I = S.idx[o.id], p = proximoPoste(o), px = $('#fprox');
  el.innerHTML = `${I.exec} de ${I.tot} postes, ${plural(I.fis, 'aprovado', 'aprovados')}${I.vaosTot ? `, ${I.vaosOk} de ${I.vaosTot} vãos` : ''}${I.pend ? `, <b>${I.pend} a enviar</b>` : ''}`;
  if (px) px.innerHTML = p ? `<b>Próximo: poste ${p.n}</b><small>${esc(fazerTx(p)) || 'Toque no poste para ver o que fazer'}</small>` : `<b>Todos os postes registrados</b><small>${I.vaosTot > I.vaosOk ? `Faltam ${I.vaosTot - I.vaosOk} vãos: toque na linha entre os postes` : 'Falta só a fiscalização'}</small>`;
}
/* --- barra de baixo do celular: no campo, com a câmera no meio; no acompanhamento, Início, Obras, Mapa e Painel --- */
function atualizarAbas() {
  const tb = $('#tabbar'); if (!tb) return; const campo = S.mode === 'campo', cel = innerWidth < 760;
  const mostra = (campo || cel) && S.sess.length && !['login', 'fobra', 'doc', 'assinatura', 'tv'].includes(S.view);   // essas telas têm a própria barra no rodapé
  tb.classList.toggle('hidden', !mostra); document.body.classList.toggle('tabs', !!mostra); if (!mostra) return;
  const f = minhaFuncao(), emp = !souCopel(), pde = mod('pde') && ['pdes', 'raio', 'PDE'], conta = ['conta', 'pessoa', 'Conta'], at = { flist: 'campo', obra: 'obras', hobra: 'obras', historico: 'obras' }[S.view] || S.view;
  const a = campo ? [['inicio', 'casa', 'Início'], ['campo', 'poste', 'Obras']] : [['inicio', 'casa', 'Início'], ['obras', 'poste', 'Obras']];
  const b = (!campo ? [['mapa', 'mapa', 'Mapa'], QUADRO ? ['docs', 'assinar', 'Assinaturas'] : pde && souCopel() ? pde : ['painel', 'painel', 'Painel']] : f === 'encarregado' ? [conta] : emp ? [pde, mod('medicao') ? ['assinar', 'assinar', 'Assinar'] : conta] : [pde, conta]).filter(Boolean), li = ([h, i, l]) => `<a href="#${h}" class="${at === h ? 'on' : ''}">${ic(i, 25)}${l}</a>`;
  tb.innerHTML = a.map(li).join('') + (campo && mod('campo') ? `<button type="button" id="tbcam"><i>${ic('camera', 31)}</i>Fotografar</button>` : '') + b.map(li).join('');
  $('#tbcam') && ($('#tbcam').onclick = () => abrirCamera());
}

/* ===================== modo TV: a sala vê as obras sem ninguém mexer ===================== */
const TV = { i: 0, tm: null, v: null, trava: null };
function pararTv() { clearTimeout(TV.tm); clearInterval(TV.rel); if (TV.v) { TV.v.fim && TV.v.fim(); TV.v = null } if (TV.trava) { TV.trava.release && TV.trava.release().catch(() => { }); TV.trava = null } document.body.classList.remove('tv'); if (document.fullscreenElement) document.exitFullscreen().catch(() => { }) }
function vTv(app) {
  document.body.classList.add('tv'); const A = previsoes(obrasVisiveis().filter(naoEncerrada));
  if (!A.length) { app.innerHTML = '<div class="tvt"><header><h1>Nenhuma obra em andamento</h1></header></div>'; return }
  const T = [['num', 12], ['mapa', 14], ['tempo', 16]].concat(A.filter(V => V.st !== 'fim').slice(0, 10).map(V => ['obra', 22, V]));
  app.innerHTML = `<div class="tvt"><header><h1 id="tvh"></h1><p id="tvp"></p><time id="tvr"></time></header><div class="tv-c" id="tvc"></div><footer>${T.map(() => '<i><u></u></i>').join('')}<button class="btn sm" id="tvx">Sair do modo TV</button></footer></div>`;
  $('#tvx').onclick = () => go('painel'); const rel = () => { const e = $('#tvr'); if (e) e.textContent = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) }; rel(); clearInterval(TV.rel); TV.rel = setInterval(rel, 10000);
  document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => { });
  navigator.wakeLock && navigator.wakeLock.request('screen').then(t => TV.trava = t).catch(() => { });
  const passa = () => {
    if (S.view !== 'tv') return; const k = TV.i % T.length, [tp, seg, V] = T[k], c = $('#tvc'); if (TV.v) { TV.v.fim && TV.v.fim(); TV.v = null }
    $$('.tvt footer i').forEach((e, i) => { e.className = i < k ? 'fe' : ''; const u = $('u', e); u.style.transition = 'none'; u.style.width = ''; if (i === k) { void u.offsetWidth; u.style.transition = `width ${seg}s linear`; u.style.width = '100%' } });
    if (tp === 'num') telaNumeros(c, A); else if (tp === 'mapa') telaMapa(c, A); else if (tp === 'tempo') telaTempo(c, A); else telaObra(c, V); entrar(c);
    $$('.tvt footer i').forEach((e, i) => e.onclick = () => { TV.i = i; clearTimeout(TV.tm); passa() });
    TV.tm = setTimeout(() => { TV.i = (k + 1) % T.length; if (TV.i === 0) sincronizar().then(() => S.view === 'tv' && vTv(app)); else passa() }, seg * 1000);
  };
  passa();
}
function tvTit(h, p) { $('#tvh').textContent = h; $('#tvp').textContent = p || '' }
function telaNumeros(c, A) {
  const s = f => A.reduce((n, V) => n + f(S.idx[V.o.id], V), 0), pe = s(I => I.exec), pt = s(I => I.tot), r = A.filter(V => V.st === 'atrasa' || V.st === 'vencida').length, sem = numerosPeriodo(A, pgMais(hoje(), -6), hoje());
  tvTit('Obras em andamento', diaSem(hoje()));
  if (A.every(V => V.sem)) { const v = A.filter(V => V.st === 'vencida').length, j = A.filter(V => V.st === 'justa').length; c.innerHTML = `<div class="tv-k"><div><b data-conta>${A.length}</b><span>obras</span><small>${plural(new Set(A.map(V => V.o.empreiteira)).size, 'empreiteira', 'empreiteiras')}</small></div><div><b>${fmt(s(I => I.usPrev))}</b><span>US em carteira</span><small>${fmt(pt)} postes</small></div><div><b>${j}</b><span>${j === 1 ? 'vence' : 'vencem'} em 10 dias</span></div><div class="${v ? 'ruim' : ''}"><b>${v}</b><span>com prazo vencido</span></div></div>`; return }
  c.innerHTML = `<div class="tv-k"><div><b data-conta>${A.length}</b><span>obras</span><small>${plural(new Set(A.map(V => V.o.empreiteira)).size, 'empreiteira', 'empreiteiras')}</small></div><div><b>${pt ? fmt(pe / pt * 100) : 0}%</b><span>dos postes</span><small>${fmt(pe)} de ${fmt(pt)}</small></div><div><b>${sem}</b><span>${sem === 1 ? 'poste' : 'postes'} em 7 dias</span><small>${fmt(s(I => I.usMed))} US medidas ao todo</small></div><div class="${r ? 'ruim' : ''}"><b>${r}</b><span>fora do prazo</span><small>${r ? 'ou a caminho disso' : 'todas em dia'}</small></div></div>`;
}
function telaMapa(c, A) { tvTit('Onde estão as obras', plural(new Set(A.map(V => V.o.municipio).filter(Boolean)).size, 'município', 'municípios')); c.innerHTML = '<div id="mapa" class="lmap" style="height:100%"></div>'; mapaPainel($('#mapa'), A.map(V => V.o), { resumo: true }).catch(e => console.warn('mapa', e)) }
const numerosPeriodo = (A, de, ate) => A.reduce((n, V) => n + Object.entries(S.idx[V.o.id].porDia).reduce((s, [d, q]) => s + (d >= de && d <= ate ? q : 0), 0), 0);
function telaTempo(c, A) { const L = A.filter(V => V.fim && V.st !== 'fim').slice(0, 9); tvTit(L.every(V => V.sem) ? 'Quando vence cada obra' : 'Quando cada obra termina', L.every(V => V.sem) ? '' : 'pelo ritmo de cada equipe'); c.innerHTML = linhaDoTempo(L); c.firstElementChild.style.setProperty('--n', L.length) }
function telaObra(c, V) {
  const o = V.o, I = S.idx[o.id]; tvTit(o.projeto, [o.empreiteira, o.municipio].filter(Boolean).join(', '));
  c.innerHTML = `<div class="tv-o"><div class="p3d" id="tv3"></div><div><p>${esc(o.descricao || o.cliente || '')}</p>${V.sem ? `<div class="g">${I.tot}<small> postes</small></div>` : `<div class="g">${I.exec}<small> de ${I.tot} postes</small></div><div style="margin-top:2vh">${barraObra(I, 14)}</div>`}<p class="fr">${prevFrase(V)}</p></div></div>`;
  try { TV.v = maquete($('#tv3'), o, { tv: true }) } catch (e) { console.warn('3d', e) }
}
