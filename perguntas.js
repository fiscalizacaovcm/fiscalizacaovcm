/* Perguntar em português: entende a pergunta e responde com o número e a lista, só com o que já está no app.
 * Não usa internet nem manda nada para fora: as regras estão todas aqui. Quando não entende, vira busca. */
'use strict';
const PG = { ctx: null, sel: -1, ult: null };
const pgLimpa = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/(\d)[.](\d{3})\b/g, '$1$2').replace(/[?!,;:"'()º°]/g, ' ').replace(/\.(\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
const PG_MES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const pgMais = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); return isoU(new Date(d.getTime() + n * 864e5)) };

/** Período dito na pergunta: hoje, ontem, esta semana, mês passado, últimos 15 dias, em dezembro, 12/01… */
function pgPeriodo(q) {
  const h = hoje(), dw = (new Date(h + 'T12:00:00Z').getUTCDay() + 6) % 7, seg = pgMais(h, -dw); let m;
  const mes = (a, k) => { const d = new Date(Date.UTC(a, k, 1)), f = new Date(Date.UTC(a, k + 1, 0)); return { de: isoU(d), ate: isoU(f) } }, A = +h.slice(0, 4), M = +h.slice(5, 7) - 1;
  if (/\bhoje\b/.test(q)) return { de: h, ate: h, tx: 'hoje' };
  if (/\bontem\b/.test(q)) return { de: pgMais(h, -1), ate: pgMais(h, -1), tx: 'ontem' };
  if (/\bamanha\b/.test(q)) return { de: pgMais(h, 1), ate: pgMais(h, 1), tx: 'amanhã' };
  if (/semana passada|ultima semana/.test(q)) return { de: pgMais(seg, -7), ate: pgMais(seg, -1), tx: 'na semana passada' };
  if (/semana que vem|proxima semana|semana seguinte/.test(q)) return { de: pgMais(seg, 7), ate: pgMais(seg, 13), tx: 'na semana que vem' };
  if (m = q.match(/ultim[oa]s? (\d+) (dia|semana|mes)/)) { const n = +m[1] * ({ dia: 1, semana: 7, mes: 30 }[m[2]]); return { de: pgMais(h, -n + 1), ate: h, tx: `nos últimos ${n} dias` } }
  if (m = q.match(/(?:proxim[oa]s?|em ate|dentro de|nos) (\d+) (dia|semana|mes)/)) { const n = +m[1] * ({ dia: 1, semana: 7, mes: 30 }[m[2]]); return { de: h, ate: pgMais(h, n), tx: `nos próximos ${n} dias` } }
  if (/\b(esta|essa|nesta|nessa|dessa|desta|da|na|por) semana\b|\bsemana\b/.test(q)) return { de: seg, ate: pgMais(seg, 6), tx: 'esta semana' };
  if (/mes passado|ultimo mes/.test(q)) return Object.assign(mes(M ? A : A - 1, M ? M - 1 : 11), { tx: 'no mês passado' });
  if (/mes que vem|proximo mes/.test(q)) return Object.assign(mes(M < 11 ? A : A + 1, (M + 1) % 12), { tx: 'no mês que vem' });
  if (/\b(este|esse|neste|nesse|desse|deste|do|no|por) mes\b|\bmes\b/.test(q)) return Object.assign(mes(A, M), { tx: 'este mês' });
  if (m = q.match(new RegExp('\\b(' + PG_MES.join('|') + ')\\b(?: de (\\d{4}))?'))) { const k = PG_MES.indexOf(m[1]), a = m[2] ? +m[2] : k > M + 6 ? A - 1 : k < M - 6 ? A + 1 : A; return Object.assign(mes(a, k), { tx: 'em ' + ['janeiro', 'fevereiro', 'março'][k] || m[1] }, { tx: 'em ' + (k === 2 ? 'março' : m[1]) + (a !== A ? ' de ' + a : '') }) }
  if (m = q.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/)) { const md = `${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`, a = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : [A - 1, A, A + 1].sort((x, y) => Math.abs(Date.parse(x + '-' + md) - Date.parse(h)) - Math.abs(Date.parse(y + '-' + md) - Date.parse(h)))[0], d = a + '-' + md; return { de: d, ate: d, tx: 'em ' + diaCurto(d) } }
  if (/\b(este|esse|neste|no) ano\b/.test(q)) return { de: A + '-01-01', ate: A + '-12-31', tx: 'este ano' };
  return null;
}
/** Obras, empreiteira, município, fiscal, encarregado e palavras citadas. */
function pgEntidades(q) {
  const E = { obras: [], emp: '', mun: '', fis: '', enc: '', meu: false, per: pgPeriodo(q) }, A = S.obras;
  const pal = q.split(' '), acha = (vals, min) => { let b = '', bl = 0; for (const v of vals) { const n = pgLimpa(v); if (!n) continue; const ps = n.split(' ').filter(p => p.length >= (min || 4) && !/^(ltda|santos|silva|souza|obras|fiscal|gestor|copel)$/.test(p)); if (q.includes(n) && n.length > bl) { b = v; bl = n.length + 20 } else for (const p of ps) if (pal.includes(p) && p.length > bl) { b = v; bl = p.length } } return b };
  (q.match(/\b\d{4,8}[a-z]?\b/g) || []).forEach(n0 => { const n = n0.replace(/\D/g, ''); if (n.length === 4 && /^20\d\d$/.test(n)) return; A.filter(o => { const p = String(o.projeto).replace(/\D/g, ''); return p === n || (n.length < 7 && p.endsWith(n)) }).forEach(o => E.obras.includes(o) || E.obras.push(o)); if (n.length >= 6 && !E.obras.length) E.semObra = n });
  E.emp = acha([...new Set(A.map(o => o.empreiteira).concat(...S.sess.map(s => S.emps[s.pref] || [])).filter(Boolean))]);
  E.mun = acha([...new Set(A.map(o => o.municipio).filter(Boolean))]);
  E.fis = acha([...new Set(A.map(o => o.fiscal).concat(...S.sess.map(s => fiscaisDe(s.pref))).filter(Boolean))]);
  E.enc = acha([...new Set(A.map(o => o.encarregado).concat(S.regs.map(r => r.nome), equipeMinha().map(e => e.nome)).filter(Boolean))]);
  if (E.enc && E.enc === E.fis) E.enc = '';
  if (/\b(minhas?|meus?|comigo|eu tenho|de mim|para mim|pra mim)\b/.test(q)) E.meu = true;
  E.tem = !!(E.obras.length || E.emp || E.mun || E.fis || E.enc || E.meu);
  return E;
}
function pgFiltra(L, E) {
  const eu = meusNomes(); return L.filter(o => (!E.obras.length || E.obras.includes(o)) && (!E.emp || normNome(o.empreiteira) === normNome(E.emp)) && (!E.mun || normNome(o.municipio) === normNome(E.mun)) && (!E.fis || normNome(o.fiscal) === normNome(E.fis)) && (!E.enc || normNome(o.encarregado) === normNome(E.enc) || S.idx[o.id].regs.some(r => normNome(r.nome) === normNome(E.enc))) && (!E.meu || !souCopel() || !eu.length || eu.includes(normNome(o.fiscal))));
}
/** "da Serpa", "em Ventania", "da obra 1757963" */
const pgOnde = E => [E.obras.length === 1 ? `na obra ${E.obras[0].projeto}` : E.obras.length ? `nas obras ${E.obras.map(o => o.projeto).join(', ')}` : '', E.emp && `na ${E.emp}`, E.mun && `em ${E.mun}`, E.fis && `com ${E.fis}`, E.enc && `com ${E.enc}`, E.meu && souCopel() && 'nas suas obras'].filter(Boolean).join(' ');

/* ---------- assuntos, do mais específico para o mais geral ---------- */
const PG_ASSUNTOS = [
  ['ir', /^(?:abr[aei]r?|ir (?:para|pra|ao|a)|va(?:i)? (?:para|pra|ao)|mostr[aei]r?|ver|me leva)\b.*\b(mapa|painel|inicio|historico|assinaturas?|equipe|conta|tv|fluxo|ativas|pdes?|plv)\b/],
  ['oi', /^(oi|ola|bom dia|boa tarde|boa noite|obrigad\w*|valeu|tudo bem|e ai)\b/],
  ['quem', /\b(mais|menos) obras\b|\bempreiteiras?\b.*\b(mais|menos|pior|melhor)\b|\b(mais|menos|pior|melhor)\b.*\bempreiteiras?\b/],
  ['gente', /\b(quantas pessoas|quanta gente|pessoas em campo|gente em campo|efetivo|quantos eletricistas)\b/],
  ['tresd', /\b(3d|tres d|maquete)\b/],
  ['chave', /\bchave\b/],
  ['atrasar', /\b(vao|vai|podem?|devem?|deve) (?:se )?(atrasar|passar|estourar|vencer)|risco|nao (?:vao|vai) (?:cumprir|dar tempo|terminar no prazo)/],
  ['termina', /\b(quando|que dia|previs[ao]+|termin\w*|acab\w*|fica\w* pronta?s?|entrega\w*)\b/],
  ['parada', /\b(parad\w+|travad\w+|sem registro|sem andamento|abandonad\w+|sem ninguem)\b/],
  ['seminicio', /\b(nao comec\w+|nao inici\w+|sem inici\w+|sem comec\w+|nem comec\w+)\b/],
  ['falta_dado', /\bsem (fiscal|encarregado|localiza\w+|prazo|pep|chave|mapa|aes|rede)\b/],
  ['prazo', /\b(atrasad\w+|vencid\w+|vence\w*|prazos?|fora do prazo|estourad\w+)\b/],
  ['pde', /\b(pdes?|plvs?|desligamentos?|dec)\b/],
  ['doc', /\b(assin\w+|documentos?|bmds?|ffs?|vistorias?|tcos?)\b/],
  ['us', /\b(us|unidades? de servico)\b/],
  ['quem', /\b(quem|qual empreiteira|qual a empreiteira|quais empreiteiras|que empreiteira|qual equipe|qual encarregado|ranking|por empreiteira|compar\w+)\b/],
  ['material', /\b(trafos?|transformador\w*|kva|estruturas?|cruzetas?|estai\w*|[nubsm][1-4](?:[a-z]*)?|si-?\d\w*|st-?\d\w*|d[nu][34]\w*)\b/],
  ['vao', /\b(vaos?|cabos?|condutor\w*|trechos?)\b/],
  ['foto', /\bfotos?\b/],
  ['bdo', /\b(bdos?|diario|choveu|chuva\w*|ocorrencias?)\b/],
  ['poste', /\bpostes?\b/],
  ['onde', /\b(onde|localizacao|endereco|como chego|como chegar|rota)\b/],
  ['como', /\b(como (?:esta|estao|anda|vai)|situacao|resumo|andamento|status|avanco|progresso|panorama)\b/],
  ['pendencia', /\b(pendenci\w+|pendentes?|para resolver|o que (?:eu )?(?:tenho|preciso|falta)|precisa de mim)\b/],
  ['obra', /\bobras?|projetos?\b/]
];
const pgLista = (L, d) => L.map(o => ({ o, d: d ? d(o, S.idx[o.id]) : '' }));
const pgSoma = (L, f) => L.reduce((s, o) => s + (f(S.idx[o.id], o) || 0), 0);
const pgDe = (n, tot) => `${fmt(n)} de ${fmt(tot)}`;

/** Resposta de uma pergunta: { t: frase, L: [{o, d}], barras: [{n, v, tx, h}], tempo: [previsões], acoes: [{tx, h}] } */
function perguntar(texto) {
  const q = pgLimpa(texto); if (!q) return null;
  let as = (PG_ASSUNTOS.find(([, rx]) => rx.test(q)) || [''])[0]; const E = pgEntidades(q);
  // continuação: "e na Klem?", "e ontem?", "quais?"
  const cont = PG.ctx && (/^(e|quais|e quais|qual|e as?|e os?)\b/.test(q)) && (!as || (as === 'obra' && q.split(' ').length < 4));
  let q2 = q;
  if (cont) { const c = PG.ctx; as = c.as; q2 = c.q; if (!E.tem) Object.assign(E, { obras: c.E.obras, emp: c.E.emp, mun: c.E.mun, fis: c.E.fis, enc: c.E.enc, meu: c.E.meu, tem: c.E.tem }); if (!E.per) E.per = c.E.per }
  if (!as && E.obras.length) as = 'como';
  if (!as && E.tem) as = 'como';
  if (E.semObra && !E.obras.length) return { t: `Não achei a obra ${E.semObra} entre as que estão em andamento.`, acoes: [{ tx: 'Procurar no histórico', h: 'historico' }] };
  // pergunta sobre execução com o módulo Campo desligado: explica em vez de responder zero
  if (['atrasar', 'parada', 'seminicio', 'quem', 'foto', 'vao'].includes(as) && !mod('campo') || as === 'poste' && !mod('campo') && !/retirar|quantos postes (tem|tenho|sao|ha)/.test(q2)) return { t: 'Ainda não dá para saber.', sub: 'O registro de campo não foi liberado, então o app não sabe o que já foi executado. Por enquanto ele responde sobre obras, prazos, US, estruturas, rede e BDO.' };
  if (as === 'pde' && !mod('pde')) return { t: 'Os pedidos de PDE e PLV ainda não passam por aqui.', sub: 'O gestor libera esse módulo na tela Conta.' };
  if (as === 'doc' && !mod('medicao')) return { t: 'Os documentos ainda não passam por aqui.', sub: 'As assinaturas continuam no app Assinaturas. O gestor libera esse módulo na tela Conta.' };
  const R = as ? (PG_RESP[as] || PG_RESP.obra)(q2, E) : null;
  if (R) { PG.ctx = { as, q: q2, E }; R.t = R.t.replace(/em andamento(<\/b>)? nas suas obras/, 'em andamento$1 com você'); return R }
  return pgBusca(q);
}
/** Não entendeu: procura as palavras nas obras. */
function pgBusca(q) {
  const P = q.split(' ').filter(p => p.length > 2 && !/^(que|qual|quais|para|com|das|dos|uma|tem|esta|sao|foi|por)$/.test(p));
  const L = P.length ? ativasIni().filter(o => { const t = pgLimpa([o.projeto, o.descricao, o.cliente, o.local, o.municipio, o.empreiteira, o.fiscal, o.encarregado, o.pep, o.aes, o.ose].join(' ')); return P.every(p => t.includes(p)) }) : [];
  if (L.length) return { t: `Achei ${plural(L.length, 'obra', 'obras')} com “${esc(q)}”.`, L: pgLista(L, (o, I) => pgDe(I.exec, I.tot) + ' postes') };
  return { t: 'Não entendi essa.', sub: 'Pergunte sobre obras, postes, prazos, previsão, PDE, US, assinaturas, empreiteiras ou fiscais.', nao: true };
}

const PG_RESP = {
  ir(q) {
    const m = q.match(/\b(mapa|painel|inicio|historico|assinaturas?|equipe|conta|tv|fluxo|ativas|pdes?|plv)\b/)[1], h = { assinatura: 'docs', assinaturas: 'docs', ativas: 'obras', pde: 'pdes', plv: 'pdes' }[m] || m;
    const E = pgEntidades(q); if (E.tem && ['mapa'].includes(m)) return PG_RESP.onde(q, E);
    return { t: 'Abrindo ' + ({ mapa: 'o mapa', painel: 'o painel', inicio: 'o início', historico: 'o histórico', docs: 'as assinaturas', equipe: 'a equipe', conta: 'a sua conta', tv: 'o modo TV', fluxo: 'o fluxo', obras: 'as obras', pdes: 'os PDE e PLV' }[h]) + '.', vai: h };
  },
  oi() { return { t: `${saudacao()}${primeiroNome() ? ', ' + esc(primeiroNome()) : ''}.`, sub: 'Pode perguntar sobre as obras, os prazos e o que está pendente.', nao: true } },
  gente(q, E) {
    const A = pgFiltra(ativasIni(), E), B = A.flatMap(o => bdoObra(o).map(b => ({ o, d: String(b.data).slice(0, 10), n: bdoLimpo(b).equipe }))).filter(x => x.n && (!E.per || x.d >= E.per.de && x.d <= E.per.ate)); if (!B.length) return { t: `Nenhum BDO com equipe ${E.per ? E.per.tx : 'ainda'} ${pgOnde(E)}.`.replace(' .', '.') };
    const u = B.map(x => x.d).sort().pop(), L = B.filter(x => x.d === u); return { t: `<b>${plural(L.reduce((s, x) => s + x.n, 0), 'pessoa', 'pessoas')}</b> em campo ${u === hoje() ? 'hoje' : `em ${diaCurto(u)}, o último dia com BDO`} ${pgOnde(E)}.`.replace(' .', '.'), L: L.map(x => ({ o: x.o, d: plural(x.n, 'pessoa', 'pessoas') })) };
  },
  tresd(q, E) { const o = E.obras[0] || pgFiltra(ativasIni(), E)[0]; return o ? { t: `Obra ${o.projeto} em 3D.`, vai: E.obras.length ? 'obra-' + o.id + '/3d' : '', L: pgLista([o]), acoes: [{ tx: 'Abrir a obra em 3D', h: 'obra-' + o.id + '/3d' }] } : null },
  chave(q, E) {
    const L = pgFiltra(ativasIni(), E);
    if (/sem chave/.test(q)) return PG_RESP.falta_dado(q, E);
    const C = L.filter(o => o.chave && o.chave.chave); if (!C.length) return { t: `Ainda não há chave calculada ${pgOnde(E) || 'nas obras'}.` };
    if (C.length === 1) { const c = C[0].chave; return { t: `A chave que desliga a obra ${C[0].projeto} é a <b>${esc(c.chave)}</b>.`, sub: `${c.end ? esc(c.end) + ', ' : ''}${c.alim ? 'alimentador ' + esc(c.alim) + ', ' : ''}${c.anel && c.anel.length ? 'tem anel por ' + c.anel.map(a => esc(a.chave)).join(', ') : 'radial, sem anel'}. Confira no sistema antes do PDE.`, L: pgLista(C), acoes: [{ tx: 'Ver o que desliga em 3D', h: 'obra-' + C[0].id + '/3d' }] } }
    return { t: `${plural(C.length, 'obra tem', 'obras têm')} a chave calculada.`, L: pgLista(C, o => esc(o.chave.chave)) };
  },
  atrasar(q, E) {
    const L = previsoes(pgFiltra(ativasIni(), E)), R = L.filter(V => V.st === 'atrasa' || V.st === 'vencida');
    if (!R.length) return { t: `Pelo ritmo de hoje, nenhuma obra ${pgOnde(E)} passa do prazo.`.replace('  ', ' '), tempo: L.slice(0, 8) };
    const v = R.filter(V => V.st === 'vencida').length, a = R.length - v;
    return { t: a ? `<b>${plural(a, 'obra vai', 'obras vão')}</b> passar do prazo se o ritmo continuar assim${v ? `, e ${plural(v, 'já está', 'já estão')} com o prazo vencido` : ''}.` : `Pelo ritmo de hoje nenhuma outra passa do prazo, mas <b>${plural(v, 'obra já está', 'obras já estão')}</b> com o prazo vencido.`, tempo: R };
  },
  termina(q, E) {
    let L = previsoes(pgFiltra(ativasIni(), E)); if (!L.length) return { t: `Nenhuma obra em andamento ${pgOnde(E)}.` };
    if (L.length === 1) return { t: prevFrase(L[0]), tempo: L, L: pgLista([L[0].o], (o, I) => pgDe(I.exec, I.tot) + ' postes') };
    if (E.per) { const M = L.filter(V => V.fim >= E.per.de && V.fim <= E.per.ate); return { t: M.length ? `<b>${plural(M.length, 'obra deve', 'obras devem')}</b> terminar ${E.per.tx}.` : `Pela previsão, nenhuma obra termina ${E.per.tx}.`, tempo: M.length ? M : L.slice(0, 6) } }
    const ult = L.filter(V => V.fim).sort((a, b) => a.fim < b.fim ? 1 : -1)[0], ra = L.filter(V => V.st === 'atrasa').length;
    return { t: `A última das ${L.length} obras ${pgOnde(E)} deve terminar por volta de <b>${diaCurto(ult.fim)}</b>${ra ? `, e ${plural(ra, 'uma vai', 'vão')} passar do prazo`.replace('1 uma vai', 'uma vai') : ''}.`.replace('  ', ' '), tempo: L };
  },
  parada(q, E) {
    const m = q.match(/(\d+) dias?/), n = m ? +m[1] : 5, dias = o => { const u = S.idx[o.id].ultimo; return u ? Math.floor((Date.now() - new Date(u)) / 864e5) : null };
    const L = pgFiltra(ativasIni(), E).filter(o => S.idx[o.id].pct < 1 && dias(o) != null && dias(o) >= n).sort((a, b) => dias(b) - dias(a));
    return { t: L.length ? `<b>${plural(L.length, 'obra está', 'obras estão')}</b> sem registro de campo há ${n} dias ou mais ${pgOnde(E)}.`.replace(' .', '.') : `Nenhuma obra ${pgOnde(E)} parada há ${n} dias ou mais.`.replace('  ', ' '), L: pgLista(L, o => `há ${dias(o)} dias`) };
  },
  seminicio(q, E) { const L = pgFiltra(ativasIni(), E).filter(o => !S.idx[o.id].exec); return { t: L.length ? `<b>${plural(L.length, 'obra', 'obras')}</b> ainda sem nenhum poste executado ${pgOnde(E)}.`.replace(' .', '.') : `Todas as obras ${pgOnde(E)} já começaram.`.replace('  ', ' '), L: pgLista(L, o => o.empenhoEm ? 'empenho ' + diaCurto(o.empenhoEm) : '') } },
  falta_dado(q, E) {
    const k = q.match(/\bsem (fiscal|encarregado|localiza|prazo|pep|chave|mapa|aes|rede)/)[1], F = { fiscal: o => !o.fiscal, encarregado: o => !o.encarregado, localiza: o => !LOC_BOA.concat('desenho').includes(o.locOrigem), prazo: o => !o.prazo, pep: o => !o.pep, chave: o => !(o.chave && o.chave.chave), mapa: o => !(o.projGeo && o.projGeo.postes), aes: o => !o.aes, rede: o => !o.rede }[k];
    const T = { localiza: 'localização precisa', mapa: 'projeto no mapa', aes: 'nº da AES', pep: 'PEP', rede: 'a rede no mapa', chave: 'a chave que desliga' }[k] || k + (k === 'fiscal' ? ' definido' : '');
    const L = pgFiltra(ativasIni(), E).filter(F); return { t: L.length ? `<b>${plural(L.length, 'obra', 'obras')}</b> sem ${T} ${pgOnde(E)}.`.replace(' .', '.') : `Nenhuma obra sem ${T}. Tudo certo.`, L: pgLista(L, o => esc(o.empreiteira || '')) };
  },
  prazo(q, E) {
    const A = pgFiltra(ativasIni(), E).filter(o => o.prazo && S.idx[o.id].pct < 1).sort((a, b) => a.prazo < b.prazo ? -1 : 1), h = hoje(), venc = A.filter(o => o.prazo < h);
    if (E.obras.length === 1) { const o = E.obras[0], V = previsao(o); return { t: o.prazo ? `O prazo da obra ${o.projeto} é <b>${dBR(o.prazo)}</b>${o.prazo < h && V.st !== 'executada' ? `, vencido há ${plural(-diasAte(o.prazo), 'dia', 'dias')}` : ''}.` : `A obra ${o.projeto} está sem prazo cadastrado.`, sub: prevFrase(V), tempo: [V] } }
    if (/atrasad|vencid|fora do prazo|estourad/.test(q) && !/nao venc/.test(q)) return { t: venc.length ? `<b>${plural(venc.length, 'obra está', 'obras estão')}</b> com o prazo vencido ${pgOnde(E)}.`.replace(' .', '.') : `Nenhuma obra ${pgOnde(E)} com prazo vencido.`.replace('  ', ' '), L: pgLista(venc, o => `venceu há ${plural(-diasAte(o.prazo), 'dia', 'dias')}`) };
    const P = E.per || { de: h, ate: pgMais(h, 15), tx: 'nos próximos 15 dias' }, L = A.filter(o => o.prazo >= P.de && o.prazo <= P.ate);
    return { t: L.length ? `<b>${plural(L.length, 'obra vence', 'obras vencem')}</b> ${P.tx} ${pgOnde(E)}.`.replace(' .', '.') : `Nenhum prazo vence ${P.tx} ${pgOnde(E)}.`.replace(' .', '.') + (venc.length ? ` Já vencidas: ${venc.length}.` : ''), L: pgLista(L.length ? L : venc, o => { const V = previsao(o); return `${o.prazo < h ? 'venceu' : 'vence'} ${diaCurto(o.prazo)}${V.sem ? '' : `, previsão ${diaCurto(V.fim)}`}` }) };
  },
  pde(q, E) {
    let L = pdesIni().filter(d => d.status !== 'cancelado').filter(d => pgFiltra([getObra(d.obra)].filter(o => o && S.idx[o.id]), Object.assign({}, E, { enc: '', fis: '', meu: false })).length);
    if (E.fis) L = L.filter(d => normNome(d.fiscal) === normNome(E.fis)); if (E.enc) L = L.filter(d => normNome(d.encarregado) === normNome(E.enc)); if (E.meu && souCopel()) L = L.filter(d => meusNomes().includes(normNome(d.fiscal)));
    let tx = '';
    if (/aprovad/.test(q)) { L = L.filter(d => d.status === 'aprovado'); tx = plural(L.length, 'aprovado', 'aprovados') }
    else if (/devolvid|corrigir/.test(q)) { L = L.filter(d => d.status === 'devolvido'); tx = plural(L.length, 'devolvido para corrigir', 'devolvidos para corrigir') }
    else if (/analis|aguard|pendent|aprovar|esperando|faltam?/.test(q)) { L = L.filter(d => d.status === 'solicitado'); tx = plural(L.length, 'esperando a análise do fiscal', 'esperando a análise do fiscal') }
    if (E.per) { L = L.filter(d => d.data >= E.per.de && d.data <= E.per.ate); if (!tx) tx = plural(L.length, 'pedido', 'pedidos') } else if (!tx) tx = plural(L.length, 'pedido em aberto', 'pedidos em aberto');
    L.sort((a, b) => a.data < b.data ? -1 : 1);
    if (!L.length) { const px = pdesIni().filter(d => d.status === 'aprovado' && d.data >= hoje()).sort((a, b) => a.data < b.data ? -1 : 1)[0]; return { t: `Nenhum PDE ou PLV ${/aprovad/.test(q) ? 'aprovado ' : /devolvid|corrigir/.test(q) ? 'devolvido ' : /analis|aguard|pendent|aprovar|esperando|faltam?/.test(q) ? 'esperando análise ' : ''}${E.per ? E.per.tx : ''} ${pgOnde(E)}`.replace(/ +/g, ' ').trim() + '.', sub: px ? `O próximo aprovado é ${diaSem(px.data)}, na obra ${esc(px.projeto)}.` : '', acoes: [{ tx: 'Abrir PDE e PLV', h: 'pdes' }] } }
    return { t: `<b>PDE/PLV:</b> ${tx}${E.per ? ' ' + E.per.tx : ''}${pgOnde(E) ? ' ' + pgOnde(E) : ''}.`, L: L.map(d => ({ o: getObra(d.obra), d: `${d.tipo} ${d.numeroPde ? esc(d.numeroPde) + ' ' : ''}${diaCurto(d.data)}, ${PDE_ST[d.status][1]}` })), acoes: [{ tx: 'Abrir PDE e PLV', h: 'pdes' }] };
  },
  doc(q, E) {
    const p = docsPend(), t = docsTotal(), A = pgFiltra(ativasIni(), E), ff = A.filter(o => S.idx[o.id].etapa === 'medida');
    if (/\bffs?\b/.test(q)) return { t: ff.length ? `<b>${plural(ff.length, 'obra pronta', 'obras prontas')}</b> para emitir a FF: todos os postes aprovados.` : 'Nenhuma obra pronta para a FF agora.', L: pgLista(ff, (o, I) => fmt(I.usMed) + ' US medidas') };
    return { t: p ? `<b>${plural(p, 'documento espera', 'documentos esperam')}</b> assinatura, de ${t} enviados.` : t ? `Nenhum documento esperando assinatura. São ${t} enviados.` : 'Nenhum documento enviado para assinatura ainda.', acoes: [{ tx: 'Abrir assinaturas', h: 'docs' }] };
  },
  us(q, E) {
    const A = pgFiltra(ativasIni(), E), P = pgSoma(A, I => I.usPrev), X = pgSoma(A, I => I.usExec), M = pgSoma(A, I => I.usMed), am = pgSoma(A, I => Math.max(0, I.usExec - I.usMedCampo)); const L = pgLista(A.slice().sort((a, b) => S.idx[b.id].usPrev - S.idx[a.id].usPrev), (o, I) => /medid|medir/.test(q) ? `${fmt(I.usMed)} medidas` : `${fmt(I.usExec)} de ${fmt(I.usPrev)}`);
    if (!A.length) return { t: `Nenhuma obra em andamento ${pgOnde(E)}.` };
    if (E.per && !/previst/.test(q)) { const mes = E.per.de.slice(0, 7), n = numerosMes(A.map(o => ({ o, I: S.idx[o.id] })), mes); return { t: `<b>${fmt(n.usMedMes)} US</b> aprovadas pelo fiscal em ${PG_MES[+mes.slice(5) - 1].replace('marco', 'março')} ${pgOnde(E)}.`.replace(' .', '.'), sub: 'Conta as obras em andamento. As encerradas no mês aparecem no Início.', L } }
    if (/a medir|falta\w* medir|sem medir/.test(q)) return { t: `<b>${fmt(am)} US</b> executadas esperando medição ${pgOnde(E)}.`.replace(' .', '.'), L: pgLista(A.filter(o => S.idx[o.id].usExec > S.idx[o.id].usMedCampo), (o, I) => fmt(I.usExec - I.usMedCampo) + ' US a medir') };
    if (/medid/.test(q)) return { t: `<b>${fmt(M)} US</b> medidas ${pgOnde(E)}, de ${fmt(P)} previstas.`.replace(' ,', ','), L };
    if (/falta|resta/.test(q)) return { t: `Faltam <b>${fmt(P - X)} US</b> para executar ${pgOnde(E)}, de ${fmt(P)} previstas.`.replace(' ,', ','), L };
    return { t: `<b>${fmt(X)} de ${fmt(P)} US</b> executadas ${pgOnde(E)} (${P ? fmt(X / P * 100) : 0}%), e ${fmt(M)} medidas.`.replace('  ', ' '), L };
  },
  quem(q, E) {
    const h = hoje(), P = E.per || { de: '0000', ate: '9999', tx: '' }, porEnc = /encarregad|equipe|pessoa/.test(q) || (!/empreiteira/.test(q) && /\bquem\b/.test(q) && !souCopel()), N = {};
    if (/\b(mais|menos) obras\b/.test(q)) {   // quem tem mais obras
      const k0 = /fisca/.test(q) ? 'fiscal' : /encarregad/.test(q) ? 'encarregado' : 'empreiteira', G = {}; pgFiltra(ativasIni(), E).forEach(o => { const k = o[k0] || 'sem ' + k0; G[k] = (G[k] || 0) + 1 }); const L = Object.entries(G).sort((a, b) => b[1] - a[1]), x = /menos/.test(q) ? L[L.length - 1] : L[0]; if (!x) return { t: 'Nenhuma obra em andamento.' };
      return { t: `<b>${esc(x[0])}</b> tem ${/menos/.test(q) ? 'menos' : 'mais'}: ${plural(x[1], 'obra', 'obras')}.`, barras: L.map(([k, v]) => ({ n: k, v, tx: plural(v, 'obra', 'obras') })) };
    }
    if (/(menos|pior|mais atrasad|atrasad)/.test(q)) {   // empreiteiras com mais atraso
      const G = {}; previsoes(pgFiltra(ativasIni(), E)).forEach(V => { const k = V.o.empreiteira || 'sem empreiteira', g = G[k] = G[k] || { n: 0, r: 0 }; g.n++; if (V.st === 'atrasa' || V.st === 'vencida') g.r++ });
      const L = Object.entries(G).sort((a, b) => b[1].r - a[1].r || b[1].r / b[1].n - a[1].r / a[1].n); if (!L.length) return { t: 'Nenhuma obra em andamento.' };
      const em = L.filter(x => x[1].r && x[1].r === L[0][1].r && x[1].n === L[0][1].n); if (em.length > 1) return { t: `<b>${em.map(x => esc(x[0])).join(' e ')}</b> estão empatadas: ${plural(L[0][1].r, 'obra', 'obras')} de cada fora do prazo ou a caminho disso.`, barras: L.map(([k, g]) => ({ n: k, v: g.r, tx: pgDe(g.r, g.n) + ' em atraso' })) };
      return { t: L[0][1].r ? `<b>${esc(L[0][0])}</b> é a mais atrasada: ${pgDe(L[0][1].r, L[0][1].n)} obras fora do prazo ou a caminho disso.` : 'Nenhuma empreiteira com obra atrasada.', barras: L.map(([k, g]) => ({ n: k, v: g.r, tx: pgDe(g.r, g.n) + ' em atraso' })) };
    }
    const vis = new Set(pgFiltra(ativasIni(), E).map(o => o.id));
    for (const id of vis) for (const [, st] of S.idx[id].postes) { if (!st.first || st.first < P.de || st.first > P.ate || !st.last || !EXEC.has(st.last.tipo)) continue; const k = porEnc ? st.last.nome || st.last.equipe || 'sem nome' : getObra(id).empreiteira || 'sem empreiteira'; N[k] = (N[k] || 0) + 1 }
    const L = Object.entries(N).sort((a, b) => b[1] - a[1]); if (!L.length) return { t: `Nenhum poste executado ${P.tx || 'ainda'} ${pgOnde(E)}.`.replace(' .', '.') };
    return { t: `<b>${esc(L[0][0])}</b> foi quem mais executou ${P.tx}: ${plural(L[0][1], 'poste', 'postes')}.`.replace(' :', ':'), barras: L.slice(0, 8).map(([k, v]) => ({ n: k, v, tx: plural(v, 'poste', 'postes') })) };
  },
  material(q, E) {
    const m = q.match(/\b([nubsm][1-4][a-z]*|si-?\d\w*|st-?\d\w*|d[nu][34]\w*)\b/), kva = (q.match(/(\d+) ?kva/) || [])[1], trafo = /trafo|transformador|kva/.test(q), estai = /estai/.test(q);
    const bate = t => { const u = String(t).toLowerCase(); return trafo ? /^trafo/.test(u) && (!kva || new RegExp('(^|\\D)' + kva + '(?:\\.\\d+)? kva').test(u)) : estai ? /^estai/.test(u) : m ? u.replace(/-/g, '').startsWith(m[1].replace(/-/g, '')) : false };
    if (!trafo && !estai && !m) return PG_RESP.obra(q, E);
    const retira = /retir|remov|tirar/.test(q), R = []; let n = 0;
    pgFiltra(ativasIni(), E).forEach(o => { const P = (o.postes || []).filter(p => (p.estruturas || []).some(e => bate(e.t) && (retira ? e.r : !e.r && !e.ex))); if (!P.length) return; const falta = P.filter(p => !/\b(ok|alt)\b/.test(statusPoste(o, 'P' + p.n))); n += P.length; R.push({ o, d: `poste ${P.slice(0, 6).map(p => p.n).join(', ')}${P.length > 6 ? '…' : ''}${falta.length ? '' : ' (feito)'}` }) });
    const nome = trafo ? (kva ? `trafo de ${kva} kVA` : 'trafo') : estai ? 'estai' : 'estrutura ' + m[1].toUpperCase();
    return { t: n ? `<b>${plural(n, 'poste', 'postes')}</b> com ${nome} para ${retira ? 'retirar' : 'instalar'} ${pgOnde(E)}.`.replace(' .', '.') : `Nenhum poste com ${nome} para ${retira ? 'retirar' : 'instalar'} ${pgOnde(E)}.`.replace(' .', '.'), L: R, sub: n ? 'Pelo que o app leu dos PDFs dos projetos.' : '' };
  },
  vao(q, E) { const A = pgFiltra(ativasIni(), E), t = pgSoma(A, I => I.vaosTot), k = pgSoma(A, I => I.vaosOk), fal = /falta|resta|sem/.test(q); return { t: fal ? `Faltam <b>${plural(t - k, 'vão', 'vãos')}</b> para lançar ${pgOnde(E)}, de ${t}.`.replace(' ,', ',') : `<b>${pgDe(k, t)} vãos</b> com cabo lançado ${pgOnde(E)}.`.replace(' .', '.'), L: pgLista(A.filter(o => S.idx[o.id].vaosTot), (o, I) => pgDe(I.vaosOk, I.vaosTot) + ' vãos') } },
  foto(q, E) { const A = pgFiltra(ativasIni(), E), P = E.per || { de: '0000', ate: '9999', tx: '' }, c = I => I.regs.filter(r => r.foto && !r.invalido && (r.dataExec || '') >= P.de && (r.dataExec || '') <= P.ate).length, n = pgSoma(A, c); return { t: `<b>${plural(n, 'foto', 'fotos')}</b> de campo ${P.tx} ${pgOnde(E)}.`.replace(/ +/g, ' ').replace(' .', '.'), L: pgLista(A.filter(o => c(S.idx[o.id])), (o, I) => plural(c(I), 'foto', 'fotos')) } },
  bdo(q, E) {
    const A = pgFiltra(ativasIni(), E), P = E.per || { de: '0000', ate: '9999', tx: '' }, L = []; let dias = 0; const chuva = /chov|chuva/.test(q), oc = /ocorrenc/.test(q);
    A.forEach(o => { const B = bdoObra(o).filter(b => String(b.data).slice(0, 10) >= P.de && String(b.data).slice(0, 10) <= P.ate), K = B.filter(b => { const r = bdoLimpo(b); return chuva ? r.clima.some(c => /chuv|tempest/i.test(c)) || r.ocorrencias.some(c => /chuva/i.test(c)) : oc ? r.ocorrencias.length : true }); if (K.length) { dias += K.length; L.push({ o, d: K.length > 2 ? plural(K.length, 'dia', 'dias') : K.map(b => diaCurto(String(b.data).slice(0, 10))).join(', ') }) } });
    return { t: dias ? `<b>${plural(dias, 'dia', 'dias')}</b> de BDO ${chuva ? 'com chuva' : oc ? 'com ocorrência' : 'no Diário de Obra'} ${P.tx} ${pgOnde(E)}.`.replace(/ +/g, ' ').replace(' .', '.') : `Nenhum BDO ${chuva ? 'com chuva' : oc ? 'com ocorrência' : ''} ${P.tx} ${pgOnde(E)}.`.replace(/ +/g, ' ').replace(' .', '.'), L };
  },
  poste(q, E) {
    const A = pgFiltra(ativasIni(), E), tot = pgSoma(A, I => I.tot), ex = pgSoma(A, I => I.exec), P = E.per; if (!A.length) return { t: `Nenhuma obra em andamento ${pgOnde(E)}.` };
    const sai = (n, um, varios, f, tx) => ({ t: n ? `<b>${plural(n, um, varios)}</b> ${pgOnde(E)}.`.replace(' .', '.') : `Nenhum ${um.replace(/^poste /, 'poste ')} ${pgOnde(E)}.`.replace(' .', '.'), L: pgLista(A.filter(o => f(S.idx[o.id], o)).sort((a, b) => f(S.idx[b.id], b) - f(S.idx[a.id], a)), (o, I) => tx ? tx(I, o) : fmt(f(I, o))) });
    if (/reprovad/.test(q)) return sai(pgSoma(A, I => I.rep), 'poste reprovado', 'postes reprovados', I => I.rep);
    if (/(a|para|falta\w*|sem|aguard\w*|esperando) (?:o )?fiscal/.test(q)) return sai(pgSoma(A, (I, o) => aFiscalizar(o).length), 'poste executado esperando o fiscal', 'postes executados esperando o fiscal', (I, o) => aFiscalizar(o).length);
    if (/nao (?:foi |foram )?(?:executad|feit|retirad)/.test(q)) return sai(pgSoma(A, I => I.bad), 'poste marcado como não executado', 'postes marcados como não executados', I => I.bad);
    if (/alterad|alteracao|diferente/.test(q)) return sai(pgSoma(A, I => I.alt), 'poste executado com alteração', 'postes executados com alteração', I => I.alt);
    if (/nao previst|fora do projeto|\bnovos?\b/.test(q)) return sai(pgSoma(A, I => I.novos.length), 'poste fora do projeto', 'postes fora do projeto', I => I.novos.length);
    if (/retirar/.test(q)) return sai(pgSoma(A, (I, o) => o.postes.filter(p => p.acao === 'retirar').length), 'poste para retirar', 'postes para retirar', (I, o) => o.postes.filter(p => p.acao === 'retirar').length);
    if (/aprovad|medid|fiscalizad/.test(q) && !P) return { t: `<b>${pgDe(pgSoma(A, I => I.fis), tot)} postes</b> aprovados pelo fiscal ${pgOnde(E)}.`.replace(' .', '.'), L: pgLista(A.filter(o => S.idx[o.id].fis), (o, I) => pgDe(I.fis, I.tot)) };
    if (P) { const c = I => Object.entries(I.porDia).reduce((s, [d, n]) => s + (d >= P.de && d <= P.ate ? n : 0), 0), n = pgSoma(A, c), fut = P.de > hoje(); return fut ? PG_RESP.pde(q, E) : { t: n ? `<b>${plural(n, 'poste executado', 'postes executados')}</b> ${P.tx} ${pgOnde(E)}.`.replace(' .', '.') : `Nenhum poste executado ${P.tx} ${pgOnde(E)}.`.replace(' .', '.'), L: pgLista(A.filter(o => c(S.idx[o.id])), (o, I) => plural(c(I), 'poste', 'postes')) } }
    if (/falta|resta|pendente|por executar|a executar|a fazer/.test(q)) return { t: tot - ex ? `${tot - ex === 1 ? 'Falta' : 'Faltam'} <b>${plural(tot - ex, 'poste', 'postes')}</b> ${pgOnde(E)}, de ${tot}.`.replace(' ,', ',') : `Não falta nenhum poste ${pgOnde(E)}.`.replace(' .', '.'), L: pgLista(A.filter(o => S.idx[o.id].tot > S.idx[o.id].exec).sort((a, b) => (S.idx[b.id].tot - S.idx[b.id].exec) - (S.idx[a.id].tot - S.idx[a.id].exec)), (o, I) => `${I.tot - I.exec === 1 ? 'falta' : 'faltam'} ${I.tot - I.exec}`) };
    return { t: `<b>${pgDe(ex, tot)} postes</b> executados ${pgOnde(E)} (${tot ? fmt(ex / tot * 100) : 0}%).`.replace('  ', ' '), L: pgLista(A, (o, I) => pgDe(I.exec, I.tot)) };
  },
  onde(q, E) {
    const L = E.obras.length ? E.obras : pgFiltra(ativasIni(), E); if (!L.length) return null; const o = L[0], p = posObra(o);
    if (L.length > 1) return { t: `${plural(L.length, 'obra', 'obras')} ${pgOnde(E)}.`, L: pgLista(L, o => esc(o.municipio || '')), acoes: [{ tx: 'Ver todas no mapa', h: 'mapa' }] };
    return { t: `A obra ${o.projeto} fica em <b>${esc(o.municipio || 'município não informado')}</b>${o.local ? `, ${esc(o.local)}` : ''}.`, L: pgLista([o]), acoes: [p && { tx: 'Traçar a rota no Google Maps', url: `https://www.google.com/maps/dir/?api=1&destination=${+p.lat},${+p.lon}` }, { tx: 'Abrir em 3D', h: 'obra-' + o.id + '/3d' }].filter(Boolean) };
  },
  como(q, E) {
    const A = pgFiltra(E.obras.length ? E.obras : ativasIni(), E); if (!A.length) return { t: `Nenhuma obra em andamento ${pgOnde(E)}.` };
    if (A.length === 1) {
      const o = A[0], I = S.idx[o.id], V = previsao(o), ps = [I.bad && plural(I.bad, 'poste não executado', 'postes não executados'), I.rep && plural(I.rep, 'poste reprovado', 'postes reprovados'), aFiscalizar(o).length && plural(aFiscalizar(o).length, 'poste para fiscalizar', 'postes para fiscalizar')].filter(Boolean);
      return { t: `A obra ${o.projeto} tem <b>${pgDe(I.exec, I.tot)} postes</b> executados e ${I.fis} aprovados.${ps.length ? ' Pendências: ' + ps.join(', ') + '.' : ''}`, sub: prevFrase(V), tempo: V && V.fim && V.st !== 'fim' ? [V] : null, L: pgLista([o], () => esc(o.empreiteira || '')), acoes: [{ tx: 'Abrir a obra', h: 'obra-' + o.id }, { tx: 'Ver em 3D', h: 'obra-' + o.id + '/3d' }] };
    }
    const tot = pgSoma(A, I => I.tot), ex = pgSoma(A, I => I.exec), W = previsoes(A), r = W.filter(V => V.st === 'atrasa' || V.st === 'vencida').length;
    return { t: `${plural(A.length, 'obra', 'obras')} em andamento ${pgOnde(E)}, <b>${pgDe(ex, tot)} postes</b> executados (${tot ? fmt(ex / tot * 100) : 0}%). ${r ? `${plural(r, 'está', 'estão')} fora do prazo ou a caminho disso.` : 'Todas dentro do prazo pela previsão.'}`.replace(' ,', ','), tempo: W };
  },
  pendencia(q, E) {
    if (!souCopel()) {   // empreiteira: o que depende dela
      const A = pgFiltra(ativasIni(), E), dv = pdesIni().filter(d => d.status === 'devolvido').length, r = pgSoma(A, I => I.rep), dc = minhaFuncao() === 'encarregado' ? 0 : docsPend(), fa = mod('campo') ? pgSoma(A, I => I.tot - I.exec) : 0;
      const L = [dv && plural(dv, 'PDE devolvido para corrigir', 'PDEs devolvidos para corrigir'), r && plural(r, 'poste reprovado para refazer', 'postes reprovados para refazer'), dc && plural(dc, 'documento para assinar', 'documentos para assinar'), fa && plural(fa, 'poste para executar', 'postes para executar')].filter(Boolean);
      return { t: L.length ? 'Com a sua equipe: <b>' + L.join('</b>, <b>') + '</b>.' : 'Nada pendente com a sua equipe agora.', L: pgLista(A.filter(o => S.idx[o.id].rep || S.idx[o.id].tot > S.idx[o.id].exec), (o, I) => [I.rep && plural(I.rep, 'reprovado', 'reprovados'), I.tot > I.exec && `${I.tot - I.exec === 1 ? 'falta' : 'faltam'} ${I.tot - I.exec}`].filter(Boolean).join(', ')) };
    }
    const A = pgFiltra(ativasIni(), E), f = pgSoma(A, (I, o) => aFiscalizar(o).length), p = pdesIni().filter(d => d.status === 'solicitado').length, m = modsPendentes().length, ff = A.filter(o => S.idx[o.id].etapa === 'medida').length, dc = docsPend();
    const L = [f && plural(f, 'poste para fiscalizar', 'postes para fiscalizar'), p && plural(p, 'PDE/PLV para analisar', 'PDE/PLV para analisar'), m && plural(m, 'modificação de projeto para decidir', 'modificações de projeto para decidir'), ff && plural(ff, 'obra pronta para a FF', 'obras prontas para a FF'), dc && plural(dc, 'documento esperando assinatura', 'documentos esperando assinatura')].filter(Boolean);
    return { t: L.length ? 'Pendente agora: <b>' + L.join('</b>, <b>') + '</b>.' : 'Nada pendente agora.', L: pgLista(A.filter(o => aFiscalizar(o).length || S.idx[o.id].rep || S.idx[o.id].bad), (o, I) => [aFiscalizar(o).length && aFiscalizar(o).length + ' a fiscalizar', I.rep && plural(I.rep, 'reprovado', 'reprovados'), I.bad && plural(I.bad, 'não executado', 'não executados')].filter(Boolean).join(', ')), acoes: [{ tx: 'Abrir o Início', h: 'inicio' }] };
  },
  obra(q, E) {
    if (E.obras.length === 1 && /^(me )?(abr|mostr|ver\b|va\b|vai\b|ir\b|leva)/.test(q)) return { t: `Abrindo a obra ${E.obras[0].projeto}.`, vai: 'obra-' + E.obras[0].id, L: pgLista(E.obras, (o, I) => pgDe(I.exec, I.tot) + ' postes') };
    let L = pgFiltra(ativasIni(), E), tx = 'em andamento'; const hist = qtdHistorico();
    if (/encerrad|concluid|historico|terminad|finalizad/.test(q)) return { t: `<b>${plural(hist, 'obra encerrada', 'obras encerradas')}</b> no histórico.`, acoes: [{ tx: 'Abrir o histórico', h: 'historico' }] };
    if (/execucao|andando|rodando/.test(q)) { L = L.filter(o => S.idx[o.id].etapa === 'execucao'); tx = 'em execução' }
    else if (/executad|pront/.test(q)) { L = L.filter(o => ['executada', 'medida'].includes(S.idx[o.id].etapa)); tx = 'com todos os postes executados' }
    else if (/empenhad/.test(q)) { if (E.per) { L = L.filter(o => o.empenhoEm >= E.per.de && o.empenhoEm <= E.per.ate); tx = 'empenhada' + (L.length === 1 ? '' : 's') + ' ' + E.per.tx } else { L = L.filter(o => S.idx[o.id].etapa === 'empenhada'); tx = L.length === 1 ? 'empenhada, sem início' : 'empenhadas, sem início' } }
    else if (/\b(mt|bt)\b/.test(q)) { const k = q.match(/\b(mt|bt)\b/)[1].toUpperCase(); L = L.filter(o => (tipoRedeObra(o) || {}).tx && tipoRedeObra(o).tx.includes(k)); tx = 'com rede ' + k }
    return { t: L.length ? `<b>${plural(L.length, 'obra', 'obras')}</b> ${tx} ${pgOnde(E)}.`.replace(' .', '.') : `Nenhuma obra ${tx} ${pgOnde(E)}.`.replace(' .', '.'), L: pgLista(L, (o, I) => pgDe(I.exec, I.tot) + ' postes') };
  }
};

/* ===================== a caixa de perguntas ===================== */
const PG_EX = () => {
  const A = ativasIni(), e = (A.find(o => o.empreiteira) || {}).empreiteira, o = (A.find(x => S.idx[x.id].exec && S.idx[x.id].pct < 1) || A[0] || {}).projeto;
  if (!mod('campo')) return ['O que vence nos próximos 15 dias?', 'Quais obras estão vencidas?', e && souCopel() && `Quantas US tem na ${e}?`, 'Onde tem trafo para instalar?', o && `Qual a chave da ${o}?`, 'Em que dias choveu este mês?', o && `Onde fica a ${o}?`].filter(Boolean);
  return [e && souCopel() && `Quantos postes faltam na ${e}?`, 'Quais obras vão atrasar?', o && `Quando termina a ${o}?`, 'O que vence nos próximos 15 dias?', souCopel() ? 'Quem executou mais este mês?' : 'Quantos postes fizemos este mês?', 'Onde tem trafo para instalar?', o && `Qual a chave da ${o}?`, 'O que está pendente?'].filter(Boolean);
};
function pgRespHtml(R) {
  if (!R) return '';
  const mx = Math.max(1, ...(R.barras || []).map(b => b.v));
  return `<div class="pg-r"><p class="pg-t">${R.t}</p>${R.sub ? `<p class="pg-s">${R.sub}</p>` : ''}
    ${R.barras && R.barras.length ? `<div class="pg-b">${R.barras.map(b => `<div><span>${esc(b.n)}</span><i><u style="width:${b.v / mx * 100}%"></u></i><b>${esc(b.tx)}</b></div>`).join('')}</div>` : ''}
    ${R.tempo && R.tempo.length ? linhaDoTempo(R.tempo.slice(0, 10), { cls: 'mini' }) : ''}
    ${R.L && R.L.length && !(R.tempo && R.tempo.length > 1) ? `<div class="pg-l">${R.L.slice(0, 12).map(({ o, d }) => `<button type="button" data-o="${esc(o.id)}">${tracado(o, { w: 104, h: 34 })}<span><b>${esc(o.projeto)}</b><small>${esc([o.empreiteira, o.municipio].filter(Boolean).join(', '))}</small></span><em>${d || ''}</em></button>`).join('')}${R.L.length > 12 ? `<p class="pg-s">e mais ${R.L.length - 12}.</p>` : ''}</div>` : ''}
    ${R.acoes && R.acoes.length ? `<div class="pg-a">${R.acoes.map(a => a.url ? `<a class="btn sm" target="_blank" rel="noopener" href="${esc(a.url)}">${esc(a.tx)}</a>` : `<a class="btn sm" href="#${esc(a.h)}">${esc(a.tx)}</a>`).join('')}</div>` : ''}</div>`;
}
/** Liga uma caixa de pergunta: campo, microfone e o painel com a resposta. */
function ligarPergunta(cx) {
  const inp = $('input', cx), pn = $('.pg-pn', cx), mic = $('.pg-mic', cx); let tm = null;
  const abre = () => { cx.classList.add('on'); pn.hidden = false }, fecha = () => { cx.classList.remove('on'); pn.hidden = true };
  const exemplos = () => { pn.innerHTML = `<div class="pg-ex"><p>Pergunte como você falaria. Por exemplo:</p>${PG_EX().map(t => `<button type="button" data-ex="${esc(t)}">${esc(t)}</button>`).join('')}</div>`; $$('[data-ex]', pn).forEach(b => b.onclick = () => { inp.value = b.dataset.ex; responde(true) }) };
  const responde = ja => {
    const t = inp.value.trim(); if (!t) { exemplos(); abre(); return }
    const R = perguntar(t); if (ja && R && R.vai) { inp.value = ''; inp.blur(); fecha(); go(R.vai); return }
    pn.innerHTML = pgRespHtml(R); abre();
    if (R && R.nao) { pn.insertAdjacentHTML('beforeend', `<div class="pg-ex">${PG_EX().slice(0, 5).map(t => `<button type="button" data-ex="${esc(t)}">${esc(t)}</button>`).join('')}</div>`); $$('[data-ex]', pn).forEach(b => b.onclick = () => { inp.value = b.dataset.ex; responde(true) }) }
    $$('[data-o]', pn).forEach(b => b.onclick = () => { fecha(); inp.blur(); abrirObraIni(b.dataset.o) });
    $$('.pg-a a', pn).forEach(a => a.addEventListener('click', () => { fecha(); inp.blur() }));
  };
  inp.onfocus = () => { inp.value.trim() ? responde() : (exemplos(), abre()) };
  inp.oninput = () => { clearTimeout(tm); tm = setTimeout(() => { const t = inp.value.trim(); if (!t) return exemplos(); if (t.length > 3) responde() }, 260) };
  inp.onkeydown = e => { if (e.key === 'Enter') { clearTimeout(tm); responde(true) } else if (e.key === 'Escape') { inp.blur(); fecha() } };
  document.addEventListener('pointerdown', e => { if (!cx.contains(e.target)) fecha() });
  const Fala = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (mic) {
    if (!Fala) mic.hidden = true;
    else mic.onclick = () => {
      let r; try { r = new Fala() } catch (e) { mic.hidden = true; return } r.lang = 'pt-BR'; r.interimResults = true; mic.classList.add('on'); inp.value = ''; inp.placeholder = 'Pode falar…'; abre(); pn.innerHTML = '<div class="pg-ex"><p>Ouvindo…</p></div>';
      const fim = () => { mic.classList.remove('on'); inp.placeholder = inp.dataset.ph || '' };
      r.onresult = e => { inp.value = [...e.results].map(x => x[0].transcript).join(' '); if (e.results[e.results.length - 1].isFinal) { fim(); responde(true) } };
      r.onerror = e => { fim(); if (/not-allowed|service/.test(e.error)) { toast('O microfone está bloqueado neste navegador. Digite a pergunta.', 1); exemplos() } }; r.onend = fim;
      try { r.start() } catch (e) { fim() }
    };
  }
  return { fecha, foca: () => { inp.focus(); inp.select() }, faz: t => { inp.value = t; responde(true) } };
}
