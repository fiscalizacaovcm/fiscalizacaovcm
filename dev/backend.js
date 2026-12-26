const CACHE_GS = new Map();
/* AMBIENTE DE DESENVOLVIMENTO · Fiscalização de Obras
 * Roda o servidor de verdade (servidor/Codigo.gs) dentro do navegador, sobre uma planilha e um Drive simulados.
 * Os dados ficam no navegador de quem abre (IndexedDB). "Reiniciar dados" volta para os dados de teste.
 * Nada aqui vai para a homologação nem para a produção. */
(function () {
  'use strict';
  const URL_DEV = 'https://dev.local/exec';
  const te = new TextEncoder(), td = new TextDecoder();
  const b64e = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s) };
  const b64d = s => { const b = atob(String(s || '')); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u };
  const bytes = v => v instanceof Uint8Array ? v : typeof v === 'string' ? te.encode(v) : Array.isArray(v) ? Uint8Array.from(v.map(x => x & 255)) : new Uint8Array(v || []);

  // SHA-256 síncrono (o Apps Script é síncrono)
  function sha256(m) {
    const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
    const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const l = m.length, n = ((l + 9 + 63) >> 6) << 6, p = new Uint8Array(n); p.set(m); p[l] = 0x80;
    const dv = new DataView(p.buffer); dv.setUint32(n - 4, l * 8); dv.setUint32(n - 8, Math.floor(l / 0x20000000));
    const w = new Uint32Array(64), r = (x, k) => (x >>> k) | (x << (32 - k));
    for (let o = 0; o < n; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) w[i] = (w[i - 16] + (r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 7] + (r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10))) >>> 0;
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      [a, b, c, d, e, f, g, h].forEach((v, i) => H[i] = (H[i] + v) >>> 0);
    }
    const out = new Uint8Array(32); H.forEach((v, i) => new DataView(out.buffer).setUint32(i * 4, v)); return out;
  }

  // ---------- planilha e Drive simulados ----------
  let sheets = {}, files = {}, props = {}, fid = 0;
  function mkSheet(name, data) {
    const sh = {
      name, data: data || [],
      getLastRow() { let n = this.data.length; while (n > 0 && this.data[n - 1].every(v => v === '' || v == null)) n--; return n },
      getLastColumn() { return Math.max(0, ...this.data.map(r => { let n = r.length; while (n > 0 && (r[n - 1] === '' || r[n - 1] == null)) n--; return n })) },
      max: Math.max(1000, (data || []).length + 200), getMaxRows() { return this.max }, insertRowsAfter(r, n) { this.max += n }, getMaxColumns() { return Math.max(26, this.getLastColumn()) }, getName() { return this.name },
      ensure(r, c) { while (this.data.length < r) this.data.push([]); for (let i = 0; i < r; i++) while (this.data[i].length < c) this.data[i].push('') },
      getRange(r, c, nr = 1, nc = 1) {
        if (r < 1 || nr < 1 || r + nr - 1 > this.max) throw new Error('As coordenadas do intervalo estão fora das dimensões da página: ' + name + ', linha ' + (r + nr - 1));
        const s = this; return {
          getValues() { window.__LEITURAS = (window.__LEITURAS || 0) + 1; s.ensure(r + nr - 1, c + nc - 1); return s.data.slice(r - 1, r - 1 + nr).map(row => row.slice(c - 1, c - 1 + nc)) },
          setValues(v) { s.ensure(r + nr - 1, c + nc - 1); v.forEach((row, i) => row.forEach((x, j) => s.data[r - 1 + i][c - 1 + j] = x instanceof Date ? x.toISOString() : x)); return this },
          setValue(x) { s.ensure(r, c); s.data[r - 1][c - 1] = x instanceof Date ? x.toISOString() : x; return this },
          setNumberFormat() { return this }, setDataValidation() { return this }, setFontWeight() { return this }, setBackground() { return this }, setFontColor() { return this },
          createTextFinder(t) { return { matchEntireCell() { return this }, findNext() { s.ensure(r + nr - 1, c + nc - 1); for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) if (String(s.data[r - 1 + i][c - 1 + j]) === String(t)) return { getRow: () => r + i }; return null } } }
        }
      },
      deleteRow(r) { this.data.splice(r - 1, 1) }, deleteRows(r, n) { this.data.splice(r - 1, n) },
      appendRow(v) { const n = this.getLastRow(); this.ensure(n + 1, v.length); v.forEach((x, j) => this.data[n][j] = x instanceof Date ? x.toISOString() : x) },
      setFrozenRows() { }
    }; return sh;
  }
  const ss = { getSheetByName: n => sheets[n] || null, insertSheet: n => sheets[n] = mkSheet(n), getSheets: () => Object.values(sheets), deleteSheet: s => delete sheets[s.name], toast() { } };
  const blobDe = id => ({ getBytes: () => Array.from(files[id].b), getDataAsString: () => td.decode(files[id].b), getContentType: () => files[id].t, getName: () => files[id].n });
  function mkFolder(nome) {
    return {
      getId: () => 'F' + nome, setSharing() { }, createFolder: x => mkFolder(x),
      createFile: bl => { const id = 'dev' + (++fid) + '_' + Date.now().toString(36); files[id] = { b: bytes(bl.b), t: bl.t || 'application/octet-stream', n: bl.n || id, pasta: nome }; return { getId: () => id, getName: () => files[id].n, setSharing() { } } },
      getFiles: () => { const L = Object.keys(files).filter(k => files[k].pasta === nome); let i = 0; return { hasNext: () => i < L.length, next: () => { const k = L[i++]; return { getId: () => k, getSize: () => files[k].b.length, getName: () => files[k].n, setTrashed() { } } } } }
    };
  }
  const GS = {
    SpreadsheetApp: { newDataValidation: () => { const b = { requireValueInList() { return b }, setAllowInvalid() { return b }, build() { return {} } }; return b }, getActive: () => ss, flush() { }, getUi: () => ({ alert() { }, prompt: t => ({ getSelectedButton: () => 'OK', getResponseText: () => String(t).startsWith('Sigla') ? 'VCMCEP' : 'CEP' }), Button: { OK: 'OK' }, ButtonSet: { OK_CANCEL: 1, OK: 1 }, createMenu() { return { addItem() { return this }, addSeparator() { return this }, addToUi() { } } } }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = String(v) }, getProperties: () => Object.assign({}, props), setProperties: o => { for (const k in o) props[k] = String(o[k]) }, deleteProperty: k => { delete props[k] } }) },
    LockService: { getScriptLock: () => ({ waitLock() { }, tryLock() { return true }, releaseLock() { } }) },
    DriveApp: {
      getStorageUsed: () => Object.values(files).reduce((a, f) => a + f.b.length, 0) + 1.2e9, getStorageLimit: () => 15 * 1073741824,
      getFileById: id => { if (!files[id]) throw new Error('arquivo não encontrado: ' + id); return { getBlob: () => blobDe(id), getId: () => id, getName: () => files[id].n, setTrashed() { delete files[id] }, setSharing() { } } },
      createFolder: n => mkFolder(n), getFolderById: id => mkFolder(String(id).replace(/^F/, '')), Access: { ANYONE_WITH_LINK: 1 }, Permission: { VIEW: 1 }
    },
    Utilities: {
      base64Encode: b => b64e(bytes(b)), base64EncodeWebSafe: b => b64e(bytes(b)).replace(/\+/g, '-').replace(/\//g, '_'), base64Decode: s => Array.from(b64d(s)),
      computeDigest: (alg, b) => Array.from(new Int8Array(sha256(bytes(b)).buffer)), DigestAlgorithm: { SHA_256: 1, MD5: 2 },
      gzip: b => b, ungzip: b => b,   // sem comprimir de verdade: aqui só importa ir e voltar igual
      getUuid: () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2)),
      newBlob: (b, t, n) => ({ b: bytes(b), t, n, getBytes: () => Array.from(bytes(b)), getDataAsString: () => typeof b === 'string' ? b : td.decode(bytes(b)) }),
      formatDate: (d, tz, f) => { const x = new Date(d.getTime() - 3 * 3600e3); return f === 'yyyy-MM-dd' ? x.toISOString().slice(0, 10) : x.toISOString().slice(0, 19).replace('T', ' ') }
    },
    // links curtos do Google Maps não abrem aqui (a rede do navegador é bloqueada no artefato)
    // o app de Assinaturas, na ligação com o de Obras, também é simulado (dev/assinaturas.json)
    UrlFetchApp: { fetch: (u, op) => ({ getHeaders: () => ({}), getResponseCode: () => 200, getContentText: () => { if (String(u).indexOf('https://dev.local/assinaturas')) return ''; const q = JSON.parse(op.payload), A = ASSIN || {}; return JSON.stringify(q.acao === 'aesPdf' ? A.pdfs && A.pdfs[q.id] ? { ok: true, nome: 'AES.pdf', b64: A.pdfs[q.id] } : { ok: false, erro: 'AES não encontrada' } : { ok: true, aes: A.aes || [], docs: (A.docs || []).filter(d => d.projetos.some(x => (q.projetos || []).includes(x))) }) } }) },
    ContentService: { createTextOutput: s => ({ s, setMimeType() { return this } }), MimeType: { JSON: 1 } },
    Session: { getScriptTimeZone: () => 'America/Sao_Paulo' },
    // cache do Apps Script (some ao recarregar a página, como some em 10 min lá)
    CacheService: { getScriptCache: () => ({ get: k => CACHE_GS.has(k) ? CACHE_GS.get(k) : null, getAll: ks => Object.fromEntries(ks.filter(k => CACHE_GS.has(k)).map(k => [k, CACHE_GS.get(k)])), putAll: m => Object.entries(m).forEach(([k, v]) => CACHE_GS.set(k, v)), put: (k, v) => CACHE_GS.set(k, v), remove: k => CACHE_GS.delete(k) }) },
    console
  };

  // ---------- guarda os dados no navegador (IndexedDB) ----------
  const DB = 'fisc-dev-backend';
  const idb = () => new Promise((ok, ko) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error) });
  async function kv(op, k, v) { const db = await idb(); return new Promise((ok, ko) => { const tx = db.transaction('kv', op === 'get' ? 'readonly' : 'readwrite'); const st = tx.objectStore('kv'); const q = op === 'get' ? st.get(k) : op === 'del' ? st.delete(k) : st.put(v, k); q.onsuccess = () => ok(q.result); q.onerror = () => ko(q.error) }) }
  let salvarT = null;
  function agendarSalvar() {
    clearTimeout(salvarT);
    salvarT = setTimeout(async () => {
      try { await kv('put', 'estado', { sheets: Object.fromEntries(Object.entries(sheets).map(([k, s]) => [k, s.data])), files, props, fid, semente: SEMENTE }) } catch (e) { console.warn('dev: não salvou', e) }
    }, 400);
  }

  let serv = null, SEMENTE = '', ASSIN = null;
  async function iniciar() {
    const src = await (await fetch('./servidor/Codigo.gs.txt', { cache: 'no-store' })).text();
    const seed = await (await fetch('./dev/seed.json', { cache: 'no-store' })).json();
    SEMENTE = seed.versao || ''; try { ASSIN = await (await fetch('./dev/assinaturas.json', { cache: 'no-store' })).json() } catch (e) { }
    let est = null; try { est = await kv('get', 'estado') } catch (e) { }
    if (est && est.semente === SEMENTE) {
      for (const [k, d] of Object.entries(est.sheets)) sheets[k] = mkSheet(k, d);
      files = est.files || {}; props = est.props || {}; fid = est.fid || 0;
      for (const f of Object.values(files)) { delete f.url; if (f.b && !(f.b instanceof Uint8Array)) f.b = bytes(f.b) }   // endereço de imagem de outra sessão não vale mais
      // arquivo da semente que sumiu do estado salvo (rede, plantas): repõe
      for (const [id, f] of Object.entries(seed.files || {})) if (!files[id]) files[id] = { b: b64d(f.b), t: f.t, n: f.n, pasta: f.pasta };
      // aba nova na semente (ex.: bdo de exemplo) que o estado salvo ainda não tem: entra sem apagar o resto
      for (const [k, d] of Object.entries(seed.sheets)) if (!sheets[k]) sheets[k] = mkSheet(k, JSON.parse(JSON.stringify(d)));
      // configuração nova (ex.: a ligação com o app de Assinaturas) entra em quem já tinha dados de teste
      for (const r of (seed.sheets.config || []).slice(1)) if (sheets.config && !sheets.config.data.some(x => x[0] === r[0])) sheets.config.data.push(r.slice());
    } else {   // primeira vez (ou dados de teste novos): carrega a semente
      // os dados de teste andam com o calendário (semanas inteiras, para o dia da semana não mudar)
      const hj = new Date(), base = seed.base ? Math.floor((Date.UTC(hj.getFullYear(), hj.getMonth(), hj.getDate()) - Date.parse(seed.base)) / 6048e5) * 7 : 0;
      const anda = v => typeof v === 'string' && base > 0 ? v.replace(/\b(20\d\d-\d\d-\d\d)(?!\d)/g, d => { const t = Date.parse(d); return isNaN(t) ? d : new Date(t + base * 864e5).toISOString().slice(0, 10) }) : v;
      for (const [k, d] of Object.entries(seed.sheets)) sheets[k] = mkSheet(k, d.map((r, i) => i ? r.map(anda) : r.slice()));
      props = Object.assign({}, seed.props || {}); fid = seed.fid || 0; files = {};
      for (const [id, f] of Object.entries(seed.files || {})) files[id] = { b: b64d(f.b), t: f.t, n: f.n, pasta: f.pasta };
      agendarSalvar();
    }
    const nomes = Object.keys(GS);
    serv = new Function(...nomes, src + '\n;return { doPost: doPost, doGet: doGet };')(...nomes.map(k => GS[k]));
  }
  const pronto = iniciar();
  window.DEV = {
    pronto,
    async reiniciar() { await kv('del', 'estado'); try { localStorage.clear(); sessionStorage.clear() } catch (e) { } try { indexedDB.deleteDatabase('fiscalizacao-desenvolvimento') } catch (e) { } location.hash = ''; location.reload() },
    imgUrl(id) { const f = files[id]; if (!f) return ''; if (!f.url) f.url = URL.createObjectURL(new Blob([f.b], { type: f.t || 'image/jpeg' })); return f.url },
    sheet: n => sheets[n] && sheets[n].data,
    lig: f => f(ASSIN),
    /** chama o servidor como um gestor (para a troca de dados com a ponte) */
    api(acao, corpo) {
      const ch = (sheets.chaves ? sheets.chaves.data.slice(1) : []).find(r => String(r[1]).toLowerCase() === 'gestor' && String(r[4] || 'SIM').toUpperCase() !== 'NÃO');
      if (!ch) throw new Error('nenhuma chave de gestor nos dados de teste');
      const out = JSON.parse(serv.doPost({ postData: { contents: JSON.stringify(Object.assign({}, corpo || {}, { acao, chave: ch[0] })) } }).s);
      agendarSalvar(); return out;
    },
    pedidoPonte() {
      const rede = DEV.api('redePendentes').pendentes || [], chave = DEV.api('chavesPendentes').pendentes || [];
      const O = sheets.obras.data, h = O[0], ic = h.indexOf('chave'), is = h.indexOf('status'), ii = h.indexOf('id');
      const semChave = O.slice(1).filter(r => r[ii] && !String(r[ic] || '').trim() && !['concluida', 'cancelada'].includes(r[is])).map(r => r[ii]);
      return { tipo: 'pedido-ponte-dev', geradoEm: new Date().toISOString(), rede, chave, semChave };
    },
    respostaPonte(js) {
      if (!js || js.tipo !== 'resposta-ponte-dev') throw new Error('este arquivo não é a resposta da ponte (resposta_dev.json)');
      const R = { itens: (js.itens || []).length, rede: 0, chave: 0, erros: [] };
      for (const it of js.itens || []) {
        const r = DEV.api(it.acao, it);
        if (r.ok) { if (it.acao === 'gravarRede') R.rede++; else if (it.acao === 'gravarChave') R.chave++ }
        else R.erros.push(it.acao + ': ' + (r.erro || 'erro'));
      }
      return R;
    },
    /** situação de cada obra ativa em relação à rede Copel (para entender o que a ponte vai fazer) */
    diagnostico() {
      const pend = {}; (DEV.api('redePendentes').pendentes || []).forEach(o => pend[o.id] = o);
      const O = sheets.obras.data, h = O[0], c = k => h.indexOf(k);
      const PREC = ['qr', 'utm', 'coordenada', 'link', 'desenho', 'gps'];
      return O.slice(1).filter(r => r[c('id')] && !['concluida', 'cancelada'].includes(r[c('status')])).map(r => {
        const id = r[c('id')], o = { projeto: r[c('projeto')], id }, org = String(r[c('locOrigem')] || '');
        let rede = null; try { rede = r[c('rede')] ? JSON.parse(r[c('rede')]) : null } catch (e) { }
        let des = null; try { des = r[c('desenho')] ? JSON.parse(r[c('desenho')]) : null } catch (e) { }
        const cods = des ? (des.folhas || []).reduce((n, F) => n + ((F && F.eq) || []).length, 0) : 0;
        const p = pend[id];
        let erroArq = ''; if (rede && rede.id) { try { const j = DEV.api('redeObra', { id }); if (!j.ok) erroArq = j.erro } catch (e) { erroArq = e.message } }
        if (erroArq) o.tx = 'a rede foi gravada, mas não abre: ' + erroArq + ' · use “Reiniciar os dados de teste”', o.falta = true;
        else if (rede && rede.id && !p) o.tx = `rede no mapa ✓ (${rede.n && typeof rede.n === 'object' ? (rede.n.p || 0) + ' postes' : (rede.n || '?') + ' itens'})${r[c('chave')] ? ' · chave ✓' : ' · sem chave'}`, o.ok = true;
        else if (p) o.tx = 'na fila da ponte · ' + (p.link ? 'a ponte vai abrir o link do QR/Maps' : p.lat ? 'ponto ' + (p.origem || org) : p.link ? 'a ponte vai abrir o link do QR/Maps' : cods ? `a ponte vai localizar pelos ${cods} códigos de equipamento do desenho` : '?');
        else o.tx = 'sem localização precisa (' + (org || 'nenhuma') + (PREC.includes(org) ? '' : ') · cole o link do Google Maps em Editar dados > Localização'), o.falta = true;
        return o;
      });
    }
  };

  // ---------- intercepta as chamadas do app para o "Apps Script" ----------
  const fetchOrig = window.fetch.bind(window);
  window.fetch = async function (url, op) {
    if (String(url).startsWith(URL_DEV)) {
      await pronto;
      const corpo = op && op.body ? String(op.body) : '';
      let out;
      try { out = (op && op.method === 'POST') ? serv.doPost({ postData: { contents: corpo } }).s : serv.doGet({ parameter: {} }).s }
      catch (e) { console.error('dev: erro no servidor', e); out = JSON.stringify({ ok: false, erro: 'erro no servidor (dev): ' + e.message }) }
      agendarSalvar();
      await new Promise(r => setTimeout(r, 120));   // um pouco de "rede", para as telas de carregando aparecerem
      return new Response(out, { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return fetchOrig(url, op);
  };
})();
