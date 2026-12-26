/* Envio em segundo plano: AES e obra empenhada seguem para o servidor enquanto a pessoa já confere a próxima.
 * Cada envio fica guardado no aparelho até o servidor confirmar: fechar a aba, ficar sem rede ou dar erro não perde nada. */
'use strict';
let ENV = [], ENV_INDO = false, ENV_AGORA = null, ENV_FEITO = null;
const ENV_NOME = i => i.tipo === 'aes' ? 'AES ' + i.numero : 'Obra ' + i.projeto;
async function carregarEnvios() {
  try { const L = []; for (const k of await IDB.keys('env:')) { const v = await IDB.get(k); if (v) L.push(v) } ENV = L.sort((a, b) => a.em - b.em) } catch (e) { ENV = [] }
  pintarEnvio(); if (ENV.length) enviarEnvios();
}
async function porNoEnvio(item) {
  item.em = Date.now(); ENV.push(item);
  await IDB.set('env:' + item.id, item).catch(() => { });
  enviarEnvios();
}
/** Um de cada vez e na ordem: a AES entra antes das obras dela. */
async function enviarEnvios() {
  if (ENV_INDO) return; ENV_INDO = true;
  try {
    let it;
    while ((it = ENV.find(x => !x.erro))) {
      const s = sessDe(it.pref); ENV_AGORA = it; pintarEnvio();
      try {
        if (!s) throw new Error('entre de novo na divisão para enviar');
        const j = it.tipo === 'aes' ? await mandarAes(s, it) : await mandarObra(s, it);
        await IDB.del('env:' + it.id).catch(() => { }); ENV = ENV.filter(x => x !== it);
        ENV_FEITO = { tx: ENV_NOME(it) + (it.tipo === 'aes' ? ' registrada' : ' empenhada'), obra: it.tipo === 'obra' ? j.id : '' };
        clearTimeout(enviarEnvios.t); enviarEnvios.t = setTimeout(() => { ENV_FEITO = null; pintarEnvio() }, 9000);
        sincronizarLogo(ENV.some(x => !x.erro) ? 4000 : 300);
      } catch (e) {
        if (e.rede) { it.espera = true; break }   // sem rede: fica na fila e tenta de novo sozinho
        it.erro = msgServidor(e).replace(/^Não foi possível salvar: /, ''); await IDB.set('env:' + it.id, it).catch(() => { });
      }
    }
  } finally { ENV_INDO = false; ENV_AGORA = null; pintarEnvio(); if (S.view === 'nova' && $('#envl')) pintarListaEnvio() }
}
async function mandarObra(s, it) {
  const folhas = []; for (const f of it.folhas.slice(1)) folhas.push({ b64: await blobB64(f.png), w: f.w, h: f.h });
  return api(s, 'empenhar', { id: it.id, aesItem: it.aesItem, obra: it.obra, planta: { b64: await blobB64(it.folhas[0].png), w: it.folhas[0].w, h: it.folhas[0].h }, folhas, pdf: it.pdf ? { b64: await blobB64(it.pdf), nome: it.pdfNome } : null });
}
async function mandarAes(s, it) { return api(s, 'registrarAes', { aes: it.aes, assinar: it.assinar, pdf: it.pdf ? { b64: await blobB64(it.pdf) } : null }) }

/* ---------- na tela ---------- */
function pintarEnvio() {
  let el = $('#envio'); const n = ENV.filter(x => !x.erro).length, er = ENV.filter(x => x.erro);
  if (!n && !er.length && !ENV_FEITO) { el && el.remove(); return }
  if (!el) { el = document.createElement('div'); el.id = 'envio'; el.setAttribute('role', 'status'); document.body.appendChild(el) }
  const at = ENV_AGORA || ENV.find(x => !x.erro);
  el.className = er.length && !n ? 'erro' : n ? 'indo' : 'feito';
  el.innerHTML = n ? `<i></i><span><b>${esc(ENV_NOME(at))}</b>${at.espera && !ENV_INDO ? ' espera a internet voltar' : n > 1 ? ` e mais ${n - 1} a caminho` : ' a caminho'}</span>`
    : er.length ? `<span><b>${er.length === 1 ? esc(ENV_NOME(er[0])) + ' não foi enviada' : er.length + ' envios não foram'}</b></span><button type="button" data-ver>Ver</button>`
      : `${ic('ok', 20)}<span><b>${esc(ENV_FEITO.tx)}</b></span>${ENV_FEITO.obra ? `<button type="button" data-abrir="${esc(ENV_FEITO.obra)}">Abrir</button>` : ''}`;
  $('[data-ver]', el) && ($('[data-ver]', el).onclick = () => go('nova'));
  $('[data-abrir]', el) && ($('[data-abrir]', el).onclick = async e => { const id = e.currentTarget.dataset.abrir; if (!S.obras.some(o => o.id === id)) { clearTimeout(LOGO); await sincronizar() } go('obra-' + id); ENV_FEITO = null; pintarEnvio() });
}
function listaEnvioHtml() {
  const L = ENV.filter(x => x.erro); if (!L.length) return '';
  return `<h2 style="margin-top:20px">Não foram enviadas</h2>${L.map(i => `<div class="envr"><div><b>${esc(ENV_NOME(i))}</b><p>${esc(i.erro)}</p></div><button class="btn sm pri" data-ert="${esc(i.id)}">Tentar de novo</button><button class="btn sm ghost" data-erx="${esc(i.id)}">Descartar</button></div>`).join('')}`;
}
function pintarListaEnvio() {
  const el = $('#envl'); if (!el) return; el.innerHTML = listaEnvioHtml();
  $$('[data-ert]', el).forEach(b => b.onclick = () => { const i = ENV.find(x => x.id === b.dataset.ert); if (i) { delete i.erro; enviarEnvios(); pintarListaEnvio() } });
  $$('[data-erx]', el).forEach(b => b.onclick = async () => { if (!b.dataset.conf) { b.dataset.conf = 1; b.textContent = 'Descartar mesmo?'; return } await IDB.del('env:' + b.dataset.erx).catch(() => { }); ENV = ENV.filter(x => x.id !== b.dataset.erx); pintarEnvio(); pintarListaEnvio() });
}
addEventListener('online', () => enviarEnvios());
setInterval(() => { if (ENV.some(x => !x.erro)) enviarEnvios() }, 30000);

/* ---------- velocidade (tela Conta) ---------- */
const ACAO_NOME = { dados: 'Atualizar', login: 'Entrar', registrar: 'Salvar poste', fiscalizarLote: 'Aprovar postes', empenhar: 'Empenhar obra', registrarAes: 'Registrar AES', atualizarObra: 'Salvar dados', docPdf: 'Abrir documento', redeObra: 'Rede da obra', imagemPlanta: 'Planta em 3D', documentos: 'Lista de documentos' };
function velocidadeHtml() {
  const g = {}; TEMPOS.forEach(x => (g[x.a] = g[x.a] || []).push(x)); const med = L => { const a = L.filter(v => v != null).sort((x, y) => x - y); return a.length ? a[Math.floor((a.length - 1) / 2)] : null };
  const s1 = v => v == null ? '—' : (v / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' s';
  const L = Object.entries(g).filter(([k]) => ACAO_NOME[k]).map(([k, v]) => ({ k, n: v.length, t: med(v.map(x => x.t)), s: med(v.map(x => x.s)) })).sort((a, b) => b.n - a.n).slice(0, 6);
  if (!L.length) return '';
  return `<details class="velo"><summary>Velocidade do servidor</summary><table><thead><tr><th>Ação</th><th class="n">Você esperou</th><th class="n">Servidor</th><th class="n">Vezes</th></tr></thead><tbody>${L.map(x => `<tr><td>${ACAO_NOME[x.k]}</td><td class="n"><b>${s1(x.t)}</b></td><td class="n">${s1(x.s)}</td><td class="n">${x.n}</td></tr>`).join('')}</tbody></table><p class="muted">O valor típico das últimas vezes neste aparelho. A diferença entre as duas colunas é a internet e o Google.</p></details>`;
}
