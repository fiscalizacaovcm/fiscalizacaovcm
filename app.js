/* Fiscalização de Obras · app (campo + gestão) */
'use strict';
const CFG = window.FISC_CONFIG || { divisoes: {} };
/* homologação e produção podem rodar no mesmo endereço (github.io): cada ambiente guarda os dados separados */
const NS = CFG.ambiente ? CFG.ambiente + ':' : '';
const VERSAO_APP = '1.53.0';
/* base do pdf.js: cdnjs por padrão (GitHub Pages); o pacote local define CFG.pdfjsBase
   para servir tudo do disco e não depender de liberar a CDN na rede. */
const PDFJS_BASE = CFG.pdfjsBase || 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
const LIB = {
  pdf: PDFJS_BASE + 'pdf.min.js',
  pdfw: PDFJS_BASE + 'pdf.worker.min.js',
  pdflib: './pdf-lib.min.js',
  jsqr: './jsqr.min.js',
  leaflet: './vendor/leaflet/leaflet.js',
  municipios: './vendor/municipios-pr.js',
  leafletCss: './vendor/leaflet/leaflet.css'
};
/* fontes-padrão e cmaps: sem eles o texto em fontes não embutidas (Arial etc.) some da imagem */
const PDF_OPTS = { isEvalSupported: false, disableFontFace: true, standardFontDataUrl: PDFJS_BASE + 'standard_fonts/', cMapUrl: PDFJS_BASE + 'cmaps/', cMapPacked: true };
const ALTERACOES = ['Poste deslocado', 'Estrutura diferente', 'Altura/esforço do poste diferente', 'Condutor/vão diferente', 'Equipamento diferente', 'Aterramento diferente', 'Outro'];
const MOTIVOS_REP = ['Estrutura divergente do projeto', 'Poste fora de posição', 'Falta material ou acabamento', 'Segurança / aterramento', 'Foto não comprova', 'Outro'];
// motivos de "não executado": base nos motivos de paralisação do BDO (MIT 163101, Anexo 04) + três frequentes em campo que o BDO não tem
const PENDENCIAS = ['Falta de material', 'Falta de equipamento', 'Falta de pessoal', 'Condições climáticas', 'Modificação de projeto', 'Embargo', 'Impedimento do proprietário', 'Roçada/supressão pendente', 'Interferência (outra rede, via)', 'Outras'];
const PRMAP = window.PRMAP;

/* ================= estado ================= */
const S = {
  sess: lsGet('fisc.sess', []).filter((s, i, L) => L.findIndex(x => x.pref === s.pref) === i), obras: [], regs: [], emps: {}, raw: {}, hist: null, histLista: null, ultimaTentativa: 0, fila: [], idx: {}, carregado: false, carregando: false, ultimaSync: null,
  mode: null, view: 'painel', obraId: null, nome: lsGet('fisc.nome', ''), verTodas: lsGet('fisc.todas', false), mapZoom: 'obras', divFiltro: ''
};
function lsGet(k, d) { try { const v = localStorage.getItem(NS + k); return v == null ? d : JSON.parse(v) } catch (e) { return d } }
function lsSet(k, v) { try { localStorage.setItem(NS + k, JSON.stringify(v)) } catch (e) { } }
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => (n == null || isNaN(n)) ? '—' : Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
const fmt1 = n => (n == null || isNaN(n)) ? '—' : Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const hoje = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') };
/** Data local daqui a n dias (YYYY-MM-DD). */
const diaMais = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') };
const amanha = () => diaMais(1);
/** Dia local de um valor gravado: data pura (aaaa-mm-dd) fica como está; horário em UTC vira o dia daqui (depois das 21 h o dia UTC já é o seguinte). */
const diaLocal = v => { const t = String(v || ''); if (t.length <= 10 || !/T/.test(t)) return t.slice(0, 10); const d = new Date(t); return isNaN(d) ? t.slice(0, 10) : d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') };
const dBR = s => { if (!s) return '—'; const m = diaLocal(s).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : s };
const dtBR = iso => { if (!iso) return ''; const d = new Date(iso); if (isNaN(d)) return ''; return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) };
const diasAte = s => { if (!s) return null; const a = new Date(s + 'T12:00:00'), b = new Date(hoje() + 'T12:00:00'); return Math.round((a - b) / 864e5) };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : (Date.now().toString(36) + Math.random().toString(36).slice(2, 10)));
function toast(msg, err) { const t = document.createElement('div'); t.className = 'toast' + (err ? ' err' : ''); t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), err ? 5200 : 2600) }
// no ambiente de desenvolvimento (artefato) os arquivos ficam no navegador: o DEV devolve um endereço blob:
const driveImg = (id, w) => CFG.dev && window.DEV ? DEV.imgUrl(id) : `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w${w || 1600}`;
const driveImg2 = (id, w) => CFG.dev && window.DEV ? DEV.imgUrl(id) : `https://lh3.googleusercontent.com/d/${encodeURIComponent(id)}=w${w || 1600}`;
const driveVer = id => CFG.dev && window.DEV ? DEV.imgUrl(id) : `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
function fotoSrc(f, w) { if (!f) return ''; if (f.local) return f.local; return driveImg(f.id, w) }
function imgFallback(el) { el.onerror = () => { if (el.dataset.fb || !el.dataset.id) return; el.dataset.fb = 1; el.src = driveImg2(el.dataset.id, el.dataset.w) } }

/* ================= sessões / perfis ================= */
const sessDe = pref => S.sess.find(s => s.pref === pref);
const sessObra = o => sessDe(o.pref);
const papelObra = o => (sessObra(o) || {}).papel;
const souGestor = () => S.sess.some(s => s.papel === 'gestor');
const souCopel = () => S.sess.some(s => s.papel !== 'empreiteira');
const podeEditarObra = o => papelObra(o) === 'gestor';
const podeInvalidar = o => ['gestor', 'fiscal'].includes(papelObra(o));
function empresaCampo(o) { const s = sessObra(o); return s && s.papel === 'empreiteira' ? s.empresa : 'Copel (fiscalização)' }
function salvarSess() { lsSet('fisc.sess', S.sess.map(s => ({ pref: s.pref, div: s.div, url: s.url, chave: s.chave, papel: s.papel, funcao: s.funcao, empresa: s.empresa, responsavel: s.responsavel }))) }
function fmtCodigo(v) { const t = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11); return [t.slice(0, 3), t.slice(3, 7), t.slice(7, 11)].filter(Boolean).join('-') }
/** Se o endereço do servidor da divisão mudou no config.js (ex.: homologação → produção), a sessão antiga sai e pede o código de novo. */
async function conferirServidor() {
  const trocou = S.sess.filter(s => { const d = (CFG.divisoes || {})[s.pref]; return d && d.url && s.url !== d.url });
  if (!trocou.length) return;
  for (const s of trocou) { await IDB.del('cache:' + s.pref).catch(() => { }); delete S.raw[s.pref] }
  S.sess = S.sess.filter(s => !trocou.includes(s)); salvarSess();
  setTimeout(() => toast('O servidor da ' + trocou.map(s => s.div).join(', ') + ' mudou: entre de novo com o seu código de acesso.'), 700);
}
function divisaoDoCodigo(c) {
  const pref = String(c || '').trim().toUpperCase().split('-')[0];
  const d = (CFG.divisoes || {})[pref];
  return d ? { pref, sigla: d.sigla, url: d.url } : null;
}

/* ================= armazenamento local (IndexedDB) ================= */
const IDB = {
  db: null,
  open() { if (this.db) return Promise.resolve(this.db); return new Promise((ok, ko) => { const r = indexedDB.open('fiscalizacao' + (CFG.ambiente ? '-' + CFG.ambiente : ''), 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { this.db = r.result; ok(r.result) }; r.onerror = () => ko(r.error) }) },
  async tx(mode, fn) { const db = await this.open(); return new Promise((ok, ko) => { const t = db.transaction('kv', mode); const st = t.objectStore('kv'); const q = fn(st); t.oncomplete = () => ok(q && q.result); t.onerror = () => ko(t.error) }) },
  get(k) { return this.tx('readonly', s => s.get(k)) },
  set(k, v) { return this.tx('readwrite', s => s.put(v, k)) },
  del(k) { return this.tx('readwrite', s => s.delete(k)) },
  async keys(p) { const all = await this.tx('readonly', s => s.getAllKeys()); return (all || []).filter(k => String(k).startsWith(p)) }
};

/* ================= servidor (Apps Script da divisão) ================= */
async function api(sess, acao, dados = {}) {
  let r;
  try {
    r = await fetch(sess.url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({}, dados, { acao, chave: sess.chave })) });
  } catch (e) { const er = new Error('sem conexão'); er.rede = true; throw er }
  if (!r.ok) { const er = new Error('servidor respondeu ' + r.status); er.rede = r.status >= 500; throw er }
  let j; try { j = await r.json() } catch (e) { const er = new Error('resposta inválida do servidor'); er.rede = true; throw er }
  if (!j.ok) { const er = new Error(j.erro || 'erro no servidor'); er.codigo = j.codigo; er.dados = j; throw er }
  return j;
}
function blobB64(b) { return new Promise((ok, ko) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1]); fr.onerror = () => ko(fr.error); fr.readAsDataURL(b) }) }

function normalizar(pref, d) {
  const obras = (d.obras || []).map(o => Object.assign({}, o, {
    pref, postes: Array.isArray(o.postes) ? o.postes : [], suprimidos: Array.isArray(o.suprimidos) ? o.suprimidos : [], us: Number(o.us) || 0,
    lat: o.lat === '' || o.lat == null ? null : Number(o.lat), lon: o.lon === '' || o.lon == null ? null : Number(o.lon),
    planta: { id: o.plantaId, w: Number(o.plantaW) || 2000, h: Number(o.plantaH) || 1400 }, pdf: o.pdfId ? { id: o.pdfId, nome: o.pdfNome } : null
  }));
  obras.forEach(o => { o.folhas = [o.planta].concat((Array.isArray(o.folhas) ? o.folhas : []).map(f => ({ id: f.id, w: Number(f.w) || 2000, h: Number(f.h) || 1400 }))) });
  const regs = (d.registros || []).map(r => Object.assign({}, r, {
    pref, em: r.marcadoEm || r.recebidoEm, equipe: r.nome, foto: r.fotoId ? { id: r.fotoId } : null,
    x: r.x === '' ? null : r.x, y: r.y === '' ? null : r.y, poste: r.poste || null, folha: Number(r.folha) || 0
  }));
  return { obras, regs };
}

/* cópia local por divisão: obras e registros por id + data da última sincronização */
function cacheVazio() { return { obras: {}, registros: {}, desde: null, empreiteiras: null, qtdHistorico: 0 } }
function converterCache(c) {
  if (!c) return cacheVazio();
  if (Array.isArray(c.obras)) return { obras: Object.fromEntries(c.obras.map(o => [o.id, o])), registros: Object.fromEntries((c.registros || []).map(r => [r.id, r])), desde: null, empreiteiras: c.empreiteiras || null, qtdHistorico: 0 };
  return Object.assign(cacheVazio(), c);
}
async function carregarRaw(pref) {
  if (!S.raw[pref]) { const c = await IDB.get('cache:' + pref).catch(() => null); S.raw[pref] = converterCache(c) }
  return S.raw[pref];
}
function aplicar(raw, d) {
  if (d.semMudanca) { raw.desde = d.agora; return false }
  if (!d.incremental) { raw.obras = {}; raw.registros = {} }
  (d.obras || []).forEach(o => raw.obras[o.id] = o);
  (d.registros || []).forEach(r => raw.registros[r.id] = r);
  if (Array.isArray(d.idsObras)) {
    const vale = new Set(d.idsObras);
    for (const id in raw.obras) if (!vale.has(id)) delete raw.obras[id];
    for (const id in raw.registros) if (!vale.has(raw.registros[id].obra)) delete raw.registros[id];
  }
  if (Array.isArray(d.empreiteiras)) raw.empreiteiras = d.empreiteiras;
  if (Array.isArray(d.aes)) raw.aes = d.aes;
  if (d.qtdHistorico != null) raw.qtdHistorico = d.qtdHistorico;
  raw.desde = d.incremental !== undefined ? d.agora : null; // servidor antigo: sempre completo
  return true;
}
function montar() {
  const obras = [], regs = [];
  for (const s of S.sess) {
    const raw = S.raw[s.pref]; if (!raw) continue;
    const n = normalizar(s.pref, { obras: Object.values(raw.obras), registros: Object.values(raw.registros) });
    obras.push(...n.obras); regs.push(...n.regs);
    if (Array.isArray(raw.empreiteiras)) S.emps[s.pref] = raw.empreiteiras;
  }
  S.obras = obras; S.regs = regs;
  completarMunicipios();
}
/** Obra sem município no cadastro, mas com o ponto do projeto: mostra o município pelo mapa (não grava nada). */
const MUN_AUTO = {};
async function completarMunicipios() {
  const falta = S.obras.filter(o => !o.municipio && o.lat != null && o.lon != null && o.locOrigem !== 'municipio'); if (!falta.length) return;
  let novo = 0;
  for (const o of falta) { const k = o.lat + ',' + o.lon; if (MUN_AUTO[k] == null) { MUN_AUTO[k] = await municipioDoPonto(o.lat, o.lon).catch(() => '') || ''; novo++ } if (MUN_AUTO[k]) o.municipio = MUN_AUTO[k] }
  if (novo && S.carregado) render(true);
}
const qtdHistorico = () => S.sess.filter(s => !S.divFiltro || s.pref === S.divFiltro).reduce((n, s) => n + ((S.raw[s.pref] || {}).qtdHistorico || 0), 0);

const PRE_DADOS = {};   // dados que já vieram junto com o login
async function sincronizar(op) {
  if (!S.sess.length) return;
  if (S.carregando) { S.denovo = true; return }
  const completo = !!(op && op.completo);
  S.carregando = true; setSt('sincronizando…');
  let falhou = 0, mudou = !S.carregado;
  for (const s of [...S.sess]) {
    let raw = await carregarRaw(s.pref);
    // outra pessoa entrou neste aparelho (código diferente): o que ela vê pode ser outro recorte; começa do zero
    if (raw.dono && raw.dono !== s.chave) { raw = S.raw[s.pref] = cacheVazio() }
    raw.dono = s.chave;
    try {
      const d = PRE_DADOS[s.pref] || await api(s, 'dados', raw.desde && !completo ? { desde: raw.desde } : {}); delete PRE_DADOS[s.pref];
      if (d.docs && JSON.stringify(d.docs) !== JSON.stringify(raw.docs)) { raw.docs = d.docs; mudou = true; docsMudaram() }
      if (d.pde && JSON.stringify(d.pde) !== JSON.stringify(raw.pde)) { raw.pde = d.pde; mudou = true }
      if (d.sim && JSON.stringify(d.sim) !== JSON.stringify(raw.sim)) { raw.sim = d.sim; mudou = true }
      if (Array.isArray(d.pdes) && JSON.stringify(d.pdes) !== JSON.stringify(raw.pdes)) { raw.pdes = d.pdes; mudou = true }
      if (Array.isArray(d.mods) && JSON.stringify(d.mods) !== JSON.stringify(raw.mods)) { raw.mods = d.mods; mudou = true }
      if (Array.isArray(d.anexos) && JSON.stringify(d.anexos) !== JSON.stringify(raw.anexos)) { raw.anexos = d.anexos; mudou = true }
      if (Array.isArray(d.bdo) && JSON.stringify(d.bdo) !== JSON.stringify(raw.bdo)) { raw.bdo = d.bdo; mudou = true }
      if (Array.isArray(d.encarregados)) raw.encarregados = d.encarregados;
      if (Array.isArray(d.equipe) && JSON.stringify(d.equipe) !== JSON.stringify(raw.equipe)) { raw.equipe = d.equipe; mudou = true }
      if (d.perfil && (d.perfil.funcao !== s.funcao || d.perfil.papel !== s.papel || d.perfil.responsavel !== s.responsavel)) { s.funcao = d.perfil.funcao; s.papel = d.perfil.papel; s.responsavel = d.perfil.responsavel; salvarSess(); garantirNome(); mudou = true }
      if (Array.isArray(d.fiscais)) raw.fiscais = d.fiscais;
      if (aplicar(raw, d)) mudou = true;
      IDB.set('cache:' + s.pref, raw).catch(() => { });
    } catch (e) {
      if (e.codigo === 'chave') { toast(`O código da ${s.div} foi bloqueado ou removido.`, 1); S.sess = S.sess.filter(x => x !== s); salvarSess(); delete S.raw[s.pref]; mudou = true; continue }
      falhou++;
    }
  }
  S.ultimaTentativa = Date.now();
  if (mudou) montar();
  S.carregado = true; S.carregando = false;
  if (!falhou) S.ultimaSync = new Date();
  await carregarFila();
  reindex();
  setSt(falhou ? 'sem conexão · dados salvos no aparelho' : '', !!falhou);
  if (!S.sess.length) { route(); return }
  if (mudou) render(true);
  contadoresMenu();
  if (S.denovo) { S.denovo = false; setTimeout(() => sincronizar(), 300) }
}

/* ---------- fila de envio (offline) ---------- */
async function carregarFila() {
  try {
    const ks = await IDB.keys('fila:');
    const itens = [];
    for (const k of ks) { const v = await IDB.get(k); if (v) itens.push(v) }
    S.fila = itens.sort((a, b) => (a.registro.marcadoEm || '').localeCompare(b.registro.marcadoEm || ''));
  } catch (e) { S.fila = [] }
}
let enviando = false;
/** Recusa definitiva do servidor (o registro nunca vai entrar): só nesses casos o celular descarta o registro.
 *  Erro passageiro (servidor do Google ocupado, cota, falha momentânea) mantém o registro para reenviar. */
const RECUSA_DEF = /obra não encontrada|já concluída|não é da sua empresa|tipo inválido|registro incompleto|só a fiscalização|já foi aprovado pelo fiscal/i;
const recusaDefinitiva = e => e && !e.rede && (e.codigo === 'recusado' || RECUSA_DEF.test(e.message || ''));
async function enviarFila() {
  if (enviando || !S.fila.length) return;
  enviando = true; let enviados = 0, adiados = 0;
  for (const it of [...S.fila]) {
    const s = sessDe(it.pref); if (!s) continue;
    try {
      await api(s, 'registrar', { registro: it.registro, foto: it.fotoB64 ? { b64: it.fotoB64 } : null });
      await IDB.del('fila:' + it.registro.id); enviados++;
    } catch (e) {
      if (e.rede || e.codigo === 'chave') break;            // sem sinal ou código bloqueado: tenta de novo depois
      if (recusaDefinitiva(e)) {
        toast('Registro do poste ' + String(it.registro.poste || 'novo').replace(/^P/, '') + ' recusado pelo servidor: ' + e.message, 1);
        await IDB.del('fila:' + it.registro.id);
      } else adiados++;                                       // erro passageiro: fica guardado no celular
    }
  }
  enviando = false;
  if (adiados) { toast(adiados + ' registro(s) não entraram agora (servidor ocupado). Ficam guardados no celular e serão reenviados.'); setSt('servidor ocupado · ' + adiados + ' a enviar', true) }
  await carregarFila();
  if (enviados) { toast(enviados + ' registro(s) pendente(s) enviado(s)'); sincronizar() } else { reindex(); render(true) }
}
addEventListener('online', () => { enviarFila(); sincronizar() });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { enviarFila(); if (Date.now() - S.ultimaTentativa > 30000) sincronizar() } });
// campo atualiza a cada 4 min e gestão a cada 2 min (o envio de registros é sempre imediato)
setInterval(() => { if (document.visibilityState !== 'visible') return; enviarFila(); const int = S.mode === 'campo' ? 240000 : 120000; if (Date.now() - S.ultimaTentativa >= int) sincronizar() }, 30000);

/* ================= índice derivado ================= */
const EXEC = new Set(['conforme', 'alterado', 'novo']);
const FISC = new Set(['aprovado', 'reprovado']);
function todosRegs() {
  const pend = S.fila.map(it => Object.assign({}, it.registro, { pref: it.pref, em: it.registro.marcadoEm, equipe: it.registro.nome, pendente: true, foto: it.fotoLocal ? { local: it.fotoLocal } : null }));
  const ids = new Set(S.regs.map(r => r.id));
  return S.regs.concat(pend.filter(p => !ids.has(p.id)));
}
function novoIdx() { return { postes: new Map(), novos: [], regs: [], ultimo: null, porDia: {}, vaos: {} } }
function acumular(I, r) {
  I.regs.push(r);
  if (r.invalido) return;
  if (r.tipo === 'novo' && !I.novos.find(n => n.key === 'N:' + r.id)) I.novos.push({ key: 'N:' + r.id, x: Number(r.x), y: Number(r.y), desc: r.obs, id: r.id, f: Number(r.folha) || 0 });
  const key = r.tipo === 'novo' ? 'N:' + r.id : r.poste;
  const st = I.postes.get(key) || { hist: [], first: null };
  st.hist.push(r);
  if (r.tipo === 'foto') { I.postes.set(key, st); return }   // só foto: entra no histórico, não muda o status
  if (r.tipo === 'cabo' || r.tipo === 'cabonao') { I.postes.delete(key); I.vaos = I.vaos || {}; I.vaos[r.poste] = r; return }   // vão: cabo lançado (ou desfeito)
  if (FISC.has(r.tipo)) st.fisc = r;
  else { st.last = r; if (EXEC.has(r.tipo) && !st.first) st.first = r.dataExec || (r.em || '').slice(0, 10) }
  I.postes.set(key, st);
  if (!I.ultimo || r.em > I.ultimo) I.ultimo = r.em;
}
function fechar(o, I) {
  const tot = (o.postes || []).length; let ok = 0, alt = 0, bad = 0;
  for (const p of (o.postes || [])) {
    const st = I.postes.get('P' + p.n); if (!st || !st.last) continue;
    const t = st.last.tipo; if (t === 'conforme') ok++; else if (t === 'alterado') alt++; else if (t === 'nao') bad++;
  }
  for (const [, st] of I.postes) if (st.first) I.porDia[st.first] = (I.porDia[st.first] || 0) + 1;
  I.tot = tot; I.ok = ok; I.alt = alt; I.bad = bad; I.exec = ok + alt; I.pct = tot ? (ok + alt) / tot : 0;
  I.usExec = (o.us || 0) * I.pct;
  // fiscalização: vale a aprovação posterior à última execução do poste
  let fis = 0, rep = 0;
  for (const p of (o.postes || [])) { const f = fiscPoste(I, 'P' + p.n); if (f === 'aprovado') fis++; else if (f === 'reprovado') rep++ }
  for (const n of I.novos) { const f = fiscPoste(I, n.key); if (f === 'reprovado') rep++ }
  I.fis = fis; I.rep = rep; I.pctFis = tot ? fis / tot : 0; I.usMed = (o.us || 0) * I.pctFis;
  // US real por poste (simulacao_ps): substitui a média quando o projeto já tem a importação
  const sm = simObra(o); I.sim = sm || null;
  if (sm) {
    const up = n => Number(sm.postes[String(n)]) || 0;
    let ex = 0, md = 0;
    for (const p of (o.postes || [])) {
      const key = 'P' + p.n, st = I.postes.get(key), t = st && st.last ? st.last.tipo : null;
      if (t && EXEC.has(t)) ex += up(p.n);
      if (fiscPoste(I, key) === 'aprovado') md += up(p.n);
    }
    I.usPrev = sm.us_prevista; I.usMob = sm.us_mobilizacao; I.usCampoPrev = sm.us_campo;
    I.usExec = ex; I.usMedCampo = md;
    I.encerr = (o.status === 'concluida');
    I.usMed = md + (I.encerr ? sm.us_mobilizacao : 0);  // mobilização entra na medição só no encerramento (FF)
  } else {
    I.usPrev = o.us || 0; I.usMob = 0; I.usCampoPrev = o.us || 0; I.usMedCampo = I.usMed; I.encerr = false;
  }
  I.etapa = I.exec === 0 ? 'empenhada' : I.exec < tot ? 'execucao' : (tot && fis >= tot ? 'medida' : 'executada');
  I.pend = I.regs.filter(r => r.pendente).length;
  { const V = vaosObra(o); I.vaosTot = V.length; I.vaosOk = V.filter(v => I.vaos[v.key] && I.vaos[v.key].tipo === 'cabo').length }
  const gps = I.regs.filter(r => r.gps && !r.invalido && r.gps.lat != null);
  I.gps = gps.length ? { lat: gps.reduce((s, r) => s + Number(r.gps.lat), 0) / gps.length, lon: gps.reduce((s, r) => s + Number(r.gps.lon), 0) / gps.length } : null;
}
const porData = (a, b) => (a.em || '').localeCompare(b.em || '');
function reindex() {
  const idx = {};
  for (const o of S.obras) idx[o.id] = novoIdx();
  for (const r of todosRegs().sort(porData)) { const I = idx[r.obra]; if (I) acumular(I, r) }
  for (const o of S.obras) fechar(o, idx[o.id]);
  if (S.hist) { const I = novoIdx(); [...S.hist.regs].sort(porData).forEach(r => acumular(I, r)); fechar(S.hist.obra, I); idx[S.hist.obra.id] = I }
  S.idx = idx;
}
const getObra = id => S.obras.find(x => x.id === id) || (S.hist && S.hist.obra.id === id ? S.hist.obra : null);
/** Dados do simulacao_ps (US por poste) da obra, do cache da divisão. */
const simObra = o => { const r = o && S.raw[o.pref]; return (r && r.sim && r.sim[String(o.projeto)]) || null; };
function posObra(o) { if (o.lat != null && o.lon != null) return { lat: o.lat, lon: o.lon }; const I = S.idx[o.id]; return I && I.gps ? I.gps : null }
function fiscPoste(I, key) {
  const st = I && I.postes.get(key); if (!st || !st.fisc || !st.last || !EXEC.has(st.last.tipo)) return '';
  return (st.fisc.em || '') >= (st.last.em || '') ? st.fisc.tipo : '';
}
const ETAPA_TX = { empenhada: 'Empenhada', execucao: 'Em execução', executada: 'Executada · aguardando fiscalização', medida: 'Medida · aguardando FF' };
const ETAPA_CH = { empenhada: '', execucao: 'or', executada: 'alt', medida: 'ok' };
const etapaChip = I => `<span class="chip ${ETAPA_CH[I.etapa]}">${ETAPA_TX[I.etapa]}</span>`;
function statusPoste(o, key) {
  const I = S.idx[o.id]; const st = I && I.postes.get(key); if (!st || !st.last) return '';
  const t = st.last.tipo; const c = t === 'conforme' ? 'ok' : t === 'alterado' ? 'alt' : t === 'nao' ? 'bad' : t === 'novo' ? 'novo' : '';
  const f = fiscPoste(S.idx[o.id], key);
  return c + (f === 'aprovado' ? ' fis' : f === 'reprovado' ? ' rep' : '') + (st.last.pendente || (st.fisc && st.fisc.pendente) ? ' pend' : '');
}
const TIPO_TX = { cabo: 'Cabo lançado no vão', cabonao: 'Vão desmarcado (cabo não lançado)', foto: 'Foto do poste', conforme: 'Executado conforme projeto', alterado: 'Executado com alteração', nao: 'Não executado', novo: 'Poste não previsto', aprovado: 'Aprovado pelo fiscal (medido)', reprovado: 'Reprovado pelo fiscal' };
const TIPO_CH = { conforme: 'ok', alterado: 'alt', nao: 'bad', novo: 'novo', aprovado: 'ok', reprovado: 'bad' };
const TIPO_RET = { conforme: 'Retirado conforme projeto', alterado: 'Retirado com alteração', nao: 'Não retirado' };
function tipoTx(o, r) {
  const p = r.poste && String(r.poste).startsWith('P') ? (o.postes || []).find(x => 'P' + x.n === r.poste) : null;
  return (p && p.acao === 'retirar' && TIPO_RET[r.tipo]) || TIPO_TX[r.tipo] || r.tipo;
}
const obrasVisiveis = () => S.divFiltro ? S.obras.filter(o => o.pref === S.divFiltro) : S.obras;

function setSt(t, err) {
  const el = $('#dbst'); if (!el) return;
  const pend = S.fila.length ? ` · ${S.fila.length} a enviar` : '';
  el.textContent = (t || (S.ultimaSync ? 'atualizado ' + S.ultimaSync.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '')) + pend;
  el.className = 'dbst' + (err ? ' err' : '');
}

/* ================= login ================= */
function vLogin(app, adicionando) {
  document.body.classList.remove('campo');
  app.innerHTML = `<div class="login"><div class="card">
    <div class="logo">Fiscalização <span>de Obras</span></div>
    <p class="muted">${adicionando ? 'Digite o código de acesso de outra divisão.' : 'Digite o código de acesso que você recebeu da fiscalização.'}</p>
    <label class="f">Código de acesso</label>
    <input class="i" id="cod" placeholder="Ex.: CEP-AB12-CD34" maxlength="13" autocapitalize="characters" autocomplete="off" spellcheck="false" style="font-size:18px;letter-spacing:.06em;text-transform:uppercase">
    <button class="btn pri" id="entrar" style="width:100%;margin-top:14px;padding:13px;font-size:15px">Entrar</button>
    ${adicionando ? '<button class="btn ghost" id="canc" style="width:100%;margin-top:8px">Cancelar</button>' : ''}
    <div class="small muted" id="lmsg" style="margin-top:10px;min-height:18px"></div>
  </div><div class="small muted" style="text-align:center;margin-top:12px">v${VERSAO_APP}</div></div>`;
  let entrando = false;   // Enter + clique no Entrar não pode logar duas vezes (aparecia tudo em dobro)
  const go_ = async () => {
    if (entrando) return;
    const c = $('#cod').value.trim().toUpperCase(); const msg = $('#lmsg');
    const d = divisaoDoCodigo(c);
    if (!d) { msg.textContent = 'Código não reconhecido. Confira as letras do início.'; return }
    if (!d.url) { msg.textContent = `A divisão ${d.sigla} ainda não está ligada ao app.`; return }
    if (sessDe(d.pref)) { msg.textContent = `Você já está conectado à ${d.sigla}.`; return }
    entrando = true; $('#entrar').disabled = true; msg.textContent = 'Verificando…';
    try {
      const j = await api({ url: d.url, chave: c }, 'login', { comDados: 1 });
      if (j.dados && j.dados.ok !== false) PRE_DADOS[d.pref] = j.dados;
      S.sess = S.sess.filter(x => x.pref !== d.pref);   // uma conta por divisão
      S.sess.push({ pref: d.pref, div: j.perfil.divisao || d.sigla, url: d.url, chave: c, papel: j.perfil.papel, funcao: j.perfil.funcao, empresa: j.perfil.empresa, responsavel: j.perfil.responsavel });
      salvarSess();
      garantirNome();
      if (j.perfil.papel === 'empreiteira') lsSet('fisc.modo', innerWidth < 760 ? 'campo' : 'gestao');
      location.hash = 'inicio';
      await sincronizar(); route();
    } catch (e) { entrando = false; $('#entrar').disabled = false; msg.textContent = e.rede ? 'Sem conexão com o servidor. Tente de novo com sinal.' : e.message }
  };
  $('#entrar').onclick = go_;
  // o traço entra sozinho: CEP-XXXX-XXXX
  $('#cod').oninput = e => { const i = e.target, v = fmtCodigo(i.value); if (v !== i.value) i.value = v };
  $('#cod').onkeydown = e => { if (e.key === 'Enter') go_() };
  $('#canc') && ($('#canc').onclick = () => { location.hash = 'painel'; route() });
  setTimeout(() => $('#cod').focus(), 50);
}
function vConta(app) {
  app.innerHTML = `<div class="card" style="max-width:560px;margin:0 auto"><h2>Acesso</h2>
   ${S.sess.map(s => `<div class="acc"><div><b>${esc(s.div)}</b> <span class="chip ${s.papel === 'gestor' ? 'or' : s.papel === 'fiscal' ? 'novo' : ''}">${esc(s.papel)}</span><div class="small muted">${esc(s.empresa)}${s.responsavel ? ' · ' + esc(s.responsavel) : ''}</div></div><button class="btn sm ghost" data-sair="${esc(s.pref)}">Sair</button></div>`).join('')}
   ${souCopel() ? '<button class="btn ghost" id="maisdiv" style="margin-top:12px">+ Conectar outra divisão</button>' : ''}
   <label class="f" style="margin-top:18px">Seu nome (vai junto com os registros de campo)</label><input class="i" id="nm" value="${esc(S.nome)}">${S.sess.some(s => s.papel === 'empreiteira') ? `<label class="f">Seu telefone (com DDD), usado nos pedidos de PDE/PLV</label><input class="i" id="tl" type="tel" inputmode="numeric" value="${esc(lsGet('fisc.tel', ''))}">` : ''}
   <div style="margin-top:16px" class="small muted">Registros aguardando envio: <b>${S.fila.length}</b>${S.fila.length ? ' <button class="btn sm" id="envf">Enviar agora</button>' : ''}</div>
   <div class="small muted" style="margin-top:6px">Versão do app ${VERSAO_APP}</div></div>`;
  $$('[data-sair]', app).forEach(b => b.onclick = () => {
    const s = sessDe(b.dataset.sair); if (S.fila.some(f => f.pref === s.pref) && !b.dataset.conf) { b.dataset.conf = 1; b.textContent = 'Há registros não enviados. Sair mesmo?'; return }
    S.sess = S.sess.filter(x => x !== s); salvarSess(); IDB.del('cache:' + s.pref).catch(() => { }); delete S.raw[s.pref];
    S.obras = S.obras.filter(o => o.pref !== s.pref); S.regs = S.regs.filter(r => r.pref !== s.pref); reindex(); route();
  });
  $('#maisdiv') && ($('#maisdiv').onclick = () => vLogin(app, true));
  $('#nm').onchange = e => { S.nome = e.target.value.trim(); lsSet('fisc.nome', S.nome); toast('Nome salvo') };
  $('#tl') && ($('#tl').onchange = e => { lsSet('fisc.tel', e.target.value.replace(/\D/g, '')); toast('Telefone salvo') });
  $('#envf') && ($('#envf').onclick = () => enviarFila());
}

/* ================= roteamento ================= */
function route() {
  const h = (location.hash || '').slice(1);
  // empreiteira: no celular só a tela de campo; no PC (tela larga) também a de gestão (Início, Painel, Mapa, Obras…), só com as obras dela
  const soCampo = S.sess.length && !souCopel() && innerWidth < 760;
  let m = h.match(/^(campo)(?:-(.+))?$/);
  if (!S.sess.length) { S.view = 'login' }
  else if (h === 'conta') { S.view = 'conta'; S.mode = S.mode || (soCampo ? 'campo' : 'gestao') }
  else if (h === 'assinar' || /^doc-/.test(h)) { S.mode = soCampo ? 'campo' : (h === 'assinar' ? 'campo' : (S.mode || 'gestao')); S.view = h === 'assinar' ? 'assinar' : 'doc'; S.docId = h.slice(4) }
  else if (h === 'docs' && !soCampo) { S.mode = 'gestao'; S.view = souCopel() ? 'docs' : 'assinar' }
  else if (h === 'assinatura') { S.mode = 'campo'; S.view = 'assinatura' }
  else if (h === 'pdes') { S.mode = soCampo ? 'campo' : (S.mode || 'gestao'); S.view = 'pdes' }
  else if (h === 'fluxo') { S.mode = soCampo ? 'campo' : (S.mode || 'gestao'); S.view = 'fluxo' }
  else if (h === 'equipe') { S.mode = soCampo ? 'campo' : (S.mode || 'gestao'); S.view = 'equipe' }
  else if (h === 'inicio' || h === '') { S.mode = soCampo ? 'campo' : lsGet('fisc.modo', innerWidth < 760 ? 'campo' : 'gestao'); S.view = 'inicio' }
  else if (m || soCampo) { S.mode = 'campo'; S.view = m && m[2] ? 'fobra' : 'flist'; S.obraId = m && m[2] ? m[2] : null }
  else {
    m = h.match(/^obra-(.+)$/); const mh = h.match(/^hist-(.+)$/);
    if (m) { S.mode = 'gestao'; S.view = 'obra'; S.obraId = m[1] }
    else if (mh) { S.mode = 'gestao'; S.view = 'hobra'; S.obraId = mh[1] }
    else if (['painel', 'mapa', 'obras', 'nova', 'historico'].includes(h)) { S.mode = 'gestao'; S.view = h }
    else { S.mode = soCampo ? 'campo' : lsGet('fisc.modo', innerWidth < 760 ? 'campo' : 'gestao'); S.view = 'inicio' }
  }
  if (S.view !== 'hobra' && S.hist) { S.hist = null; reindex() }
  if (S.mode) lsSet('fisc.modo', S.mode);
  document.body.classList.toggle('campo', S.mode === 'campo' && S.view !== 'login');
  $('#topo').classList.toggle('hidden', S.view === 'login');
  $('.modesw').classList.toggle('hidden', !!soCampo);
  $$('.modesw button').forEach(b => b.classList.toggle('on', b.dataset.m === S.mode));
  $('#nav').classList.toggle('hidden', S.mode === 'campo' || S.view === 'conta');
  document.body.classList.toggle('comnav', !$('#nav').classList.contains('hidden'));   // menu principal na barra lateral
  document.documentElement.style.setProperty('--toph', $('#topo').offsetHeight + 'px');
  $('#navnova').classList.toggle('hidden', !souGestor());
  $('#naveq') && $('#naveq').classList.toggle('hidden', !S.sess.some(x => ['dono', 'supervisor_emp'].includes(funcaoDe(x))));
  contadoresMenu();
  atualizarAbas();
  $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.v === S.view || (S.view === 'obra' && a.dataset.v === 'obras') || (S.view === 'hobra' && a.dataset.v === 'historico') || (S.view === 'doc' && a.dataset.v === 'docs') || (S.view === 'assinar' && a.dataset.v === 'docs')));
  closeLayer(); render();
}
function go(h) { if (location.hash === '#' + h) route(); else location.hash = h }
$$('.modesw button').forEach(b => b.onclick = () => { lsSet('fisc.modo', b.dataset.m); go('inicio') });
addEventListener('hashchange', route);

/* ================= render ================= */
let VIEWER = null;
function render(fromData) {
  const app = $('#app');
  if (S.view === 'login') { vLogin(app); return }
  if (fromData && (S.view === 'nova' || S.view === 'conta' || S.view === 'historico' || S.view === 'hobra' || S.view === 'docs' || S.view === 'doc' || S.view === 'assinar' || S.view === 'assinatura' || S.view === 'fluxo' || S.view === 'pdes')) return;
  if (fromData && S.view === 'fobra' && VIEWER && VIEWER.obraId === S.obraId) { VIEWER.refresh(); updFbot(); return }
  if (fromData && S.view === 'obra' && VIEWER && VIEWER.obraId === S.obraId) { VIEWER.refresh(); renderObraSide(); return }
  if (S.view === 'conta') { VIEWER = null; vConta(app); return }
  if (!S.carregado) { app.innerHTML = `<div class="empty">Carregando…</div>`; return }
  VIEWER = null;
  ({ painel: vPainel, mapa: vMapa, obras: vObras, nova: vNova, obra: vObra, flist: vFlist, fobra: vFobra, historico: vHistorico, hobra: vHObra, docs: vDocs, doc: vDoc, assinar: vAssinar, assinatura: vAssinatura, fluxo: vFluxo, pdes: vPdes, equipe: vEquipe, inicio: vInicio }[S.view] || vInicio)(app);
}
function filtroDivHtml() {
  if (S.sess.length < 2) return '';
  return `<select class="i" id="fdiv" style="width:auto"><option value="">Todas as divisões</option>${S.sess.map(s => `<option value="${esc(s.pref)}" ${S.divFiltro === s.pref ? 'selected' : ''}>${esc(s.div)}</option>`).join('')}</select>`;
}
function ligarFiltroDiv() { $('#fdiv') && ($('#fdiv').onchange = e => { S.divFiltro = e.target.value; render() }) }

/* ---------- painel ---------- */
/* ===== Painel: uma tela só, sem rolar nem filtrar — abre e lê ===== */
function vPainel(app) {
  const base = obrasVisiveis();
  const ativas = base.filter(o => o.status !== 'concluida' && o.status !== 'cancelada');
  let usP = 0, usE = 0, usM = 0, usMob = 0, pt = 0, pe = 0, pf = 0, hojeN = 0, alt = 0, bad = 0, rep = 0; const h = hoje(); const et = { empenhada: 0, execucao: 0, executada: 0, medida: 0 }; const usEt = { empenhada: 0, execucao: 0, executada: 0, medida: 0 };
  for (const o of ativas) { const I = S.idx[o.id]; usP += I.usPrev; usE += I.usExec; usM += I.usMed; usMob += I.usMob; pt += I.tot; pe += I.exec; pf += I.fis; alt += I.alt; bad += I.bad; rep += I.rep; et[I.etapa]++; usEt[I.etapa] += I.usPrev }
  const ids = new Set(base.map(o => o.id));
  for (const r of todosRegs()) if (!r.invalido && r.dataExec === h && ids.has(r.obra)) hojeN++;
  const pde = pdeResumo(), venc = ativas.filter(o => { const d = diasAte(o.prazo); return d != null && d < 0 && S.idx[o.id].pct < 1 }).length;
  const pc = (a, b) => b ? fmt1(a / b * 100) + '%' : '—';
  const hist = qtdHistorico(), totEt = ativas.length + hist || 1;
  app.innerHTML = `
  ${S.sess.length > 1 ? `<div class="toolbar">${filtroDivHtml()}</div>` : ''}
  <div class="pnl">
    <div class="pk">
      <div class="kpi"><b>${ativas.length}</b><span>obras em andamento</span><small>${hist} encerradas no histórico</small></div>
      <div class="kpi"><b>${fmt(usP)}</b><span>US previstas</span><small>${usMob ? `${fmt(usMob)} de mobilização` : 'obras em andamento'}</small></div>
      <div class="kpi"><b>${fmt(usE)}</b><span>US executadas</span><small>${pc(usE, usP)} · ${fmt(pe)} de ${fmt(pt)} postes</small></div>
      <div class="kpi"><b>${fmt(usM)}</b><span>US medidas</span><small>${pc(usM, usP)} · ${fmt(pf)} postes aprovados</small></div>
      <div class="kpi ${venc ? 'alerta' : ''}"><b>${venc}</b><span>com prazo vencido</span><small>${bad + rep ? `${bad} não exec. · ${rep} reprovados` : 'sem pendência de execução'}</small></div>
      <div class="kpi ${pde.sol ? 'alerta' : ''}"><b>${pde.sol || 0}</b><span>PDE/PLV aguardando</span><small>${hojeN} registro(s) hoje · ${dBR(h)}</small></div>
    </div>
    <div class="card pmap"><div class="ph"><h2>Obras e rede</h2><a class="small" href="#mapa">abrir o mapa completo →</a></div><div id="mapa" class="lmap"></div><div id="mapleg" class="mleg"></div></div>
    <div class="pside">
      <div class="card"><h2>Etapas</h2><div class="pfun">${[['empenhada', 'Empenhadas', '#94a3b8'], ['execucao', 'Em execução', '#f97316'], ['executada', 'Executadas', '#eab308'], ['medida', 'Medidas', '#2563eb']].map(([k, t, c]) => `<div style="--c:${c}"><b>${et[k]}</b><span>${t}</span><small>${fmt(usEt[k])} US</small></div>`).join('')}<div style="--c:#16a34a"><b>${hist}</b><span>Encerradas</span><small>FF emitida</small></div></div></div>
      <div class="card chart"><h2>Postes executados · 21 dias</h2><div id="graf"></div></div>
      <div class="card"><h2>Empreiteiras</h2><div id="emp"></div></div>
      <div class="card patn"><h2>Pontos de atenção</h2><div id="aten"></div></div>
    </div>
  </div>`;
  ligarFiltroDiv();
  alertaArmazenamento(app);
  mapaPainel($('#mapa'), ativas.length ? ativas : base, { resumo: true }).catch(e => { console.warn('mapa', e); desenharMapa($('#mapa'), ativas.length ? ativas : base) });
  desenharGrafico($('#graf'), ativas);
  // empreiteiras: avanço em US (executado e medido), as que têm mais US primeiro
  const E = {};
  for (const o of ativas) { const I = S.idx[o.id], k = o.empreiteira || '(sem empreiteira)'; const e = E[k] || (E[k] = { n: 0, us: 0, usE: 0, usM: 0, venc: 0 }); e.n++; e.us += I.usPrev; e.usE += I.usExec; e.usM += I.usMed; const d = diasAte(o.prazo); if (d != null && d < 0 && I.pct < 1) e.venc++ }
  const ks = Object.keys(E).sort((a, b) => E[b].us - E[a].us);
  $('#emp').innerHTML = ks.length ? ks.slice(0, 4).map(k => { const e = E[k]; return `<div class="pemp"><div><b>${esc(k)}</b> <span class="small muted">${e.n} obra(s) · ${fmt(e.us)} US${e.venc ? ` · <span style="color:var(--bad)">${e.venc} vencida(s)</span>` : ''}</span></div><div class="pbar"><i style="width:${e.us ? e.usE / e.us * 100 : 0}%"></i><u style="width:${e.us ? e.usM / e.us * 100 : 0}%"></u></div><span class="pct">${pc(e.usE, e.us)}</span></div>` }).join('') + (ks.length > 4 ? `<div class="small muted">+ ${ks.length - 4} empreiteira(s)</div>` : '') + '<div class="small muted pleg"><i></i> executado <u></u> medido</div>' : '<div class="small muted">Nenhuma obra em andamento.</div>';
  // pontos de atenção: os mais graves primeiro, o que couber na tela
  const at = [];
  for (const o of ativas) {
    const I = S.idx[o.id]; const d = diasAte(o.prazo);
    if (d != null && d < 0 && I.pct < 1) at.push([0, o, `<span class="chip bad">prazo vencido há ${-d} d</span>`]);
    else if (d != null && d <= 10 && I.pct < 1) at.push([1, o, `<span class="chip alt">prazo em ${d} d · ${fmt1(I.pct * 100)}%</span>`]);
    if (I.bad) at.push([2, o, `<span class="chip bad">${I.bad} não executado(s)</span>`]);
    if (I.rep) at.push([2, o, `<span class="chip bad">${I.rep} reprovado(s)</span>`]);
    if (I.etapa === 'executada') at.push([1, o, `<span class="chip alt">falta fiscalizar ${I.tot - I.fis}</span>`]);
    if (I.etapa === 'medida') at.push([1, o, `<span class="chip ok">emitir a FF</span>`]);
    const sem = I.ultimo ? Math.floor((Date.now() - new Date(I.ultimo)) / 864e5) : null;
    if (sem != null && sem >= 3 && I.pct < 1) at.push([3, o, `<span class="chip">parada há ${sem} d</span>`]);
  }
  at.sort((a, b) => a[0] - b[0]);
  const el = $('#aten');
  el.innerHTML = at.length ? at.map(([, o, c]) => `<div class="patr cl" data-o="${esc(o.id)}"><span><b>${esc(o.projeto)}</b> <span class="small muted">${esc(o.empreiteira || '—')}</span></span>${c}</div>`).join('') : '<div class="small muted">Nada pendente.</div>';
  // corta o que não cabe e diz quantos ficaram de fora (o painel não rola)
  requestAnimationFrame(() => { const R = [...el.querySelectorAll('.patr')]; const lim = el.getBoundingClientRect().bottom; let fora = 0; R.forEach(r => { if (r.getBoundingClientRect().bottom > lim - 22) { r.remove(); fora++ } }); if (fora) el.insertAdjacentHTML('beforeend', `<a class="small" href="#inicio" style="display:block;margin-top:4px">+ ${fora} outro(s) ponto(s)</a>`) });
  $$('[data-o]', app).forEach(x => x.onclick = () => go('obra-' + x.dataset.o));
}
/* ===== Mapa completo: lista das obras, camadas, rede e área desligada ===== */
function vMapa(app) {
  const base = obrasVisiveis(), ativas = base.filter(o => o.status !== 'concluida' && o.status !== 'cancelada');
  app.innerHTML = `${S.sess.length > 1 ? `<div class="toolbar">${filtroDivHtml()}</div>` : ''}<div class="card mapcard"><div class="mhead"><h2 style="margin:0">Mapa das obras</h2><span class="small muted" id="mapinfo"></span></div>
    <div class="mwrap"><aside class="mside"><div class="mbox"><div class="mtit">Camadas</div><div id="mchips" class="mchips lat"></div><div class="mtit">Fundo</div><div id="mfundo" class="seg"></div></div><div class="mlist" id="mlist"></div></aside><div id="mapa" class="lmap"></div></div><div id="mapleg" class="mleg"></div></div>`;
  ligarFiltroDiv();
  mapaPainel($('#mapa'), ativas.length ? ativas : base).catch(e => { console.warn('mapa', e); desenharMapa($('#mapa'), ativas.length ? ativas : base) });
}
/* ===== mapa do Painel: obras (postes executados) + rede Copel até 1 km de cada obra ===== */
function loadCss(href) { if ([...document.styleSheets].some(x => x.href && x.href.includes(href.replace('./', '')))) return; const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l) }
async function carregarMunicipios() { if (window.MUN_PR) return window.MUN_PR; try { await loadScript(LIB.municipios); return window.MUN_PR } catch (e) { console.warn('municipios', e); return null } }
/** Município de um ponto, pelos limites do IBGE que já estão no app: é aquele cujo centro se liga ao ponto sem cruzar nenhum limite. */
async function municipioDoPonto(lat, lon) {
  const M = await carregarMunicipios(); if (!M || lat == null || lon == null) return '';
  lat = +lat; lon = +lon; const k = Math.cos(lat * Math.PI / 180);
  const L = M.p.map(([la, lo, n]) => ({ la, lo, n, d: Math.hypot(la - lat, (lo - lon) * k) })).sort((a, b) => a.d - b.d).slice(0, 14);
  const perto = 1.1 * (L[L.length - 1] || {}).d, linhas = M.l.concat(M.o).filter(l => l.some(p => Math.hypot(p[0] - lat, (p[1] - lon) * k) < perto));
  const lado = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const cruza = (a, b) => { let n = 0; for (const l of linhas) for (let i = 1; i < l.length; i++) { const p = l[i - 1], q = l[i]; if (lado(a[0], a[1], b[0], b[1], p[0], p[1]) * lado(a[0], a[1], b[0], b[1], q[0], q[1]) < 0 && lado(p[0], p[1], q[0], q[1], a[0], a[1]) * lado(p[0], p[1], q[0], q[1], b[0], b[1]) < 0) n++ } return n };
  let par = '';
  for (const c of L) { const n = cruza([lat, lon], [c.la, c.lo]); if (!n) return c.n; if (!par && n % 2 === 0) par = c.n }
  return par;
}
async function carregarLeaflet() {   // (não chamar de "leaflet": a biblioteca cria window.leaflet e apagaria a função)
 if (window.L && window.L.map) return window.L; loadCss(LIB.leafletCss); await loadScript(LIB.leaflet); return window.L }
const REDE_CACHE = {};
/** Vãos do projeto: árvore mínima entre os postes (projeto de rede é radial), preferindo ligar números seguidos.
 *  Evita o zigue-zague de ligar só pela numeração (o projetista nem sempre numera na ordem do traçado). */
function vaosProjeto(P) {
  const n = P.length; if (n < 2) return [];
  const d = (i, j) => { const a = P[i], b = P[j]; const w = Math.hypot((a[1] - b[1]) * 111320, (a[2] - b[2]) * 101000); return Math.abs(+a[0] - +b[0]) === 1 ? w * .8 : w };
  const dentro = new Set([0]), E = [];
  while (dentro.size < n) {
    let m = null;
    for (const i of dentro) for (let j = 0; j < n; j++) if (!dentro.has(j)) { const w = d(i, j); if (!m || w < m[2]) m = [i, j, w] }
    dentro.add(m[1]); if (m[2] < 150) E.push([P[m[0]][0], P[m[1]][0]]);
  }
  return E;
}
async function redeDaObra(o) {
  if (REDE_CACHE[o.id]) return REDE_CACHE[o.id];
  const j = await api(sessObra(o), 'redeObra', { id: o.id });
  return (REDE_CACHE[o.id] = j.rede);
}
const COR_ALIM = ['#d97706', '#2563eb', '#7c3aed', '#0891b2', '#db2777', '#65a30d', '#b45309', '#4f46e5'];
const corAlim = a => COR_ALIM[[...String(a)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % COR_ALIM.length];
const COR_POSTE = { ok: '#16a34a', alt: '#ea580c', bad: '#dc2626', novo: '#9333ea', fis: '#2563eb', rep: '#dc2626' };
addEventListener('resize', () => { const t = document.getElementById('topo'); if (t) document.documentElement.style.setProperty('--toph', t.offsetHeight + 'px') });
let MAPA = null;
// símbolos no padrão de diagrama unifilar: chave = círculo com a lâmina (NF fechada / NA aberta), trafo = dois círculos
const SIMB = {
  chNF: (z = 16, c = '#111827') => `<svg width="${z}" height="${z}" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.5" fill="#fff" stroke="${c}" stroke-width="1.6"/><line x1="3.5" y1="8" x2="12.5" y2="8" stroke="${c}" stroke-width="2" stroke-linecap="round"/></svg>`,
  chNA: (z = 16) => `<svg width="${z}" height="${z}" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.5" fill="#fff" stroke="#dc2626" stroke-width="1.6"/><line x1="3.5" y1="10.5" x2="11.5" y2="4.5" stroke="#dc2626" stroke-width="2" stroke-linecap="round"/></svg>`,
  trafo: (z = 18) => `<svg width="${z}" height="${z}" viewBox="0 0 18 18"><circle cx="6.5" cy="9" r="5" fill="#fff" stroke="#7c3aed" stroke-width="1.6"/><circle cx="11.5" cy="9" r="5" fill="none" stroke="#7c3aed" stroke-width="1.6"/></svg>`
};
const CAMADAS = [['mun', 'Municípios'], ['proj', 'Projeto'], ['desl', 'Área desligada'], ['mt', 'Rede MT'], ['bt', 'Rede BT'], ['pst', 'Postes da rede'], ['ch', 'Chaves'], ['tr', 'Trafos'], ['gps', 'GPS de campo']];
const FUNDOS = [['ruas', 'Mapa'], ['sat', 'Satélite'], ['nada', 'Sem fundo']];
function prefMapa() { const p = lsGet('fisc.mapa', {}) || {}; return { fundo: p.fundo || (CFG.dev ? 'nada' : 'ruas'), on: Object.assign({ mun: 1, proj: 1, desl: 1, mt: 1, bt: 1, pst: 1, ch: 1, tr: 1, gps: 0 }, p.on || {}) } }
/* situação de cada poste do projeto (cor no mapa) */
function sitPosteMapa(o, n) {
  const sp = statusPoste(o, 'P' + n), meta = (o.postes || []).find(p => String(p.n) === String(n)) || {};
  const impl = /\b(ok|alt|novo)\b/.test(sp) && !sp.includes('rep'), fis = sp.includes('fis'), nao = sp.startsWith('bad') || sp.includes('rep'), ret = meta.acao === 'retirar';
  const cor = ret ? '#64748b' : nao ? '#dc2626' : fis ? '#2563eb' : impl ? '#16a34a' : '#f97316';
  const tx = ret ? 'retirar' : fis ? 'implantado e aprovado pelo fiscal' : impl ? 'implantado' : nao ? 'não executado / reprovado' : 'a implantar';
  return { impl: impl || fis, nao, ret, cor, tx, meta };
}
async function mapaPainel(el, obras, op = {}) {
  const resumo = !!op.resumo;
  const Lf = await carregarLeaflet();
  if (MAPA) { try { MAPA.stop(); MAPA.off(); MAPA.remove() } catch (e) { } MAPA = null }
  const P = prefMapa(); if (resumo) P.on = { mun: 1, proj: 1, desl: 1, mt: 1, bt: 1, pst: 1, ch: 1, tr: 1, gps: 0 };   // o Painel mostra sempre tudo (as camadas desligadas na página Mapa valem só lá)
  const salvar = () => { if (!resumo) lsSet('fisc.mapa', P) }; const copel = true;   // rede de 1 km liberada também para a empreiteira (o servidor só entrega a das obras dela)
  if (!resumo) el.style.height = Math.max(460, innerHeight - 190) + 'px';
  const m = MAPA = Lf.map(el, { preferCanvas: true, zoomControl: false, attributionControl: true, zoomSnap: .5, minZoom: 6, maxZoom: 19 });   // sem limite o zoom ia a 30 e a rede sumia
  Lf.control.zoom({ position: 'bottomright' }).addTo(m);
  Lf.control.scale({ imperial: false, position: 'bottomleft' }).addTo(m);
  const cv = Lf.canvas({ padding: .5 });
  // fundo: ruas (OSM), satélite (Esri) ou nenhum (papel quadriculado). Se a rede bloquear, avisa e segue sem fundo.
  const tiles = {
    ruas: Lf.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 20, maxNativeZoom: 19, attribution: '© OpenStreetMap' }),
    sat: Lf.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 20, maxNativeZoom: 17, attribution: 'Esri World Imagery' })   // no interior do PR a Esri só tem foto até o 17; acima disso ela devolve "Map data not yet available": amplia a do 17
  };
  let falhas = 0; Object.values(tiles).forEach(t => t.on('tileerror', () => { if (++falhas === 6) { $('#mapinfo') && ($('#mapinfo').textContent = 'Fundo do mapa bloqueado nesta rede: usando o papel quadriculado.'); P.fundo = 'nada'; aplicarFundo() } }));
  const aplicarFundo = () => { Object.entries(tiles).forEach(([k, t]) => k === P.fundo ? t.addTo(m) : m.removeLayer(t)); el.classList.toggle('papel', P.fundo === 'nada'); el.classList.toggle('escuro', P.fundo === 'sat'); if (munLinhas && munLinhas.length) { const [ci, co] = corMun(); munLinhas.forEach(l => l.setStyle({ color: l.options.sai ? co : ci })) } $$('#mfundo button').forEach(b => b.classList.toggle('on', b.dataset.f === P.fundo)) };
  // camadas (uma por tipo; a rede de cada obra entra nelas quando carrega)
  const G = {}; ['obras', 'mun', 'munlbl', 'proj', 'desl', 'mt', 'bt', 'pst', 'ch', 'tr', 'gps'].forEach(k => G[k] = Lf.layerGroup());
  // limites dos municípios (IBGE): por baixo de tudo, sem clique; nomes a partir do zoom 9
  m.createPane('munPane').style.zIndex = 350; m.getPane('munPane').style.pointerEvents = 'none';
  const cvMun = Lf.canvas({ pane: 'munPane', padding: .5 }), munLinhas = [];
  const corMun = () => P.fundo === 'sat' ? ['#f1f5f9', '#ffffff'] : ['#8b95a3', '#475569'];
  carregarMunicipios().then(M => {
    if (!M || MAPA !== m) return;
    const [ci, co] = corMun();
    M.l.forEach(l => munLinhas.push(Lf.polyline(l, { renderer: cvMun, pane: 'munPane', interactive: false, color: ci, weight: 1.2, opacity: .85, dashArray: '5 4' }).addTo(G.mun)));
    M.o.forEach(l => munLinhas.push(Lf.polyline(l, { renderer: cvMun, pane: 'munPane', interactive: false, color: co, weight: 2.4, opacity: .9, sai: 1 }).addTo(G.mun)));
    M.p.forEach(([la, lo, n]) => Lf.marker([la, lo], { pane: 'munPane', interactive: false, keyboard: false, icon: Lf.divIcon({ className: 'munlbl', html: `<span>${esc(n)}</span>`, iconSize: null, iconAnchor: [0, 0] }) }).addTo(G.munlbl));
    aplicarCamadas();
  });
  G.obras.addTo(m);
  const visivel = k => P.on[k] && (k !== 'pst' || m.getZoom() >= 16) && (k !== 'bt' || m.getZoom() >= 15);   // BT só de perto (na cidade vira um borrão)
  const munOn = () => { P.on.mun ? G.mun.addTo(m) : m.removeLayer(G.mun); P.on.mun && m.getZoom() >= 9 ? G.munlbl.addTo(m) : m.removeLayer(G.munlbl) };
  const aplicarCamadas = () => { CAMADAS.forEach(([k]) => k === 'mun' ? munOn() : visivel(k) ? G[k].addTo(m) : m.removeLayer(G[k])); el.classList.toggle('semrot', m.getZoom() < 16); el.classList.toggle('rua', m.getZoom() >= 16); el.classList.toggle('longe', m.getZoom() < 14.5); $$('#mchips button').forEach(b => b.classList.toggle('on', !!P.on[b.dataset.k])) };
  // controles por cima do mapa
  const ctl = Lf.control({ position: 'topright' });
  ctl.onAdd = () => { const d = Lf.DomUtil.create('div', 'mctl'); d.innerHTML = `<div id="mfundo" class="seg">${FUNDOS.map(([k, t]) => `<button type="button" data-f="${k}">${t}</button>`).join('')}</div>`; Lf.DomEvent.disableClickPropagation(d); return d };
  if (!resumo && !$('#mfundo')) ctl.addTo(m);
  if ($('#mfundo')) $('#mfundo').innerHTML = FUNDOS.map(([k, t]) => `<button type="button" data-f="${k}">${t}</button>`).join('');
  if ($('#mchips')) $('#mchips').innerHTML = CAMADAS.filter(([k]) => copel || ['mun', 'proj', 'gps'].includes(k)).map(([k, t]) => `<button type="button" class="mchip ${k}" data-k="${k}"><i></i>${t}</button>`).join('');
  $$('#mchips button').forEach(b => b.onclick = () => { P.on[b.dataset.k] = P.on[b.dataset.k] ? 0 : 1; salvar(); aplicarCamadas() });
  $$('#mfundo button').forEach(b => b.onclick = () => { P.fundo = b.dataset.f; falhas = 0; salvar(); aplicarFundo() });
  aplicarFundo();
  // ---------- obras ----------
  const lista = obras.map(o => ({ o, p: posObra(o), I: S.idx[o.id] })).filter(x => x.p || (x.o.projGeo && x.o.projGeo.postes));
  const limites = x => { const L = (x.o.projGeo && x.o.projGeo.postes || []).map(p => [p[1], p[2]]); if (x.p) L.push([x.p.lat, x.p.lon]); return L };
  const marcas = {};
  for (const x of lista) {
    const { o, I } = x; const L = limites(x); if (!L.length) continue;
    // etiqueta da obra ACIMA do projeto (não cobre os postes)
    const c = L.length > 1 ? [Math.max(...L.map(p => p[0])), L.reduce((a, p) => a + p[1], 0) / L.length] : L[0];
    const st = I.pct >= 1 ? 'ok' : I.exec > 0 ? 'and' : 'ini';
    const ic = Lf.divIcon({ className: 'obpill', html: `<span class="pill pin ${st}"><i></i><b>${esc(o.projeto)}</b><em>${fmt1(I.pct * 100)}%</em></span>`, iconSize: null, iconAnchor: [0, 0] });
    marcas[o.id] = Lf.marker(c, { icon: ic, zIndexOffset: 1000, riseOnHover: true }).addTo(G.obras).on('click', () => resumo ? go('obra-' + o.id) : selecionar(o.id));
    // projeto encaixado: vãos (casca branca + linha) e postes numerados
    const PG = o.projGeo;
    if (PG && PG.postes && PG.postes.length) {
      const pos = {}; PG.postes.forEach(([n, la, lo]) => pos[n] = [la, lo]);
      const VP = vaosObra(o).map(v => [v.a, v.b]).filter(([a, b]) => pos[a] && pos[b]), IV = (S.idx[o.id] || {}).vaos || {};
      (VP.length ? VP : vaosProjeto(PG.postes)).forEach(([a, b]) => {
        if (!pos[a] || !pos[b]) return; const lv = IV['V:' + a + '-' + b], ok = lv ? lv.tipo === 'cabo' : (sitPosteMapa(o, a).impl && sitPosteMapa(o, b).impl && !Object.keys(IV).length);
        Lf.polyline([pos[a], pos[b]], { renderer: cv, color: '#fff', weight: 8, opacity: .9, interactive: false }).addTo(G.proj);
        Lf.polyline([pos[a], pos[b]], { renderer: cv, color: ok ? '#16a34a' : '#f97316', weight: 4, dashArray: ok ? null : '8 7', lineCap: 'round' }).addTo(G.proj)
          .bindTooltip(`Vão ${a}–${b} · ${ok ? 'cabo lançado' : 'a lançar'}`, { sticky: true });
      });
      PG.postes.forEach(([n, la, lo]) => {
        const s = sitPosteMapa(o, n), cheio = s.impl || s.nao || s.ret;
        const mk = Lf.circleMarker([la, lo], { renderer: cv, radius: 7.5, color: cheio ? '#fff' : s.cor, weight: 2.6, fillColor: cheio ? s.cor : '#fff', fillOpacity: 1 }).addTo(G.proj);
        mk.bindTooltip(String(n), { permanent: true, direction: 'right', offset: [8, 0], className: 'ptlbl', opacity: 1 });
        mk.bindPopup(`<b>Poste ${n}</b> · obra ${esc(o.projeto)}<br>${s.tx}${s.meta.nota ? '<br><span class="muted">' + esc(s.meta.nota) + '</span>' : ''}${s.meta.mod ? '<br><span style="color:#7e22ce">Modificado: ' + esc(s.meta.mod) + '</span>' : ''}`);
      });
      (PG.sup || []).forEach(([n, la, lo]) => Lf.circleMarker([la, lo], { renderer: cv, radius: 6, color: '#94a3b8', weight: 2, dashArray: '3 3', fillColor: '#fff', fillOpacity: .6 }).addTo(G.proj)
        .bindTooltip(`Poste ${esc(n)} suprimido (modificação aprovada)`));
    }
    // GPS dos registros de campo
    I.postes.forEach((st, key) => {
      const ex = (st.hist || []).filter(r => EXEC.has(r.tipo) && !r.invalido && r.gps && r.gps.lat != null && r.gps.lat !== '');
      if (!ex.length) return; const g = ex[ex.length - 1].gps; const sp = statusPoste(o, key);
      const c2 = sp.includes('rep') ? COR_POSTE.rep : sp.includes('fis') ? COR_POSTE.fis : COR_POSTE[sp.split(' ')[0]] || '#64748b';
      Lf.circleMarker([+g.lat, +g.lon], { renderer: cv, radius: 5, color: '#111827', weight: 1, fillColor: c2, fillOpacity: 1 }).addTo(G.gps)
        .bindPopup(`<b>${esc(rotuloPoste(o, key))}</b> · GPS de campo<br>${esc(TIPO_TX[st.last.tipo] || st.last.tipo)} · ±${g.precisao || '?'} m`);
    });
  }
  // ---------- rede de 1 km (carrega por obra: ao selecionar ou ao aproximar) ----------
  const carregadas = new Set(), info = t => { if ($('#mapinfo')) $('#mapinfo').textContent = t; else if (resumo) { let b = el.querySelector('.minfo'); if (!b) { b = document.createElement('div'); b.className = 'minfo'; el.appendChild(b) } b.textContent = t; b.style.display = t && !/^Carregando/.test(t) ? '' : 'none' } };
  const desenhaRede = async o => {
    if (carregadas.has(o.id) || !copel || !o.rede) return; carregadas.add(o.id);
    let R; try { info('Carregando a rede da obra ' + o.projeto + '…'); R = await redeDaObra(o) } catch (e) { carregadas.delete(o.id); info('Rede da obra ' + o.projeto + ': ' + msgServidor(e)); return }
    const desl = new Set(o.chave && o.chave.desl || []), alvo = o.chave && o.chave.chave ? norm(o.chave.chave).replace(/\s/g, '') : '';
    (R.t || []).forEach(([alim, tr, bloco, geo]) => {
      if (desl.has(bloco)) Lf.polyline(geo, { renderer: cv, color: '#ef4444', weight: 12, opacity: .22, lineCap: 'round', interactive: false }).addTo(G.desl);
      Lf.polyline(geo, { renderer: cv, color: '#fff', weight: tr === 'T' ? 6 : 4.5, opacity: .85, interactive: false }).addTo(G.mt);
      Lf.polyline(geo, { renderer: cv, color: desl.has(bloco) ? '#b91c1c' : '#334155', weight: tr === 'T' ? 3.2 : 2, opacity: .95, lineCap: 'round', lineJoin: 'round' }).addTo(G.mt)
        .bindTooltip(`MT · alimentador ${esc(alim)} · ${tr === 'T' ? 'tronco' : 'ramal'}${desl.has(bloco) ? ' · desliga com a chave da obra' : ''}`, { sticky: true });
    });
    // BT: fina; tipo_rede_tsec A = aérea, S = subterrânea (U também aparece no GEO, sempre com duto: tratada como subterrânea)
    (R.b || []).forEach(([tp, bit, geo]) => Lf.polyline(geo, { renderer: cv, color: '#0e7490', weight: 1.6, opacity: .9, dashArray: tp === 'S' || tp === 'U' ? '4 3' : null, lineCap: 'round' }).addTo(G.bt)
      .bindTooltip(`BT · ${tp === 'S' ? 'subterrânea' : tp === 'U' ? 'subterrânea (cód. U, em duto)' : tp === 'A' ? 'aérea' : 'rede ' + esc(tp || '?')}${bit ? ' · ' + esc(bit) : ''}`, { sticky: true }));
    (R.p || []).forEach(([la, lo, cod, tp]) => Lf.circleMarker([la, lo], { renderer: cv, radius: 2.2, color: '#a8b3c2', weight: 1, fillColor: '#fff', fillOpacity: 1 }).addTo(G.pst).bindTooltip('Poste existente ' + esc(cod)));
    (R.x || []).forEach(([la, lo, num, kva]) => Lf.marker([la, lo], { icon: Lf.divIcon({ className: 'trmk', html: SIMB.trafo(), iconSize: [18, 18], iconAnchor: [9, 9] }) }).addTo(G.tr).bindTooltip(`Trafo ${esc(num)}${kva ? ' · ' + fmt1(kva) + ' kVA' : ''}`));
    (R.c || []).forEach(([la, lo, nome, pos, end, alim]) => {
      const dest = alvo && norm(nome).replace(/\s/g, '') === alvo, sv = pos === 'A' ? SIMB.chNA(dest ? 22 : 16) : SIMB.chNF(dest ? 22 : 16);
      Lf.marker([la, lo], { zIndexOffset: dest ? 900 : 300, icon: Lf.divIcon({ className: 'chmk' + (dest ? ' alvo' : ''), html: `<span class="sv">${sv}</span>${dest ? `<b>${esc(nome)}</b>` : ''}`, iconSize: null, iconAnchor: dest ? [11, 11] : [8, 8] }) }).addTo(G.ch)
        .bindPopup(`<b>Chave ${esc(nome)}</b><br>${pos === 'A' ? 'normalmente aberta (NA) · ponto de anel' : 'normalmente fechada (NF)'}${end ? '<br>' + esc(end) : ''}${alim ? '<br>alimentador ' + esc(alim) : ''}${dest ? `<br><b>desliga o trecho da obra ${esc(o.projeto)}</b>` : ''}`);
    });
    info(''); aplicarCamadas();
  };
  // ---------- lista lateral ----------
  let sel = null, filtro = '';
  const linha = x => { const { o, I } = x; const st = I.pct >= 1 ? 'ok' : I.exec > 0 ? 'and' : 'ini';
    return `<button type="button" class="mrow ${sel === o.id ? 'sel' : ''}" data-o="${esc(o.id)}"><span class="dot ${st}"></span><span class="mt1"><b>${esc(o.projeto)}</b> <span class="muted">${esc(o.empreiteira || '')}</span><br><span class="small muted">${esc(o.municipio || '')}${o.chave && o.chave.chave ? ' · ' + esc(o.chave.chave) : ''}</span></span><span class="mpct"><b>${fmt1(I.pct * 100)}%</b><span class="bar"><i style="width:${Math.round(I.pct * 100)}%"></i></span></span></button>` };
  const det = o => { const I = S.idx[o.id], c = o.chave || {}, R = REDE_CACHE[o.id];
    const nDesl = R && c.desl ? (R.t || []).filter(t => c.desl.includes(t[2])).length : null;
    return `<div class="mdet"><div style="display:flex;justify-content:space-between;gap:8px"><b style="font-size:16px">${esc(o.projeto)}</b><a class="small" href="#obra-${esc(o.id)}">abrir a obra →</a></div>
      <div class="small muted">${esc(o.empreiteira || '')}${o.municipio ? ' · ' + esc(o.municipio) : ''}</div>
      <div class="mk3"><div><b>${fmt(I.exec)}/${fmt(I.tot)}</b><span>postes</span></div><div><b>${fmt(I.fis)}</b><span>aprovados</span></div><div><b>${fmt(o.us)}</b><span>US</span></div></div>
      ${c.chave ? `<div class="small"><span class="sv">${SIMB.chNF(14)}</span> Chave que desliga: <b>${esc(c.chave)}</b> · ${c.radial ? 'radial' : 'anel: ' + (c.anel || []).map(a => esc(a.chave)).join(', ')}${nDesl != null ? ` · ${nDesl} trecho(s) MT desligado(s) no raio de 1 km` : ''}</div>` : copel ? '<div class="small muted">Chave ainda não calculada.</div>' : ''}
      ${o.projGeo && o.projGeo.postes ? '' : '<div class="small muted">Projeto ainda não encaixado no mapa.</div>'}</div>` };
  const renderLista = () => {
    if (!$('#mlist')) return;
    const f = norm(filtro), L = lista.filter(x => !f || norm(`${x.o.projeto} ${x.o.empreiteira} ${x.o.municipio}`).includes(f));
    $('#mlist').innerHTML = `<input class="i msearch" id="mbusca" placeholder="Buscar projeto, empreiteira, município" value="${esc(filtro)}">${sel ? det(getObra(sel)) : ''}<div class="mrows">${L.map(linha).join('') || '<div class="small muted" style="padding:10px">Nenhuma obra com localização.</div>'}</div>
      ${obras.length - lista.length ? `<div class="small muted" style="padding:8px 4px">${obras.length - lista.length} obra(s) ainda sem localização.</div>` : ''}`;
    const b = $('#mbusca'); b.oninput = () => { filtro = b.value; const pos = b.selectionStart; renderLista(); const nb = $('#mbusca'); nb.focus(); nb.setSelectionRange(pos, pos) };
    $$('#mlist [data-o]').forEach(r => r.onclick = () => selecionar(r.dataset.o));
  };
  const selecionar = async id => {
    sel = id; const x = lista.find(y => y.o.id === id); if (!x) return;
    $$('.obpill .pill').forEach(p => p.classList.remove('sel')); const mk = marcas[id]; mk && mk.getElement() && mk.getElement().querySelector('.pill').classList.add('sel');
    const L = limites(x); m.flyToBounds(L.length > 1 ? L : [L[0], L[0]], { padding: [70, 70], maxZoom: 17, duration: .8 });
    renderLista(); await desenhaRede(x.o); renderLista();
  };
  renderLista();
  // ---------- enquadramento e zoom ----------
  const tudo = lista.flatMap(limites);
  if (tudo.length) m.fitBounds(tudo, { padding: [50, 50], maxZoom: resumo ? 16 : 15 }); else m.setView([-24.7, -51.4], 7);
  // botão para voltar ao enquadramento de todas as obras (o mapa pode ser movido à vontade)
  const enq = () => tudo.length && m.fitBounds(tudo, { padding: [50, 50], maxZoom: resumo ? 16 : 15 });
  const cen = Lf.control({ position: 'bottomright' });
  cen.onAdd = () => { const b = Lf.DomUtil.create('button', 'mcen'); b.type = 'button'; b.title = 'Ver todas as obras'; b.innerHTML = '⤢'; Lf.DomEvent.disableClickPropagation(b); b.onclick = enq; return b };
  cen.addTo(m);
  if (resumo) { const ro = new ResizeObserver(() => { if (MAPA !== m || !el.isConnected) { ro.disconnect(); return } m.invalidateSize(); tudo.length && m.fitBounds(tudo, { padding: [50, 50], maxZoom: 16, animate: false }) }); ro.observe(el) }
  const verRede = () => { if (MAPA !== m) return; aplicarCamadas(); if (m.getZoom() < 14) return; const b = m.getBounds().pad(.3); lista.forEach(x => { const L = limites(x); if (L.some(p => b.contains(p))) desenhaRede(x.o) }) };
  m.on('zoomend moveend', verRede); verRede();
  if (resumo) lista.slice(0, 12).forEach(x => desenhaRede(x.o));   // no Painel a rede de cada obra já aparece, como contexto
  // ---------- legenda ----------
  $('#mapleg').innerHTML = `<span class="lg"><i class="pi ini"></i>obra sem início</span><span class="lg"><i class="pi and"></i>em execução</span><span class="lg"><i class="pi ok"></i>executada</span>
    <span class="sep"></span><span class="lg"><i style="background:#fff;border:2.5px solid #f97316"></i>poste a implantar</span><span class="lg"><i style="background:#16a34a"></i>implantado</span><span class="lg"><i style="background:#2563eb"></i>aprovado</span><span class="lg"><i style="background:#dc2626"></i>não executado</span>
    <span class="lg"><i class="mun"></i>limite de município</span>${copel ? `<span class="sep"></span><span class="lg"><i class="ln"></i>rede MT</span><span class="lg"><i class="ln bt"></i>rede BT</span><span class="lg"><i class="ln dl"></i>desliga com a chave</span><span class="lg">${SIMB.chNF(14)} chave NF</span><span class="lg">${SIMB.chNA(14)} chave NA</span><span class="lg">${SIMB.trafo(16)} trafo</span>` : ''}`;
}
function desenharMapa(el,obras){
  const M=PRMAP;const [x0,x1,y0,y1]=M.b;
  const P=(lat,lon)=>[(lon-x0)*M.k*M.sc,(y1-lat)*M.sc];
  const pts=obras.map(o=>({o,p:posObra(o)})).filter(x=>x.p);
  let vb=[0,0,M.W,M.H];
  if(S.mapZoom==='obras'&&pts.length){
    const xy=pts.map(x=>P(x.p.lat,x.p.lon));
    let a=Math.min(...xy.map(v=>v[0])),b=Math.max(...xy.map(v=>v[0])),c=Math.min(...xy.map(v=>v[1])),d=Math.max(...xy.map(v=>v[1]));
    const w=Math.max(b-a,170),h=Math.max(d-c,110);const cx=(a+b)/2,cy=(c+d)/2;const W=w*1.6,H=Math.max(h*1.6,W*M.H/M.W);const W2=H*M.W/M.H;
    vb=[cx-W2/2,cy-H/2,W2,H];
  }
  const sc=vb[2]/M.W;
  const maxUS=Math.max(1,...pts.map(x=>x.o.us||0));
  const circ=pts.map(({o,p})=>{const [x,y]=P(p.lat,p.lon);const I=S.idx[o.id];const r=(5+9*Math.sqrt((o.us||0)/maxUS))*sc;
    const c=I.pct>=1?'var(--ok)':I.exec>0?'var(--or)':'var(--pend)';
    return `<circle class="pt" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}" fill="${c}" style="stroke-width:${1.5*sc}" data-o="${esc(o.id)}" data-t="${esc(o.projeto+' · '+(o.empreiteira||'')+' · '+fmt(o.us)+' US · '+fmt1(I.pct*100)+'%')}"/>`}).join('');
  // nomes dos municípios das obras
  const muns=[...new Set(obras.map(o=>o.municipio).filter(Boolean))];
  const lbl=muns.map(n=>{const c=M.c.find(z=>z[0]===n);if(!c)return '';const [x,y]=P(c[1],c[2]);return `<text x="${x}" y="${y-12*sc}" text-anchor="middle" font-size="${11*sc}" fill="#5d6676" font-weight="600">${esc(n)}</text>`}).join('');
  const sem=obras.length-pts.length;
  el.innerHTML=`<svg viewBox="${vb.join(' ')}"><path class="mun" d="${M.mun}" style="stroke-width:${.5*sc}"/><path class="st" d="${M.st}" style="stroke-width:${1.2*sc}"/>${lbl}${circ}</svg>
   <div class="mapctl"><button class="btn sm ${S.mapZoom==='obras'?'dk':'ghost'}" data-z="obras">Obras</button><button class="btn sm ${S.mapZoom==='pr'?'dk':'ghost'}" data-z="pr">Paraná</button></div>
   ${sem?`<div class="small muted" style="margin-top:6px">${sem} obra(s) sem localização (sem município, coordenada ou foto com GPS).</div>`:''}`;
  $$('[data-z]',el).forEach(b=>b.onclick=()=>{S.mapZoom=b.dataset.z;desenharMapa(el,obras)});
  let tip=null;
  $$('circle.pt',el).forEach(c=>{c.onclick=()=>go('obra-'+c.dataset.o);
    c.onmouseenter=()=>{tip=document.createElement('div');tip.className='maptip';tip.textContent=c.dataset.t;el.appendChild(tip);const r=c.getBoundingClientRect(),q=el.getBoundingClientRect();tip.style.left=(r.left+r.width/2-q.left)+'px';tip.style.top=(r.top-q.top)+'px'};
    c.onmouseleave=()=>{tip&&tip.remove()}});
}
function desenharGrafico(el,obras){
  const N=21;const dias=[];const d0=new Date(hoje()+'T12:00:00');
  for(let i=N-1;i>=0;i--){const d=new Date(d0-i*864e5);dias.push(d.toISOString().slice(0,10))}
  const v=dias.map(d=>obras.reduce((s,o)=>s+(S.idx[o.id].porDia[d]||0),0));
  const mx=Math.max(4,...v);const W=520,H=170,pl=26,pb=22,bw=(W-pl)/N;
  let acc=0;const tot=obras.reduce((s,o)=>s+S.idx[o.id].tot,0);
  el.innerHTML=`<svg viewBox="0 0 ${W} ${H}">
   ${[0,.5,1].map(f=>`<line x1="${pl}" x2="${W}" y1="${(H-pb)-(H-pb-8)*f}" y2="${(H-pb)-(H-pb-8)*f}" stroke="#e7eaf0"/><text x="${pl-5}" y="${(H-pb)-(H-pb-8)*f+4}" font-size="10" text-anchor="end" fill="#8b95a5">${Math.round(mx*f)}</text>`).join('')}
   ${v.map((x,i)=>{const h=(H-pb-8)*x/mx;return `<rect x="${pl+i*bw+2}" y="${H-pb-h}" width="${bw-4}" height="${h}" rx="2" fill="${dias[i]===hoje()?'var(--or)':'#1c2738'}"><title>${dBR(dias[i])}: ${x} poste(s)</title></rect>${x?`<text x="${pl+i*bw+bw/2}" y="${H-pb-h-3}" font-size="9.5" text-anchor="middle" fill="#14181f" font-weight="700">${x}</text>`:''}`}).join('')}
   ${dias.map((d,i)=>i%3===0||i===N-1?`<text x="${pl+i*bw+bw/2}" y="${H-6}" font-size="9.5" text-anchor="middle" fill="#8b95a5">${d.slice(8,10)}/${d.slice(5,7)}</text>`:'').join('')}
  </svg><div class="small muted">Últimos ${N} dias · data de execução informada em campo · ${v.reduce((a,b)=>a+b,0)} postes no período${tot?` (de ${tot} empenhados)`:''}</div>`;
}

/* ---------- lista de obras ---------- */
let FILT = { q: '', emp: '', st: 'ativa', fis: null };
const meusNomes = () => S.sess.filter(s => s.papel !== 'empreiteira').map(s => normNome(s.responsavel)).filter(Boolean);
function vObras(app) {
  const base = obrasVisiveis();
  const emps = [...new Set(base.map(o => o.empreiteira).filter(Boolean))].sort();
  const fiss = [...new Set(base.map(o => o.fiscal).filter(Boolean))].sort();
  // fiscal abre já em "Só as minhas" (troca para outro fiscal em férias etc.); a escolha fica guardada
  if (FILT.fis == null) FILT.fis = lsGet('fisc.filtroFiscal', S.sess.some(s => s.papel === 'fiscal') && meusNomes().length ? '@meus' : '');
  app.innerHTML = `<div class="card"><div class="toolbar"><h2 style="margin:0 12px 0 0">Obras</h2>
    <input class="i" id="fq" placeholder="Buscar projeto, cliente, município…" value="${esc(FILT.q)}" style="min-width:240px">
    ${filtroDivHtml()}
    ${souCopel() ? `<select class="i" id="fe"><option value="">Todas as empreiteiras</option>${emps.map(e => `<option ${FILT.emp === e ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select>` : ''}
    ${souCopel() ? `<select class="i" id="ffis" style="width:auto"><option value="">Todos os fiscais</option>${meusNomes().length ? `<option value="@meus" ${FILT.fis === '@meus' ? 'selected' : ''}>Só as minhas</option>` : ''}${fiss.map(f => `<option ${FILT.fis === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}<option value="@sem" ${FILT.fis === '@sem' ? 'selected' : ''}>Sem fiscal definido</option></select>` : ''}
    <a class="btn ghost sm" href="#historico" style="text-decoration:none">Ver concluídas (histórico)</a>
    <span style="flex:1"></span>${souGestor() ? `<a class="btn pri" href="#nova" style="text-decoration:none">+ Empenhar obra</a>` : ''}</div><div id="tb"></div></div>`;
  ligarFiltroDiv();
  const draw = () => {
    const q = FILT.q.toLowerCase();
    const meus = meusNomes(), okFis = o => !FILT.fis || (FILT.fis === '@meus' ? meus.includes(normNome(o.fiscal)) : FILT.fis === '@sem' ? !o.fiscal : o.fiscal === FILT.fis);
    const L = base.filter(o => okFis(o) && (!FILT.emp || o.empreiteira === FILT.emp) && (!FILT.st || (FILT.st === 'ativa' ? (o.status !== 'concluida' && o.status !== 'cancelada') : o.status === FILT.st)) && (!q || [o.projeto, o.pep, o.cliente, o.descricao, o.municipio, o.local, o.aes].join(' ').toLowerCase().includes(q)))
      .sort((a, b) => (b.criadoEm || '').localeCompare(a.criadoEm || ''));
    $('#tb').innerHTML = L.length ? `<div style="overflow:auto"><table><thead><tr><th>Projeto</th><th>Obra / cliente</th>${S.sess.length > 1 ? '<th>Divisão</th>' : ''}<th>Município</th><th>Empreiteira</th>${souCopel() ? '<th>Fiscal</th>' : ''}<th class="n">US</th><th>Etapa</th><th class="n">Postes</th><th style="width:150px">Avanço</th><th class="n">Medido</th><th>Prazo</th><th>Último registro</th></tr></thead><tbody>${L.map(o => {
      const I = S.idx[o.id]; const d = diasAte(o.prazo);
      return `<tr class="cl" data-o="${esc(o.id)}"><td><b>${esc(o.projeto)}</b>${o.pep ? `<div class="small muted">PEP ${esc(o.pep)}</div>` : ''}</td><td>${esc(o.descricao || '')}<div class="small muted">${esc(o.cliente || '')}</div></td>${S.sess.length > 1 ? `<td>${esc((sessObra(o) || {}).div || '')}</td>` : ''}<td>${esc(o.municipio || '—')}</td><td>${esc(o.empreiteira || '—')}</td>${souCopel() ? `<td>${o.fiscal ? esc(o.fiscal) : '<span class="muted">—</span>'}</td>` : ''}<td class="n">${fmt(o.us)}</td><td>${etapaChip(I)}</td><td class="n">${I.exec}/${I.tot}</td>
      <td><div style="display:flex;gap:8px;align-items:center"><div class="bar" style="flex:1"><i class="b-ok" style="width:${I.ok / (I.tot || 1) * 100}%"></i><i class="b-alt" style="width:${I.alt / (I.tot || 1) * 100}%"></i><i class="b-bad" style="width:${I.bad / (I.tot || 1) * 100}%"></i></div><span class="pct">${fmt1(I.pct * 100)}%</span></div></td><td class="n"><b>${fmt1(I.pctFis * 100)}%</b><div class="small muted">${fmt(I.usMed)} US</div></td>
      <td>${dBR(o.prazo)}${d != null && I.pct < 1 && o.status !== 'concluida' ? (d < 0 ? ` <span class="chip bad">${-d} d atrasada</span>` : d <= 10 ? ` <span class="chip alt">${d} d</span>` : '') : ''}</td><td>${I.ultimo ? dtBR(I.ultimo) : '<span class="muted">—</span>'}</td></tr>`
    }).join('')}</tbody></table></div>`
      : `<div class="empty">${base.length ? 'Nenhuma obra com esses filtros.' : 'Nenhuma obra cadastrada ainda.'}${souGestor() && !base.length ? ' <a href="#nova">Empenhar a primeira obra</a>.' : ''}</div>`;
    $$('[data-o]', app).forEach(el => el.onclick = () => go('obra-' + el.dataset.o));
  };
  $('#fq').oninput = e => { FILT.q = e.target.value; draw() }; $('#fe') && ($('#fe').onchange = e => { FILT.emp = e.target.value; draw() });
  $('#ffis') && ($('#ffis').onchange = e => { FILT.fis = e.target.value; lsSet('fisc.filtroFiscal', FILT.fis); draw() });
  draw();
}

/* ================= visualizador da planta ================= */
function Viewer(host,{img,imgAlt,iw,ih,getMarkers,onMarker,onPlace,editable,onMove,fitMarkers,getLines,onLine}){
  host.classList.add('viewer');
  host.innerHTML=`<div class="stage"><img alt="planta"><svg class="lns" xmlns="http://www.w3.org/2000/svg"></svg><div class="mks"></div></div><div class="zbtns"><button data-z="+">+</button><button data-z="-">−</button><button data-z="f">⤢</button></div>`;
  const stage=$('.stage',host),im=$('img',stage),mks=$('.mks',stage),lns=$('.lns',stage);lns.setAttribute('width',iw);lns.setAttribute('height',ih);lns.setAttribute('viewBox',`0 0 ${iw} ${ih}`);
  im.onerror=()=>{if(imgAlt&&im.src!==imgAlt)im.src=imgAlt};im.src=img;im.width=iw;im.height=ih;stage.style.width=iw+'px';stage.style.height=ih+'px';
  let z=1,tx=0,ty=0,minZ=.05;const ptrs=new Map();let pinch=null,drag=null,moved=0,placing=false,mdrag=null;
  const apply=()=>{stage.style.transform=`translate(${tx}px,${ty}px) scale(${z})`;stage.style.setProperty('--inv',1/z)};
  function fit(){const r=host.getBoundingClientRect();if(!r.width)return;let bx=0,by=0,bw=1,bh=1;
    const M=fitMarkers?getMarkers():[];
    if(M.length){let a=Math.min(...M.map(m=>m.x)),b=Math.max(...M.map(m=>m.x)),c=Math.min(...M.map(m=>m.y)),d=Math.max(...M.map(m=>m.y));
      const cx=(a+b)/2,cy=(c+d)/2;bw=Math.max((b-a)*1.3,.22);bh=Math.max((d-c)*1.3,.22*iw/ih);bx=cx-bw/2;by=cy-bh/2}
    const zf=Math.min(r.width/iw,r.height/ih);z=Math.min(r.width/(bw*iw),r.height/(bh*ih))*.96;z=Math.max(z,zf*.98);minZ=zf*.6;
    tx=r.width/2-(bx+bw/2)*iw*z;ty=r.height/2-(by+bh/2)*ih*z;apply()}
  function zoomAt(f,cx,cy){const nz=Math.max(minZ,Math.min(z*f,8));tx=cx-(cx-tx)*nz/z;ty=cy-(cy-ty)*nz/z;z=nz;apply()}
  function focus(x,y,zz){const r=host.getBoundingClientRect();z=Math.max(z,zz||z);tx=r.width/2-x*iw*z;ty=r.height/2-y*ih*z;apply()}
  const toImg=(cx,cy)=>{const r=host.getBoundingClientRect();return {x:((cx-r.left)-tx)/z/iw,y:((cy-r.top)-ty)/z/ih}};
  function draw(){
    mks.innerHTML='';lns.innerHTML='';
    for(const l of (getLines?getLines():[])){
      const g=document.createElementNS('http://www.w3.org/2000/svg','g');g.setAttribute('class','ln '+(l.cls||''));g.dataset.k=l.key;
      g.innerHTML=`<line x1="${l.x1*iw}" y1="${l.y1*ih}" x2="${l.x2*iw}" y2="${l.y2*ih}" class="hit"/><line x1="${l.x1*iw}" y1="${l.y1*ih}" x2="${l.x2*iw}" y2="${l.y2*ih}" class="vis"/>`;
      g.addEventListener('pointerdown',e=>e.stopPropagation());
      g.addEventListener('click',e=>{e.stopPropagation();onLine&&onLine(l.key)});
      lns.appendChild(g);
    }
    for(const m of getMarkers()){
      const d=document.createElement('div');d.className='mk '+(m.cls||'');d.textContent=m.label;d.style.left=(m.x*iw)+'px';d.style.top=(m.y*ih)+'px';d.dataset.k=m.key;
      d.addEventListener('pointerdown',e=>{ e.stopPropagation(); if(editable){mdrag={k:m.key,el:d,sx:e.clientX,sy:e.clientY,mv:0};d.setPointerCapture(e.pointerId)} });
      d.addEventListener('pointermove',e=>{ if(mdrag&&mdrag.el===d){mdrag.mv+=Math.abs(e.movementX)+Math.abs(e.movementY);if(mdrag.mv>4){const p=toImg(e.clientX,e.clientY);d.style.left=(p.x*iw)+'px';d.style.top=(p.y*ih)+'px';mdrag.p=p}} });
      d.addEventListener('pointerup',e=>{ if(mdrag&&mdrag.el===d){const md=mdrag;mdrag=null;if(md.mv>4&&md.p){onMove&&onMove(md.k,md.p)}else onMarker&&onMarker(m.key)} });
      d.addEventListener('click',e=>{ e.stopPropagation(); if(!editable) onMarker&&onMarker(m.key) });
      mks.appendChild(d);
    }
  }
  host.addEventListener('pointerdown',e=>{if(e.target.closest('.zbtns')||e.target.closest('.mk'))return;host.setPointerCapture(e.pointerId);ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});moved=0;
    if(ptrs.size===2){const [a,b]=[...ptrs.values()];pinch={d:Math.hypot(a.x-b.x,a.y-b.y),z,tx,ty,cx:(a.x+b.x)/2,cy:(a.y+b.y)/2}}else drag={x:e.clientX,y:e.clientY,tx,ty}});
  host.addEventListener('pointermove',e=>{if(!ptrs.has(e.pointerId))return;ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});const r=host.getBoundingClientRect();
    if(ptrs.size===2&&pinch){const [a,b]=[...ptrs.values()];const d=Math.hypot(a.x-b.x,a.y-b.y);const nz=Math.max(minZ,Math.min(pinch.z*d/pinch.d,8));const cx=pinch.cx-r.left,cy=pinch.cy-r.top;tx=cx-(cx-pinch.tx)*nz/pinch.z;ty=cy-(cy-pinch.ty)*nz/pinch.z;z=nz;moved=99;apply()}
    else if(drag){const dx=e.clientX-drag.x,dy=e.clientY-drag.y;moved=Math.max(moved,Math.abs(dx)+Math.abs(dy));tx=drag.tx+dx;ty=drag.ty+dy;apply()}});
  const up=e=>{const was=ptrs.has(e.pointerId);ptrs.delete(e.pointerId);if(ptrs.size<2)pinch=null;if(ptrs.size===0){
      if(was&&drag&&moved<6&&placing&&onPlace){const p=toImg(e.clientX,e.clientY);if(p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1)onPlace(p)}
      drag=null}else{const v=[...ptrs.values()][0];drag={x:v.x,y:v.y,tx,ty}}};
  host.addEventListener('pointerup',up);host.addEventListener('pointercancel',up);
  host.addEventListener('wheel',e=>{e.preventDefault();const r=host.getBoundingClientRect();zoomAt(e.deltaY<0?1.15:1/1.15,e.clientX-r.left,e.clientY-r.top)},{passive:false});
  $$('.zbtns button',host).forEach(b=>b.onclick=e=>{e.stopPropagation();const r=host.getBoundingClientRect();if(b.dataset.z==='f')fit();else zoomAt(b.dataset.z==='+'?1.4:1/1.4,r.width/2,r.height/2)});
  const ro=new ResizeObserver(()=>{if(!host._fitted){fit();host._fitted=1}});ro.observe(host);
  im.onload=()=>{fit()};
  draw();
  return {refresh:draw,fit,focus,setPlacing(v,hint){placing=v;host.classList.toggle('placing',v);$('.hint',host)?.remove();if(v&&hint){const h=document.createElement('div');h.className='hint';h.textContent=hint;host.appendChild(h)}},get placing(){return placing}};
}
/** Campo sem poste escolhido: todos os postes do projeto com o que fazer e a situação, para não ter de clicar um a um. */
function listaPostesHtml(o) {
  const P = (o.postes || []).slice().sort((a, b) => (a.f || 0) - (b.f || 0) || a.n - b.n);
  if (!P.length) return '';
  const ST = { ok: 'executado', alt: 'executado c/ alteração', bad: 'não executado', novo: 'não previsto' };
  const multi = (o.folhas || []).length > 1;
  return `<div class="plst-h small" style="margin-top:10px;font-weight:700">Postes do projeto (${P.length}) <span class="muted" style="font-weight:400">· toque para ver o poste</span></div>
   <div class="plst">${P.map(p => {
    const c = statusPoste(o, 'P' + p.n), base = c.split(' ')[0], e = p.estruturas || [];
    const ins = e.filter(x => !x.r && !x.ex).map(x => x.t), ret = e.filter(x => x.r).map(x => x.t);
    const oq = ins.length || ret.length ? [ins.length && '<b>Instalar</b> ' + esc(ins.join(', ')), ret.length && '<b>Retirar</b> ' + esc(ret.join(', '))].filter(Boolean).join(' · ') : esc(p.nota || (p.acao === 'retirar' ? 'Retirar o poste' : 'sem estrutura lida do PDF'));
    return `<div class="plr" data-plst="P${p.n}"><span class="pdot ${c}"></span><b class="pn">${p.n}</b><span class="po">${oq}${multi ? ` <span class="muted">· folha ${(p.f || 0) + 1}</span>` : ''}</span><span class="ps small muted">${c.includes('fis') ? 'aprovado' : ST[base] || 'a executar'}</span></div>`;
  }).join('')}</div>
   ${['gestor', 'fiscal'].includes(papelObra(o)) && o.pdf ? `<div style="margin-top:6px"><button class="btn sm ghost" id="relest" title="Lê de novo o PDF guardado: riscado = retirar, em caixa = instalar, sem marca = existente">Reler as estruturas do PDF</button></div>` : ''}`;
}
/** Lê de novo as estruturas de cada poste no PDF guardado (posição e registros não mudam). */
async function relerEstruturas(o, b) {
  b.disabled = true;
  try {
    b.textContent = 'Baixando o PDF…'; const j = await api(sessObra(o), 'pdfObra', { id: o.id });
    const R = await lerPaginas(new File([b64Bytes(j.b64)], o.projeto + '.pdf', { type: 'application/pdf' }), t => b.textContent = t.slice(0, 40));
    R.pags.forEach(p => { try { URL.revokeObjectURL(p.url) } catch (x) { } });
    const est = {};
    R.pags.forEach((pg, f) => (pg.R.postes || []).forEach(p => est[f + ':' + p.n] = { estruturas: p.estruturas || [], acao: p.acao || '', nota: p.nota || '' }));
    if (!Object.keys(est).length) throw new Error('não achei postes no PDF');
    b.textContent = 'Salvando…'; const r = await api(sessObra(o), 'relerEstruturas', { id: o.id, est });
    toast(`Estruturas relidas: ${r.n} poste(s) atualizado(s)`); await sincronizar();
  } catch (err) { b.disabled = false; b.textContent = 'Reler as estruturas do PDF'; toast(msgServidor(err), 1) }
}
function estHtml(p) {
  const e = p.estruturas || []; if (!e.length) return '';
  const ins = e.filter(x => !x.r && !x.ex), ret = e.filter(x => x.r), exi = e.filter(x => x.ex);
  return `<div class="est">${ins.length ? `<div><span class="lbl ok">Instalar</span>${ins.map(x => `<span class="tag">${esc(x.t)}</span>`).join('')}</div>` : ''}${ret.length ? `<div><span class="lbl bad">Retirar</span>${ret.map(x => `<span class="tag r">${esc(x.t)}</span>`).join('')}</div>` : ''}${exi.length ? `<div><span class="lbl">Existente</span>${exi.map(x => `<span class="tag ex">${esc(x.t)}</span>`).join('')}</div>` : ''}</div>`;
}
function markersObra(o, sel, f) {
  const L = (o.postes || []).filter(p => f == null || (p.f || 0) === f).map(p => ({ key: 'P' + p.n, label: String(p.n), x: p.x, y: p.y, cls: statusPoste(o, 'P' + p.n) + (p.acao === 'retirar' ? ' ret' : '') + (sel === 'P' + p.n ? ' sel' : '') }));
  const alvo = new Set(); modsObra(o).filter(m => m.status === 'proposta').forEach(m => m.itens.forEach(it => it.poste && alvo.add('P' + it.poste)));
  L.forEach(m => { const p = o.postes.find(p => 'P' + p.n === m.key); if (p && p.mod) m.cls += ' pmod'; if (alvo.has(m.key)) m.cls += ' modalvo' });
  const I = S.idx[o.id]; (I ? I.novos : []).forEach((n, i) => (f == null || (n.f || 0) === f) && L.push({ key: n.key, label: '+' + (i + 1), x: n.x, y: n.y, cls: statusPoste(o, n.key) + (sel === n.key ? ' sel' : '') }));
  // modificação de projeto: poste suprimido (riscado) e o que está proposto, aguardando a Copel (tracejado roxo)
  (o.suprimidos || []).filter(p => f == null || (p.f || 0) === f).forEach(p => L.push({ key: 'S:' + p.n, label: String(p.n), x: p.x, y: p.y, cls: 'sup' }));
  modsObra(o).filter(m => m.status === 'proposta').forEach(m => (m.itens || []).forEach((it, i) => {
    if (it.x == null || (f != null && (it.folha || 0) !== f)) return;
    L.push({ key: 'M:' + m.id + ':' + i, label: it.tipo === 'acrescentar' ? '+?' : String(it.poste) + '?', x: it.x, y: it.y, cls: 'modp' });
  }));
  return L;
}
function rotuloPoste(o, key) { if (key && key.startsWith('V:')) return 'Vão ' + key.slice(2).replace('-', '–'); if (key && key.startsWith('P')) return 'Poste ' + key.slice(1); const I = S.idx[o.id]; const i = I.novos.findIndex(n => n.key === key); return 'Poste não previsto +' + (i + 1) }
function plantaSrc(o) { return { src: driveImg(o.planta.id, Math.max(o.planta.w, o.planta.h)), alt: driveImg2(o.planta.id, Math.max(o.planta.w, o.planta.h)) } }

/* ---------- planta com várias folhas ---------- */
let FOLHA = 0;
function folhaDe(o, key) {
  if (!key) return FOLHA;
  if (key.startsWith('P')) { const p = (o.postes || []).find(p => 'P' + p.n === key); return p ? (p.f || 0) : 0 }
  const I = S.idx[o.id]; const n = I && I.novos.find(n => n.key === key); return n ? (n.f || 0) : 0;
}
/** Abas "Folha 1 · Folha 2" por cima da planta. */
function abasFolhas(host, n, atual, rot, onPick) {
  if (n < 2) return;
  const t = document.createElement('div'); t.className = 'ftabs';
  t.innerHTML = Array.from({ length: n }, (_, i) => `<button data-f="${i}" class="${i === atual ? 'on' : ''}">${esc(rot(i))}</button>`).join('');
  t.addEventListener('pointerdown', e => e.stopPropagation());
  $$('button', t).forEach(b => b.onclick = e => { e.stopPropagation(); onPick(+b.dataset.f) });
  host.appendChild(t);
}
/** Recria o visualizador num elemento novo (evita eventos duplicados ao trocar de folha). */
function hostLimpo(sel) { const old = $(sel); const nw = document.createElement('div'); nw.id = old.id; if (old.dataset.h) { nw.dataset.h = old.dataset.h; nw.style.height = old.dataset.h } old.replaceWith(nw); return nw }
function montarPlanta(o, opts) {
  if (FOLHA >= o.folhas.length) FOLHA = 0;
  const fo = o.folhas[FOLHA], W = Math.max(fo.w, fo.h);
  const host = hostLimpo('#vw');
  const v = Viewer(host, { img: driveImg(fo.id, W), imgAlt: driveImg2(fo.id, W), iw: fo.w, ih: fo.h, fitMarkers: true, getMarkers: () => { const L = markersObra(getObra(o.id) || o, opts.getSel ? opts.getSel() : null, FOLHA); return opts.decorar ? opts.decorar(L) : L }, onMarker: opts.onMarker, onPlace: opts.onPlace, getLines: () => linhasVaos(getObra(o.id) || o, FOLHA, opts.getVaoSel ? opts.getVaoSel() : null), onLine: k => opts.onLine ? opts.onLine(k) : infoVao(getObra(o.id) || o, k) });
  v.obraId = o.id;
  abasFolhas(host, o.folhas.length, FOLHA, opts.rotulo || (i => `Folha ${i + 1} · ${markersObra(o, null, i).length}`), i => { FOLHA = i; VIEWER = montarPlanta(o, opts) });
  return v;
}
/** Leva a planta até o poste (troca de folha se precisar). */
function irParaPoste(o, key, opts) {
  const f = folhaDe(o, key);
  if (f !== FOLHA) { FOLHA = f; VIEWER = montarPlanta(o, opts) }
  const m = markersObra(o, null, FOLHA).find(m => m.key === key); m && VIEWER.focus(m.x, m.y); VIEWER.refresh();
}

/* ---------- detalhe da obra (gestão) ---------- */
let SEL = null;
const OPTS_OBRA = { getSel: () => SEL, onMarker: k => { if (infoMarcaMod(k)) return; SEL = k; VIEWER.refresh(); renderObraSide() }, onPlace: p => { VIEWER.setPlacing(false); if (PLACE_CB) { const cb = PLACE_CB; PLACE_CB = null; cb(p) } } };
function vObra(app) {
  const o = getObra(S.obraId); const hist = S.view === 'hobra';
  if (!o) { app.innerHTML = `<div class="card empty">Obra não encontrada. <a href="#obras">Voltar</a></div>`; return }
  SEL = null; if (S.abaObraDe !== o.id) { ABA_OBRA = 'resumo'; S.abaObraDe = o.id }
  app.innerHTML = `<div class="toolbar"><a href="#${hist ? 'historico' : 'obras'}" class="btn ghost sm" style="text-decoration:none">← ${hist ? 'Histórico' : 'Obras'}</a><h2 style="margin:0">Projeto ${esc(o.projeto)}</h2>${!hist && !souCopel() ? `<a href="#campo-${esc(o.id)}" class="btn sm" style="text-decoration:none" title="Registrar postes, vãos, fotos e pedir PDE/PLV">📍 Registrar em campo</a>` : ''}${hist ? `<span class="chip ok">concluída ${dBR(o.concluidaEm)}</span>` : ''}<span class="muted">${esc(o.descricao || '')}</span><span style="flex:1"></span>
    <div class="legend"><span style="--c:var(--pend)">a executar</span><span style="--c:var(--ok)">conforme</span><span style="--c:var(--alt)">com alteração</span><span style="--c:var(--bad)">não executado</span><span style="--c:var(--novo)">não previsto</span><span class="small">✓ = aprovado pelo fiscal</span><span class="small">▢ quadrado = retirar</span></div></div>
   <div class="det"><div id="vw"></div><div class="grid" id="side"></div></div>`;
  FOLHA = 0;
  VIEWER = montarPlanta(o, OPTS_OBRA);
  renderObraSide();
}
function renderObraSide() {
  const o = getObra(S.obraId); if (!o) return; const I = S.idx[o.id]; const side = $('#side'); if (!side) return; const hist = S.view === 'hobra';
  const regs = [...I.regs].filter(r => !SEL || (r.tipo === 'novo' ? 'N:' + r.id : r.poste) === SEL).reverse();
  const d = diasAte(o.prazo);
  side.innerHTML = `
   <div class="card" data-tab="resumo"><div style="display:flex;justify-content:space-between;align-items:baseline"><h3 style="margin:0">Avanço</h3><b class="pct" style="font-size:22px;color:var(--or)">${fmt1(I.pct * 100)}%</b></div>
    <div class="bar" style="height:12px;margin:8px 0"><i class="b-ok" style="width:${I.ok / (I.tot || 1) * 100}%"></i><i class="b-alt" style="width:${I.alt / (I.tot || 1) * 100}%"></i><i class="b-bad" style="width:${I.bad / (I.tot || 1) * 100}%"></i></div>
    ${I.vaosTot ? `<div class="small" style="margin-bottom:4px"><b>Vãos:</b> ${I.vaosOk} de ${I.vaosTot} com cabo lançado</div>` : ''}<div class="small">${I.exec} de ${I.tot} postes · ${I.ok} conforme · ${I.alt} com alteração · ${I.bad} não executado(s)${I.novos.length ? ` · ${I.novos.length} não previsto(s)` : ''}</div>
    <div class="small muted" style="margin-top:4px">${I.sim ? `US executadas: ${fmt(I.usExec)} de ${fmt(I.usCampoPrev)} em campo${I.usMob ? ` · mobilização ${fmt(I.usMob)} à parte` : ''}` : `US executadas: ${fmt(I.usExec)} de ${fmt(o.us)} (proporção de postes)`}</div>
    ${hist ? '' : `<div style="margin-top:10px">${etapaChip(I)}</div>`}
    <div style="display:flex;justify-content:space-between;align-items:baseline;margin-top:12px"><h3 style="margin:0">Fiscalização</h3><b class="pct" style="font-size:18px;color:var(--ok)">${fmt1(I.pctFis * 100)}%</b></div>
    <div class="bar" style="height:8px;margin:6px 0"><i class="b-ok" style="width:${I.pctFis * 100}%"></i><i class="b-bad" style="width:${I.rep / (I.tot || 1) * 100}%"></i></div>
    <div class="small">${I.fis} de ${I.tot} postes aprovados (medidos)${I.rep ? ` · <b style="color:var(--bad)">${I.rep} reprovado(s)</b>` : ''} · US medidas: ${fmt(I.usMed)}${I.sim && I.usMob && !I.encerr ? ` · + mobilização ${fmt(I.usMob)} a medir no fechamento` : ''}</div>
    ${!hist && podeFiscalizar(o) && aFiscalizar(o).length ? `<button class="btn sm" id="flote" style="margin-top:10px;background:var(--ok);color:#fff">✔️ Aprovar todos os executados (${aFiscalizar(o).length})</button><div class="small muted" style="margin-top:4px">Ou clique num poste da planta para aprovar ou reprovar um por um.</div>` : ''}
    ${hist && o.encerramento ? `<div class="small muted" style="margin-top:6px">Encerramento: ${esc(o.encerramento)}</div>` : ''}</div>
   <div class="card" data-tab="dados"><h3>Dados do empenho</h3><div class="kv">
    ${S.sess.length > 1 ? `<b>Divisão</b><span>${esc((sessObra(o) || {}).div || '')}</span>` : ''}
    ${(() => { const t = tipoRedeObra(o); return t ? `<b>Rede</b><span><span class="chip">${t.tx}</span> <span class="small muted">${t.r ? [t.r.bt && fmt1(t.r.bt * 1000) + ' m BT', t.r.mt && fmt1(t.r.mt * 1000) + ' m MT', t.r.btmt && fmt1(t.r.btmt * 1000) + ' m MT+BT', t.r.tensao, t.r.tipo].filter(Boolean).join(' · ') : 'pelas estruturas do PDF'}</span></span>` : '' })()}<b>PEP</b><span>${esc(o.pep || '—')}${simObra(o) && simObra(o).pep_status ? ` <span class="chip ${String(simObra(o).pep_status).toUpperCase() === 'CANC' ? 'bad' : ''}">${esc(simObra(o).pep_status)}</span>` : ''}</span><b>Empreiteira</b><span>${esc(o.empreiteira || '—')}</span><b>Fiscal</b><span>${esc(o.fiscal || '— (definir em Editar dados)')}</span><b>Encarregado</b><span>${esc(o.encarregado || 'toda a equipe (sem despacho)')}</span><b>AES</b><span>${esc(o.aes || '—')}</span><b>US</b><span>${fmt(o.us)}</span>
    <b>Empenho</b><span>${dBR(o.empenhoEm)}</span><b>Prazo</b><span>${dBR(o.prazo)}${d != null && I.pct < 1 ? ` <span class="chip ${d < 0 ? 'bad' : d <= 10 ? 'alt' : ''}">${d < 0 ? -d + ' d atrasada' : d + ' d'}</span>` : ''}</span>
    <b>Cliente</b><span>${esc(o.cliente || '—')}</span><b>Local</b><span>${esc(o.local || '—')}</span><b>Município</b><span>${esc(o.municipio || '—')}</span><b>Localização</b><span>${esc(LOC_TX[o.locOrigem] || o.locOrigem || '—')}${o.lat && o.lon ? ` · <a href="https://www.google.com/maps?q=${+o.lat},${+o.lon}" target="_blank" rel="noopener">abrir no mapa</a>` : ''}</span>
    <b>OSE</b><span>${esc(o.ose || '—')}</span><b>Projetista</b><span>${esc(o.projetista || '—')}</span><b>Status</b><span>${o.status === 'concluida' ? '<span class="chip ok">concluída</span>' : '<span class="chip or">em andamento</span>'}</span>
   </div>
   <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">${o.pdf ? `<a class="btn sm ghost" href="${esc(driveVer(o.pdf.id))}" target="_blank" rel="noopener" style="text-decoration:none">Abrir PDF do projeto</a>` : ''}
    ${podeEditarObra(o) ? (hist ? `<button class="btn sm dk" id="reab">Reabrir obra</button>` : `<button class="btn sm ghost" id="edob">Editar dados</button><button class="btn sm ghost" id="addf">+ Adicionar folha</button>${o.pdf ? '<button class="btn sm ghost" id="regp" title="Refaz a imagem da planta a partir do PDF guardado">Refazer imagem da planta</button>' : ''}<button class="btn sm dk" id="conc">Encerrar obra (manual)</button>`) : ''}</div></div>
   <div class="card" data-tab="campo"><div style="display:flex;justify-content:space-between;align-items:center"><h3 style="margin:0">${SEL ? esc(rotuloPoste(o, SEL)) : 'Registros de campo'}</h3>${SEL ? `<button class="btn sm ghost" id="clr">Ver todos</button>` : hist ? '' : `<button class="btn sm ghost" id="fmassa">📷 Fotos em massa</button>`}</div>
   ${SEL && SEL.startsWith('P') ? (() => { const p = o.postes.find(p => 'P' + p.n === SEL); return p && (p.estruturas || []).length ? `<div style="margin:8px 0">${estHtml(p)}</div>` : p && p.nota ? `<div class="small muted" style="margin:6px 0">Previsto: ${esc(p.nota)}</div>` : '' })() : ''}
   ${SEL ? '' : listaPostesHtml(o)}
   ${fiscalWebHtml(o)}
   ${SEL ? '' : `<div class="small" style="margin-top:12px;font-weight:700">Registros</div>`}
   <div class="feed" style="margin-top:8px">${regs.length ? regs.map(r => regHtml(o, r)).join('') : `<div class="muted small">${SEL ? 'Nenhum registro para este poste.' : 'Nenhum registro em campo ainda.'}</div>`}</div></div>`;
  $('#clr') && ($('#clr').onclick = () => { SEL = null; VIEWER.refresh(); renderObraSide() });
  $$('[data-plst]').forEach(r => r.onclick = () => { SEL = r.dataset.plst; const p = (o.postes || []).find(p => 'P' + p.n === SEL); if (p && (p.f || 0) !== FOLHA && o.folhas.length > 1) { FOLHA = p.f || 0; VIEWER = montarPlanta(o, OPTS_OBRA) } VIEWER.refresh(); try { VIEWER.focus(p.x, p.y) } catch (e) { } renderObraSide() });
  $('#relest') && ($('#relest').onclick = e => relerEstruturas(o, e.currentTarget));
  $('#fmassa') && ($('#fmassa').onclick = () => fotosEmMassa(o));
  $('#edob') && ($('#edob').onclick = () => editarObra(o));
  $('#conc') && ($('#conc').onclick = async e => {
    const b = e.currentTarget;
    if (!b.dataset.conf) { b.dataset.conf = 1; b.textContent = 'Confirmar: encerrar e mover para o Histórico'; b.style.background = 'var(--bad)'; return }
    b.disabled = true; b.textContent = 'Concluindo…';
    try { await api(sessObra(o), 'concluir', { id: o.id }); toast('Obra encerrada e movida para o Histórico'); await sincronizar(); go('historico') } catch (err) { b.disabled = false; b.textContent = 'Encerrar obra (manual)'; delete b.dataset.conf; toast('Não foi possível concluir: ' + err.message, 1) }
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
  $$('[data-pk]', side).forEach(el => el.onclick = () => { SEL = el.dataset.pk; irParaPoste(o, SEL, OPTS_OBRA); renderObraSide() });
  ligarFiscalWeb(o, side);
  const novoCard = (id, tab) => { const c = document.createElement('div'); c.className = 'card'; c.id = id; c.dataset.tab = tab; side.appendChild(c); return c };
  novoCard('docsobra', 'docs'); cardDocsObra(o);
  if (!hist) cardAnexos(o, novoCard('anxobra', 'docs'));
  if (!hist) cardMods(o, novoCard('modsobra', 'projeto'));
  if (!o.historico) cardRede(o, novoCard('redeobra', 'projeto'));
  if (!hist) cardBdo(o, novoCard('bdoobra', 'bdo'));
  abasObra(o, side, hist, regs.length);
  $('#addf') && ($('#addf').onclick = () => escolherPdf(f => processarPdf(f, o)));
  $('#regp') && ($('#regp').onclick = e => refazerPlanta(o, e.currentTarget));
}
/* Página da obra: o painel da direita em abas (sem rolar a tela toda). Clicou num poste → aba Campo. */
let ABA_OBRA = 'resumo';
function abasObra(o, side, hist, nRegs) {
  const I = S.idx[o.id], modP = modsObra(o).filter(m => m.status === 'proposta').length;
  if (SEL) ABA_OBRA = 'campo';
  const abas = [['resumo', 'Resumo', 0], ['campo', 'Campo', SEL ? 0 : I.regs.length], ['projeto', 'Projeto', modP, !!modP], ['docs', 'Docs', anexosObra(o).length], ['bdo', 'BDO', bdoObra(o).length], ['dados', 'Dados', 0]]
    .filter(([k]) => $$(`[data-tab="${k}"]`, side).length);
  if (!abas.some(a => a[0] === ABA_OBRA)) ABA_OBRA = 'resumo';
  // resumo: o essencial da obra num olhar, com atalhos para o que pede ação
  const d = diasAte(o.prazo), pend = [];
  if (modP) pend.push(['projeto', `${modP} modificação(ões) de projeto aguardando análise`]);
  if (!hist && podeFiscalizar(o) && aFiscalizar(o).length) pend.push(['resumo', `${aFiscalizar(o).length} poste(s) executado(s) para fiscalizar`]);
  if (I.bad) pend.push(['campo', `${I.bad} poste(s) não executado(s)`]);
  if (d != null && d < 0 && I.pct < 1) pend.push(['dados', `prazo vencido há ${-d} dia(s)`]);
  const pepSt = String((simObra(o) || {}).pep_status || '').toUpperCase();
  if (pepSt === 'CANC' && !hist && souCopel()) pend.push(['dados', 'PEP cancelado no SAP: confira se a obra deve ser encerrada']);
  if (!['qr', 'link', 'utm', 'coordenada'].includes(o.locOrigem) && souCopel() && !hist) pend.push(['projeto', 'sem o ponto do projeto: rede e chave podem estar no lugar errado']);
  const res = $('[data-tab="resumo"]', side);
  res.insertAdjacentHTML('beforeend', `<div class="oresumo">
    <div class="kv" style="margin-top:12px"><b>Empreiteira</b><span>${esc(o.empreiteira || '—')}${o.encarregado ? ' · ' + esc(o.encarregado) : ''}</span>
    <b>Prazo</b><span>${dBR(o.prazo)}${d != null && I.pct < 1 ? ` <span class="chip ${d < 0 ? 'bad' : d <= 10 ? 'alt' : ''}">${d < 0 ? -d + ' d atrasada' : d + ' d'}</span>` : ''}</span>
    <b>Local</b><span>${esc([o.local, o.municipio].filter(Boolean).join(' · ') || '—')}</span>${o.chave && o.chave.chave ? `<b>Chave</b><span>${esc(o.chave.chave)}${o.chave.end ? ' · ' + esc(o.chave.end) : ''}</span>` : ''}</div>
    ${pend.length ? `<div class="opend">${pend.map(([t, x]) => `<button type="button" data-ir="${t}">⚠️ ${esc(x)} <span>›</span></button>`).join('')}</div>` : (!hist ? '<div class="small muted" style="margin-top:10px">Nada pendente nesta obra agora.</div>' : '')}</div>`);
  const bar = document.createElement('div'); bar.className = 'otabs';
  bar.innerHTML = abas.map(([k, t, n, alerta]) => `<button type="button" data-aba="${k}" class="${k === ABA_OBRA ? 'on' : ''}">${t}${n ? ` <i class="${alerta ? 'al' : ''}">${n}</i>` : ''}</button>`).join('');
  side.prepend(bar);
  const mostrar = k => { ABA_OBRA = k; $$('[data-aba]', bar).forEach(b => b.classList.toggle('on', b.dataset.aba === k)); $$('[data-tab]', side).forEach(c => c.style.display = c.dataset.tab === k ? '' : 'none'); side.scrollTop = 0 };
  $$('[data-aba]', bar).forEach(b => b.onclick = () => { if (b.dataset.aba !== 'campo' && SEL) { SEL = null; VIEWER && VIEWER.refresh(); ABA_OBRA = b.dataset.aba; return renderObraSide() } mostrar(b.dataset.aba) });
  $$('[data-ir]', side).forEach(b => b.onclick = () => mostrar(b.dataset.ir));
  mostrar(ABA_OBRA);
}

function regHtml(o, r) {
  const key = r.tipo === 'novo' ? 'N:' + r.id : r.poste;
  const gm = r.gps && r.gps.lat != null ? `<a href="https://www.google.com/maps?q=${r.gps.lat},${r.gps.lon}" target="_blank" rel="noopener">GPS${r.gps.origem === 'foto' ? ' (foto)' : ''}</a>` : '<span title="Sem localização">sem GPS</span>';
  const img = r.foto ? (r.foto.local ? `<img src="${esc(r.foto.local)}" data-full="${esc(r.foto.local)}">` : `<img src="${esc(driveImg(r.foto.id, 200))}" data-id="${esc(r.foto.id)}" data-w="200" data-full="${esc(driveImg(r.foto.id, 1600))}" loading="lazy">`) : `<div class="nf">sem foto</div>`;
  return `<div class="reg ${r.invalido ? 'inv' : ''}">${img}
   <div style="flex:1;min-width:0"><div><b data-pk="${esc(key)}" style="cursor:pointer">${esc(rotuloPoste(o, key))}</b> <span class="chip ${TIPO_CH[r.tipo] || ''}">${esc(tipoTx(o, r))}</span>${r.invalido ? ' <span class="chip">desconsiderado</span>' : ''}${r.pendente ? ' <span class="chip">aguardando envio</span>' : ''}</div>
   ${r.alt && r.alt.length ? `<div class="small" style="margin-top:3px">${esc(r.alt.join(' · '))}</div>` : ''}
   ${r.obs ? `<div class="small" style="margin-top:3px">“${esc(r.obs)}”</div>` : ''}
   <div class="small muted" style="margin-top:3px">Execução ${dBR(r.dataExec)} · ${esc(r.equipe || '')}${r.empresa ? ' (' + esc(r.empresa) + ')' : ''} · lançado ${dtBR(r.em)} · ${gm}</div>
   ${podeInvalidar(o) && !r.pendente && S.view !== 'hobra' ? `<button class="btn sm ghost" style="margin-top:6px" data-inv="${esc(r.id)}">${r.invalido ? 'Restaurar' : 'Desconsiderar'}</button>` : ''}</div></div>`;
}
function lightbox(src, id) {
  openLayer(`<div class="ov" id="lb"><img class="big" src="${esc(src)}" ${id ? `data-id="${esc(id)}" data-w="1600"` : ''}></div>`);
  const im = $('#lb img'); imgFallback(im); $('#lb').onclick = closeLayer;
}
function openLayer(h) { $('#layer').innerHTML = h }
function closeLayer() { $('#layer').innerHTML = '' }


/* lista de empreiteiras: vem da aba "chaves" da divisão; sem ela, campo de texto */
function empCampoHtml(pref, atual, emps) {
  const lista = S.emps[pref];
  if (!Array.isArray(lista)) return `<input class="i" name="empreiteira" list="dlemp" value="${esc(atual || '')}" placeholder="Igual ao nome da empresa na aba chaves"><datalist id="dlemp">${(emps || []).map(e => `<option value="${esc(e)}">`).join('')}</datalist>`;
  const ops = [...lista]; if (atual && !ops.includes(atual)) ops.unshift(atual);
  if (!ops.length) return `<select class="i" name="empreiteira" disabled><option value="">Nenhuma empreiteira cadastrada</option></select><div class="small muted" style="margin-top:4px">Cadastre na aba <b>chaves</b> da planilha (papel = empreiteira) e sincronize.</div>`;
  return `<select class="i" name="empreiteira"><option value="">Selecione…</option>${ops.map(e => `<option ${e === atual ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select>`;
}
function ligarTrocaDivisao(root) {
  const sel = $('[name=pref]', root); if (!sel) return;
  sel.onchange = () => { const box = $('#empbox', root); if (box) box.innerHTML = empCampoHtml(sel.value, '', []) };
}
function formCampos(o, emps, divs) {
  return `${divs && divs.length > 1 ? `<label class="f">Divisão</label><select class="i" name="pref">${divs.map(s => `<option value="${esc(s.pref)}" ${o.pref === s.pref ? 'selected' : ''}>${esc(s.div)}</option>`).join('')}</select>` : ''}
   <div class="row2"><div><label class="f">Projeto</label><input class="i" name="projeto" value="${esc(o.projeto || '')}"></div><div><label class="f">OSE</label><input class="i" name="ose" value="${esc(o.ose || '')}"></div></div>
   <label class="f">Obra</label><input class="i" name="descricao" value="${esc(o.descricao || '')}">
   <label class="f">Cliente</label><input class="i" name="cliente" value="${esc(o.cliente || '')}">
   <label class="f">Local</label><input class="i" name="local" value="${esc(o.local || '')}">
   <div class="row2"><div><label class="f">Município</label><input class="i" name="municipio" list="dlmun" value="${esc(o.municipio || '')}"></div><div><label class="f">Projetista</label><input class="i" name="projetista" value="${esc(o.projetista || '')}"></div></div>
   <datalist id="dlmun">${PRMAP.c.map(c => `<option value="${esc(c[0])}">`).join('')}</datalist>
   <div style="border-top:1px solid var(--ln);margin:14px 0 2px"></div>
   <label class="f">Empreiteira *</label><div id="empbox">${empCampoHtml(o.pref || (divs && divs[0] && divs[0].pref), o.empreiteira, emps)}</div>
   <label class="f">Fiscal responsável *</label>${(() => { const F = fiscaisDe(o.pref || (divs && divs[0] && divs[0].pref) || (S.sess[0] || {}).pref); return `<select class="i" name="fiscal"><option value="">Selecione…</option>${[...new Set([...F, o.fiscal].filter(Boolean))].map(f => `<option ${o.fiscal === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select>${F.length ? '' : '<div class="small muted">Nenhum fiscal com chave de acesso ativa na aba de chaves.</div>'}` })()}
   <label class="f">PEP</label><input class="i" name="pep" value="${esc(o.pep || '')}" placeholder="Elemento PEP do projeto no SAP" autocapitalize="characters">
   <div class="row2"><div><label class="f">AES</label><input class="i" name="aes" value="${esc(o.aes || '')}"></div><div><label class="f">US *</label><input class="i" name="us" type="number" min="0" step="any" value="${o.us ?? ''}"></div></div>
   <div class="row2"><div><label class="f">Data do empenho</label><input class="i" name="empenhoEm" type="date" value="${esc(o.empenhoEm || hoje())}"></div><div><label class="f">Prazo de execução</label><input class="i" name="prazo" type="date" value="${esc(o.prazo || '')}"></div></div>`;
}
function lerForm(root){const v={};$$('[name]',root).forEach(i=>{v[i.name]=i.type==='number'?(i.value===''?null:Number(i.value)):i.value.trim()});return v}
function editarObra(o) {
  const emps = [...new Set(S.obras.map(x => x.empreiteira).filter(Boolean))];
  const locTx = { qr: 'QR code do projeto', utm: 'coordenada UTM do desenho', coordenada: 'coordenada do desenho', link: 'link informado', gps: 'GPS dos registros', municipio: 'centro do município (imprecisa)' }[o.locOrigem] || 'não informada';
  openLayer(`<div class="ov"><div class="box" style="max-width:560px"><h2>Editar dados · ${esc(o.projeto)}</h2><div id="ef">${formCampos(o, emps)}</div>
    <label class="f">Localização da obra <span class="muted">· hoje: ${esc(locTx)}${o.lat != null ? ` (${o.lat}, ${o.lon})` : ''}</span></label><input class="i" id="eloc" placeholder="cole o link do Google Maps ou “-24.2271, -50.2168” para trocar">
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px"><button class="btn ghost" id="x">Cancelar</button><button class="btn pri" id="ok">Salvar</button></div></div></div>`);
  $('#x').onclick = closeLayer;
  $('#ok').onclick = async () => {
    const v = lerForm($('#ef')); delete v.projeto;
    if (v.municipio && v.municipio !== o.municipio && !['utm', 'qr', 'coordenada', 'link'].includes(o.locOrigem)) { const c = PRMAP.c.find(z => z[0] === v.municipio); if (c) { v.lat = c[1]; v.lon = c[2]; v.locOrigem = 'municipio' } }
    let limparChave = false;
    const lt = $('#eloc').value.trim();
    if (lt) {
      let c = coordsDeTexto(lt);
      if (!c && /^https?:\/\//i.test(lt)) { try { const j = await api(sessObra(o), 'localizacao', { texto: lt }); c = { lat: j.lat, lon: j.lon } } catch (e) { console.warn('link', e) } }
      if (c) { Object.assign(v, { lat: +c.lat.toFixed(7), lon: +c.lon.toFixed(7), locOrigem: 'link', locLink: '' }); limparChave = true }   // a ponte recalcula a chave com o ponto novo
      else if (/^https?:\/\//i.test(lt)) { v.locLink = lt; toast('Link guardado: a ponte da Copel abre e marca o ponto na próxima rodada') }
      else return toast('Não achei coordenada nesse texto', 1);
    }
    try { $('#ok').disabled = true; await api(sessObra(o), 'atualizarObra', { id: o.id, campos: v, limparChave }); closeLayer(); toast('Dados salvos'); sincronizar() } catch (e) { $('#ok').disabled = false; toast('Não foi possível salvar: ' + e.message, 1) }
  };
}

/* ================= histórico (obras concluídas) ================= */
async function vHistorico(app) {
  app.innerHTML = `<div class="card"><div class="toolbar"><h2 style="margin:0 12px 0 0">Histórico · obras encerradas</h2>
    <input class="i" id="hq" placeholder="Buscar projeto, cliente, município…" style="min-width:240px">${filtroDivHtml()}</div><div id="htb"><div class="empty">Carregando…</div></div></div>`;
  ligarFiltroDiv();
  const L = []; let erro = '';
  for (const s of S.sess) {
    if (S.divFiltro && s.pref !== S.divFiltro) continue;
    try { const j = await api(s, 'historico'); (j.obras || []).forEach(o => L.push(Object.assign({}, o, { pref: s.pref }))) }
    catch (e) { erro = e.rede ? 'Sem conexão: o histórico precisa de internet.' : e.message }
  }
  if (S.view !== 'historico') return;
  S.histLista = L;
  const draw = () => {
    const q = ($('#hq').value || '').toLowerCase();
    const V = L.filter(o => !q || [o.projeto, o.pep, o.cliente, o.descricao, o.municipio, o.empreiteira, o.aes].join(' ').toLowerCase().includes(q)).sort((a, b) => String(b.concluidaEm).localeCompare(String(a.concluidaEm)));
    $('#htb').innerHTML = erro && !L.length ? `<div class="empty">${esc(erro)}</div>` : V.length ? `<div style="overflow:auto"><table><thead><tr><th>Projeto</th><th>Obra / cliente</th>${S.sess.length > 1 ? '<th>Divisão</th>' : ''}<th>Município</th><th>Empreiteira</th><th class="n">US</th><th class="n">US exec.</th><th class="n">US medidas</th><th class="n">Postes</th><th class="n">Alter.</th><th>Encerramento</th></tr></thead><tbody>${V.map(o => {
      const r = o.resumo || {}; return `<tr class="cl" data-h="${esc(o.id)}"><td><b>${esc(o.projeto)}</b>${o.pep ? `<div class="small muted">PEP ${esc(o.pep)}</div>` : ''}</td><td>${esc(o.descricao || '')}<div class="small muted">${esc(o.cliente || '')}</div></td>${S.sess.length > 1 ? `<td>${esc((sessDe(o.pref) || {}).div || '')}</td>` : ''}<td>${esc(o.municipio || '—')}</td><td>${esc(o.empreiteira || '—')}</td><td class="n">${fmt(o.us)}</td><td class="n">${fmt(r.usExec)}</td><td class="n">${fmt(r.usMedida)}</td><td class="n">${r.exec ?? '—'}/${r.tot ?? '—'}</td><td class="n">${r.alt ?? '—'}</td><td>${dBR(o.concluidaEm)}<div class="small muted">${esc(String(o.encerramento || '').split(' · ')[0])}</div></td></tr>`
    }).join('')}</tbody></table></div>` : `<div class="empty">Nenhuma obra encerrada${q ? ' com essa busca' : ' ainda'}.</div>`;
    $$('[data-h]', app).forEach(el => el.onclick = () => go('hist-' + el.dataset.h));
  };
  $('#hq').oninput = draw; draw();
}
async function vHObra(app) {
  app.innerHTML = `<div class="empty">Carregando obra do histórico…</div>`;
  const id = S.obraId; const item = (S.histLista || []).find(x => x.id === id);
  const lista = item && sessDe(item.pref) ? [sessDe(item.pref)] : S.sess;
  let got = null, erro = '';
  for (const s of lista) { try { const j = await api(s, 'obraHistorico', { id }); got = { pref: s.pref, j }; break } catch (e) { erro = e.rede ? 'Sem conexão: o histórico precisa de internet.' : e.message } }
  if (S.view !== 'hobra' || S.obraId !== id) return;
  if (!got) { app.innerHTML = `<div class="card empty">${esc(erro || 'Obra não encontrada no histórico.')} <a href="#historico">Voltar</a></div>`; return }
  const n = normalizar(got.pref, { obras: [got.j.obra], registros: got.j.registros });
  S.hist = { obra: n.obras[0], regs: n.regs }; reindex(); vObra(app);
}

/* ================= empenhar obra ================= */
let NOVA = null;
const fmtUs = n => (n == null || isNaN(n)) ? '—' : Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
/* ================= AES: autorização para execução (vários projetos por empreiteira) ================= */
const numBR = t => { if (t == null || t === '') return null; const v = Number(String(t).replace(/[R$\s]/g, '').replace(/\./g, '').replace(',', '.')); return isFinite(v) ? v : null };
const dataISO = t => { const m = String(t || '').match(/(\d{2})[./](\d{2})[./](\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : '' };
const normEmp = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9& ]/g, ' ').replace(/\b(ltda|me|epp|eireli|s ?a|cia|engenharia|construcoes|construtora|servicos|eletricos?|comercio)\b/g, ' ').replace(/\s+/g, ' ').trim();
function casarEmpreiteira(nomeAes, lista) {
  const a = normEmp(nomeAes); if (!a) return '';
  return (lista || []).find(e => normEmp(e) === a) || (lista || []).find(e => { const b = normEmp(e); return b && (a.includes(b) || b.includes(a)) }) || '';
}
/** Lê o PDF da AES (gerado pelo SAP): cabeçalho e itens (projeto, PEP, US, prazo, custo). */
async function lerAes(file) {
  const lib = await pdfLib();
  const doc = await lib.getDocument(Object.assign({ data: new Uint8Array(await file.arrayBuffer()) }, PDF_OPTS)).promise;
  const linhas = [];
  for (let i = 1; i <= Math.min(doc.numPages, 5); i++) {
    const pg = await doc.getPage(i); const tc = await pg.getTextContent();
    const its = tc.items.filter(t => t.str.trim()).map(t => ({ s: t.str, x: t.transform[4], y: Math.round(t.transform[5]), w: t.width }));
    const grupos = [];
    its.sort((a, b) => b.y - a.y || a.x - b.x).forEach(t => { const g = grupos.find(g => Math.abs(g.y - t.y) <= 2); g ? g.its.push(t) : grupos.push({ y: t.y, its: [t] }) });
    grupos.forEach(g => { g.its.sort((a, b) => a.x - b.x); let txt = '', fim = null; g.its.forEach(t => { if (fim != null) txt += t.x - fim > 8 ? '   ' : (t.x - fim > 1.5 ? ' ' : ''); txt += t.s; fim = t.x + t.w }); linhas.push(txt.replace(/\s+$/, '')) });
  }
  const tudo = linhas.join('\n');
  if (!/AES|AUTORIZA/i.test(tudo)) throw new Error('este PDF não parece uma AES');
  const A = { itens: [] };
  const mN = tudo.match(/\b(\d{5,7})\s+(\d{2}\.\d{2}\.\d{4})\b/); if (mN) { A.numero = mN[1]; A.data = dataISO(mN[2]) }
  const idx = (re) => linhas.findIndex(l => re.test(l));
  let k = idx(/ÓRGÃO EMITENTE|ORGAO EMITENTE/i); if (k >= 0 && linhas[k + 1]) A.orgao = linhas[k + 1].trim();
  k = idx(/^\s*EMPREITEIRO\b.*CIDADE/i); if (k >= 0 && linhas[k + 1]) A.empreiteiraAes = linhas[k + 1].split(/\s{3,}/)[0].trim();
  const cnpjs = (tudo.match(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/g) || []).filter(c => c !== '04.368.898/0001-06'); A.cnpj = cnpjs[0] || '';
  k = idx(/^\s*CONTRATO\b.*TIPO CONTRATO/i); if (k >= 0) { const m = (linhas[k + 1] || '').match(/\b(\d{8,12})\b/); if (m) A.contrato = m[1] }
  linhas.forEach(l => {
    const m = l.match(/^\s*(\d{1,3})\s+(\S+)\s+([A-Z]-\d{2}-\d{5,})(?:\s+([A-Z]-\d{2}-\d{5,}))?\s+(.*?)\s*(\d{2}\/\d{2}\/\d{4})\s+([\d.,]+)\s+R\$\s*([\d.,]+)\s+(\d{5,9})\s*$/);
    if (m) A.itens.push({ item: m[1], progOrc: m[2], pep: m[3], pepOdd: m[4] || '', tipoObra: m[5].replace(/\s{2,}/g, ' ').trim(), prazo: dataISO(m[6]), us: numBR(m[7]), custo: numBR(m[8]), projeto: m[9] });
  });
  const mt = tudo.match(/TOTAL:\s*([\d.,]+)\s+R\$\s*([\d.,]+)/); if (mt) { A.totalUs = numBR(mt[1]); A.totalCusto = numBR(mt[2]) }
  if (!A.numero || !A.itens.length) throw new Error('não encontrei o número da AES ou os itens (projetos)');
  return A;
}
const aesPendentes = pref => ((S.raw[pref] || {}).aes || []);
function aesDoProjeto(proj, pref) {
  const p = String(proj || '').replace(/\D/g, ''); if (p.length < 5) return null;
  for (const s of S.sess.filter(s => s.papel === 'gestor' && (!pref || s.pref === pref))) { const a = aesPendentes(s.pref).find(x => String(x.projeto).replace(/\D/g, '') === p); if (a) return Object.assign({ pref: s.pref }, a) }
  return null;
}
async function processarAes(file) {
  const prog = $('#prog'); prog.textContent = 'Lendo a AES…';
  let A; try { A = await lerAes(file) } catch (e) { console.error(e); prog.textContent = 'Não consegui ler a AES: ' + (e.message || e); return }
  prog.textContent = '';
  const divs = S.sess.filter(s => s.papel === 'gestor'); let pref = (S.divFiltro && divs.some(s => s.pref === S.divFiltro)) ? S.divFiltro : divs[0].pref;
  const empSel = () => { const lista = S.emps[pref] || []; const casa = casarEmpreiteira(A.empreiteiraAes, lista); return `<select class="i" id="aemp"><option value="">Selecione…</option>${lista.map(e => `<option ${e === casa ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select>${casa ? '' : `<div class="small" style="color:var(--bad);margin-top:4px">Não achei “${esc(A.empreiteiraAes || '?')}” na aba chaves. Escolha a empresa correspondente ou cadastre um código para ela.</div>`}` };
  const ja = aesPendentes(pref).filter(x => x.aes === A.numero).length;
  openLayer(`<div class="ov"><div class="box" style="max-width:820px"><h2>AES ${esc(A.numero)} · ${esc(A.empreiteiraAes || '')}</h2>
    <div class="small muted">Emitida em ${A.data ? dBR(A.data) : '—'} · ${esc(A.orgao || '')} · contrato ${esc(A.contrato || '—')} · CNPJ ${esc(A.cnpj || '—')}</div>
    ${divs.length > 1 ? `<label class="f">Divisão</label><select class="i" id="adiv">${divs.map(s => `<option value="${esc(s.pref)}" ${s.pref === pref ? 'selected' : ''}>${esc(s.div)}</option>`).join('')}</select>` : ''}
    <label class="f">Empreiteira no app</label><div id="aempbox">${empSel()}</div>
    <div style="overflow:auto;margin-top:12px"><table><thead><tr><th>Item</th><th>Projeto</th><th>PEP</th><th>Tipo</th><th>Prazo</th><th style="text-align:right">US</th><th style="text-align:right">Custo</th></tr></thead><tbody>
    ${A.itens.map(it => `<tr><td>${esc(it.item)}</td><td><b>${esc(it.projeto)}</b></td><td>${esc(it.pep)}${it.pepOdd ? `<div class="small muted">${esc(it.pepOdd)}</div>` : ''}</td><td class="small">${esc(it.tipoObra)}</td><td>${it.prazo ? dBR(it.prazo) : '—'}</td><td style="text-align:right">${fmtUs(it.us)}</td><td style="text-align:right">${it.custo != null ? 'R$ ' + it.custo.toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : ''}</td></tr>`).join('')}
    </tbody>${A.totalUs != null ? `<tfoot><tr><td colspan="5"><b>Total</b></td><td style="text-align:right"><b>${fmtUs(A.totalUs)}</b></td><td style="text-align:right"><b>R$ ${(A.totalCusto || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</b></td></tr></tfoot>` : ''}</table></div>
    ${ja ? `<div class="note" style="margin-top:10px">Esta AES já foi registrada. Registrar de novo atualiza os itens (sem duplicar).</div>` : ''}
    <label style="display:flex;gap:8px;align-items:center;margin-top:12px;font-size:13.5px"><input type="checkbox" id="aass" checked style="width:20px;height:20px"> Enviar a AES para a empreiteira assinar no app</label>
    <div class="note ok-note" style="margin-top:10px">Depois de registrar, suba os PDFs dos projetos: o app reconhece cada um pelo número e já preenche empreiteira, AES, PEP, US e prazo.</div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px"><button class="btn ghost" id="ax">Cancelar</button><button class="btn pri" id="aok">Registrar AES (${A.itens.length} projeto${A.itens.length > 1 ? 's' : ''})</button></div></div></div>`);
  $('#adiv') && ($('#adiv').onchange = e => { pref = e.target.value; $('#aempbox').innerHTML = empSel() });
  $('#ax').onclick = closeLayer;
  $('#aok').onclick = async e => {
    const emp = $('#aemp').value; if (!emp) return toast('Escolha a empreiteira', 1);
    const b = e.currentTarget; b.disabled = true; b.textContent = 'Registrando…';
    try {
      const j = await api(sessDe(pref), 'registrarAes', { aes: Object.assign({}, A, { empreiteira: emp }), assinar: $('#aass').checked, pdf: file.size < 15e6 ? { b64: await blobB64(file) } : null });
      closeLayer(); toast(`AES ${A.numero} registrada: ${j.novos} novo(s)${j.atualizados ? ', ' + j.atualizados + ' atualizado(s)' : ''}${j.vinculados ? ', ' + j.vinculados + ' ligado(s) a obras já empenhadas' : ''}${j.docAes ? ' · enviada para a empreiteira assinar' : ''}`);
      await sincronizar(); if (S.view === 'nova') vNova($('#app'));
    } catch (err) { toast(msgServidor(err), 1); b.disabled = false; b.textContent = 'Registrar AES' }
  };
}
function listaAesHtml() {
  const L = []; S.sess.filter(s => s.papel === 'gestor').forEach(s => aesPendentes(s.pref).forEach(a => L.push(Object.assign({ pref: s.pref, div: s.div }, a))));
  if (!L.length) return `<div class="small muted">Nenhum projeto aguardando PDF. Suba uma AES para começar.</div>`;
  const porAes = {}; L.forEach(a => (porAes[a.pref + '|' + a.aes] = porAes[a.pref + '|' + a.aes] || []).push(a));
  return Object.values(porAes).map(G => `<div style="border-top:1px solid var(--ln);padding:8px 0"><div style="display:flex;align-items:center;gap:8px"><b style="flex:1">AES ${esc(G[0].aes)} · ${esc(G[0].empreiteira)}</b><span class="small muted">${G[0].emitidaEm ? dBR(G[0].emitidaEm) : ''}</span><button class="btn sm ghost" data-rmaes="${esc(G[0].aes)}" data-pref="${esc(G[0].pref)}">Remover</button></div>
    <div class="small" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px">${G.map(a => `<span class="chip alt" title="PEP ${esc(a.pep)} · prazo ${a.prazo ? dBR(a.prazo) : '—'}">${esc(a.projeto)} · ${fmtUs(a.us)} US</span>`).join('')}</div></div>`).join('');
}
function vNova(app) {
  if (!souGestor()) { app.innerHTML = `<div class="card empty">Só o gestor pode empenhar obras.</div>`; return }
  if (NOVA && NOVA.modo === 'add') { editorNova(); return }
  NOVA = null;
  app.innerHTML = `<div style="max-width:820px;margin:0 auto;display:grid;gap:14px">
   <div class="card"><h2 style="margin-top:0">1 · Subir a AES</h2>
    <p class="muted" style="margin-top:0">O PDF da AES gerada no empenho. O app lê a empreiteira, o contrato e cada projeto com PEP, US e prazo.</p>
    <label class="drop" id="dropa" style="display:block;cursor:pointer;padding:18px"><input type="file" accept="application/pdf" id="faes" class="hidden"><div style="font-weight:700">Escolher o PDF da AES</div><div class="small muted">ou arraste para cá</div></label>
    <div style="margin-top:12px"><b class="small">Projetos aguardando o PDF</b><div id="aesl" style="margin-top:4px">${listaAesHtml()}</div></div></div>
   <div class="card"><h2 style="margin-top:0">2 · Subir os PDFs dos projetos</h2>
    <p class="muted" style="margin-top:0">Pode selecionar vários de uma vez. Cada um é reconhecido pelo número do projeto e já vem com os dados da AES; você só confere os postes da planta e empenha. Projeto sem AES também funciona: aí os dados são preenchidos à mão.</p>
    <label class="drop" id="drop" style="display:block;cursor:pointer"><input type="file" accept="application/pdf" id="fpdf" class="hidden" multiple><div style="font-size:15px;font-weight:700">Escolher os PDFs dos projetos</div><div class="small muted" style="margin-top:4px">ou arraste os arquivos para cá</div></label>
   </div><div id="prog" class="small muted"></div></div>`;
  const ligar = (drop, inp, fn) => {
    ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over') }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over') }));
    drop.addEventListener('drop', e => fn([...e.dataTransfer.files].filter(f => /pdf$/i.test(f.name) || f.type === 'application/pdf')));
    inp.onchange = e => fn([...e.target.files]);
  };
  ligar($('#dropa'), $('#faes'), fs => fs[0] && processarAes(fs[0]));
  ligar($('#drop'), $('#fpdf'), fs => { if (!fs.length) return; FILA_PDF = fs.slice(1); processarPdf(fs[0]) });
  $$('[data-rmaes]', app).forEach(b => b.onclick = async () => { if (!b.dataset.conf) { b.dataset.conf = 1; b.textContent = 'Confirmar remoção'; return } b.disabled = true; try { await api(sessDe(b.dataset.pref), 'removerAes', { aes: b.dataset.rmaes }); toast('AES removida'); await sincronizar(); vNova(app) } catch (e) { toast(msgServidor(e), 1); b.disabled = false } });
}
let FILA_PDF = [];
function loadScript(src){return new Promise((ok,ko)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>ko(new Error('não carregou '+src));document.head.appendChild(s)})}
/* ===== localização da obra pelo QR code do projeto ===== */
/** Extrai lat/lon de link do Google Maps, "geo:" ou "lat, lon" (mesma regra do servidor). */
function coordsDeTexto(t) {
  try { t = decodeURIComponent(String(t || '')) } catch (e) { t = String(t || '') }
  t = t.replace(/\+/g, ' ');
  const ok = (a, b) => { a = Number(a); b = Number(b); return a < -19 && a > -30 && b < -44 && b > -58 ? { lat: a, lon: b } : null };
  const R = [/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, /[?&](?:q|ll|query|destination)=(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/, /@(-?\d+\.\d+),(-?\d+\.\d+)/, /geo:(-?\d+\.\d+),(-?\d+\.\d+)/];
  for (const re of R) { const m = t.match(re); if (m && ok(m[1], m[2])) return ok(m[1], m[2]) }
  const m = t.match(/(-\d{1,2}[.,]\d{3,})\s*[,; ]\s*(-\d{1,2}[.,]\d{3,})/); return m ? ok(m[1].replace(',', '.'), m[2].replace(',', '.')) : null;
}
/** Procura um QR code na imagem da folha (inteira e depois por quadrantes, que pega QR pequeno). */
async function lerQr(cv) {
  if (!window.jsQR) await loadScript(LIB.jsqr);
  const ctx = cv.getContext('2d'), W = cv.width, H = cv.height, op = { inversionAttempts: 'dontInvert' };
  const tenta = (x, y, w, h) => { const im = ctx.getImageData(x, y, w, h); const r = window.jsQR(im.data, w, h, op); return r && r.data ? r.data : null };
  let r = tenta(0, 0, W, H); if (r) return r;
  const cw = Math.ceil(W * .6), ch = Math.ceil(H * .6);
  for (const [x, y] of [[W - cw, H - ch], [W - cw, 0], [0, H - ch], [0, 0]]) { r = tenta(x, y, cw, ch); if (r) return r }
  return null;
}
async function pdfLib() { if (window.pdfjsLib) return window.pdfjsLib; await loadScript(LIB.pdfw); await loadScript(LIB.pdf); return window.pdfjsLib }
function escolherPdf(cb) { const i = document.createElement('input'); i.type = 'file'; i.accept = 'application/pdf'; i.onchange = () => { const f = i.files[0]; f && cb(f) }; i.click() }
const MAX_FOLHAS = 10;
/** Lê cada página do PDF: texto, postes, estruturas e a imagem da folha. */
async function lerPaginas(file, st) {
  st('Carregando leitor de PDF…'); const lib = await pdfLib();
  st('Lendo o projeto…');
  const buf = await file.arrayBuffer();
  const doc = await lib.getDocument(Object.assign({ data: new Uint8Array(buf.slice(0)) }, PDF_OPTS)).promise;
  const n = Math.min(doc.numPages, MAX_FOLHAS); const pags = [];
  for (let i = 1; i <= n; i++) {
    const pre = n > 1 ? `Folha ${i} de ${n}: ` : '';
    const page = await doc.getPage(i);
    const vp1 = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const items = tc.items.map(i => { const [a, b, , , e, g] = i.transform; const [x, y] = vp1.convertToViewportPoint(e, g); const L = Math.hypot(a, b) || 1; const [x2, y2] = vp1.convertToViewportPoint(e + i.width * a / L, g + i.width * b / L); return { str: i.str, x: Math.min(x, x2), y, w: Math.abs(x2 - x) || i.width, h: L, ang: i.width > .5 ? Math.abs(Math.atan2(y2 - y, x2 - x)) * 180 / Math.PI : 0 } });
    st(pre + 'procurando os postes no desenho…');
    let geo = null; try { geo = geometriaPdf(await page.getOperatorList(), vp1, lib.OPS) } catch (e) { console.warn('geometria', e) }
    const R = analisarTexto(items, vp1.width, vp1.height, PRMAP.c.map(c => c[0]), geo);
    let des = null; try { des = desenhoFolha(R, vp1.width, vp1.height, items) } catch (e) { console.warn('desenho', e) }
    st(pre + 'gerando a imagem da planta…');
    const scale = Math.min(3, 2600 / Math.max(vp1.width, vp1.height));
    const vp = page.getViewport({ scale }); const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    let qr = null;   // QR code com a localização da obra (Google Maps)
    if (!pags.some(p => p.qr)) { st(pre + 'procurando o QR code da localização…'); try { qr = await lerQr(cv) } catch (e) { console.warn('qr', e) } }
    const png = await new Promise(r => cv.toBlob(r, 'image/jpeg', .86));
    cv.width = cv.height = 1; try { page.cleanup() } catch (e) { }
    pags.push({ R, png, qr, des, url: URL.createObjectURL(png), w: Math.round(vp.width), h: Math.round(vp.height) });
  }
  return { pags, total: doc.numPages };
}
/** Junta os postes das folhas; número repetido em outra folha fica só na primeira. */
function juntarPostes(pags, usados, base) {
  const vistos = new Set(usados || []); const postes = []; const rep = [];
  pags.forEach((pg, i) => pg.R.postes.forEach(p => {
    if (vistos.has(p.n)) { rep.push(p.n); return }
    vistos.add(p.n); postes.push({ ...p, nota: p.nota || '', acao: p.acao || '', estruturas: p.estruturas || [], f: (base || 0) + i });
  }));
  return { postes, rep };
}
async function processarPdf(file, obraAdd) {
  let prog = $('#prog');
  if (obraAdd || !prog) { openLayer(`<div class="ov"><div class="box"><h2>Lendo o PDF…</h2><div id="prog" class="small muted"></div></div></div>`); prog = $('#prog') }
  const st = t => { if (prog) prog.textContent = t };
  try {
    let { pags, total } = await lerPaginas(file, st);
    const usados = obraAdd ? (obraAdd.postes || []).map(p => p.n) : [];
    let ignoradas = 0;
    if (obraAdd) {   // folha que já está na obra (todos os postes dela já existem) é ignorada
      const fora = pags.filter(pg => pg.R.postes.length && pg.R.postes.every(p => usados.includes(p.n)));
      ignoradas = fora.length; if (fora.length < pags.length) pags = pags.filter(pg => !fora.includes(pg));
    }
    const J = juntarPostes(pags, usados, 0);
    const campos = {}; pags.forEach(pg => Object.entries(pg.R.campos || {}).forEach(([k, v]) => { if (v && !campos[k]) campos[k] = v }));
    const R0 = pags.find(pg => pg.R.utm) || pags.find(pg => pg.R.ll) || pags.find(pg => pg.R.municipio) || pags[0];
    let municipio = (pags.find(pg => pg.R.municipio) || {}).R?.municipio || '';
    let loc = null; const utm = R0.R.utm || null;
    if (utm) { const ll = utmToLatLon(utm.e, utm.n); if (ll.lat < -22 && ll.lat > -27 && ll.lon < -48 && ll.lon > -55) loc = { lat: +ll.lat.toFixed(6), lon: +ll.lon.toFixed(6), src: 'utm' } }
    if (!loc && R0.R.ll) loc = { lat: +R0.R.ll.lat.toFixed(6), lon: +R0.R.ll.lon.toFixed(6), src: 'coordenada' };
    if (!loc && municipio) { const c = PRMAP.c.find(z => z[0] === municipio); loc = { lat: c[1], lon: c[2], src: 'municipio' } }
    const divs = S.sess.filter(s => s.papel === 'gestor');
    // QR code do projeto (link do Google Maps) é a localização mais confiável; link curto o servidor abre
    const qrTx = (pags.find(pg => pg.qr) || {}).qr; let qrLink = '';
    if (qrTx) {
      let c = coordsDeTexto(qrTx);
      if (!c && /^https?:\/\//i.test(qrTx) && divs[0]) { st('Abrindo o link do QR code…'); try { const j = await api(divs[0], 'localizacao', { texto: qrTx }); c = { lat: j.lat, lon: j.lon } } catch (e) { console.warn('qr link', e) } }
      if (!c && /^https?:\/\//i.test(qrTx)) qrLink = qrTx;   // a ponte (no PC da Copel) abre o link depois
      if (c) loc = { lat: +c.lat.toFixed(7), lon: +c.lon.toFixed(7), src: 'qr' };
    }
    if (!municipio && loc && loc.src !== 'municipio') municipio = await municipioDoPonto(loc.lat, loc.lon).catch(() => '');   // o carimbo não diz: pega pelo ponto
    NOVA = {
      modo: obraAdd ? 'add' : 'novo', obra: obraAdd || null, file, folhas: pags.map(pg => ({ png: pg.png, url: pg.url, w: pg.w, h: pg.h })), des: pags.map(pg => pg.des || null), f: 0,
      postes: J.postes, rep: J.rep, total, ignoradas,
      campos: { ...campos, municipio, empenhoEm: hoje(), pref: obraAdd ? obraAdd.pref : (S.divFiltro && divs.some(s => s.pref === S.divFiltro) ? S.divFiltro : (divs[0] || {}).pref) }, loc, utm, sel: null, divs, link: qrLink
    };
    if (!obraAdd) {
      // número do projeto: vem do carimbo; o nome do arquivo serve de reserva e de conferência
      const doNome = (file.name.match(/(?:^|\D)(\d{6,8})(?=\D|$)/) || [])[1] || '';
      const doPdf = String(NOVA.campos.projeto || '').replace(/\D/g, '');
      if (!doPdf && doNome) { NOVA.campos.projeto = doNome; NOVA.origemProjeto = 'nome' }
      else if (doPdf && doNome && doPdf !== doNome) NOVA.avisoProjeto = `O carimbo diz projeto ${doPdf}, mas o nome do arquivo tem ${doNome}. Confira qual é o certo.`;
      aplicarAes(NOVA);
    }
    closeLayer();
    if (obraAdd) go('nova'); else editorNova();
  } catch (e) { console.error(e); st('Não consegui ler este PDF: ' + (e.message || e)); toast('Erro ao ler o PDF', 1); if (obraAdd) setTimeout(closeLayer, 3500) }
}
/** Completa o empenho com o item da AES do mesmo projeto. */
function aplicarAes(N) {
  const a = aesDoProjeto(N.campos.projeto); if (!a) return;
  N.aesItem = a;
  Object.assign(N.campos, { projeto: String(a.projeto), pref: a.pref, empreiteira: a.empreiteira, aes: a.aes, pep: a.pep || N.campos.pep, us: a.us, prazo: a.prazo || N.campos.prazo, empenhoEm: a.emitidaEm || N.campos.empenhoEm });
}
function aesNotaHtml(N) {
  const a = N.aesItem;
  if (a) return `<div class="note ok-note" style="margin-top:10px">✔ Dados puxados da <b>AES ${esc(a.aes)}</b> (item ${esc(a.item)}): ${esc(a.empreiteira)} · PEP ${esc(a.pep || '—')} · ${fmtUs(a.us)} US · prazo ${a.prazo ? dBR(a.prazo) : '—'}. É só conferir os postes e empenhar.</div>`;
  return `<div class="note" style="margin-top:10px">O projeto ${esc(N.campos.projeto || '(sem número)')} não está em nenhuma AES registrada. Preencha os dados abaixo ou volte e suba a AES primeiro.</div>`;
}
function editorNova() {
  const app = $('#app'); const N = NOVA; const add = N.modo === 'add';
  const emps = [...new Set(S.obras.map(x => x.empreiteira).filter(Boolean))];
  const ja = add ? null : S.obras.find(o => o.projeto === N.campos.projeto);
  const usadosObra = add ? (N.obra.postes || []).map(p => p.n) : [];
  app.innerHTML = `<div class="toolbar"><button class="btn ghost sm" id="vol">← ${add ? 'Voltar à obra' : 'Outro PDF'}</button><h2 style="margin:0">${add ? 'Adicionar folha à obra ' + esc(N.obra.projeto) : 'Conferir projeto ' + esc(N.campos.projeto || '')}</h2><span style="flex:1"></span>
   <button class="btn sm ghost" id="add">+ Adicionar poste</button>${add ? '' : '<button class="btn sm ghost" id="ren">Renumerar</button>'}<button class="btn sm ghost" id="maisf">+ Folha de outro PDF</button><button class="btn sm ghost hidden" id="remf">Remover esta folha</button></div>
   <div class="edlay"><div id="vw"></div>
   <div class="card" style="max-height:calc(100vh - 170px);overflow:auto">
    <div class="note ${N.postes.length ? 'ok-note' : ''}" id="pnote"></div>
    <div class="plist" id="plist"></div>
    <div id="psel"></div>
    ${ja ? `<div class="note" style="margin-top:10px">Já existe uma obra com o projeto ${esc(ja.projeto)}. Salvar vai criar outra obra separada. Para incluir folhas numa obra que já existe, abra a obra e use “+ Adicionar folha”.</div>` : ''}
    ${add ? `<div class="note" style="margin-top:10px;background:#f4f6f9;border-color:var(--ln);color:var(--tx)">As folhas e os postes daqui vão ser acrescentados à obra ${esc(N.obra.projeto)} (hoje com ${N.obra.folhas.length} folha${N.obra.folhas.length > 1 ? 's' : ''} e ${(N.obra.postes || []).length} postes). Número de poste que já existe na obra não é repetido.${N.ignoradas ? ` ${N.ignoradas} folha(s) do PDF já estavam na obra e foram ignoradas.` : ''}</div>`
      : `<div class="note" style="margin-top:10px;background:#f4f6f9;border-color:var(--ln);color:var(--tx)">Localização: ${N.loc ? (N.loc.src === 'qr' ? `QR code do projeto (${N.loc.lat}, ${N.loc.lon})` : N.loc.src === 'utm' ? `coordenada UTM do desenho (${fmt1(N.utm.e)}, ${fmt1(N.utm.n)})` : N.loc.src === 'coordenada' ? `coordenada do desenho (${N.loc.lat}, ${N.loc.lon})` : `centro do município de ${esc(N.campos.municipio)}`) : 'não encontrada no PDF. Informe o município ou ela virá do GPS dos registros.'}</div>`}
    ${N.avisoProjeto ? `<div class="note" style="margin-top:10px;background:#fee2e2;border-color:#fecaca;color:#991b1b">⚠️ ${esc(N.avisoProjeto)}</div>` : ''}${N.origemProjeto === 'nome' ? `<div class="note" style="margin-top:10px">O carimbo não trouxe o número do projeto; usei o do nome do arquivo (${esc(N.campos.projeto)}).</div>` : ''}
    ${add ? '' : `<div id="aesnote">${aesNotaHtml(N)}</div>`}
    <div id="nf" class="${add ? 'hidden' : ''}">${add ? '' : formCampos(N.campos, emps, N.divs)}</div>
    <button class="btn pri" id="salvar" style="width:100%;margin-top:16px;padding:12px">${add ? 'Adicionar à obra' : 'Empenhar obra'}</button>
    <div class="small muted" id="sst" style="margin-top:8px"></div>
   </div></div>`;
  const numUsado = (v, p) => N.postes.some(x => x !== p && x.n === v) || usadosObra.includes(v);
  let ed;
  function mount() {
    if (N.f >= N.folhas.length) N.f = 0;
    const fo = N.folhas[N.f]; const host = hostLimpo('#vw');
    ed = Viewer(host, {
      img: fo.url, iw: fo.w, ih: fo.h, editable: true,
      getMarkers: () => N.postes.filter(p => (p.f || 0) === N.f).map(p => ({ key: String(p.n), label: String(p.n), x: p.x, y: p.y, cls: 'ed' + (p.acao === 'retirar' ? ' ret' : '') + (N.sel === p.n ? ' sel' : '') })),
      onMarker: k => { N.sel = +k; ed.refresh(); side() },
      onMove: (k, p) => { const q = N.postes.find(x => x.n === +k); q.x = +p.x.toFixed(5); q.y = +p.y.toFixed(5); N.sel = +k; ed.refresh(); side() },
      onPlace: p => { const n = Math.max(0, ...N.postes.map(x => x.n), ...usadosObra) + 1; N.postes.push({ n, x: +p.x.toFixed(5), y: +p.y.toFixed(5), nota: '', acao: '', estruturas: [], f: N.f }); N.sel = n; ed.setPlacing(false); ed.refresh(); side() }
    });
    abasFolhas(host, N.folhas.length, N.f, i => `Folha ${i + 1} · ${N.postes.filter(p => (p.f || 0) === i).length}`, i => { N.f = i; N.sel = null; mount(); side() });
    $('#remf').classList.toggle('hidden', N.folhas.length < 2);
  }
  function side() {
    N.postes.sort((a, b) => a.n - b.n);
    const nf = N.folhas.length;
    $('#pnote').innerHTML = (N.postes.length ? `<b>${N.postes.length} postes</b> marcados${nf > 1 ? ` em <b>${nf} folhas</b>` : ' na planta'}${N.postes.some(p => p.acao === 'retirar') ? ` (${N.postes.filter(p => p.acao === 'retirar').length} a retirar, em quadrado)` : ''}. Confira: arraste um número para corrigir a posição, clique para editar ou excluir, e use “+ Adicionar poste” para algum que faltou.` : `<b>Nenhum poste numerado foi encontrado.</b> Use “+ Adicionar poste” e clique na planta sobre cada poste a executar.`)
      + (N.total > MAX_FOLHAS ? `<br>O PDF tem ${N.total} páginas; foram lidas as ${MAX_FOLHAS} primeiras.` : '')
      + (N.rep && N.rep.length ? `<br><span class="small">Poste(s) ${[...new Set(N.rep)].join(', ')} aparece(m) em mais de uma folha (ou já existe(m) na obra): ficou só a primeira marcação.</span>` : '');
    $('#plist').innerHTML = N.postes.map(p => `<span data-n="${p.n}" class="${N.sel === p.n ? 'sel' : ''}" title="${esc((nf > 1 ? 'Folha ' + ((p.f || 0) + 1) + ' · ' : '') + (p.nota || ''))}">${p.n}${p.acao === 'retirar' ? ' ✕' : p.acao === 'modificar' ? ' ±' : p.nota ? ' •' : ''}</span>`).join('');
    $$('#plist span').forEach(s => s.onclick = () => { N.sel = +s.dataset.n; const p = N.postes.find(x => x.n === N.sel); if ((p.f || 0) !== N.f) { N.f = p.f || 0; mount() } ed.focus(p.x, p.y); ed.refresh(); side() });
    const p = N.postes.find(x => x.n === N.sel);
    $('#psel').innerHTML = p ? `<div style="background:#f4f6f9;border-radius:10px;padding:10px;margin-top:10px"><div class="row2"><div><label class="f" style="margin-top:0">Número${nf > 1 ? ` <span class="muted">· folha ${(p.f || 0) + 1}</span>` : ''}</label><input class="i" id="pn" type="number" value="${p.n}"></div><div style="display:flex;align-items:flex-end;justify-content:flex-end"><button class="btn sm" id="pdel" style="background:#fee2e2;color:#991b1b">Excluir poste</button></div></div>
      ${(p.estruturas || []).length ? `<label class="f">Estruturas lidas do PDF</label>${estHtml(p)}` : ''}
      <label class="f">Ação no poste</label><select class="i" id="pacao">${[['', '—'], ['instalar', 'Instalar'], ['retirar', 'Retirar'], ['modificar', 'Modificar (instalar e retirar)']].map(([v, t]) => `<option value="${v}" ${(p.acao || '') === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <label class="f">O que deve ser feito</label><input class="i" id="pnota" value="${esc(p.nota || '')}" placeholder="Ex.: Instalar: B1 · SI-3"></div>` : '';
    if (p) {
      $('#pn').onchange = e => { const v = parseInt(e.target.value, 10); if (!v || numUsado(v, p)) { toast('Número inválido ou repetido', 1); e.target.value = p.n; return } p.n = v; N.sel = v; ed.refresh(); side() };
      $('#pnota').oninput = e => { p.nota = e.target.value };
      $('#pacao').onchange = e => { p.acao = e.target.value; ed.refresh(); side() };
      $('#pdel').onclick = () => { N.postes = N.postes.filter(x => x !== p); N.sel = null; ed.refresh(); side() }
    }
  }
  mount(); side();
  $('#vol').onclick = () => { if (add) { const id = N.obra.id; NOVA = null; go('obra-' + id) } else { FILA_PDF = []; vNova(app) } };
  $('#add').onclick = () => ed.setPlacing(!ed.placing, 'Clique na planta onde fica o novo poste');
  $('#ren') && ($('#ren').onclick = () => { N.postes.sort((a, b) => (a.f || 0) - (b.f || 0) || a.n - b.n).forEach((p, i) => p.n = i + 1); N.rep = []; N.sel = null; ed.refresh(); side(); toast('Postes renumerados de 1 a ' + N.postes.length) });
  $('#maisf').onclick = () => escolherPdf(async f => {
    const sst = $('#sst'); const b = $('#maisf'); b.disabled = true;
    try {
      const r = await lerPaginas(f, t => sst.textContent = t);
      const base = N.folhas.length;
      const J = juntarPostes(r.pags, N.postes.map(p => p.n).concat(usadosObra), base);
      r.pags.forEach(pg => N.folhas.push({ png: pg.png, url: pg.url, w: pg.w, h: pg.h }));
      N.postes.push(...J.postes); N.rep = (N.rep || []).concat(J.rep); N.f = base; N.sel = null;
      sst.textContent = ''; mount(); side(); toast(`${r.pags.length} folha(s) incluída(s) · ${J.postes.length} poste(s) lido(s)`);
    } catch (e) { console.error(e); sst.textContent = ''; toast('Não consegui ler este PDF: ' + (e.message || e), 1) }
    b.disabled = false;
  });
  $('#remf').onclick = e => {
    const b = e.currentTarget;
    if (!b.dataset.conf) { b.dataset.conf = 1; b.textContent = `Confirmar: remover a folha ${N.f + 1} e os postes dela`; b.style.background = '#fee2e2'; setTimeout(() => { if (b.isConnected) { delete b.dataset.conf; b.textContent = 'Remover esta folha'; b.style.background = '' } }, 4000); return }
    delete b.dataset.conf; b.textContent = 'Remover esta folha'; b.style.background = '';
    const f = N.f; N.folhas.splice(f, 1);
    N.postes = N.postes.filter(p => (p.f || 0) !== f).map(p => (p.f || 0) > f ? { ...p, f: p.f - 1 } : p);
    N.f = Math.max(0, f - 1); N.sel = null; mount(); side();
  };
  if (!add) {
    ligarTrocaDivisao($('#nf'));
    const pj = $('[name=projeto]', $('#nf'));
    pj && (pj.onchange = () => { Object.assign(N.campos, lerForm($('#nf'))); delete N.aesItem; aplicarAes(N); $('#nf').innerHTML = formCampos(N.campos, emps, N.divs); $('#aesnote').innerHTML = aesNotaHtml(N); ligarTrocaDivisao($('#nf')); editorNova() });
  }
  if (FILA_PDF.length && !add) $('#sst').textContent = `Depois deste, ${FILA_PDF.length} PDF(s) na fila.`;
  $('#salvar').onclick = add ? salvarFolhasObra : salvarNova;
}
async function salvarNova() {
  const N = NOVA; const v = lerForm($('#nf')); const sst = $('#sst');
  if (!v.projeto) { toast('Informe o número do projeto', 1); return }
  if (!v.empreiteira) { toast('Informe a empreiteira', 1); return }
  if (!v.fiscal) { toast('Escolha o fiscal responsável pela obra', 1); return }
  if (v.us == null) { toast('Informe as US da obra', 1); return }
  if (!N.postes.length) { toast('Marque pelo menos um poste na planta', 1); return }
  const s = sessDe(v.pref || N.campos.pref); delete v.pref;
  if (!s || s.papel !== 'gestor') { toast('Escolha uma divisão em que você é gestor', 1); return }
  const btn = $('#salvar'); btn.disabled = true;
  try {
    let loc = N.loc;
    if (v.municipio && (!loc || loc.src === 'municipio') && v.municipio !== N.campos.municipio) { const c = PRMAP.c.find(z => z[0] === v.municipio); if (c) loc = { lat: c[1], lon: c[2], src: 'municipio' } }
    sst.textContent = 'Preparando arquivos…';
    const plantaB64 = await blobB64(N.folhas[0].png);
    const folhas = []; for (const fo of N.folhas.slice(1)) folhas.push({ b64: await blobB64(fo.png), w: fo.w, h: fo.h });
    const pdfB64 = N.file.size < 25e6 ? await blobB64(N.file) : null;
    sst.textContent = `Enviando para a ${s.div}… (pode levar alguns segundos${folhas.length ? ', são ' + N.folhas.length + ' folhas' : ''})`;
    const obra = Object.assign({}, v, { postes: N.postes.map(p => ({ n: p.n, x: p.x, y: p.y, nota: p.nota || '', acao: p.acao || '', estruturas: p.estruturas || [], f: p.f || 0 })), lat: loc ? loc.lat : '', lon: loc ? loc.lon : '', locOrigem: loc ? loc.src : '', locLink: N.link || '' });
    if ((N.des || []).some(Boolean)) obra.desenho = JSON.stringify({ folhas: N.des });   // para a ponte encaixar o projeto no mapa
    const j = await api(s, 'empenhar', { aesItem: N.aesItem && N.aesItem.pref === s.pref ? N.aesItem.id : null, obra, planta: { b64: plantaB64, w: N.folhas[0].w, h: N.folhas[0].h }, folhas, pdf: pdfB64 ? { b64: pdfB64, nome: N.file.name } : null });
    toast('Obra ' + v.projeto + ' empenhada'); NOVA = null;
    await sincronizar();
    if (FILA_PDF.length) { const f = FILA_PDF.shift(); processarPdf(f) } else go('obra-' + j.id);
  } catch (e) { console.error(e); btn.disabled = false; sst.textContent = ''; toast(msgServidor(e), 1) }
}
async function salvarFolhasObra() {
  const N = NOVA; const o = N.obra; const sst = $('#sst'); const btn = $('#salvar');
  if (!N.folhas.length) { toast('Nenhuma folha para adicionar', 1); return }
  btn.disabled = true;
  try {
    sst.textContent = 'Preparando arquivos…';
    const folhas = []; for (const fo of N.folhas) folhas.push({ b64: await blobB64(fo.png), w: fo.w, h: fo.h });
    sst.textContent = 'Enviando…';
    const j = await api(sessObra(o), 'adicionarFolhas', { id: o.id, folhas, desenho: N.des || [], postes: N.postes.map(p => ({ n: p.n, x: p.x, y: p.y, nota: p.nota || '', acao: p.acao || '', estruturas: p.estruturas || [], f: p.f || 0 })) });
    toast(`${j.folhas} folha(s) e ${j.postes} poste(s) adicionados à obra`); NOVA = null;
    await sincronizar(); go('obra-' + o.id);
  } catch (e) { console.error(e); btn.disabled = false; sst.textContent = ''; toast(msgServidor(e), 1) }
}
function msgServidor(e) {
  const m = (e && e.message) || '';
  if (/tipo inválido|ação desconhecida/.test(m)) return 'O script da planilha está desatualizado: publique o Codigo.gs novo (Implantar → Gerenciar implantações → ✏️ → Nova versão).';
  return e && e.rede ? 'Sem conexão. Tente de novo.' : 'Não foi possível salvar: ' + m;
}

/* ---------- fiscalização pela tela da obra (gestão) ---------- */
const podeFiscalizar = o => ['gestor', 'fiscal'].includes(papelObra(o));
/** Postes executados que ainda não têm aprovação nem reprovação válida. */
/** Pendências de campo antes da medição final (MIT 163101, seção 9: final só com os defeitos corrigidos).
 *  Só lê o que já está no app (aprovações do fiscal); a medição em si continua no GEO/SAP. */
function pendFinal(o) {
  const I = S.idx[o.id]; const rep = [], semAp = [], naoExec = [];
  if (!I) return { rep, semAp, naoExec, pronta: false };
  const keys = (o.postes || []).map(p => 'P' + p.n).concat(I.novos.map(n => n.key));
  for (const k of keys) {
    const st = I.postes.get(k), f = fiscPoste(I, k);
    if (f === 'reprovado') rep.push(k);
    else if (st && st.last && EXEC.has(st.last.tipo)) { if (f !== 'aprovado') semAp.push(k) }
    else if (k[0] === 'P') naoExec.push(k);
  }
  return { rep, semAp, naoExec, pronta: keys.length > 0 && !rep.length && !semAp.length && !naoExec.length };
}
const nomePostes = L => L.slice(0, 6).map(k => k[0] === 'P' ? k.slice(1) : 'novo').join(', ') + (L.length > 6 ? '…' : '');
function pendFinalTxt(o) {
  const p = pendFinal(o); if (p.pronta) return '';
  return [p.rep.length && `<b style="color:var(--bad)">${p.rep.length} reprovado(s) aguardando correção</b> (${nomePostes(p.rep)})`,
    p.semAp.length && `${p.semAp.length} executado(s) sem aprovação (${nomePostes(p.semAp)})`,
    p.naoExec.length && `${p.naoExec.length} não executado(s)`].filter(Boolean).join(' · ');
}
/** Resumo do que mudou em campo (postes novos, alterados e não executados), para o fiscal escrever a
 *  justificativa no BMD do SAP quando a medição passa do autorizado (MIT 163101, seção 9). Só lê os registros da equipe. */
function resumoAlteracoes(o) {
  const I = S.idx[o.id]; if (!I) return '';
  const det = r => { const a = (r.alt || []).filter(Boolean).join(', '); const ob = String(r.obs || '').trim(); return [a, ob && '"' + ob.slice(0, 80) + '"'].filter(Boolean).join(': ') };
  const alt = [], nao = [];
  for (const p of (o.postes || [])) {
    const st = I.postes.get('P' + p.n), l = st && st.last; if (!l) continue;
    if (l.tipo === 'alterado') alt.push('P' + p.n + ' (' + (det(l) || 'sem motivo informado') + ')');
    else if (l.tipo === 'nao') nao.push('P' + p.n + ' (' + (det(l) || 'sem motivo informado') + ')');
  }
  const nov = I.novos.map(n => String(n.desc || 'sem descrição').trim().slice(0, 80));
  return [nov.length && nov.length + ' poste(s) novo(s) fora do projeto: ' + nov.join('; '),
    alt.length && alt.length + ' poste(s) alterado(s): ' + alt.join('; '),
    nao.length && nao.length + ' poste(s) não executado(s): ' + nao.join('; ')].filter(Boolean).join('\n');
}
/* ===== rede: chave que desliga o trecho (calculada pela ponte com a topologia do Denodo) ===== */
const LOC_BOA = ['qr', 'utm', 'coordenada', 'link', 'gps'];
function chaveResumo(o) {
  const c = o.chave;
  if (c && c.chave) return { ok: true, c };
  if (c && c.erro) return { ok: false, tx: 'A ponte não achou a chave: ' + c.erro };
  if (!LOC_BOA.includes(o.locOrigem)) return { ok: false, tx: 'Falta a localização precisa da obra (o PDF não tinha QR code). O gestor informa em “Editar dados” ou ela vem do GPS do primeiro registro em campo.' };
  return { ok: false, tx: 'Aguardando a ponte da rede Copel calcular (roda de 30 em 30 min no horário comercial).' };
}
function chaveHtml(c, curto) {
  return `<b style="font-size:15px">${esc(c.chave)}</b>${c.end ? ` <span class="small muted">· ${esc(c.end)}</span>` : ''}
    <div class="small muted" style="margin-top:2px">alimentador ${esc(c.alim)} · ${esc(c.tronco)} · trecho a ${c.dist} m da obra</div>
    ${c.anel && c.anel.length ? `<div class="small" style="margin-top:4px"><b>Anel</b> · dá para manobrar por: ${c.anel.map(a => `${esc(a.chave)}${a.alim ? ` (alim ${esc(a.alim)})` : ''}`).join(', ')}</div>` : `<div class="small muted">Radial (sem ponto de anel na área desligada)</div>`}
    ${!curto && c.alternativas && c.alternativas.length ? `<div class="small" style="margin-top:4px;color:#92400e">Atenção: outro trecho a ${c.alternativas[0].dist} m${c.alternativas[0].chave ? ` (chave ${esc(c.alternativas[0].chave)})` : ''}. Confira no projeto qual é o certo.</div>` : ''}
    ${!curto && c.cadeia && c.cadeia.length > 1 ? `<div class="small muted" style="margin-top:4px">Até a subestação: ${c.cadeia.map(esc).join(' ← ')}</div>` : ''}`;
}
/** Números no menu lateral: o que espera ação de quem está logado (vermelho) e quantas obras estão em andamento. */
function contadoresMenu() {
  if (!$('#nb-obras')) return;
  const set = (id, n) => { const el = $('#' + id); if (el) el.textContent = n ? String(n) : '' };
  try {
    const A = S.carregado ? ativasIni() : [];
    set('nb-obras', A.length);
    const copel = S.sess.some(s => ['gestor', 'fiscal'].includes(s.papel));
    const pdeP = copel ? pdesIni().filter(d => d.status === 'solicitado').length : 0;
    set('nb-pdes', pdeP);
    set('nb-docs', typeof docsPend === 'function' ? docsPend() : 0);
    const acoes = modsPendentes().length + (copel ? A.filter(o => aFiscalizar(o).length).length : 0);
    set('nb-inicio', acoes);
  } catch (e) { console.warn('contadores', e) }
}

/* ===================== equipe da empreiteira (dono / supervisor): acessos dos encarregados e despacho das obras ===================== */
const equipeMinha = () => S.sess.flatMap(s => (S.raw[s.pref] || {}).equipe || []);
function vEquipe(app) {
  const s = S.sess.find(x => ['dono', 'supervisor_emp'].includes(funcaoDe(x)));
  if (!s) { app.innerHTML = '<div class="fcard empty" style="margin:16px">Só o dono ou o supervisor da empreiteira gerencia a equipe.</div>'; return }
  const E = (S.raw[s.pref] || {}).equipe || [], ativos = E.filter(e => e.ativo);
  const obras = ativasIni().filter(o => o.pref === s.pref).sort((a, b) => String(a.projeto).localeCompare(String(b.projeto)));
  const link = location.origin + location.pathname;
  const msg = e => encodeURIComponent(`Olá, ${e.nome.split(' ')[0]}! Seu acesso ao app Fiscalização de Obras (${s.empresa}):\n${link}\nCódigo: ${e.chave}\nNo celular, abra o link, entre com o código e use "Adicionar à tela inicial".`);
  app.innerHTML = `<div class="hini ${S.mode === 'campo' ? 'campo' : 'gestao'}">${cabecalhoIni(minhaFuncao(), 'equipe')}
   <div class="hsec"><div class="hsec-t">Encarregados · ${esc(s.empresa)} (${ativos.length} ativo(s))</div>
    <div class="fcard"><div style="display:flex;gap:8px"><input class="i" id="encnome" placeholder="Nome do encarregado (ex.: Carlos Lima)" style="flex:1"><button class="btn pri" id="encadd">Criar acesso</button></div>
     <div class="small muted" style="margin-top:6px">O app gera o código de acesso. Mande para ele pelo WhatsApp. O encarregado vê só as obras despachadas para ele (e as que ainda não foram despachadas).</div></div>
    ${E.length ? E.map(e => `<div class="fcard eqc ${e.ativo ? '' : 'off'}"><div class="t"><b>${esc(e.nome)}</b>${e.ativo ? `<span class="chip">${e.obras} obra(s)</span>` : '<span class="chip bad">bloqueado</span>'}</div>
      <div class="small"><code class="cod">${esc(e.chave)}</code> · ${e.ultimoUso ? 'último acesso ' + dBR(e.ultimoUso) : 'ainda não entrou'}</div>
      <div class="eqb">${e.ativo ? `<button class="btn sm ghost" data-cp="${esc(e.chave)}">Copiar código</button><a class="btn sm ghost" style="text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/?text=${msg(e)}">Enviar no WhatsApp</a>` : ''}<button class="btn sm ghost" data-at="${esc(e.chave)}" data-v="${e.ativo ? 0 : 1}">${e.ativo ? 'Bloquear' : 'Reativar'}</button></div></div>`).join('') : vazioIni('Nenhum encarregado cadastrado ainda.')}
   </div>
   <div class="hsec"><div class="hsec-t">Despacho das obras (${obras.filter(o => o.encarregado).length} de ${obras.length} despachada(s))</div>
    ${obras.length ? obras.map(o => { const I = S.idx[o.id]; return `<div class="fcard"><div class="t"><b>${esc(o.projeto)}</b><span class="pct" style="color:var(--or)">${fmt1(I.pct * 100)}%</span></div><div class="s">${esc(o.descricao || '')}${o.municipio ? ' · ' + esc(o.municipio) : ''}${o.prazo ? ' · prazo ' + dBR(o.prazo) : ''}</div>
      <select class="i" data-desp="${esc(o.id)}" style="margin-top:8px"><option value="">— toda a equipe (sem despacho)</option>${ativos.map(e => `<option ${norm(e.nome) === norm(o.encarregado || '') ? 'selected' : ''}>${esc(e.nome)}</option>`).join('')}${o.encarregado && !ativos.some(e => norm(e.nome) === norm(o.encarregado)) ? `<option selected>${esc(o.encarregado)} (bloqueado)</option>` : ''}</select></div>` }).join('') : vazioIni('Nenhuma obra ativa.')}
   </div></div>`;
  $('#encadd').onclick = async e => {
    const nome = $('#encnome').value.trim(); if (nome.length < 3) return toast('Escreva o nome do encarregado', 1);
    const b = e.currentTarget; b.disabled = true;
    try { const j = await api(s, 'criarEncarregado', { nome }); toast(`Acesso criado: ${j.nome} · ${j.chave}`); await sincronizar(); render() } catch (er) { b.disabled = false; toast(msgServidor(er), 1) }
  };
  $$('[data-cp]', app).forEach(b => b.onclick = async () => { await copiarTexto(b.dataset.cp); toast('Código copiado') });
  $$('[data-at]', app).forEach(b => b.onclick = async () => {
    if (b.dataset.v === '0' && !b.dataset.conf) { b.dataset.conf = 1; b.textContent = 'Confirmar bloqueio'; return }
    b.disabled = true;
    try { await api(s, 'ativarEncarregado', { alvo: b.dataset.at, ativo: b.dataset.v === '1' }); toast(b.dataset.v === '1' ? 'Acesso reativado' : 'Acesso bloqueado'); await sincronizar(); render() } catch (er) { b.disabled = false; toast(msgServidor(er), 1) }
  });
  $$('[data-desp]', app).forEach(sel => sel.onchange = async () => {
    sel.disabled = true; const nome = sel.value.replace(/ \(bloqueado\)$/, '');
    try { await api(s, 'despacharObra', { id: sel.dataset.desp, encarregado: nome }); toast(nome ? 'Obra despachada para ' + nome : 'Obra liberada para toda a equipe'); await sincronizar(); render() } catch (er) { sel.disabled = false; toast(msgServidor(er), 1) }
  });
}

/* ===================== BDO (Boletim Diário de Obra) puxado do app Diário de Obra ===================== */
const bdoObra = o => o ? ((S.raw[o.pref] || {}).bdo || []).filter(b => b.obra === o.id).sort((a, b) => String(b.data).localeCompare(String(a.data))) : [];
const LIXO_BDO = t => /^(true|false|padr[aã]o|personalizad[ao]|null|undefined)$/i.test(String(t).trim());
/** Resumo do BDO limpo (também para relatórios buscados pelo servidor antigo). */
function bdoLimpo(b) {
  const r = Object.assign({}, b.resumo || {});
  ['clima', 'maoDeObra', 'equipamentos', 'atividades', 'ocorrencias', 'comentarios'].forEach(k => { r[k] = (Array.isArray(r[k]) ? r[k] : []).filter((t, i, L) => !LIXO_BDO(t) && L.indexOf(t) === i && !(k === 'ocorrencias' && /nada\s*consta|^sem\s*ocorr/i.test(t))) });
  const hm = String(r.horario || '').match(/expedienteInicio\s*:\s*(\d\d:\d\d).*?expedienteFim\s*:\s*(\d\d:\d\d)/i);
  if (hm) r.horario = hm[1] + '–' + hm[2];
  r.equipe = r.maoDeObra.reduce((n, t) => n + (Number((String(t).match(/\((\d+)\)\s*$/) || [])[1]) || 1), 0);
  const idRel = String(b.id || '').replace(/^DO-/, '');
  r.url = r.link || (b.obraDO && idRel && b.obraDO !== 'exemplo' ? `https://web.diariodeobra.app/#/app/obras/${encodeURIComponent(b.obraDO)}/relatorios/${encodeURIComponent(idRel)}` : '');
  const d10 = String(b.data || '').slice(0, 10); r.dt = /^\d{4}-\d\d-\d\d$/.test(d10) ? new Date(d10 + 'T12:00') : null;
  return r;
}
const ICO_CLIMA = t => /chuv|tempest/i.test(t) ? '🌧️' : /nubl|encob/i.test(t) ? '☁️' : /clar|sol|limp/i.test(t) ? '☀️' : '🌤️';
function bdoDiaHtml(b, o) {
  const r = bdoLimpo(b), MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'], SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const st = typeof b.status === 'string' && !/object/i.test(b.status) ? b.status : '';
  const sec = (t, L) => L && L.length ? `<div class="bdx"><span>${t}</span><ul>${L.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '';
  const oc = r.ocorrencias.length;
  const chips = [r.equipe ? `<span title="Equipe">👷 ${r.equipe}</span>` : '', r.fotos ? `<span title="Fotos">📷 ${r.fotos}</span>` : '', r.clima.length ? `<span title="Clima">${ICO_CLIMA(r.clima[0])} ${esc(r.clima[0])}</span>` : '', r.horario ? `<span title="Horário">🕖 ${esc(r.horario)}</span>` : '', r.equipamentos.length ? `<span title="${esc(r.equipamentos.join(' · '))}">🚚 ${r.equipamentos.length}</span>` : ''].filter(Boolean).join('');
  const temMais = [r.maoDeObra, r.equipamentos, r.atividades, r.comentarios, r.ocorrencias].some(L => L.length);
  return `<details class="bdi${oc ? ' oc' : ''}"><summary>
    <div class="bdd">${r.dt ? `<b>${String(r.dt.getDate()).padStart(2, '0')}</b><i>${MES[r.dt.getMonth()]}</i><i>${SEM[r.dt.getDay()]}</i>` : `<b>?</b>`}</div>
    <div class="bdc"><div class="bdt">${r.atividades.length ? esc(r.atividades[0]) : '<span class="muted">Sem atividade lançada</span>'}${r.atividades.length > 1 ? ` <span class="muted">+${r.atividades.length - 1}</span>` : ''}</div>
      ${oc ? `<div class="bdo-oc">⚠ ${esc(r.ocorrencias[0])}${oc > 1 ? ` (+${oc - 1})` : ''}</div>` : ''}
      <div class="bdm">${chips}${st ? `<span class="bds">${esc(st)}</span>` : ''}</div></div>
    ${r.url ? `<a class="bdl" href="${esc(r.url)}" target="_blank" rel="noopener" title="Abrir no Diário de Obra" onclick="event.stopPropagation()">↗</a>` : ''}</summary>
    ${temMais ? `<div class="bde">${sec('Atividades', r.atividades)}${sec('Ocorrências', r.ocorrencias)}${sec('Mão de obra', r.maoDeObra)}${sec('Equipamentos', r.equipamentos)}${sec('Comentários', r.comentarios)}${r.url ? `<a class="btn sm ghost" href="${esc(r.url)}" target="_blank" rel="noopener">Abrir no Diário de Obra ↗</a>` : ''}</div>` : ''}</details>`;
}
function cardBdo(o, el) {
  const L = bdoObra(o), copel = ['gestor', 'fiscal'].includes(papelObra(o));
  const R = L.map(bdoLimpo), comOc = R.filter(r => r.ocorrencias.length).length, eq = R.filter(r => r.equipe);
  const mediaEq = eq.length ? Math.round(eq.reduce((n, r) => n + r.equipe, 0) / eq.length) : 0;
  const obraDO = (L.find(b => b.obraDO && b.obraDO !== 'exemplo') || {}).obraDO;
  const ult = R[0] && R[0].dt ? Math.round((Date.now() - R[0].dt) / 864e5) : null;
  el.innerHTML = `<div class="bdh"><h3>BDO · Diário de Obra</h3>${copel ? '<button class="btn sm ghost" id="bdoat">↻ Atualizar</button>' : ''}</div>
    ${L.length ? `<div class="bdk"><div><b>${L.length}</b><span>dia(s)</span></div><div class="${ult > 3 ? 'warn' : ''}"><b>${ult == null ? '–' : ult === 0 ? 'hoje' : ult + 'd'}</b><span>último BDO</span></div><div class="${comOc ? 'bad' : ''}"><b>${comOc}</b><span>com ocorrência</span></div><div><b>${mediaEq || '–'}</b><span>equipe média</span></div></div>
      ${obraDO ? `<a class="bdlo" href="https://web.diariodeobra.app/#/app/obras/${encodeURIComponent(obraDO)}" target="_blank" rel="noopener">Abrir a obra no Diário de Obra ↗</a>` : ''}
      <div class="bdlist">${L.map(b => bdoDiaHtml(b, o)).join('')}</div>`
    : `<div class="small muted" style="margin-top:6px">Nenhum BDO desta obra ainda. O app busca no Diário de Obra de hora em hora os relatórios com o nº ${esc(String(o.projeto).replace(/\D/g, ''))}.</div>`}`;
  $('#bdoat', el) && ($('#bdoat', el).onclick = async e => {
    const b = e.currentTarget; if (CFG.dev) return toast('No desenvolvimento a busca no Diário de Obra não roda (aqui não há internet para a API). Os BDOs mostrados são de exemplo.');
    b.disabled = true; b.textContent = 'Buscando…';
    try { const j = await api(sessObra(o), 'bdoAtualizar', {}); toast(`Diário de Obra: ${j.ligadas} obra(s) ligada(s), ${j.novos} relatório(s) novo(s)${j.erros && j.erros.length ? ' · ' + j.erros[0] : ''}`, j.erros && j.erros.length && !j.novos); await sincronizar() }
    catch (er) { toast('BDO: ' + msgServidor(er), 1) }
    const c = $('#bdoobra'); c && cardBdo(getObra(o.id), c);
  });
}

/* ===================== TCO: Termo de Conclusão de Obra gerado pelo app ===================== */
const TCO_FEITO = new Set();
/** Vãos entram na conta da conclusão só quando são os do projeto (simulacao_ps) ou quando o campo já marcou algum: a estimativa pela planta não vira pendência. */
const vaosContam = o => { const I = S.idx[o.id]; return !!(I && I.vaosTot && (I.vaosOk || Object.keys(I.vaos || {}).length || vaosObra(o).some(v => v.sim))) };
const vaosFaltam = o => vaosContam(o) ? S.idx[o.id].vaosTot - S.idx[o.id].vaosOk : 0;
function dadosTco(o) {
  const I = S.idx[o.id], dias = Object.keys(I.porDia || {}).sort(), s = sessObra(o) || {};
  const mods = modsObra(o).filter(m => m.status === 'aprovada').flatMap(m => m.itens.map(it => `${MOD_TIPO[it.tipo] || it.tipo}${it.poste ? ' ' + it.poste : ''}${it.desc ? ': ' + it.desc : ''} (aprovada ${dBR(m.analisadoEm)})`));
  const pf = pendFinal(o);
  return {
    div: s.div || '', projeto: o.projeto, pep: o.pep, aes: o.aes, ose: o.ose, descricao: o.descricao, local: [o.local, o.municipio].filter(Boolean).join(' · '),
    empreiteira: o.empreiteira, encarregado: o.encarregado || '', empenho: dBR(o.empenhoEm), prazo: dBR(o.prazo), inicio: dias[0] ? dBR(dias[0]) : '—', fim: dias.length ? dBR(dias[dias.length - 1]) : '—',
    postes: `${I.exec} de ${I.tot} executados · ${I.fis} aprovados pelo fiscal${I.novos.length ? ' · ' + I.novos.length + ' não previsto(s)' : ''}${(o.suprimidos || []).length ? ' · ' + o.suprimidos.length + ' suprimido(s) por modificação' : ''}`,
    vaos: vaosContam(o) ? `${I.vaosOk} de ${I.vaosTot} com cabo lançado` : '',
    us: `${fmtUs(I.usPrev)} previstas · ${fmtUs(I.usExec)} executadas · ${fmtUs(I.usMed)} medidas`,
    mods, pend: [pf.pronta ? '' : pendFinalTxt(o).replace(/<[^>]+>/g, ''), vaosFaltam(o) ? `${vaosFaltam(o)} vão(s) sem registro de cabo lançado` : ''].filter(Boolean).join(' · '), bdo: bdoObra(o).length, anexos: anexosObra(o).map(a => a.tipo + ': ' + a.nome)
  };
}
async function pdfTco(D) {
  const { PDFDocument, StandardFonts, rgb } = await pdfLibA();
  const doc = await PDFDocument.create(), F = await doc.embedFont(StandardFonts.Helvetica), FB = await doc.embedFont(StandardFonts.HelveticaBold);
  let pg = doc.addPage([595.28, 841.89]); const M = 56, W = 595.28 - 2 * M; let y = 841.89 - 60;
  const limpa = t => String(t == null ? '' : t).replace(/[–—]/g, '-').replace(/[“”]/g, '"').replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '');
  const quebra = (t, f, sz, w) => { const out = []; for (const par of limpa(t).split('\n')) { let l = ''; for (const p of par.split(' ')) { const tt = l ? l + ' ' + p : p; if (f.widthOfTextAtSize(tt, sz) > w && l) { out.push(l); l = p } else l = tt } out.push(l) } return out };
  const nova = () => { pg = doc.addPage([595.28, 841.89]); y = 841.89 - 60 };
  const txt = (t, o2 = {}) => { const sz = o2.sz || 10.5, f = o2.b ? FB : F; for (const l of quebra(t, f, sz, o2.w || W)) { if (y < 70) nova(); pg.drawText(l, { x: o2.x || M, y, size: sz, font: f, color: o2.c || rgb(.1, .12, .16) }); y -= sz * 1.45 } };
  const kv = (k, v) => { if (!v) return; if (y < 70) nova(); pg.drawText(limpa(k), { x: M, y, size: 10, font: FB, color: rgb(.35, .38, .45) }); const L = quebra(v, F, 10.5, W - 130); L.forEach((l, i) => { if (y < 70) nova(); pg.drawText(l, { x: M + 130, y, size: 10.5, font: F }); y -= 15 }) };
  pg.drawRectangle({ x: 0, y: 841.89 - 8, width: 595.28, height: 8, color: rgb(.976, .451, .086) });
  txt('COPEL DISTRIBUIÇÃO' + (D.div ? ' · ' + D.div : ''), { sz: 9, b: true, c: rgb(.4, .42, .48) }); y -= 4;
  txt('TERMO DE CONCLUSÃO DE OBRA (TCO)', { sz: 17, b: true }); y -= 2;
  txt('Projeto ' + D.projeto + (D.descricao ? ' · ' + D.descricao : ''), { sz: 11 }); y -= 10;
  kv('PEP', D.pep); kv('AES', D.aes); kv('OSE', D.ose); kv('Local', D.local); kv('Empreiteira', D.empreiteira); kv('Encarregado', D.encarregado);
  kv('Empenho / prazo', D.empenho + ' · prazo ' + D.prazo); kv('Execução', 'de ' + D.inicio + ' a ' + D.fim);
  y -= 6; kv('Postes', D.postes); kv('Vãos', D.vaos); kv('US', D.us); kv('BDO', D.bdo ? D.bdo + ' dia(s) de relatório no Diário de Obra' : '');
  if (D.mods.length) { y -= 8; txt('Modificações de projeto aprovadas', { b: true }); D.mods.forEach(m => txt('- ' + m)) }
  if (D.anexos.length) { y -= 8; txt('Documentos anexos à obra', { b: true }); D.anexos.slice(0, 15).forEach(a => txt('- ' + a)) }
  if (D.pend) { y -= 8; txt('Pendências registradas', { b: true, c: rgb(.7, .1, .1) }); txt(D.pend) }
  y -= 14;
  txt(`Declaramos que a obra do projeto ${D.projeto} foi concluída pela ${D.empreiteira}${D.pend ? ', com as pendências acima,' : ''} conforme o projeto e as modificações aprovadas pela Copel, e que o local foi entregue limpo e em condições de operação. A conclusão física aqui registrada não substitui a medição final (BMD) nem a FF emitidas pela fiscalização no SAP.`, { sz: 10.5 });
  y -= 50; if (y < 140) { nova(); y -= 60 }
  const linha = (x, rot) => { pg.drawLine({ start: { x, y }, end: { x: x + 210, y }, thickness: .8, color: rgb(.4, .4, .45) }); pg.drawText(limpa(rot), { x, y: y - 14, size: 9.5, font: F, color: rgb(.35, .38, .45) }) };
  linha(M, 'Responsável da empreiteira'); linha(M + W - 210, 'Fiscal Copel');
  pg = doc.getPages()[doc.getPageCount() - 1];
  doc.getPages().forEach((p2, i) => p2.drawText(limpa(`Gerado automaticamente pelo app Fiscalização de Obras em ${dBR(hoje())} · página ${i + 1} de ${doc.getPageCount()}`), { x: M, y: 30, size: 8, font: F, color: rgb(.5, .52, .58) }));
  return await doc.save();
}
async function gerarEnviarTco(o, auto) {
  try {
    const bytes = await pdfTco(dadosTco(o));
    const j = await api(sessObra(o), 'enviarDocumento', { obra: o.id, tipo: 'TCO', pdf: { b64: await blobB64(new Blob([bytes], { type: 'application/pdf' })), nome: 'TCO_' + o.projeto + '.pdf' } });
    return j.documento;
  } catch (e) { if (!auto) toast('Não gerou o TCO: ' + msgServidor(e), 1); else console.warn('TCO', e); TCO_FEITO.delete(o.id); return null }
}

/* ===================== vãos (trechos entre postes): o campo marca o cabo lançado ===================== */
const CACHE_VAOS = new Map();
/** Vãos do projeto na planta: árvore mínima entre os postes de cada folha (projeto de rede é radial), preferindo números seguidos. */
function vaosObra(o) {
  const P = (o.postes || []).filter(p => p.x != null && p.y != null), sim = simObra(o), SV = sim && Array.isArray(sim.vaos) ? sim.vaos : [];
  const ck = o.id + ':' + P.map(p => p.n + '@' + p.x + ',' + p.y + ',' + (p.f || 0)).join('|') + '#' + JSON.stringify(SV);
  if (CACHE_VAOS.has(ck)) return CACHE_VAOS.get(ck);
  const out = [];
  // 1º: os vãos reais do projeto, que vêm da simulacao_ps (poste inicial → final) pela ponte
  if (SV.length) {
    const pp = n => P.find(p => String(p.n) === String(n));
    for (const [a, b, m, mat] of SV) {
      const A = pp(a), B = pp(b), [x, y] = +a <= +b ? [A, B] : [B, A];
      if (!A || !B) { out.push({ key: 'V:' + (+a <= +b ? a + '-' + b : b + '-' + a), a: String(+a <= +b ? a : b), b: String(+a <= +b ? b : a), f: -1, m, mat, sim: true }); continue }
      out.push({ key: 'V:' + x.n + '-' + y.n, a: String(x.n), b: String(y.n), f: (x.f || 0) === (y.f || 0) ? (x.f || 0) : -1, x1: x.x, y1: x.y, x2: y.x, y2: y.y, m, mat, sim: true });
    }
    CACHE_VAOS.set(ck, out); return out;
  }
  // sem simulação ainda: estimativa pela planta (árvore mínima)
  const folhas = [...new Set(P.map(p => p.f || 0))];
  for (const f of folhas) {
    const Q = P.filter(p => (p.f || 0) === f), fo = o.folhas[f] || o.folhas[0] || { w: 2000, h: 1400 };
    if (Q.length < 2) continue;
    const d = (a, b) => { const w = Math.hypot((a.x - b.x) * fo.w, (a.y - b.y) * fo.h); return Math.abs(+a.n - +b.n) === 1 ? w * .8 : w };
    const dentro = new Set([0]); const ds = Q.map((q, j) => j ? [d(Q[0], q), 0] : [0, -1]);
    while (dentro.size < Q.length) {
      let m = -1; for (let j = 0; j < Q.length; j++) if (!dentro.has(j) && (m < 0 || ds[j][0] < ds[m][0])) m = j;
      dentro.add(m); const [a, b] = [Q[ds[m][1]], Q[m]];
      const [x, y] = +a.n <= +b.n || isNaN(+a.n) ? [a, b] : [b, a];
      out.push({ key: 'V:' + x.n + '-' + y.n, a: String(x.n), b: String(y.n), f, x1: x.x, y1: x.y, x2: y.x, y2: y.y });
      for (let j = 0; j < Q.length; j++) if (!dentro.has(j)) { const w = d(Q[m], Q[j]); if (w < ds[j][0]) ds[j] = [w, m] }
    }
  }
  CACHE_VAOS.set(ck, out); if (CACHE_VAOS.size > 60) CACHE_VAOS.delete(CACHE_VAOS.keys().next().value);
  return out;
}
function linhasVaos(o, f, sel) {
  const IV = ((S.idx || {})[o.id] || {}).vaos || {};
  return vaosObra(o).filter(v => v.f === f && v.x1 != null).map(v => Object.assign({}, v, { cls: (IV[v.key] && IV[v.key].tipo === 'cabo' ? 'ok' : IV[v.key] && IV[v.key].tipo === 'cabonao' && (IV[v.key].alt || []).length ? 'nao' : '') + (IV[v.key] && IV[v.key].pendente ? ' pend' : '') + (sel === v.key ? ' sel' : '') }));
}
function infoVao(o, k) {
  const IV = ((S.idx || {})[o.id] || {}).vaos || {}, r = IV[k];
  toast(`Vão ${k.slice(2).replace('-', '–')} · ${r && r.tipo === 'cabo' ? 'cabo lançado em ' + dBR(r.dataExec) + (r.nome ? ' por ' + r.nome : '') + ((r.alt || []).length ? ' · ' + r.alt.join(', ') : '') : r && r.tipo === 'cabonao' && (r.alt || []).length ? 'não lançado: ' + r.alt.join(', ') : 'cabo ainda não lançado'}`);
}
/** Campo: toca no vão → cabo previsto lançado, outro cabo lançado, ou não lançado (com motivo). Vai pela fila, como os postes. */
function abrirVao(o, k) {
  const I = S.idx[o.id], r = (I.vaos || {})[k], feito = r && r.tipo === 'cabo', naoFeito = r && r.tipo === 'cabonao' && (r.alt || []).length;
  const v = vaosObra(o).find(v => v.key === k) || {}, cabo = v.mat ? nomeMaterial(v.mat) : '';
  const estado = feito ? `<b style="color:var(--ok)">Cabo lançado</b> em ${dBR(r.dataExec)}${r.nome ? ' · ' + esc(r.nome) : ''}${(r.alt || []).length ? ' · ' + esc(r.alt.join(', ')) : ''}`
    : naoFeito ? `<b style="color:var(--bad)">Não lançado</b>: ${esc(r.alt.join(', '))}${r.obs ? ' · ' + esc(r.obs) : ''}` : '';
  openLayer(`<div class="ov"><div class="box" style="max-width:460px"><h2>Vão ${esc(k.slice(2).replace('-', '–'))}</h2>
    <div class="small" style="margin-bottom:10px;display:grid;gap:3px">${cabo ? `<div>Cabo do projeto: <b>${esc(cabo)}</b></div>` : ''}${v.m ? `<div class="muted">Comprimento no projeto: ${fmt1(v.m)} m</div>` : ''}${estado ? `<div>${estado}</div>` : ''}</div>
    ${feito || naoFeito ? '' : `<div class="vopc">
      <label><input type="radio" name="vq" value="previsto" checked> ${cabo ? `Lançado o cabo do projeto (${esc(cabo)})` : 'Cabo lançado conforme projeto'}</label>
      <label><input type="radio" name="vq" value="outro"> Lançado outro cabo</label>
      <label><input type="radio" name="vq" value="nao"> Não lançado</label></div>
      <div id="voutro" class="hidden"><label class="f">Qual cabo foi lançado?</label><input class="i" id="vcabo" list="vcabos" placeholder="escolha da lista ou escreva"><datalist id="vcabos">${Object.values(MATERIAIS).map(t => `<option value="${esc(t)}">`).join('')}</datalist></div>
      <div id="vnao" class="hidden"><label class="f">Motivo</label><select class="i" id="vmot"><option value="">— escolha —</option>${PENDENCIAS.map(t => `<option>${esc(t)}</option>`).join('')}</select></div>
      <div id="vdata"><label class="f">Data do lançamento</label><input class="i" type="date" id="vdt" value="${hoje()}" max="${hoje()}"></div>
      <label class="f">Observação (opcional)</label><input class="i" id="vobs">`}
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button class="btn ghost" id="vx">Fechar</button><button class="btn ${feito || naoFeito ? 'ghost' : 'pri'}" id="vok">${feito || naoFeito ? 'Desfazer (voltar a pendente)' : 'Salvar'}</button></div></div></div>`);
  $('#vx').onclick = closeLayer;
  $$('[name=vq]').forEach(x => x.onchange = () => { const q = $('[name=vq]:checked').value; $('#voutro').classList.toggle('hidden', q !== 'outro'); $('#vnao').classList.toggle('hidden', q !== 'nao'); $('#vdata').classList.toggle('hidden', q === 'nao') });
  $('#vok').onclick = async () => {
    let tipo = 'cabonao', alt = [], obs = '', data = hoje();
    if (!feito && !naoFeito) {
      const q = $('[name=vq]:checked').value; obs = ($('#vobs').value || '').trim();
      if (q === 'nao') { const m = $('#vmot').value; if (!m) return toast('Escolha o motivo', 1); alt = [m] }
      else { tipo = 'cabo'; data = $('#vdt').value || hoje();
        if (q === 'outro') { const c = ($('#vcabo').value || '').trim(); if (!c) return toast('Diga qual cabo foi lançado', 1); alt = ['Outro cabo: ' + c] } }
    }
    const reg = { id: uid(), obra: o.id, poste: k, tipo, alt, obs, gps: null, dataExec: data, marcadoEm: new Date().toISOString(), nome: S.nome, empresa: empresaCampo(o) };
    const item = { pref: o.pref, registro: reg, fotoB64: null, fotoLocal: null };
    try { await IDB.set('fila:' + reg.id, item) } catch (e) { }
    S.fila.push(item); reindex(); closeLayer(); VIEWER && VIEWER.refresh(); updFbot();
    toast(feito || naoFeito ? 'Vão voltou a pendente' : tipo === 'cabo' ? 'Cabo lançado no vão ' + k.slice(2).replace('-', '–') : 'Vão marcado como não lançado');
    enviarFila();
  };
}
/** Material do cabo (código SAP da simulacao_ps). Os conhecidos ganham nome; o resto aparece pelo código. */
const MATERIAIS = {"20011002": "Cabo Alum. Coberto (XLPE) 35kV 70 mm²", "20011605": "Cabo de Alum. Quadruplex 35 mm²", "20011624": "Cabo CA 2 AWG", "20011643": "Cabo CA 2/0 AWG", "20011647": "Cabo CA 4/0 AWG", "20011665": "Cabo CA 336,4 MCM", "20011693": "Cabo CAA 4 AWG", "20011712": "Cabo CAA 2/0 AWG", "20011716": "Cabo CAA 4/0 AWG", "20009101": "Cabo CAA 336,4 MCM", "20011725": "Cabo Cobre Nu 35 mm²", "20011733": "Cabo Cobre Nu 70 mm²", "20011737": "Cabo Cobre Nu 120 mm²", "20000064": "Cabo Alum. Coberto (XLPE) 15kV 185 mm²", "20000068": "Cabo Alum. Coberto (XLPE) 15kV 35 mm²", "20000092": "Cabo Alum. Coberto (XLPE) 35kV 185 mm²", "20009375": "Cabo Alum. Coberto (XLPE) 15kV 70 mm²", "20009433": "Cabo Alum. Coberto (XLPE) 35kV 120 mm²", "20009698": "Cabo de Alumínio Triplex 35 mm²", "20009716": "Cabo de Alum. Quadruplex 70 mm²", "20009731": "Cabo de Alum. Quadruplex 120 mm²", "20004043": "Cabo CA 3/0 AWG", "20011621": "Cabo CA 4 AWG", "20011629": "Cabo CA 1/0 AWG", "20011683": "Cabo CA 477 MCM", "20011690": "Cabo CAA 6 AWG", "20011696": "Cabo CAA 2 AWG", "20011699": "Cabo CAA 1/0 AWG", "20011719": "Cabo CAA 266,8 MCM", "20011742": "Cabo CAA 397,5 MCM", "20011760": "Fio Cobre Nu 8 AWG", "20011763": "Fio Cobre Nu 6 AWG", "20011766": "Fio Cobre Nu 4 AWG", "20000018": "Cabo Cobre Nu 2 AWG", "20000022": "Cabo Cobre Nu 1/0 AWG", "20000026": "Cabo Cobre Nu 2/0 AWG", "20000030": "Cabo Cobre Nu 4/0 AWG", "20009123": "Cabo Aço 3x2,25 mm (4,87 mm)", "20010792": "Fio Aço 3,09 mm", "20010913": "Cabo CA 6 AWG", "20011519": "Cabo Aço-Alumínio 3x10 AWG", "20009371": "Fio Cobre Nu 16 mm²", "20013801": "Cabo AT AL 3x1x70+70 (CAL) 12/20 kV", "20009673": "Cabo alumínio monopolar 1x300 mm²", "20009659": "Cabo alumínio monopolar 1x240 mm² 0,6/1 kV"};   // Anexo II: condutores padronizados (A) e não padronizados (B) + cabos vistos no GEO
const nomeMaterial = c => MATERIAIS[String(c)] || 'material ' + c;
/** MT, BT ou MT+BT: pela simulacao_ps (km de rede por tensão); sem simulação, pelas estruturas lidas do PDF. */
function tipoRedeObra(o) {
  const r = (simObra(o) || {}).rede;
  if (r && (r.bt || r.mt || r.btmt)) { const mt = r.mt > 0 || r.btmt > 0, bt = r.bt > 0 || r.btmt > 0; return { tx: mt && bt ? 'MT+BT' : mt ? 'MT' : 'BT', de: 'simulação', r } }
  const E = (o.postes || []).flatMap(p => (p.estruturas || []).filter(e => !e.ex).map(e => String(e.t).toUpperCase()));
  if (!E.length) return null;
  const bt = E.some(t => /^S\d/.test(t)), mt = E.some(t => /^(N|B|M|U|T|TT|CE|SI|CF)\d?/.test(t) && !/^S\d/.test(t) || /^TRAFO/.test(t));
  return bt || mt ? { tx: mt && bt ? 'MT+BT' : mt ? 'MT' : 'BT', de: 'PDF' } : null;
}
/* ===================== fotos em massa: o nome do arquivo diz de qual poste é ===================== */
/** "P12.jpg", "poste 12 (2).jpg", "PS-012_frente.jpg", "12.jpg", "12-1.jpeg", "A1.jpg" → poste do projeto (só aceita poste que existe). */
function posteDoNome(nome, o) {
  const base = String(nome || '').replace(/\.[a-z0-9]{2,5}$/i, ''), existe = n => (o.postes || []).find(p => String(p.n).toUpperCase() === String(n).toUpperCase());
  const tenta = [
    /(?:^|[^a-z])(?:ps|pt|p|poste|pst)[\s._#º°-]*0*([0-9]{1,4}|a[0-9]{1,3})(?![0-9])/i,
    /(?:^|[^a-z0-9])(a[0-9]{1,3})(?![0-9])/i,
    /^0*([0-9]{1,4})(?:$|[^0-9])/
  ];
  for (const rx of tenta) { const m = base.match(rx); if (m) { const p = existe(m[1].replace(/^0+(?=\d)/, '')); if (p) return 'P' + p.n } }
  // um único número no nome (sem cara de data ou contador de câmera): só vale se for poste do projeto
  const nums = (base.match(/(?<![0-9])[0-9]{1,4}(?![0-9])/g) || []);
  if (nums.length === 1 && !/^(img|dsc|pxl|wp|vid|photo|foto)[_-]?\d/i.test(base)) { const p = existe(+nums[0]); if (p) return 'P' + p.n }
  return '';
}
let FM = null;
function fotosEmMassa(o) {
  const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.multiple = true;
  i.onchange = async () => {
    const fs = [...i.files]; if (!fs.length) return;
    FM = { obra: o.id, itens: [], st: {} };
    openLayer(`<div class="ov"><div class="box" style="max-width:720px"><h2>Fotos em massa · ${esc(o.projeto)}</h2><div class="small muted" id="fmst">Lendo ${fs.length} foto(s)…</div></div></div>`);
    for (const f of fs) {
      try { const p = await prepFoto(f); FM.itens.push({ nome: f.name, key: posteDoNome(f.name, o), blob: p.blob, url: URL.createObjectURL(p.blob), gps: p.gps, data: p.data }) }
      catch (e) { FM.itens.push({ nome: f.name, erro: true }) }
      const st = $('#fmst'); st && (st.textContent = `Lendo ${FM.itens.length} de ${fs.length}…`);
    }
    telaFotosMassa(o);
  };
  i.click();
}
function telaFotosMassa(o) {
  const F = FM, ok = F.itens.filter(x => !x.erro), achou = ok.filter(x => x.key).length, I = S.idx[o.id];
  const opts = sel => `<option value="">— não identificado (não envia)</option>` + o.postes.map(p => `<option value="P${esc(p.n)}" ${sel === 'P' + p.n ? 'selected' : ''}>Poste ${esc(p.n)}</option>`).join('');
  // o que aconteceu em cada poste reconhecido: pergunta uma vez por poste (várias fotos do mesmo poste = um registro)
  const ks = [...new Set(ok.filter(x => x.key).map(x => x.key))].sort((a, b) => (parseInt(a.slice(1)) || 0) - (parseInt(b.slice(1)) || 0));
  const jaExec = k => { const st = I.postes.get(k); return !!(st && st.last && EXEC.has(st.last.tipo)) };
  ks.forEach(k => { if (!F.st[k]) F.st[k] = { tipo: jaExec(k) ? 'foto' : '', alt: '' } });
  const TP = [['', '— escolha —'], ['conforme', 'Executado conforme projeto'], ['alterado', 'Executado com alteração'], ['nao', 'Não executado'], ['foto', 'Só guardar a foto']];
  const falta = ks.filter(k => !F.st[k].tipo || (['alterado', 'nao'].includes(F.st[k].tipo) && !F.st[k].alt));
  const linha = k => { const v = F.st[k], lst = v.tipo === 'alterado' ? ALTERACOES : v.tipo === 'nao' ? PENDENCIAS : null, n = ok.filter(x => x.key === k).length;
    return `<div class="fmst ${!v.tipo ? 'falta' : ''}"><b>${esc(rotuloPoste(o, k))}</b><span class="small muted">${n} foto(s)${jaExec(k) ? ' · já registrado' : ''}</span>
      <select class="i" data-fst="${k}">${TP.map(([a, t]) => `<option value="${a}" ${v.tipo === a ? 'selected' : ''}>${t}</option>`).join('')}</select>
      ${lst ? `<select class="i" data-falt="${k}"><option value="">— ${v.tipo === 'nao' ? 'motivo' : 'o que mudou'} —</option>${lst.map(t => `<option ${v.alt === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>` : '<span></span>'}</div>` };
  openLayer(`<div class="ov"><div class="box" style="max-width:760px"><h2>Fotos em massa · ${esc(o.projeto)}</h2>
    <div class="small" style="margin-bottom:8px"><b>${achou} de ${ok.length}</b> foto(s) reconhecida(s) pelo nome do arquivo (ex.: <code>P12.jpg</code>, <code>poste 12.jpg</code>, <code>12-1.jpg</code>). Confira e corrija o poste se precisar.</div>
    ${ks.length ? `<div class="fmq"><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><b style="flex:1">Como ficou cada poste?</b><button class="btn sm ghost" id="fmtodos">Todos os não registrados: conforme projeto</button><button class="btn sm ghost" id="fmfoto">Todos: só a foto</button></div>
      <div class="fmsl">${ks.map(linha).join('')}</div></div>` : ''}
    <div class="fmg">${F.itens.map((x, i) => x.erro ? `<div class="fmi bad"><div class="small">${esc(x.nome)}<br>não é uma imagem válida</div></div>` : `<div class="fmi ${x.key ? '' : 'sem'}"><img src="${x.url}"><div class="small" title="${esc(x.nome)}">${esc(x.nome)}</div><select class="i" data-fm="${i}">${opts(x.key)}</select></div>`).join('')}</div>
    <div style="display:flex;gap:8px;justify-content:flex-end;align-items:center;margin-top:14px">${falta.length ? `<span class="small" style="color:var(--bad);flex:1">Falta dizer como ficou ${falta.length} poste(s)</span>` : ''}<button class="btn ghost" id="fmx">Cancelar</button><button class="btn pri" id="fmok" ${falta.length || !achou ? 'disabled' : ''}>Enviar ${achou} foto(s)</button></div></div></div>`);
  $$('[data-fm]').forEach(s => s.onchange = () => { F.itens[+s.dataset.fm].key = s.value; telaFotosMassa(o) });
  $$('[data-fst]').forEach(s => s.onchange = () => { F.st[s.dataset.fst] = { tipo: s.value, alt: '' }; telaFotosMassa(o) });
  $$('[data-falt]').forEach(s => s.onchange = () => { F.st[s.dataset.falt].alt = s.value; telaFotosMassa(o) });
  $('#fmtodos') && ($('#fmtodos').onclick = () => { ks.forEach(k => { if (!jaExec(k)) F.st[k] = { tipo: 'conforme', alt: '' } }); telaFotosMassa(o) });
  $('#fmfoto') && ($('#fmfoto').onclick = () => { ks.forEach(k => F.st[k] = { tipo: 'foto', alt: '' }); telaFotosMassa(o) });
  $('#fmx').onclick = () => { FM = null; closeLayer() };
  $('#fmok').onclick = async e => {
    const L = F.itens.filter(x => !x.erro && x.key); if (!L.length) return toast('Nenhuma foto com poste definido', 1);
    const b = e.currentTarget; b.disabled = true; b.textContent = 'Preparando…';
    let n = 0; const feito = new Set();
    for (const x of L) {
      // primeira foto do poste leva o status escolhido; as outras entram como foto do mesmo poste
      const v = F.st[x.key] || { tipo: 'foto', alt: '' }, tipo = feito.has(x.key) ? 'foto' : v.tipo; feito.add(x.key);
      const reg = { id: uid(), obra: o.id, poste: x.key, tipo, alt: tipo === 'alterado' || tipo === 'nao' ? [v.alt] : [], obs: 'Foto em massa: ' + x.nome, gps: x.gps ? Object.assign({ origem: 'foto' }, x.gps) : null,
        dataExec: x.data && x.data <= hoje() ? x.data : hoje(), marcadoEm: new Date(Date.now() + n).toISOString(), nome: S.nome, empresa: empresaCampo(o) };
      const fotoB64 = await blobB64(x.blob);
      const item = { pref: o.pref, registro: reg, fotoB64, fotoLocal: 'data:image/jpeg;base64,' + fotoB64 };
      try { await IDB.set('fila:' + reg.id, item) } catch (er) { }
      S.fila.push(item); n++;
    }
    const cont = t => ks.filter(k => F.st[k].tipo === t).length;
    FM = null; closeLayer(); reindex(); render(true);
    toast(`${n} foto(s) enviando · ${[cont('conforme') && cont('conforme') + ' conforme', cont('alterado') && cont('alterado') + ' com alteração', cont('nao') && cont('nao') + ' não executado(s)', cont('foto') && cont('foto') + ' só foto'].filter(Boolean).join(' · ')}`);
    enviarFila();
  };
}

/* ===================== anexos da obra (licença, autorização, ART, croqui...) ===================== */
const TIPOS_ANX = ['Licença ambiental', 'Autorização de passagem', 'Autorização da prefeitura / DER', 'ART', 'Croqui', 'Foto', 'Outro'];
const anexosObra = o => o ? S.sess.filter(s => s.pref === o.pref).flatMap(s => (S.raw[s.pref] || {}).anexos || []).filter(a => a.obra === o.id).sort((a, b) => String(b.enviadoEm).localeCompare(String(a.enviadoEm))) : [];
const tamTx = n => n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const iconeAnx = m => /pdf/.test(m) ? '📄' : /^image/.test(m) ? '🖼️' : /sheet|excel|csv/.test(m) ? '📊' : /word|document/.test(m) ? '📝' : '📎';
function anexosHtml(o) {
  const L = anexosObra(o), s = sessObra(o) || {};
  const pode = a => s.papel === 'gestor' || (s.papel === 'empreiteira' ? norm(a.empresa) === norm(s.empresa) : a.empresa === 'Copel');
  if (!L.length) return '<div class="small muted" style="margin-top:6px">Nenhum anexo. Guarde aqui licença, autorização de passagem, ART, croqui e o que mais a obra precisar: a Copel e a empreiteira veem.</div>';
  return `<div class="anxl">${L.map(a => `<div class="anx"><button class="anxa" data-ab="${esc(a.id)}" title="Abrir"><span class="ic">${iconeAnx(a.mime)}</span><span style="min-width:0"><b>${esc(a.nome)}</b><span class="small muted">${esc(a.tipo)} · ${tamTx(a.tamanho)} · ${dBR(a.enviadoEm)} · ${esc(a.enviadoPor || a.empresa)}${a.empresa && a.enviadoPor ? ' (' + esc(a.empresa) + ')' : ''}</span>${a.obs ? `<span class="small">${esc(a.obs)}</span>` : ''}</span></button>${pode(a) ? `<button class="btn sm ghost" data-ar="${esc(a.id)}" title="Remover">×</button>` : ''}</div>`).join('')}</div>`;
}
function formAnexoHtml() {
  return `<div class="anxf"><select class="i" id="anxtp">${TIPOS_ANX.map(t => `<option>${esc(t)}</option>`).join('')}</select><input class="i" id="anxobs" placeholder="observação (opcional): nº da licença, validade…"><label class="btn sm pri" style="text-align:center;cursor:pointer">+ Escolher arquivo(s)<input type="file" id="anxfile" multiple hidden></label><div class="small muted" id="anxst"></div></div>`;
}
function ligarAnexos(o, root, depois) {
  const st = $('#anxst', root);
  $('#anxfile', root) && ($('#anxfile', root).onchange = async e => {
    const fs = [...e.target.files]; if (!fs.length) return;
    const tipo = $('#anxtp', root).value, obs = $('#anxobs', root).value;
    let ok = 0;
    for (const f of fs) {
      if (f.size > 15 * 1048576) { toast(`${f.name}: maior que 15 MB`, 1); continue }
      st.textContent = `Enviando ${f.name}…`;
      try { await api(sessObra(o), 'enviarAnexo', { obra: o.id, tipo, obs, nome: f.name, mime: f.type || 'application/octet-stream', b64: await blobB64(f), nomePessoa: S.nome }); ok++ }
      catch (er) { toast(`${f.name}: ${er.rede ? 'sem sinal, tente de novo com internet' : msgServidor(er)}`, 1) }
    }
    st.textContent = ''; if (ok) { toast(ok + ' anexo(s) guardado(s)'); await sincronizar(); depois() }
  });
  $$('[data-ab]', root).forEach(b => b.onclick = async () => {
    const a = anexosObra(o).find(x => x.id === b.dataset.ab); if (!a) return; b.disabled = true;
    try {
      const j = await api(sessObra(o), 'anexoArq', { id: a.id });
      const blob = new Blob([b64Bytes(j.b64)], { type: j.mime || a.mime }), url = URL.createObjectURL(blob);
      if (/^image/.test(blob.type)) lightbox(url);
      else { const w = window.open(url, '_blank'); if (!w) { const el = document.createElement('a'); el.href = url; el.download = a.nome; document.body.appendChild(el); el.click(); el.remove() } }
      setTimeout(() => URL.revokeObjectURL(url), 120000);
    } catch (er) { toast('Não abriu: ' + msgServidor(er), 1) }
    b.disabled = false;
  });
  $$('[data-ar]', root).forEach(b => b.onclick = async () => {
    if (!b.dataset.conf) { b.dataset.conf = 1; b.textContent = 'Remover?'; return }
    b.disabled = true;
    try { await api(sessObra(o), 'removerAnexo', { id: b.dataset.ar }); toast('Anexo removido'); await sincronizar(); depois() } catch (er) { b.disabled = false; toast(msgServidor(er), 1) }
  });
}
function cardAnexos(o, el) {
  const n = anexosObra(o).length;
  el.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><h3 style="margin:0">Anexos da obra${n ? ' · ' + n : ''}</h3><button class="btn sm ghost" id="anxadd">+ Anexar</button></div>
    <div id="anxfw" hidden>${formAnexoHtml()}</div>${anexosHtml(o)}`;
  $('#anxadd', el).onclick = () => { $('#anxfw', el).hidden = !$('#anxfw', el).hidden };
  ligarAnexos(o, el, () => { const c = $('#anxobra'); c && cardAnexos(getObra(o.id), c) });
}
function painelAnexos(o) {
  openLayer(`<div class="ov"><div class="box" style="max-width:560px"><div style="display:flex;justify-content:space-between;align-items:center"><h2 style="margin:0">Anexos · ${esc(o.projeto)}</h2><button class="btn sm ghost" id="ax">×</button></div>
    ${formAnexoHtml()}${anexosHtml(o)}</div></div>`);
  $('#ax').onclick = () => { closeLayer(); render() };
  ligarAnexos(o, $('#layer'), () => painelAnexos(getObra(o.id)));
}

/* ===================== modificações de projeto (empreiteira propõe em campo, Copel aprova) ===================== */
let PLACE_CB = null, MODF = null;
const todasMods = () => S.sess.flatMap(s => ((S.raw[s.pref] || {}).mods || []).map(m => Object.assign({ pref: s.pref }, m, { itens: Array.isArray(m.itens) ? m.itens : [], fotos: Array.isArray(m.fotos) ? m.fotos : [] })));
const modsObra = o => o ? todasMods().filter(m => m.obra === o.id && m.pref === o.pref).sort((a, b) => String(b.propostoEm).localeCompare(String(a.propostoEm))) : [];
const modsPendentes = () => todasMods().filter(m => m.status === 'proposta' && getObra(m.obra) && ['gestor', 'fiscal'].includes((sessDe(m.pref) || {}).papel));
const MOD_TIPO = { suprimir: 'Suprimir poste', deslocar: 'Deslocar poste', acrescentar: 'Acrescentar poste', alterar: 'Alterar estrutura / material' };
const MOD_ST = { proposta: ['aguardando a Copel', '#7e22ce', '#f3e8ff'], aprovada: ['aprovada', '#15803d', '#dcfce7'], reprovada: ['reprovada', '#b91c1c', '#fee2e2'] };
function modItemTx(it) {
  const onde = it.x != null ? ' · marcado na planta' + (it.folha ? ' (folha ' + (it.folha + 1) + ')' : '') : '';
  const gps = it.gps ? ' · GPS ±' + (it.gps.precisao || '?') + ' m' : '';
  return `<b>${esc(MOD_TIPO[it.tipo] || it.tipo)}</b>${it.poste ? ' ' + esc(it.poste) : ''}${it.desc ? ' — ' + esc(it.desc) : ''}<span class="muted">${onde}${gps}</span>`;
}
function modHtml(o, m) {
  const st = MOD_ST[m.status] || [m.status, '#334155', '#f1f5f9'];
  const sess = sessObra(o) || {}, analisa = m.status === 'proposta' && ['gestor', 'fiscal'].includes(sess.papel);
  const cancela = m.status === 'proposta' && sess.papel === 'empreiteira';
  return `<div class="modc" data-mod="${esc(m.id)}"><div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline"><span class="small muted">${dBR(m.propostoEm)} · ${esc(m.propostoPor || '')}${m.empresa ? ' · ' + esc(m.empresa) : ''}</span><span class="chip" style="background:${st[2]};color:${st[1]}">${st[0]}</span></div>
   <ul class="modl">${m.itens.map(it => `<li>${modItemTx(it)}</li>`).join('')}</ul>
   <div class="small"><b>Justificativa:</b> ${esc(m.justificativa || '')}</div>
   ${m.fotos.length ? `<div class="modf">${m.fotos.map(id => `<img loading="lazy" data-id="${esc(id)}" data-full="${esc(driveImg(id, 1600))}" src="${esc(driveImg(id, 240))}">`).join('')}</div>` : ''}
   ${m.status === 'reprovada' && m.motivo ? `<div class="small" style="color:#b91c1c;margin-top:4px"><b>Motivo:</b> ${esc(m.motivo)}</div>` : ''}
   ${m.status === 'aprovada' && m.analisadoPor ? `<div class="small muted" style="margin-top:4px">Aprovada por ${esc(m.analisadoPor)} em ${dBR(m.analisadoEm)}</div>` : ''}
   ${analisa ? `<div class="modact"><button class="btn sm" data-ap="${esc(m.id)}" style="background:var(--ok);color:#fff">Aprovar e aplicar no projeto</button><button class="btn sm ghost" data-rp="${esc(m.id)}">Reprovar</button></div>` : ''}
   ${cancela ? `<div class="modact"><button class="btn sm ghost" data-cx="${esc(m.id)}">Cancelar proposta</button></div>` : ''}</div>`;
}
function ligarMods(o, root, depois) {
  $$('.modf img', root).forEach(im => { imgFallback(im); im.onclick = () => lightbox(im.dataset.full, im.dataset.id) });
  const enviar = async (b, acao, dados, okTx) => { b.disabled = true; try { await api(sessObra(o), acao, dados); toast(okTx); await sincronizar(); depois && depois() } catch (e) { b.disabled = false; toast(msgServidor(e), 1) } };
  $$('[data-ap]', root).forEach(b => b.onclick = () => {
    if (!b.dataset.conf) { b.dataset.conf = 1; b.textContent = 'Confirmar: o projeto será alterado'; return }
    enviar(b, 'analisarModificacao', { id: b.dataset.ap, decisao: 'aprovar', nome: S.nome }, 'Modificação aprovada e aplicada no projeto');
  });
  $$('[data-rp]', root).forEach(b => b.onclick = () => {
    const box = b.closest('.modc'); if ($('.modmot', box)) return;
    const d = document.createElement('div'); d.className = 'modmot';
    d.innerHTML = `<textarea class="i" rows="2" placeholder="Motivo da reprovação (a empreiteira vai ver)"></textarea><button class="btn sm" style="background:var(--bad);color:#fff;margin-top:6px">Reprovar</button>`;
    box.appendChild(d); $('textarea', d).focus();
    $('button', d).onclick = e => enviar(e.currentTarget, 'analisarModificacao', { id: b.dataset.rp, decisao: 'reprovar', motivo: $('textarea', d).value, nome: S.nome }, 'Modificação reprovada');
  });
  $$('[data-cx]', root).forEach(b => b.onclick = () => enviar(b, 'cancelarModificacao', { id: b.dataset.cx }, 'Proposta cancelada'));
}
/** Cartão na página da obra (gestão). */
function cardMods(o, el) {
  const L = modsObra(o), pend = L.filter(m => m.status === 'proposta').length, copel = papelObra(o) !== 'empreiteira';
  const pode = copel ? ['gestor', 'fiscal'].includes(papelObra(o)) : true;
  el.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h3 style="margin:0">Modificações de projeto${pend ? ` <span class="chip" style="background:#f3e8ff;color:#7e22ce">${pend} aguardando</span>` : ''}</h3>
    ${pode ? `<button class="btn sm ghost" id="modnova">${copel ? '+ Lançar modificação' : '+ Propor modificação'}</button>` : ''}</div>
   ${L.length ? L.slice(0, 6).map(m => modHtml(o, m)).join('') : `<div class="small muted" style="margin-top:6px">${copel ? 'Nenhuma. Quando a empreiteira propuser uma mudança (suprimir, deslocar ou acrescentar poste, trocar estrutura), ela aparece aqui para aprovar.' : 'Nenhuma. Se em campo o projeto precisar mudar, proponha aqui; a Copel aprova antes de valer.'}</div>`}
   ${L.length > 6 ? `<div class="small muted">+ ${L.length - 6} anterior(es)</div>` : ''}`;
  ligarMods(o, el, () => { const c = $('#modsobra'); c && cardMods(getObra(o.id), c) });
  $('#modnova') && ($('#modnova').onclick = () => formMod(o));
}
/** Campo (celular): lista + botão de propor, numa tela por cima da planta. */
function painelMods(o) {
  const L = modsObra(o);
  openLayer(`<div class="ov"><div class="box" style="max-width:560px"><div style="display:flex;justify-content:space-between;align-items:center"><h2 style="margin:0">Modificações · ${esc(o.projeto)}</h2><button class="btn sm ghost" id="mx">×</button></div>
    <button class="btn pri" id="modnova" style="width:100%;margin:12px 0">${souCopel() ? '+ Lançar modificação' : '+ Propor modificação de projeto'}</button>
    <div id="modlist">${L.length ? L.map(m => modHtml(o, m)).join('') : '<div class="small muted">Nenhuma modificação nesta obra.</div>'}</div></div></div>`);
  $('#mx').onclick = closeLayer;
  $('#modnova').onclick = () => formMod(o);
  ligarMods(o, $('#layer'), () => painelMods(getObra(o.id)));
}
function formMod(o, manter) {
  if (!manter || !MODF || MODF.obra !== o.id) MODF = { obra: o.id, itens: [], just: '', fotos: [] };
  const F = MODF, copel = souCopel() && papelObra(o) !== 'empreiteira';
  const opts = sel => `<option value="">poste…</option>` + o.postes.map(p => `<option ${String(sel) === String(p.n) ? 'selected' : ''}>${esc(p.n)}</option>`).join('');
  const itemHtml = (it, i) => `<div class="modi"><div style="display:flex;justify-content:space-between;align-items:center"><b>${i + 1}. ${esc(MOD_TIPO[it.tipo])}</b><button class="btn sm ghost" data-del="${i}">remover</button></div>
    ${it.tipo !== 'acrescentar' ? `<select class="i" data-pn="${i}">${opts(it.poste)}</select>` : ''}
    ${it.tipo === 'suprimir' ? '' : `<input class="i" data-ds="${i}" value="${esc(it.desc || '')}" placeholder="${it.tipo === 'alterar' ? 'o que muda (ex.: estrutura N3 por N4, poste 11/300 por 12/400)' : it.tipo === 'acrescentar' ? 'estrutura / tipo do poste novo' : 'detalhe (opcional): ex. 8 m para frente por causa da entrada da garagem'}">`}
    ${it.tipo === 'deslocar' || it.tipo === 'acrescentar' ? `<div class="modloc"><button class="btn sm ghost" data-pl="${i}">📍 ${it.x != null ? 'Marcado na planta ✓ (trocar)' : 'Marcar na planta'}</button><button class="btn sm ghost" data-gp="${i}">🛰️ ${it.gps ? 'GPS ✓ ±' + (it.gps.precisao || '?') + ' m' : 'Usar meu GPS aqui'}</button></div>` : ''}</div>`;
  openLayer(`<div class="ov"><div class="box" style="max-width:560px"><h2>${copel ? 'Lançar' : 'Propor'} modificação · ${esc(o.projeto)}</h2>
    <div class="small muted" style="margin-bottom:8px">${copel ? 'Lançada pela Copel, a modificação já vale ao salvar.' : 'A Copel (fiscal ou gestor) analisa. Enquanto isso o projeto continua como está.'}</div>
    <div id="mitens">${F.itens.map(itemHtml).join('')}</div>
    <div class="modtipos">${Object.entries(MOD_TIPO).map(([k, t]) => `<button class="btn sm ghost" data-tp="${k}">+ ${esc(t)}</button>`).join('')}</div>
    <label class="f">Justificativa</label><textarea class="i" id="mjust" rows="3" placeholder="Por que precisa mudar? (ex.: proprietário não autorizou, interferência com rede de água, terreno não permite)">${esc(F.just)}</textarea>
    <label class="f">Fotos (até 4)</label><input type="file" accept="image/*" multiple id="mfotos"><div class="modf" id="mprev">${F.fotos.map(f => `<img src="${f.url}">`).join('')}</div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px"><button class="btn ghost" id="mcx">Cancelar</button><button class="btn pri" id="mok">${copel ? 'Salvar e aplicar' : 'Enviar para a Copel'}</button></div></div></div>`);
  const ler = () => { F.just = $('#mjust').value; $$('[data-pn]').forEach(e => F.itens[+e.dataset.pn].poste = e.value); $$('[data-ds]').forEach(e => F.itens[+e.dataset.ds].desc = e.value) };
  $$('[data-tp]').forEach(b => b.onclick = () => { ler(); F.itens.push({ tipo: b.dataset.tp }); formMod(o, true) });
  $$('[data-del]').forEach(b => b.onclick = () => { ler(); F.itens.splice(+b.dataset.del, 1); formMod(o, true) });
  $$('[data-pl]').forEach(b => b.onclick = () => {
    ler(); const i = +b.dataset.pl; closeLayer();
    if (!VIEWER || VIEWER.obraId !== o.id) { toast('Abra a planta da obra para marcar', 1); return formMod(o, true) }
    PLACE_CB = p => { Object.assign(F.itens[i], { x: +p.x.toFixed(5), y: +p.y.toFixed(5), folha: FOLHA }); formMod(o, true) };
    VIEWER.setPlacing(true, F.itens[i].tipo === 'acrescentar' ? 'Toque na planta onde vai o poste novo' : 'Toque na planta na posição nova do poste');
  });
  $$('[data-gp]').forEach(b => b.onclick = async () => { ler(); b.disabled = true; b.textContent = 'Pegando o GPS…'; const g = await pegarGps(); if (!g) { toast('Não consegui o GPS. Confira a permissão de localização.', 1); b.disabled = false; return } F.itens[+b.dataset.gp].gps = g; formMod(o, true) });
  $('#mfotos').onchange = async e => {
    ler(); for (const f of [...e.target.files].slice(0, 4 - F.fotos.length)) { try { const p = await prepFoto(f); F.fotos.push({ blob: p.blob, url: URL.createObjectURL(p.blob) }) } catch (er) { toast('Foto inválida: ' + f.name, 1) } }
    formMod(o, true);
  };
  $('#mcx').onclick = () => { MODF = null; closeLayer() };
  $('#mok').onclick = async e => {
    ler(); const b = e.currentTarget;
    if (!F.itens.length) return toast('Inclua pelo menos uma alteração', 1);
    const falta = F.itens.findIndex(it => (it.tipo !== 'acrescentar' && !it.poste) || ((it.tipo === 'deslocar' || it.tipo === 'acrescentar') && it.x == null && !it.gps) || ((it.tipo === 'alterar' || it.tipo === 'acrescentar') && !String(it.desc || '').trim()));
    if (falta >= 0) return toast(`Complete o item ${falta + 1}: ${F.itens[falta].tipo !== 'acrescentar' && !F.itens[falta].poste ? 'escolha o poste' : (F.itens[falta].x == null && !F.itens[falta].gps && F.itens[falta].tipo !== 'alterar') ? 'marque na planta ou pelo GPS' : 'descreva o que muda'}`, 1);
    if (F.just.trim().length < 5) return toast('Escreva a justificativa', 1);
    b.disabled = true; b.textContent = 'Enviando…';
    try {
      const fotos = []; for (const f of F.fotos) fotos.push({ b64: await blobB64(f.blob) });
      const j = await api(sessObra(o), 'proporModificacao', { obra: o.id, itens: F.itens, justificativa: F.just, fotos, nome: S.nome });
      MODF = null; closeLayer(); toast(j.status === 'aprovada' ? 'Modificação aplicada no projeto' : 'Proposta enviada para a Copel');
      await sincronizar(); render();
    } catch (er) { b.disabled = false; b.textContent = copel ? 'Salvar e aplicar' : 'Enviar para a Copel'; toast(er.rede ? 'Sem sinal: a proposta precisa de internet para enviar. Tente de novo quando tiver sinal.' : msgServidor(er), 1) }
  };
}
/** Toque num poste suprimido ou numa marcação proposta: explica, não abre registro. */
function infoMarcaMod(k) {
  if (!k || !/^(S|M):/.test(k)) return false;
  if (k.startsWith('S:')) toast('Poste ' + k.slice(2) + ' suprimido por modificação de projeto aprovada');
  else { const [, id, i] = k.split(':'); const m = todasMods().find(x => x.id === id); const it = m && m.itens[+i]; toast(it ? (MOD_TIPO[it.tipo] + (it.poste ? ' ' + it.poste : '') + ' · aguardando a Copel') : 'Modificação aguardando a Copel') }
  return true;
}

/* ---------- encaixe do projeto no mapa à mão: 2 postes da planta marcados no satélite ---------- */
async function encaixeManual(o) {
  const Lf = await carregarLeaflet();
  const cont = {}; (o.postes || []).forEach(p => cont[p.f || 0] = (cont[p.f || 0] || 0) + 1);
  let fe = +Object.keys(cont).sort((a, b) => cont[b] - cont[a])[0] || 0, pares = [], esperando = null, vw = null;
  openLayer(`<div class="ov enc" id="encov"><div class="encbox">
    <div class="enchd"><b>Encaixar o projeto ${esc(o.projeto)} no mapa</b><span style="flex:1"></span><button class="btn sm ghost" id="encx">Fechar</button></div>
    <div class="encpasso" id="encpasso"></div>
    <div class="encgrid"><div id="encvw"></div><div id="encmap"></div></div>
    <div class="encft"><span id="encinfo" class="small muted" style="flex:1"></span><button class="btn sm ghost" id="encre">Recomeçar</button><button class="btn sm pri" id="encok" disabled>Salvar encaixe</button></div></div></div>`);
  const fecha = () => { try { mp.remove() } catch (e) { } closeLayer() };
  $('#encx').onclick = fecha;
  // mapa (satélite por padrão; a rede de 1 km por cima ajuda a achar o poste certo)
  const mp = Lf.map('encmap', { zoomControl: false, zoomSnap: .5, maxZoom: 20 }); Lf.control.zoom({ position: 'bottomright' }).addTo(mp);
  const sat = Lf.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 20, maxNativeZoom: 17, attribution: 'Esri World Imagery' }).addTo(mp);
  const ruas = Lf.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 20, maxNativeZoom: 19, attribution: '© OpenStreetMap' });
  Lf.control.layers({ 'Satélite': sat, 'Mapa': ruas }, null, { position: 'topright' }).addTo(mp);
  const pt = posObra(o), PG = o.projGeo && o.projGeo.postes ? o.projGeo.postes : null;
  if (PG) mp.fitBounds(PG.map(q => [q[1], q[2]]), { padding: [40, 40], maxZoom: 18 }); else if (pt) mp.setView([+pt.lat, +pt.lon], 17); else mp.setView([-24.9, -51.5], 7);
  const cv = Lf.canvas({ padding: .5 }), prev = Lf.layerGroup().addTo(mp);
  if (o.rede) redeDaObra(o).then(R => {
    (R.t || []).forEach(t => Lf.polyline(t[3], { renderer: cv, color: '#e2e8f0', weight: 2, opacity: .9, interactive: false }).addTo(mp));
    (R.p || []).forEach(([la, lo]) => Lf.circleMarker([la, lo], { renderer: cv, radius: 2.5, color: '#0f172a', weight: 1, fillColor: '#fff', fillOpacity: 1, interactive: false }).addTo(mp));
  }).catch(() => { });
  // planta da folha escolhida
  const fo = () => o.folhas[fe] || o.folhas[0];
  const postesF = () => (o.postes || []).filter(p => (p.f || 0) === fe && p.x != null);
  const montar = () => {
    const F = fo(), W = Math.max(F.w, F.h), host = $('#encvw'), nw = document.createElement('div'); nw.id = 'encvw'; host.replaceWith(nw);
    vw = Viewer(nw, { img: driveImg(F.id, W), imgAlt: driveImg2(F.id, W), iw: F.w, ih: F.h, fitMarkers: true,
      getMarkers: () => markersObra(o, null, fe).filter(m => m.key.startsWith('P')).map(m => { const n = m.key.slice(1), i = pares.findIndex(p => String(p.n) === n); return Object.assign({}, m, { cls: (i >= 0 ? 'fis encsel' : String(esperando) === n ? 'alt encsel' : 'pend') }) }),
      onMarker: k => {
        if (!k.startsWith('P')) return; const n = k.slice(1);
        if (pares.length >= 2) return toast('Já tem os 2 postes. Arraste os marcadores no mapa ou clique em Recomeçar.');
        if (pares.some(p => String(p.n) === n)) return toast('Esse poste já foi marcado: escolha outro, de preferência na outra ponta.');
        esperando = n; vw.refresh(); passo();
      } });
    abasFolhas(nw, o.folhas.length, fe, i => `Folha ${i + 1} · ${(o.postes || []).filter(p => (p.f || 0) === i).length}`, i => { if (pares.length) return toast('Recomece para trocar de folha'); fe = i; montar(); passo() });
  };
  const mkIcon = n => Lf.divIcon({ className: 'encmk', html: `<b>${esc(n)}</b>`, iconSize: [26, 26], iconAnchor: [13, 13] });
  mp.on('click', e => {
    if (esperando == null) return toast(pares.length >= 2 ? 'Arraste os marcadores azuis para ajustar.' : 'Primeiro toque no poste na planta.');
    const par = { n: esperando, la: e.latlng.lat, lo: e.latlng.lng };
    par.mk = Lf.marker(e.latlng, { icon: mkIcon(par.n), draggable: true }).addTo(mp).on('dragend', ev => { const q = ev.target.getLatLng(); par.la = q.lat; par.lo = q.lng; previa() });
    pares.push(par); esperando = null; vw.refresh(); passo(); previa();
  });
  let res = null;
  const calcula = () => {
    if (pares.length < 2) return null;
    const F = fo(), la0 = pares[0].la, lo0 = pares[0].lo, ck = Math.cos(la0 * Math.PI / 180) * 111320;
    const P = n => { const p = postesF().find(p => String(p.n) === String(n)); return [p.x * F.w, -p.y * F.h] };
    const Q = p => [(p.lo - lo0) * ck, (p.la - la0) * 111320];
    const [p1, p2] = [P(pares[0].n), P(pares[1].n)], [q1, q2] = [Q(pares[0]), Q(pares[1])];
    const dp = [p2[0] - p1[0], p2[1] - p1[1]], dq = [q2[0] - q1[0], q2[1] - q1[1]], d2 = dp[0] ** 2 + dp[1] ** 2;
    if (!d2) return null;
    const a = [(dq[0] * dp[0] + dq[1] * dp[1]) / d2, (dq[1] * dp[0] - dq[0] * dp[1]) / d2];
    const pos = postesF().map(p => { const v = [p.x * F.w - p1[0], -p.y * F.h - p1[1]], e = q1[0] + a[0] * v[0] - a[1] * v[1], nn = q1[1] + a[1] * v[0] + a[0] * v[1]; return [p.n, +(la0 + nn / 111320).toFixed(7), +(lo0 + e / ck).toFixed(7)] });
    const ix = {}; pos.forEach(q => ix[q[0]] = q);
    let V = vaosObra(o).map(v => [v.a, v.b]).filter(([x, y]) => ix[x] && ix[y]); if (!V.length) V = vaosProjeto(pos);
    const comp = V.map(([x, y]) => Math.hypot((ix[x][1] - ix[y][1]) * 111320, (ix[x][2] - ix[y][2]) * ck));
    return { pos, ix, V, medio: comp.length ? comp.reduce((s, c) => s + c, 0) / comp.length : 0, maior: comp.length ? Math.max(...comp) : 0 };
  };
  const previa = () => {
    prev.clearLayers(); res = calcula(); $('#encok').disabled = !res;
    if (!res) return;
    res.V.forEach(([x, y]) => Lf.polyline([[res.ix[x][1], res.ix[x][2]], [res.ix[y][1], res.ix[y][2]]], { color: '#f97316', weight: 3, dashArray: '7 6', interactive: false }).addTo(prev));
    res.pos.forEach(([n, la, lo]) => Lf.circleMarker([la, lo], { radius: 6, color: '#f97316', weight: 2.5, fillColor: '#fff', fillOpacity: 1, interactive: false }).bindTooltip(String(n), { permanent: true, direction: 'right', offset: [7, 0], className: 'ptlbl' }).addTo(prev));
    const estranho = res.medio > 120 || res.medio < 8;
    $('#encinfo').innerHTML = `${res.pos.length} postes da folha ${fe + 1} · vão médio <b${estranho ? ' style="color:var(--bad)"' : ''}>${fmt(Math.round(res.medio))} m</b> (maior ${fmt(Math.round(res.maior))} m)${estranho ? ' · <b style="color:var(--bad)">confira: vão fora do normal, talvez um dos postes esteja no lugar errado</b>' : ''}`;
  };
  const passo = () => {
    const t = esperando != null ? `<b>Agora toque no mapa</b> onde fica o poste <b>${esc(esperando)}</b> (use o satélite e a rede em cinza como referência).`
      : !pares.length ? '<b>1.</b> Toque num poste da planta, de preferência numa <b>ponta</b> do projeto, que você consiga achar no satélite.'
      : pares.length === 1 ? '<b>2.</b> Toque num <b>segundo poste</b> da planta, longe do primeiro (a outra ponta). Quanto mais longe, melhor.'
      : 'Confira no mapa: os postes laranja devem cair sobre os postes reais. Se precisar, <b>arraste os marcadores azuis</b>. Depois clique em <b>Salvar encaixe</b>.';
    $('#encpasso').innerHTML = t;
  };
  $('#encre').onclick = () => { pares.forEach(p => mp.removeLayer(p.mk)); pares = []; esperando = null; prev.clearLayers(); res = null; $('#encok').disabled = true; $('#encinfo').textContent = ''; vw.refresh(); passo() };
  $('#encok').onclick = async e => {
    if (!res) return; const b = e.currentTarget; b.disabled = true; b.textContent = 'Salvando…';
    // outras folhas já encaixadas continuam (cada folha se encaixa separada)
    const nesta = new Set(res.pos.map(q => String(q[0])));
    const outras = (PG || []).filter(q => !nesta.has(String(q[0])) && (o.postes || []).some(p => String(p.n) === String(q[0]) && (p.f || 0) !== fe)).map(q => q.slice(0, 3));
    try { await api(sessObra(o), 'encaixarProjeto', { id: o.id, postes: res.pos.concat(outras), vaos: res.V }); fecha(); toast('Projeto encaixado no mapa. A ponte refaz a rede de 1 km em volta, se precisar.'); await sincronizar() }
    catch (err) { b.disabled = false; b.textContent = 'Salvar encaixe'; toast(msgServidor(err), 1) }
  };
  montar(); passo(); setTimeout(() => mp.invalidateSize(), 60);
}
const LOC_TX = { qr: 'QR code do projeto', link: 'link do Google Maps', utm: 'UTM do carimbo', coordenada: 'coordenada do desenho', desenho: 'encaixe do desenho na rede', gps: 'GPS dos registros de campo', municipio: 'só o município (centro da cidade)' };
function cardRede(o, el) {
  const r = chaveResumo(o);
  el.innerHTML = `<h3>Rede · chave que desliga o trecho</h3>${r.ok ? chaveHtml(r.c) : `<div class="small muted">${esc(r.tx)}</div>`}
    <div style="display:flex;gap:8px;align-items:center;margin-top:8px">${r.ok && r.c.calcEm ? `<span class="small muted" style="flex:1">calculada em ${dBR(r.c.calcEm)}${r.c.origem ? ' · ponto: ' + esc({ qr: 'QR code', utm: 'UTM do desenho', coordenada: 'coordenada do desenho', link: 'link informado', gps: 'GPS dos registros' }[r.c.origem] || r.c.origem) : ''}</span>` : '<span style="flex:1"></span>'}
    ${o.chave && souCopel() ? '<button class="btn sm ghost" id="rcalc">Recalcular</button>' : ''}</div>
    <div class="small muted" style="margin-top:6px">Sugestão pela topologia do GEO: confira antes de usar no PDE.</div>
    <div style="border-top:1px solid var(--line,#e5e7eb);margin-top:10px;padding-top:8px" class="small">${o.projGeo && o.projGeo.postes ? `<b>Projeto no mapa</b> · ${o.projGeo.postes.length} poste${o.projGeo.postes.length > 1 ? 's' : ''} encaixado${o.projGeo.postes.length > 1 ? 's' : ''} (${esc((o.projGeo.metodo || []).map(m => ({ 'utm-sad69': 'coordenadas do desenho', 'utm-sirgas': 'coordenadas do desenho', equip: 'equipamentos do GEO', gps: 'GPS de campo', geo: 'postes do GEO', manual: 'encaixe à mão', ponto: 'ponto da obra (projeto de 1 poste)' }[m] || m)).filter((x, i, a) => a.indexOf(x) === i).join(' + '))}${o.projGeo.residuo != null ? `, ±${o.projGeo.residuo} m` : ''})` : o.projGeo && o.projGeo.erro ? `Projeto no mapa: ${esc(o.projGeo.erro)}` : o.temDesenho ? 'Projeto no mapa: aguardando a ponte encaixar o desenho.' : 'O desenho do projeto ainda não foi lido para o mapa.'}
    ${!o.temDesenho && o.pdf && papelObra(o) === 'gestor' ? '<button class="btn sm ghost" id="rdes" style="margin-left:6px">Ler o desenho do PDF</button>' : ''}
    ${(o.postes || []).length >= 2 && (o.folhas || []).length && ['gestor', 'fiscal'].includes(papelObra(o)) ? `<div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm ${o.projGeo && o.projGeo.postes ? 'ghost' : ''}" id="renc">📍 ${o.projGeo && o.projGeo.postes ? 'Ajustar à mão' : 'Encaixar à mão (2 postes)'}</button>${o.projGeo && o.projGeo.manual ? '<button class="btn sm ghost" id="rencx">Voltar ao encaixe automático</button>' : ''}</div>` : ''}</div>
    <div class="small" style="margin-top:8px"><b>Localização:</b> ${esc(LOC_TX[o.locOrigem] || o.locOrigem || 'sem localização')}${o.locLink ? ' · link do QR guardado: a ponte abre na próxima rodada' : ''}
    ${!['qr', 'link', 'utm', 'coordenada'].includes(o.locOrigem) && o.pdf && papelObra(o) === 'gestor' ? `<div style="margin-top:6px;padding:8px 10px;border-radius:8px;background:#fff7ed;border:1px solid #fed7aa">Sem o ponto do projeto, a rede e a chave podem estar no lugar errado (centro da cidade ou GPS de registros feitos fora da obra).<br><button class="btn sm" id="rqr" style="margin-top:6px">Ler a localização do QR code do PDF</button></div>` : ''}</div>`;
  $('#renc', el) && ($('#renc', el).onclick = () => encaixeManual(o).catch(err => toast(msgServidor(err), 1)));
  $('#rencx', el) && ($('#rencx', el).onclick = async e => { const b = e.currentTarget; b.disabled = true; try { await api(sessObra(o), 'encaixarProjeto', { id: o.id, desfazer: 1 }); toast('Encaixe à mão desfeito: a ponte encaixa de novo pelo desenho'); await sincronizar() } catch (err) { b.disabled = false; toast(msgServidor(err), 1) } });
  $('#rqr', el) && ($('#rqr', el).onclick = async e => {
    const b = e.currentTarget; b.disabled = true;
    try {
      b.textContent = 'Baixando o PDF…'; const j = await api(sessObra(o), 'pdfObra', { id: o.id });
      const R = await lerPaginas(new File([b64Bytes(j.b64)], o.projeto + '.pdf', { type: 'application/pdf' }), t => b.textContent = t.slice(0, 40));
      R.pags.forEach(p => { try { URL.revokeObjectURL(p.url) } catch (x) { } });
      const qr = (R.pags.find(p => p.qr) || {}).qr;
      if (!qr) throw new Error('não achei QR code no PDF');
      let c = coordsDeTexto(qr), campos = {};
      if (!c && /^https?:\/\//i.test(qr)) { b.textContent = 'Abrindo o link do QR…'; try { const k = await api(sessObra(o), 'localizacao', { texto: qr }); c = { lat: k.lat, lon: k.lon } } catch (x) { } }
      if (c) campos = { lat: +(+c.lat).toFixed(7), lon: +(+c.lon).toFixed(7), locOrigem: 'qr', locLink: '' };
      else if (/^https?:\/\//i.test(qr)) campos = { locLink: qr };
      else throw new Error('o QR code não tem uma localização');
      const des = R.pags.map(p => p.des || null);
      if (!o.temDesenho && des.some(Boolean)) campos.desenho = JSON.stringify({ folhas: des });
      b.textContent = 'Salvando…'; await api(sessObra(o), 'atualizarObra', { id: o.id, campos, limparChave: !!campos.lat });
      toast(campos.lat ? 'Localização do QR gravada: a ponte refaz a rede e a chave na próxima rodada' : 'Link do QR guardado: a ponte abre e refaz a rede e a chave na próxima rodada'); await sincronizar();
    } catch (err) { b.disabled = false; b.textContent = 'Ler a localização do QR code do PDF'; toast(msgServidor(err), 1) }
  });
  $('#rdes', el) && ($('#rdes', el).onclick = async e => {
    const b = e.currentTarget; b.disabled = true;
    try {
      b.textContent = 'Baixando o PDF…'; const j = await api(sessObra(o), 'pdfObra', { id: o.id });
      const R = await lerPaginas(new File([b64Bytes(j.b64)], o.projeto + '.pdf', { type: 'application/pdf' }), t => b.textContent = t.slice(0, 40));
      R.pags.forEach(p => { try { URL.revokeObjectURL(p.url) } catch (x) { } });
      const des = R.pags.map(p => p.des || null);
      if (!des.some(Boolean)) throw new Error('não achei postes no desenho');
      b.textContent = 'Salvando…'; await api(sessObra(o), 'atualizarObra', { id: o.id, campos: { desenho: JSON.stringify({ folhas: des }) } });
      toast('Desenho lido: a ponte encaixa o projeto no mapa na próxima rodada'); await sincronizar();
    } catch (err) { b.disabled = false; b.textContent = 'Ler o desenho do PDF'; toast(msgServidor(err), 1) }
  });
  $('#rcalc', el) && ($('#rcalc', el).onclick = async e => {
    e.currentTarget.disabled = true;
    try { await api(sessObra(o), 'recalcularChave', { id: o.id }); toast('A ponte recalcula na próxima rodada'); await sincronizar() } catch (err) { e.currentTarget.disabled = false; toast(msgServidor(err), 1) }
  });
}
/* ===== coordenadas dos postes (levantamento GEO / MIT 163101) =====
   GPS do celular (WGS84 ≈ SIRGAS 2000) convertido para SAD69/96 com os parâmetros do IBGE e projetado em UTM.
   Não substitui receptor geodésico: a precisão é a do celular e não há arquivo RINEX. */
const ELIP = { wgs: { a: 6378137, f: 1 / 298.257223563 }, sad: { a: 6378160, f: 1 / 298.25 } };
function geo2ecef(lat, lon, e) { const e2 = e.f * (2 - e.f), r = Math.PI / 180, sl = Math.sin(lat * r), N = e.a / Math.sqrt(1 - e2 * sl * sl); return [N * Math.cos(lat * r) * Math.cos(lon * r), N * Math.cos(lat * r) * Math.sin(lon * r), N * (1 - e2) * sl] }
function ecef2geo(x, y, z, e) { const e2 = e.f * (2 - e.f), p = Math.hypot(x, y); let la = Math.atan2(z, p * (1 - e2)); for (let i = 0; i < 6; i++) { const s = Math.sin(la), N = e.a / Math.sqrt(1 - e2 * s * s); la = Math.atan2(z + e2 * N * s, p) } return [la * 180 / Math.PI, Math.atan2(y, x) * 180 / Math.PI] }
function paraSad69(lat, lon) { const [x, y, z] = geo2ecef(lat, lon, ELIP.wgs); return ecef2geo(x + 67.35, y - 3.88, z + 38.22, ELIP.sad) }
const fusoUtm = lon => Math.floor((lon + 180) / 6) + 1;
function utm(lat, lon, e, zona) {
  const k0 = 0.9996, a = e.a, e2 = e.f * (2 - e.f), ep2 = e2 / (1 - e2), r = Math.PI / 180, la = lat * r, lo = lon * r, lon0 = (zona * 6 - 183) * r;
  const N = a / Math.sqrt(1 - e2 * Math.sin(la) ** 2), T = Math.tan(la) ** 2, C = ep2 * Math.cos(la) ** 2, A = Math.cos(la) * (lo - lon0);
  const M = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * la - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * la) + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * la) - (35 * e2 ** 3 / 3072) * Math.sin(6 * la));
  const E = k0 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * A ** 5 / 120) + 500000;
  const Nn = k0 * (M + N * Math.tan(la) * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * A ** 6 / 720));
  return [E, lat < 0 ? Nn + 10000000 : Nn];
}
/** Postes executados da obra com a coordenada do último registro de execução (retiradas ficam de fora). */
function coordPostes(o) {
  const I = S.idx[o.id]; if (!I) return [];
  const L = [];
  const add = (nome, st, situ, acao) => {
    const ex = st.hist.filter(r => EXEC.has(r.tipo) && !r.invalido); if (!ex.length) return;
    const ultimo = ex[ex.length - 1], comGps = [...ex].reverse().find(r => r.gps && r.gps.lat != null && r.gps.lat !== '');
    const g = comGps ? comGps.gps : null;
    const deslocado = (ultimo.alt || []).includes('Poste deslocado');
    const it = { nome, situ: situ || (deslocado ? 'Deslocado' : 'Conforme projeto'), acao: acao || '', data: ultimo.dataExec || '', obs: String(ultimo.obs || '').trim(), deslocado: situ === 'Fora do projeto' || deslocado };
    if (g) {
      const lat = Number(g.lat), lon = Number(g.lon), z = fusoUtm(lon), [sla, slo] = paraSad69(lat, lon);
      Object.assign(it, { lat, lon, fuso: z, sad: utm(sla, slo, ELIP.sad, z), sir: utm(lat, lon, ELIP.wgs, z), prec: g.precisao === '' || g.precisao == null ? null : Number(g.precisao), origem: g.origem === 'foto' ? 'foto' : 'celular' });
    }
    L.push(it);
  };
  for (const p of (o.postes || [])) { if (p.acao === 'retirar') continue; const st = I.postes.get('P' + p.n); if (st) add('P' + p.n, st, null, p.acao) }
  I.novos.forEach((n, i) => { const st = I.postes.get(n.key); if (st) add('N' + (i + 1), st, 'Fora do projeto', '') });
  return L;
}
function baixarTexto(txt, nome, tipo) { const url = URL.createObjectURL(new Blob([txt], { type: tipo })); const a = document.createElement('a'); a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000) }
function exportarCoord(o, fmt, soDesl) {
  const L = coordPostes(o).filter(p => p.lat != null && (!soDesl || p.deslocado));
  if (!L.length) return toast('Nenhum poste com GPS para exportar', 1);
  const base = 'coordenadas_' + (o.projeto || o.id) + (soDesl ? '_deslocados' : '');
  const n2 = v => v.toFixed(2).replace('.', ','), n6 = v => v.toFixed(7).replace('.', ',');
  if (fmt === 'csv') {
    const cab = ['Projeto', 'Poste', 'Situação', 'Ação no projeto', 'Data execução', 'Fuso UTM', 'E SAD69/96', 'N SAD69/96', 'E SIRGAS 2000', 'N SIRGAS 2000', 'Latitude WGS84', 'Longitude WGS84', 'Precisão (m)', 'Acima de 5 m', 'Origem do GPS', 'Observação'];
    const q = v => /[;"\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v);
    const lin = L.map(p => [o.projeto, p.nome, p.situ, p.acao, p.data ? dBR(p.data) : '', p.fuso + 'S', n2(p.sad[0]), n2(p.sad[1]), n2(p.sir[0]), n2(p.sir[1]), n6(p.lat), n6(p.lon), p.prec == null ? 'sem informação' : p.prec, p.prec == null ? '?' : p.prec > 5 ? 'SIM' : 'não', p.origem, p.obs].map(q).join(';'));
    return baixarTexto('﻿' + [cab.join(';'), ...lin].join('\r\n'), base + '.csv', 'text/csv;charset=utf-8');
  }
  if (fmt === 'kml') {
    const x = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const pm = L.map(p => `<Placemark><name>${x(p.nome)}</name><styleUrl>#${p.prec != null && p.prec > 5 ? 'ruim' : 'ok'}</styleUrl><description>${x(p.situ + (p.data ? ' · ' + dBR(p.data) : '') + ' · ±' + (p.prec == null ? '?' : p.prec) + ' m' + (p.obs ? ' · ' + p.obs : ''))}</description><Point><coordinates>${p.lon},${p.lat},0</coordinates></Point></Placemark>`).join('');
    return baixarTexto(`<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${x(base)}</name><Style id="ok"><IconStyle><color>ff00aa00</color></IconStyle></Style><Style id="ruim"><IconStyle><color>ff0080ff</color></IconStyle></Style>${pm}</Document></kml>`, base + '.kml', 'application/vnd.google-earth.kml+xml');
  }
  // DXF em UTM SAD69/96: ponto + nome de cada poste (camada POSTES; acima de 5 m na camada PRECISAO_ACIMA_5M)
  const ent = L.map(p => { const ly = p.prec != null && p.prec > 5 ? 'PRECISAO_ACIMA_5M' : 'POSTES', [E, N] = p.sad;
    return `0\nPOINT\n8\n${ly}\n10\n${E.toFixed(3)}\n20\n${N.toFixed(3)}\n30\n0.0\n0\nTEXT\n8\n${ly}\n10\n${(E + 1.5).toFixed(3)}\n20\n${(N + 1.5).toFixed(3)}\n30\n0.0\n40\n2.0\n1\n${p.nome}\n` }).join('');
  baixarTexto(`0\nSECTION\n2\nENTITIES\n${ent}0\nENDSEC\n0\nEOF\n`, base + '_SAD69-96_UTM' + L[0].fuso + 'S.dxf', 'application/dxf');
}
async function copiarTexto(t) {
  try { await navigator.clipboard.writeText(t); return true } catch (e) { }
  const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
  let ok = false; try { ok = document.execCommand('copy') } catch (e) { } ta.remove(); return ok;
}
function aFiscalizar(o) { const I = S.idx[o.id]; const L = []; for (const [k, st] of I.postes) if (st.last && EXEC.has(st.last.tipo) && !st.last.pendente && !fiscPoste(I, k)) L.push(k); return L }
function fiscalWebHtml(o) {
  if (!SEL || S.view === 'hobra' || !podeFiscalizar(o)) return '';
  const I = S.idx[o.id]; const st = I.postes.get(SEL); const f = fiscPoste(I, SEL);
  if (!st || !st.last || !EXEC.has(st.last.tipo)) return `<div class="note" style="margin-top:8px">A aprovação deste poste aparece depois que a equipe registrar a execução em campo.</div>`;
  return `<div class="fiscbox" id="fwb"><div class="lbl">Fiscalização deste poste${f ? ` · <span class="chip ${TIPO_CH[f]}">${esc(TIPO_TX[f])}</span>` : ''}</div>
    <div class="bigbtns"><button class="b1" data-ft="aprovado">✔️ ${f === 'aprovado' ? 'Aprovado' : 'Aprovar · medido'}</button><button class="b3" data-ft="reprovado">✖️ Reprovar</button></div><div id="frep"></div></div>`;
}
async function enviarFisc(o, keys, tipo, alt, obs) {
  const s = sessObra(o); const agora = new Date().toISOString();
  const regs = keys.map(k => ({ id: uid(), obra: o.id, poste: k, tipo, alt: alt || [], obs: obs || '', dataExec: hoje(), marcadoEm: agora, nome: S.nome || s.responsavel || '', empresa: 'Copel (fiscalização)' }));
  const j = keys.length === 1 ? await api(s, 'registrar', { registro: regs[0], foto: null }) : await api(s, 'fiscalizarLote', { registros: regs });
  if (j.fiscalizada) { toast('Todos os postes aprovados: a obra está medida e aguardando a FF'); await sincronizar(); return }
  toast(tipo === 'reprovado' ? 'Poste reprovado' : keys.length > 1 ? keys.length + ' postes aprovados' : 'Poste aprovado');
  await sincronizar();
}
function ligarFiscalWeb(o, side) {
  const box = $('#fwb', side);
  if (box) {
    $('[data-ft=aprovado]', box).onclick = async e => { const b = e.currentTarget; b.disabled = true; b.textContent = 'Salvando…'; try { await enviarFisc(o, [SEL], 'aprovado') } catch (err) { toast(msgServidor(err), 1); renderObraSide() } };
    $('[data-ft=reprovado]', box).onclick = () => {
      const alt = [];
      $('#frep').innerHTML = `<label class="f">Motivo da reprovação</label><div class="chips">${MOTIVOS_REP.map(a => `<button data-a="${esc(a)}">${esc(a)}</button>`).join('')}</div><label class="f">Observação</label><textarea class="i" id="frobs"></textarea><button class="btn sm" id="frok" style="margin-top:8px;background:var(--bad);color:#fff" disabled>Confirmar reprovação</button>`;
      $$('#frep [data-a]').forEach(b => b.onclick = () => { const a = b.dataset.a; const i = alt.indexOf(a); i < 0 ? alt.push(a) : alt.splice(i, 1); b.classList.toggle('on'); $('#frok').disabled = !alt.length });
      $('#frok').onclick = async e => { const b = e.currentTarget; b.disabled = true; b.textContent = 'Salvando…'; try { await enviarFisc(o, [SEL], 'reprovado', alt, $('#frobs').value.trim()) } catch (err) { toast(msgServidor(err), 1); renderObraSide() } };
    };
  }
  const lote = $('#flote', side);
  lote && (lote.onclick = async e => {
    const b = e.currentTarget; const L = aFiscalizar(o); if (!L.length) return;
    if (!b.dataset.conf) { b.dataset.conf = 1; b.textContent = `Confirmar: aprovar ${L.length} poste(s) como medidos`; return }
    b.disabled = true; b.textContent = 'Salvando…';
    try { await enviarFisc(o, L, 'aprovado') } catch (err) { toast(msgServidor(err), 1); renderObraSide() }
  });
}

/* ================= CAMPO ================= */
function pedirNome(cb) {
  openLayer(`<div class="ov"><div class="box"><h2>Quem está lançando?</h2><p class="small muted" style="margin-top:0">Seu nome fica salvo neste celular e vai junto com cada registro.</p>
   <label class="f">Seu nome / encarregado</label><input class="i" id="eqn" value="${esc(S.nome || '')}">
   ${S.sess.some(s => s.papel === 'empreiteira') ? `<label class="f">Seu telefone (com DDD)</label><input class="i" id="eqt" type="tel" inputmode="numeric" value="${esc(lsGet('fisc.tel', ''))}" placeholder="usado nos pedidos de PDE/PLV">` : ''}
   <button class="btn pri" id="eqok" style="width:100%;margin-top:16px;padding:12px">Continuar</button></div></div>`);
  setTimeout(() => $('#eqn') && $('#eqn').focus(), 50);
  $('#eqok').onclick = () => { const nome = $('#eqn').value.trim(); if (!nome) { toast('Informe seu nome', 1); return } S.nome = nome; lsSet('fisc.nome', nome); if ($('#eqt')) lsSet('fisc.tel', $('#eqt').value.replace(/\D/g, '')); closeLayer(); cb && cb() };
}
function vFlist(app) {
  if (!S.nome) { app.innerHTML = ''; pedirNome(() => render()); return }
  const copel = souCopel();
  const ativas = obrasVisiveis().filter(o => o.status !== 'concluida' && o.status !== 'cancelada');
  const L = (copel || S.verTodas) ? ativas : ativas.filter(o => o.empreiteira === empresaCampo(o));
  const s0 = S.sess[0];
  app.innerHTML = `<div class="fhead"><div class="who"><div><b>${esc(S.nome)}</b><div class="small muted">${copel ? 'Copel · fiscalização' : esc(s0.empresa)} · ${esc(S.sess.map(s => s.div).join(', '))}</div></div><a class="btn sm ghost" href="#conta" style="text-decoration:none">Conta</a></div>
   ${S.fila.length ? `<div class="note" style="margin-top:10px">${S.fila.length} registro(s) aguardando sinal para enviar. <button class="btn sm" id="envf">Tentar agora</button></div>` : ''}
   ${!copel && docsTotal() ? `<a class="fcard" href="#assinar" style="display:block;margin-top:10px;text-decoration:none;color:inherit;${docsPend() ? 'background:#fff7ed;border:1px solid #fed7aa' : ''}"><b>📄 ${docsPend() ? docsPend() + ' documento(s) aguardando sua assinatura' : 'Documentos assinados'}</b><div class="small muted">AES, BMD, FF e vistoria enviados pela Copel${docsPend() ? ' · toque para assinar' : ' · toque para baixar'}</div></a>` : ''}
   ${!copel && pdeResumo().tot ? `<a class="fcard" href="#pdes" style="display:block;margin-top:10px;text-decoration:none;color:inherit;${pdeResumo().dev ? 'background:#fee2e2;border:1px solid #fecaca' : ''}"><b>📋 PDE / PLV${pdeResumo().dev ? ` · ${pdeResumo().dev} devolvido(s) para corrigir` : ''}</b><div class="small muted">${pdeResumo().sol} aguardando o fiscal · toque para ver seus pedidos</div></a>` : ''}
   ${!copel && !assTotal() ? `<a class="fcard" href="#assinatura" style="display:block;margin-top:10px;text-decoration:none;color:inherit;background:#eff6ff;border:1px solid #bfdbfe"><b>✍️ Cadastre a assinatura da empresa</b><div class="small muted">O responsável (dono ou supervisor) desenha a assinatura e cria um PIN uma vez; depois assina BMD e FF com um toque.</div></a>` : ''}
   <div id="inst"></div></div>
   <div class="flist">${L.length ? L.map(o => {
    const I = S.idx[o.id]; const d = diasAte(o.prazo); return `<div class="fcard" data-o="${esc(o.id)}"><div class="t"><b>${esc(o.projeto)}</b><span class="pct" style="color:var(--or)">${fmt1(I.pct * 100)}%</span></div>
     <div class="s">${esc(o.descricao || '')}${o.municipio ? ' · ' + esc(o.municipio) : ''}<br>${esc(o.empreiteira || '')}${o.prazo ? ` · prazo ${dBR(o.prazo)}${d != null && d < 0 && I.pct < 1 ? ' (vencido)' : ''}` : ''}</div>
     <div class="bar" style="height:10px"><i class="b-ok" style="width:${I.ok / (I.tot || 1) * 100}%"></i><i class="b-alt" style="width:${I.alt / (I.tot || 1) * 100}%"></i><i class="b-bad" style="width:${I.bad / (I.tot || 1) * 100}%"></i></div>
     <div class="small muted" style="margin-top:6px">${I.exec} de ${I.tot} executados · ${I.fis} fiscalizados${I.rep ? ` · <b style="color:var(--bad)">${I.rep} reprovado(s)</b>` : ''}${I.pend ? ` · ${I.pend} aguardando envio` : ''}</div><div style="margin-top:6px">${etapaChip(I)}</div></div>`
  }).join('')
      : `<div class="fcard empty">Nenhuma obra em andamento${copel ? '' : ' para ' + esc(s0.empresa)}.</div>`}</div>`;
  $('#envf') && ($('#envf').onclick = () => enviarFila());
  $$('[data-o]', app).forEach(el => el.onclick = () => go('campo-' + el.dataset.o));
  mostrarInstalar($('#inst'));
}
function vFobra(app) {
  const o = S.obras.find(x => x.id === S.obraId);
  if (!o) { app.innerHTML = `<div class="fcard empty" style="margin:16px">Obra não encontrada. <a href="#campo">Voltar</a></div>`; return }
  if (!S.nome) { pedirNome(() => render()); return }
  const foco = S.focoPde && S.focoPde.obra === o.id ? S.focoPde : null;
  app.innerHTML = `<div class="fobra"><div class="fbar"><a href="#campo" class="btn sm ghost" style="text-decoration:none">←</a><div style="flex:1;min-width:0"><b>${esc(o.projeto)}</b><div class="small muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(o.descricao || '')} · ${esc(o.empreiteira || '')}</div></div>${o.pdf ? `<a class="btn sm ghost" href="${esc(driveVer(o.pdf.id))}" target="_blank" rel="noopener" style="text-decoration:none">PDF</a>` : ''}<button class="btn sm ghost" id="fmbt" title="Fotos em massa">📷</button><button class="btn sm ghost" id="anxbt">Anexos${anexosObra(o).length ? ' · ' + anexosObra(o).length : ''}</button></div>
   ${foco ? `<div class="pdefoco"><b>${esc(foco.rot)}</b> · ${foco.postes.length} poste(s) destacado(s) na planta<button class="btn sm ghost" id="fcx">×</button></div>` : ''}
   <div id="vw"></div><div class="fbot"><div style="flex:1" id="fsum"></div>${minhaFuncao() === 'encarregado' ? '' : souCopel() ? '<button class="btn sm ghost" id="pdebt">DEC voluntário</button>' : '<button class="btn sm ghost" id="pdebt">PDE/PLV</button>'}<button class="btn sm ghost" id="modbt" title="Modificação de projeto">✎ Modificar${modsObra(o).filter(m => m.status === 'proposta').length ? ' · ' + modsObra(o).filter(m => m.status === 'proposta').length : ''}</button><button class="btn sm dk" id="novo">+ Poste não previsto</button></div></div>`;
  FOLHA = 0;
  if (foco) { const f0 = folhaDe(o, foco.postes[0]); if (f0 > 0) FOLHA = f0 }
  const marcar = foco ? new Set(foco.postes) : null;
  VIEWER = montarPlanta(o, { onLine: k => abrirVao(o, k), onMarker: k => { if (!infoMarcaMod(k)) abrirPoste(o, k) }, onPlace: p => { VIEWER.setPlacing(false); if (PLACE_CB) { const cb = PLACE_CB; PLACE_CB = null; cb(p) } else abrirPoste(o, null, p) },
    decorar: marcar ? (L => L.map(m => marcar.has(m.key) ? Object.assign({}, m, { cls: (m.cls || '') + ' pdesel' }) : m)) : null });
  $('#fcx') && ($('#fcx').onclick = () => { S.focoPde = null; render() });
  if (S.abrirPde === o.id) { S.abrirPde = null; setTimeout(() => iniciarPde(o), 50) }
  $('#novo').onclick = () => { VIEWER.setPlacing(!VIEWER.placing, 'Toque na planta onde ficou o poste novo') };
  $('#pdebt') && ($('#pdebt').onclick = () => iniciarPde(o));
  $('#modbt').onclick = () => painelMods(o);
  $('#anxbt').onclick = () => painelAnexos(o);
  $('#fmbt').onclick = () => fotosEmMassa(o);
  updFbot();
  if (PDE_CORRIGIR && PDE_CORRIGIR.obra === o.id) { const b = PDE_CORRIGIR; PDE_CORRIGIR = null; iniciarPde(o, b); return }
  const rasc = lsGet('fisc.rascunho', null);
  if (rasc && rasc.obra === o.id && Date.now() - rasc.t < 20 * 60000) setTimeout(() => { if (rasc.folha != null) FOLHA = rasc.folha; abrirPoste(o, rasc.key, rasc.novoPos, rasc) }, 300);
}
function updFbot() {
  const o = S.obras.find(x => x.id === S.obraId); const el = $('#fsum'); if (!o || !el) return; const I = S.idx[o.id];
  el.innerHTML = `<b>${I.exec}/${I.tot}</b> exec. · <b style="color:var(--ok)">${I.fis}</b> fisc.${I.vaosTot ? ` · <b>${I.vaosOk}/${I.vaosTot}</b> vãos` : ''} · <b style="color:var(--or)">${fmt1(I.pct * 100)}%</b>${I.pend ? ` · <span class="small muted">${I.pend} a enviar</span>` : ''}<div class="bar" style="margin-top:4px"><i class="b-ok" style="width:${I.ok / (I.tot || 1) * 100}%"></i><i class="b-alt" style="width:${I.alt / (I.tot || 1) * 100}%"></i><i class="b-bad" style="width:${I.bad / (I.tot || 1) * 100}%"></i></div>`
}

/* ---------- câmera dentro do app ---------- */
function cameraInterna() {
  return new Promise(async (ok, ko) => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return ko(new Error('sem câmera'));
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false }) }
    catch (e) { return ko(e) }
    const ov = document.createElement('div'); ov.className = 'camov';
    ov.innerHTML = `<video playsinline autoplay muted></video><div class="cambar"><button class="btn ghost" data-c="x">Cancelar</button><button class="shutter" data-c="ok" aria-label="Tirar foto"></button><span style="width:86px"></span></div>`;
    document.body.appendChild(ov);
    const v = ov.querySelector('video'); v.srcObject = stream;
    const fim = r => { stream.getTracks().forEach(t => t.stop()); ov.remove(); ok(r) };
    ov.querySelector('[data-c=x]').onclick = () => fim(null);
    ov.querySelector('[data-c=ok]').onclick = () => {
      const w = v.videoWidth, h = v.videoHeight; if (!w) return;
      const s = Math.min(1, 1280 / Math.max(w, h)); const cv = document.createElement('canvas'); cv.width = Math.round(w * s); cv.height = Math.round(h * s);
      cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height);
      cv.toBlob(b => fim({ blob: b, gps: null, data: null }), 'image/jpeg', .78);
    };
  });
}

/* ---------- GPS do celular ---------- */
function pegarGps() {
  return new Promise(ok => {
    if (!navigator.geolocation) return ok(null);
    let feito = false; const fim = v => { if (!feito) { feito = true; ok(v) } };
    setTimeout(() => fim(null), 20000);
    navigator.geolocation.getCurrentPosition(p => fim({ lat: +p.coords.latitude.toFixed(6), lon: +p.coords.longitude.toFixed(6), precisao: Math.round(p.coords.accuracy), origem: 'celular' }), () => fim(null), { enableHighAccuracy: true, timeout: 18000, maximumAge: 60000 });
  });
}

function abrirPoste(o, key, novoPos, rasc) {
  const novo = !key;
  const I = S.idx[o.id]; const st = key ? I.postes.get(key) : null;
  const pp = key && key.startsWith('P') ? (o.postes.find(p => 'P' + p.n === key) || {}) : {};
  const fiscal = papelObra(o) !== 'empreiteira'; const executado = !!(st && st.last && EXEC.has(st.last.tipo)); const fAtual = fiscPoste(I, key);
  // poste aprovado (medido) fica travado para a empreiteira: um novo registro derrubaria a aprovação e a medição
  const travado = !fiscal && !novo && fAtual === 'aprovado';
  const prev = pp.nota || ''; const ret = pp.acao === 'retirar';
  const F = { tipo: novo ? 'novo' : null, alt: [], obs: '', foto: null, dataExec: hoje(), gps: null };
  if (rasc) { F.tipo = rasc.tipo || F.tipo; F.alt = rasc.alt || []; F.obs = rasc.obs || ''; F.dataExec = rasc.dataExec || F.dataExec }
  // rascunho: se o Android fechar o app enquanto a câmera do celular está aberta, o registro volta preenchido
  const folhaNovo = rasc && rasc.folha != null ? rasc.folha : FOLHA;
  const guardar = () => lsSet('fisc.rascunho', { obra: o.id, key: key || null, novoPos: novoPos || null, folha: folhaNovo, tipo: F.tipo, alt: F.alt, obs: F.obs, dataExec: F.dataExec, t: Date.now() });
  const descartar = () => { try { localStorage.removeItem(NS + 'fisc.rascunho') } catch (e) { } };
  const gpsP = pegarGps().then(g => { F.gps = g; const el = $('#fgps2'); if (el) el.textContent = g ? `GPS do celular: ${g.lat.toFixed(5)}, ${g.lon.toFixed(5)} (±${g.precisao} m)` : 'GPS do celular indisponível. Ative a localização para este app.' });
  const titulo = novo ? 'Poste não previsto' : rotuloPoste(o, key);
  openLayer(`<div class="ov" id="shov" style="align-items:flex-end;padding:0"><div class="sheet" style="position:relative;width:100%"><div class="grab"></div>
    <div style="display:flex;justify-content:space-between;align-items:center"><h4>${esc(titulo)}</h4><button class="btn sm ghost" id="shx">Fechar</button></div>
    ${novo || String(key).startsWith("N:") ? '' : `<div class="oqf"><div class="lbl">O que fazer neste poste</div>${(() => { const s = simObra(o), u = s && Number(s.postes[pp.n]); return u ? `<div class="small" style="margin-bottom:6px"><b>${fmt(u)} US</b> previstas neste poste</div>` : '' })()}${(pp.estruturas || []).length ? estHtml(pp) : ''}${prev && !((pp.estruturas || []).length && /^(Instalar|Retirar|Modificar)\b/i.test(prev)) ? `<div class="small" style="margin-top:${(pp.estruturas || []).length ? 6 : 0}px">${esc(prev)}</div>` : ''}${!(pp.estruturas || []).length && !prev ? `<div class="small muted">${ret ? 'Retirar o poste.' : 'O projeto não trouxe a estrutura deste poste. Confira no PDF (botão no topo).'}</div>` : ''}</div>`}
    ${st && st.last ? `<div class="small" style="margin-top:6px">Situação atual: <span class="chip ${TIPO_CH[st.last.tipo]}">${esc(tipoTx(o, st.last))}</span>${st.last.pendente ? ' <span class="chip">aguardando envio</span>' : ''}</div>` : ''}
    ${fAtual ? `<div class="small" style="margin-top:6px">Fiscalização: <span class="chip ${TIPO_CH[fAtual]}">${esc(TIPO_TX[fAtual])}</span></div>` : ''}
    ${fiscal && executado ? `<div class="fiscbox"><div class="lbl">Fiscalização</div><div class="bigbtns"><button class="b1" data-t="aprovado">✔️ Aprovar · medido</button><button class="b3" data-t="reprovado">✖️ Reprovar</button></div></div>${novo ? '' : '<div class="lbl" style="margin-top:12px">Registrar execução</div>'}` : ''}
    ${travado ? `<div class="note" style="margin-top:12px">✔️ Este poste já foi <b>aprovado pelo fiscal</b> e está medido. Não precisa registrar de novo. Se precisar refazer algo, peça ao fiscal para reprovar o poste.</div>` : ''}
    <div class="${travado ? 'hidden' : ''}">
    ${novo ? `<div class="small muted" style="margin-top:6px">Registre o poste implantado fora do projeto. Descreva o que foi feito e tire a foto.</div>` : `
    <div class="bigbtns"><button class="b1" data-t="conforme">✅ ${ret ? 'Retirado' : 'Executado'} conforme projeto</button><button class="b2" data-t="alterado">✏️ ${ret ? 'Retirado' : 'Executado'} com alteração</button><button class="b3" data-t="nao">⛔ ${ret ? 'Não retirado' : 'Não executado'}</button></div>`}
    <div id="dyn"></div>
    <label class="f">Data da execução</label><input class="i" type="date" id="dex" value="${F.dataExec}" max="${hoje()}">
    <label class="f">Foto do poste <span id="fobr"></span></label>
    ${rasc ? `<div class="note" style="margin-top:6px">O registro foi retomado. Tire a foto de novo.</div>` : ''}
    <div class="photo"><img id="fprev" class="hidden"><button type="button" class="fbtn" id="fcam">📷 <span id="flbl">Tirar foto</span></button><label class="fbtn gal"><input type="file" accept="image/*" id="fgal" class="hidden">🖼️ Galeria</label><input type="file" accept="image/*" capture="environment" id="ffoto" class="hidden"></div>
    <div class="small muted" id="fgps2" style="margin-top:6px">Buscando GPS do celular…</div>
    <button class="btn pri" id="shok" style="width:100%;margin-top:16px;padding:14px;font-size:15px" disabled>Salvar registro</button>
    </div>
    ${st && st.hist.length ? `<div class="hist"><b class="small">Histórico</b>${[...st.hist].reverse().map(r => `<div>${dtBR(r.em)} · ${esc(tipoTx(o, r))} · ${esc(r.equipe || '')}${r.alt && r.alt.length ? ' · ' + esc(r.alt.join(', ')) : ''}</div>`).join('')}</div>` : ''}
  </div></div>`);
  const fechar = () => { descartar(); closeLayer() };
  $('#shx').onclick = fechar; $('#shov').onclick = e => { if (e.target.id === 'shov') fechar() };
  const dyn = $('#dyn'); const LY = $('#layer');
  const precisaFoto = () => !['nao', 'aprovado', 'reprovado'].includes(F.tipo);
  const valida = () => { const ok = F.tipo && (!precisaFoto() || F.foto) && (F.tipo !== 'alterado' || F.alt.length) && (F.tipo !== 'nao' || F.alt.length) && (F.tipo !== 'reprovado' || F.alt.length) && (F.tipo !== 'novo' || F.obs.trim()); $('#shok').disabled = !ok; $('#fobr').textContent = precisaFoto() ? '(obrigatória)' : '(opcional)' };
  function drawDyn() {
    const lista = F.tipo === 'alterado' ? ALTERACOES : F.tipo === 'nao' ? PENDENCIAS : F.tipo === 'reprovado' ? MOTIVOS_REP : null;
    dyn.innerHTML = (lista ? `<label class="f">${F.tipo === 'alterado' ? 'O que foi alterado?' : F.tipo === 'reprovado' ? 'Motivo da reprovação' : 'Motivo'}</label><div class="chips">${lista.map(a => `<button data-a="${esc(a)}" class="${F.alt.includes(a) ? 'on' : ''}">${esc(a)}</button>`).join('')}</div>` : '')
      + (F.tipo ? `<label class="f">${F.tipo === 'novo' ? 'O que foi feito? *' : 'Observação'}</label><textarea class="i" id="obs" placeholder="${F.tipo === 'alterado' ? 'Ex.: poste deslocado 5 m para não ficar em frente à garagem' : ''}">${esc(F.obs)}</textarea>` : '');
    $$('[data-a]', dyn).forEach(b => b.onclick = () => { const a = b.dataset.a; F.alt = F.alt.includes(a) ? F.alt.filter(x => x !== a) : [...F.alt, a]; b.classList.toggle('on'); valida(); guardar() });
    $('#obs') && ($('#obs').oninput = e => { F.obs = e.target.value; valida(); guardar() });
    valida();
  }
  $$('[data-t]', LY).forEach(b => b.onclick = () => { F.tipo = b.dataset.t; F.alt = []; $$('[data-t]', LY).forEach(x => x.classList.toggle('on', x === b)); drawDyn(); guardar() });
  if (F.tipo) $$('[data-t]', LY).forEach(x => x.classList.toggle('on', x.dataset.t === F.tipo));
  drawDyn();
  $('#dex').onchange = e => { F.dataExec = e.target.value || hoje(); guardar() };
  const usarFoto = foto => { F.foto = foto; $('#fprev').src = URL.createObjectURL(foto.blob); $('#fprev').classList.remove('hidden'); $('#flbl').textContent = 'Trocar foto'; if (foto.data && foto.data <= hoje()) { F.dataExec = foto.data; $('#dex').value = foto.data } valida() };
  const deArquivo = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return; $('#flbl').textContent = 'Processando…';
    try { usarFoto(await prepFoto(f)) } catch (err) { console.error(err); $('#flbl').textContent = 'Tirar foto'; toast('Não consegui ler a foto', 1) }
  };
  $('#ffoto').onchange = deArquivo; $('#fgal').onchange = deArquivo;
  $('#fgal').onclick = () => guardar();
  $('#fcam').onclick = async () => {
    guardar();
    const foto = await cameraInterna().catch(() => 'falhou');
    if (foto === 'falhou') { $('#ffoto').click(); return }   // sem câmera interna: usa a câmera do celular
    if (foto) usarFoto(foto);
  };
  $('#shok').onclick = async () => {
    const b = $('#shok'); b.disabled = true; b.textContent = 'Salvando…';
    if (!F.gps) await Promise.race([gpsP, new Promise(r => setTimeout(r, 4000))]);
    const gps = F.gps || (F.foto && F.foto.gps ? Object.assign({ origem: 'foto' }, F.foto.gps) : null);
    const reg = {
      id: uid(), obra: o.id, poste: novo ? null : key, tipo: F.tipo, alt: F.alt, obs: F.obs.trim(), gps, dataExec: F.dataExec,
      marcadoEm: new Date().toISOString(), nome: S.nome, empresa: empresaCampo(o)
    };
    if (novo) { reg.x = +novoPos.x.toFixed(5); reg.y = +novoPos.y.toFixed(5); reg.folha = folhaNovo }
    const fotoB64 = F.foto ? await blobB64(F.foto.blob) : null;
    const item = { pref: o.pref, registro: reg, fotoB64, fotoLocal: F.foto ? 'data:image/jpeg;base64,' + fotoB64 : null };
    // grava primeiro no aparelho (não se perde), depois tenta enviar
    try { await IDB.set('fila:' + reg.id, item) } catch (e) { }
    S.fila.push(item); reindex(); descartar(); closeLayer(); render(true);
    try {
      const s = sessObra(o);
      const j = await api(s, 'registrar', { registro: reg, foto: fotoB64 ? { b64: fotoB64 } : null });
      await IDB.del('fila:' + reg.id).catch(() => { });
      S.fila = S.fila.filter(x => x.registro.id !== reg.id);
      if (j.fiscalizada) { toast('Último poste aprovado: obra medida, aguardando a FF'); await sincronizar() }
      else { toast(F.tipo === 'aprovado' ? 'Poste aprovado' : F.tipo === 'reprovado' ? 'Poste reprovado' : 'Registro salvo'); sincronizar() }
    } catch (e) {
      if (e.rede) { toast('Sem sinal: registro guardado no celular e será enviado sozinho.'); setSt('sem conexão', true) }
      else if (recusaDefinitiva(e)) { await IDB.del('fila:' + reg.id).catch(() => { }); S.fila = S.fila.filter(x => x.registro.id !== reg.id); reindex(); render(true); toast(msgServidor(e), 1) }
      else { toast('O servidor não respondeu agora: registro guardado no celular e será enviado sozinho.'); setSt('servidor ocupado', true) }
    }
  };
}

function lerExif(buf){
  const v=new DataView(buf);if(v.byteLength<4||v.getUint16(0)!==0xFFD8)return {};
  let p=2;
  while(p+4<v.byteLength){const mk=v.getUint16(p);const len=v.getUint16(p+2);
    if(mk===0xFFE1&&v.getUint32(p+4)===0x45786966){return tiff(v,p+10)}
    if((mk&0xFF00)!==0xFF00)break;p+=2+len}
  return {};
  function tiff(v,t){const le=v.getUint16(t)===0x4949;const u16=o=>v.getUint16(o,le),u32=o=>v.getUint32(o,le);
    const ifd=o=>{const n=u16(o),m={};for(let i=0;i<n;i++){const e=o+2+i*12;m[u16(e)]={type:u16(e+2),cnt:u32(e+4),off:e+8}}return m};
    const rat=(o,k)=>{const a=[];for(let i=0;i<k;i++){a.push(u32(o+i*8)/(u32(o+i*8+4)||1))}return a};
    const str=(e)=>{const o=e.cnt>4?t+u32(e.off):e.off;let s='';for(let i=0;i<e.cnt-1;i++)s+=String.fromCharCode(v.getUint8(o+i));return s};
    const out={};
    try{const i0=ifd(t+u32(t+4));
      if(i0[0x8769]){const ex=ifd(t+u32(i0[0x8769].off));const d=ex[0x9003]||ex[0x9004];if(d){const s=str(d);const m=s.match(/^(\d{4}):(\d{2}):(\d{2})/);if(m)out.data=`${m[1]}-${m[2]}-${m[3]}`}}
      if(i0[0x8825]){const g=ifd(t+u32(i0[0x8825].off));
        if(g[2]&&g[4]){const la=rat(t+u32(g[2].off),3),lo=rat(t+u32(g[4].off),3);
          let lat=la[0]+la[1]/60+la[2]/3600,lon=lo[0]+lo[1]/60+lo[2]/3600;
          if(g[1]&&String.fromCharCode(v.getUint8(g[1].off))==='S')lat=-lat;if(g[3]&&String.fromCharCode(v.getUint8(g[3].off))==='W')lon=-lon;
          if(lat&&lon&&Math.abs(lat)<=90&&Math.abs(lon)<=180)out.gps={lat:+lat.toFixed(6),lon:+lon.toFixed(6)}}}
    }catch(e){}
    return out}
}
async function prepFoto(file){
  const buf=await file.arrayBuffer();const ex=lerExif(buf);
  const url=URL.createObjectURL(file);
  const img=await new Promise((ok,ko)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>ko(new Error('imagem inválida'));i.src=url});
  const mx=1280,s=Math.min(1,mx/Math.max(img.naturalWidth,img.naturalHeight));
  const cv=document.createElement('canvas');cv.width=Math.round(img.naturalWidth*s);cv.height=Math.round(img.naturalHeight*s);
  cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);URL.revokeObjectURL(url);
  const blob=await new Promise(r=>cv.toBlob(r,'image/jpeg',.78));
  return {blob,gps:ex.gps||null,data:ex.data||null};
}

/* ================= leitura do projeto (texto do PDF) ================= */
function norm(s){return (s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase();}
/* ===== leitura vetorial do PDF: círculos, segmentos (para riscos) ===== */
function geometriaPdf(ol, vp, OPS) {
  const mul = (m, n) => [m[0]*n[0]+m[2]*n[1], m[1]*n[0]+m[3]*n[1], m[0]*n[2]+m[2]*n[3], m[1]*n[2]+m[3]*n[3], m[0]*n[4]+m[2]*n[5]+m[4], m[1]*n[4]+m[3]*n[5]+m[5]];
  const ap = (m, x, y) => [m[0]*x+m[2]*y+m[4], m[1]*x+m[3]*y+m[5]];
  let ctm = vp.transform.slice(); const st = []; const circ = []; const segs = [];
  for (let i = 0; i < ol.fnArray.length; i++) {
    const fn = ol.fnArray[i], a = ol.argsArray[i];
    if (fn === OPS.save) st.push(ctm.slice());
    else if (fn === OPS.restore) ctm = st.pop() || ctm;
    else if (fn === OPS.transform) ctm = mul(ctm, a);
    else if (fn === OPS.paintFormXObjectBegin) { st.push(ctm.slice()); if (a && a[0]) ctm = mul(ctm, a[0]) }
    else if (fn === OPS.paintFormXObjectEnd) ctm = st.pop() || ctm;
    else if (fn === OPS.constructPath) {
      const ops = a[0], c = a[1]; let k = 0, sub = null;
      const flush = () => {
        if (!sub) return; const P = sub.pts, curves = sub.curves, closed = sub.closed; sub.sg.forEach(g => g[4] = P.length); sub = null;
        if (P.length < 5) return;
        const xs = P.map(p => p[0]), ys = P.map(p => p[1]); const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
        const w = x1 - x0, h = y1 - y0; if (w < 4 || w > 40 || h < 4 || h > 40 || w / h < 0.8 || w / h > 1.25) return;
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; const ds = P.map(p => Math.hypot(p[0] - cx, p[1] - cy));
        const m = ds.reduce((s, d) => s + d, 0) / ds.length; const sd = Math.sqrt(ds.reduce((s, d) => s + (d - m) ** 2, 0) / ds.length);
        const fech = closed || Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) < Math.max(1.5, w * 0.15);
        if ((P.length >= 8 && sd / m < 0.12 && fech) || (curves >= 2 && sd / m < 0.2)) circ.push({ x: cx, y: cy, r: (w + h) / 4 });
      };
      for (const op of ops) {
        if (op === OPS.moveTo) { flush(); sub = { pts: [ap(ctm, c[k], c[k + 1])], curves: 0, closed: false, sg: [] }; k += 2 }
        else if (op === OPS.lineTo) { const p = ap(ctm, c[k], c[k + 1]); if (sub) { const q = sub.pts[sub.pts.length - 1]; const L = Math.hypot(p[0] - q[0], p[1] - q[1]); if (L > 2 && L < 150) { const g = [q[0], q[1], p[0], p[1], 2]; segs.push(g); sub.sg.push(g) } sub.pts.push(p) } k += 2 }
        else if (op === OPS.curveTo) { if (sub) { sub.pts.push(ap(ctm, c[k], c[k + 1]), ap(ctm, c[k + 2], c[k + 3]), ap(ctm, c[k + 4], c[k + 5])); sub.curves++ } k += 6 }
        else if (op === OPS.curveTo2 || op === OPS.curveTo3) { if (sub) { sub.pts.push(ap(ctm, c[k], c[k + 1]), ap(ctm, c[k + 2], c[k + 3])); sub.curves++ } k += 4 }
        else if (op === OPS.rectangle) { flush(); k += 4 }
        else if (op === OPS.closePath) { if (sub) sub.closed = true }
      }
      flush();
    }
  }
  return { circ, segs };
}
/* texto riscado: algum segmento atravessa a faixa do meio do texto cobrindo boa parte da largura */
function riscado(it, segs) {
  const x0 = it.x, x1 = it.x + it.w, yA = it.y - it.h * 0.7, yB = it.y - it.h * 0.05;
  for (const [ax, ay, bx, by, np] of segs) {
    if (np > 3) continue;   // pedaço de linha comprida (rua, divisa): o risco é um traço solto
    const sx0 = Math.min(ax, bx), sx1 = Math.max(ax, bx);
    const ov = Math.min(x1, sx1) - Math.max(x0, sx0); if (ov < Math.max(it.w * 0.5, 3)) continue;
    // o risco começa e termina junto do texto; linha que segue além dele é rua, cerca ou cabo passando por trás
    const mg = it.h * 1.5; if (sx0 < x0 - mg || sx1 > x1 + mg || Math.min(ay, by) < it.y - it.h * 2.4 || Math.max(ay, by) > it.y + it.h * 1.4) continue;
    const mx = Math.max(Math.max(x0, sx0), Math.min((x0 + x1) / 2, Math.min(x1, sx1)));
    const t = bx === ax ? 0.5 : (mx - ax) / (bx - ax); const my = ay + (by - ay) * t;
    if (my >= yA && my <= yB) return true;
  }
  return false;
}
/** Texto dentro de uma caixa (retângulo desenhado em volta): no projeto Copel, é o que se instala. */
function emCaixa(it, segs) {
  const x0 = it.x, x1 = it.x + it.w, h = it.h, cobre = (ax, bx) => Math.min(x1, Math.max(ax, bx)) - Math.max(x0, Math.min(ax, bx)) >= it.w * 0.85;
  let cima = false, baixo = false;
  for (const [ax, ay, bx, by] of segs) {
    if (Math.abs(ay - by) > 0.8 || !cobre(ax, bx)) continue;
    const y = (ay + by) / 2;
    if (y <= it.y - h * 0.55 && y >= it.y - h * 1.5) cima = true;
    else if (y >= it.y - h * 0.2 && y <= it.y + h * 0.7) baixo = true;
    if (cima && baixo) return true;
  }
  return false;
}
/* desenho da folha para georreferenciar no mapa: postes numerados (posição no PDF), coordenadas UTM escritas
   ao lado dos postes ("X:579857 Y:7320588"), códigos de equipamentos existentes (ex.: P0271 = final do nº da chave)
   e a escala do carimbo. A ponte cruza isso com a rede do GEO e devolve cada poste com lat/lon. */
function desenhoFolha(R, W, H, items) {
  if (!R) return null;
  const it = (items || []).filter(i => i.str && i.str.trim()).map(i => ({ x: i.x, y: i.y, w: i.w || 0, h: i.h || 0, s: i.str.trim() }));
  const r1 = v => +(+v).toFixed(1);
  const pts = R.postes.map(p => [r1(p.x * W), r1(p.y * H), p.n]);
  // coordenadas UTM: "X:579857" e "Y:7320588" (linhas vizinhas) ou "X:579873;Y:7320571."
  const X = [], Y = [], utm = [];
  for (const i of it) {
    const m2 = i.s.match(/X\s*[:=]\s*(\d{6}(?:[.,]\d+)?)\s*[;,/ ]\s*Y\s*[:=]\s*(\d{7}(?:[.,]\d+)?)/i);
    if (m2) { utm.push([r1(i.x), r1(i.y), +m2[1].replace(',', '.'), +m2[2].replace(',', '.')]); continue }
    const mx = i.s.match(/^X\s*[:=]\s*(\d{6}(?:[.,]\d+)?)/i), my = i.s.match(/^Y\s*[:=]\s*(\d{7}(?:[.,]\d+)?)/i);
    if (mx) X.push({ ...i, v: +mx[1].replace(',', '.') }); else if (my) Y.push({ ...i, v: +my[1].replace(',', '.') });
  }
  const usY = new Set();
  for (const x of X) {
    let b = null, d = 1e9; Y.forEach((y, k) => { if (usY.has(k)) return; const dd = Math.hypot(y.x - x.x, y.y - x.y); if (dd < d) { d = dd; b = k } });
    if (b != null && d < Math.max(14, x.h * 2.6)) { usY.add(b); utm.push([r1(x.x), r1(x.y), x.v, Y[b].v]) }
  }
  // códigos de equipamento da rede existente (final do nº operacional): letra+4 dígitos ou 5 dígitos isolados
  const eq = it.filter(i => /^([A-Z]\d{4}|\d{5})$/.test(i.s)).map(i => [r1(i.x + i.w / 2), r1(i.y - i.h * .35), i.s]);
  // escala do carimbo: "1:1.200" -> 1200 -> metros por ponto do PDF (1 pt = 0,35278 mm no papel)
  const reE = /^(?:ESCALA\s*:?\s*)?1\s*[:/]\s*(\d{1,2}\.\d{3}|\d{3,5})$/i;
  const lbl = it.find(i => /^ESCALA/i.test(i.s));
  let cand = it.filter(i => reE.test(i.s));
  if (lbl && cand.length > 1) cand.sort((a, b) => Math.hypot(a.x - lbl.x, a.y - lbl.y) - Math.hypot(b.x - lbl.x, b.y - lbl.y));
  const m = cand.length ? cand[0].s.match(reE) : (it.map(i => i.s).join(' ').match(/ESCALA\s*:?\s*1\s*[:/]\s*(\d{1,2}\.\d{3}|\d{3,5})\b/i));
  const den = m ? +m[1].replace('.', '') : 0;
  const esc = den >= 200 && den <= 10000 ? +(den * 0.00035278).toFixed(5) : null;
  return { w: r1(W), h: r1(H), esc, pts, utm, eq: eq.slice(0, 60) };
}
/* postes: número dentro de círculo (glifo "(" ou desenho) + estruturas próximas */
function lerPostes(items, W, H, geo) {
  const it = items.filter(i => i.str && i.str.trim()).map(i => ({ ...i, s: i.str.trim() }));
  const glifos = it.filter(i => i.s === '(').map(i => ({ x: i.x + i.w / 2, y: i.y - i.h * 0.35, r: i.h * 0.5, glifo: true, h: i.h }));
  const circ = (geo ? geo.circ : []).concat(glifos);
  const nums = it.filter(i => /^\d{1,3}$/.test(i.s));
  const postes = []; const usados = new Set(); const usadosIt = new Set();
  for (const n of nums) {
    const cx = n.x + n.w / 2, cy = n.y - n.h * 0.35;
    let best = null, bd = 1e9;
    for (const c of circ) { const d = Math.hypot(c.x - cx, c.y - cy); if (d < bd) { bd = d; best = c } }
    if (!best) continue;
    if (best.glifo) { if (bd > Math.max(9, n.h * 1.6) || best.h < n.h * 1.3) continue }
    else { if (bd > best.r * 0.6 || best.r < n.h * 0.45 || best.r > n.h * 2.5) continue }
    const num = parseInt(n.s, 10); if (usados.has(num)) continue; usados.add(num); usadosIt.add(n);
    postes.push({ n: num, px: best.glifo ? cx : best.x, py: best.glifo ? cy : best.y, r: best.glifo ? n.h : best.r });
  }
  // ---------- estruturas: textos curtos na horizontal, juntados em rótulos e depois em blocos ----------
  const CARIMBO = /^(PROJETO|PROJETISTA|FISCAL|CADASTRO|EMPREITEIRA|LOCAL|CLIENTE|OBRA|OSE|ODI|ODD|ODS|DATA|ESCALA|REF|FOLHA|APROVA|CREA|AVISAR|SOLICITAR)/i;
  const segs = geo ? geo.segs : [];
  // convenção do projeto: riscado = retirar; em caixa = instalar; sem marca = existente (fica)
  const pal = it.filter(i => !usadosIt.has(i) && i.s !== '(' && i.h < 12 && !(i.ang > 4)).map(i => ({ x: i.x, y: i.y, w: i.w, h: i.h, s: i.s }));
  // palavras vizinhas da mesma linha formam um rótulo só (a parede da caixa separa "N3" riscado de "N4" em caixa): "1-25" + "kVA", "N3" + "NSCF" + "TT" + "PR"
  pal.sort((a, b) => a.y - b.y || a.x - b.x);
  const parede = (x0, x1, y, h) => segs.some(([ax, ay, bx, by]) => Math.abs(ax - bx) < 1 && ax > x0 - .5 && ax < x1 + .5 && Math.min(ay, by) < y - h * .3 && Math.max(ay, by) > y - h * .5);
  const rot = [];
  for (const w of pal) {
    const a = rot.find(q => Math.abs(q.y - w.y) < w.h * .25 && Math.abs(q.h - w.h) < w.h * .25 && w.x - (q.x + q.w) > -w.h * .4 && w.x - (q.x + q.w) < w.h * .95 && !parede(q.x + q.w, w.x, w.y, w.h));
    if (a) { a.s += (w.x - (a.x + a.w) > w.h * .12 ? ' ' : '') + w.s; a.w = w.x + w.w - a.x } else rot.push(Object.assign({}, w));
  }
  rot.forEach(q => { q.r = riscado(q, segs); q.c = !q.r && emCaixa(q, segs) });
  // trafo no bloco do poste: "1-25 kVA" (instalar) ou "5604866785-1-15 kVA" (nº Copel do que sai) · estai: "1 - 6,4 mm" · cabeçalho "POSTE-1"
  const TRAFO = /^(?:(\d{6,})\s*-\s*)?(\d+)\s*-\s*(\d+(?:[.,]\d+)?)\s*kVA$/i, ESTAI = /^(\d+)\s*-\s*(\d+[.,]\d+)\s*mm$/i, CAB = /^POSTE\s*-?\s*(\d{1,3})$/i;
  // cola do bloco: coordenada do poste, ângulo, fase, OP, aterramento temporário. Não é estrutura, mas fica na mesma pilha e encurta a distância até o poste
  const COLA = /^([XY]\s*[:=]\s*\d{6,7}|\d{1,3}\s*°|OP\s*:?|FASE\s+[ABC]+|ATERRAMENTO|TEMPORARIO|TEMPORÁRIO|ATERRAMENTO TEMPOR[AÁ]RIO)/i;
  const parteOk = s => /^[A-Z][A-Z0-9\-()\/.]*$/.test(s) && s.length <= 16;
  const ehEstrutura = s0 => {
    const s = s0.replace(/\s+ALTERNATIVA$/i, ''), P = s.split(' '), p = P[0];
    if (s.length < 2 || s.length > 24 || CARIMBO.test(s) || !P.every(parteOk)) return false;
    if (/^[XY][:;]/.test(p) || /^[A-Z]{1,2}\d{3,}$/.test(p) || /\d+X\d+/.test(s)) return false;   // coordenada, código de equipamento, cabo
    if (P.length > 1 && !/^[A-Z]{1,3}\d/.test(p)) return false;                                        // frase comum
    return /\d/.test(p) || p.length <= 3;
  };
  const rotulo = s => { let m = s.match(TRAFO); if (m) return `Trafo ${m[2] !== '1' ? m[2] === '3' && m[1] ? '3Ø ' : m[2] + 'x' : ''}${m[3].replace(',', '.')} kVA${m[1] ? ' (nº ' + m[1] + ')' : ''}`; m = s.match(ESTAI); if (m) return `Estai ${m[2]} mm`; return s.replace(/\s+ALTERNATIVA$/i, '') };
  rot.forEach(q => { q.tipo = CAB.test(q.s) ? 'cab' : TRAFO.test(q.s) || ESTAI.test(q.s) || ehEstrutura(q.s) ? 'est' : COLA.test(q.s) ? 'cola' : '' });
  const cand = rot.filter(q => q.tipo).sort((a, b) => a.y - b.y || a.x - b.x);
  // blocos: pilha de rótulos (alinhados à esquerda ou centralizados) ou lado a lado na mesma linha ("N3" riscado + "N4" em caixa)
  const blocos = [];
  for (const c of cand) {
    const b = blocos.find(b => b.itens.some(q => {
      const dy = c.y - q.y, sob = Math.min(q.x + q.w, c.x + c.w) - Math.max(q.x, c.x);
      if (Math.abs(dy) < c.h * .3) return Math.max(q.x, c.x) - Math.min(q.x + q.w, c.x + c.w) < c.h * 1.6;
      return dy > 0 && dy < Math.max(c.h, q.h) * 2.8 && (Math.abs(q.x - c.x) < 6 || sob > Math.min(q.w, c.w) * .6);
    }));
    if (b) b.itens.push(c); else blocos.push({ itens: [c] });
  }
  blocos.forEach(b => { b.x0 = Math.min(...b.itens.map(i => i.x)); b.x1 = Math.max(...b.itens.map(i => i.x + i.w)); b.y0 = Math.min(...b.itens.map(i => i.y - i.h)); b.y1 = Math.max(...b.itens.map(i => i.y)); b.tem = b.itens.some(i => i.tipo === 'est'); b.cab = b.itens.map(i => i.s.match(CAB)).find(Boolean) });
  // cada bloco vai para o poste mais perto (até 48 pontos; até 66 se o poste ficou sem nada e é mesmo o mais perto do bloco)
  const pares = [];
  for (const b of blocos) {
    if (!b.tem) continue;
    const dono = b.cab && postes.find(p => p.n === +b.cab[1]);   // bloco com cabeçalho "POSTE-1": é desse poste, esteja onde estiver
    if (dono) { pares.push({ b, p: dono, d: -1 }); continue }
    for (const p of postes) { const d = Math.hypot(Math.max(b.x0 - p.px, 0, p.px - b.x1), Math.max(b.y0 - p.py, 0, p.py - b.y1)); if (d <= 66) pares.push({ b, p, d }) }
  }
  pares.sort((a, b) => a.d - b.d);
  const dado = new Set();
  for (const { b, p, d } of pares) {
    if (dado.has(b)) continue;
    if (p.blocos && !(p.blocoD < 0) && d > 26) continue;                    // segundo bloco só se estiver colado no poste
    if (d > 48 && pares.some(q => q.b === b && q.d < d - .1)) continue;
    if (p.blocos && p.blocos.length >= 2) continue;
    dado.add(b); (p.blocos = p.blocos || []).push(b); if (p.blocoD == null) p.blocoD = d;
  }
  // a folha usa caixa? então o que está sem marca é existente, mesmo num bloco sem nenhuma caixa
  const usaCaixa = blocos.reduce((n, b) => n + b.itens.filter(i => i.tipo === 'est' && i.c && !i.r).length, 0) >= 2;
  for (const p of postes) {
    const its = (p.blocos || []).flatMap(b => b.itens).filter(i => i.tipo === 'est');
    const temCaixa = usaCaixa || its.some(e => e.c), vistos = new Set();
    // Projeto sem nenhuma caixa (modelo antigo): o que não está riscado é instalar.
    const est = its.map(e => e.r ? { t: rotulo(e.s), r: true } : temCaixa && !e.c ? { t: rotulo(e.s), r: false, ex: true } : { t: rotulo(e.s), r: false })
      .filter(e => { const k = e.t + (e.r ? '-' : e.ex ? '=' : '+'); if (vistos.has(k)) return false; vistos.add(k); return true });
    p.estruturas = est;
    const mud = est.filter(e => !e.ex), ri = mud.filter(e => e.r).length;
    // só retirada e nada fica = retirar o poste; se alguma estrutura fica (existente), é modificação
    p.acao = !mud.length ? '' : ri === mud.length ? (est.some(e => e.ex) ? 'modificar' : 'retirar') : ri ? 'modificar' : 'instalar';
    const L = f => mud.filter(f).map(e => e.t).join(' · ');
    p.nota = [ri < mud.length && 'Instalar: ' + L(e => !e.r), ri && 'Retirar: ' + L(e => e.r)].filter(Boolean).join(' | ');
  }
  return postes.sort((a, b) => a.n - b.n).map(p => ({ n: p.n, x: +(p.px / W).toFixed(5), y: +(p.py / H).toFixed(5), nota: p.nota, acao: p.acao, estruturas: p.estruturas }));
}
function analisarTexto(items,W,H,MUN,geo){
  const it=items.filter(i=>i.str&&i.str.trim()).map(i=>({...i,s:i.str.trim()}));
  const postes=lerPostes(items,W,H,geo);
  const LBL=['PROJETO:','PROJETISTA:','FISCAL:','CADASTRO:','EMPREITEIRA:','LOCAL:','CLIENTE:','OBRA:','OSE:','ODI:','ODD:','ODS:','DATA:','ESCALA:','REF:','FOLHA:','APROVAÇÃO:','CREA:'];
  const isLbl=s=>LBL.includes(s.toUpperCase())||/:$/.test(s);
  function campo(lbl){
    for(const l of it.filter(i=>i.s.toUpperCase()===lbl)){
      const row=it.filter(i=>i!==l&&Math.abs(i.y-l.y)<3.5&&i.x>l.x+1&&i.x<l.x+320).sort((a,b)=>a.x-b.x);
      const out=[];let lastX=l.x+l.w;
      for(const r of row){if(isLbl(r.s))break;if(r.x-lastX>40&&out.length)break;lastX=r.x+r.w;if(/^[^0-9]$/.test(r.s)||/^[a-z|]{1,2}$/.test(r.s))continue;out.push(r.s)}
      const v=out.join(' ').replace(/\s+/g,' ').replace(/\s+[A-Za-z|]$/,'').trim();
      if(v)return v;
    }
    return '';
  }
  const f={projeto:campo('PROJETO:'),cliente:campo('CLIENTE:'),descricao:campo('OBRA:'),local:campo('LOCAL:'),ose:campo('OSE:'),projetista:campo('PROJETISTA:'),dataProjeto:campo('DATA:')};
  f.projeto=(f.projeto.match(/(?<!\d)\d{7}(?!\d)/)||f.projeto.match(/\d{5,8}/)||[f.projeto])[0];   // nº Copel = 7 dígitos (sem letra grudada do PDF)
  const txt=norm(f.local+' '+f.cliente+' '+f.descricao);let mun='';
  for(const m of MUN){const k=norm(m);if(k.length>3&&new RegExp('(^|[^A-Z])'+k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'([^A-Z]|$)').test(txt)&&k.length>norm(mun).length)mun=m}
  const all=it.map(i=>i.s).join(' ');
  const m=all.match(/\(?\s*(\d{6}(?:[.,]\d+)?)\s*[,;]\s*(\d{7}(?:[.,]\d+)?)\s*\)?/);
  let utm=null;if(m){const e=parseFloat(m[1].replace(',','.')),n=parseFloat(m[2].replace(',','.'));if(e>150000&&e<850000&&n>6900000&&n<7600000)utm={e,n}}
  let ll=null;const md=all.match(/(-2[2-7][.,]\d{3,})\s*[,;]\s*(-(?:4[89]|5[0-4])[.,]\d{3,})/);if(md)ll={lat:parseFloat(md[1].replace(',','.')),lon:parseFloat(md[2].replace(',','.'))};
  return {postes,campos:f,municipio:mun,utm,ll};
}
function utmToLatLon(E,N,zone=22){
  const a=6378137,f=1/298.257223563,k0=0.9996,e2=f*(2-f),ep2=e2/(1-e2);
  const x=E-500000,y=N-10000000,M=y/k0,mu=M/(a*(1-e2/4-3*e2*e2/64-5*e2**3/256));
  const e1=(1-Math.sqrt(1-e2))/(1+Math.sqrt(1-e2));
  const p1=mu+(3*e1/2-27*e1**3/32)*Math.sin(2*mu)+(21*e1*e1/16-55*e1**4/32)*Math.sin(4*mu)+(151*e1**3/96)*Math.sin(6*mu)+(1097*e1**4/512)*Math.sin(8*mu);
  const C1=ep2*Math.cos(p1)**2,T1=Math.tan(p1)**2,N1=a/Math.sqrt(1-e2*Math.sin(p1)**2),R1=a*(1-e2)/(1-e2*Math.sin(p1)**2)**1.5,D=x/(N1*k0);
  const lat=p1-(N1*Math.tan(p1)/R1)*(D*D/2-(5+3*T1+10*C1-4*C1*C1-9*ep2)*D**4/24+(61+90*T1+298*C1+45*T1*T1-252*ep2-3*C1*C1)*D**6/720);
  const lon=(D-(1+2*T1+C1)*D**3/6+(5-2*C1+28*T1-3*C1*C1+8*ep2+24*T1*T1)*D**5/120)/Math.cos(p1);
  return {lat:lat*180/Math.PI,lon:(zone*6-183)+lon*180/Math.PI};
}

/* ================= instalar no celular ================= */
let promptInstalar = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); promptInstalar = e; const el = $('#inst'); el && mostrarInstalar(el) });
function instalado() { return matchMedia('(display-mode: standalone)').matches || navigator.standalone }
function mostrarInstalar(el) {
  if (!el || instalado() || lsGet('fisc.instOk', false)) return;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (promptInstalar) {
    el.innerHTML = `<div class="note ok-note" style="margin-top:10px;display:flex;gap:10px;align-items:center"><div style="flex:1">Instale o app no celular para abrir direto pelo ícone, até sem sinal.</div><button class="btn sm pri" id="instb">Instalar</button><button class="btn sm ghost" id="instx">×</button></div>`;
    $('#instb').onclick = async () => { promptInstalar.prompt(); const r = await promptInstalar.userChoice; promptInstalar = null; el.innerHTML = ''; if (r.outcome === 'accepted') toast('App instalado') };
  } else if (ios) {
    el.innerHTML = `<div class="note ok-note" style="margin-top:10px;display:flex;gap:10px;align-items:center"><div style="flex:1">Para instalar no iPhone: toque em <b>Compartilhar</b> (quadrado com seta) e depois em <b>Adicionar à Tela de Início</b>.</div><button class="btn sm ghost" id="instx">×</button></div>`;
  } else return;
  $('#instx').onclick = () => { lsSet('fisc.instOk', true); el.innerHTML = '' };
}

/* ================= tela inicial por papel ================= */
/* Cada papel abre direto no que importa para ele no dia: sem filtro, sem procurar. */
/** Usa o nome cadastrado na aba chaves quando a pessoa ainda não digitou o dela. */
function garantirNome() { if (S.nome) return; const r = S.sess.map(s => s.responsavel).find(Boolean); if (r) { S.nome = r; lsSet('fisc.nome', r) } }
const FUNC_NOME = { gestor: 'Gestor', supervisor_obra: 'Supervisor de obras', fiscal: 'Fiscal', encarregado: 'Encarregado', supervisor_emp: 'Supervisor', dono: 'Dono da empreiteira' };
const funcaoDe = s => s.funcao || (s.papel === 'gestor' ? 'gestor' : s.papel === 'fiscal' ? 'fiscal' : 'supervisor_emp');
const ORDEM_F = ['gestor', 'supervisor_obra', 'fiscal', 'dono', 'supervisor_emp', 'encarregado'];
function minhaFuncao() { const fs = S.sess.map(funcaoDe); return ORDEM_F.find(f => fs.includes(f)) || 'supervisor_emp' }
const todasPdes = () => S.sess.flatMap(s => ((S.raw[s.pref] || {}).pdes || []).map(d => Object.assign({ pref: s.pref }, d, { postes: Array.isArray(d.postes) ? d.postes : [], itens: d.itens || {} })));
/** PDEs das obras ainda ativas: obra encerrada não tem mais equipe em campo nem postes a programar */
const pdesIni = () => todasPdes().filter(d => { const o = getObra(d.obra); return o && o.status !== 'concluida' && o.status !== 'cancelada' });
/** mês (aaaa-mm) no horário local, a partir de uma data ISO (as aprovações são gravadas em UTC) */
const mesLocal = v => { const t = String(v || ''); if (t.length <= 10) return t.slice(0, 7); const d = new Date(t); return isNaN(d) ? t.slice(0, 7) : d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') };
const ativasIni = () => obrasVisiveis().filter(o => o.status !== 'concluida' && o.status !== 'cancelada' && S.idx[o.id]);
const normNome = v => String(v || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
function rotData(d) { if (d === hoje()) return 'Hoje'; if (d === amanha()) return 'Amanhã'; const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${SEMANA[new Date(d + 'T12:00:00').getDay()]} ${m[3]}/${m[2]}` : '—' }
function abrirObraIni(id) { go(S.mode === 'campo' ? 'campo-' + id : 'obra-' + id) }
const usPosteIni = (o, key, I0) => { const I = I0 || S.idx[o.id]; const sm = I && I.sim; if (sm && key.startsWith('P')) return Number(sm.postes[key.slice(1)]) || 0; return I && I.tot ? (o.us || 0) / I.tot : 0 };
function pdeProg(d) {
  const o = getObra(d.obra); if (!o || !S.idx[o.id]) return { o: null, feitos: 0, tot: d.postes.length };
  const I = S.idx[o.id]; let f = 0; for (const k of d.postes) { const st = I.postes.get(k); if (st && st.last && EXEC.has(st.last.tipo)) f++ }
  return { o, feitos: f, tot: d.postes.length };
}
/** Cartão de PDE. modo: 'enc' (encarregado: nº grande + postes e o que fazer), 'sup' (supervisor), 'cop' (Copel). */
function pdeCardHtml(d, modo) {
  const { o, feitos, tot } = pdeProg(d);
  const aprov = d.status === 'aprovado';
  const num = aprov && d.numeroPde ? `<div class="pdenum">${esc(d.tipo)} <span>${esc(d.numeroPde)}</span></div>` : `<div class="pdenum pend">${esc(d.tipo)} · ${aprov ? 'aprovado' : d.status === 'devolvido' ? 'devolvido' : 'aguardando nº do fiscal'}</div>`;
  const quando = `${rotData(d.data)} · ${esc(d.horaIni || '')}–${esc(d.horaFim || '')}${d.operacional ? ` · operacional <b>${esc(d.operacional)}</b>` : ''}`;
  const onde = `${esc(d.projeto || '')}${d.municipio ? ' · ' + esc(d.municipio) : ''}`;
  const quem = modo === 'enc' ? '' : `<div class="small">👷 ${esc(d.encarregado || '—')}${d.telefone ? ` · <a href="tel:${esc(d.telefone)}">${esc(d.telefone)}</a>` : ''}${modo === 'cop' ? ` · ${esc(d.empreiteira || '')}` : ''}</div>`;
  const prog = tot ? `<div class="pdeprog"><div class="bar" style="height:7px;flex:1"><i class="b-ok" style="width:${feitos / tot * 100}%"></i></div><span class="small">${feitos}/${tot} postes</span></div>` : '';
  const lista = modo === 'enc' && o ? `<div class="pdepostes">${d.postes.map(k => { const st = S.idx[o.id].postes.get(k); const ok = st && st.last && EXEC.has(st.last.tipo); const it = d.itens[k] || []; return `<div class="pp${ok ? ' ok' : ''}"><b>${ok ? '✓ ' : ''}${esc(rotuloPoste(o, k))}</b>${it.length ? `<span>${esc(it.join(' · '))}</span>` : ''}</div>` }).join('')}${d.itens._complemento ? `<div class="pp"><b>Complemento</b><span>${esc(d.itens._complemento)}</span></div>` : ''}</div>` : '';
  const dev = (d.status === 'devolvido' && d.motivo ? `<div class="small" style="color:var(--bad);margin-top:4px"><b>Motivo:</b> ${esc(d.motivo)}</div>` : '')
    + (modo === 'cop' && esperaTx(d) ? `<div>${esperaTx(d)}</div>` : '')
    + (modo !== 'enc' && aprov && d.tipo !== 'DEC Voluntário' && d.data >= hoje() ? `<div class="small muted">programação confirma até ${dBR(confirmarAte(d))}</div>` : '');
  const bts = [];
  if (o && (modo === 'enc' || modo === 'sup')) bts.push(`<button class="btn sm ${modo === 'enc' ? 'pri' : 'ghost'}" data-pfoco="${esc(d.id)}">📍 ${modo === 'enc' ? 'Abrir postes no mapa' : 'Ver no mapa'}</button>`);
  if (modo === 'sup' && d.status === 'devolvido') bts.push(`<button class="btn sm pri" data-pcor="${esc(d.id)}">Corrigir e reenviar</button>`);
  if (modo === 'cop') bts.push(`<button class="btn sm ${d.status === 'solicitado' ? 'pri' : 'ghost'}" data-pdet="${esc(d.id)}">${d.status === 'solicitado' ? 'Analisar' : 'Detalhes'}</button>`);
  return `<div class="fcard pdec ${modo}">${num}<div class="small" style="margin-top:2px">${quando}</div><div class="small muted">${onde}</div>${quem}${dev}${prog}${lista}${bts.length ? `<div class="pdebts">${bts.join('')}</div>` : ''}</div>`;
}
function ligarPdeCards(root, L) {
  const ach = id => L.find(x => x.id === id);
  $$('[data-pfoco]', root).forEach(b => b.onclick = () => { const d = ach(b.dataset.pfoco); S.focoPde = { obra: d.obra, postes: d.postes, rot: `${d.tipo} ${d.numeroPde || ''}`.trim() }; go('campo-' + d.obra) });
  $$('[data-pcor]', root).forEach(b => b.onclick = () => { const d = ach(b.dataset.pcor); PDE_CORRIGIR = d; go('campo-' + d.obra) });
  $$('[data-pdet]', root).forEach(b => b.onclick = () => detalhePde(ach(b.dataset.pdet)));
  $$('[data-oi]', root).forEach(b => b.onclick = () => abrirObraIni(b.dataset.oi));
  $$('[data-opde]', root).forEach(b => b.onclick = e => { e.stopPropagation(); S.abrirPde = b.dataset.opde; go('campo-' + b.dataset.opde) });
  $$('[data-sc]', root).forEach(b => b.onclick = e => { e.preventDefault(); const t = $('#' + b.dataset.sc); t && t.scrollIntoView({ behavior: 'smooth', block: 'start' }) });
}
const secIni = (id, tit, corpo, cls = '') => corpo ? `<div class="hsec ${cls}" id="${id}"><div class="hsec-t">${tit}</div>${corpo}</div>` : '';
const stripIni = L => `<div class="hstrip">${L.map(([n, l, cls, sc]) => `<a href="#" class="hc ${cls || ''}${n ? '' : ' zero'}" ${sc ? `data-sc="${sc}"` : ''}><b>${n}</b><span>${l}</span></a>`).join('')}</div>`;
const vazioIni = t => `<div class="fcard empty">${t}</div>`;
function obraLinhaIni(o, extra, acao) {
  const I = S.idx[o.id]; const d = diasAte(o.prazo);
  return `<div class="fcard cl hob" data-oi="${esc(o.id)}"><div class="t"><b>${esc(o.projeto)}</b>${extra || `<span class="pct" style="color:var(--or)">${fmt1(I.pct * 100)}%</span>`}</div>
   <div class="s">${esc(o.descricao || '')}${o.municipio ? ' · ' + esc(o.municipio) : ''}${souCopel() ? ' · ' + esc(o.empreiteira || '') : ''}${o.prazo ? ` · prazo ${dBR(o.prazo)}${d != null && d < 0 && I.pct < 1 ? ' <b style="color:var(--bad)">(vencido)</b>' : ''}` : ''}</div>${acao || ''}</div>`;
}
function cabecalhoIni(f, subt) {
  const s0 = S.sess[0] || {}; const nome = S.nome || s0.responsavel || '';
  const quem = souCopel() ? 'Copel' : (s0.empresa || '');
  const fila = S.fila.length ? `<div class="note" style="margin-top:10px">${S.fila.length} registro(s) aguardando sinal para enviar. <button class="btn sm" id="envf">Tentar agora</button></div>` : '';
  if (S.mode === 'campo') return `<div class="fhead"><div class="who"><div><b>${esc(nome || FUNC_NOME[f])}</b><div class="small muted">${esc(FUNC_NOME[f])} · ${esc(quem)} · ${dBR(hoje())}</div></div><a class="btn sm ghost" href="#conta" style="text-decoration:none">Conta</a></div>${fila}<div id="inst"></div></div>`;
  return `<div class="hhead"><div><h2 style="margin:0">${nome ? 'Olá, ' + esc(nome.split(' ')[0]) : FUNC_NOME[f]}</h2><div class="small muted">${esc(FUNC_NOME[f])} · ${esc(quem)} · ${rotData(hoje())} ${dBR(hoje())}${subt ? ' · ' + subt : ''}</div></div></div>${fila}`;
}
function vInicio(app) {
  const f = minhaFuncao();
  if ((f === 'encarregado' || f === 'supervisor_emp') && !S.nome && !(S.sess[0] || {}).responsavel) { app.innerHTML = ''; pedirNome(() => render()); return }
  const fn = { encarregado: iniEncarregado, supervisor_emp: iniSupEmp, dono: iniDono, fiscal: iniFiscal, supervisor_obra: iniSupObra, gestor: iniGestor }[f] || iniSupEmp;
  const body = fn();
  app.innerHTML = `<div class="hini ${S.mode === 'campo' ? 'campo' : 'gestao'}">${cabecalhoIni(f, body.subt)}${body.html}</div>`;
  ligarPdeCards(app, pdesIni());
  $('#envf') && ($('#envf').onclick = () => enviarFila());
  $('#inst') && mostrarInstalar($('#inst'));
  body.depois && body.depois(app);
}

/* --- Encarregado: o PDE do dia, o nº para ligar na central e os postes que vai mexer --- */
function iniEncarregado() {
  const s0 = S.sess[0] || {}; const eu = [normNome(S.nome), normNome(s0.responsavel)].filter(Boolean);
  const meu = d => { const a = normNome(d.encarregado); return a && eu.some(b => a === b || a.startsWith(b + ' ') || b.startsWith(a + ' ')) };
  const L = pdesIni().filter(d => d.status !== 'cancelado');
  const hojeL = L.filter(d => d.data === hoje()), amL = L.filter(d => d.data === amanha());
  const meusHoje = hojeL.filter(meu), meusAm = amL.filter(meu);
  const ordem = (a, b) => String(a.horaIni).localeCompare(String(b.horaIni));
  let hj;
  if (meusHoje.length) hj = meusHoje.sort(ordem).map(d => pdeCardHtml(d, 'enc')).join('');
  else if (hojeL.length) hj = `<div class="small muted" style="margin:0 2px 8px">Nenhum PDE no seu nome hoje. Estes são os da empresa:</div>` + hojeL.sort(ordem).map(d => pdeCardHtml(d, 'enc')).join('');
  else hj = vazioIni('Nenhum PDE programado para hoje.<br><a href="#campo">Ver as obras da empresa</a>');
  const am = (meusAm.length ? meusAm : amL).sort(ordem).map(d => pdeCardHtml(d, 'sup')).join('');
  const rep = ativasIni().filter(o => S.idx[o.id].rep).map(o => obraLinhaIni(o, `<span class="chip bad">${S.idx[o.id].rep} reprovado(s)</span>`)).join('');
  return { html: `<div class="hcol">${secIni('h-hoje', `Hoje · ${dBR(hoje())}`, hj)}${secIni('h-am', `Amanhã${meusAm.length ? '' : ' · empresa'}`, am)}${secIni('h-rep', 'Refazer: reprovados pelo fiscal', rep, 'alerta')}
    <a class="fcard" href="#campo" style="display:block;text-decoration:none;color:inherit;text-align:center"><b>📍 Todas as obras da empresa</b></a></div>` };
}

/* --- Supervisor da empreiteira: o que pedir de PDE, o que está pendente, hoje e amanhã das equipes --- */
function iniSupEmp() {
  const L = pdesIni().filter(d => d.status !== 'cancelado');
  const ordem = (a, b) => String(a.data + a.horaIni).localeCompare(String(b.data + b.horaIni));
  const dev = L.filter(d => d.status === 'devolvido').sort(ordem);
  const hj = L.filter(d => d.data === hoje() && d.status === 'aprovado').sort(ordem);
  const am = L.filter(d => d.data === amanha()).sort(ordem);
  const sol = L.filter(d => d.status === 'solicitado' && d.data !== amanha()).sort(ordem);
  // obras com postes por executar que não estão em nenhum PDE de hoje em diante
  const cobertos = {}; L.filter(d => (d.status === 'aprovado' || d.status === 'solicitado') && String(d.data) >= hoje()).forEach(d => d.postes.forEach(k => { cobertos[d.obra + '|' + k] = 1 }));
  const prog = ativasIni().map(o => { const I = S.idx[o.id]; let n = 0; for (const p of o.postes) { const k = 'P' + p.n, st = I.postes.get(k); if (!(st && st.last && EXEC.has(st.last.tipo)) && !cobertos[o.id + '|' + k]) n++ } return { o, n } }).filter(x => x.n).sort((a, b) => b.n - a.n);
  const rep = ativasIni().filter(o => S.idx[o.id].rep);
  const dp = docsPend();
  const strip = stripIni([[dev.length, 'devolvidos', 'bad', 'h-dev'], [hj.length, 'hoje', '', 'h-hoje'], [am.length, 'amanhã', '', 'h-am'], [sol.length + am.filter(d => d.status === 'solicitado').length, 'com o fiscal', '', 'h-sol'], [prog.length, 'obras sem PDE', 'or', 'h-prog'], [dp, 'para assinar', dp ? 'or' : '', 'h-doc']]);
  const semEnc = equipeMinha().some(e => e.ativo) ? ativasIni().filter(o => !o.encarregado) : [];
  const html = strip + `<div class="hcol">
    ${semEnc.length ? secIni('h-desp', `Obras sem encarregado (${semEnc.length})`, `<a class="fcard" href="#equipe" style="display:block;text-decoration:none;color:inherit;background:#fff7ed;border:1px solid #fed7aa"><b>👷 Despachar ${semEnc.length} obra(s) para os encarregados</b><div class="small muted">Enquanto não despachar, toda a equipe vê a obra.</div></a>`) : ''}
    ${secIni('h-dev', 'Devolvidos pelo fiscal: corrigir', dev.map(d => pdeCardHtml(d, 'sup')).join(''), 'alerta')}
    ${secIni('h-hoje', `Hoje · ${dBR(hoje())} · equipes em campo`, hj.length ? hj.map(d => pdeCardHtml(d, 'sup')).join('') : vazioIni('Nenhum PDE aprovado para hoje.'))}
    ${secIni('h-am', `Amanhã · ${dBR(amanha())} · preparar`, am.length ? am.map(d => pdeCardHtml(d, 'sup')).join('') : vazioIni('Nada programado para amanhã.'))}
    ${secIni('h-sol', 'Aguardando o fiscal', sol.map(d => pdeCardHtml(d, 'sup')).join(''))}
    ${secIni('h-prog', 'Precisa programar PDE', prog.slice(0, 12).map(x => obraLinhaIni(x.o, `<span class="chip or">${x.n} poste(s) sem PDE</span>`, `<div style="margin-top:8px"><button class="btn sm pri" data-opde="${esc(x.o.id)}">Pedir PDE/PLV</button></div>`)).join(''))}
    ${secIni('h-rep', 'Reprovados pelo fiscal: refazer', rep.map(o => obraLinhaIni(o, `<span class="chip bad">${S.idx[o.id].rep} reprovado(s)</span>${!pendFinal(o).naoExec.length ? ' <span class="chip bad">trava a medição final</span>' : ''}`)).join(''), 'alerta')}
    ${secIni('h-doc', 'Documentos', dp ? `<a class="fcard" href="#assinar" style="display:block;text-decoration:none;color:inherit;background:#fff7ed;border:1px solid #fed7aa"><b>📄 ${dp} documento(s) aguardando assinatura</b><div class="small muted">AES, BMD, FF e vistoria · toque para assinar</div></a>` : (!assTotal() ? `<a class="fcard" href="#assinatura" style="display:block;text-decoration:none;color:inherit;background:#eff6ff;border:1px solid #bfdbfe"><b>✍️ Cadastre a assinatura da empresa</b><div class="small muted">Uma vez só: desenha a assinatura e cria um PIN.</div></a>` : ''))}
  </div>`;
  return { html };
}

/* --- Dono da empreiteira: quanto tem para executar, quanto já foi medido, onde estão os riscos --- */
function iniDono() {
  const A = ativasIni(); let pt = 0, pe = 0, usP = 0, usE = 0, usM = 0, usMC = 0;
  A.forEach(o => { const I = S.idx[o.id]; pt += I.tot; pe += I.exec; usP += I.usPrev; usE += I.usExec; usM += I.usMed; usMC += I.usMedCampo });
  const aMedir = Math.max(0, usE - usMC);
  const venc = A.filter(o => { const d = diasAte(o.prazo); return d != null && d < 0 && S.idx[o.id].pct < 1 });
  const vencendo = A.filter(o => { const d = diasAte(o.prazo); return d != null && d >= 0 && d <= 15 && S.idx[o.id].pct < 1 });
  const L = pdesIni().filter(d => d.status === 'aprovado' && String(d.data) >= hoje() && String(d.data) <= diaMais(6));
  const dp = docsPend(), dev = pdesIni().filter(d => d.status === 'devolvido').length;
  const kpis = `<div class="grid k4 hk">
    <div class="kpi"><b>${A.length}</b><span>obras em andamento</span><small>${fmt(pe)} de ${fmt(pt)} postes executados (${pt ? fmt1(pe / pt * 100) : 0}%)</small></div>
    <div class="kpi"><b>${fmt(usP)}</b><span>US previstas</span><small>carteira das obras em andamento</small></div>
    <div class="kpi"><b>${fmt(usE)}</b><span>US executadas</span><small>${usP ? fmt1(usE / usP * 100) + '%' : '—'} do previsto</small></div>
    <div class="kpi"><b>${fmt(usM)}</b><span>US medidas</span><small>${fmt(aMedir)} US executadas aguardando medição</small></div></div>`;
  const travadas = A.filter(o => { const p = pendFinal(o); return !p.naoExec.length && p.rep.length });
  const atenc = [venc.length && `<div class="fcard" style="border-left:4px solid var(--bad)"><b>${venc.length} obra(s) com prazo vencido</b><div class="small muted">${venc.slice(0, 4).map(o => esc(o.projeto)).join(', ')}${venc.length > 4 ? '…' : ''}</div></div>`,
    vencendo.length && `<div class="fcard" style="border-left:4px solid var(--or)"><b>${vencendo.length} obra(s) vencendo em até 15 dias</b><div class="small muted">${vencendo.slice(0, 4).map(o => `${esc(o.projeto)} (${dBR(o.prazo)})`).join(', ')}</div></div>`,
    dp && `<a class="fcard" href="#assinar" style="display:block;text-decoration:none;color:inherit;border-left:4px solid var(--or)"><b>${dp} documento(s) para assinar</b><div class="small muted">toque para assinar</div></a>`,
    dev && `<div class="fcard" style="border-left:4px solid var(--bad)"><b>${dev} PDE devolvido(s) pelo fiscal</b><div class="small muted">o supervisor precisa corrigir</div></div>`,
    travadas.length && `<div class="fcard" style="border-left:4px solid var(--bad)"><b>${travadas.length} obra(s) com poste reprovado travando a medição final</b><div class="small muted">${travadas.slice(0, 4).map(o => esc(o.projeto)).join(', ')}${travadas.length > 4 ? '…' : ''}</div></div>`].filter(Boolean).join('');
  const porDia = {}; L.forEach(d => { (porDia[d.data] = porDia[d.data] || []).push(d) });
  const semana = Object.keys(porDia).sort().map(dt => `<div class="fcard"><div class="t"><b>${rotData(dt)} ${dBR(dt)}</b><span class="small">${porDia[dt].length} PDE · ${porDia[dt].reduce((n, d) => n + d.postes.length, 0)} postes</span></div><div class="small muted">${porDia[dt].map(d => `${esc(d.encarregado || '—')} (${esc(d.projeto)})`).join(' · ')}</div></div>`).join('');
  const obras = A.slice().sort((a, b) => (diasAte(a.prazo) ?? 999) - (diasAte(b.prazo) ?? 999)).map(o => { const I = S.idx[o.id]; return obraLinhaIni(o, `<span class="small"><b>${fmt(I.usMed)}</b> / ${fmt(I.usPrev)} US</span>`, `<div class="bar" style="height:8px;margin-top:6px"><i class="b-ok" style="width:${I.pct * 100}%"></i></div><div class="small muted" style="margin-top:4px">${I.exec}/${I.tot} postes · ${I.fis} medidos</div>`) }).join('');
  return { html: kpis + `<div class="hcol">${secIni('h-at', 'Atenção', atenc, 'alerta')}${secIni('h-sem', 'Próximos 7 dias em campo', semana || vazioIni('Nenhum PDE aprovado para os próximos dias.'))}${secIni('h-ob', 'Obras', obras || vazioIni('Nenhuma obra em andamento.'))}</div>` };
}

/* --- Fiscal: o que medir, o que analisar, o que encerrar, onde as equipes estão hoje --- */
function iniFiscal() {
  const meus = S.sess.filter(s => s.papel !== 'empreiteira').map(s => normNome(s.responsavel)).filter(Boolean);
  const souEu = d => meus.includes(normNome(d.fiscal));
  const P = pdesIni();
  const anal = P.filter(d => d.status === 'solicitado').sort((a, b) => (souEu(b) - souEu(a)) || String(a.data + a.horaIni).localeCompare(String(b.data + b.horaIni)));
  const A = ativasIni();
  const afis = A.map(o => ({ o, n: aFiscalizar(o).length })).filter(x => x.n).sort((a, b) => b.n - a.n);
  const enc = A.filter(o => pendFinal(o).pronta);
  const corr = A.filter(o => { const p = pendFinal(o); return !p.naoExec.length && p.rep.length });
  const campo = P.filter(d => d.status === 'aprovado' && d.data === hoje()).sort((a, b) => String(a.horaIni).localeCompare(String(b.horaIni)));
  const npost = afis.reduce((n, x) => n + x.n, 0);
  const strip = stripIni([[npost, 'postes a fiscalizar', npost ? 'or' : '', 'h-fis'], [anal.length, 'PDE para analisar', anal.length ? 'or' : '', 'h-an'], [enc.length, 'prontas para a final', enc.length ? 'ok' : '', 'h-enc'], [campo.length, 'equipes em campo hoje', '', 'h-cam']]);
  const modP = modsPendentes();
  const html = strip + `<div class="hgrid"><div class="hcol">
    ${modP.length ? secIni('h-mod', `Modificações de projeto para analisar (${modP.length})`, modP.map(m => obraLinhaIni(getObra(m.obra), `<span class="chip" style="background:#f3e8ff;color:#7e22ce">${m.itens.length} alteração(ões)</span>`)).join(''), 'alerta') : ''}
    ${secIni('h-an', 'PDE/PLV para analisar', anal.length ? anal.map(d => pdeCardHtml(d, 'cop')).join('') : vazioIni('Nenhum pedido aguardando análise ✓'))}
    ${secIni('h-fis', 'Postes executados aguardando fiscalização', afis.length ? afis.map(x => obraLinhaIni(x.o, `<span class="chip or">${x.n} a fiscalizar</span>`)).join('') : vazioIni('Nada aguardando fiscalização ✓'))}
   </div><div class="hcol">
    ${secIni('h-enc', 'Prontas para a medição final (todos os postes aprovados)', enc.map(o => obraLinhaIni(o, '<span class="chip ok">pronta para a final</span>')).join(''))}
    ${corr.length ? secIni('h-corr', 'Executadas, aguardando correção da empreiteira para a final', corr.map(o => obraLinhaIni(o, `<span class="chip bad">${pendFinal(o).rep.length} reprovado(s)</span>`)).join(''), 'alerta') : ''}
    ${secIni('h-cam', `Em campo hoje · ${dBR(hoje())}`, campo.length ? campo.map(d => pdeCardHtml(d, 'cop')).join('') : vazioIni('Nenhum PDE aprovado para hoje.'))}
   </div></div>`;
  return { html };
}

/* --- Supervisor de obras (Copel): empenhar, destravar, prazos e o que acontece em campo --- */
function iniSupObra() {
  const A = ativasIni();
  const aes = S.sess.filter(s => s.papel === 'gestor').reduce((n, s) => n + aesPendentes(s.pref).length, 0);
  const venc = A.filter(o => { const d = diasAte(o.prazo); return d != null && d < 0 && S.idx[o.id].pct < 1 }).sort((a, b) => diasAte(a.prazo) - diasAte(b.prazo));
  const vencendo = A.filter(o => { const d = diasAte(o.prazo); return d != null && d >= 0 && d <= 15 && S.idx[o.id].pct < 1 }).sort((a, b) => diasAte(a.prazo) - diasAte(b.prazo));
  const semIni = A.filter(o => S.idx[o.id].etapa === 'empenhada' && o.empenhoEm && diasAte(String(o.empenhoEm).slice(0, 10)) <= -7);
  const P = pdesIni();
  const campo = P.filter(d => d.status === 'aprovado' && d.data === hoje());
  const anal = P.filter(d => d.status === 'solicitado').length;
  const afis = A.reduce((n, o) => n + aFiscalizar(o).length, 0);
  const et = { empenhada: 0, execucao: 0, executada: 0, medida: 0 }; A.forEach(o => et[S.idx[o.id].etapa]++);
  const strip = stripIni([[aes, 'AES a empenhar', aes ? 'or' : '', 'h-aes'], [venc.length, 'prazo vencido', venc.length ? 'bad' : '', 'h-pz'], [vencendo.length, 'vencendo ≤15 dias', vencendo.length ? 'or' : '', 'h-pz'], [semIni.length, 'sem início +7 dias', semIni.length ? 'or' : '', 'h-si'], [campo.length, 'PDE hoje', '', 'h-cam'], [anal, 'PDE com o fiscal', '', 'h-cam']]);
  const pipe = `<div class="fcard"><div class="pipe4">${[['Empenhadas', et.empenhada], ['Em execução', et.execucao], ['Executadas', et.executada], ['Medidas', et.medida]].map(([l, n]) => `<div><b>${n}</b><span>${l}</span></div>`).join('')}</div><div class="small muted" style="margin-top:6px">${afis} poste(s) executados aguardando o fiscal · ${docsPend()} documento(s) aguardando assinatura da empreiteira · <a href="#painel">painel completo</a></div></div>`;
  const pz = venc.map(o => obraLinhaIni(o, `<span class="chip bad">${-diasAte(o.prazo)} dia(s) vencido</span>`)).concat(vencendo.map(o => obraLinhaIni(o, `<span class="chip or">vence em ${diasAte(o.prazo)} dia(s)</span>`))).join('');
  const html = strip + `<div class="hgrid"><div class="hcol">
    ${secIni('h-aes', 'AES aguardando empenho', aes ? `<a class="fcard" href="#nova" style="display:block;text-decoration:none;color:inherit;background:#fff7ed;border:1px solid #fed7aa"><b>📥 ${aes} projeto(s) da AES ainda sem PDF</b><div class="small muted">Suba os PDFs dos projetos para empenhar</div></a>` : '')}
    ${secIni('h-pz', 'Prazos', pz || vazioIni('Nenhuma obra vencida ou vencendo nos próximos 15 dias ✓'))}
    ${secIni('h-si', 'Empenhadas há mais de 7 dias sem nenhum poste executado', semIni.map(o => obraLinhaIni(o, `<span class="chip">empenhada ${dBR(String(o.empenhoEm).slice(0, 10))}</span>`)).join(''))}
   </div><div class="hcol">
    ${secIni('h-et', 'Carteira', pipe)}
    ${secIni('h-cam', `Em campo hoje · ${dBR(hoje())}`, campo.length ? campo.map(d => pdeCardHtml(d, 'cop')).join('') : vazioIni('Nenhum PDE aprovado para hoje.'))}
   </div></div>`;
  return { html };
}

/* --- Gestor (macro): o mês — executado, medido, a medir, prazos — e o painel completo embaixo --- */
/** Números do mês de uma lista de obras [{ o, I }]: postes executados e US medidas no mês (horário local). */
function numerosMes(lista, mes) {
  let pMes = 0, usMedMes = 0;
  for (const { o, I } of lista) {
    if (!I) continue;
    for (const [k, st] of I.postes) {
      if (st.first && String(st.first).slice(0, 7) === mes) pMes++;
      if (fiscPoste(I, k) === 'aprovado' && mesLocal(st.fisc.em) === mes) usMedMes += usPosteIni(o, k, I);
    }
  }
  return { pMes, usMedMes };
}
/** Obras encerradas neste mês, com os registros (para os números do mês não caírem quando a obra sai das ativas). 10 min de cache. */
let MES_HIST = null;
async function encerradasNoMes(mes) {
  const sig = S.obras.map(o => o.id).join();   // obra saiu das ativas (encerrada): busca de novo na hora
  if (MES_HIST && MES_HIST.mes === mes && MES_HIST.sig === sig && Date.now() - MES_HIST.t < 600000) return MES_HIST.L;
  const L = [];
  for (const s of S.sess.filter(x => x.papel !== 'empreiteira')) {
    let lista = []; try { lista = (await api(s, 'historico')).obras || [] } catch (e) { continue }
    for (const h of lista.filter(h => mesLocal(h.concluidaEm) === mes)) {
      try {
        const j = await api(s, 'obraHistorico', { id: h.id });
        const n = normalizar(s.pref, { obras: [j.obra], registros: j.registros }); const o = n.obras[0];
        const I = novoIdx(); [...n.regs].sort(porData).forEach(r => acumular(I, r)); fechar(o, I);
        L.push({ o, I });
      } catch (e) { }
    }
  }
  MES_HIST = { mes, sig, t: Date.now(), L };
  return L;
}
function iniGestor() {
  const mes = hoje().slice(0, 7); const A = ativasIni();
  let usPrev = 0, aMedir = 0, mob = 0;
  const ativos = S.obras.map(o => ({ o, I: S.idx[o.id] }));
  const { pMes, usMedMes } = numerosMes(ativos, mes);
  A.forEach(o => { const I = S.idx[o.id]; usPrev += I.usPrev; aMedir += Math.max(0, I.usExec - I.usMedCampo); if (!I.encerr) mob += I.usMob });
  // programados: postes ainda não executados que estão em PDE aprovado ou pedido daqui até o fim do mês (só obras ativas)
  const prog = new Set(); pdesIni().filter(d => (d.status === 'aprovado' || d.status === 'solicitado') && String(d.data).slice(0, 7) === mes && String(d.data) >= hoje()).forEach(d => { const o = getObra(d.obra); const I = o && S.idx[o.id]; d.postes.forEach(k => { const st = I && I.postes.get(k); if (!(st && st.last && EXEC.has(st.last.tipo))) prog.add(d.obra + '|' + k) }) });
  const fechaMes = A.filter(o => String(o.prazo || '').slice(0, 7) === mes && S.idx[o.id].pct < 1);
  const venc = A.filter(o => { const d = diasAte(o.prazo); return d != null && d < 0 && S.idx[o.id].pct < 1 });
  const nomeMes = new Date(hoje() + 'T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  // o que precisa de ação (o panorama completo, com mapa e gráficos, fica no Painel)
  const pdeSol = pdesIni().filter(d => d.status === 'solicitado').sort((a, b) => String(a.solicitadoEm).localeCompare(String(b.solicitadoEm)));
  const aFisc = A.filter(o => S.idx[o.id].etapa === 'executada'), aFF = A.filter(o => S.idx[o.id].etapa === 'medida');
  const parad = A.filter(o => { const I = S.idx[o.id]; const sem = I.ultimo ? Math.floor((Date.now() - new Date(I.ultimo)) / 864e5) : null; return sem != null && sem >= 5 && I.pct < 1 });
  const semIni = A.filter(o => !S.idx[o.id].ultimo && diasAte(o.empenhoEm) != null && -diasAte(o.empenhoEm) >= 7);
  const breve = A.filter(o => { const d = diasAte(o.prazo); return d != null && d >= 0 && d <= 10 && S.idx[o.id].pct < 1 });
  const aes = S.sess.filter(s => s.papel === 'gestor').flatMap(s => aesPendentes(s.pref));
  const modP = modsPendentes();
  const lin = (L, f) => L.slice(0, 6).map(f).join('') + (L.length > 6 ? `<a class="small" href="#obras" style="display:block;margin:4px 2px">+ ${L.length - 6} outra(s)</a>` : '');
  const html = `<div class="hmes"><div class="hsec-t">Este mês · ${nomeMes}</div><div class="grid k4 hk">
    <div class="kpi"><b id="kpmes">${fmt(pMes)}</b><span>postes executados no mês</span><small>${prog.size ? `+ ${prog.size} programado(s) em PDE até o fim do mês` : 'data de execução informada em campo'}</small></div>
    <div class="kpi"><b id="kusmes">${fmt(usMedMes)}</b><span>US medidas no mês</span><small id="kusmes2">postes aprovados pelo fiscal</small></div>
    <div class="kpi"><b>${fmt(aMedir)}</b><span>US a medir</span><small>executadas, aguardando fiscal${mob ? ` · + ${fmt(mob)} de mobilização` : ''}</small></div>
    <div class="kpi"><b>${fechaMes.length}</b><span>obras com prazo neste mês</span><small>${venc.length ? `<b style="color:#fca5a5">${venc.length} já vencida(s)</b> · ` : ''}${fmt(usPrev)} US em carteira</small></div></div></div>
    <div class="hcols">
    ${secIni('g-aes', `AES para empenhar (${aes.length})`, aes.length ? `<a class="fcard" href="#nova" style="display:block;text-decoration:none;color:inherit"><b>${aes.length} item(ns) de AES sem obra</b><div class="small muted">suba o PDF do projeto para empenhar</div></a>` : '')}
    ${secIni('g-pde', `PDE/PLV aguardando o fiscal (${pdeSol.length})`, pdeSol.slice(0, 5).map(d => pdeCardHtml(d, 'cop')).join(''), pdeSol.some(d => Date.now() - new Date(d.solicitadoEm) > 864e5) ? 'alerta' : '')}
    ${secIni('g-mod', `Modificações de projeto aguardando análise (${modP.length})`, lin(modP, m => obraLinhaIni(getObra(m.obra), `<span class="chip" style="background:#f3e8ff;color:#7e22ce">${m.itens.length} alteração(ões) · ${esc(m.empresa || '')}</span>`)), modP.length ? 'alerta' : '')}
    ${secIni('g-venc', `Prazo vencido (${venc.length})`, lin(venc, o => obraLinhaIni(o, `<span class="chip bad">vencido há ${-diasAte(o.prazo)} d · ${fmt1(S.idx[o.id].pct * 100)}%</span>`)), 'alerta')}
    ${secIni('g-breve', `Prazo nos próximos 10 dias (${breve.length})`, lin(breve, o => obraLinhaIni(o, `<span class="chip alt">${diasAte(o.prazo)} d · ${fmt1(S.idx[o.id].pct * 100)}%</span>`)))}
    ${secIni('g-fisc', `Executadas, aguardando o fiscal (${aFisc.length})`, lin(aFisc, o => obraLinhaIni(o, `<span class="chip alt">falta fiscalizar ${S.idx[o.id].tot - S.idx[o.id].fis}</span>`)))}
    ${secIni('g-ff', `Tudo aprovado, falta a FF (${aFF.length})`, lin(aFF, o => obraLinhaIni(o, '<span class="chip ok">emitir FF</span>')))}
    ${secIni('g-par', `Paradas há 5 dias ou mais (${parad.length})`, lin(parad, o => obraLinhaIni(o, `<span class="chip">sem registro há ${Math.floor((Date.now() - new Date(S.idx[o.id].ultimo)) / 864e5)} d</span>`)))}
    ${secIni('g-sem', `Empenhadas há 7 dias ou mais sem início (${semIni.length})`, lin(semIni, o => obraLinhaIni(o, `<span class="chip">empenho ${dBR(o.empenhoEm)}</span>`)))}
    </div>
    ${!(modP.length + aes.length + pdeSol.length + venc.length + breve.length + aFisc.length + aFF.length + parad.length + semIni.length) ? vazioIni('Nada pendente agora. 👍') : ''}
    <a class="fcard" href="#painel" style="display:block;text-decoration:none;color:inherit;text-align:center;margin-top:12px"><b>📊 Painel completo · mapa das obras e da rede, avanço e empreiteiras</b></a>`;
  return {
    html, depois: app => {
      $$('[data-oi]', app).forEach(el => el.onclick = () => go('obra-' + el.dataset.oi));
      // soma as obras encerradas neste mês (já saíram das ativas, mas foram executadas/medidas no mês)
      encerradasNoMes(mes).then(H => {
        if (!H.length || S.view !== 'inicio') return;
        const t = numerosMes(ativos.concat(H), mes);
        const a = $('#kpmes'), b = $('#kusmes'), c = $('#kusmes2');
        if (a) a.textContent = fmt(t.pMes); if (b) b.textContent = fmt(t.usMedMes);
        if (c) c.textContent = 'postes aprovados pelo fiscal · inclui ' + H.length + ' obra(s) encerrada(s) no mês';
      }).catch(() => { });
    }
  };
}

/* --- barra de abas do campo (celular) --- */
function atualizarAbas() {
  const tb = $('#tabbar'); if (!tb) return;
  const mostra = S.mode === 'campo' && S.sess.length && !['login', 'fobra', 'doc', 'assinatura'].includes(S.view); // telas com barra própria no rodapé
  tb.classList.toggle('hidden', !mostra); document.body.classList.toggle('tabs', !!mostra);
  if (!mostra) return;
  const f = minhaFuncao(), emp = !souCopel();
  const it = [['inicio', '🏠', 'Início'], ['campo', '📍', 'Obras']];
  if (f !== 'encarregado') it.push(['pdes', '📋', 'PDE/PLV']);
  if (emp && f !== 'encarregado') it.push(['assinar', '✍️', 'Assinar']);
  if (emp && (f === 'dono' || f === 'supervisor_emp')) it.push(['equipe', '👷', 'Equipe']);
  const ativo = S.view === 'flist' ? 'campo' : S.view;
  tb.innerHTML = it.map(([h, ic, l]) => `<a href="#${h}" class="${ativo === h ? 'on' : ''}"><span>${ic}</span>${l}</a>`).join('');
}

/* ================= início ================= */
/* Aviso de ambiente: o pacote de homologação define CFG.ambiente='homologacao'
   para pintar o cabeçalho e marcar o título, evitando lançar dado achando que é produção. */
function aplicarAmbiente() {
  const a = CFG.ambiente; if (!a) return;
  const nome = CFG.ambienteLabel || String(a).toUpperCase();
  document.body.classList.add('amb');
  const st = document.createElement('style');
  st.textContent = '.amb .top{background:#9a3412}.ambtag{background:#f59e0b;color:#3a2200;font-weight:800;font-size:11px;padding:2px 8px;border-radius:999px;margin-left:8px;letter-spacing:.02em;white-space:nowrap}';
  document.head.appendChild(st);
  const b = document.querySelector('#topo .brand');
  if (b && !b.querySelector('.ambtag')) { const t = document.createElement('span'); t.className = 'ambtag'; t.textContent = nome; b.appendChild(t); }
  document.title = '[' + nome + '] ' + document.title;
}
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
(async () => {
  aplicarAmbiente(); await conferirServidor(); garantirNome();
  // mostra o que já está no aparelho, depois atualiza
  for (const s of S.sess) { const raw = await carregarRaw(s.pref); if (raw.desde || Object.keys(raw.obras).length) S.carregado = true }
  montar(); await carregarFila(); reindex();
  route();
  if (S.sess.length) { await sincronizar(); enviarFila() }
})();

/* ================= documentos para assinatura (BMD, FF, vistoria) ================= */
const TIPOS_DOC = ['BMD parcial', 'BMD final', 'FF', 'Vistoria', 'TCO', 'Outro'];
const nomeDoc = d => d.tipo + (d.parcial ? ' nº ' + d.parcial : '') + (d.tipo === 'AES' && d.aes ? ' ' + d.aes : '');
const medTx = d => d.medicao ? ` · ${d.medicao.qtd} poste(s) · ${fmtUs(d.medicao.us)} US${d.medicao.novos != null ? ` (+${d.medicao.novos} desde a anterior)` : ''}` : '';
const docsPend = () => S.sess.reduce((n, s) => n + (((S.raw[s.pref] || {}).docs || {}).pendentes || 0), 0);
const docsTotal = () => S.sess.reduce((n, s) => n + (((S.raw[s.pref] || {}).docs || {}).total || 0), 0);
async function pdfLibA() { if (window.PDFLib) return window.PDFLib; await loadScript(LIB.pdflib); return window.PDFLib }
function b64Bytes(b64) { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u }
async function sha256Hex(bytes) { const h = await crypto.subtle.digest('SHA-256', bytes); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('') }
function baixarBytes(bytes, nome) { const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })); const a = document.createElement('a'); a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000) }
async function baixarDoc(s, id, versao, btn) {
  const t = btn && btn.textContent; if (btn) { btn.disabled = true; btn.textContent = 'Baixando…' }
  try { const j = await api(s, 'docPdf', { id, versao }); baixarBytes(b64Bytes(j.b64), j.nome || 'documento.pdf') } catch (e) { toast(msgServidor(e), 1) }
  if (btn) { btn.disabled = false; btn.textContent = t }
}
const DOC_ST = d => d.status === 'assinado' ? `<span class="chip ok">assinado ${dtBR(d.assinadoEm)}</span>` : '<span class="chip alt">aguardando assinatura</span>';
/* caches de documentos: a lista (30 s), os PDFs já abertos e as assinaturas da empresa */
let LISTA_DOCS = null; const PDF_CACHE = new Map(); const ASS_CACHE = {};
function pdfCache(id, versao, j) { const k = id + ':' + versao; if (j) { PDF_CACHE.set(k, j); while (PDF_CACHE.size > 6) PDF_CACHE.delete(PDF_CACHE.keys().next().value) } return PDF_CACHE.get(k) }
async function docPdfC(s, id, versao) { const c = pdfCache(id, versao); if (c) return c; const j = await api(s, 'docPdf', { id, versao }); return pdfCache(id, versao, j) }
async function assinantesC(s, novo) { const c = ASS_CACHE[s.pref]; if (c && !novo && Date.now() - c.t < 300000) return c.L; const L = ((await api(s, 'assinantes', {})).assinantes || []); ASS_CACHE[s.pref] = { t: Date.now(), L }; return L }
function docsMudaram() { LISTA_DOCS = null; for (const k in DOCS_CACHE) delete DOCS_CACHE[k] }
async function listarDocsC() { if (LISTA_DOCS && Date.now() - LISTA_DOCS.t < 30000) return LISTA_DOCS; const r = await listarDocs(); if (!r.erro) LISTA_DOCS = Object.assign({ t: Date.now() }, r); return r }
async function listarDocs(filtro) {
  const L = []; let erro = '';
  for (const s of S.sess) {
    if (filtro && filtro.pref && s.pref !== filtro.pref) continue;
    try { const j = await api(s, 'documentos', filtro && filtro.obra ? { obra: filtro.obra } : {}); (j.documentos || []).forEach(d => L.push(Object.assign(d, { pref: s.pref }))) }
    catch (e) { erro = e.rede ? 'Sem conexão: os documentos precisam de internet.' : e.message }
  }
  return { L, erro };
}
function ligarDocBtns(root, L) {
  $$('[data-dl]', root).forEach(b => b.onclick = e => { e.stopPropagation(); const d = L.find(x => x.id === b.dataset.dl); baixarDoc(sessDe(d.pref), d.id, b.dataset.v, b) });
  $$('[data-dv]', root).forEach(b => b.onclick = e => { e.stopPropagation(); go('doc-' + b.dataset.dv) });
  $$('[data-drm]', root).forEach(b => b.onclick = async e => {
    e.stopPropagation(); if (!b.dataset.conf) { b.dataset.conf = 1; b.textContent = 'Confirmar remoção'; return }
    const d = L.find(x => x.id === b.dataset.drm); b.disabled = true;
    try { await api(sessDe(d.pref), 'removerDocumento', { id: d.id }); docsMudaram(); toast('Documento removido'); sincronizar(); render() } catch (err) { toast(msgServidor(err), 1); b.disabled = false }
  });
}
/* Copel: todos os documentos */
async function vDocs(app) {
  app.innerHTML = `<div class="card"><div class="toolbar"><h2 style="margin:0 12px 0 0">Assinaturas · BMD, FF e vistoria</h2>
    <select class="i" id="dst" style="width:auto"><option value="">Todos</option><option value="aguardando">Aguardando assinatura</option><option value="assinado">Assinados</option></select>
    <input class="i" id="dq" placeholder="Buscar projeto, PEP, empreiteira…" style="min-width:220px"></div>
    <p class="small muted" style="margin-top:0">Para enviar um documento, abra a obra no <a href="#historico">Histórico</a> e use “Documentos para assinatura”.</p><div id="dtb"><div class="empty">Carregando…</div></div></div>`;
  const { L, erro } = await listarDocs();
  if (S.view !== 'docs') return;
  const draw = () => {
    const q = ($('#dq').value || '').toLowerCase(), st = $('#dst').value;
    const V = L.filter(d => (!st || (st === 'assinado') === (d.status === 'assinado')) && (!q || [d.projeto, d.pep, d.empreiteira, d.tipo, d.nome].join(' ').toLowerCase().includes(q)));
    $('#dtb').innerHTML = erro && !L.length ? `<div class="empty">${esc(erro)}</div>` : V.length ? `<div style="overflow:auto"><table><thead><tr><th>Documento</th><th>Projeto</th><th>Empreiteira</th><th>Enviado</th><th>Situação</th><th></th></tr></thead><tbody>${V.map(d => `<tr class="cl" data-dv="${esc(d.id)}">
      <td><b>${esc(nomeDoc(d))}</b><div class="small muted">${esc(d.nome)}${esc(medTx(d))}</div></td><td>${esc(d.projeto)}${d.pep ? `<div class="small muted">PEP ${esc(d.pep)}</div>` : ''}</td><td>${esc(d.empreiteira)}</td>
      <td>${dtBR(d.enviadoEm)}<div class="small muted">${esc(d.enviadoPor || '')}</div></td><td>${DOC_ST(d)}${d.assinadoPor ? `<div class="small muted">${esc(d.assinadoPor)}</div>` : ''}</td>
      <td style="white-space:nowrap">${d.status === 'assinado' ? `<button class="btn sm pri" data-dl="${esc(d.id)}" data-v="assinado">Baixar assinado</button>` : `<button class="btn sm ghost" data-drm="${esc(d.id)}">Remover</button>`}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="empty">Nenhum documento${q || st ? ' com esse filtro' : ' enviado ainda'}.</div>`;
    ligarDocBtns(app, L);
  };
  $('#dq').oninput = draw; $('#dst').onchange = draw; draw();
  const box = document.createElement('div'); box.className = 'card'; box.style.marginTop = '14px'; box.innerHTML = '<h3>Assinaturas cadastradas pelas empreiteiras</h3><div class="small muted" id="aslst">Carregando…</div>'; app.appendChild(box);
  const AS = []; for (const s of S.sess.filter(s => s.papel !== 'empreiteira')) { try { ((await api(s, 'assinantes', {})).assinantes || []).forEach(a => AS.push(Object.assign(a, { pref: s.pref }))) } catch (e) { } }
  if (S.view !== 'docs') return;
  const al = $('#aslst'); al.classList.toggle('muted', !AS.length);
  al.innerHTML = AS.length ? `<table><thead><tr><th>Empreiteira</th><th>Responsável</th><th>Cadastrada</th><th>Último uso</th><th></th></tr></thead><tbody>${AS.map(a => `<tr><td>${esc(a.empresa)}</td><td><b>${esc(a.nome)}</b><div class="small muted">${esc(a.cargo || '')}</div></td><td>${dtBR(a.criadoEm)}</td><td>${a.ultimoUso ? dtBR(a.ultimoUso) : '—'}${a.bloqueado ? ' · <b style="color:var(--bad)">bloqueada</b>' : ''}</td><td>${sessDe(a.pref).papel === 'gestor' ? `<button class="btn sm ghost" data-rva="${esc(a.id)}">Revogar</button>` : ''}</td></tr>`).join('')}</tbody></table>` : 'Nenhuma empreiteira cadastrou assinatura ainda. O cadastro é feito pelo responsável da empresa, no app, com o código da empreiteira.';
  $$('[data-rva]', al).forEach(b => b.onclick = async () => { if (!b.dataset.conf) { b.dataset.conf = 1; b.textContent = 'Confirmar'; return } const a = AS.find(x => x.id === b.dataset.rva); b.disabled = true; try { await api(sessDe(a.pref), 'revogarAssinante', { id: a.id }); delete ASS_CACHE[a.pref]; toast('Assinatura revogada'); b.closest('tr').remove() } catch (e) { toast(msgServidor(e), 1); b.disabled = false } });
}
/* card na tela da obra (Histórico): enviar e acompanhar */
const DOCS_CACHE = {};
async function cardDocsObra(o) {
  const el = $('#docsobra'); if (!el) return;
  const s = sessObra(o); const pode = s && s.papel !== 'empreiteira'; const hist = S.view === 'hobra';
  const I = S.idx[o.id];
  const aprov = I ? [...I.postes.keys()].filter(k => fiscPoste(I, k) === 'aprovado') : [];
  const pf = pendFinal(o), medida = pf.pronta;
  const arqBox = (id, rot) => `<div><label class="f" style="margin-top:0">${rot}</label><label class="btn sm ghost" style="display:block;text-align:center;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><input type="file" accept="application/pdf" id="${id}" class="hidden"><span id="${id}n">Escolher PDF</span></label></div>`;
  const boxParcial = `<div id="fparc" style="background:#f4f6f9;border-radius:10px;padding:10px;margin-top:10px"><b class="small">BMD parcial</b>${arqBox('fpb', 'PDF do BMD parcial')}<div id="dinfo" class="small muted" style="margin-top:8px"></div>
     <button class="btn sm pri" id="penv" style="width:100%;margin-top:10px" disabled>Enviar BMD parcial para ${esc(o.empreiteira)} assinar</button>
     <div style="text-align:center;margin-top:8px"><a href="#" class="small" id="vaienc">Encerrar a obra (BMD final, FF e vistoria)</a></div></div>`;
  const boxEnc = `<div id="fenc" style="background:#f4f6f9;border-radius:10px;padding:10px;margin-top:10px"><b class="small">Encerramento da obra</b>
     <div class="small muted" style="margin:2px 0 8px">${medida ? '✔️ Todos os postes aprovados: pronta para a medição final.' : `<b style="color:var(--bad)">Antes da medição final:</b> ${pendFinalTxt(o)}.`} Envie os três documentos juntos; a obra é encerrada e vai para o Histórico.</div>
     <div class="row2">${arqBox('feb', 'BMD final')}${arqBox('fef', 'FF')}</div><div style="margin-top:8px">${arqBox('fev', 'Vistoria')}</div>
     <button class="btn sm pri" id="eenv" style="width:100%;margin-top:10px" disabled>Enviar os 3 e encerrar a obra</button>
     ${medida ? `<div style="text-align:center;margin-top:8px"><a href="#" class="small" id="vaiparc">Emitir um BMD parcial</a></div>` : ''}</div>`;
  const boxHist = `<div style="background:#f4f6f9;border-radius:10px;padding:10px;margin-top:10px"><div class="row2"><div><label class="f" style="margin-top:0">Tipo</label><select class="i" id="dtipo">${['BMD final', 'FF', 'Vistoria', 'TCO', 'Outro'].map(t => `<option>${t}</option>`).join('')}</select></div>${arqBox('fhd', 'PDF')}</div>
     <button class="btn sm pri" id="henv" style="width:100%;margin-top:10px" disabled>Enviar para ${esc(o.empreiteira)} assinar</button></div>`;
  // obra toda executada mas com pendência de campo: avisa antes de o fiscal fazer a medição final no GEO
  const avisoFinal = !hist && pode && !pf.naoExec.length && !pf.pronta ? `<div class="note" style="margin-bottom:8px"><b>Pendências para a medição final:</b> ${pendFinalTxt(o)}.</div>` : '';
  // o que mudou em campo, pronto para copiar para as OBSERVAÇÕES do BMD no SAP
  const ra = pode ? resumoAlteracoes(o) : '';
  const boxAlt = ra ? `<details style="background:#f4f6f9;border-radius:10px;padding:8px 10px;margin-bottom:8px"><summary class="small" style="cursor:pointer"><b>Alterações de campo</b> · para a justificativa do BMD no SAP</summary>
     <div id="ralt" class="small" style="white-space:pre-wrap;margin-top:6px">${esc(ra)}</div><button class="btn sm ghost" id="ralc" style="margin-top:8px">Copiar texto</button></details>` : '';
  // coordenadas dos postes executados, para o levantamento GEO (CSV/KML/DXF)
  const CP = coordPostes(o), cpG = CP.filter(p => p.lat != null), cpR = cpG.filter(p => p.prec != null && p.prec > 5), cpD = cpG.filter(p => p.deslocado);
  const boxCoord = CP.length ? `<details style="background:#f4f6f9;border-radius:10px;padding:8px 10px;margin-bottom:8px"><summary class="small" style="cursor:pointer"><b>Coordenadas dos postes</b> · para o levantamento GEO</summary>
     <div class="small" style="margin-top:6px"><b>${cpG.length}</b> de ${CP.length} poste(s) executado(s) com GPS${cpR.length ? ` · <b style="color:#c66a00">${cpR.length} acima de 5 m</b>` : ''}${CP.length - cpG.length ? ` · ${CP.length - cpG.length} sem GPS` : ''}.</div>
     <div class="small muted" style="margin-top:4px">GPS do celular convertido para SAD69/96 e SIRGAS 2000 (UTM). É referência da fiscalização: não substitui receptor geodésico nem gera o arquivo RINEX.</div>
     ${cpD.length ? `<label class="small" style="display:flex;gap:6px;align-items:center;margin-top:8px"><input type="checkbox" id="cpdes"> Só postes deslocados e fora do projeto (${cpD.length})</label>` : ''}
     <div style="display:flex;gap:6px;margin-top:8px"><button class="btn sm ghost" data-cp="csv" style="flex:1">CSV</button><button class="btn sm ghost" data-cp="kml" style="flex:1">KML</button><button class="btn sm ghost" data-cp="dxf" style="flex:1">DXF</button></div></details>` : '';
  el.innerHTML = `<h3>${hist ? 'Documentos' : 'Medições e documentos'}</h3>${avisoFinal}${boxAlt}${boxCoord}<div id="dresumo" class="small" style="margin-bottom:6px"></div><div id="dlist" class="small muted">Carregando…</div>
   ${pode ? (hist ? boxHist : (medida ? boxEnc + boxParcial.replace('id="fparc" style="', 'id="fparc" style="display:none;') : boxParcial + boxEnc.replace('id="fenc" style="', 'id="fenc" style="display:none;'))) : ''}`;
  el.querySelectorAll('[data-cp]').forEach(b => b.onclick = () => exportarCoord(o, b.dataset.cp, !!($('#cpdes') && $('#cpdes').checked)));
  const c = DOCS_CACHE[o.id]; let L, erro;
  if (c && Date.now() - c.t < 30000) ({ L, erro } = c); else { ({ L, erro } = await listarDocs({ obra: o.id, pref: o.pref })); if (!erro) DOCS_CACHE[o.id] = { t: Date.now(), L, erro } }
  const dl = $('#dlist'); if (!dl || getObra(S.obraId) !== o) return;
  const parciais = L.filter(d => d.tipo === 'BMD parcial' && d.medicao).sort((a, b) => (+a.parcial || 0) - (+b.parcial || 0));
  const ult = parciais[parciais.length - 1];
  const jaMedidos = new Set(ult && ult.medicao ? ult.medicao.postes || [] : []);
  const novos = aprov.filter(k => !jaMedidos.has(k));
  const usUlt = ult && ult.medicao ? ult.medicao.us || 0 : 0;
  if (!hist && I) $('#dresumo').innerHTML = parciais.length || novos.length
    ? `${parciais.length ? `<b>${parciais.length}</b> BMD parcial(is) emitido(s) · ` : ''}<b>${novos.length}</b> poste(s) aprovado(s) ainda sem BMD${novos.length ? ` (≈ ${fmtUs(Math.max(0, I.usMed - usUlt))} US)` : ''}`
    : '<span class="muted">Assim que o fiscal aprovar postes, já dá para emitir o BMD parcial.</span>';
  dl.innerHTML = erro && !L.length ? esc(erro) : L.length ? L.map(d => `<div class="docrow" data-dv="${esc(d.id)}"><div style="flex:1;min-width:0"><b>${esc(nomeDoc(d))}</b> ${DOC_ST(d)}<div class="small muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${dBR(d.enviadoEm)}${medTx(d)} · ${esc(d.nome)}${d.assinadoPor ? ' · ' + esc(d.assinadoPor) : ''}</div></div>
    ${d.status === 'assinado' ? `<button class="btn sm pri" data-dl="${esc(d.id)}" data-v="assinado">Baixar</button>` : pode && d.tipo !== 'AES' ? `<button class="btn sm ghost" data-drm="${esc(d.id)}">Remover</button>` : ''}</div>`).join('') : (hist ? 'Nenhum documento enviado.' : 'Nenhum BMD ou documento enviado ainda.');
  dl.classList.toggle('muted', !L.length);
  ligarDocBtns(el, L);
  if (!pode) return;
  // TCO automático: obra com todos os postes aprovados e ainda sem termo → gera e manda para a empreiteira assinar
  if (!hist && !L.some(d => d.tipo === 'TCO')) {
    const fv = vaosFaltam(o);
    if (pf.pronta && !fv && !TCO_FEITO.has(o.id)) { TCO_FEITO.add(o.id); gerarEnviarTco(o, true).then(d => d && fim('Termo de Conclusão de Obra (TCO) gerado e enviado para ' + o.empreiteira + ' assinar', [d])).then(() => cardDocsObra(o)) }
    else if (I && I.exec >= I.tot && I.tot) dl.insertAdjacentHTML('afterend', `${fv ? `<div class="note" style="margin-top:8px">O TCO sai sozinho quando os ${fv} vão(s) que faltam tiverem o cabo marcado no campo.</div>` : ''}<button class="btn sm ghost" id="tcob" style="margin-top:8px;width:100%">${fv ? 'Gerar o TCO assim mesmo (a pendência vai escrita nele)' : 'Gerar o TCO agora (todos os postes executados)'}</button>`);
    $('#tcob') && ($('#tcob').onclick = async e => { e.currentTarget.disabled = true; const d = await gerarEnviarTco(o, false); if (d) { fim('TCO gerado e enviado para assinatura', [d]); cardDocsObra(o) } });
  }
  const arqs = {};
  const ligarArq = (id, cb) => { const i = $('#' + id); if (!i) return; i.onchange = e => { arqs[id] = e.target.files[0] || null; $('#' + id + 'n').textContent = arqs[id] ? arqs[id].name : 'Escolher PDF'; cb() } };
  const grande = f => f && f.size > 20e6;
  // o documento novo entra na lista na hora; a sincronização completa roda em segundo plano
  const fim = (msg, novos) => { docsMudaram(); if (novos && novos.length) DOCS_CACHE[o.id] = { t: Date.now(), L: novos.map(d => Object.assign(d, { pref: o.pref })).concat(L), erro: '' }; toast(msg); sincronizar() };
  if (hist) {
    ligarArq('fhd', () => $('#henv').disabled = !arqs.fhd);
    $('#henv').onclick = async e => {
      const b = e.currentTarget; if (grande(arqs.fhd)) return toast('PDF muito grande (máx. 20 MB)', 1); b.disabled = true; b.textContent = 'Enviando…';
      try { const j = await api(s, 'enviarDocumento', { obra: o.id, tipo: $('#dtipo').value, pdf: { b64: await blobB64(arqs.fhd), nome: arqs.fhd.name } }); fim('Documento enviado: a empreiteira já pode assinar', [j.documento]); cardDocsObra(o) }
      catch (err) { toast(msgServidor(err), 1); b.disabled = false; b.textContent = 'Enviar para ' + o.empreiteira + ' assinar' }
    };
    return;
  }
  // BMD parcial
  if (I) $('#dinfo').innerHTML = `Este será o <b>BMD parcial nº ${parciais.length + 1}</b>: ${novos.length} poste(s) aprovado(s) desde o anterior · total aprovado ${aprov.length} poste(s), ${fmtUs(I.usMed)} US.`;
  ligarArq('fpb', () => $('#penv').disabled = !arqs.fpb);
  $('#penv').onclick = async e => {
    const b = e.currentTarget; if (grande(arqs.fpb)) return toast('PDF muito grande (máx. 20 MB)', 1); b.disabled = true; b.textContent = 'Enviando…';
    try {
      const j = await api(s, 'enviarDocumento', { obra: o.id, tipo: 'BMD parcial', pdf: { b64: await blobB64(arqs.fpb), nome: arqs.fpb.name }, medicao: I ? { postes: aprov, qtd: aprov.length, us: +I.usMed.toFixed(3), novos: novos.length } : null });
      fim(`BMD parcial nº ${j.documento.parcial} enviado para assinatura`, [j.documento]); cardDocsObra(o);
    } catch (err) { toast(msgServidor(err), 1); b.disabled = false; b.textContent = 'Enviar BMD parcial para ' + o.empreiteira + ' assinar' }
  };
  // encerramento: BMD final + FF + Vistoria
  const okEnc = () => $('#eenv').disabled = !(arqs.feb && arqs.fef && arqs.fev);
  ['feb', 'fef', 'fev'].forEach(id => ligarArq(id, okEnc));
  $('#eenv').onclick = async e => {
    const b = e.currentTarget; if ([arqs.feb, arqs.fef, arqs.fev].some(grande)) return toast('Algum PDF passou de 20 MB', 1);
    if (!medida && !b.dataset.conf) { b.dataset.conf = 1; b.textContent = 'Confirmar: encerrar com postes sem aprovação'; b.style.background = 'var(--bad)'; return }
    b.disabled = true; b.textContent = 'Enviando os 3 documentos…';
    try {
      const pdf = async f => ({ b64: await blobB64(f), nome: f.name });
      await api(s, 'encerramentoDocs', { obra: o.id, docs: { bmd: await pdf(arqs.feb), ff: await pdf(arqs.fef), vistoria: await pdf(arqs.fev) } });
      fim('BMD final, FF e vistoria enviados: obra encerrada e movida para o Histórico'); go('historico');
    } catch (err) { toast(msgServidor(err), 1); b.disabled = false; b.style.background = ''; delete b.dataset.conf; b.textContent = 'Enviar os 3 e encerrar a obra' }
  };
  const troca = (mostra, esconde) => ev => { ev.preventDefault(); $('#' + mostra).style.display = ''; $('#' + esconde).style.display = 'none' };
  $('#vaienc') && ($('#vaienc').onclick = troca('fenc', 'fparc'));
  $('#ralc') && ($('#ralc').onclick = async () => toast(await copiarTexto(ra) ? 'Texto copiado: cole nas OBSERVAÇÕES do BMD' : 'Não deu para copiar; selecione o texto e copie', !1));
  $('#vaiparc') && ($('#vaiparc').onclick = troca('fparc', 'fenc'));
}
/* Empreiteira: lista para assinar */
async function vAssinar(app) {
  app.innerHTML = `<div class="fhead"><div class="who"><div><b>Documentos para assinar</b><div class="small muted">AES, BMD, FF e vistoria enviados pela Copel</div></div><a class="btn sm ghost" href="#${S.mode === 'gestao' ? 'obras' : 'campo'}" style="text-decoration:none">← Obras</a></div></div><div style="padding:0 14px"><a href="#assinatura" class="small">✍️ Assinatura cadastrada da empresa</a></div><div class="flist" id="alist"><div class="fcard empty">Carregando…</div></div>`;
  const { L, erro } = await listarDocsC();
  if (S.view !== 'assinar') return;
  L.sort((a, b) => (a.status === 'assinado') - (b.status === 'assinado') || String(b.enviadoEm).localeCompare(String(a.enviadoEm)));
  $('#alist').innerHTML = erro && !L.length ? `<div class="fcard empty">${esc(erro)}</div>` : L.length ? L.map(d => `<div class="fcard" data-dv="${esc(d.id)}"><div class="t"><b>${esc(nomeDoc(d))} · ${esc(d.projeto)}</b>${DOC_ST(d)}</div>
     <div class="s">${esc(d.nome)}${d.pep ? '<br>PEP ' + esc(d.pep) : ''}<br>Enviado ${dtBR(d.enviadoEm)}</div>
     <div style="margin-top:8px">${d.status === 'assinado' ? `<button class="btn sm pri" data-dl="${esc(d.id)}" data-v="assinado">⬇️ Baixar PDF assinado</button>` : `<button class="btn sm dk" data-dv="${esc(d.id)}">✍️ Abrir e assinar</button>`}</div></div>`).join('')
    : `<div class="fcard empty">Nenhum documento para assinar.</div>`;
  ligarDocBtns(app, L);
  $$('.fcard[data-dv]', app).forEach(c => c.onclick = () => go('doc-' + c.dataset.dv));
}
/* Visualizar (e assinar) um documento */
async function vDoc(app) {
  const id = S.docId; const campo = S.mode === 'campo';
  app.innerHTML = `<div class="${campo ? 'fhead' : ''}"><div class="who card" style="display:flex;align-items:center;gap:10px;padding:10px 12px"><a class="btn sm ghost" href="#${campo ? 'assinar' : 'docs'}" style="text-decoration:none">←</a><div style="flex:1;min-width:0" id="dtit"><b>Carregando documento…</b></div></div></div>
   <div id="dpages" class="dpages"></div><div id="dbar"></div>`;
  const { L } = await listarDocsC(); const d = L.find(x => x.id === id);
  if (S.view !== 'doc' || S.docId !== id) return;
  if (!d) { $('#dtit').innerHTML = '<b>Documento não encontrado</b>'; return }
  const s = sessDe(d.pref);
  $('#dtit').innerHTML = `<b>${esc(nomeDoc(d))} · projeto ${esc(d.projeto)}</b><div class="small muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(d.nome)} · ${d.status === 'assinado' ? 'assinado por ' + esc(d.assinadoPor) + ' em ' + dtBR(d.assinadoEm) : 'aguardando assinatura de ' + esc(d.empreiteira)}</div>`;
  const podeAssinar = s.papel === 'empreiteira' && d.status !== 'assinado' && s.funcao !== 'encarregado';
  // enquanto o PDF baixa, já busca a assinatura da empresa e o pdf-lib: o "Assinar" abre na hora
  if (podeAssinar) { assinantesC(s).then(A => { const a = A.find(x => !x.bloqueado); if (a) imgAss(s, a.id).catch(() => { }) }).catch(() => { }); pdfLibA().catch(() => { }) }
  let j; try { j = await docPdfC(s, id, d.status === 'assinado' ? 'assinado' : 'original') } catch (e) { $('#dpages').innerHTML = `<div class="card empty">${esc(msgServidor(e))}</div>`; return }
  const bytes = b64Bytes(j.b64);
  const bar = $('#dbar');
  bar.innerHTML = `<div class="dsign">${podeAssinar ? `<button class="btn pri" id="dass" style="flex:1;padding:14px;font-size:15px">✍️ Assinar documento</button>` : d.status === 'assinado' ? `<button class="btn pri" id="dbx" style="flex:1;padding:12px">⬇️ Baixar PDF assinado</button>` : `<span class="small muted" style="flex:1">Aguardando a assinatura da empreiteira. O download do original não fica disponível para ela antes de assinar.</span>`}</div>`;
  $('#dbx') && ($('#dbx').onclick = () => baixarBytes(bytes, j.nome));
  $('#dass') && ($('#dass').onclick = () => posicionarAssinatura(d, s, bytes));
  try {
    const lib = await pdfLib(); const doc = await lib.getDocument(Object.assign({ data: bytes.slice(0) }, PDF_OPTS)).promise;
    const host = $('#dpages'); const W = Math.min(host.clientWidth || innerWidth, 1100) - 4;
    for (let i = 1; i <= Math.min(doc.numPages, 30); i++) {
      if (S.view !== 'doc') return;
      const pg = await doc.getPage(i); const v1 = pg.getViewport({ scale: 1 }); const sc = W / v1.width * Math.min(2, devicePixelRatio || 1);
      const vp = pg.getViewport({ scale: sc }); const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height; cv.style.width = W + 'px';
      const wr = document.createElement('div'); wr.className = 'pgw'; wr.dataset.i = i - 1; wr.appendChild(cv); host.appendChild(wr);
      await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
    }
    if (doc.numPages > 30) host.insertAdjacentHTML('beforeend', `<div class="small muted" style="text-align:center;padding:8px">Mostrando 30 de ${doc.numPages} páginas.</div>`);
  } catch (e) { console.error(e); $('#dpages').innerHTML = `<div class="card empty">Não consegui mostrar o PDF (${esc(e.message || e)}).</div>` }
}
/* ---------- assinatura cadastrada da empreiteira ---------- */
const assTotal = () => S.sess.reduce((n, s) => n + (((S.raw[s.pref] || {}).docs || {}).assinantes || 0), 0);
const IMG_ASS = {};
async function imgAss(s, id) { if (!IMG_ASS[id]) { const j = await api(s, 'imgAssinante', { id }); IMG_ASS[id] = 'data:image/png;base64,' + j.b64 } return IMG_ASS[id] }
const TERMO_ASS = 'Declaro que sou responsável pela empresa (proprietário, sócio, supervisor ou procurador) e que a assinatura acima e o PIN são pessoais e intransferíveis. Reconheço como válidos, para todos os fins, os documentos (BMD, FF, vistoria e outros) que eu assinar por este aplicativo com esta assinatura e este PIN, nos termos do art. 10, § 2º, da MP 2.200-2/2001.';
function padAssinatura(cv) {
  const dpr = devicePixelRatio || 1; cv.width = cv.clientWidth * dpr; cv.height = cv.clientHeight * dpr;
  const ctx = cv.getContext('2d'); ctx.scale(dpr, dpr); ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0b1f4b';
  let des = false, vazio = true, last = null;
  const pt = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } };
  cv.onpointerdown = e => { des = true; last = pt(e); try { cv.setPointerCapture(e.pointerId) } catch (er) { } ctx.beginPath(); ctx.arc(last.x, last.y, 1.2, 0, 7); ctx.fillStyle = '#0b1f4b'; ctx.fill(); vazio = false; e.preventDefault() };
  cv.onpointermove = e => { if (!des) return; const p = pt(e); ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.quadraticCurveTo(last.x, last.y, (last.x + p.x) / 2, (last.y + p.y) / 2); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p; e.preventDefault() };
  cv.onpointerup = cv.onpointercancel = () => { des = false };
  return {
    vazio: () => vazio,
    limpar() { ctx.clearRect(0, 0, cv.width, cv.height); vazio = true },
    png() {   // recorta o desenho e devolve PNG (base64, fundo transparente)
      const D = ctx.getImageData(0, 0, cv.width, cv.height).data; let x0 = cv.width, y0 = cv.height, x1 = 0, y1 = 0;
      for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) if (D[(y * cv.width + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
      if (x1 <= x0 || y1 <= y0) return null;
      const pad = 6 * dpr; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(cv.width, x1 + pad); y1 = Math.min(cv.height, y1 + pad);
      const k = Math.min(1, 700 / (x1 - x0)); const o = document.createElement('canvas'); o.width = Math.round((x1 - x0) * k); o.height = Math.round((y1 - y0) * k);
      o.getContext('2d').drawImage(cv, x0, y0, x1 - x0, y1 - y0, 0, 0, o.width, o.height);
      return o.toDataURL('image/png').split(',')[1];
    }
  };
}
async function vAssinatura(app) {
  const s = S.sess.find(x => x.papel === 'empreiteira');
  if (!s) { app.innerHTML = `<div class="card empty">O cadastro de assinatura é feito com o código da empreiteira.</div>`; return }
  const volta = sessionStorage.getItem('fisc.voltarDoc');
  app.innerHTML = `<div class="fhead"><div class="who"><div><b>Assinatura da ${esc(s.empresa)}</b><div class="small muted">Usada para assinar BMD, FF e vistoria no app</div></div><a class="btn sm ghost" href="#${volta ? 'doc-' + volta : 'campo'}" style="text-decoration:none">← Voltar</a></div></div>
   <div class="flist"><div class="fcard" id="alst"><b>Assinaturas cadastradas</b><div class="small muted" style="margin-top:6px">Carregando…</div></div>
   <div class="fcard"><b>Cadastrar assinatura do responsável</b><div class="small muted">Dono, sócio ou supervisor da empresa. Faça uma vez; depois é só escolher o lugar no documento e digitar o PIN.</div>
    <label class="f">Nome completo</label><input class="i" id="anm" value="${esc(S.nome || '')}" autocomplete="name">
    <label class="f">Cargo</label><input class="i" id="acg" placeholder="Ex.: Proprietário, Supervisor de obras">
    <label class="f">Assinatura <span class="muted">(desenhe com o dedo)</span></label><canvas id="apad" class="sigpad"></canvas>
    <div style="display:flex;justify-content:flex-end"><button class="btn sm ghost" id="alimpa">Limpar</button></div>
    <div class="row2"><div><label class="f">PIN (6 números)</label><input class="i" id="apin" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password"></div><div><label class="f">Repita o PIN</label><input class="i" id="apin2" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password"></div></div>
    <label style="display:flex;gap:10px;align-items:flex-start;margin-top:14px;font-size:12.5px;line-height:1.4"><input type="checkbox" id="atermo" style="width:22px;height:22px;flex:none;margin-top:1px"><span>${esc(TERMO_ASS)}</span></label>
    <button class="btn pri" id="asalva" style="width:100%;margin-top:14px;padding:13px">Salvar assinatura</button></div></div>`;
  const pad = padAssinatura($('#apad'));
  $('#alimpa').onclick = () => pad.limpar();
  const lista = async () => {
    let L = []; try { L = (await api(s, 'assinantes', {})).assinantes || [] } catch (e) { $('#alst').innerHTML = `<b>Assinaturas cadastradas</b><div class="small muted">${esc(msgServidor(e))}</div>`; return }
    $('#alst').innerHTML = `<b>Assinaturas cadastradas</b>` + (L.length ? L.map(a => `<div class="docrow" style="cursor:default"><img data-img="${esc(a.id)}" class="sigmini" alt=""><div style="flex:1;min-width:0"><b>${esc(a.nome)}</b><div class="small muted">${esc(a.cargo || '')} · desde ${dtBR(a.criadoEm)}${a.bloqueado ? ' · <b style="color:var(--bad)">bloqueada (PIN)</b>' : ''}</div></div><button class="btn sm ghost" data-rv="${esc(a.id)}">Excluir</button></div>`).join('') : `<div class="small muted" style="margin-top:6px">Nenhuma ainda. Cadastre abaixo para poder assinar os documentos.</div>`);
    $$('[data-img]', $('#alst')).forEach(async im => { try { im.src = await imgAss(s, im.dataset.img) } catch (e) { } });
    $$('[data-rv]', $('#alst')).forEach(b => b.onclick = async () => { if (!b.dataset.conf) { b.dataset.conf = 1; b.textContent = 'Confirmar'; return } b.disabled = true; try { await api(s, 'revogarAssinante', { id: b.dataset.rv }); delete ASS_CACHE[s.pref]; toast('Assinatura excluída'); sincronizar(); lista() } catch (e) { toast(msgServidor(e), 1); b.disabled = false } });
  };
  lista();
  $('#asalva').onclick = async e => {
    const nome = $('#anm').value.trim(), pin = $('#apin').value;
    if (nome.length < 5) return toast('Informe o nome completo', 1);
    if (pad.vazio()) return toast('Desenhe a assinatura', 1);
    if (!/^\d{6}$/.test(pin)) return toast('O PIN deve ter 6 números', 1);
    if (pin !== $('#apin2').value) return toast('Os PINs não conferem', 1);
    if (!$('#atermo').checked) return toast('Leia e aceite o termo', 1);
    const img = pad.png(); if (!img) return toast('Desenhe a assinatura', 1);
    const b = e.currentTarget; b.disabled = true; b.textContent = 'Salvando…';
    try {
      await api(s, 'cadastrarAssinante', { nome, cargo: $('#acg').value.trim(), pin, img, aceite: true }); delete ASS_CACHE[s.pref];
      S.nome = S.nome || nome; toast('Assinatura cadastrada'); await sincronizar();
      if (volta) { sessionStorage.removeItem('fisc.voltarDoc'); go('doc-' + volta) } else vAssinatura(app);
    } catch (err) { toast(msgServidor(err), 1); b.disabled = false; b.textContent = 'Salvar assinatura' }
  };
}
/* ---------- assinar: escolher o lugar + PIN ---------- */
async function posicionarAssinatura(d, s, bytes) {
  const bar = $('#dbar'); bar.innerHTML = `<div class="dsign"><span class="small muted">Carregando assinatura…</span></div>`;
  let L = []; try { L = (await assinantesC(s)).filter(a => !a.bloqueado) } catch (e) { toast(msgServidor(e), 1); vDoc($('#app')); return }
  if (!L.length) { sessionStorage.setItem('fisc.voltarDoc', d.id); toast('Primeiro cadastre a assinatura do responsável'); go('assinatura'); return }
  let A = L[0]; let src = await imgAss(s, A.id);
  const pags = $$('#dpages .pgw'); if (!pags.length) { toast('Aguarde o documento carregar', 1); vDoc($('#app')); return }
  const POS = { i: pags.length - 1, fx: .72, fy: .86, fw: .26, ar: 3 };
  const ov = document.createElement('img'); ov.className = 'sigov'; ov.src = src;
  const desenhar = () => { const wr = pags[POS.i]; wr.appendChild(ov); ov.style.left = (POS.fx - POS.fw / 2) * 100 + '%'; ov.style.top = POS.fy * 100 + '%'; ov.style.width = POS.fw * 100 + '%'; ov.style.transform = 'translateY(-50%)' };
  ov.onload = () => { POS.ar = ov.naturalWidth / ov.naturalHeight || 3 };
  desenhar(); pags[POS.i].scrollIntoView({ block: 'center', behavior: 'smooth' });
  const marcar = e => { const wr = e.currentTarget; const r = wr.getBoundingClientRect(); POS.i = +wr.dataset.i; POS.fx = (e.clientX - r.left) / r.width; POS.fy = (e.clientY - r.top) / r.height; desenhar() };
  pags.forEach(w => { w.classList.add('pos'); w.onclick = marcar });
  bar.innerHTML = `<div class="dsign" style="flex-wrap:wrap"><div class="small" style="width:100%"><b>Toque no documento onde vai a assinatura</b> (normalmente no campo da empreiteira).</div>
    ${L.length > 1 ? `<select class="i" id="psig" style="flex:1;min-width:0">${L.map(a => `<option value="${esc(a.id)}">${esc(a.nome)}</option>`).join('')}</select>` : `<span class="small" style="flex:1">${esc(A.nome)}</span>`}
    <button class="btn sm ghost" id="pmen" title="Diminuir">A−</button><button class="btn sm ghost" id="pmai" title="Aumentar">A+</button><button class="btn sm ghost" id="pcan">Cancelar</button><button class="btn pri" id="pok">Continuar</button></div>`;
  $('#psig') && ($('#psig').onchange = async e => { A = L.find(a => a.id === e.target.value); ov.src = src = await imgAss(s, A.id) });
  $('#pmen').onclick = () => { POS.fw = Math.max(.1, POS.fw - .04); desenhar() };
  $('#pmai').onclick = () => { POS.fw = Math.min(.6, POS.fw + .04); desenhar() };
  $('#pcan').onclick = () => { ov.remove(); pags.forEach(w => { w.classList.remove('pos'); w.onclick = null }); vDoc($('#app')) };
  $('#pok').onclick = () => confirmarAssinatura(d, s, bytes, A, src, POS);
}
function confirmarAssinatura(d, s, bytes, A, src, POS) {
  openLayer(`<div class="ov" id="asov" style="align-items:flex-end;padding:0"><div class="sheet" style="width:100%"><div class="grab"></div>
    <div style="display:flex;justify-content:space-between;align-items:center"><h4>Assinar ${esc(d.tipo)} · ${esc(d.projeto)}</h4><button class="btn sm ghost" id="asx">Voltar</button></div>
    <div style="display:flex;gap:12px;align-items:center;background:#f4f6f9;border-radius:10px;padding:10px;margin-top:6px"><img src="${src}" class="sigmini" style="width:120px;height:48px"><div><b>${esc(A.nome)}</b><div class="small muted">${esc(A.cargo || '')} · ${esc(s.empresa)}</div></div></div>
    <label class="f">PIN da assinatura</label><input class="i" id="aspin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" style="font-size:20px;letter-spacing:6px">
    <label style="display:flex;gap:10px;align-items:flex-start;margin-top:14px;font-size:13.5px"><input type="checkbox" id="asck" style="width:22px;height:22px;flex:none;margin-top:1px"><span>Li o documento e o assino em nome da ${esc(s.empresa)}.</span></label>
    <button class="btn pri" id="asok" style="width:100%;margin-top:16px;padding:14px;font-size:15px" disabled>Assinar agora</button>
    <div class="small muted" style="margin-top:8px">O PDF assinado recebe a sua assinatura no lugar escolhido, um carimbo em cada página e uma folha de assinatura com data e hora, ID e a impressão digital (SHA-256) do documento.</div></div></div>`);
  const val = () => $('#asok').disabled = !(/^\d{6}$/.test($('#aspin').value) && $('#asck').checked);
  $('#aspin').oninput = val; $('#asck').onchange = val; setTimeout(() => $('#aspin') && $('#aspin').focus(), 200);
  $('#asx').onclick = closeLayer;
  $('#asok').onclick = async e => {
    const b = e.currentTarget; b.disabled = true; b.textContent = 'Assinando…';
    try {
      const hashOriginal = await sha256Hex(bytes);
      if (hashOriginal !== d.hash) throw new Error('o documento recebido não confere com o original');
      const quando = new Date();
      const assinado = await carimbarPdf(bytes, { nome: A.nome, cargo: A.cargo, empresa: s.empresa, quando, id: d.id, tipo: d.tipo, projeto: d.projeto, pep: d.pep, arquivo: d.nome, hash: hashOriginal, chave: String(s.chave).slice(-4), div: s.div, sig: Object.assign({ png: b64Bytes(src.split(',')[1]) }, POS) });
      b.textContent = 'Enviando…';
      const r = await api(s, 'assinarDocumento', { id: d.id, assinante: A.id, pin: $('#aspin').value, hashOriginal, assinadoEm: quando.toISOString(), dispositivo: navigator.userAgent, pdf: { b64: await blobB64(new Blob([assinado])) } });
      closeLayer(); toast('Documento assinado');
      if (r.documento) Object.assign(d, r.documento); docsMudaram(); delete ASS_CACHE[s.pref];
      $$('#dpages .pgw').forEach(w => { w.classList.remove('pos'); w.onclick = null });
      $('#dbar').innerHTML = `<div class="dsign"><button class="btn pri" id="dbx" style="flex:1;padding:12px">⬇️ Baixar PDF assinado</button></div>`;
      $('#dbx').onclick = () => baixarBytes(assinado, 'ASSINADO_' + d.nome);
      sincronizar();
    } catch (err) { console.error(err); b.disabled = false; b.textContent = 'Assinar agora'; $('#aspin').value = ''; val(); toast(err.rede ? 'Sem conexão: a assinatura precisa de internet.' : 'Não foi possível assinar: ' + (err.message || err), 1) }
  };
}
/** Carimba cada página, coloca a assinatura no lugar escolhido e acrescenta a folha de assinatura (pdf-lib, no próprio aparelho). */
async function carimbarPdf(bytes, a) {
  const { PDFDocument, StandardFonts, rgb, degrees } = await pdfLibA();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const f = await doc.embedFont(StandardFonts.Helvetica), fb = await doc.embedFont(StandardFonts.HelveticaBold);
  const ok = t => String(t || '').normalize('NFC').replace(/[^\x20-\x7E -ÿ]/g, '?');
  const pad = n => String(n).padStart(2, '0'); const q = a.quando;
  const dataTx = `${pad(q.getDate())}/${pad(q.getMonth() + 1)}/${q.getFullYear()} ${pad(q.getHours())}:${pad(q.getMinutes())}:${pad(q.getSeconds())}`;
  const quem = a.nome + (a.cargo ? ', ' + a.cargo : '');
  const carimbo = ok(`Assinado eletronicamente por ${quem} (${a.empresa}) em ${dataTx} - ID ${a.id} - SHA-256 ${a.hash.slice(0, 16)}...`);
  const cor = rgb(0.05, 0.25, 0.55);
  const pages = doc.getPages();
  for (const pg of pages) {
    const { width: w, height: h } = pg.getSize(); const ang = ((pg.getRotation().angle % 360) + 360) % 360;
    const comp = ang === 90 || ang === 270 ? h : w; let sz = 6.5; while (sz > 4 && f.widthOfTextAtSize(carimbo, sz) > comp - 24) sz -= .25;
    const pos = ang === 90 ? { x: w - 7, y: 12, r: 90 } : ang === 180 ? { x: w - 12, y: h - 7, r: 180 } : ang === 270 ? { x: 7, y: h - 12, r: 270 } : { x: 12, y: 7, r: 0 };
    pg.drawText(carimbo, { x: pos.x, y: pos.y, size: sz, font: f, color: cor, rotate: degrees(pos.r) });
  }
  let img = null;
  if (a.sig && pages[a.sig.i]) {   // assinatura desenhada no lugar que a pessoa tocou
    img = await doc.embedPng(a.sig.png);
    const pg = pages[a.sig.i]; const cb = pg.getCropBox(); const w = cb.width, h = cb.height;
    const ang = ((pg.getRotation().angle % 360) + 360) % 360; const rot = ang === 90 || ang === 270;
    const DW = rot ? h : w, DH = rot ? w : h;
    // (u, v) = ponto na página como aparece na tela (origem no canto de cima, à esquerda) → coordenadas do PDF
    const M = (u, v) => ang === 90 ? { x: v, y: u } : ang === 180 ? { x: w - u, y: v } : ang === 270 ? { x: w - v, y: h - u } : { x: u, y: h - v };
    const sw = a.sig.fw * DW, sh = sw * img.height / img.width;
    const u0 = a.sig.fx * DW - sw / 2, vC = a.sig.fy * DH;
    const p0 = M(u0, vC + sh / 2);
    pg.drawImage(img, { x: cb.x + p0.x, y: cb.y + p0.y, width: sw, height: sh, rotate: degrees(ang) });
    const tsz = Math.max(4.5, Math.min(7, sw / 32)); const lin = ok(`${quem} - ${dataTx}`);
    const p1 = M(u0, vC + sh / 2 + tsz + 1.5);
    pg.drawText(lin, { x: cb.x + p1.x, y: cb.y + p1.y, size: tsz, font: f, color: cor, rotate: degrees(ang) });
  }
  const pg = doc.addPage([595.28, 841.89]); let y = 762;
  const tx = (t, o = {}) => { pg.drawText(ok(t), { x: o.x || 56, y, size: o.size || 10.5, font: o.b ? fb : f, color: o.c || rgb(0.1, 0.12, 0.16) }); y -= o.gap ?? 17 };
  pg.drawRectangle({ x: 40, y: 40, width: 515.28, height: 761.89, borderColor: cor, borderWidth: 1.2 });
  tx('FOLHA DE ASSINATURA ELETRÔNICA', { b: true, size: 16, c: cor, gap: 26 });
  tx(`Fiscalização de Obras · Copel · ${a.div || ''}`, { size: 10, gap: 30 });
  const campos = [['Documento', `${a.tipo} - ${a.arquivo}`], ['Projeto', a.projeto], ['PEP', a.pep || '-'], ['Assinado por', a.nome], ['Cargo', a.cargo || '-'], ['Empresa', a.empresa], ['Data e hora', dataTx + ' (horário do aparelho)'], ['ID da assinatura', a.id], ['Código de acesso', 'final ' + a.chave], ['Confirmação', 'PIN pessoal do signatário']];
  for (const [k, v] of campos) { tx(k, { b: true, gap: 0 }); tx(v, { x: 190 }) }
  if (img) { const sw = 170, sh = sw * img.height / img.width; y -= 4; pg.drawImage(img, { x: 190, y: y - sh + 10, width: sw, height: sh }); tx('Assinatura', { b: true, gap: sh + 4 }) }
  y -= 8; tx('SHA-256 do documento original', { b: true, gap: 15 }); tx(a.hash.slice(0, 32), { x: 56, size: 10 }); tx(a.hash.slice(32), { x: 56, size: 10, gap: 28 });
  const aviso = 'Assinatura eletrônica realizada no app Fiscalização de Obras com a assinatura cadastrada pelo signatário, confirmada pelo PIN pessoal dele e pelo código de acesso da empresa, que aceitou o termo de reconhecimento da validade desta forma de assinatura (MP 2.200-2/2001, art. 10, § 2º). As páginas anteriores reproduzem o documento original enviado pela Copel; a integridade dele pode ser conferida pelo SHA-256 acima. O registro da assinatura fica guardado no sistema da Copel.';
  let linha = ''; for (const w of ok(aviso).split(' ')) { if (f.widthOfTextAtSize(linha + ' ' + w, 9.5) > 480) { tx(linha, { size: 9.5, gap: 13 }); linha = w } else linha = linha ? linha + ' ' + w : w } if (linha) tx(linha, { size: 9.5 });
  doc.setModificationDate(q); doc.setProducer('Fiscalização de Obras · Copel');
  return await doc.save();
}

/* ================= fluxo do processo (BPMN) ================= */
const FLUXO = { src: './fluxo.svg?v=4', w: 4228, h: 718 };
function vFluxo(app) {
  const campo = S.mode === 'campo';
  app.innerHTML = `<div class="${campo ? 'fhead' : ''}" style="${campo ? '' : 'margin-bottom:12px'}"><div class="${campo ? 'who' : 'card'}">
     ${campo ? `<div><b>Como funciona o fluxo</b><div class="small muted">Arraste e use + / − para ver os detalhes</div></div><a class="btn sm ghost" href="#campo" style="text-decoration:none">← Voltar</a>`
      : `<h2 style="margin:0">Fluxo da fiscalização de obras</h2><div class="small muted">Do PEP liberado ao encerramento: quem faz cada etapa. Arraste e use + / − para ver os detalhes.</div>`}</div></div>
   ${campo ? '' : '<div class="card" id="armz" style="margin-bottom:12px"><div class="small muted">Carregando armazenamento…</div></div>'}
   <div id="fvw" style="height:${campo ? 'calc(100vh - 120px)' : 'calc(100vh - 290px)'};min-height:380px;${campo ? 'margin:0 10px' : ''}"></div>`;
  if (!campo) cardArmazenamento();
  const host = $('#fvw');
  const v = Viewer(host, { img: FLUXO.src, iw: FLUXO.w, ih: FLUXO.h, getMarkers: () => [] });
  // abre com a altura do fluxo preenchendo a tela, a partir do início (arraste para o lado)
  setTimeout(() => { const r = host.getBoundingClientRect(); if (!r.width) return; const zz = Math.min(r.height / FLUXO.h * .94, 1.1); v.focus((r.width / 2) / (FLUXO.w * zz), .5, zz) }, 200);
}

/* ================= armazenamento (Drive da conta da divisão + células da planilha) ================= */
const ARM_ALERTA = 0.8;
async function lerArmazenamento(forcar) {
  const k = 'fisc.arm'; let c = null; try { c = JSON.parse(sessionStorage.getItem(k) || 'null') } catch (e) { }
  if (!forcar && c && Date.now() - c.t < 30 * 60000) return c.L;
  const L = []; const vistos = new Set();
  for (const s of S.sess.filter(s => s.papel !== 'empreiteira')) {
    if (vistos.has(s.pref)) continue; vistos.add(s.pref);
    try { const j = await api(s, 'armazenamento', {}); L.push({ div: s.div, pref: s.pref, drive: j.drive, planilha: j.planilha, em: j.em }) } catch (e) { L.push({ div: s.div, pref: s.pref, erro: e.rede ? 'sem conexão' : (/ação desconhecida/.test(e.message || '') ? 'publique o Codigo.gs novo' : e.message) }) }
  }
  try { sessionStorage.setItem(k, JSON.stringify({ t: Date.now(), L })) } catch (e) { }
  return L;
}
const gb = b => (b / 1073741824).toLocaleString('pt-BR', { maximumFractionDigits: b < 1073741824 * 10 ? 2 : 1 }) + ' GB';
const mi = n => (n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' mi';
function usoArm(a) {
  const d = a.drive && a.drive.limite ? a.drive.usado / a.drive.limite : null;
  const p = a.planilha ? a.planilha.celulas / a.planilha.limite : null;
  return { d, p, max: Math.max(d || 0, p || 0) };
}
function barraArm(rot, frac, tx) {
  const cor = frac >= ARM_ALERTA ? 'var(--bad)' : frac >= .6 ? 'var(--alt)' : 'var(--ok)';
  return `<div style="flex:1;min-width:240px"><div style="display:flex;justify-content:space-between" class="small"><b>${rot}</b><span style="color:${cor};font-weight:700">${fmt1(frac * 100)}%</span></div>
    <div class="bar" style="height:10px;margin:5px 0"><i style="width:${Math.min(100, frac * 100)}%;background:${cor}"></i></div><div class="small muted">${tx}</div></div>`;
}
async function cardArmazenamento(forcar) {
  const el = $('#armz'); if (!el) return;
  const L = await lerArmazenamento(forcar); if (!$('#armz')) return;
  el.innerHTML = `<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><h3 style="margin:0;flex:1">Armazenamento</h3><span class="small muted">${L[0] && L[0].em ? 'lido às ' + new Date(L[0].em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''}</span><button class="btn sm ghost" id="armup">Atualizar</button></div>` +
    L.map(a => { if (a.erro) return `<div class="small"><b>${esc(a.div)}</b> · <span class="muted">${esc(a.erro)}</span></div>`; const u = usoArm(a);
      return `<div style="display:flex;gap:18px;flex-wrap:wrap;align-items:flex-start">${L.length > 1 ? `<b style="min-width:70px">${esc(a.div)}</b>` : ''}
        ${u.d != null ? barraArm('Google Drive da conta', u.d, `${gb(a.drive.usado)} de ${gb(a.drive.limite)} · fotos, PDFs, plantas e documentos (o Gmail da conta também conta)`) : '<div class="small muted">Drive: não foi possível ler</div>'}
        ${barraArm('Planilha', u.p, `${mi(a.planilha.celulas)} de 10 mi de células (limite do Google Sheets)`)}</div>
        ${u.max >= ARM_ALERTA ? `<div class="note" style="margin-top:8px;background:#fee2e2;border-color:#fecaca;color:#991b1b">⚠️ ${esc(a.div)} passou de ${ARM_ALERTA * 100}% em ${u.d >= ARM_ALERTA ? 'Drive' : 'planilha'}. É hora de planejar a limpeza ou a migração (arquivar fotos antigas, outra conta ou GCP).</div>` : ''}`;
    }).join('<hr style="border:0;border-top:1px solid var(--ln);margin:10px 0">');
  $('#armup').onclick = () => { el.innerHTML = '<div class="small muted">Atualizando…</div>'; cardArmazenamento(true) };
}
async function alertaArmazenamento(app) {
  if (!S.sess.some(s => s.papel === 'gestor')) return;
  const L = await lerArmazenamento(); if (S.view !== 'painel') return;
  const altos = L.filter(a => !a.erro && usoArm(a).max >= ARM_ALERTA); if (!altos.length || $('#armalert')) return;
  const d = document.createElement('a'); d.id = 'armalert'; d.href = '#fluxo'; d.className = 'note';
  d.style.cssText = 'display:block;margin-bottom:12px;background:#fee2e2;border-color:#fecaca;color:#991b1b;text-decoration:none';
  d.innerHTML = `⚠️ Armazenamento alto: ${altos.map(a => `${esc(a.div)} em ${fmt1(usoArm(a).max * 100)}%`).join(' · ')}. Toque para ver os detalhes.`;
  app.prepend(d);
}

/* ================= PDE / PLV: pedido da empreiteira → análise do fiscal ================= */
const TIPOS_PDE = ['PDE', 'PLV', 'DEC Voluntário'];
/* prazos (MIT 160806) em dias úteis: mesma regra do servidor, que é quem decide; os valores vêm da aba config */
const PRAZOS_PADRAO = { prazoPde: 10, prazoPlv: 5, prazoComplexo: 15, confirmarAntes: 3, feriadosExtras: '' };
const prazos = pref => Object.assign({}, PRAZOS_PADRAO, (S.raw[pref] || {}).prazosPde || {});
const isoU = d => d.toISOString().slice(0, 10);
function pascoaU(a) {
  const b = a % 19, c = Math.floor(a / 100), d = a % 100, e = Math.floor(c / 4), f = c % 4, g = Math.floor((c + 8) / 25), h = Math.floor((c - g + 1) / 3);
  const i = (19 * b + c - e - h + 15) % 30, k = Math.floor(d / 4), l = d % 4, m = (32 + 2 * f + 2 * k - i - l) % 7, n = Math.floor((b + 11 * i + 22 * m) / 451);
  return new Date(Date.UTC(a, Math.floor((i + m - 7 * n + 114) / 31) - 1, ((i + m - 7 * n + 114) % 31) + 1));
}
const FER_CACHE = {};
function feriados(a, extras) {
  const ck = a + '|' + extras; if (FER_CACHE[ck]) return FER_CACHE[ck];
  const L = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-19', '12-25'].map(md => a + '-' + md);
  const p = pascoaU(a).getTime(); [-48, -47, -2, 60].forEach(n => L.push(isoU(new Date(p + n * 864e5))));   // carnaval, sexta santa, corpus christi
  String(extras || '').split(/[,;\s]+/).forEach(x => { const m = x.match(/^(\d{4})-(\d{2})-(\d{2})$/) || x.match(/^(\d{2})\/(\d{2})\/(\d{4})$/); if (m) L.push(m[1].length === 4 ? `${m[1]}-${m[2]}-${m[3]}` : `${m[3]}-${m[2]}-${m[1]}`) });
  return (FER_CACHE[ck] = new Set(L));
}
const diaUtil = (iso, ex) => { const d = new Date(iso + 'T12:00:00Z'), w = d.getUTCDay(); return w !== 0 && w !== 6 && !feriados(d.getUTCFullYear(), ex).has(iso) };
function somarUteis(iso, n, ex) { let d = new Date(iso + 'T12:00:00Z'); const passo = n < 0 ? -1 : 1; let f = Math.abs(n); while (f > 0) { d = new Date(d.getTime() + passo * 864e5); if (diaUtil(isoU(d), ex)) f-- } return isoU(d) }
function dataMinimaPde(tipo, pref, base) {
  const P = prazos(pref), b = base || hoje();
  if (tipo === 'DEC Voluntário') return isoU(new Date(new Date(b + 'T12:00:00Z').getTime() + 864e5));
  return somarUteis(b, tipo === 'PLV' ? P.prazoPlv : P.prazoPde, P.feriadosExtras);
}
const prazoTx = (tipo, pref) => { const P = prazos(pref); return tipo === 'DEC Voluntário' ? 'de um dia para o outro' : `${tipo === 'PLV' ? P.prazoPlv : P.prazoPde} dias úteis de antecedência` };
/** Até quando a programação precisa confirmar (MIT 160806: confirmação até 3 dias úteis antes). */
const confirmarAte = d => d.data ? somarUteis(d.data, -prazos(d.pref).confirmarAntes, prazos(d.pref).feriadosExtras) : '';
/** Há quantas horas o pedido espera análise do fiscal (vermelho depois de 24 h). */
function esperaTx(d) {
  if (d.status !== 'solicitado' || !d.solicitadoEm) return '';
  const h = Math.max(0, Math.floor((Date.now() - new Date(d.solicitadoEm).getTime()) / 36e5));
  const t = h < 1 ? 'há menos de 1 h' : h < 48 ? `há ${h} h` : `há ${Math.floor(h / 24)} dias`;
  return `<span class="small" style="color:${h >= 24 ? 'var(--bad)' : 'var(--muted,#6b7280)'};font-weight:${h >= 24 ? 700 : 400}">aguardando ${t}</span>`;
}
const DIAS_SEM = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const duracaoTx = (a, b) => { const m = (+b.slice(0, 2) * 60 + +b.slice(3, 5)) - (+a.slice(0, 2) * 60 + +a.slice(3, 5)); return m > 0 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}` : '' };
/** Texto na ordem do modelo do PDE (MIT 160806, Anexos I e II), para colar no sistema de programação. */
function pdeTexto(d) {
  const o = getObra(d.obra);
  const postes = d.postes.map(k => o ? rotuloPoste(o, k).replace(/^Poste /, '') : k).join(', ');
  return [
    `${d.tipo === 'PDE' ? 'PEDIDO DE DESLIGAMENTO PARA REDE DE DISTRIBUIÇÃO' : d.tipo === 'PLV' ? 'PEDIDO DE LINHA VIVA' : 'DEC VOLUNTÁRIO'}${d.complexo === 'sim' ? ' (desligamento complexo)' : ''}`,
    `Solicitante: ${[(sessDe(d.pref) || {}).div, d.empreiteira].filter(Boolean).join(' · ')}`,
    `Instalação a ser interditada: ${d.tensao || 'MT'} · chave ${d.operacional || '—'}`,
    `Local dos serviços: ${d.local || '—'}${d.municipio ? ' · ' + d.municipio : ''}`,
    `Data do desligamento: ${dBR(d.data)} (${DIAS_SEM[new Date(d.data + 'T12:00:00').getDay()]})`,
    `Período: das ${d.horaIni} às ${d.horaFim} · duração ${duracaoTx(d.horaIni, d.horaFim)}`,
    `Nº de homens no trabalho: ${d.pessoas}`,
    `Nº do desenho: ${d.projeto}${d.pep ? ' (PEP ' + d.pep + ')' : ''} · Nº das folhas: ${d.folhas || '—'}`,
    `Postes: ${postes}`,
    `Serviços a serem executados:\n${d.servicos || ''}`,
    `Responsável pelo trabalho: ${d.encarregado} · ${d.telefone}`,
    d.obs ? `Observações: ${d.obs}` : '',
    `Aprovado: ${d.fiscal}`
  ].filter(Boolean).join('\n');
}
/** Tela no formato do "Pedido de Desligamento - Rede de Distribuição": cada campo no mesmo lugar do sistema,
 *  com o valor pronto e um botão de copiar; o que o sistema preenche sozinho e o que o fiscal escolhe lá ficam marcados. */
function telaPdeSistema(d) {
  const o = getObra(d.obra), ch = (o && o.chave) || {}, dia = d.data ? DIAS_SEM[new Date(d.data + 'T12:00:00').getDay()] : '';
  const postes = d.postes.map(k => o ? rotuloPoste(o, k).replace(/^Poste /, '') : k).join(', ');
  const serv = d.itens && Object.keys(d.itens).some(k => k[0] !== '_') ? d.postes.map(k => `${o ? rotuloPoste(o, k) : k}: ${(d.itens[k] || []).join('; ')}`).join('\n') : (d.servicos || '');
  const dh = (data, h) => data ? `${dBR(data)} ${h || ''}`.trim() : '';
  // c = copiar daqui · s = o sistema preenche · e = escolher/preencher no sistema
  const F = (rot, val, t = 'c', dica = '', larg = 1) => ({ rot, val: val == null ? '' : String(val), t: t === 'c' && !String(val == null ? '' : val).trim() ? 'e' : t, dica, larg });
  const G = [
    ['Cabeçalho', [F('Número PDE', '', 's', 'o sistema gera ao gravar: informe aqui embaixo'), F('Estado / Situação PDE', 'Elaboração', 's'), F('Seccional', '', 's'),
      F('Data Solicitada (Período)', d.data ? `${dh(d.data, d.horaIni)} a ${dh(d.data, d.horaFim)}` : '', 's', 'sai da data/hora abaixo'), F('Cód. / Localidade / Município', d.municipio || (o && o.municipio)),
      F('Organograma', '', 's')]],
    ['Pedido de Desligamento', [F('PDE Vinculado', '', 'e', 'só se for junto com outro PDE'), F('Em Conjunto / Aproveitamento', '', 'e', 'deixe em branco se não for o caso'),
      F('Fiscal / Solicitante', d.fiscal), F('Órgão Solicitante', '', 's', 'vem do seu usuário')]],
    ['Itens de classificação (botão ADMS)', [F('Número PS', ch.ps || '', 'c', ch.ps ? 'PS da chave' : 'a ponte ainda não trouxe o PS da chave: busque pela chave'), F('Chave(s) Aberta(s)', d.operacional),
      F('Alimentador Operacional', ch.alim || ''), F('Equipamento Fonte / E / EF / TC / kVA', '', 's', 'o sistema completa ao incluir a chave')]],
    ['Simular', [F('Classificação · Prazo · UCs · DEC · Demanda', '', 's', 'clique em Simular depois de incluir a chave', 2)]],
    ['Relação de serviços', [F('Descrição do Serviço', serv, 'c', '', 2), F('Localidade', d.municipio || (o && o.municipio)),
      F('Manobra será executada pela Equipe Executora do Serviço?', '', 'e', 'Sim ou Não')]],
    ['Período', [F('Data/Hora Inicial Solicitada', dh(d.data, d.horaIni)), F('Data/Hora Fim Solicitada', dh(d.data, d.horaFim)),
      F('Dia da semana', dia, 's', 'confira'), F('Duração dos serviços', duracaoTx(d.horaIni, d.horaFim), 's', 'confira')]],
    ['Dados da Obra', [F('Nº GFO', '', 'e', 'se houver'), F('Nº Projeto', d.projeto), F('Folha(s)', d.folhas), F('Pessoas', d.pessoas),
      F('Obra', o ? [o.descricao, o.cliente].filter(Boolean).join(' · ') : '', 'c', '', 2), F('PEP-ODI', d.pep || (o && o.pep)), F('Perc. ODI', d.pep || (o && o.pep) ? '100' : '', 'c', 'confira'),
      F('PEP-ODD / Perc. ODD', '', 'e', 'só se houver retirada com outro PEP'), F('SS/OS', o && o.ose), F('Serviço Poste', postes), F('Referência Aux.', '', 'e', 'opcional')]],
    ['Tipo e motivo', [F('Tipo Desligamento', '', 'e', 'escolha na lista do sistema'), F('Motivo Desligamento', '', 'e', 'escolha na lista do sistema')]],
    ['+Info', [F('Responsável no local', [d.encarregado, d.telefone].filter(Boolean).join(' · ')), F('Empreiteira', d.empreiteira), F('Observações', d.obs, 'c', '', 2)]]
  ];
  const TX = { c: 'copiar', s: 'o sistema preenche', e: 'preencher no sistema' };
  const box = f => `<div class="psf ${f.t}" style="grid-column:span ${f.larg}"><div class="psl">${esc(f.rot)}</div>
    <div class="psv">${f.val ? `<span>${esc(f.val)}</span>` : `<span class="muted">${esc(f.dica || TX[f.t])}</span>`}${f.t === 'c' && f.val ? `<button type="button" class="pscp" data-v="${esc(f.val)}" title="Copiar">📋</button>` : ''}</div>
    ${f.val && f.dica ? `<div class="psd">${esc(f.dica)}</div>` : ''}</div>`;
  const ov = document.createElement('div'); ov.className = 'ov psov'; ov.id = 'psov';
  ov.innerHTML = `<div class="box pssys"><div class="pshd"><b>Pedido de Desligamento · Rede de Distribuição</b><span class="small">${esc(d.tipo)} · projeto ${esc(d.projeto)}</span><span style="flex:1"></span><button class="btn sm ghost" id="pstx">Copiar tudo em texto</button><button class="btn sm ghost" id="psx">Fechar</button></div>
    <div class="psleg small"><span class="psf c"><i></i>copiar daqui (📋)</span><span class="psf s"><i></i>o sistema preenche</span><span class="psf e"><i></i>preencher/escolher no sistema</span></div>
    ${G.map(([t, L]) => `<div class="pssec"><div class="pst">${esc(t)}</div><div class="psg">${L.map(box).join('')}</div></div>`).join('')}
    ${d.status === 'solicitado' ? `<div class="pssec"><div class="pst">Depois de gravar no sistema</div><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><label class="small">Nº do ${esc(d.tipo)} gerado</label><input class="i" id="psnum" style="max-width:200px" placeholder="ex.: 2026123456"><span class="small muted">vai para o campo de aprovação ao fechar</span></div></div>` : ''}</div>`;
  document.body.appendChild(ov);
  const fecha = () => { const n = $('#psnum') && $('#psnum').value.trim(); if (n && $('#pnum')) $('#pnum').value = n; ov.remove() };
  $('#psx', ov).onclick = fecha; ov.onclick = e => { if (e.target === ov) fecha() };
  $('#pstx', ov).onclick = async () => toast(await copiarTexto(pdeTexto(d)) ? 'Texto completo copiado' : 'Não deu para copiar', !1);
  $$('.pscp', ov).forEach(b => b.onclick = async () => { const ok = await copiarTexto(b.dataset.v); b.textContent = ok ? '✓' : '!'; b.closest('.psf').classList.add('feito'); setTimeout(() => b.textContent = '📋', 1200) });
}
const PDE_ST = { solicitado: ['alt', 'aguardando fiscal'], aprovado: ['ok', 'aprovado'], devolvido: ['bad', 'devolvido'], cancelado: ['', 'cancelado'] };
const pdeChip = d => `<span class="chip ${PDE_ST[d.status] ? PDE_ST[d.status][0] : ''}">${PDE_ST[d.status] ? PDE_ST[d.status][1] : esc(d.status)}</span>`;
const pdeResumo = () => S.sess.reduce((a, s) => { const r = (S.raw[s.pref] || {}).pde || {}; a.sol += r.solicitados || 0; a.dev += r.devolvidos || 0; a.tot += r.total || 0; return a }, { sol: 0, dev: 0, tot: 0 });
const fiscaisDe = pref => (S.raw[pref] || {}).fiscais || [];
const HORAS = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, '0')}:${String(i % 4 * 15).padStart(2, '0')}`);
async function listarPdes(filtro) {
  const L = []; let erro = '';
  for (const s of S.sess) { try { ((await api(s, 'pdes', filtro || {})).pdes || []).forEach(d => L.push(Object.assign(d, { pref: s.pref }))) } catch (e) { erro = e.rede ? 'Sem conexão.' : e.message } }
  return { L, erro };
}
function folhasTx(o, keys) {
  const fs = [...new Set(keys.map(k => folhaDe(o, k) + 1))].sort((a, b) => a - b);
  if (!fs.length) return '';
  return fs.length > 1 && fs[fs.length - 1] - fs[0] === fs.length - 1 ? `${fs[0]}-${fs[fs.length - 1]}` : fs.join(', ');
}
/** Serviços do poste agrupados: retirada e instalação da mesma estrutura (S3 → S4) andam juntas. */
function gruposPoste(o, key) {
  const p = key.startsWith('P') ? (o.postes || []).find(p => 'P' + p.n === key) : null;
  const E = p ? (p.estruturas || []).filter(e => !e.ex) : [];   // existente não é serviço
  if (!E.length) return [{ id: '*', rot: p ? (p.nota || (p.acao ? p.acao : 'serviços previstos no projeto')) : 'poste não previsto (descrever no complemento)', fixo: true }];
  const M = new Map();
  for (const e of E) { const pre = (String(e.t).match(/^[A-Za-z]+/) || ['#'])[0].toUpperCase(); if (!M.has(pre)) M.set(pre, { ret: [], ins: [] }); M.get(pre)[e.r ? 'ret' : 'ins'].push(e.t) }
  return [...M].map(([pre, g]) => ({ id: pre, rot: [g.ret.length && 'retirar ' + g.ret.join(', '), g.ins.length && 'instalar ' + g.ins.join(', ')].filter(Boolean).join(' → ') }));
}
function servicosDeItens(o, keys, itens) {
  return keys.map(k => { const L = itens[k] || []; return L.length ? `${rotuloPoste(o, k)}: ${L.join('; ')}` : '' }).filter(Boolean).join('\n');
}
/* --- Campo: escolher postes na planta --- */
function iniciarPde(o, base) {
  const sel = new Set(base ? base.postes : []);
  const multi = o.folhas.length > 1;
  const opts = {
    decorar: L => L.map(m => sel.has(m.key) ? Object.assign({}, m, { cls: (m.cls || '') + ' pdesel' }) : m),
    rotulo: i => { const n = [...sel].filter(k => folhaDe(o, k) === i).length; return `Folha ${i + 1}${n ? ' · ' + n + ' marcado' + (n > 1 ? 's' : '') : ''}` },
    onMarker: k => {
      sel.has(k) ? sel.delete(k) : sel.add(k);
      if (multi) { const h = $('#vw'), t = $('.ftabs', h); t && t.remove(); abasFolhas(h, o.folhas.length, FOLHA, opts.rotulo, i => { FOLHA = i; VIEWER = montarPlanta(o, opts) }) }
      VIEWER.refresh(); barra()
    }
  };
  VIEWER = montarPlanta(o, opts);
  const bot = $('.fbot');
  const barra = () => {
    bot.innerHTML = `<div style="flex:1"><b>${base ? 'Corrigir pedido' : souCopel() ? 'Novo DEC voluntário' : 'Novo PDE/PLV'}</b><div class="small muted">${sel.size ? sel.size + ' poste(s) marcado(s)' + (multi ? ' · use as abas para marcar postes das outras folhas' : '') : 'Toque nos postes onde a equipe vai trabalhar' + (multi ? ' (use as abas para trocar de folha)' : '')}</div></div>
      <button class="btn sm ghost" id="pdex">Cancelar</button><button class="btn sm pri" id="pdeok" ${sel.size ? '' : 'disabled'}>Continuar</button>`;
    $('#pdex').onclick = () => render();
    $('#pdeok').onclick = () => formPde(o, [...sel], base);
  };
  barra();
}
function formPde(o, keys, base) {
  const s = sessObra(o); const fis = fiscaisDe(s.pref); const ult = lsGet('fisc.pdeUlt', {});
  const copel = s.papel !== 'empreiteira';   // Copel (fiscalização/manutenção) só pede DEC voluntário
  const tipos = copel ? ['DEC Voluntário'] : TIPOS_PDE;
  const v = Object.assign({ tipo: copel ? 'DEC Voluntário' : 'PDE', fiscal: copel ? (s.responsavel || '') : o.fiscal || ult.fiscal || '', horaIni: '08:00', horaFim: '17:00', pessoas: '', encarregado: ult.encarregado || (copel ? '' : S.nome) || '', telefone: ult.telefone || (copel ? '' : lsGet('fisc.tel', '')), operacional: '', tensao: 'MT', local: (lsGet('fisc.pdeLocal', {}) || {})[o.id] || '', obs: '' }, base || {});
  if (!v.data || v.data < dataMinimaPde(v.tipo, s.pref)) v.data = dataMinimaPde(v.tipo, s.pref);
  const sugCh = o.chave && o.chave.chave ? o.chave : null;   // chave calculada pela ponte (topologia do GEO)
  if (!v.operacional && sugCh) v.operacional = sugCh.chave;
  const G = Object.fromEntries(keys.map(k => [k, gruposPoste(o, k)]));
  const bi = base && base.itens && Object.keys(base.itens).length ? base.itens : null;
  const marcado = (k, g) => g.fixo || !bi || !bi[k] || bi[k].includes(g.rot);
  const comp0 = bi ? bi._complemento || '' : '';
  const opt = (L, at) => L.map(x => `<option ${x === at ? 'selected' : ''}>${esc(x)}</option>`).join('');
  openLayer(`<div class="ov" id="pdeov" style="align-items:flex-end;padding:0"><div class="sheet" style="width:100%;max-height:92vh;overflow:auto"><div class="grab"></div>
    <div style="display:flex;justify-content:space-between;align-items:center"><h4>${base ? 'Corrigir' : 'Solicitar'} PDE / PLV · ${esc(o.projeto)}</h4><button class="btn sm ghost" id="pfx">Voltar</button></div>
    ${base && base.motivo ? `<div class="note" style="background:#fee2e2;border-color:#fecaca;color:#991b1b">Devolvido pelo fiscal: ${esc(base.motivo)}</div>` : ''}
    <div class="small muted" style="margin:4px 0 8px">${esc(o.descricao || '')} · ${esc(o.municipio || '')} · ${keys.length} poste(s): ${esc(keys.map(k => rotuloPoste(o, k).replace(/^Poste /, '')).join(', '))} · folha ${esc(folhasTx(o, keys))}</div>
    <div class="row2"><div><label class="f">Tipo</label><select class="i" id="ptipo">${opt(tipos, v.tipo)}</select></div>
      ${copel ? `<div><label class="f">Nº do DEC (se já criado)</label><input class="i" id="pnumc" placeholder="opcional"></div>` : (o.fiscal ? `<div><label class="f">Fiscal</label><select class="i" id="pfis" disabled><option selected>${esc(o.fiscal)}</option></select><div class="small muted">fiscal responsável pela obra</div></div>` : `<div><label class="f">Fiscal</label><select class="i" id="pfis"><option value="">Selecione…</option>${opt(fis, v.fiscal)}</select></div>`)}</div>
    <div class="row2"><div style="flex:0 0 90px"><label class="f">Rede</label><select class="i" id="pten">${opt(['MT', 'BT'], v.tensao)}</select></div><div><label class="f">Chave que desliga o trecho</label><input class="i" id="pop" value="${esc(v.operacional)}" placeholder="nº operacional da chave"></div></div>
    ${sugCh ? `<div class="small" style="background:#eff6ff;border-radius:8px;padding:6px 8px;margin-top:4px">Sugestão pela rede: <b>${esc(sugCh.chave)}</b> (trecho a ${sugCh.dist} m)${sugCh.anel && sugCh.anel.length ? ` · anel: manobra por ${sugCh.anel.map(a => esc(a.chave)).join(', ')}` : ' · radial'}. Confira no projeto.</div>` : ''}
    <label class="f">Local dos serviços (endereço e bairro)</label><input class="i" id="ploc" value="${esc(v.local)}">
    <div class="row2"><div><label class="f">Data dos trabalhos</label><input class="i" id="pdata" type="date" value="${esc(v.data)}" min="${esc(dataMinimaPde(v.tipo, s.pref))}"><div class="small muted" id="pmin"></div></div><div><label class="f">Pessoas na obra</label><input class="i" id="ppes" type="number" min="1" inputmode="numeric" value="${esc(v.pessoas)}" placeholder="obras + manutenção"></div></div>
    <div class="row2"><div><label class="f">Início</label><select class="i" id="phi">${opt(HORAS, v.horaIni)}</select></div><div><label class="f">Término</label><select class="i" id="phf">${opt(HORAS, v.horaFim)}</select></div></div>
    <label class="f">O que será feito em cada poste neste dia</label>
    <div class="small muted">Desmarque o que fica para outro dia (ex.: hoje a troca do poste no PLV, amanhã o transformador no PDE). Retirada e instalação da mesma estrutura andam juntas.</div>
    <div id="pits">${keys.map(k => `<div class="pit" data-k="${esc(k)}"><b>${esc(rotuloPoste(o, k))}</b> <span class="small muted">· folha ${folhaDe(o, k) + 1}</span>
      ${G[k].map((g, j) => g.fixo ? `<div class="small" style="padding:4px 0">${esc(g.rot)}</div>` : `<label><input type="checkbox" data-g="${j}" ${marcado(k, g) ? 'checked' : ''}><span>${esc(g.rot)}</span></label>`).join('')}</div>`).join('')}</div>
    <label class="f">Complemento</label><textarea class="i" id="pcomp" rows="3" placeholder="Informações para a programação: serviços com linha viva, manobras, observações etc.">${esc(comp0)}</textarea>
    <div class="row2"><div><label class="f">Encarregado</label><input class="i" id="penc" list="lenc" value="${esc(v.encarregado)}" autocomplete="off"><datalist id="lenc">${((S.raw[o.pref] || {}).encarregados || []).map(n => `<option value="${esc(n)}">`).join('')}</datalist></div><div><label class="f">Telefone do encarregado</label><input class="i" id="ptel" type="tel" inputmode="numeric" value="${esc(v.telefone)}"></div></div>
    <label class="f">Observações</label><input class="i" id="pobs" value="${esc(v.obs)}">
    ${copel ? '' : `<label style="display:flex;gap:10px;align-items:flex-start;margin-top:14px;font-size:13.5px"><input type="checkbox" id="ptermo" style="width:22px;height:22px;flex:none;margin-top:1px"><span>Declaro que todas as informações preenchidas acima são fiéis ao projeto que me foi entregue.</span></label>`}
    <button class="btn pri" id="penv" style="width:100%;margin-top:14px;padding:13px">${copel ? 'Registrar DEC voluntário' : base ? 'Reenviar ao fiscal' : 'Enviar ao fiscal'}</button></div></div>`);
  $('#pfx').onclick = closeLayer;
  // data mínima conforme o tipo (PDE 10 / PLV 5 dias úteis; DEC voluntário de um dia para o outro)
  const minUpd = () => { const t = $('#ptipo').value, m = dataMinimaPde(t, s.pref); $('#pdata').min = m; if (!$('#pdata').value || $('#pdata').value < m) $('#pdata').value = m; $('#pmin').textContent = `${t}: ${prazoTx(t, s.pref)} · a partir de ${dBR(m)}` };
  $('#ptipo').onchange = minUpd; minUpd();
  const lerItens = () => { const it = {}; keys.forEach(k => { const box = $(`.pit[data-k="${CSS.escape(k)}"]`); it[k] = G[k].filter((g, j) => g.fixo || $(`input[data-g="${j}"]`, box).checked).map(g => g.rot) }); return it };
  $('#penv').onclick = async e => {
    const itens = lerItens(), comp = $('#pcomp').value.trim();
    const vazio = keys.filter(k => !itens[k].length);
    if (vazio.length) return toast(`${vazio.map(k => rotuloPoste(o, k)).join(', ')} sem serviço marcado: marque um serviço ou volte e desmarque o poste`, 1);
    const servicos = [servicosDeItens(o, keys, itens), comp].filter(Boolean).join('\n');
    itens._complemento = comp;
    const d = { id: base ? base.id : null, obra: o.id, tipo: $('#ptipo').value, fiscal: copel ? v.fiscal : $('#pfis').value, postes: keys, folhas: folhasTx(o, keys), operacional: $('#pop').value.trim(), tensao: $('#pten').value, local: $('#ploc').value.trim(), data: $('#pdata').value, horaIni: $('#phi').value, horaFim: $('#phf').value,
      pessoas: $('#ppes').value, servicos, itens, encarregado: $('#penc').value.trim(), telefone: $('#ptel').value.replace(/\D/g, ''), obs: $('#pobs').value.trim(), nome: S.nome };
    if (copel) d.numeroPde = $('#pnumc').value.trim();
    const falta = [!d.fiscal && (copel ? 'seu nome na chave de acesso' : 'fiscal'), !d.operacional && 'chave que desliga o trecho', !d.local && 'local dos serviços', !d.data && 'data', !(+d.pessoas > 0) && 'pessoas', !d.servicos && 'serviços', !d.encarregado && (copel ? 'responsável' : 'encarregado'), d.telefone.length < 10 && 'telefone (com DDD)'].filter(Boolean);
    if (falta.length) return toast('Preencha: ' + falta.join(', '), 1);
    if (d.horaFim <= d.horaIni) return toast('O término deve ser depois do início', 1);
    const dm = dataMinimaPde(d.tipo, s.pref);
    if (d.data < dm) return toast(`${d.tipo} precisa de ${prazoTx(d.tipo, s.pref)}: escolha a partir de ${dBR(dm)}`, 1);
    if (!copel && !$('#ptermo').checked) return toast('Marque o termo de compromisso', 1);
    const b = e.currentTarget; b.disabled = true; b.textContent = 'Enviando…';
    try {
      const j = await api(s, 'solicitarPde', { pde: d });
      if (!copel) lsSet('fisc.pdeUlt', { fiscal: d.fiscal, encarregado: d.encarregado, telefone: d.telefone });
      lsSet('fisc.pdeLocal', Object.assign(lsGet('fisc.pdeLocal', {}) || {}, { [o.id]: d.local }));   // o próximo pedido da mesma obra já vem com o endereço
      closeLayer(); toast(copel ? (j.status === 'aprovado' ? `DEC voluntário nº ${d.numeroPde} registrado` : 'DEC voluntário registrado: informe o nº quando criar no sistema') : `${d.tipo} enviado ao fiscal ${d.fiscal}`); await sincronizar(); go('pdes');
    } catch (err) {
      if (err.codigo === 'prazo' && err.dados && err.dados.dataMinima) { $('#pdata').value = err.dados.dataMinima; $('#pdata').min = err.dados.dataMinima }
      toast(err.rede ? 'Sem conexão: o pedido precisa de internet.' : msgServidor(err), 1); b.disabled = false; b.textContent = copel ? 'Registrar DEC voluntário' : base ? 'Reenviar ao fiscal' : 'Enviar ao fiscal'
    }
  };
}
/* --- Campo: meus pedidos --- */
async function vPdesCampo(app) {
  app.innerHTML = `<div class="fhead"><div class="who"><div><b>PDE / PLV</b><div class="small muted">Pedidos enviados ao fiscal</div></div><a class="btn sm ghost" href="#${S.mode === 'gestao' ? 'obras' : 'campo'}" style="text-decoration:none">← Obras</a></div></div><div class="flist" id="plst"><div class="fcard empty">Carregando…</div></div>`;
  const { L, erro } = await listarPdes(); if (S.view !== 'pdes') return;
  const ord = { devolvido: 0, solicitado: 1, aprovado: 2, cancelado: 3 };
  L.sort((a, b) => (ord[a.status] - ord[b.status]) || String(b.data).localeCompare(String(a.data)));
  $('#plst').innerHTML = erro && !L.length ? `<div class="fcard empty">${esc(erro)}</div>` : L.length ? L.map(d => `<div class="fcard"><div class="t"><b>${esc(d.tipo)} · ${esc(d.projeto)}</b>${pdeChip(d)}</div>
     <div class="s">${dBR(d.data)} · ${esc(d.horaIni)}–${esc(d.horaFim)} · ${d.postes.length} poste(s) · fiscal ${esc(d.fiscal)}${d.numeroPde ? `<br><b>Nº do ${esc(d.tipo)}: ${esc(d.numeroPde)}</b>` : ''}${d.status === 'devolvido' ? `<br><b style="color:var(--bad)">Motivo: ${esc(d.motivo)}</b>` : ''}</div>
     ${d.status === 'devolvido' || d.status === 'solicitado' ? `<div style="margin-top:8px;display:flex;gap:8px">${d.status === 'devolvido' ? `<button class="btn sm pri" data-cor="${esc(d.id)}">Corrigir e reenviar</button>` : ''}<button class="btn sm ghost" data-can="${esc(d.id)}">Cancelar pedido</button></div>` : ''}</div>`).join('')
    : `<div class="fcard empty">Nenhum pedido ainda. Abra uma obra e toque em “PDE/PLV”.</div>`;
  $$('[data-cor]', app).forEach(b => b.onclick = () => { const d = L.find(x => x.id === b.dataset.cor); PDE_CORRIGIR = d; go('campo-' + d.obra) });
  $$('[data-can]', app).forEach(b => b.onclick = async () => { if (!b.dataset.conf) { b.dataset.conf = 1; b.textContent = 'Confirmar cancelamento'; return } const d = L.find(x => x.id === b.dataset.can); b.disabled = true; try { await api(sessDe(d.pref), 'cancelarPde', { id: d.id }); toast('Pedido cancelado'); await sincronizar(); vPdesCampo(app) } catch (e) { toast(msgServidor(e), 1); b.disabled = false } });
}
let PDE_CORRIGIR = null;
/* --- Gestão: análise do fiscal --- */
async function vPdes(app) {
  if (S.mode === 'campo' || !souCopel()) return vPdesCampo(app);
  const nomes = S.sess.filter(s => s.papel !== 'empreiteira').map(s => s.responsavel).filter(Boolean);
  app.innerHTML = `<div class="card"><div class="toolbar"><h2 style="margin:0 12px 0 0">PDE / PLV</h2>
    <select class="i" id="pst" style="width:auto"><option value="solicitado">Aguardando análise</option><option value="">Todos</option><option value="aprovado">Aprovados</option><option value="devolvido">Devolvidos</option><option value="cancelado">Cancelados</option></select>
    <label class="small" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="pmeus" ${nomes.length ? 'checked' : 'disabled'}> só os meus${nomes.length ? ` (${esc(nomes[0])})` : ''}</label>
    <input class="i" id="pq" placeholder="Buscar projeto, empreiteira, data…" style="min-width:220px"></div><div id="ptb"><div class="empty">Carregando…</div></div></div>`;
  const { L, erro } = await listarPdes(); if (S.view !== 'pdes') return;
  const draw = () => {
    const st = $('#pst').value, q = ($('#pq').value || '').toLowerCase(), meus = $('#pmeus').checked;
    const V = L.filter(d => (!st || d.status === st) && (!meus || nomes.includes(d.fiscal)) && (!q || [d.projeto, d.empreiteira, d.tipo, d.data, d.encarregado, d.operacional].join(' ').toLowerCase().includes(q)))
      .sort((a, b) => String(a.data + a.horaIni).localeCompare(String(b.data + b.horaIni)));
    $('#ptb').innerHTML = erro && !L.length ? `<div class="empty">${esc(erro)}</div>` : V.length ? `<div style="overflow:auto"><table><thead><tr><th>Data</th><th>Tipo</th><th>Projeto</th><th>Empreiteira</th><th>Postes</th><th>Fiscal</th><th>Situação</th></tr></thead><tbody>${V.map(d => `<tr class="cl" data-pd="${esc(d.id)}">
      <td><b>${dBR(d.data)}</b><div class="small muted">${esc(d.horaIni)}–${esc(d.horaFim)}</div></td><td>${esc(d.tipo)}</td><td>${esc(d.projeto)}<div class="small muted">${esc(d.municipio)}</div></td><td>${esc(d.empreiteira)}<div class="small muted">${esc(d.encarregado)}</div></td>
      <td class="n">${d.postes.length}<div class="small muted">folha ${esc(d.folhas)}</div></td><td>${esc(d.fiscal)}</td><td>${pdeChip(d)}${d.numeroPde ? `<div class="small muted">nº ${esc(d.numeroPde)}</div>` : ''}${esperaTx(d) ? `<div>${esperaTx(d)}</div>` : ''}${d.status === 'aprovado' && d.tipo !== 'DEC Voluntário' && d.data >= hoje() ? `<div class="small muted">confirmar até ${dBR(confirmarAte(d))}</div>` : ''}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="empty">Nenhum pedido${st === 'solicitado' ? ' aguardando análise' : ''}${meus ? ' para você' : ''}.</div>`;
    $$('[data-pd]', app).forEach(r => r.onclick = () => detalhePde(L.find(x => x.id === r.dataset.pd)));
  };
  ['pst', 'pmeus'].forEach(id => $('#' + id).onchange = draw); $('#pq').oninput = draw; draw();
}
function detalhePde(d) {
  const o = getObra(d.obra); const kv = (k, v) => v ? `<b>${k}</b><span>${v}</span>` : '';
  openLayer(`<div class="ov" id="pdov"><div class="box" style="max-width:1100px;width:96vw;padding:0;overflow:hidden"><div style="display:grid;grid-template-columns:minmax(0,1.4fr) minmax(320px,1fr);min-height:70vh">
    <div style="position:relative;background:#eef1f5">${o ? '<div id="vw" data-h="min(80vh,760px)"></div>' : '<div class="empty">Obra não está mais ativa: planta indisponível.</div>'}</div>
    <div style="padding:18px;overflow:auto;max-height:86vh"><div style="display:flex;justify-content:space-between;align-items:center"><h2 style="margin:0">${esc(d.tipo)} · ${esc(d.projeto)}</h2><button class="btn sm ghost" id="pdx">Fechar</button></div>
     <div style="margin:6px 0 10px">${pdeChip(d)}</div>
     <div style="margin:-4px 0 8px">${esperaTx(d)}</div>
     <div class="kv">${kv('Data', `${dBR(d.data)} · ${esc(d.horaIni)} às ${esc(d.horaFim)}`)}${d.status === 'aprovado' && d.tipo !== 'DEC Voluntário' ? kv('Confirmação', `programação confirma até <b>${dBR(confirmarAte(d))}</b>`) : ''}${kv('Empreiteira', esc(d.empreiteira))}${kv('Local', esc(d.local))}${kv('Município', esc(d.municipio))}${kv('PEP', esc(d.pep))}
      ${kv('Postes', `${d.postes.length} · ${esc(o ? d.postes.map(k => rotuloPoste(o, k).replace(/^Poste /, '')).join(', ') : d.postes.join(', '))}`)}${kv('Folha', esc(d.folhas))}${kv('Chave', esc((d.tensao ? d.tensao + ' · ' : '') + (d.operacional || '')) + (o && o.chave && o.chave.chave && norm(o.chave.chave).replace(/\s/g, '') !== norm(d.operacional || '').replace(/\s/g, '') ? ` <span class="small" style="color:#92400e">(a rede sugere ${esc(o.chave.chave)})</span>` : ''))}${d.complexo === 'sim' ? kv('Complexo', 'sim') : ''}
      ${kv('Pessoas', esc(d.pessoas))}${kv('Encarregado', `${esc(d.encarregado)} · <a href="tel:${esc(d.telefone)}">${esc(d.telefone)}</a>`)}${kv('Fiscal', esc(d.fiscal))}${kv('Solicitado', `${dtBR(d.solicitadoEm)} por ${esc(d.solicitadoPor)}`)}
      ${kv('Observações', esc(d.obs))}${d.analisadoEm ? kv('Análise', `${dtBR(d.analisadoEm)} · ${esc(d.analisadoPor)}`) : ''}${d.motivo ? kv('Motivo', esc(d.motivo)) : ''}</div>
     <label class="f">Serviços a serem executados</label>${d.itens && Object.keys(d.itens).some(k => k[0] !== '_') ? `<div class="small" style="background:#f4f6f9;border-radius:8px;padding:8px">${d.postes.map(k => `<div style="margin:2px 0"><b>${esc(o ? rotuloPoste(o, k) : k)}</b>: ${esc((d.itens[k] || []).join('; '))}</div>`).join('')}${d.itens._complemento ? `<div style="margin-top:6px;white-space:pre-wrap"><b>Complemento</b>: ${esc(d.itens._complemento)}</div>` : ''}</div>`
       : `<div class="small" style="white-space:pre-wrap;background:#f4f6f9;border-radius:8px;padding:8px">${esc(d.servicos)}</div>`}
     ${d.status === 'aprovado' ? `<button class="btn sm ghost" id="pcopy" style="width:100%;margin-top:12px">📋 Preencher no sistema (campo a campo)</button>` : ''}
     ${d.status === 'devolvido' ? `<div class="small" style="background:#fdf0ee;border-radius:10px;padding:10px;margin-top:12px">Devolvido à empreiteira. Aguardando a correção: quando ela reenviar, o pedido volta para aprovação.</div>` : ''}
     ${d.status === 'solicitado' ? `<div style="background:#f4f6f9;border-radius:10px;padding:10px;margin-top:12px">
       <button class="btn sm ghost" id="pcopy" style="width:100%;margin-bottom:8px">📋 Preencher no sistema (campo a campo)</button>
       <label class="f" style="margin-top:0">Nº do ${esc(d.tipo)} criado no sistema *</label><input class="i" id="pnum" placeholder="obrigatório: o encarregado usa para ligar na central">
       ${d.tipo === 'PDE' ? `<label class="small" style="display:flex;gap:8px;align-items:center;margin-top:8px"><input type="checkbox" id="pcpx"> Desligamento complexo (pede ${prazos(d.pref).prazoComplexo} dias úteis)</label><div id="pcpxn"></div>` : ''}
       <button class="btn pri" id="papr" style="width:100%;margin-top:10px">✔️ Aprovar</button>
       <label class="f">Ou devolver para correção</label><input class="i" id="pmot" placeholder="motivo (ex.: data fora do prazo)">
       <button class="btn sm" id="pdev" style="margin-top:8px;background:var(--bad);color:#fff">Devolver à empreiteira</button></div>` : ''}
    </div></div></div></div>`);
  $('#pdx').onclick = closeLayer; $('#pdov').onclick = e => { if (e.target.id === 'pdov') closeLayer() };
  if (o) { FOLHA = folhaDe(o, d.postes[0]); const sel = new Set(d.postes); VIEWER = montarPlanta(o, { decorar: L => L.map(m => Object.assign({}, m, { cls: (m.cls || '') + (sel.has(m.key) ? ' pdesel' : ' dim') })), onMarker: () => { } }) }
  const s = sessDe(d.pref);
  const acao = async (b, req) => { b.disabled = true; try { await api(s, 'analisarPde', Object.assign({ id: d.id }, req)); closeLayer(); toast(req.decisao === 'aprovar' ? 'Pedido aprovado' : 'Pedido devolvido à empreiteira'); await sincronizar(); vPdes($('#app')) } catch (e) { toast(msgServidor(e), 1); b.disabled = false } };
  $('#pcopy') && ($('#pcopy').onclick = () => telaPdeSistema(d));
  // complexo: 15 dias úteis contados do pedido; fora disso, oferece devolver já pedindo a nova data
  const minCpx = () => somarUteis(diaLocal(d.solicitadoEm) || hoje(), prazos(d.pref).prazoComplexo, prazos(d.pref).feriadosExtras);
  const devNova = m => `<div class="note" style="margin-top:8px;background:#fee2e2;border-color:#fecaca;color:#991b1b">Complexo pede a data a partir de <b>${dBR(m)}</b>; o pedido é para ${dBR(d.data)}.<button class="btn sm" id="pdevn" style="margin-top:8px;width:100%;background:var(--bad);color:#fff">Devolver pedindo nova data a partir de ${dBR(m)}</button></div>`;
  const ligarDevNova = m => $('#pdevn') && ($('#pdevn').onclick = e => acao(e.currentTarget, { decisao: 'devolver', motivo: `Desligamento complexo: precisa de ${prazos(d.pref).prazoComplexo} dias úteis. Escolha uma data a partir de ${dBR(m)}.` }));
  $('#pcpx') && ($('#pcpx').onchange = e => { const m = minCpx(); $('#pcpxn').innerHTML = e.target.checked && d.data < m ? devNova(m) : ''; $('#papr').disabled = e.target.checked && d.data < m; ligarDevNova(m) });
  $('#papr') && ($('#papr').onclick = e => { const n = $('#pnum').value.trim(); if (!n) { $('#pnum').focus(); return toast('Informe o nº do ' + d.tipo + ': o encarregado precisa dele para ligar na central', 1) } acao(e.currentTarget, { decisao: 'aprovar', numeroPde: n, complexo: !!($('#pcpx') && $('#pcpx').checked) }) });
  $('#pdev') && ($('#pdev').onclick = e => { const m = $('#pmot').value.trim(); if (!m) return toast('Informe o motivo', 1); acao(e.currentTarget, { decisao: 'devolver', motivo: m }) });
}

/* ================= refazer as imagens da planta a partir do PDF guardado ================= */
async function refazerPlanta(o, btn) {
  const t0 = btn.textContent; btn.disabled = true;
  try {
    btn.textContent = 'Baixando o PDF…'; const s = sessObra(o);
    const j = await api(s, 'pdfObra', { id: o.id });
    btn.textContent = 'Gerando as imagens…';
    const lib = await pdfLib(); const doc = await lib.getDocument(Object.assign({ data: b64Bytes(j.b64) }, PDF_OPTS)).promise;
    const n = Math.min(doc.numPages, o.folhas.length); const folhas = [];
    for (let i = 1; i <= n; i++) {
      const page = await doc.getPage(i); const v1 = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: Math.min(3, 2600 / Math.max(v1.width, v1.height)) });
      const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
      const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', .86));
      folhas.push({ i: i - 1, b64: await blobB64(blob), w: cv.width, h: cv.height }); cv.width = cv.height = 1;
    }
    btn.textContent = 'Enviando…';
    await api(s, 'atualizarPlantas', { id: o.id, folhas });
    toast(`Imagem da planta refeita (${n} folha${n > 1 ? 's' : ''})${o.folhas.length > n ? ' · as folhas que vieram de outro PDF ficaram como estavam' : ''}`);
    await sincronizar(); VIEWER = null; render();
  } catch (e) { console.error(e); toast(msgServidor(e), 1); btn.disabled = false; btn.textContent = t0 }
}
