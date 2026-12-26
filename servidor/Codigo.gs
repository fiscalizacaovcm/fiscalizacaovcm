/**
 * Fiscalização de Obras · servidor da divisão (Apps Script da planilha)
 * ---------------------------------------------------------------------
 * Cole este arquivo inteiro em Extensões > Apps Script da planilha da divisão.
 * Primeira vez: menu Fiscalização > 1. Configurar  e  Implantar > Nova implantação > App da Web
 *   (Executar como: Eu · Quem pode acessar: Qualquer pessoa).
 * Para atualizar o código depois: Implantar > Gerenciar implantações > ✏️ > Versão: Nova versão > Implantar.
 * NUNCA use "Nova implantação" de novo, porque o endereço muda e o app perde a conexão.
 */
const VERSAO_SERVIDOR = '2.0';

const COLS_OBRAS = ['id', 'projeto', 'ose', 'descricao', 'cliente', 'local', 'municipio', 'projetista', 'empreiteira', 'aes', 'us',
  'empenhoEm', 'prazo', 'status', 'lat', 'lon', 'locOrigem', 'plantaId', 'plantaW', 'plantaH', 'pdfId', 'pdfNome',
  'postes', 'criadoPor', 'criadoEm', 'atualizadoEm', 'concluidaEm', 'resumo', 'pep', 'encerramento', 'folhas', 'chave', 'rede', 'desenho', 'projGeo', 'locLink', 'encarregado', 'fiscal'];
const COLS_REGS = ['id', 'obra', 'poste', 'tipo', 'alt', 'obs', 'fotoId', 'lat', 'lon', 'gpsOrigem', 'precisao', 'dataExec',
  'marcadoEm', 'recebidoEm', 'nome', 'empresa', 'x', 'y', 'invalido', 'invalidadoPor', 'alteradoEm', 'folha'];
const COLS_DOCS = ['id', 'obra', 'projeto', 'pep', 'empreiteira', 'tipo', 'nome', 'pdfId', 'hash', 'enviadoPor', 'enviadoEm', 'status',
  'assinadoPor', 'assinadoEm', 'assinaturaChave', 'dispositivo', 'pdfAssinadoId', 'hashAssinado', 'alteradoEm', 'parcial', 'medicao', 'aes'];
const TIPOS_DOC = ['AES', 'BMD parcial', 'BMD final', 'BMD', 'FF', 'Vistoria', 'TCO', 'Outro'];
const COLS_ASS = ['id', 'empresa', 'nome', 'cargo', 'imgId', 'pinHash', 'sal', 'criadoEm', 'criadoPor', 'ativo', 'tentativas', 'ultimoUso', 'aceiteTermo'];
const TERMO_VERSAO = 'termo-v1';
const COLS_PDE = ['id', 'obra', 'projeto', 'pep', 'municipio', 'empreiteira', 'tipo', 'fiscal', 'postes', 'folhas', 'operacional', 'data', 'horaIni', 'horaFim',
  'pessoas', 'servicos', 'encarregado', 'telefone', 'obs', 'status', 'numeroPde', 'motivo', 'solicitadoEm', 'solicitadoPor', 'analisadoEm', 'analisadoPor', 'alteradoEm', 'itens',
  'local', 'tensao', 'complexo'];
const TIPOS_PDE = ['PDE', 'PLV', 'DEC Voluntário'];
/* modificação de projeto em campo: a empreiteira propõe, a Copel (fiscal/gestor) aprova */
const COLS_MOD = ['id', 'obra', 'projeto', 'empreiteira', 'itens', 'justificativa', 'fotos', 'status', 'motivo',
  'propostoEm', 'propostoPor', 'empresa', 'analisadoEm', 'analisadoPor', 'alteradoEm'];
const TIPOS_MOD = ['suprimir', 'deslocar', 'acrescentar', 'alterar'];
/* anexos da obra (licença, autorização de passagem, ART, croqui...): Copel e a empreiteira da obra veem e enviam */
const COLS_ANX = ['id', 'obra', 'projeto', 'empreiteira', 'tipo', 'nome', 'arqId', 'mime', 'tamanho', 'obs', 'enviadoPor', 'empresa', 'enviadoEm', 'removido', 'alteradoEm'];
const TIPOS_ANX = ['Licença ambiental', 'Autorização de passagem', 'Autorização da prefeitura / DER', 'ART', 'Croqui', 'Foto', 'Outro'];
const MAX_ANX = 15 * 1024 * 1024;
/* BDO (Boletim Diário de Obra) puxado do app Diário de Obra (apiexterna.diariodeobra.app, header "token") */
const COLS_BDO = ['id', 'obra', 'projeto', 'obraDO', 'data', 'numero', 'status', 'resumo', 'empreiteira', 'buscadoEm', 'alteradoEm'];
const API_DO = 'https://apiexterna.diariodeobra.app/v1/';
/* ---------- módulos: o app sobe aos poucos. Obras (empenho, painel, mapa) está sempre ligado; os outros o gestor libera
 * na tela Conta, para todas as empreiteiras ou só para algumas. Fica no item "modulos" da aba config:
 * {"campo":"todas","pde":["Serpa"],"medicao":"","mods":""}. ---------- */
const MODULOS = ['campo', 'pde', 'medicao', 'mods'];
const MODULO_ACAO = { registrar: 'campo', solicitarPde: 'pde', proporModificacao: 'mods', assinarDocumento: 'medicao' };
function lerModulos() {
  let m = null; try { m = JSON.parse(lerConfig().modulos || 'null'); } catch (e) { }
  const o = {}; MODULOS.forEach(function (k) { const v = m ? m[k] : 'todas'; o[k] = v === 'todas' ? 'todas' : Array.isArray(v) ? v : ''; });
  return o;
}
function moduloLigado(k, empresa) { const v = lerModulos()[k]; return v === 'todas' || (Array.isArray(v) && v.some(function (e) { return norm(e) === norm(empresa); })); }
/** A empreiteira recebe só a situação dela; a Copel recebe tudo (para a tela que liga e desliga). */
function modulosDe(p) {
  if (p.papel !== 'empreiteira') return lerModulos();
  const o = {}; MODULOS.forEach(function (k) { o[k] = moduloLigado(k, p.empresa) ? 'todas' : ''; }); return o;
}
function salvarModulos(p, req) {
  if (p.papel !== 'gestor') return { ok: false, erro: 'só o gestor libera os módulos' };
  const m = req.modulos || {}, o = {};
  MODULOS.forEach(function (k) { const v = m[k]; o[k] = v === 'todas' ? 'todas' : Array.isArray(v) ? v.map(String).filter(Boolean).slice(0, 60) : ''; if (Array.isArray(o[k]) && !o[k].length) o[k] = ''; });
  salvarConfig('modulos', JSON.stringify(o)); marcarAlteracao();
  return { ok: true, modulos: o };
}

/* ---------- prazos de PDE/PLV (MIT 160806) em dias úteis: sem sábado, domingo e feriados nacionais + PR ---------- */
const PRAZOS_PDE_PADRAO = { prazoPde: 10, prazoPlv: 5, prazoComplexo: 15, confirmarAntes: 3 };
function prazosPde() {
  const c = lerConfig(); const o = {};
  Object.keys(PRAZOS_PDE_PADRAO).forEach(function (k) { const v = parseInt(c[k], 10); o[k] = v >= 0 ? v : PRAZOS_PDE_PADRAO[k]; });
  o.feriadosExtras = String(c.feriadosExtras || '');   // datas aaaa-mm-dd ou dd/mm/aaaa separadas por vírgula (feriado municipal etc.)
  return o;
}
function pascoa(a) {
  const b = a % 19, c = Math.floor(a / 100), d = a % 100, e = Math.floor(c / 4), f = c % 4, g = Math.floor((c + 8) / 25), h = Math.floor((c - g + 1) / 3);
  const i = (19 * b + c - e - h + 15) % 30, k = Math.floor(d / 4), l = d % 4, m = (32 + 2 * f + 2 * k - i - l) % 7, n = Math.floor((b + 11 * i + 22 * m) / 451);
  const mes = Math.floor((i + m - 7 * n + 114) / 31), dia = ((i + m - 7 * n + 114) % 31) + 1;
  return new Date(Date.UTC(a, mes - 1, dia));
}
function isoUTC(d) { return d.toISOString().slice(0, 10); }
/** Feriados nacionais, Sexta-feira Santa, Carnaval e Corpus Christi, e 19/12 (Emancipação do Paraná). */
function feriadosAno(a, extras) {
  const L = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-19', '12-25'].map(function (md) { return a + '-' + md; });
  const p = pascoa(a).getTime(), dd = function (n) { return isoUTC(new Date(p + n * 864e5)); };
  L.push(dd(-48), dd(-47), dd(-2), dd(60));
  String(extras || '').split(/[,;\s]+/).forEach(function (x) {
    const m = x.match(/^(\d{4})-(\d{2})-(\d{2})$/) || x.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (m) L.push(m[1].length === 4 ? m[1] + '-' + m[2] + '-' + m[3] : m[3] + '-' + m[2] + '-' + m[1]);
  });
  return L;
}
function diaUtil(iso, extras) { const d = new Date(iso + 'T12:00:00Z'), w = d.getUTCDay(); return w !== 0 && w !== 6 && feriadosAno(d.getUTCFullYear(), extras).indexOf(iso) < 0; }
/** Soma n dias úteis a uma data (aaaa-mm-dd); n < 0 volta. */
function somarUteis(iso, n, extras) {
  let d = new Date(iso + 'T12:00:00Z'); const passo = n < 0 ? -1 : 1; let falta = Math.abs(n);
  while (falta > 0) { d = new Date(d.getTime() + passo * 864e5); if (diaUtil(isoUTC(d), extras)) falta--; }
  return isoUTC(d);
}
/** Dia daqui de um horário gravado em UTC (pedido feito às 22 h ainda é do mesmo dia). */
function diaLocal(iso) { const t = String(iso || ''); if (!/T/.test(t)) return t.slice(0, 10); const d = new Date(t); return isNaN(d) ? t.slice(0, 10) : Utilities.formatDate(d, Session.getScriptTimeZone() || 'America/Sao_Paulo', 'yyyy-MM-dd'); }
function hojeLocal() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'America/Sao_Paulo', 'yyyy-MM-dd'); }
/** Primeira data permitida para o tipo, contando a partir de uma data-base (aaaa-mm-dd). */
function dataMinimaPde(tipo, base, P) {
  P = P || prazosPde();
  if (tipo === 'DEC Voluntário') return isoUTC(new Date(new Date(base + 'T12:00:00Z').getTime() + 864e5));
  return somarUteis(base, tipo === 'PLV' ? P.prazoPlv : P.prazoPde, P.feriadosExtras);
}
const dBRs = function (iso) { const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : iso; };
const COLS_SIM = ['projeto', 'versao', 'pep_status', 'us_prevista', 'us_mobilizacao', 'us_campo', 'postes', 'atualizadoEm', 'vaos', 'rede'];
const PEP_FINAIS = ['CONC', 'ENCE', 'CANC']; // status PEP que tiram o projeto da fila do simulacao_ps (CANC = cancelado no SAP)
const COLS_AES = ['id', 'aes', 'emitidaEm', 'orgao', 'empreiteiraAes', 'cnpj', 'empreiteira', 'contrato', 'item', 'progOrc', 'pep', 'pepOdd',
  'tipoObra', 'prazo', 'us', 'custo', 'projeto', 'obra', 'pdfId', 'criadoPor', 'criadoEm', 'alteradoEm'];
const ABAS = {
  obras: COLS_OBRAS,
  registros: COLS_REGS,
  chaves: ['chave', 'papel', 'empresa', 'responsavel', 'ativa', 'criadaEm', 'ultimoUso'],
  config: ['item', 'valor'],
  obras_historico: COLS_OBRAS,
  registros_historico: COLS_REGS,
  documentos: COLS_DOCS,
  assinantes: COLS_ASS,
  aes: COLS_AES,
  pde: COLS_PDE,
  simulacao: COLS_SIM,
  modificacoes: COLS_MOD,
  anexos: COLS_ANX,
  bdo: COLS_BDO
};
const COL_DATA = ['empenhoEm', 'prazo', 'dataExec'];
const COL_NUM = ['us', 'lat', 'lon', 'plantaW', 'plantaH', 'precisao', 'x', 'y', 'folha', 'custo'];
/* Papéis da aba "chaves" (lista suspensa). Cada função cai num grupo de permissão:
 *  Copel:       gestor (macro) · supervisor de obras (empenha, gerencia)  -> grupo "gestor"
 *               fiscal (mede)                                              -> grupo "fiscal"
 *  Empreiteira: encarregado (campo) · supervisor (PDE, equipes) · dono     -> grupo "empreiteira"
 *  O valor antigo "empreiteira" continua valendo como supervisor da empreiteira. */
const PAPEIS = ['gestor', 'supervisor de obras', 'fiscal', 'encarregado', 'supervisor empreiteira', 'dono empreiteira'];
const GRUPO_FUNCAO = { gestor: 'gestor', supervisor_obra: 'gestor', fiscal: 'fiscal', encarregado: 'empreiteira', supervisor_emp: 'empreiteira', dono: 'empreiteira' };
/** Função tolerante a digitação. "supervisor" sozinho: com empresa preenchida é da empreiteira, sem empresa é da Copel. */
function normFuncao(v, empresa) {
  const t = String(v || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (t.indexOf('gest') === 0) return 'gestor';
  if (t.indexOf('fisc') === 0) return 'fiscal';
  if (t.indexOf('encarreg') >= 0) return 'encarregado';
  if (t.indexOf('dono') >= 0 || t.indexOf('propriet') >= 0 || t.indexOf('diretor') >= 0) return 'dono';
  if (t.indexOf('supervis') >= 0) {
    if (t.indexOf('obra') >= 0 || t.indexOf('copel') >= 0) return 'supervisor_obra';
    if (t.indexOf('empreit') >= 0) return 'supervisor_emp';
    return String(empresa || '').trim() ? 'supervisor_emp' : 'supervisor_obra';
  }
  return 'supervisor_emp';   // "empreiteira" (valor antigo) e qualquer outro texto
}
/** Grupo de permissão (gestor / fiscal / empreiteira) — é o que as regras do servidor checam. */
function normPapel(v, empresa) { return GRUPO_FUNCAO[normFuncao(v, empresa)]; }
const EDITAVEIS_OBRA = ['ose', 'descricao', 'cliente', 'local', 'municipio', 'projetista', 'empreiteira', 'aes', 'us', 'empenhoEm',
  'prazo', 'lat', 'lon', 'locOrigem', 'postes', 'pep', 'desenho', 'locLink', 'fiscal'];
const TIPOS_EXEC = ['conforme', 'alterado', 'nao', 'novo'];
const TIPOS_FISC = ['aprovado', 'reprovado'];
const TIPOS_FOTO = ['foto', 'cabo', 'cabonao'];   // só foto do poste / cabo lançado no vão (V:a-b): não mudam o status do poste

/* ============================ menu e configuração ============================ */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Fiscalização')
    .addItem('1. Configurar (abas e pastas)', 'configurar')
    .addItem('2. Gerar códigos que faltam', 'gerarCodigos')
    .addItem('Ver endereço das pastas', 'mostrarPastas')
    .addItem('BDO: buscar agora e ligar a busca automática (1 em 1 hora)', 'ligarBdoAutomatico')
    .addItem('BDO: testar o token (mostra o que a API devolve)', 'testarBdoMenu')
    .addToUi();
}

/** Qualquer edição feita à mão na planilha avisa o app que há novidade. */
function onEdit(e) { marcarAlteracao(); }

function configurar() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActive();
  garantirEstrutura();
  ['Página1', 'Sheet1', 'Planilha1'].forEach(function (n) {
    const s = ss.getSheetByName(n);
    if (s && s.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s);
  });
  const cfg = lerConfig();
  if (!cfg.divisao) {
    const r = ui.prompt('Sigla da divisão', 'Ex.: VCMCEP', ui.ButtonSet.OK_CANCEL);
    if (r.getSelectedButton() !== ui.Button.OK) return;
    salvarConfig('divisao', r.getResponseText().trim().toUpperCase());
  }
  if (!lerConfig().prefixo) {
    const r = ui.prompt('Prefixo dos códigos de acesso', 'Três letras que identificam a divisão no código. Ex.: CEP (para VCMCEP)', ui.ButtonSet.OK_CANCEL);
    if (r.getSelectedButton() !== ui.Button.OK) return;
    salvarConfig('prefixo', r.getResponseText().trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4));
  }
  const div = lerConfig().divisao;
  if (!lerConfig().pastaRaiz) {
    const raiz = DriveApp.createFolder('Fiscalização ' + div + ' · arquivos do app');
    raiz.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    salvarConfig('pastaRaiz', raiz.getId());
    salvarConfig('pastaPlantas', raiz.createFolder('plantas').getId());
    salvarConfig('pastaPdfs', raiz.createFolder('pdfs').getId());
    salvarConfig('pastaFotos', raiz.createFolder('fotos').getId());
  }
  const ch = ss.getSheetByName('chaves');
  if (ch.getLastRow() < 2) {
    ch.appendRow(['', 'gestor', 'Copel', 'Gestor ' + div, 'SIM', '', '']);
    ch.appendRow(['', 'fiscal', 'Copel', 'Fiscal ' + div, 'SIM', '', '']);
  }
  gerarCodigos();
  ui.alert('Pronto',
    'Abas e pastas prontas para ' + div + '.\n\n' +
    'Próximos passos:\n' +
    '1) Na aba "chaves", inclua uma linha por empreiteira (papel = empreiteira, empresa = nome) e rode "2. Gerar códigos que faltam".\n' +
    '2) Implantar > Nova implantação > App da Web (Executar como: Eu · Acesso: Qualquer pessoa) — só na primeira vez.\n' +
    '3) Copie o endereço que termina em /exec e cole no config.js do app.',
    ui.ButtonSet.OK);
}

/** Cria as abas que faltam e acrescenta colunas novas no fim do cabeçalho (sem mexer nos dados). */
function garantirEstrutura() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(ABAS).forEach(function (nome) {
    const cab = ABAS[nome];
    let sh = ss.getSheetByName(nome);
    if (!sh) sh = ss.insertSheet(nome);
    const atual = sh.getLastColumn() ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0] : [];
    if (atual.length < cab.length || atual.join('|') !== cab.slice(0, atual.length).join('|') || sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold').setBackground('#101826').setFontColor('#ffffff');
      sh.setFrozenRows(1);
    }
    sh.getRange(1, 1, sh.getMaxRows(), cab.length).setNumberFormat('@');
    if (nome === 'chaves') sh.getRange(2, 2, sh.getMaxRows() - 1, 1).setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(PAPEIS, true).setAllowInvalid(true).build());
  });
  // prazos do PDE/PLV ficam visíveis (e editáveis) na aba config
  const cfg = lerConfig();
  Object.keys(PRAZOS_PDE_PADRAO).forEach(function (k) { if (cfg[k] === undefined) salvarConfig(k, PRAZOS_PDE_PADRAO[k]); });
  if (cfg.feriadosExtras === undefined) salvarConfig('feriadosExtras', '');
  // módulos: planilha que já tem registro de campo ou PDE continua com tudo ligado; planilha nova começa só com Obras
  if (cfg.modulos === undefined) { const usa = ler('registros').length || ler('pde').length; const m = {}; MODULOS.forEach(function (k) { m[k] = usa ? 'todas' : ''; }); salvarConfig('modulos', JSON.stringify(m)); }
  // nº de projeto lido com letra grudada (ex.: 1756608I) volta aos 7 dígitos: senão a ponte não acha na simulação
  ler('obras').forEach(function (o) { const n = numProjeto(o.projeto); if (n !== String(o.projeto || '')) atualizarLinha('obras', o.id, { projeto: n }); });
  // fiscal responsável: obra antiga sem fiscal recebe o fiscal que mais aparece nos PDE/PLV dela
  const fisPde = {}; ler('pde').forEach(function (d) { if (d.obra && d.fiscal) { const m = fisPde[d.obra] = fisPde[d.obra] || {}; m[d.fiscal] = (m[d.fiscal] || 0) + 1; } });
  ler('obras').forEach(function (o) { const m = fisPde[o.id]; if (!String(o.fiscal || '').trim() && m) atualizarLinha('obras', o.id, { fiscal: Object.keys(m).sort(function (a, b) { return m[b] - m[a]; })[0] }); });
  PropertiesService.getScriptProperties().setProperty('estrutura', VERSAO_SERVIDOR);
}
function estruturaEmDia() {
  if (PropertiesService.getScriptProperties().getProperty('estrutura') === VERSAO_SERVIDOR) return;
  comTrava(garantirEstrutura);
}

function gerarCodigos() {
  const sh = SpreadsheetApp.getActive().getSheetByName('chaves');
  if (!sh || sh.getLastRow() < 2) return;
  const pref = lerConfig().prefixo || 'XXX';
  const vals = sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues();
  const usados = {};
  vals.forEach(function (r) { if (r[0]) usados[r[0]] = 1; });
  let n = 0;
  vals.forEach(function (r, i) {
    if (!r[0] && (r[1] || r[2])) {
      let c;
      do { c = pref + '-' + aleatorio(4) + '-' + aleatorio(4); } while (usados[c]);
      usados[c] = 1;
      sh.getRange(i + 2, 1).setValue(c);
      if (!r[1]) sh.getRange(i + 2, 2).setValue('supervisor empreiteira');
      if (!r[4]) sh.getRange(i + 2, 5).setValue('SIM');
      sh.getRange(i + 2, 6).setValue(agoraIso());
      n++;
    }
  });
  marcarAlteracao();
  if (n) SpreadsheetApp.getActive().toast(n + ' código(s) gerado(s).', 'Fiscalização');
}

function mostrarPastas() {
  SpreadsheetApp.getUi().alert('Pasta dos arquivos: https://drive.google.com/drive/folders/' + lerConfig().pastaRaiz);
}

/* ============================ entrada HTTP ============================ */
function doGet(e) {
  var ss = SpreadsheetApp.getActive();
  var obras = ss.getSheetByName('obras');
  return json({
    ok: true, app: 'fiscalizacao', versao: VERSAO_SERVIDOR, divisao: lerConfig().divisao || null,
    planilhaId: ss.getId(), planilhaNome: ss.getName(),
    obras: obras ? Math.max(0, obras.getLastRow() - 1) : 0
  });
}

function doPost(e) {
  let req; limparLeituras();
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json({ ok: false, erro: 'requisição inválida' }); }
  try {
    estruturaEmDia();
    const p = perfil(req.chave);
    if (!p) return json({ ok: false, erro: 'código de acesso inválido ou bloqueado', codigo: 'chave' });
    if (p.papel === 'empreiteira' && MODULO_ACAO[req.acao] && !moduloLigado(MODULO_ACAO[req.acao], p.empresa)) return json({ ok: false, erro: 'esta parte do app ainda não foi liberada para a sua empresa' });
    switch (req.acao) {
      case 'login': marcarUso(p); return json({ ok: true, perfil: publico(p), versao: VERSAO_SERVIDOR, dados: req.comDados ? dadosRapido(p, {}) : undefined });   // login já leva os dados: 1 ida ao servidor a menos
      case 'dados': return json(dadosRapido(p, req));
      case 'empenhar': return json(empenhar(p, req));
      case 'atualizarObra': return json(atualizarObra(p, req));
      case 'concluir': return json(concluir(p, req));
      case 'reabrir': return json(reabrir(p, req));
      case 'historico': return json(historico(p));
      case 'armazenamento': return json(armazenamento(p));
      case 'obraHistorico': return json(obraHistorico(p, req));
      case 'pdfObra': return json(pdfObra(p, req));
      case 'atualizarPlantas': return json(atualizarPlantas(p, req));
      case 'registrar': return json(registrar(p, req));
      case 'fiscalizarLote': return json(fiscalizarLote(p, req));
      case 'adicionarFolhas': return json(adicionarFolhas(p, req));
      case 'invalidar': return json(invalidar(p, req));
      case 'documentos': return json(documentos(p, req));
      case 'enviarDocumento': return json(enviarDocumento(p, req));
      case 'encerramentoDocs': return json(encerramentoDocs(p, req));
      case 'docPdf': return json(docPdf(p, req));
      case 'assinarDocumento': return json(assinarDocumento(p, req));
      case 'removerDocumento': return json(removerDocumento(p, req));
      case 'assinantes': return json(assinantes(p, req));
      case 'registrarAes': return json(registrarAes(p, req));
      case 'solicitarPde': return json(solicitarPde(p, req));
      case 'pdes': return json(pdes(p, req));
      case 'analisarPde': return json(analisarPde(p, req));
      case 'cancelarPde': return json(cancelarPde(p, req));
      case 'removerAes': return json(removerAes(p, req));
      case 'simulacaoPendentes': return json(simulacaoPendentes(p, req));
      case 'chavesPendentes': return json(chavesPendentes(p, req));
      case 'gravarChave': return json(gravarChave(p, req));
      case 'recalcularChave': return json(recalcularChave(p, req));
      case 'localizacao': return json(localizacao(p, req));
      case 'redePendentes': return json(redePendentes(p, req));
      case 'gravarRede': return json(gravarRede(p, req));
      case 'redeObra': return json(redeObra(p, req));
      case 'encaixarProjeto': return json(encaixarProjeto(p, req));
      case 'relerEstruturas': return json(relerEstruturas(p, req));
      case 'areaRede': return json(areaRede(p, req));
      case 'criarEncarregado': return json(criarEncarregado(p, req));
      case 'ativarEncarregado': return json(ativarEncarregado(p, req));
      case 'despacharObra': return json(despacharObra(p, req));
      case 'bdoAtualizar': return json(bdoAtualizar(p, req));
      case 'bdoTeste': return json(bdoTeste(p, req));
      case 'enviarAnexo': return json(enviarAnexo(p, req));
      case 'anexoArq': return json(anexoArq(p, req));
      case 'removerAnexo': return json(removerAnexo(p, req));
      case 'proporModificacao': return json(proporModificacao(p, req));
      case 'analisarModificacao': return json(analisarModificacao(p, req));
      case 'cancelarModificacao': return json(cancelarModificacao(p, req));
      case 'importarSimulacao': return json(importarSimulacao(p, req));
      case 'cadastrarAssinante': return json(cadastrarAssinante(p, req));
      case 'imgAssinante': return json(imgAssinante(p, req));
      case 'revogarAssinante': return json(revogarAssinante(p, req));
      case 'salvarModulos': return json(salvarModulos(p, req));
      case 'imagemPlanta': return json(imagemPlanta(p, req));
      default: return json({ ok: false, erro: 'ação desconhecida' });
    }
  } catch (err) {
    return json({ ok: false, erro: String(err && err.message || err) });
  }
}

/* ============================ leitura ============================ */
/**
 * dados: com "desde" (data/hora da última sincronização do celular), devolve só o que mudou.
 * Se nada mudou desde então, responde na hora sem ler a planilha.
 */
/** Carga completa com cópia pronta no cache do Apps Script: quem entra depois (mesmo perfil, nada mudou na planilha)
 *  não espera a leitura de todas as abas de novo. Qualquer gravação muda o carimbo 'ult' e a cópia deixa de valer. */
function dadosRapido(p, req) {
  if (req.desde) return dados(p, req);
  const ult = PropertiesService.getScriptProperties().getProperty('ult') || '';
  const k = 'd' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,
    [VERSAO_SERVIDOR, ult, p.papel, p.funcao, norm(p.empresa), norm(p.responsavel)].join('|'))).slice(0, 22);
  const c = CacheService.getScriptCache();
  try {
    const n = Number(c.get(k + 'n'));
    if (n > 0) {
      const ks = []; for (let i = 0; i < n; i++) ks.push(k + i);
      const got = c.getAll(ks);
      if (ks.every(function (x) { return got[x] != null; })) {
        const out = JSON.parse(ks.map(function (x) { return got[x]; }).join(''));
        out.agora = agoraIso(); out.doCache = true;
        return out;
      }
    }
  } catch (e) { }
  const out = dados(p, req);
  try {
    const t = JSON.stringify(out), TAM = 95000, n = Math.ceil(t.length / TAM);
    if (out.ok !== false && n <= 80) {
      const m = {}; for (let i = 0; i < n; i++) m[k + i] = t.slice(i * TAM, (i + 1) * TAM);
      m[k + 'n'] = String(n);
      c.putAll(m, 600);
    }
  } catch (e) { }
  return out;
}
function dados(p, req) {
  const agora = agoraIso();
  const ult = PropertiesService.getScriptProperties().getProperty('ult') || '';
  if (req.desde && ult && ult < req.desde) return { ok: true, semMudanca: true, agora: agora };
  let obras = ler('obras');
  if (p.papel === 'empreiteira') obras = obras.filter(function (o) { return norm(o.empreiteira) === norm(p.empresa); });
  // encarregado vê só as obras despachadas para ele (obra ainda sem despacho: a equipe toda vê)
  if (p.funcao === 'encarregado') obras = obras.filter(function (o) { return !String(o.encarregado || '').trim() || norm(o.encarregado) === norm(p.responsavel); });
  const ids = {};
  obras.forEach(function (o) { ids[o.id] = 1; });
  const idsObras = obras.map(function (o) { return o.id; });
  let regs = ler('registros').filter(function (r) { return ids[r.obra]; });
  if (req.desde) {
    const corte = new Date(new Date(req.desde).getTime() - 120000).toISOString(); // 2 min de sobra
    obras = obras.filter(function (o) { return String(o.atualizadoEm || o.criadoEm) >= corte; });
    regs = regs.filter(function (r) { return String(r.alteradoEm || r.recebidoEm) >= corte; });
  }
  const out = {
    ok: true, divisao: lerConfig().divisao, incremental: !!req.desde, agora: agora,
    obras: obras.map(normObra), registros: regs.map(normReg), idsObras: idsObras,
    qtdHistorico: Math.max(0, (aba('obras_historico') ? aba('obras_historico').getLastRow() : 1) - 1)
  };
  if (p.papel !== 'empreiteira') out.empreiteiras = listaEmpreiteiras();
  out.docs = resumoDocs(p);
  out.pde = resumoPde(p);
  out.pdes = pdesRecentes(p);
  out.mods = modsVisiveis(p, idsObras);
  out.anexos = anexosVisiveis(p, idsObras);
  out.bdo = bdoVisiveis(p, idsObras);
  out.perfil = publico(p);
  out.modulos = modulosDe(p);
  if (p.papel === 'empreiteira') out.encarregados = listaEncarregados(p.empresa);
  if (p.funcao === 'dono' || p.funcao === 'supervisor_emp') out.equipe = equipeEmpresa(p.empresa);
  out.sim = lerSimMap();
  out.fiscais = listaFiscais();
  out.prazosPde = prazosPde();
  if (p.papel === 'gestor') out.aes = aesPendentes();
  return out;
}
function normObra(o) {
  try { o.postes = JSON.parse(o.postes || '[]'); } catch (err) { o.postes = []; }
  // postes suprimidos por modificação aprovada saem da contagem (ficam à parte, para a planta mostrar riscado)
  o.suprimidos = o.postes.filter(function (pp) { return pp && pp.sup; });
  o.postes = o.postes.filter(function (pp) { return pp && !pp.sup; });
  try { o.resumo = o.resumo ? JSON.parse(o.resumo) : null; } catch (err) { o.resumo = null; }
  try { o.folhas = o.folhas ? JSON.parse(o.folhas) : []; } catch (err) { o.folhas = []; }
  try { o.chave = o.chave ? JSON.parse(o.chave) : null; } catch (err) { o.chave = null; }
  try { o.rede = o.rede ? JSON.parse(o.rede) : null; } catch (err) { o.rede = null; }
  try { o.projGeo = o.projGeo ? JSON.parse(o.projGeo) : null; } catch (err) { o.projGeo = null; }
  // encaixe automático com poste a mais de 5 km do ponto da obra (ex.: GPS de teste) não vai para o mapa: a ponte refaz
  if (o.projGeo && o.projGeo.postes && !o.projGeo.manual && Number(o.lat) && LOC_PRECISA.indexOf(o.locOrigem) >= 0 &&
      o.projGeo.postes.some(function (q) { return distM(q[1], q[2], Number(o.lat), Number(o.lon)) > 5000; }))
    o.projGeo = { erro: 'o encaixe anterior caiu longe da obra; a ponte refaz na próxima rodada (ou encaixe à mão)' };
  o.temDesenho = !!String(o.desenho || '').length;
  delete o.desenho;   // fica só no servidor (a ponte usa); o app recebe o projeto já no mapa (projGeo)
  return o;
}
function normReg(r) {
  r.alt = r.alt ? String(r.alt).split(' | ') : [];
  r.invalido = r.invalido === 'SIM';
  r.gps = (r.lat !== '' && r.lat != null && r.lon !== '' && r.lon != null) ? { lat: r.lat, lon: r.lon, origem: r.gpsOrigem, precisao: r.precisao } : null;
  return r;
}

/** Empreiteiras ativas da aba "chaves" (papel = empreiteira), para a lista do empenho. */
function listaEmpreiteiras() {
  const sh = aba('chaves');
  if (!sh || sh.getLastRow() < 2) return [];
  const vistos = {};
  sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues().forEach(function (r) {
    const ativa = String(r[4]).toUpperCase();
    if (normPapel(r[1], r[2]) === 'empreiteira' && r[2] && ativa !== 'NÃO' && ativa !== 'NAO') vistos[String(r[2]).trim()] = 1;
  });
  return Object.keys(vistos).sort(function (x, y) { return x.localeCompare(y, 'pt-BR'); });
}

/* ===================== simulacao_ps (US por poste) ===================== */
/** Mapa projeto -> {versao, pep_status, us_prevista, us_mobilizacao, us_campo, postes:{num:us}}. */
function lerSimMap() {
  const map = {};
  ler('simulacao').forEach(function (s) {
    let postes = {};
    try { postes = s.postes ? JSON.parse(s.postes) : {}; } catch (e) { postes = {}; }
    let vaos = []; try { vaos = s.vaos ? JSON.parse(s.vaos) : []; } catch (e) { vaos = []; }
    let rede = null; try { rede = s.rede ? JSON.parse(s.rede) : null; } catch (e) { rede = null; }
    map[String(s.projeto)] = { vaos: vaos, rede: rede,
      versao: s.versao, pep_status: s.pep_status,
      us_prevista: Number(s.us_prevista) || 0, us_mobilizacao: Number(s.us_mobilizacao) || 0,
      us_campo: Number(s.us_campo) || 0, postes: postes, atualizadoEm: s.atualizadoEm
    };
  });
  return map;
}

/** Fila: projetos das obras ativas que ainda precisam de US do Denodo.
 *  Entra ao empenhar; sai quando pep_status é CONC/ENCE. Enquanto ativo, continua
 *  na lista para reimportar (pega modificação de projeto e evolução do status). */
function simulacaoPendentes(p, req) {
  const sim = lerSimMap();
  const pend = {};
  ler('obras').forEach(function (o) {
    if (o.status === 'concluida' || o.status === 'cancelada') return;
    const proj = numProjeto(o.projeto);
    if (!proj) return;
    const s = sim[proj];
    if (s && PEP_FINAIS.indexOf(String(s.pep_status).toUpperCase()) >= 0) return; // finalizado no SAP, não puxa mais
    pend[proj] = { projeto: proj, versao: s ? s.versao : '', temUs: !!s, pep_status: s ? s.pep_status : '' };
  });
  return { ok: true, pendentes: Object.keys(pend).map(function (k) { return pend[k]; }) };
}

/** Recebe do script (ponte Denodo+MIT) a US já calculada de um projeto e grava/atualiza. */
function importarSimulacao(p, req) {
  if (p.papel !== 'gestor') return { ok: false, erro: 'sem permissão para importar simulação' };
  const d = req.dados || req;
  const proj = String(d.projeto || '').trim();
  if (!proj) return { ok: false, erro: 'projeto não informado' };
  const linha = {
    projeto: proj, versao: d.versao || '', pep_status: String(d.pep_status || '').toUpperCase(),
    us_prevista: d.us_prevista != null ? d.us_prevista : '', us_mobilizacao: d.us_mobilizacao != null ? d.us_mobilizacao : '',
    us_campo: d.us_campo != null ? d.us_campo : '', postes: JSON.stringify(d.postes || {}), atualizadoEm: agoraIso(),
    vaos: JSON.stringify(Array.isArray(d.vaos) ? d.vaos : []),   // [[poste_ini, poste_fin, metros, material do cabo]] da simulacao_ps
    rede: JSON.stringify(d.rede || {})                              // km de BT / MT / BT+MT, tensão e tipo de rede
  };
  comTrava(function () {
    const row = buscarLinha('simulacao', proj);
    if (row) {
      const cab = ABAS.simulacao, sh = aba('simulacao');
      cab.forEach(function (k, i) { sh.getRange(row, i + 1).setNumberFormat('@').setValue(linha[k] === undefined ? '' : String(linha[k])); });
    } else anexar('simulacao', linha);
    marcarAlteracao();
  });
  return { ok: true };
}

/* ============================ obras ============================ */
/** Nº do projeto Copel: 7 dígitos. Tira letra ou sujeira que vem grudada da leitura do PDF. */
function numProjeto(x) {
  const t = String(x || '').trim(), m = t.match(/(^|\D)(\d{7})(?!\d)/);
  return m ? m[2] : t;
}
function empenhar(p, req) {
  if (p.papel !== 'gestor') return { ok: false, erro: 'só o gestor pode empenhar obras' };
  const o = req.obra || {};
  if (!o.projeto || !o.empreiteira) return { ok: false, erro: 'projeto e empreiteira são obrigatórios' };
  o.projeto = numProjeto(o.projeto);
  if (!req.planta || !req.planta.b64) return { ok: false, erro: 'planta não enviada' };
  const cfg = lerConfig();
  const id = String(o.projeto).replace(/[^A-Za-z0-9_-]/g, '') + '-' + Date.now().toString(36);
  const fPlanta = DriveApp.getFolderById(cfg.pastaPlantas)
    .createFile(Utilities.newBlob(Utilities.base64Decode(req.planta.b64), 'image/jpeg', id + '_planta.jpg'));
  let pdfId = '', pdfNome = '';
  if (req.pdf && req.pdf.b64) {
    pdfNome = req.pdf.nome || (o.projeto + '.pdf');
    pdfId = DriveApp.getFolderById(cfg.pastaPdfs)
      .createFile(Utilities.newBlob(Utilities.base64Decode(req.pdf.b64), 'application/pdf', id + '_' + pdfNome)).getId();
  }
  const linha = {};
  EDITAVEIS_OBRA.concat(['projeto']).forEach(function (k) { if (o[k] !== undefined) linha[k] = o[k]; });
  linha.id = id;
  linha.status = 'ativa';
  linha.plantaId = fPlanta.getId();
  linha.plantaW = req.planta.w;
  linha.plantaH = req.planta.h;
  linha.pdfId = pdfId;
  linha.pdfNome = pdfNome;
  linha.postes = JSON.stringify(o.postes || []);
  linha.folhas = JSON.stringify(salvarFolhas(req.folhas, id, 2));
  linha.criadoPor = p.responsavel || p.chave;
  linha.criadoEm = agoraIso();
  linha.atualizadoEm = linha.criadoEm;
  comTrava(function () {
    anexar('obras', linha);
    const item = req.aesItem ? ler('aes').filter(function (x) { return x.id === req.aesItem; })[0]
      : ler('aes').filter(function (x) { return !x.obra && numProjeto(x.projeto) === numProjeto(linha.projeto); })[0];
    if (item) vincularAes(item, ler('obras').filter(function (x) { return x.id === id; })[0] || linha);
    marcarAlteracao();
  });
  return { ok: true, id: id };
}

/** Grava as imagens das folhas 2, 3… da planta no Drive. */
function salvarFolhas(lista, id, primeira) {
  if (!lista || !lista.length) return [];
  const pasta = DriveApp.getFolderById(lerConfig().pastaPlantas);
  return lista.map(function (f, i) {
    const arq = pasta.createFile(Utilities.newBlob(Utilities.base64Decode(f.b64), 'image/jpeg', id + '_folha' + (primeira + i) + '.jpg'));
    return { id: arq.getId(), w: f.w, h: f.h };
  });
}

/** Acrescenta folhas (e os postes delas) a uma obra já empenhada. */
function adicionarFolhas(p, req) {
  if (p.papel !== 'gestor') return { ok: false, erro: 'só o gestor pode alterar a obra' };
  const o = ler('obras').filter(function (x) { return x.id === req.id; })[0];
  if (!o) return { ok: false, erro: 'obra não encontrada ou já concluída' };
  if (!req.folhas || !req.folhas.length) return { ok: false, erro: 'nenhuma folha enviada' };
  let folhas = [], postes = [];
  try { folhas = o.folhas ? JSON.parse(o.folhas) : []; } catch (err) { }
  try { postes = JSON.parse(o.postes || '[]'); } catch (err) { }
  const base = folhas.length + 1;  // índice (0 = folha 1) da primeira folha nova
  const novas = salvarFolhas(req.folhas, o.id, base + 1);
  const usados = {}; postes.forEach(function (x) { usados[x.n] = 1; });
  let incluidos = 0;
  (req.postes || []).forEach(function (x) {
    if (usados[x.n]) return;
    usados[x.n] = 1; incluidos++;
    postes.push({ n: x.n, x: x.x, y: x.y, nota: x.nota || '', acao: x.acao || '', estruturas: x.estruturas || [], f: base + (Number(x.f) || 0) });
  });
  let ok = false;
  comTrava(function () {
    const campos = { folhas: JSON.stringify(folhas.concat(novas)), postes: JSON.stringify(postes), atualizadoEm: agoraIso() };
    if (req.desenho && req.desenho.length) {   // desenho das folhas novas, para o mapa
      let des = { folhas: [] }; try { des = o.desenho ? JSON.parse(o.desenho) : des; } catch (e) { }
      des.folhas = (des.folhas || []).concat(req.desenho); campos.desenho = JSON.stringify(des); campos.projGeo = '';
    }
    ok = atualizarLinha('obras', o.id, campos);
    marcarAlteracao();
  });
  return ok ? { ok: true, folhas: novas.length, postes: incluidos } : { ok: false, erro: 'não foi possível gravar' };
}

function atualizarObra(p, req) {
  if (p.papel !== 'gestor') return { ok: false, erro: 'só o gestor pode alterar a obra' };
  if (req.campos && req.campos.status === 'concluida') return concluir(p, req);
  const campos = {};
  EDITAVEIS_OBRA.forEach(function (k) {
    if (req.campos && req.campos[k] !== undefined) campos[k] = k === 'postes' ? JSON.stringify(req.campos[k]) : req.campos[k];
  });
  campos.atualizadoEm = agoraIso();
  if (req.limparChave) campos.chave = '';   // localização mudou: a ponte recalcula a chave
  if (campos.desenho !== undefined) campos.projGeo = '';   // desenho novo: a ponte refaz o projeto no mapa
  let ok = false;
  comTrava(function () { ok = atualizarLinha('obras', req.id, campos); marcarAlteracao(); });
  return ok ? { ok: true } : { ok: false, erro: 'obra não encontrada' };
}

/** Conclui a obra: move a obra e todos os registros dela para as abas de histórico. */
function concluir(p, req) {
  if (p.papel !== 'gestor') return { ok: false, erro: 'só o gestor pode encerrar a obra' };
  let res = { ok: false, erro: 'obra não encontrada' };
  comTrava(function () { if (encerrarObra(req.id, 'manual · ' + (p.responsavel || p.papel))) res = { ok: true }; });
  return res;
}
/** Move a obra e seus registros para o histórico (chamar dentro de comTrava). */
function encerrarObra(id, motivo) {
  const row = buscarLinha('obras', id);
  if (!row) return false;
  const o = linhaObj('obras', row);
  const regs = ler('registros').filter(function (r) { return r.obra === id; });
  const agora = agoraIso();
  o.status = 'concluida';
  o.concluidaEm = agora;
  o.atualizadoEm = agora;
  o.encerramento = motivo || '';
  o.resumo = JSON.stringify(resumoObra(o, regs));
  anexar('obras_historico', o);
  moverLinhas('registros', 'registros_historico', id, null);
  aba('obras').deleteRow(row);
  marcarAlteracao();
  return true;
}

/** Reabre uma obra concluída: volta do histórico para as abas ativas. */
function reabrir(p, req) {
  if (p.papel !== 'gestor') return { ok: false, erro: 'só o gestor pode reabrir a obra' };
  let res = { ok: false, erro: 'obra não encontrada no histórico' };
  comTrava(function () {
    const row = buscarLinha('obras_historico', req.id);
    if (!row) return;
    const o = linhaObj('obras_historico', row);
    const agora = agoraIso();
    o.status = 'ativa';
    o.concluidaEm = '';
    o.resumo = '';
    o.encerramento = '';
    o.atualizadoEm = agora;
    anexar('obras', o);
    moverLinhas('registros_historico', 'registros', req.id, agora);
    aba('obras_historico').deleteRow(row);
    marcarAlteracao();
    res = { ok: true };
  });
  return res;
}

function historico(p) {
  let L = ler('obras_historico');
  if (p.papel === 'empreiteira') L = L.filter(function (o) { return norm(o.empreiteira) === norm(p.empresa); });
  return {
    ok: true, obras: L.map(function (o) {
      let resumo = null; try { resumo = o.resumo ? JSON.parse(o.resumo) : null; } catch (err) { }
      return { id: o.id, projeto: o.projeto, descricao: o.descricao, cliente: o.cliente, municipio: o.municipio, empreiteira: o.empreiteira,
        us: o.us, aes: o.aes, pep: o.pep, empenhoEm: o.empenhoEm, prazo: o.prazo, concluidaEm: o.concluidaEm, encerramento: o.encerramento, resumo: resumo };
    })
  };
}

function obraHistorico(p, req) {
  const o = ler('obras_historico').filter(function (x) { return x.id === req.id; })[0];
  if (!o) return { ok: false, erro: 'obra não encontrada no histórico' };
  if (p.papel === 'empreiteira' && norm(o.empreiteira) !== norm(p.empresa)) return { ok: false, erro: 'esta obra não é da sua empresa' };
  const regs = ler('registros_historico').filter(function (r) { return r.obra === req.id; });
  return { ok: true, obra: normObra(o), registros: regs.map(normReg) };
}

/**
 * Situação por poste: última execução válida e última fiscalização válida.
 * A aprovação do fiscal só vale se for posterior à última execução do poste.
 */
function situacaoPostes(o, regs) {
  let postes = [];
  try { postes = typeof o.postes === 'string' ? JSON.parse(o.postes || '[]') : (o.postes || []); } catch (err) { }
  postes = postes.filter(function (pp) { return pp && !pp.sup; });   // suprimido por modificação aprovada não conta
  const quando = function (r) { return String(r.marcadoEm || r.recebidoEm); };
  const ex = {}, fi = {};
  regs.filter(function (r) { return r.invalido !== 'SIM' && r.invalido !== true && TIPOS_FOTO.indexOf(r.tipo) < 0; })
    .sort(function (a, b) { return quando(a).localeCompare(quando(b)); })
    .forEach(function (r) {
      const k = r.tipo === 'novo' ? 'N:' + r.id : r.poste;
      if (TIPOS_FISC.indexOf(r.tipo) >= 0) fi[k] = { t: r.tipo, em: quando(r) };
      else ex[k] = { t: r.tipo, em: quando(r) };
    });
  const chaves = postes.map(function (pp) { return 'P' + pp.n; }).concat(Object.keys(ex).filter(function (k) { return k.indexOf('N:') === 0; }));
  let ok = 0, alt = 0, bad = 0, fis = 0, rep = 0, fisPrev = 0;
  chaves.forEach(function (k) {
    const e = ex[k], f = fi[k];
    if (e && e.t === 'conforme') ok++; else if (e && e.t === 'alterado') alt++; else if (e && e.t === 'nao') bad++;
    const valida = f && e && f.em >= e.em;
    if (valida && f.t === 'aprovado') { fis++; if (k.indexOf('P') === 0) fisPrev++; }
    if (valida && f.t === 'reprovado') rep++;
  });
  return { postes: postes, chaves: chaves, ok: ok, alt: alt, bad: bad, fis: fis, fisPrev: fisPrev, rep: rep };
}
function resumoObra(o, regs) {
  const s = situacaoPostes(o, regs);
  const tot = s.postes.length, exec = s.ok + s.alt;
  const us = Number(o.us) || 0;
  return { tot: tot, ok: s.ok, alt: s.alt, bad: s.bad, exec: exec, novos: s.chaves.length - tot, fiscalizados: s.fisPrev, reprovados: s.rep,
    registros: regs.length, usExec: tot ? Math.round(us * exec / tot) : 0, usMedida: tot ? Math.round(us * s.fisPrev / tot) : 0 };
}
/** Todos os postes (previstos e não previstos) aprovados pelo fiscal? */
function obraFiscalizada(o, regs) {
  const s = situacaoPostes(o, regs);
  return s.chaves.length > 0 && s.fis === s.chaves.length;
}

/* ============================ registros ============================ */
function registrar(p, req) {
  const r = req.registro || {};
  // codigo 'recusado' = recusa definitiva: o celular descarta. Qualquer outro erro (servidor ocupado, cota, falha do Google) ele guarda e reenvia.
  const recusa = function (msg) { return { ok: false, erro: msg, codigo: 'recusado' }; };
  if (!r.id || !r.obra || !r.tipo) return recusa('registro incompleto');
  if (TIPOS_EXEC.indexOf(r.tipo) < 0 && TIPOS_FISC.indexOf(r.tipo) < 0 && TIPOS_FOTO.indexOf(r.tipo) < 0) return recusa('tipo inválido');
  if (TIPOS_FISC.indexOf(r.tipo) >= 0 && p.papel === 'empreiteira') return recusa('só a fiscalização pode aprovar ou reprovar postes');
  const obra = ler('obras').filter(function (o) { return o.id === r.obra; })[0];
  if (!obra) return recusa('obra não encontrada ou já concluída');
  if (p.papel === 'empreiteira' && norm(obra.empreiteira) !== norm(p.empresa)) return recusa('esta obra não é da sua empresa');
  if (p.funcao === 'encarregado' && String(obra.encarregado || '').trim() && norm(obra.encarregado) !== norm(p.responsavel)) return recusa('esta obra foi despachada para outro encarregado');
  // idempotente: o celular pode reenviar o mesmo registro quando o sinal volta
  if (buscarLinha('registros', r.id)) return { ok: true, id: r.id, repetido: true };
  // poste já aprovado pelo fiscal fica travado para a empreiteira: um novo registro derrubaria a aprovação (e a medição).
  // Para refazer, o fiscal reprova o poste.
  if (p.papel === 'empreiteira' && r.poste && r.tipo !== 'novo' && TIPOS_EXEC.indexOf(r.tipo) >= 0) {
    const ap = aprovacaoPoste(ler('registros').filter(function (x) { return x.obra === r.obra && x.poste === r.poste; }));
    if (ap && String(r.marcadoEm || agoraIso()) > ap) return recusa('o poste ' + String(r.poste).replace(/^P/, '') + ' já foi aprovado pelo fiscal; para refazer, o fiscal precisa reprovar');
  }
  let fotoId = '';
  if (req.foto && req.foto.b64) {
    const nome = obra.projeto + '_' + String(r.poste || 'novo').replace(/[^A-Za-z0-9]/g, '') + '_' + r.id + '.jpg';
    fotoId = DriveApp.getFolderById(lerConfig().pastaFotos)
      .createFile(Utilities.newBlob(Utilities.base64Decode(req.foto.b64), 'image/jpeg', nome)).getId();
  }
  const g = r.gps || {};
  const agora = agoraIso();
  const linha = {
    id: r.id, obra: r.obra, poste: r.poste || '', tipo: r.tipo, alt: (r.alt || []).join(' | '), obs: r.obs || '',
    fotoId: fotoId, lat: g.lat != null ? g.lat : '', lon: g.lon != null ? g.lon : '', gpsOrigem: g.origem || '',
    precisao: g.precisao != null ? g.precisao : '', dataExec: r.dataExec || '', marcadoEm: r.marcadoEm || '',
    recebidoEm: agora, nome: r.nome || p.responsavel || '', empresa: p.papel === 'empreiteira' ? p.empresa : (r.empresa || p.empresa),
    x: r.x != null ? r.x : '', y: r.y != null ? r.y : '', invalido: '', invalidadoPor: '', alteradoEm: agora,
    folha: r.folha != null ? r.folha : ''
  };
  let fiscalizada = false;
  comTrava(function () {
    if (!buscarLinha('registros', r.id)) { anexar('registros', linha); marcarAlteracao(); }
    // última aprovação: a obra fica "aguardando FF" (o encerramento é quando o fiscal envia a FF)
    if (r.tipo === 'aprovado') {
      const regsObra = ler('registros').filter(function (x) { return x.obra === r.obra; });
      fiscalizada = obraFiscalizada(obra, regsObra);
    }
  });
  return { ok: true, id: r.id, fotoId: fotoId, fiscalizada: fiscalizada };
}

/** Data da aprovação que vale hoje para o poste (aprovação posterior à última execução), ou '' se não estiver aprovado. */
function aprovacaoPoste(regsPoste) {
  const quando = function (r) { return String(r.marcadoEm || r.recebidoEm); };
  let e = null, f = null;
  regsPoste.filter(function (r) { return r.invalido !== 'SIM' && r.invalido !== true && TIPOS_FOTO.indexOf(r.tipo) < 0; })
    .sort(function (a, b) { return quando(a).localeCompare(quando(b)); })
    .forEach(function (r) { if (TIPOS_FISC.indexOf(r.tipo) >= 0) f = r; else e = r; });
  return f && e && f.tipo === 'aprovado' && quando(f) >= quando(e) ? quando(f) : '';
}

/** Fiscal aprova/reprova vários postes de uma vez (botão "Aprovar todos os executados"). */
function fiscalizarLote(p, req) {
  if (p.papel === 'empreiteira') return { ok: false, erro: 'só a fiscalização pode aprovar ou reprovar postes' };
  const L = (req.registros || []).filter(function (r) { return r && r.id && r.obra && TIPOS_FISC.indexOf(r.tipo) >= 0; });
  if (!L.length) return { ok: false, erro: 'nada para registrar' };
  const idObra = L[0].obra;
  const obra = ler('obras').filter(function (o) { return o.id === idObra; })[0];
  if (!obra) return { ok: false, erro: 'obra não encontrada ou já concluída' };
  const agora = agoraIso();
  let fiscalizada = false, gravados = 0;
  comTrava(function () {
    L.forEach(function (r) {
      if (r.obra !== idObra || buscarLinha('registros', r.id)) return;
      anexar('registros', {
        id: r.id, obra: r.obra, poste: r.poste || '', tipo: r.tipo, alt: (r.alt || []).join(' | '), obs: r.obs || '', fotoId: '',
        lat: '', lon: '', gpsOrigem: '', precisao: '', dataExec: r.dataExec || '', marcadoEm: r.marcadoEm || agora, recebidoEm: agora,
        nome: r.nome || p.responsavel || '', empresa: r.empresa || p.empresa, x: '', y: '', invalido: '', invalidadoPor: '', alteradoEm: agora, folha: ''
      });
      gravados++;
    });
    if (gravados) marcarAlteracao();
    const regsObra = ler('registros').filter(function (x) { return x.obra === idObra; });
    fiscalizada = obraFiscalizada(obra, regsObra);
  });
  return { ok: true, gravados: gravados, fiscalizada: fiscalizada };
}

function invalidar(p, req) {
  if (p.papel === 'empreiteira') return { ok: false, erro: 'só a fiscalização pode desconsiderar registros' };
  let ok = false;
  comTrava(function () {
    const agora = agoraIso();
    ok = atualizarLinha('registros', req.id, { invalido: req.invalido ? 'SIM' : '', invalidadoPor: req.invalido ? (p.responsavel || p.papel) + ' · ' + agora : '', alteradoEm: agora });
    marcarAlteracao();
  });
  return ok ? { ok: true } : { ok: false, erro: 'registro não encontrado' };
}

/* ============================ planilha ============================ */
function aba(nome) { return SpreadsheetApp.getActive().getSheetByName(nome); }

function converter(k, v, tz) {
  if (v instanceof Date) v = COL_DATA.indexOf(k) >= 0 ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : v.toISOString();
  if (COL_NUM.indexOf(k) >= 0 && v !== '' && v !== null) { const n = Number(String(v).replace(',', '.')); v = isNaN(n) ? '' : n; }
  return v;
}

/* Leitura com memória dentro da mesma requisição: cada aba é lida da planilha uma vez só (antes, por exemplo,
   cada anexo/BDO/modificação relia a aba de obras inteira). Qualquer gravação ou trava limpa a memória. */
let LEITURAS = {};
function limparLeituras() { LEITURAS = {}; }
function ler(nome) {
  const cab = ABAS[nome];
  let vals = LEITURAS[nome];
  if (!vals) {
    const sh = aba(nome);
    vals = !sh || sh.getLastRow() < 2 ? [] : sh.getRange(2, 1, sh.getLastRow() - 1, cab.length).getValues();
    LEITURAS[nome] = vals;
  }
  const tz = Session.getScriptTimeZone();
  return vals.filter(function (r) { return r[0] !== ''; }).map(function (r) {
    const o = {};
    cab.forEach(function (k, i) { o[k] = converter(k, r[i], tz); });
    return o;
  });
}

function linhaObj(nome, row) {
  const cab = ABAS[nome];
  const r = aba(nome).getRange(row, 1, 1, cab.length).getValues()[0];
  const o = {}; const tz = Session.getScriptTimeZone();
  cab.forEach(function (k, i) { o[k] = r[i] instanceof Date ? converter(k, r[i], tz) : r[i]; });
  return o;
}

function anexar(nome, obj) {
  limparLeituras();
  const cab = ABAS[nome];
  const sh = aba(nome);
  const linha = cab.map(function (k) { return obj[k] === undefined || obj[k] === null ? '' : String(obj[k]); });
  const rg = sh.getRange(sh.getLastRow() + 1, 1, 1, cab.length);
  rg.setNumberFormat('@');
  rg.setValues([linha]);
}

/** Move todas as linhas de uma obra entre abas de registros (opcionalmente marcando alteradoEm). */
function moverLinhas(de, para, obraId, alteradoEm) {
  limparLeituras();
  const shDe = aba(de), shPara = aba(para);
  if (!shDe || shDe.getLastRow() < 2) return 0;
  const cab = ABAS[de];
  const cObra = cab.indexOf('obra'), cAlt = cab.indexOf('alteradoEm');
  const vals = shDe.getRange(2, 1, shDe.getLastRow() - 1, cab.length).getValues();
  const linhas = [], rows = [];
  vals.forEach(function (r, i) {
    if (r[cObra] === obraId) {
      const c = r.map(function (v) { return v instanceof Date ? v.toISOString() : String(v); });
      if (alteradoEm) c[cAlt] = alteradoEm;
      linhas.push(c); rows.push(i + 2);
    }
  });
  if (!linhas.length) return 0;
  const rg = shPara.getRange(shPara.getLastRow() + 1, 1, linhas.length, cab.length);
  rg.setNumberFormat('@');
  rg.setValues(linhas);
  // apaga de baixo para cima, em blocos contínuos
  rows.sort(function (a, b) { return b - a; });
  let i = 0;
  while (i < rows.length) {
    let j = i;
    while (j + 1 < rows.length && rows[j + 1] === rows[j] - 1) j++;
    shDe.deleteRows(rows[j], j - i + 1);
    i = j + 1;
  }
  return linhas.length;
}

function buscarLinha(nome, id) {
  const sh = aba(nome);
  if (!sh || sh.getLastRow() < 2) return 0;
  const f = sh.getRange(2, 1, sh.getLastRow() - 1, 1).createTextFinder(String(id)).matchEntireCell(true).findNext();
  return f ? f.getRow() : 0;
}

function atualizarLinha(nome, id, campos) {
  limparLeituras();
  const row = buscarLinha(nome, id);
  if (!row) return false;
  const cab = ABAS[nome];
  const rg = aba(nome).getRange(row, 1, 1, cab.length);
  // lê a linha uma vez e grava tudo de uma vez (antes era 1 chamada por campo)
  const tz = Session.getScriptTimeZone();
  const vals = rg.getValues()[0].map(function (v, i) { return v instanceof Date ? String(converter(cab[i], v, tz)) : String(v); });
  let mudou = false;
  Object.keys(campos).forEach(function (k) {
    const c = cab.indexOf(k);
    if (c >= 0) { vals[c] = campos[k] === null || campos[k] === undefined ? '' : String(campos[k]); mudou = true; }
  });
  if (mudou) { rg.setNumberFormat('@'); rg.setValues([vals]); }
  return true;
}

function lerConfig() {
  const sh = aba('config');
  const o = {};
  if (!sh || sh.getLastRow() < 2) return o;
  sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(function (r) { if (r[0]) o[r[0]] = String(r[1]); });
  return o;
}

function salvarConfig(item, valor) {
  const sh = aba('config');
  const n = sh.getLastRow();
  if (n >= 2) {
    const v = sh.getRange(2, 1, n - 1, 1).getValues();
    for (let i = 0; i < v.length; i++) if (v[i][0] === item) { sh.getRange(i + 2, 2).setValue(valor); return; }
  }
  sh.appendRow([item, valor]);
}

/** Marca a hora da última alteração: o app usa isso para não reler a planilha à toa. */
function marcarAlteracao() {
  try { PropertiesService.getScriptProperties().setProperty('ult', agoraIso()); } catch (err) { }
}

/* ============================ acesso ============================ */
function perfil(chave) {
  if (!chave) return null;
  const sh = aba('chaves');
  if (!sh || sh.getLastRow() < 2) return null;
  const f = sh.getRange(2, 1, sh.getLastRow() - 1, 1).createTextFinder(String(chave).trim().toUpperCase()).matchEntireCell(true).findNext();
  if (!f) return null;
  const r = sh.getRange(f.getRow(), 1, 1, 5).getValues()[0];
  if (String(r[4]).toUpperCase() === 'NÃO' || String(r[4]).toUpperCase() === 'NAO') return null;
  const funcao = normFuncao(r[1], r[2]);
  return { chave: r[0], papel: GRUPO_FUNCAO[funcao], funcao: funcao, empresa: String(r[2] || ''), responsavel: String(r[3] || ''), linha: f.getRow() };
}

function publico(p) {
  return { papel: p.papel, funcao: p.funcao || normFuncao(p.papel, p.empresa), empresa: p.empresa, responsavel: p.responsavel, divisao: lerConfig().divisao };
}

function marcarUso(p) {
  try { aba('chaves').getRange(p.linha, 7).setValue(agoraIso()); } catch (err) { }
}

/* ============================ utilitários ============================ */
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function agoraIso() { return new Date().toISOString(); }
function norm(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toUpperCase(); }
function aleatorio(n) {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < n; i++) s += A.charAt(Math.floor(Math.random() * A.length));
  return s;
}
function comTrava(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  limparLeituras();   // dentro da trava, lê o que está gravado agora
  try { fn(); } finally { limparLeituras(); lock.releaseLock(); }
}

/* ============================ documentos para assinatura (BMD, FF, vistoria) ============================ */
/** Pasta dos documentos: privada (não é compartilhada por link); só sai pelo app, com código de acesso. */
function pastaDocs() {
  const cfg = lerConfig();
  if (cfg.pastaDocs) { try { return DriveApp.getFolderById(cfg.pastaDocs); } catch (e) { } }
  const f = DriveApp.createFolder('Fiscalização ' + (cfg.divisao || '') + ' · documentos assinados');
  salvarConfig('pastaDocs', f.getId());
  return f;
}
function sha256(bytes) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}
function docsVisiveis(p) {
  const L = ler('documentos');
  return p.papel === 'empreiteira' ? L.filter(function (d) { return norm(d.empreiteira) === norm(p.empresa); }) : L;
}
function resumoDocs(p) {
  const L = docsVisiveis(p);
  const A = ler('assinantes').filter(function (a) { return a.ativo === 'SIM' && (p.papel !== 'empreiteira' || norm(a.empresa) === norm(p.empresa)); });
  return { pendentes: L.filter(function (d) { return d.status !== 'assinado'; }).length, total: L.length, assinantes: A.length };
}
function docPublico(d) {
  const o = {};
  COLS_DOCS.forEach(function (k) { if (k !== 'assinaturaChave') o[k] = d[k]; });
  o.chaveFinal = d.assinaturaChave ? String(d.assinaturaChave).slice(-4) : '';
  try { o.medicao = d.medicao ? JSON.parse(d.medicao) : null; } catch (e) { o.medicao = null; }
  return o;
}
function documentos(p, req) {
  let L = docsVisiveis(p);
  if (req.obra) {
    const ob = acharObraQualquer(req.obra); const aesObra = ob && ob.aes ? String(ob.aes) : '';
    L = L.filter(function (d) { return d.obra === req.obra || (d.tipo === 'AES' && aesObra && String(d.aes) === aesObra); });
  }
  L.sort(function (a, b) { return String(b.enviadoEm).localeCompare(String(a.enviadoEm)); });
  return { ok: true, documentos: L.map(docPublico) };
}
function acharObraQualquer(id) {
  return ler('obras').filter(function (o) { return o.id === id; })[0] || ler('obras_historico').filter(function (o) { return o.id === id; })[0] || null;
}
function enviarDocumento(p, req) {
  if (p.papel === 'empreiteira') return { ok: false, erro: 'só a Copel envia documentos para assinatura' };
  const o = acharObraQualquer(req.obra);
  if (!o) return { ok: false, erro: 'obra não encontrada' };
  if (!req.pdf || !req.pdf.b64) return { ok: false, erro: 'PDF não enviado' };
  const tipo = TIPOS_DOC.indexOf(req.tipo) >= 0 ? req.tipo : 'Outro';
  const bytes = Utilities.base64Decode(req.pdf.b64);
  const id = 'D' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
  const nome = req.pdf.nome || (tipo + '_' + o.projeto + '.pdf');
  const arq = pastaDocs().createFile(Utilities.newBlob(bytes, 'application/pdf', o.projeto + '_' + tipo + '_' + id + '.pdf'));
  const agora = agoraIso();
  const linha = {
    id: id, obra: o.id, projeto: o.projeto, pep: o.pep || '', empreiteira: o.empreiteira, tipo: tipo, nome: nome, pdfId: arq.getId(),
    hash: sha256(bytes), enviadoPor: p.responsavel || p.papel, enviadoEm: agora, status: 'aguardando', alteradoEm: agora, parcial: '', medicao: ''
  };
  let encerrada = false;
  comTrava(function () {
    if (tipo === 'BMD parcial') {
      linha.parcial = String(ler('documentos').filter(function (d) { return d.obra === o.id && d.tipo === 'BMD parcial'; }).length + 1);
      linha.medicao = req.medicao ? JSON.stringify(req.medicao) : '';
    }
    anexar('documentos', linha);
    // FF emitida: a obra é encerrada e vai para o histórico
    if (tipo === 'FF' && buscarLinha('obras', o.id)) encerrada = encerrarObra(o.id, 'FF enviada · ' + (p.responsavel || p.papel));
    marcarAlteracao();
  });
  return { ok: true, documento: docPublico(linha), encerrada: encerrada };
}
/** Encerramento: BMD final + FF + Vistoria juntos; a obra vai para o histórico. */
function encerramentoDocs(p, req) {
  if (p.papel === 'empreiteira') return { ok: false, erro: 'só a Copel envia documentos para assinatura' };
  const o = ler('obras').filter(function (x) { return x.id === req.obra; })[0];
  if (!o) return { ok: false, erro: 'obra não encontrada ou já encerrada' };
  const D = req.docs || {}; const tipos = [['bmd', 'BMD final'], ['vistoria', 'Vistoria'], ['ff', 'FF']];
  const falta = tipos.filter(function (t) { return !D[t[0]] || !D[t[0]].b64; }).map(function (t) { return t[1]; });
  if (falta.length) return { ok: false, erro: 'faltam: ' + falta.join(', ') };
  const agora = agoraIso(); const pasta = pastaDocs();
  const linhas = tipos.map(function (t, i) {
    const bytes = Utilities.base64Decode(D[t[0]].b64);
    const id = 'D' + Date.now().toString(36) + i + Math.floor(Math.random() * 1e4).toString(36);
    const arq = pasta.createFile(Utilities.newBlob(bytes, 'application/pdf', o.projeto + '_' + t[1].replace(' ', '_') + '_' + id + '.pdf'));
    return { id: id, obra: o.id, projeto: o.projeto, pep: o.pep || '', empreiteira: o.empreiteira, tipo: t[1], nome: D[t[0]].nome || (t[1] + '_' + o.projeto + '.pdf'),
      pdfId: arq.getId(), hash: sha256(bytes), enviadoPor: p.responsavel || p.papel, enviadoEm: agora, status: 'aguardando', alteradoEm: agora, parcial: '', medicao: '', aes: '' };
  });
  let encerrada = false;
  comTrava(function () {
    linhas.forEach(function (l) { anexar('documentos', l); });
    encerrada = encerrarObra(o.id, 'BMD final, FF e vistoria enviados · ' + (p.responsavel || p.papel));
    marcarAlteracao();
  });
  return { ok: true, encerrada: encerrada, documentos: linhas.map(docPublico) };
}
function docPdf(p, req) {
  const d = docsVisiveis(p).filter(function (x) { return x.id === req.id; })[0];
  if (!d) return { ok: false, erro: 'documento não encontrado' };
  const assinado = req.versao === 'assinado';
  if (assinado && !d.pdfAssinadoId) return { ok: false, erro: 'documento ainda não assinado' };
  const blob = DriveApp.getFileById(assinado ? d.pdfAssinadoId : d.pdfId).getBlob();
  return { ok: true, b64: Utilities.base64Encode(blob.getBytes()), nome: (assinado ? 'ASSINADO_' : '') + d.nome, hash: assinado ? d.hashAssinado : d.hash };
}
function assinarDocumento(p, req) {
  if (p.papel !== 'empreiteira') return { ok: false, erro: 'quem assina é a empreiteira' };
  if (p.funcao === 'encarregado') return { ok: false, erro: 'a assinatura é feita pelo supervisor ou pelo dono da empreiteira' };
  const d = docsVisiveis(p).filter(function (x) { return x.id === req.id; })[0];
  if (!d) return { ok: false, erro: 'documento não encontrado' };
  if (d.status === 'assinado') return { ok: true, repetido: true, documento: docPublico(d) };
  if (!req.pdf || !req.pdf.b64) return { ok: false, erro: 'PDF assinado não enviado' };
  const chk = conferirPin(p, req.assinante, req.pin, true);
  if (!chk.ok) return chk;
  const as = chk.assinante;
  // o aparelho calculou o SHA-256 do original que baixou; tem que ser o mesmo gravado no envio
  // (o PDF original fica na pasta privada do script; não é preciso baixá-lo de novo do Drive)
  if (req.hashOriginal !== d.hash) return { ok: false, erro: 'o documento original foi alterado; peça um novo envio' };
  const bytes = Utilities.base64Decode(req.pdf.b64);
  const arq = pastaDocs().createFile(Utilities.newBlob(bytes, 'application/pdf', 'ASSINADO_' + d.projeto + '_' + d.tipo + '_' + d.id + '.pdf'));
  const agora = agoraIso();
  const campos = {
    status: 'assinado', assinadoPor: as.nome + (as.cargo ? ' (' + as.cargo + ')' : '') + ' · ' + p.empresa, assinadoEm: req.assinadoEm || agora, assinaturaChave: p.chave,
    dispositivo: String(req.dispositivo || '').slice(0, 200), pdfAssinadoId: arq.getId(), hashAssinado: sha256(bytes), alteradoEm: agora
  };
  let ok = false;
  comTrava(function () {
    ok = atualizarLinha('documentos', d.id, campos);
    atualizarLinha('assinantes', as.id, { tentativas: '0', ultimoUso: agora });
    marcarAlteracao();
  });
  if (!ok) return { ok: false, erro: 'não foi possível gravar' };
  Object.keys(campos).forEach(function (k) { d[k] = campos[k]; });
  return { ok: true, documento: docPublico(d) };
}
function removerDocumento(p, req) {
  if (p.papel === 'empreiteira') return { ok: false, erro: 'sem permissão' };
  const d = ler('documentos').filter(function (x) { return x.id === req.id; })[0];
  if (!d) return { ok: false, erro: 'documento não encontrado' };
  if (d.status === 'assinado') return { ok: false, erro: 'documento já assinado não pode ser removido' };
  let ok = false;
  comTrava(function () {
    const row = buscarLinha('documentos', d.id);
    if (row) { aba('documentos').deleteRow(row); ok = true; marcarAlteracao(); }
  });
  try { DriveApp.getFileById(d.pdfId).setTrashed(true); } catch (e) { }
  return { ok: ok };
}

/* ---------- assinantes da empreiteira (assinatura desenhada + PIN) ---------- */
function hashPin(pin, sal) { return sha256(Utilities.newBlob(String(sal) + ':' + String(pin)).getBytes()); }
function assPublico(a) { return { id: a.id, empresa: a.empresa, nome: a.nome, cargo: a.cargo, criadoEm: a.criadoEm, ativo: a.ativo, ultimoUso: a.ultimoUso, bloqueado: Number(a.tentativas || 0) >= 5 }; }
function assinantes(p, req) {
  const L = ler('assinantes').filter(function (a) { return a.ativo === 'SIM' && (p.papel !== 'empreiteira' || norm(a.empresa) === norm(p.empresa)); });
  return { ok: true, assinantes: L.map(assPublico) };
}
function cadastrarAssinante(p, req) {
  if (p.papel !== 'empreiteira') return { ok: false, erro: 'o cadastro de assinatura é feito pela empreiteira' };
  if (p.funcao === 'encarregado') return { ok: false, erro: 'o cadastro de assinatura é feito pelo supervisor ou pelo dono da empreiteira' };
  const nome = String(req.nome || '').trim(), pin = String(req.pin || '');
  if (nome.length < 5) return { ok: false, erro: 'informe o nome completo' };
  if (!/^\d{6}$/.test(pin)) return { ok: false, erro: 'o PIN deve ter 6 números' };
  if (!req.img) return { ok: false, erro: 'desenhe a assinatura' };
  if (!req.aceite) return { ok: false, erro: 'é preciso aceitar o termo' };
  const id = 'A' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
  const arq = pastaDocs().createFile(Utilities.newBlob(Utilities.base64Decode(req.img), 'image/png', 'assinatura_' + norm(p.empresa).replace(/\s+/g, '_') + '_' + id + '.png'));
  const sal = Utilities.getUuid();
  const agora = agoraIso();
  const linha = { id: id, empresa: p.empresa, nome: nome, cargo: String(req.cargo || '').trim(), imgId: arq.getId(), pinHash: hashPin(pin, sal), sal: sal,
    criadoEm: agora, criadoPor: 'código final ' + String(p.chave).slice(-4), ativo: 'SIM', tentativas: '0', ultimoUso: '', aceiteTermo: TERMO_VERSAO + ' · ' + agora };
  comTrava(function () { anexar('assinantes', linha); marcarAlteracao(); });
  return { ok: true, assinante: assPublico(linha) };
}
function acharAssinante(p, id) {
  return ler('assinantes').filter(function (a) { return a.id === id && a.ativo === 'SIM' && (p.papel !== 'empreiteira' || norm(a.empresa) === norm(p.empresa)); })[0] || null;
}
function imgAssinante(p, req) {
  const a = acharAssinante(p, req.id);
  if (!a) return { ok: false, erro: 'assinatura não encontrada' };
  return { ok: true, b64: Utilities.base64Encode(DriveApp.getFileById(a.imgId).getBlob().getBytes()) };
}
function revogarAssinante(p, req) {
  if (p.papel === 'fiscal') return { ok: false, erro: 'sem permissão' };
  const a = acharAssinante(p, req.id);
  if (!a) return { ok: false, erro: 'assinatura não encontrada' };
  let ok = false;
  comTrava(function () { ok = atualizarLinha('assinantes', a.id, { ativo: 'NÃO' }); marcarAlteracao(); });
  return { ok: ok };
}
/** Confere o PIN; 5 erros seguidos bloqueiam (a empresa cadastra a assinatura de novo ou o gestor revoga). */
function conferirPin(p, id, pin, adiarUso) {
  const a = acharAssinante(p, id);
  if (!a) return { ok: false, erro: 'assinatura não encontrada: cadastre a assinatura do responsável' };
  const t = Number(a.tentativas || 0);
  if (t >= 5) return { ok: false, erro: 'assinatura bloqueada por 5 PINs errados; cadastre a assinatura de novo' };
  if (hashPin(pin, a.sal) !== a.pinHash) {
    comTrava(function () { atualizarLinha('assinantes', a.id, { tentativas: String(t + 1) }); });
    return { ok: false, erro: 'PIN incorreto (' + (4 - t) + ' tentativa(s) restante(s))' };
  }
  // quem chama com adiarUso grava o "último uso" junto com o documento (uma trava só)
  if (!adiarUso || Number(a.tentativas || 0) > 0) comTrava(function () { atualizarLinha('assinantes', a.id, { tentativas: '0', ultimoUso: agoraIso() }); });
  return { ok: true, assinante: a };
}

/* ============================ AES (autorização para execução) ============================ */
/** Itens de AES ainda sem obra. Item cujo projeto já tem obra (ativa ou no histórico), empenhada antes ou depois
 *  da AES, é vinculado aqui mesmo e sai da lista: não fica "aguardando PDF" uma obra que já existe. */
function aesPendentes() {
  const pend = ler('aes').filter(function (a) { return !a.obra; });
  if (!pend.length) return pend;
  const porProj = {};
  ler('obras_historico').concat(ler('obras')).forEach(function (o) { const n = numProjeto(o.projeto); if (n) porProj[n] = o; });
  const achou = pend.filter(function (a) { return porProj[numProjeto(a.projeto)]; });
  if (achou.length) comTrava(function () {
    achou.forEach(function (a) { vincularAes(a, porProj[numProjeto(a.projeto)]); });
    marcarAlteracao();
  });
  return pend.filter(function (a) { return !porProj[numProjeto(a.projeto)]; });
}
/** Liga o item da AES à obra e completa na obra o que estiver vazio (nº da AES, PEP, prazo). */
function vincularAes(a, ob) {
  const agora = agoraIso();
  atualizarLinha('aes', a.id, { obra: ob.id, alteradoEm: agora });
  const comp = {};
  if (!ob.aes) comp.aes = a.aes;
  if (!ob.pep && a.pep) comp.pep = a.pep;
  if (!ob.prazo && a.prazo) comp.prazo = a.prazo;
  if (Object.keys(comp).length && ler('obras').some(function (o) { return o.id === ob.id; })) { comp.atualizadoEm = agora; atualizarLinha('obras', ob.id, comp); }
}
/** Registra os itens (projetos) de uma AES. Reenviar a mesma AES atualiza os itens, sem duplicar. */
function registrarAes(p, req) {
  if (p.papel !== 'gestor') return { ok: false, erro: 'só o gestor registra AES' };
  const a = req.aes || {};
  if (!a.numero || !a.itens || !a.itens.length) return { ok: false, erro: 'AES sem número ou sem itens' };
  if (!a.empreiteira) return { ok: false, erro: 'informe a empreiteira (como está na aba chaves)' };
  let pdfId = '', bytesAes = null;
  if (req.pdf && req.pdf.b64) {
    bytesAes = Utilities.base64Decode(req.pdf.b64);
    pdfId = DriveApp.getFolderById(lerConfig().pastaPdfs).createFile(Utilities.newBlob(bytesAes, 'application/pdf', 'AES_' + a.numero + '.pdf')).getId();
  }
  const agora = agoraIso();
  const obras = ler('obras').concat(ler('obras_historico'));
  let novos = 0, atualizados = 0, vinculados = 0, docAes = false;
  comTrava(function () {
    a.itens.forEach(function (it) {
      const id = 'AES' + a.numero + '-' + it.item;
      const campos = { aes: a.numero, emitidaEm: a.data || '', orgao: a.orgao || '', empreiteiraAes: a.empreiteiraAes || '', cnpj: a.cnpj || '', empreiteira: a.empreiteira,
        contrato: a.contrato || '', item: it.item, progOrc: it.progOrc || '', pep: it.pep || '', pepOdd: it.pepOdd || '', tipoObra: it.tipoObra || '',
        prazo: it.prazo || '', us: it.us, custo: it.custo, projeto: String(it.projeto || ''), alteradoEm: agora };
      if (pdfId) campos.pdfId = pdfId;
      // obra do mesmo projeto já empenhada antes da AES: vincula e completa o que estiver vazio
      const ob = obras.filter(function (o) { return numProjeto(o.projeto) === numProjeto(it.projeto); })[0];
      const existente = buscarLinha('aes', id);
      if (existente) { atualizarLinha('aes', id, campos); atualizados++; }
      else { campos.id = id; campos.criadoPor = p.responsavel || p.chave; campos.criadoEm = agora; campos.obra = ''; anexar('aes', campos); novos++; }
      if (ob) {
        const lin = ler('aes').filter(function (x) { return x.id === id; })[0];
        if (lin && !lin.obra) { vincularAes(lin, ob); vinculados++; }
      }
    });
    // a empreiteira também assina a AES (um documento por AES; reenviar não duplica)
    if (bytesAes && req.assinar !== false) {
      const ja = ler('documentos').filter(function (d) { return d.tipo === 'AES' && String(d.aes) === String(a.numero) && norm(d.empreiteira) === norm(a.empreiteira); })[0];
      if (!ja) {
        const idd = 'D' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
        const arq = pastaDocs().createFile(Utilities.newBlob(bytesAes, 'application/pdf', 'AES_' + a.numero + '_' + idd + '.pdf'));
        anexar('documentos', { id: idd, obra: '', projeto: a.itens.map(function (it) { return it.projeto; }).join(', '), pep: '', empreiteira: a.empreiteira, tipo: 'AES',
          nome: 'AES_' + a.numero + '.pdf', pdfId: arq.getId(), hash: sha256(bytesAes), enviadoPor: p.responsavel || p.papel, enviadoEm: agora, status: 'aguardando', alteradoEm: agora, parcial: '', medicao: '', aes: a.numero });
        docAes = true;
      }
    }
    marcarAlteracao();
  });
  return { ok: true, novos: novos, atualizados: atualizados, vinculados: vinculados, docAes: docAes };
}
function removerAes(p, req) {
  if (p.papel !== 'gestor') return { ok: false, erro: 'sem permissão' };
  let n = 0;
  comTrava(function () {
    const sh = aba('aes'); const L = ler('aes');
    for (let i = L.length - 1; i >= 0; i--) {
      if (L[i].aes === String(req.aes) && !L[i].obra && (!req.item || String(L[i].item) === String(req.item))) {
        const row = buscarLinha('aes', L[i].id); if (row) { sh.deleteRow(row); n++; }
      }
    }
    if (n) marcarAlteracao();
  });
  return { ok: true, removidos: n };
}

/* ============================ armazenamento (Drive da conta + células da planilha) ============================ */
function armazenamento(p) {
  if (p.papel === 'empreiteira') return { ok: false, erro: 'sem permissão' };
  const ss = SpreadsheetApp.getActive();
  const abas = ss.getSheets().map(function (sh) { return { nome: sh.getName(), linhas: sh.getMaxRows(), colunas: sh.getMaxColumns() }; });
  const celulas = abas.reduce(function (t, a) { return t + a.linhas * a.colunas; }, 0);
  let usado = null, limite = null;
  try { usado = DriveApp.getStorageUsed(); limite = DriveApp.getStorageLimit(); } catch (e) { }
  return { ok: true, drive: { usado: usado, limite: limite }, planilha: { celulas: celulas, limite: 10000000, abas: abas }, em: agoraIso() };
}

/* ============================ PDE / PLV (pedido da empreiteira → análise do fiscal) ============================ */
/** Encarregados cadastrados (aba chaves) de uma empreiteira — para escolher no pedido de PDE. */
function listaEncarregados(empresa) {
  const vistos = {}; const L = [];
  ler('chaves').forEach(function (r) {
    const nome = String(r.responsavel || '').trim(); const at = String(r.ativa).toUpperCase();
    if (normFuncao(r.papel, r.empresa) === 'encarregado' && norm(r.empresa) === norm(empresa) && at !== 'NÃO' && at !== 'NAO' && nome && !vistos[nome]) { vistos[nome] = 1; L.push(nome); }
  });
  return L.sort();
}
/** PDEs que interessam às telas iniciais: pendentes de análise/correção e os de hoje em diante (com folga de 3 dias). */
function pdesRecentes(p) {
  const corte = new Date(Date.now() - 3 * 864e5 - 3 * 36e5).toISOString().slice(0, 10);
  return pdesVisiveis(p).filter(function (d) {
    if (d.status === 'cancelado') return false;
    return d.status === 'solicitado' || d.status === 'devolvido' || String(d.data || '') >= corte;
  }).map(pdePublico);
}
function listaFiscais() {
  const vistos = {}; const L = [];
  ler('chaves').forEach(function (r) {
    const nome = String(r.responsavel || '').trim();
    if (normPapel(r.papel, r.empresa) === 'fiscal' && String(r.ativa).toUpperCase() !== 'NÃO' && String(r.ativa).toUpperCase() !== 'NAO' && nome && !vistos[nome]) { vistos[nome] = 1; L.push(nome); }
  });
  return L.sort();
}
function pdesVisiveis(p) {
  const L = ler('pde');
  return p.papel === 'empreiteira' ? L.filter(function (d) { return norm(d.empreiteira) === norm(p.empresa); }) : L;
}
function resumoPde(p) {
  const L = pdesVisiveis(p);
  return { solicitados: L.filter(function (d) { return d.status === 'solicitado'; }).length, devolvidos: L.filter(function (d) { return d.status === 'devolvido'; }).length, total: L.length };
}
function pdePublico(d) {
  const o = {}; COLS_PDE.forEach(function (k) { o[k] = d[k]; });
  try { o.postes = d.postes ? JSON.parse(d.postes) : []; } catch (e) { o.postes = []; }
  try { o.itens = d.itens ? JSON.parse(d.itens) : {}; } catch (e) { o.itens = {}; }
  return o;
}
function pdes(p, req) {
  let L = pdesVisiveis(p);
  if (req.obra) L = L.filter(function (d) { return d.obra === req.obra; });
  L.sort(function (a, b) { return String(b.solicitadoEm).localeCompare(String(a.solicitadoEm)); });
  return { ok: true, pdes: L.map(pdePublico) };
}
function solicitarPde(p, req) {
  const d = req.pde || {};
  const copel = p.papel !== 'empreiteira';
  // a Copel (fiscalização/manutenção) também pode pedir DEC voluntário; PDE e PLV continuam com a empreiteira
  if (copel && d.tipo !== 'DEC Voluntário') return { ok: false, erro: 'pela Copel só dá para pedir DEC voluntário; PDE e PLV são pedidos pela empreiteira' };
  const o = ler('obras').filter(function (x) { return x.id === d.obra; })[0];
  if (!o) return { ok: false, erro: 'obra não encontrada ou já encerrada' };
  if (!copel && norm(o.empreiteira) !== norm(p.empresa)) return { ok: false, erro: 'esta obra não é da sua empresa' };
  if (copel && !d.fiscal) d.fiscal = p.responsavel || '';
  if (!copel && String(o.fiscal || '').trim()) d.fiscal = o.fiscal;   // obra com fiscal responsável: o pedido vai sempre para ele
  const falta = [];
  if (TIPOS_PDE.indexOf(d.tipo) < 0) falta.push('tipo');
  if (!d.postes || !d.postes.length) falta.push('postes');
  ['fiscal', 'operacional', 'local', 'data', 'horaIni', 'horaFim', 'servicos', 'encarregado', 'telefone'].forEach(function (k) { if (!String(d[k] || '').trim()) falta.push(k === 'operacional' ? 'chave que desliga o trecho' : k); });
  if (!(Number(d.pessoas) > 0)) falta.push('pessoas');
  if (falta.length) return { ok: false, erro: 'preencha: ' + falta.join(', ') };
  if (String(d.horaFim) <= String(d.horaIni)) return { ok: false, erro: 'a hora de término deve ser depois do início' };
  const P = prazosPde(), min = dataMinimaPde(d.tipo, hojeLocal(), P);
  if (String(d.data) < min) return { ok: false, codigo: 'prazo', dataMinima: min, erro: d.tipo + ' precisa de ' + (d.tipo === 'DEC Voluntário' ? '1 dia' : (d.tipo === 'PLV' ? P.prazoPlv : P.prazoPde) + ' dias úteis') + ' de antecedência: escolha a partir de ' + dBRs(min) };
  const agora = agoraIso();
  const campos = {
    obra: o.id, projeto: o.projeto, pep: o.pep || '', municipio: o.municipio || '', empreiteira: o.empreiteira, tipo: d.tipo, fiscal: d.fiscal,
    postes: JSON.stringify(d.postes), folhas: d.folhas || '', operacional: d.operacional, local: String(d.local).trim(), tensao: d.tensao === 'BT' ? 'BT' : 'MT',
    data: d.data, horaIni: d.horaIni, horaFim: d.horaFim,
    pessoas: String(Number(d.pessoas)), servicos: d.servicos, encarregado: d.encarregado, telefone: String(d.telefone).replace(/\D/g, ''), obs: d.obs || '',
    itens: JSON.stringify(d.itens || {}), status: 'solicitado', motivo: '', solicitadoEm: agora, solicitadoPor: d.nome || p.responsavel || p.empresa, alteradoEm: agora
  };
  // DEC voluntário pedido pela própria Copel: se já vier com o nº, nasce aprovado
  const numCopel = copel ? String(d.numeroPde || '').trim() : '';
  if (numCopel) Object.assign(campos, { status: 'aprovado', numeroPde: numCopel, analisadoEm: agora, analisadoPor: p.responsavel || p.papel });
  let id = d.id, ok = false, erro = 'pedido já aprovado não pode ser alterado';
  comTrava(function () {
    const atual = id ? ler('pde').filter(function (x) { return x.id === id; })[0] : null;
    if (atual) {   // correção de um pedido devolvido
      if (atual.status === 'aprovado') return;
      if (!copel && norm(atual.empreiteira) !== norm(p.empresa)) { erro = 'pedido de outra empresa'; return; }
      ok = atualizarLinha('pde', id, campos);
    } else {
      id = 'PDE' + Date.now().toString(36) + Math.floor(Math.random() * 1e3).toString(36);
      campos.id = id; if (!numCopel) { campos.numeroPde = ''; campos.analisadoEm = ''; campos.analisadoPor = ''; }
      campos.complexo = '';
      anexar('pde', campos); ok = true;
    }
    if (ok) marcarAlteracao();
  });
  return ok ? { ok: true, id: id, status: campos.status } : { ok: false, erro: erro };
}
function analisarPde(p, req) {
  if (p.papel === 'empreiteira') return { ok: false, erro: 'quem analisa o pedido é o fiscal' };
  const d = ler('pde').filter(function (x) { return x.id === req.id; })[0];
  if (!d) return { ok: false, erro: 'pedido não encontrado' };
  if (d.status === 'cancelado') return { ok: false, erro: 'pedido cancelado pela empreiteira' };
  if (d.status === 'devolvido') return { ok: false, erro: 'pedido devolvido: aguarde a empreiteira corrigir e reenviar' };
  if (d.status === 'aprovado') return { ok: false, erro: 'pedido já aprovado (nº ' + (d.numeroPde || '-') + ')' };
  const agora = agoraIso(); let campos;
  if (req.decisao === 'aprovar') {
    // o encarregado usa esse número para ligar na central: sem ele o PDE aprovado não serve em campo
    const num = String(req.numeroPde || '').trim();
    if (!num) return { ok: false, erro: 'informe o nº do ' + (d.tipo || 'PDE') + ' criado no sistema' };
    // desligamento complexo (classificado pelo sistema de programação): 15 dias úteis contados do pedido
    const complexo = !!req.complexo && d.tipo === 'PDE';
    if (complexo) {
      const P = prazosPde(), base = diaLocal(d.solicitadoEm) || hojeLocal(), min = somarUteis(base, P.prazoComplexo, P.feriadosExtras);
      if (String(d.data) < min) return { ok: false, codigo: 'prazo', dataMinima: min, erro: 'desligamento complexo precisa de ' + P.prazoComplexo + ' dias úteis: a data teria de ser a partir de ' + dBRs(min) + '. Devolva pedindo nova data.' };
    }
    campos = { status: 'aprovado', numeroPde: num, complexo: complexo ? 'sim' : '', motivo: '', analisadoEm: agora, analisadoPor: p.responsavel || p.papel, alteradoEm: agora };
  }
  else if (req.decisao === 'devolver') {
    if (!String(req.motivo || '').trim()) return { ok: false, erro: 'informe o motivo da devolução' };
    campos = { status: 'devolvido', motivo: String(req.motivo).trim(), analisadoEm: agora, analisadoPor: p.responsavel || p.papel, alteradoEm: agora };
  } else return { ok: false, erro: 'ação inválida' };
  let ok = false;
  comTrava(function () { ok = atualizarLinha('pde', d.id, campos); marcarAlteracao(); });
  return { ok: ok };
}
/* ---------- chave que desliga o trecho (calculada pela ponte na rede Copel, com a topologia do Denodo) ---------- */
// origens de localização boas o bastante para achar o trecho (centro do município não serve)
const LOC_PRECISA = ['qr', 'utm', 'coordenada', 'link', 'gps', 'desenho'];
/** Extrai lat/lon de um link do Google Maps, "geo:" ou "lat, lon". */
function coordsDeTexto(t) {
  t = decodeURIComponent(String(t || '')).replace(/\+/g, ' ');
  const ok = function (a, b) { a = Number(a); b = Number(b); return a < -19 && a > -30 && b < -44 && b > -58 ? { lat: a, lon: b } : null; };
  let m = t.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/); if (m && ok(m[1], m[2])) return ok(m[1], m[2]);
  m = t.match(/[?&](?:q|ll|query|destination)=(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/); if (m && ok(m[1], m[2])) return ok(m[1], m[2]);
  m = t.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/); if (m && ok(m[1], m[2])) return ok(m[1], m[2]);
  m = t.match(/geo:(-?\d+\.\d+),(-?\d+\.\d+)/); if (m && ok(m[1], m[2])) return ok(m[1], m[2]);
  m = t.match(/(-\d{1,2}[.,]\d{3,})\s*[,; ]\s*(-\d{1,2}[.,]\d{3,})/); if (m) return ok(m[1].replace(',', '.'), m[2].replace(',', '.'));
  return null;
}
/** Segue o redirecionamento de links curtos do Google Maps (maps.app.goo.gl, goo.gl/maps). */
function expandirLink(url) {
  let u = String(url || '').trim();
  for (let i = 0; i < 5; i++) {
    if (!/^https:\/\/([a-z0-9-]+\.)*(goo\.gl|google\.[a-z.]+|app\.goo\.gl)\//i.test(u)) break;
    const r = UrlFetchApp.fetch(u, { followRedirects: false, muteHttpExceptions: true });
    const h = r.getHeaders(); const loc = h.Location || h.location;
    if (!loc) break; u = loc;
  }
  return u;
}
/** Rode uma vez no editor depois de colar este código: autoriza o servidor a abrir links curtos do Google Maps. */
/** Rode uma vez depois de colar uma versão nova: o Google pede as permissões que o script usa (internet, gatilhos, Drive). */
function autorizar() { UrlFetchApp.fetch('https://www.google.com', { muteHttpExceptions: true }); ScriptApp.getProjectTriggers(); DriveApp.getRootFolder(); garantirEstrutura(); }
/** Link do Google Maps (curto ou longo) ou "lat, lon" → coordenada. */
function localizacao(p, req) {
  if (p.papel === 'empreiteira') return { ok: false, erro: 'sem permissão' };
  const t = String(req.texto || '').trim();
  let c = coordsDeTexto(t);
  if (!c && /^https?:\/\//i.test(t)) { try { c = coordsDeTexto(expandirLink(t)); } catch (err) { return { ok: false, erro: 'não deu para abrir o link: ' + err.message }; } }
  return c ? { ok: true, lat: +c.lat.toFixed(7), lon: +c.lon.toFixed(7) } : { ok: false, erro: 'não achei coordenada nesse link/texto' };
}
/** Obras ativas com o ponto usado para a rede: localização precisa da obra ou, sem ela, a mediana do GPS dos registros. */
/** O ponto do município (centro da cidade) fica a mais de 30 km do GPS dos registros? Então o GPS não é da obra. */
function gpsLongeDoMunicipio(o, la, lo) {
  const mla = Number(o.lat), mlo = Number(o.lon);
  if (o.locOrigem !== 'municipio' || !mla || !mlo) return false;
  return Math.hypot((la - mla) * 111320, (lo - mlo) * 101000) > 30000;
}
function distM(la1, lo1, la2, lo2) { return Math.hypot((la1 - la2) * 111320, (lo1 - lo2) * 101000); }
function obrasComPonto() {
  const regs = ler('registros');
  const gpsPorObra = {};
  regs.forEach(function (r) { if (r.lat !== '' && r.lon !== '' && r.invalido !== 'SIM') (gpsPorObra[r.obra] = gpsPorObra[r.obra] || []).push([Number(r.lat), Number(r.lon)]); });
  const med = function (a) { a = a.slice().sort(function (x, y) { return x - y; }); return a[Math.floor(a.length / 2)]; };
  const L = [];
  ler('obras').forEach(function (o) {
    if (o.status === 'concluida' || o.status === 'cancelada') return;
    let lat = Number(o.lat), lon = Number(o.lon), origem = o.locOrigem;
    if (LOC_PRECISA.indexOf(origem) < 0 || !lat || !lon) {
      const g = gpsPorObra[o.id];
      if (!g || !g.length) return;
      const la = med(g.map(function (x) { return x[0]; })), lo = med(g.map(function (x) { return x[1]; }));
      if (gpsLongeDoMunicipio(o, la, lo)) return;   // registro feito longe da obra (ex.: teste no escritório): não serve de ponto
      lat = la; lon = lo; origem = 'gps';
    }
    L.push({ o: o, lat: lat, lon: lon, origem: origem });
  });
  return L;
}
/** Para a ponte: obras sem a rede de 1 km (ou com mais de 15 dias, ou ponto mudou mais de 200 m) e obras cujo desenho
 *  ainda não foi encaixado no mapa (ou ganharam postes executados com GPS desde o último encaixe). */
function redePendentes(p, req) {
  if (p.papel !== 'gestor') return { ok: false, erro: 'sem permissão' };
  const lim = new Date(Date.now() - 15 * 864e5).toISOString();
  // GPS do último registro de execução de cada poste numerado
  const gpsPoste = {};
  ler('registros').forEach(function (r) {
    if (r.lat === '' || r.lon === '' || r.invalido === 'SIM' || TIPOS_EXEC.indexOf(r.tipo) < 0 || r.tipo === 'nao') return;
    const m = String(r.poste).match(/^P(\d+)$/); if (!m) return;
    const g = gpsPoste[r.obra] = gpsPoste[r.obra] || {};
    if (!g[m[1]] || String(g[m[1]].em) < String(r.marcadoEm)) g[m[1]] = { em: r.marcadoEm, ll: [Number(r.lat), Number(r.lon)] };
  });
  const comPonto = {}; obrasComPonto().forEach(function (x) { comPonto[x.o.id] = x; });
  const L = [];
  ler('obras').forEach(function (o) {
    if (o.status === 'concluida' || o.status === 'cancelada') return;
    let des = null; try { des = o.desenho ? JSON.parse(o.desenho) : null; } catch (e) { }
    const x = comPonto[o.id];
    const temCod = des && (des.folhas || []).some(function (F) { return F && (F.eq || []).length; });
    const link = (!x || x.origem === 'gps') && String(o.locLink || '').trim();   // link do QR/Google Maps que o servidor não conseguiu abrir: a ponte abre
    if (!x && !temCod && !link) return;   // sem ponto e sem como localizar
    const lat = x ? x.lat : Number(o.lat), lon = x ? x.lon : Number(o.lon);
    let r = null, pg = null; try { r = o.rede ? JSON.parse(o.rede) : null; pg = o.projGeo ? JSON.parse(o.projGeo) : null; } catch (e) { }
    // GPS de poste a mais de 5 km do ponto da obra é registro de teste/escritório: não entra no encaixe do projeto
    const g = {}; Object.keys(gpsPoste[o.id] || {}).forEach(function (n) { const ll = gpsPoste[o.id][n].ll; if (!lat || distM(ll[0], ll[1], lat, lon) <= 5000) g[n] = ll; });
    const longe = r && r.centro && lat ? distM(r.centro[0], r.centro[1], lat, lon) > 200 : !r;
    const gigante = r && r.n && Number(r.n.p) > 25000;   // rede gravada por ponte antiga com busca esticada: refaz só com 1 km
    const redeVelha = !r || !r.id || String(r.em) < lim || longe || (r.v || 1) < 3 || gigante;   // v2: até 1 km de cada poste do projeto · v3: com a rede BT
    // encaixe com poste a mais de 5 km do ponto da obra está errado (ex.: GPS de teste): refaz
    const projLonge = pg && lat && (pg.postes || []).some(function (q) { return q[3] !== 'manual' && distM(q[1], q[2], lat, lon) > 5000; });
    const projVelho = des && (!pg || ((pg.ngps || 0) !== Object.keys(g).length && !pg.manual) || projLonge || (pg.erro && (pg.pv || 1) < 2));   // pv2: projeto de 1 poste vai para o ponto da obra
    if (redeVelha || projVelho) L.push({ id: o.id, projeto: o.projeto, lat: x ? lat : null, lon: x ? lon : null, origem: x ? x.origem : (o.locOrigem || ''), desenho: des, gps: g, link: link || '',
      manual: pg && pg.manual ? pg.postes : null });
  });
  return { ok: true, pendentes: L };
}
function pastaRede() {
  const cfg = lerConfig();
  if (cfg.pastaRede) { try { return DriveApp.getFolderById(cfg.pastaRede); } catch (e) { } }
  const f = DriveApp.createFolder('Fiscalização ' + (cfg.divisao || '') + ' · rede (Denodo)');
  salvarConfig('pastaRede', f.getId());
  return f;
}
/** Grava a rede de 1 km (JSON compacto) num arquivo do Drive da divisão; a obra guarda só o id e o resumo. */
function gravarRede(p, req) {
  if (p.papel !== 'gestor') return { ok: false, erro: 'sem permissão' };
  const r = req.rede || {};
  const o = ler('obras').filter(function (x) { return x.id === req.id; })[0];
  if (!o) return { ok: false, erro: 'obra não encontrada' };
  let ant = null; try { ant = o.rede ? JSON.parse(o.rede) : null; } catch (e) { }
  const arq = pastaRede().createFile(Utilities.newBlob(JSON.stringify(r), 'application/json', 'rede_' + o.projeto + '.json'));
  if (ant && ant.id) { try { DriveApp.getFileById(ant.id).setTrashed(true); } catch (e) { } }
  const meta = { id: arq.getId(), em: agoraIso(), centro: r.centro || null, v: r.b != null ? 3 : r.ancoras != null ? 2 : 1, n: { p: (r.p || []).length, t: (r.t || []).length, b: (r.b || []).length, c: (r.c || []).length, x: (r.x || []).length } };
  const campos = { rede: JSON.stringify(meta) };
  if (req.projGeo) {
    req.projGeo.em = agoraIso();
    // o desenho é o projeto original: reaplica as modificações já aprovadas (suprimido, deslocado, acrescentado)
    let postes = []; try { postes = JSON.parse(o.postes || '[]'); } catch (e) { }
    reaplicarModsGeo(postes, req.projGeo);
    campos.projGeo = JSON.stringify(req.projGeo);
  }
  // obra sem localização boa: a ponte achou pelos códigos de equipamento escritos no desenho
  if (req.ponto && LOC_PRECISA.indexOf(o.locOrigem) < 0) { campos.lat = req.ponto[0]; campos.lon = req.ponto[1]; campos.locOrigem = req.pontoOrigem === 'link' ? 'link' : req.pontoOrigem === 'qr' ? 'qr' : 'desenho'; campos.chave = ''; campos.locLink = ''; }
  let ok = false;
  comTrava(function () { ok = atualizarLinha('obras', req.id, campos); if (ok) marcarAlteracao(); });
  return ok ? { ok: true, meta: meta } : { ok: false, erro: 'obra não encontrada' };
}
/** Devolve ao app (só Copel) a rede de 1 km de uma obra. */
function redeObra(p, req) {
  // empreiteira vê a rede de 1 km só das obras dela (já tem a rede Copel em outras ferramentas)
  const o = obraVisivel(p, req.id);
  let r = null; try { r = o && o.rede ? JSON.parse(o.rede) : null; } catch (e) { }
  if (!r || !r.id) return { ok: false, erro: 'rede ainda não buscada para esta obra' };
  return { ok: true, rede: JSON.parse(DriveApp.getFileById(r.id).getBlob().getDataAsString()), em: r.em };
}
/** Encaixe do projeto no mapa feito à mão no app (2 postes da planta marcados no satélite): vale até alguém refazer.
 *  A ponte não substitui pelo encaixe automático; só refaz a rede de 1 km em volta desses postes. */
function encaixarProjeto(p, req) {
  if (p.papel === 'empreiteira') return { ok: false, erro: 'só a Copel encaixa o projeto no mapa' };
  const o = ler('obras').filter(function (x) { return x.id === req.id; })[0];
  if (!o) return { ok: false, erro: 'obra não encontrada' };
  if (req.desfazer) {
    comTrava(function () { atualizarLinha('obras', o.id, { projGeo: '', atualizadoEm: agoraIso() }); marcarAlteracao(); });
    return { ok: true };
  }
  const L = (req.postes || []).filter(function (q) { return q && q.length >= 3 && isFinite(q[1]) && isFinite(q[2]) && Number(q[1]) < -19 && Number(q[1]) > -30 && Number(q[2]) < -44 && Number(q[2]) > -58; })
    .map(function (q) { return [q[0], +Number(q[1]).toFixed(7), +Number(q[2]).toFixed(7), 'manual']; });
  if (L.length < 2) return { ok: false, erro: 'encaixe sem postes válidos' };
  const pg = { postes: L, vaos: req.vaos || [], metodo: ['manual'], manual: true, residuo: null, ngps: 0, por: p.responsavel || p.papel, em: agoraIso() };
  let postes = []; try { postes = JSON.parse(o.postes || '[]'); } catch (e) { }
  reaplicarModsGeo(postes, pg);
  const campos = { projGeo: JSON.stringify(pg), atualizadoEm: agoraIso() };
  // a rede de 1 km tem de cobrir onde o projeto ficou: se algum poste caiu longe do centro da rede, a ponte refaz
  let r = null; try { r = o.rede ? JSON.parse(o.rede) : null; } catch (e) { }
  if (r && r.centro && L.some(function (q) { return distM(q[1], q[2], r.centro[0], r.centro[1]) > 300; })) { r.em = ''; campos.rede = JSON.stringify(r); }
  // obra sem ponto bom: o centro do projeto encaixado vira o ponto da obra (rede e chave saem daí)
  if (LOC_PRECISA.indexOf(o.locOrigem) < 0 || !Number(o.lat)) {
    campos.lat = +(L.reduce(function (a, q) { return a + q[1]; }, 0) / L.length).toFixed(7);
    campos.lon = +(L.reduce(function (a, q) { return a + q[2]; }, 0) / L.length).toFixed(7);
    campos.locOrigem = 'desenho'; campos.chave = '';
  }
  comTrava(function () { atualizarLinha('obras', o.id, campos); marcarAlteracao(); });
  return { ok: true };
}
/** Estruturas de cada poste lidas de novo do PDF (riscado = retirar, em caixa = instalar, sem marca = existente).
 *  Só troca o que o poste diz que é para fazer: posição, modificações e registros ficam como estão. */
function relerEstruturas(p, req) {
  if (p.papel === 'empreiteira') return { ok: false, erro: 'só a Copel relê o projeto' };
  const o = ler('obras').filter(function (x) { return x.id === req.id; })[0];
  if (!o) return { ok: false, erro: 'obra não encontrada' };
  let postes = []; try { postes = JSON.parse(o.postes || '[]'); } catch (e) { }
  const E = req.est || {}; let n = 0;
  postes.forEach(function (pp) {
    const e = E[(Number(pp.f) || 0) + ':' + pp.n]; if (!e) return;
    pp.estruturas = (e.estruturas || []).slice(0, 30).map(function (x) { const r = { t: String(x.t || '').slice(0, 60), r: !!x.r }; if (x.ex) r.ex = true; return r; });
    pp.acao = String(e.acao || ''); pp.nota = String(e.nota || '').slice(0, 300); n++;
  });
  comTrava(function () { atualizarLinha('obras', o.id, { postes: JSON.stringify(postes), atualizadoEm: agoraIso() }); marcarAlteracao(); });
  return { ok: true, n: n };
}
/** Para a ponte (base semanal da rede): onde estão as obras ativas, para saber quais municípios baixar. */
function areaRede(p, req) {
  if (p.papel !== 'gestor') return { ok: false, erro: 'sem permissão' };
  return { ok: true, obras: obrasComPonto().map(function (x) { return { municipio: x.o.municipio || '', lat: x.lat, lon: x.lon }; })
    .concat(ler('obras').filter(function (o) { return o.status !== 'concluida' && o.status !== 'cancelada' && o.municipio; }).map(function (o) { return { municipio: o.municipio }; })) };
}
/** Para a ponte: obras ativas com localização precisa e sem chave calculada. Sem localização boa, usa o GPS dos registros. */
function chavesPendentes(p, req) {
  if (p.papel !== 'gestor') return { ok: false, erro: 'sem permissão' };
  const regs = ler('registros');
  const gpsPorObra = {};
  regs.forEach(function (r) { if (r.lat !== '' && r.lon !== '' && r.invalido !== 'SIM') (gpsPorObra[r.obra] = gpsPorObra[r.obra] || []).push([Number(r.lat), Number(r.lon)]); });
  const med = function (a) { a = a.slice().sort(function (x, y) { return x - y; }); return a[Math.floor(a.length / 2)]; };
  const L = [];
  ler('obras').forEach(function (o) {
    if (o.status === 'concluida' || o.status === 'cancelada' || String(o.chave || '').trim()) return;
    let lat = Number(o.lat), lon = Number(o.lon), origem = o.locOrigem;
    if (LOC_PRECISA.indexOf(origem) < 0 || !lat || !lon) {
      const g = gpsPorObra[o.id];
      if (!g || !g.length) return;   // sem localização boa: espera o gestor informar ou o primeiro registro com GPS
      if (gpsLongeDoMunicipio(o, med(g.map(function (x) { return x[0]; })), med(g.map(function (x) { return x[1]; })))) return;
      lat = med(g.map(function (x) { return x[0]; })); lon = med(g.map(function (x) { return x[1]; })); origem = 'gps';
    }
    L.push({ id: o.id, projeto: o.projeto, municipio: o.municipio, lat: lat, lon: lon, origem: origem });
  });
  return { ok: true, pendentes: L };
}
function gravarChave(p, req) {
  if (p.papel !== 'gestor') return { ok: false, erro: 'sem permissão' };
  const r = req.resultado || {};
  r.calcEm = agoraIso();
  let ok = false;
  comTrava(function () { ok = atualizarLinha('obras', req.id, { chave: JSON.stringify(r), atualizadoEm: agoraIso() }); if (ok) marcarAlteracao(); });
  return ok ? { ok: true } : { ok: false, erro: 'obra não encontrada' };
}
/** Fiscal/gestor pedem novo cálculo (a ponte refaz na próxima rodada). */
function recalcularChave(p, req) {
  if (p.papel === 'empreiteira') return { ok: false, erro: 'sem permissão' };
  let ok = false;
  comTrava(function () { ok = atualizarLinha('obras', req.id, { chave: '', atualizadoEm: agoraIso() }); if (ok) marcarAlteracao(); });
  return ok ? { ok: true } : { ok: false, erro: 'obra não encontrada' };
}

function cancelarPde(p, req) {
  const d = pdesVisiveis(p).filter(function (x) { return x.id === req.id; })[0];
  if (!d) return { ok: false, erro: 'pedido não encontrado' };
  if (d.status === 'aprovado' && p.papel === 'empreiteira') return { ok: false, erro: 'pedido já aprovado: fale com o fiscal' };
  let ok = false;
  comTrava(function () { ok = atualizarLinha('pde', d.id, { status: 'cancelado', alteradoEm: agoraIso() }); marcarAlteracao(); });
  return { ok: ok };
}

/* ============================ refazer as imagens da planta a partir do PDF guardado ============================ */
function pdfObra(p, req) {
  if (p.papel === 'empreiteira') return { ok: false, erro: 'sem permissão' };
  const o = acharObraQualquer(req.id);
  if (!o || !o.pdfId) return { ok: false, erro: 'o PDF original desta obra não está guardado' };
  return { ok: true, b64: Utilities.base64Encode(DriveApp.getFileById(o.pdfId).getBlob().getBytes()) };
}
function atualizarPlantas(p, req) {
  if (p.papel !== 'gestor') return { ok: false, erro: 'só o gestor pode alterar a obra' };
  const o = ler('obras').filter(function (x) { return x.id === req.id; })[0];
  if (!o) return { ok: false, erro: 'obra não encontrada ou já encerrada' };
  let folhas = []; try { folhas = o.folhas ? JSON.parse(o.folhas) : []; } catch (e) { }
  const pasta = DriveApp.getFolderById(lerConfig().pastaPlantas);
  const campos = {}; const velhos = [];
  (req.folhas || []).forEach(function (f) {
    const i = Number(f.i);
    if (i > folhas.length) return;
    const arq = pasta.createFile(Utilities.newBlob(Utilities.base64Decode(f.b64), 'image/jpeg', o.id + '_folha' + (i + 1) + '_v' + Date.now() + '.jpg'));
    if (i === 0) { velhos.push(o.plantaId); campos.plantaId = arq.getId(); campos.plantaW = f.w; campos.plantaH = f.h; }
    else { velhos.push(folhas[i - 1].id); folhas[i - 1] = { id: arq.getId(), w: f.w, h: f.h }; }
  });
  campos.folhas = JSON.stringify(folhas); campos.atualizadoEm = agoraIso();
  let ok = false;
  comTrava(function () { ok = atualizarLinha('obras', o.id, campos); marcarAlteracao(); });
  velhos.forEach(function (id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { } });
  return { ok: ok };
}

/** Helper interno da limpeza. Apaga as linhas de dados (mantendo o cabeçalho) das
 *  abas e manda os arquivos das pastas do Drive para a LIXEIRA (reversível ~30 dias).
 *  opts.assinantes=true também zera a aba de assinaturas.
 *  opts.manterAssinaturaImg=true preserva, na pastaDocs, os arquivos "assinatura_*". */
/* ===================== equipe da empreiteira: o dono/supervisor cria os encarregados e despacha as obras ===================== */
const podeGerirEquipe = function (p) { return p.funcao === 'dono' || p.funcao === 'supervisor_emp' || p.papel === 'gestor'; };
function equipeEmpresa(empresa) {
  const obras = ler('obras'), n = {};
  obras.forEach(function (o) { if (o.encarregado && norm(o.empreiteira) === norm(empresa)) n[norm(o.encarregado)] = (n[norm(o.encarregado)] || 0) + 1; });
  return ler('chaves').filter(function (r) { return normFuncao(r.papel, r.empresa) === 'encarregado' && norm(r.empresa) === norm(empresa); }).map(function (r) {
    const at = String(r.ativa).toUpperCase();
    return { nome: String(r.responsavel || ''), chave: r.chave, ativo: at !== 'NÃO' && at !== 'NAO', criadaEm: r.criadaEm, ultimoUso: r.ultimoUso, obras: n[norm(r.responsavel)] || 0 };
  });
}
function criarEncarregado(p, req) {
  if (!podeGerirEquipe(p)) return { ok: false, erro: 'só o dono ou o supervisor da empreiteira cria acesso de encarregado' };
  const empresa = p.papel === 'gestor' ? String(req.empresa || '').trim() : p.empresa;
  const nome = String(req.nome || '').trim().replace(/\s+/g, ' ');
  if (!empresa) return { ok: false, erro: 'informe a empreiteira' };
  if (nome.length < 3) return { ok: false, erro: 'escreva o nome do encarregado' };
  let codigo = '';
  comTrava(function () {
    const L = ler('chaves');
    if (L.some(function (r) { return norm(r.responsavel) === norm(nome) && norm(r.empresa) === norm(empresa) && normFuncao(r.papel, r.empresa) === 'encarregado'; })) return;
    const usados = {}; L.forEach(function (r) { usados[r.chave] = 1; });
    const pref = lerConfig().prefixo || 'XXX';
    do { codigo = pref + '-' + aleatorio(4) + '-' + aleatorio(4); } while (usados[codigo]);
    anexar('chaves', { chave: codigo, papel: 'encarregado', empresa: empresa, responsavel: nome, ativa: 'SIM', criadaEm: agoraIso(), ultimoUso: '' });
    marcarAlteracao();
  });
  if (!codigo) return { ok: false, erro: 'já existe um encarregado com esse nome na ' + empresa };
  return { ok: true, chave: codigo, nome: nome };
}
function ativarEncarregado(p, req) {
  if (!podeGerirEquipe(p)) return { ok: false, erro: 'sem permissão' };
  const sh = aba('chaves'); const L = ler('chaves');
  const alvo = String(req.alvo || '').trim();   // o código do encarregado ("chave" é sempre a de quem pede)
  const i = L.findIndex(function (r) { return r.chave === alvo; });
  if (i < 0) return { ok: false, erro: 'acesso não encontrado' };
  const r = L[i];
  if (normFuncao(r.papel, r.empresa) !== 'encarregado' || (p.papel !== 'gestor' && norm(r.empresa) !== norm(p.empresa))) return { ok: false, erro: 'este acesso não é de um encarregado da sua empresa' };
  comTrava(function () { sh.getRange(i + 2, ABAS.chaves.indexOf('ativa') + 1).setValue(req.ativo ? 'SIM' : 'NÃO'); marcarAlteracao(); });
  return { ok: true };
}
function despacharObra(p, req) {
  if (!podeGerirEquipe(p)) return { ok: false, erro: 'só o dono ou o supervisor da empreiteira despacha obras' };
  const o = ler('obras').filter(function (x) { return x.id === req.id; })[0];
  if (!o) return { ok: false, erro: 'obra não encontrada' };
  if (p.papel !== 'gestor' && norm(o.empreiteira) !== norm(p.empresa)) return { ok: false, erro: 'esta obra não é da sua empresa' };
  const nome = String(req.encarregado || '').trim();
  if (nome && !equipeEmpresa(o.empreiteira).some(function (e) { return e.ativo && norm(e.nome) === norm(nome); })) return { ok: false, erro: nome + ' não é encarregado ativo da ' + o.empreiteira };
  comTrava(function () { atualizarLinha('obras', o.id, { encarregado: nome, atualizadoEm: agoraIso() }); marcarAlteracao(); });
  return { ok: true };
}

/* ===================== BDO do app Diário de Obra ===================== */
/** Tokens da API: aba config, item "tokenDiarioObra" (um token) e/ou "tokenDiarioObra:<Empreiteira>" (um por empresa). Nunca no GitHub. */
function tokensDO() {
  const cfg = lerConfig(), L = [];
  Object.keys(cfg).forEach(function (k) {
    if (k === 'tokenDiarioObra' && cfg[k]) L.push({ token: String(cfg[k]).trim(), empresa: '' });
    else if (k.indexOf('tokenDiarioObra:') === 0 && cfg[k]) L.push({ token: String(cfg[k]).trim(), empresa: k.slice(16).trim() });
  });
  return L;
}
function getDO(token, caminho, query) {
  const q = query ? '?' + Object.keys(query).map(function (k) { return k + '=' + encodeURIComponent(query[k]); }).join('&') : '';
  const r = UrlFetchApp.fetch(API_DO + caminho + q, { method: 'get', headers: { token: token, 'Content-Type': 'application/json' }, muteHttpExceptions: true });
  const c = r.getResponseCode();
  if (c === 401 || c === 403) throw new Error('token do Diário de Obra recusado (' + c + ')');
  if (c >= 300) throw new Error('Diário de Obra respondeu ' + c + ' em ' + caminho);
  return JSON.parse(r.getContentText() || 'null');
}
const listaDO = function (j) { return Array.isArray(j) ? j : (j && (j.data || j.dados || j.items || j.itens || j.obras || j.relatorios || j.result || j.resultado)) || []; };
const idDO = function (x) { return x && String(x._id || x.id || x.codigo || x.uuid || ''); };
const txtDO = function (x) {
  if (x == null) return '';
  if (typeof x !== 'object') return String(x);
  const ks = ['descricao', 'nome', 'titulo', 'texto', 'servico', 'tarefa', 'atividade', 'ocorrencia', 'comentario', 'funcao', 'cargo', 'equipamento', 'material', 'tipo', 'valor'];
  for (let i = 0; i < ks.length; i++) { const v = x[ks[i]]; if (v != null && v !== '' && typeof v !== 'object') return String(v); if (v && typeof v === 'object') { const t = txtDO(v); if (t) return t; } }
  return '';
};
/** Link do relatório que a API devolver (link compartilhável / PDF), procurando pelo nome do campo. */
function linkDO(x, prof) {
  if (!x || typeof x !== 'object' || prof > 3) return '';
  const ks = Object.keys(x);
  for (let i = 0; i < ks.length; i++) { const v = x[ks[i]]; if (typeof v === 'string' && /^https?:\/\//i.test(v) && /link|url|pdf|compart|share|publico/i.test(ks[i]) && !/foto|imagem|logo|avatar|assinatura/i.test(ks[i])) return v; }
  for (let i = 0; i < ks.length; i++) { const v = x[ks[i]]; if (v && typeof v === 'object' && !Array.isArray(v) && !/foto|galeria|imagem/i.test(ks[i])) { const l = linkDO(v, prof + 1); if (l) return l; } }
  return '';
}
/** Valores que não são informação: marcadores true/false, tipo de lista (padrao/personalizada). */
const lixoDO = function (v) { return v === '' || typeof v === 'boolean' || /^(true|false|padr[aã]o|personalizad[ao]|null|undefined)$/i.test(String(v).trim()); };
/** Horário do relatório: 07:30–18:30 (intervalo 11:30–13:00). */
function horarioDO(v) {
  if (!v || typeof v !== 'object') return String(v || '');
  const h = function (re) { const k = Object.keys(v).filter(function (k) { return re.test(k); })[0]; return k && v[k] ? String(v[k]).slice(0, 5) : ''; };
  const ei = h(/expediente.*ini|^inicio|entrada/i), ef = h(/expediente.*fim|^fim|saida/i), ii = h(/intervalo.*ini/i), iff = h(/intervalo.*fim/i);
  if (!ei && !ef) return JSON.stringify(v).replace(/[{}"\[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  return (ei || '?') + '–' + (ef || '?') + (ii || iff ? ' (intervalo ' + (ii || '?') + '–' + (iff || '?') + ')' : '');
}
const statusDO = function (x) { return x == null ? '' : typeof x === 'object' ? String(x.descricao || x.nome || x.titulo || x.status || txtDO(x) || '') : String(x); };
/** Resumo do relatório, sem depender dos nomes exatos dos campos: agrupa as listas pelo nome da chave. */
function resumoBdo(d) {
  const R = { clima: [], maoDeObra: [], equipamentos: [], atividades: [], ocorrencias: [], comentarios: [], fotos: 0, horario: '' };
  const qtd = function (x) { const v = x && (x.quantidade != null ? x.quantidade : x.qtd != null ? x.qtd : x.qtde); return v != null && v !== '' ? Number(v) : null; };
  // junta os itens de uma seção, mesmo quando vêm dentro de sublistas (ex.: maoDeObra: { personalizada: [...] })
  const coleta = function (alvo, v, prof) {
    if (v == null || prof > 3) return;
    if (Array.isArray(v)) { v.slice(0, 30).forEach(function (it) { if (it && typeof it === 'object' && !txtDO(it)) coleta(alvo, it, prof + 1); else { const t = txtDO(it); if (t && !lixoDO(t)) R[alvo].push(qtd(it) != null ? t + ' (' + qtd(it) + ')' : t); } }); return; }
    if (typeof v !== 'object') { if (lixoDO(v)) return; R[alvo].push(String(v)); return; }
    const t = txtDO(v); if (t && !lixoDO(t)) { R[alvo].push(qtd(v) != null ? t + ' (' + qtd(v) + ')' : t); return; }
    Object.keys(v).forEach(function (k) { coleta(alvo, v[k], prof + 1); });
  };
  const visita = function (obj, prof) {
    if (!obj || typeof obj !== 'object' || prof > 3) return;
    Object.keys(obj).forEach(function (k) {
      const v = obj[k], kk = k.toLowerCase();
      if (/hor[aá]rio|expediente|jornada/.test(kk) && !R.horario) { R.horario = horarioDO(v); return; }
      if (/foto|galeria|imagem|midia|video/.test(kk)) { R.fotos += Array.isArray(v) ? v.length : 0; return; }
      let alvo = /clima|tempo|condic/.test(kk) ? 'clima' : /m[aã]o.?de.?obra|maodeobra|equipe|funcion|colaborador|pessoa/.test(kk) ? 'maoDeObra' :
        /equipamento|maquina/.test(kk) ? 'equipamentos' : /ativid|tarefa|servi[cç]o/.test(kk) ? 'atividades' : /ocorr/.test(kk) ? 'ocorrencias' : /coment|observ/.test(kk) ? 'comentarios' : '';
      if (alvo && alvo !== 'clima') coleta(alvo, v, 0);
      else if (alvo && v && typeof v !== 'object') R[alvo].push(String(v));
      else if (v && typeof v === 'object' && !Array.isArray(v)) visita(v, prof + 1);
      else if (alvo) coleta(alvo, v, 0);
    });
  };
  visita(d, 0);
  R.link = linkDO(d, 0) || ''; R.v = 3;
  R.clima = R.clima.filter(function (t, i, L) { return L.indexOf(t) === i; });   // manhã/tarde/noite repetem o mesmo tempo
  R.ocorrencias = R.ocorrencias.filter(function (t) { return !/nada\s*consta|^sem\s*ocorr/i.test(t); });
  Object.keys(R).forEach(function (k) { if (Array.isArray(R[k])) R[k] = R[k].map(function (t) { return String(t).slice(0, 200); }).slice(0, 25); });
  return R;
}
/** Busca no Diário de Obra os relatórios das obras ativas (casa pelo nº do projeto escrito na obra de lá). */
function buscarBdo() {
  const toks = tokensDO();
  if (!toks.length) return { ok: false, erro: 'falta o token do Diário de Obra na aba config (item tokenDiarioObra)' };
  if (!aba('bdo')) garantirEstrutura();
  const obras = ler('obras'), porProj = {};
  obras.forEach(function (o) { const k = String(o.projeto || '').replace(/\D/g, ''); if (k) porProj[k] = o; });
  const ja = {}; ler('bdo').forEach(function (b) { ja[b.id] = b; });
  const ligadasSet = {}; let novos = 0; const erros = [];
  // o relatório é da obra cujo nº de projeto (7 dígitos) aparece nele: primeiro no campo número, depois em qualquer lugar;
  // sem nº no relatório, vale o nº escrito na obra do Diário de Obra
  const obraDoRel = function (det, r, oObra) {
    const num = (String((det && det.numero) || (r && r.numero) || '').match(/\d{7}/) || [])[0];
    if (num) return porProj[num] || null;   // relatório de outro projeto (que não está no app): fica de fora
    const m = JSON.stringify(det || r).match(/\d{7}/g) || [];
    for (let i = 0; i < m.length; i++) if (porProj[m[i]]) return porProj[m[i]];
    return oObra;
  };
  toks.forEach(function (t) {
    let lista = [];
    try { lista = listaDO(getDO(t.token, 'obras')); } catch (e) { erros.push((t.empresa || 'token') + ': ' + e.message); return; }
    lista.slice(0, 80).forEach(function (od) {
      const m = JSON.stringify(od).match(/\d{7}/g) || [];
      const oObra = m.map(function (n) { return porProj[n]; }).filter(Boolean)[0] || null;
      const idObra = idDO(od); if (!idObra) return;
      let rels = [];
      try { rels = listaDO(getDO(t.token, 'obras/' + idObra + '/relatorios', { limite: 15, ordem: 'desc' })); } catch (e) { erros.push('obra ' + idObra + ': ' + e.message); return; }
      rels.forEach(function (r) {
        const idRel = idDO(r); if (!idRel) return;
        const id = 'DO-' + idRel, ant = ja[id];
        const st = statusDO(r.status || r.situacao);
        if (ant && ant.status === st && String(ant.resumo).indexOf('"v":3') >= 0) { if (ant.obra) ligadasSet[ant.obra] = 1; return; }   // já guardado e sem mudança
        let det = r;
        try { det = getDO(t.token, 'obras/' + idObra + '/relatorios/' + idRel) || r; } catch (e) { erros.push('relatório ' + idRel + ': ' + e.message); }
        if (det && det.data && typeof det.data === 'object' && !Array.isArray(det.data)) det = det.data;
        let o = obraDoRel(det, r, oObra);
        if (o && t.empresa && norm(o.empreiteira) !== norm(t.empresa)) o = null;
        if (!o) { if (ant && ant.obra) comTrava(function () { atualizarLinha('bdo', id, { obra: '', projeto: '', status: st, alteradoEm: agoraIso() }); }); return; }   // ligado errado antes: sai da obra
        ligadasSet[o.id] = 1;
        const data = String(det.data || det.dataRelatorio || det.date || r.data || r.dataRelatorio || '').slice(0, 10);
        const linha = { id: id, obra: o.id, projeto: o.projeto, obraDO: idObra, data: data, numero: String(det.numero || r.numero || ''), status: st,
          resumo: JSON.stringify(resumoBdo(det)), empreiteira: o.empreiteira, buscadoEm: agoraIso(), alteradoEm: agoraIso() };
        comTrava(function () { if (ant) atualizarLinha('bdo', id, linha); else anexar('bdo', linha); });
        ja[id] = linha; novos++;
      });
    });
  });
  const ligadas = Object.keys(ligadasSet).length;
  if (novos) marcarAlteracao();
  salvarConfig('bdoUltimaBusca', agoraIso() + ' · ' + ligadas + ' obra(s) ligada(s) · ' + novos + ' relatório(s) novo(s)' + (erros.length ? ' · erros: ' + erros.slice(0, 3).join(' | ') : ''));
  const ok = !erros.length || novos > 0;
  return { ok: ok, erro: ok ? '' : erros.slice(0, 3).join(' | '), ligadas: ligadas, novos: novos, erros: erros };
}
function bdoAtualizar(p, req) {
  if (p.papel !== 'gestor' && p.papel !== 'fiscal') return { ok: false, erro: 'só a Copel pode atualizar o BDO' };
  return buscarBdo();
}
/** Diagnóstico (gestor): mostra a 1ª obra e o 1º relatório como vêm da API, para conferir os campos. */
function bdoTeste(p, req) {
  if (p.papel !== 'gestor') return { ok: false, erro: 'só o gestor' };
  const t = tokensDO()[0]; if (!t) return { ok: false, erro: 'falta o token na aba config (tokenDiarioObra)' };
  const obras = listaDO(getDO(t.token, 'obras'));
  const o = obras[0]; if (!o) return { ok: true, obras: 0 };
  const rels = listaDO(getDO(t.token, 'obras/' + idDO(o) + '/relatorios', { limite: 1, ordem: 'desc' }));
  const det = rels[0] ? getDO(t.token, 'obras/' + idDO(o) + '/relatorios/' + idDO(rels[0])) : null;
  return { ok: true, obras: obras.length, obra: o, relatorio: det, resumo: det ? resumoBdo(det) : null };
}
/** Menu da planilha: chama a API com o 1º token e mostra a resposta crua (para ajustar os campos). */
function testarBdoMenu() {
  let txt;
  try { const r = bdoTeste({ papel: 'gestor' }, {}); txt = r.ok ? 'Token aceito. Obras no Diário de Obra: ' + r.obras + '\n\n' + JSON.stringify({ obra: r.obra, relatorio: r.relatorio }, null, 1).slice(0, 2500) : r.erro; }
  catch (e) { txt = 'Erro: ' + e.message; }
  salvarConfig('bdoTeste', String(txt).slice(0, 45000));
  try { SpreadsheetApp.getUi().alert('BDO · teste do token', String(txt).slice(0, 3000) + '\n\n(A resposta completa ficou na aba config, linha bdoTeste.)', SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) { }
}
/** Menu da planilha: busca agora e cria o gatilho de hora em hora (uma vez). */
function ligarBdoAutomatico() {
  const r = buscarBdo();
  if (!ScriptApp.getProjectTriggers().some(function (g) { return g.getHandlerFunction() === 'buscarBdo'; }))
    ScriptApp.newTrigger('buscarBdo').timeBased().everyHours(1).create();
  try { SpreadsheetApp.getUi().alert('BDO', r.ok ? 'Busca automática ligada (de hora em hora).\n' + r.ligadas + ' obra(s) ligada(s), ' + r.novos + ' relatório(s) novo(s).' : 'Não deu certo: ' + (r.erro || r.erros.join('\n')), SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) { }
  return r;
}
function bdoVisiveis(p, idsObras) {
  if (!aba('bdo')) return [];
  const ids = {}; (idsObras || []).forEach(function (i) { ids[i] = 1; });
  const porObra = {};
  ler('bdo').filter(function (b) { return ids[b.obra] && (p.papel !== 'empreiteira' || norm(b.empreiteira) === norm(p.empresa)); })
    .sort(function (a, b) { return String(b.data).localeCompare(String(a.data)); })
    .forEach(function (b) { (porObra[b.obra] = porObra[b.obra] || []).length < 10 && porObra[b.obra].push(b); });
  const out = [];
  Object.keys(porObra).forEach(function (k) { porObra[k].forEach(function (b) { let r = {}; try { r = JSON.parse(b.resumo || '{}'); } catch (e) { } out.push({ id: b.id, obra: b.obra, obraDO: b.obraDO, data: b.data, numero: b.numero, status: b.status, resumo: r }); }); });
  return out;
}

/* ===================== anexos da obra ===================== */
function pastaAnexos() {
  const cfg = lerConfig();
  if (cfg.pastaAnexos) { try { return DriveApp.getFolderById(cfg.pastaAnexos); } catch (e) { } }
  const f = DriveApp.createFolder('Fiscalização ' + (cfg.divisao || '') + ' · anexos das obras');
  salvarConfig('pastaAnexos', f.getId());
  return f;
}
function anxPublico(a) {
  return { id: a.id, obra: a.obra, tipo: a.tipo, nome: a.nome, mime: a.mime, tamanho: Number(a.tamanho) || 0, obs: a.obs,
    enviadoPor: a.enviadoPor, empresa: a.empresa, enviadoEm: a.enviadoEm };
}
function anexosVisiveis(p, idsObras) {
  if (!aba('anexos')) return [];
  const ids = {}; (idsObras || []).forEach(function (i) { ids[i] = 1; });
  return ler('anexos').filter(function (a) {
    return ids[a.obra] && a.removido !== 'SIM' && (p.papel !== 'empreiteira' || norm(a.empreiteira) === norm(p.empresa));
  }).map(anxPublico);
}
function obraVisivel(p, id) {
  const o = acharObraQualquer(id);
  if (!o) return null;
  if (p.papel === 'empreiteira' && norm(o.empreiteira) !== norm(p.empresa)) return null;
  return o;
}
/** Imagem de uma folha da planta, para a vista 3D (o navegador não deixa usar no 3D a imagem que vem direto do Drive). */
function imagemPlanta(p, req) {
  const o = obraVisivel(p, req.id); if (!o) return { ok: false, erro: 'obra não encontrada' };
  let ids = [o.plantaId]; try { ids = ids.concat((JSON.parse(o.folhas || '[]') || []).map(function (f) { return f.id; })); } catch (e) { }
  if (ids.indexOf(req.arquivo) < 0) return { ok: false, erro: 'folha não encontrada' };
  const b = DriveApp.getFileById(req.arquivo).getBlob();
  return { ok: true, mime: b.getContentType(), b64: Utilities.base64Encode(b.getBytes()) };
}
function enviarAnexo(p, req) {
  const o = obraVisivel(p, req.obra);
  if (!o) return { ok: false, erro: 'obra não encontrada' };
  if (!req.b64) return { ok: false, erro: 'arquivo vazio' };
  const bytes = Utilities.base64Decode(req.b64);
  if (bytes.length > MAX_ANX) return { ok: false, erro: 'arquivo maior que 15 MB' };
  const tipo = TIPOS_ANX.indexOf(req.tipo) >= 0 ? req.tipo : 'Outro';
  const nome = String(req.nome || 'anexo').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 120);
  const mime = String(req.mime || 'application/octet-stream').slice(0, 100);
  const id = 'ANX-' + aleatorio(8), agora = agoraIso();
  const arq = pastaAnexos().createFile(Utilities.newBlob(bytes, mime, o.projeto + '_' + nome));
  comTrava(function () {
    if (!aba('anexos')) garantirEstrutura();
    anexar('anexos', { id: id, obra: o.id, projeto: o.projeto, empreiteira: o.empreiteira, tipo: tipo, nome: nome, arqId: arq.getId(), mime: mime,
      tamanho: bytes.length, obs: String(req.obs || '').slice(0, 300), enviadoPor: req.nomePessoa || p.responsavel || '',
      empresa: p.papel === 'empreiteira' ? p.empresa : 'Copel', enviadoEm: agora, removido: '', alteradoEm: agora });
    marcarAlteracao();
  });
  return { ok: true, id: id };
}
function anexoDe(p, id) {
  const a = aba('anexos') ? ler('anexos').filter(function (x) { return x.id === id && x.removido !== 'SIM'; })[0] : null;
  if (!a) return null;
  if (p.papel === 'empreiteira' && norm(a.empreiteira) !== norm(p.empresa)) return null;
  return a;
}
function anexoArq(p, req) {
  const a = anexoDe(p, req.id);
  if (!a) return { ok: false, erro: 'anexo não encontrado' };
  const b = DriveApp.getFileById(a.arqId).getBlob();
  return { ok: true, b64: Utilities.base64Encode(b.getBytes()), nome: a.nome, mime: a.mime };
}
function removerAnexo(p, req) {
  const a = anexoDe(p, req.id);
  if (!a) return { ok: false, erro: 'anexo não encontrado' };
  const dono = p.papel === 'empreiteira' ? norm(a.empresa) === norm(p.empresa) : (p.papel === 'gestor' || a.empresa === 'Copel');
  if (!dono) return { ok: false, erro: 'só quem enviou (ou o gestor) pode remover' };
  comTrava(function () { atualizarLinha('anexos', a.id, { removido: 'SIM', alteradoEm: agoraIso() }); marcarAlteracao(); });
  try { DriveApp.getFileById(a.arqId).setTrashed(true); } catch (e) { }
  return { ok: true };
}

/* ===================== modificações de projeto (empreiteira propõe, Copel aprova) ===================== */
function modPublico(m) {
  let itens = [], fotos = [];
  try { itens = JSON.parse(m.itens || '[]'); } catch (err) { }
  try { fotos = JSON.parse(m.fotos || '[]'); } catch (err) { }
  return { id: m.id, obra: m.obra, projeto: m.projeto, empreiteira: m.empreiteira, itens: itens, justificativa: m.justificativa, fotos: fotos,
    status: m.status, motivo: m.motivo, propostoEm: m.propostoEm, propostoPor: m.propostoPor, empresa: m.empresa,
    analisadoEm: m.analisadoEm, analisadoPor: m.analisadoPor };
}
function modsVisiveis(p, idsObras) {
  if (!aba('modificacoes')) return [];
  const ids = {}; (idsObras || []).forEach(function (i) { ids[i] = 1; });
  return ler('modificacoes').filter(function (m) {
    if (!ids[m.obra] || m.status === 'cancelada') return false;
    return p.papel !== 'empreiteira' || norm(m.empreiteira) === norm(p.empresa);
  }).map(modPublico);
}
function proporModificacao(p, req) {
  const obra = ler('obras').filter(function (o) { return o.id === req.obra; })[0];
  if (!obra) return { ok: false, erro: 'obra não encontrada ou já concluída' };
  if (p.papel === 'empreiteira' && norm(obra.empreiteira) !== norm(p.empresa)) return { ok: false, erro: 'esta obra não é da sua empresa' };
  let postes = []; try { postes = JSON.parse(obra.postes || '[]'); } catch (err) { }
  const existe = function (n) { return postes.some(function (pp) { return pp && !pp.sup && String(pp.n) === String(n); }); };
  const itens = (req.itens || []).filter(function (it) { return it && TIPOS_MOD.indexOf(it.tipo) >= 0; }).map(function (it) {
    const x = { tipo: it.tipo, desc: String(it.desc || '').slice(0, 500) };
    if (it.poste != null && it.poste !== '') x.poste = String(it.poste);
    if (it.x != null && it.y != null && it.x !== '' && it.y !== '') { x.x = Number(it.x); x.y = Number(it.y); x.folha = Number(it.folha) || 0; }
    if (it.gps && it.gps.lat != null && it.gps.lat !== '') x.gps = { lat: Number(it.gps.lat), lon: Number(it.gps.lon), precisao: it.gps.precisao || '' };
    return x;
  });
  if (!itens.length) return { ok: false, erro: 'inclua pelo menos uma alteração' };
  for (let i = 0; i < itens.length; i++) {
    const it = itens[i];
    if (it.tipo !== 'acrescentar' && !existe(it.poste)) return { ok: false, erro: 'poste ' + (it.poste || '?') + ' não existe no projeto' };
    if ((it.tipo === 'acrescentar' || it.tipo === 'deslocar') && it.x == null && !it.gps) return { ok: false, erro: 'marque na planta (ou pelo GPS) onde fica o poste ' + (it.tipo === 'acrescentar' ? 'novo' : it.poste) };
    if ((it.tipo === 'alterar' || it.tipo === 'acrescentar') && !it.desc) return { ok: false, erro: 'descreva o que muda (estrutura, poste, material)' };
  }
  const just = String(req.justificativa || '').trim();
  if (just.length < 5) return { ok: false, erro: 'escreva a justificativa da modificação' };
  const id = 'MOD-' + aleatorio(8), agora = agoraIso();
  const fotos = [];
  (req.fotos || []).slice(0, 4).forEach(function (f, i) {
    if (!f || !f.b64) return;
    fotos.push(DriveApp.getFolderById(lerConfig().pastaFotos).createFile(
      Utilities.newBlob(Utilities.base64Decode(f.b64), 'image/jpeg', obra.projeto + '_modificacao_' + id + '_' + (i + 1) + '.jpg')).getId());
  });
  const copel = p.papel !== 'empreiteira';
  const linha = { id: id, obra: obra.id, projeto: obra.projeto, empreiteira: obra.empreiteira, itens: JSON.stringify(itens), justificativa: just.slice(0, 2000),
    fotos: JSON.stringify(fotos), status: 'proposta', motivo: '', propostoEm: agora, propostoPor: req.nome || p.responsavel || '',
    empresa: copel ? (p.empresa || 'Copel') : p.empresa, analisadoEm: '', analisadoPor: '', alteradoEm: agora };
  let erro = '';
  comTrava(function () {
    if (!aba('modificacoes')) garantirEstrutura();
    anexar('modificacoes', linha);
    // lançada pela própria Copel (fiscal/gestor) já vale: aprova na hora
    if (copel) { erro = aplicarModificacao(obra.id, itens, id); if (!erro) atualizarLinha('modificacoes', id, { status: 'aprovada', analisadoEm: agora, analisadoPor: linha.propostoPor, alteradoEm: agora }); }
    marcarAlteracao();
  });
  if (erro) return { ok: false, erro: erro };
  return { ok: true, id: id, status: copel ? 'aprovada' : 'proposta' };
}
function analisarModificacao(p, req) {
  if (p.papel !== 'gestor' && p.papel !== 'fiscal') return { ok: false, erro: 'só o fiscal ou o gestor da Copel pode analisar a modificação' };
  const m = ler('modificacoes').filter(function (x) { return x.id === req.id; })[0];
  if (!m) return { ok: false, erro: 'modificação não encontrada' };
  if (m.status !== 'proposta') return { ok: false, erro: 'esta modificação já foi ' + m.status };
  const aprovar = req.decisao === 'aprovar', motivo = String(req.motivo || '').trim();
  if (!aprovar && motivo.length < 3) return { ok: false, erro: 'escreva o motivo da reprovação' };
  const agora = agoraIso(); let erro = '';
  comTrava(function () {
    if (aprovar) { let itens = []; try { itens = JSON.parse(m.itens || '[]'); } catch (err) { } erro = aplicarModificacao(m.obra, itens, m.id); }
    if (!erro) atualizarLinha('modificacoes', m.id, { status: aprovar ? 'aprovada' : 'reprovada', motivo: motivo, analisadoEm: agora, analisadoPor: req.nome || p.responsavel || '', alteradoEm: agora });
    marcarAlteracao();
  });
  return erro ? { ok: false, erro: erro } : { ok: true };
}
function cancelarModificacao(p, req) {
  const m = ler('modificacoes').filter(function (x) { return x.id === req.id; })[0];
  if (!m) return { ok: false, erro: 'modificação não encontrada' };
  if (m.status !== 'proposta') return { ok: false, erro: 'só dá para cancelar enquanto aguarda análise' };
  if (p.papel === 'empreiteira' && norm(m.empreiteira) !== norm(p.empresa)) return { ok: false, erro: 'esta modificação não é da sua empresa' };
  comTrava(function () { atualizarLinha('modificacoes', m.id, { status: 'cancelada', alteradoEm: agoraIso() }); marcarAlteracao(); });
  return { ok: true };
}
/** Aplica no projeto da obra: suprime, desloca, acrescenta postes ou anota a alteração. Chamar dentro de comTrava. */
/** Projeto no mapa refeito pela ponte (a partir do desenho original): aplica de novo as modificações aprovadas. */
function reaplicarModsGeo(postes, pg) {
  if (!pg || !pg.postes) return pg;
  (postes || []).forEach(function (pp) {
    if (!pp) return;
    const g = pg.postes.findIndex(function (q) { return String(q[0]) === String(pp.n); });
    if (pp.sup) { if (g >= 0) { pg.sup = (pg.sup || []).concat([pg.postes[g].slice(0, 3)]); pg.postes.splice(g, 1); } return; }
    if (pp.gps && pp.gps.length === 2) {
      if (g >= 0) { pg.postes[g][1] = pp.gps[0]; pg.postes[g][2] = pp.gps[1]; }
      else if (pp.add) pg.postes.push([pp.n, pp.gps[0], pp.gps[1], 'mod']);
    }
  });
  return pg;
}

function aplicarModificacao(obraId, itens, modId) {
  const o = ler('obras').filter(function (x) { return x.id === obraId; })[0];
  if (!o) return 'obra não encontrada ou já concluída';
  let postes = [], pg = null;
  try { postes = JSON.parse(o.postes || '[]'); } catch (err) { }
  try { pg = o.projGeo ? JSON.parse(o.projGeo) : null; } catch (err) { pg = null; }
  const achar = function (n) { return postes.filter(function (pp) { return pp && !pp.sup && String(pp.n) === String(n); })[0]; };
  const geoIdx = function (n) { return pg && pg.postes ? pg.postes.findIndex(function (q) { return String(q[0]) === String(n); }) : -1; };
  for (let i = 0; i < itens.length; i++) {
    const it = itens[i], pp = it.tipo === 'acrescentar' ? null : achar(it.poste);
    if (it.tipo !== 'acrescentar' && !pp) return 'o poste ' + it.poste + ' não está mais no projeto (outra modificação já mexeu nele)';
    if (it.tipo === 'suprimir') {
      pp.sup = modId;
      const g = geoIdx(pp.n); if (g >= 0) { pg.sup = (pg.sup || []).concat([pg.postes[g].slice(0, 3)]); pg.postes.splice(g, 1); }
    } else if (it.tipo === 'deslocar') {
      if (!pp.orig) pp.orig = { x: pp.x, y: pp.y, f: pp.f || 0 };
      if (it.x != null) { pp.x = it.x; pp.y = it.y; pp.f = it.folha || 0; }
      pp.mod = (pp.mod ? pp.mod + ' | ' : '') + 'deslocado' + (it.desc ? ': ' + it.desc : '');
      if (it.gps) pp.gps = [it.gps.lat, it.gps.lon];
      const g = geoIdx(pp.n); if (g >= 0 && it.gps) { pg.postes[g][1] = it.gps.lat; pg.postes[g][2] = it.gps.lon; }
    } else if (it.tipo === 'alterar') {
      pp.mod = (pp.mod ? pp.mod + ' | ' : '') + it.desc;
    } else if (it.tipo === 'acrescentar') {
      const qtd = postes.filter(function (q) { return q && /^A\d+$/.test(String(q.n)); }).length;
      const n = 'A' + (qtd + 1);
      postes.push({ n: n, x: it.x != null ? it.x : 0.02, y: it.y != null ? it.y : 0.02, f: it.folha || 0, nota: it.desc, mod: 'acrescentado', add: modId, gps: it.gps ? [it.gps.lat, it.gps.lon] : null });
      if (pg && pg.postes && it.gps) pg.postes.push([n, it.gps.lat, it.gps.lon, 'mod']);
    }
    if (pp) pp.modId = modId;
  }
  atualizarLinha('obras', obraId, { postes: JSON.stringify(postes), projGeo: pg ? JSON.stringify(pg) : (o.projGeo || ''), atualizadoEm: agoraIso() });
  return '';
}

function _zerarBase(opts) {
  opts = opts || {};
  var LIMPAR = ['obras', 'registros', 'obras_historico', 'registros_historico', 'documentos', 'aes', 'pde', 'modificacoes', 'anexos', 'bdo'];
  if (opts.assinantes) LIMPAR.push('assinantes');
  var ss = SpreadsheetApp.getActive();
  var relato = [];
  LIMPAR.forEach(function (nome) {
    var sh = ss.getSheetByName(nome);
    if (!sh) return;
    var n = sh.getLastRow() - 1;      // tira o cabeçalho da conta
    if (n > 0) sh.deleteRows(2, n);   // apaga só os dados; linha 1 (cabeçalho) permanece
    relato.push(nome + ': ' + Math.max(0, n) + ' linha(s) apagada(s)');
  });
  var cfg = {};
  var cs = ss.getSheetByName('config');
  if (cs && cs.getLastRow() > 1) cs.getRange(2, 1, cs.getLastRow() - 1, 2).getValues()
    .forEach(function (r) { if (r[0]) cfg[r[0]] = String(r[1]); });
  ['pastaPlantas', 'pastaPdfs', 'pastaFotos', 'pastaDocs'].forEach(function (k) {
    if (!cfg[k]) return;
    var ap = 0;
    try {
      var fs = DriveApp.getFolderById(cfg[k]).getFiles();
      while (fs.hasNext()) {
        var f = fs.next();
        if (k === 'pastaDocs' && opts.manterAssinaturaImg && /^assinatura_/.test(f.getName())) continue;
        f.setTrashed(true); ap++;
      }
      relato.push(k + ': ' + ap + ' arquivo(s) para a lixeira');
    } catch (e) { relato.push(k + ': ERRO ' + e); }
  });
  try { PropertiesService.getScriptProperties().setProperty('ult', new Date().toISOString()); } catch (e) { }
  Logger.log(relato.join('\n'));
  return relato.join(' | ');
}

/** DEMO rápida — roda UMA vez pelo editor (selecione a função e Executar).
 *  Zera obras, registros, históricos, documentos, AES e PDE, e limpa os PDFs/fotos
 *  do Drive, MAS MANTÉM chaves, config e as assinaturas já cadastradas. */
function limparParaDemo() { return _zerarBase({ assinantes: false, manterAssinaturaImg: true }); }

/** REINICIAR PARA O PILOTO — roda UMA vez pelo editor (selecione a função e Executar;
 *  autorize se pedir). Deixa o app como se começasse do zero: apaga obras, registros,
 *  históricos, documentos, AES, PDE E as assinaturas cadastradas, e manda plantas,
 *  PDFs, fotos e documentos do Drive para a lixeira. MANTÉM apenas chaves e config.
 *  Depois, ajuste a aba "chaves" deixando só as do piloto (1 empreiteira + gestor + fiscal). */
function reiniciarPiloto() { return _zerarBase({ assinantes: true, manterAssinaturaImg: false }); }
