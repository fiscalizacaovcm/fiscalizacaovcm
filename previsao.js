/* Previsão de término: em que dia cada obra acaba e quais vão passar do prazo.
 * Conta em dias úteis (sem sábado, domingo e feriado), com os postes que o campo já registrou:
 *   1. obra em andamento: ritmo dela (metade desde o começo, metade dos últimos 10 dias úteis);
 *   2. obra que ainda não começou: ritmo da empreiteira nas outras obras;
 *   3. poste com PDE/PLV marcado: vale a data do PDE.
 * Nada é inventado: quando falta base, a previsão diz de onde veio o número. */
'use strict';

/** Dias úteis depois de a, até b (inclusive). Negativo quando b vem antes de a. */
function uteisEntre(a, b, ex) {
  if (!a || !b || a === b) return 0;
  const inv = b < a, [i, f] = inv ? [b, a] : [a, b]; let n = 0, d = new Date(i + 'T12:00:00Z');
  for (let k = 0; k < 1500; k++) { d = new Date(d.getTime() + 864e5); const s = isoU(d); if (s > f) break; if (diaUtil(s, ex)) n++ }
  return inv ? -n : n;
}
const extrasDe = o => prazos(o.pref).feriadosExtras;

/** Ritmo de uma obra: postes por dia útil. null se ela ainda não tem poste executado. */
const MEMO_R = new WeakMap(), MEMO_P = new WeakMap(), MEMO_E = { idx: null, m: {} };   // guardam a conta enquanto os registros não mudam (S.idx é refeito a cada mudança)
function ritmoObra(o) {
  const I = S.idx[o.id]; if (!I) return null; const k = MEMO_R.get(I); if (k && k.d === hoje()) return k.r;
  const r = ritmoObra_(o, I); MEMO_R.set(I, { d: hoje(), r }); return r;
}
function ritmoObra_(o, I) {
  const dias = Object.keys(I.porDia).sort(), n = dias.reduce((s, d) => s + I.porDia[d], 0); if (!n) return null;
  const ex = extrasDe(o), hj = hoje(), ini = dias[0] < hj ? dias[0] : hj;
  const total = Math.max(1, uteisEntre(ini, hj, ex) + (diaUtil(ini, ex) ? 1 : 0));   // do primeiro poste até hoje
  const r1 = n / total;
  if (total <= 10) return { r: r1, r1, dias: total, n };
  const corte = somarUteis(hj, -10, ex), rec = dias.filter(d => d > corte).reduce((s, d) => s + I.porDia[d], 0) / 10;
  return { r: (r1 + rec) / 2, r1, rec, dias: total, n };
}
/** Ritmo médio da empreiteira nas obras que ela já mexeu (postes por dia útil por obra) e a espera entre empenho e 1º poste. */
function ritmoEmpreiteira(emp) {
  if (MEMO_E.idx !== S.idx) { MEMO_E.idx = S.idx; MEMO_E.m = {} } const k = normNome(emp); return k in MEMO_E.m ? MEMO_E.m[k] : (MEMO_E.m[k] = ritmoEmpreiteira_(emp));
}
function ritmoEmpreiteira_(emp) {
  let n = 0, d = 0, obras = 0; const esp = [];
  for (const o of S.obras) {
    if (emp && normNome(o.empreiteira) !== normNome(emp)) continue;
    const r = ritmoObra(o); if (!r) continue;
    const I = S.idx[o.id], U = Object.keys(I.porDia).sort();
    // só o período em que a obra andou (do primeiro ao último poste): obra parada não derruba a média da empresa
    const ativo = Math.max(1, uteisEntre(U[0], U[U.length - 1], extrasDe(o)) + 1);
    n += r.n; d += ativo; obras++;
    if (o.empenhoEm && U[0] > o.empenhoEm) esp.push(uteisEntre(o.empenhoEm, U[0], extrasDe(o)));
  }
  esp.sort((a, b) => a - b);
  return obras ? { r: n / d, obras, espera: esp.length ? esp[esp.length >> 1] : 5 } : null;
}

/** Previsão da obra: { st, fim, fimMin, fimMax, ritmo, precisa, folga, faltam, base } */
function previsao(o) {
  const I = S.idx[o.id]; if (!I) return null; const k = MEMO_P.get(I); if (k && k.d === hoje() && k.pz === o.prazo) return k.V;
  const V = previsao_(o, I); MEMO_P.set(I, { d: hoje(), pz: o.prazo, V }); return V;
}
function previsao_(o, I) {
  const ex = extrasDe(o), hj = hoje(), faltam = Math.max(0, I.tot - I.exec), pz = o.prazo || '';
  const V = { o, faltam, prazo: pz, tot: I.tot, exec: I.exec };
  if (o.status === 'concluida' || (!I.tot && mod('campo', o))) return Object.assign(V, { st: 'fim' });
  // módulo Campo ainda não liberado: o app não sabe o que foi executado, então vale só o prazo
  if (!mod('campo', o)) { const d = pz ? diasAte(pz) : null; return Object.assign(V, { sem: true, fim: pz, dias: d, vencida: d != null && d < 0, diasVenc: d < 0 ? -d : 0, st: d == null ? 'semprazo' : d < 0 ? 'vencida' : d <= 10 ? 'justa' : 'ok' }) }
  if (!faltam) { const dd = Object.keys(I.porDia).sort(); return Object.assign(V, { st: 'executada', fim: dd[dd.length - 1] || hj, folga: pz ? uteisEntre(dd[dd.length - 1] || hj, pz, ex) : null }) }
  // postes que faltam e já têm desligamento marcado
  const pend = (o.postes || []).map(p => 'P' + p.n).filter(k => { const st = I.postes.get(k); return !(st && st.last && EXEC.has(st.last.tipo)) });
  const marcados = {}; todasPdes().filter(d => d.obra === o.id && (d.status === 'aprovado' || d.status === 'solicitado') && String(d.data) >= hj).forEach(d => d.postes.forEach(k => { if (pend.includes(k) && (!marcados[k] || d.data < marcados[k])) marcados[k] = String(d.data) }));
  const datas = Object.values(marcados).sort(), ultPde = datas[datas.length - 1] || '', soltos = pend.length - datas.length;
  const mine = ritmoObra(o); let r, base, ini = hj;
  if (mine) { r = mine.r; base = 'obra' }
  else {
    const e = ritmoEmpreiteira(o.empreiteira), g = e || ritmoEmpreiteira('');
    r = g ? g.r : 1; base = e ? 'empreiteira' : g ? 'geral' : 'padrao';
    const espera = g ? g.espera : 5, jaFoi = o.empenhoEm ? uteisEntre(o.empenhoEm, hj, ex) : 0;
    ini = somarUteis(hj, Math.max(1, espera - jaFoi), ex);
  }
  r = Math.max(r, .03);
  const ate = q => { const f = soltos > 0 ? somarUteis(ini, Math.max(1, Math.ceil(soltos / q)), ex) : ''; return f > ultPde ? f : ultPde };
  const fim = ate(r), prox = pz ? uteisEntre(fim, pz, ex) : null;
  Object.assign(V, {
    fim, fimMin: ate(r * 1.4), fimMax: ate(r * .7), ritmo: r, base: soltos ? base : 'pde', pde: datas.length, ultPde, folga: prox,
    precisa: pz && pz >= hj ? faltam / Math.max(1, uteisEntre(hj, pz, ex) + (diaUtil(hj, ex) ? 1 : 0)) : null,
    vencida: !!pz && pz < hj, diasVenc: pz && pz < hj ? -diasAte(pz) : 0, atraso: pz && fim > pz ? Math.round((new Date(fim + 'T12:00') - new Date(pz + 'T12:00')) / 864e5) : 0
  });
  V.st = !pz ? 'semprazo' : V.vencida ? 'vencida' : fim > pz ? 'atrasa' : prox <= 3 ? 'justa' : 'ok';
  return V;
}
const PREV_RISCO = { vencida: 0, atrasa: 1, justa: 2, semprazo: 3, ok: 4, executada: 5, fim: 6 };
/** Previsões das obras em andamento, as de maior risco primeiro. */
function previsoes(lista) {
  return (lista || ativasIni()).map(previsao).filter(Boolean).sort((a, b) => PREV_RISCO[a.st] - PREV_RISCO[b.st] || (b.atraso || 0) - (a.atraso || 0) || String(a.fim || '').localeCompare(String(b.fim || '')));
}
const MES_C = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
/** 2027-01-12 → "12 jan" (com o ano só quando não é o de agora nem o seguinte próximo). */
function diaCurto(iso) { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return '—'; const longe = Math.abs(+m[1] - +hoje().slice(0, 4)) > 1; return `${+m[3]} ${MES_C[+m[2] - 1]}${longe ? ' ' + m[1] : ''}` }
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
/** Ritmo que uma pessoa entende: "2 postes por dia", "1 poste a cada 3 dias úteis". */
function ritmoTx(r) { if (!r) return ''; if (r >= .95) return `${fmt1(r)} ${r < 1.05 ? 'poste' : 'postes'} por dia útil`; return `1 poste a cada ${Math.max(2, Math.round(1 / r))} dias úteis` }
/** Etiqueta curta para listas e gráficos. */
function prevChip(V) {
  if (!V) return '';
  if (V.sem && V.st !== 'vencida' && V.st !== 'semprazo') return `<span class="chip ${V.st === 'justa' ? 'alt' : ''}">${V.dias ? 'vence em ' + plural(V.dias, 'dia', 'dias') : 'vence hoje'}</span>`;
  const T = { vencida: ['bad', `prazo venceu há ${plural(V.diasVenc, 'dia', 'dias')}`], atrasa: ['bad', `vai passar ${plural(V.atraso, 'dia', 'dias')}`], justa: ['alt', 'no limite'], ok: ['ok', 'dentro do prazo'], semprazo: ['', 'sem prazo'], executada: ['fis', 'postes prontos'], fim: ['', 'encerrada'] }[V.st];
  return `<span class="chip ${T[0]}">${T[1]}</span>`;
}
/** Frase completa da previsão, para a página da obra e para as perguntas. */
function prevFrase(V) {
  if (!V) return '';
  if (V.st === 'fim') return 'Obra encerrada.';
  if (V.sem) return V.st === 'semprazo' ? 'A obra está sem prazo cadastrado.' : V.st === 'vencida' ? `O prazo era ${diaCurto(V.prazo)} e venceu há ${plural(V.diasVenc, 'dia', 'dias')}.` : `O prazo é ${diaCurto(V.prazo)}: ${V.dias ? plural(V.dias, 'dia', 'dias') + ' a partir de hoje' : 'vence hoje'}.`;
  if (V.st === 'executada') return 'Todos os postes já foram executados. Falta a fiscalização e a medição.';
  const base = { obra: `pelo ritmo da equipe nesta obra (${ritmoTx(V.ritmo)})`, empreiteira: `pela média da ${V.o.empreiteira} nas outras obras (${ritmoTx(V.ritmo)})`, geral: `pela média das obras (${ritmoTx(V.ritmo)})`, padrao: 'com 1 poste por dia útil, porque ainda não há histórico', pde: 'pela data do último PDE marcado' }[V.base];
  let t = `Deve terminar por volta de ${diaCurto(V.fim)}, ${base}.`;
  if (V.st === 'vencida') t += ` O prazo era ${diaCurto(V.prazo)}.`;
  else if (V.st === 'atrasa') t += ` O prazo é ${diaCurto(V.prazo)}: passa ${plural(V.atraso, 'dia', 'dias')}.${V.precisa ? ` Para cumprir, precisa de ${ritmoTx(V.precisa)}.` : ''}`;
  else if (V.st === 'justa') t += ` O prazo é ${diaCurto(V.prazo)}: quase sem folga.`;
  else if (V.st === 'ok') t += ` O prazo é ${diaCurto(V.prazo)}: sobram ${plural(V.folga, 'dia útil', 'dias úteis')}.`;
  else t += ' A obra está sem prazo cadastrado.';
  return t;
}

/** Quando cada obra termina: uma linha por obra, do empenho até a previsão, com o prazo marcado. */
function linhaDoTempo(L, op = {}) {
  L = L.filter(V => V.fim && V.st !== 'fim'); if (!L.length) return '<p class="vazio">Nenhuma obra em andamento.</p>';
  const so = L.every(V => V.sem), hj = hoje(), dia = s => Math.round(new Date(s + 'T12:00:00').getTime() / 864e5);
  const ini = V => V.o.empenhoEm && V.o.empenhoEm < hj ? V.o.empenhoEm : hj;
  let a = Math.min(...L.map(V => dia(ini(V)))), b = Math.max(...L.map(V => Math.max(dia(V.fim), V.prazo ? dia(V.prazo) : 0)), dia(hj) + 3);
  a = Math.max(a, dia(hj) - 45); b = Math.min(b + Math.max(2, Math.round((b - a) * .04)), dia(hj) + 150);
  const X = d => Math.max(0, Math.min(100, (d - a) / (b - a) * 100));
  // semanas (ou quinzenas/meses quando o período é longo)
  const passo = b - a > 100 ? 30 : b - a > 45 ? 14 : 7, T = []; let d0 = new Date(a * 864e5 + 432e5); while (d0.getUTCDay() !== 1) d0 = new Date(d0.getTime() + 864e5);
  for (let d = dia(isoU(d0)), u = -99; d < b - 1; d += passo) if (Math.abs(X(d) - X(dia(hj))) > (op.cls ? 15 : 12) && X(d) - u > (op.cls ? 17 : 13) && X(d) < 97) { T.push([X(d), diaCurto(isoU(new Date(d * 864e5 + 432e5)))]); u = X(d) }
  return `<div class="ldt ${op.cls || ''}"><div class="ldt-eixo"><span></span><div class="ldt-t">${T.map(([x, t]) => `<i style="left:${x}%">${t}</i>`).join('')}<i class="hj" style="left:${X(dia(hj))}%">hoje</i></div><span></span></div>
    ${L.map((V, i) => { const x0 = X(dia(ini(V))), xh = X(dia(hj)), xf = X(dia(V.fim)), xp = V.prazo ? X(dia(V.prazo)) : null, pr = V.st === 'executada', se = V.sem;
    return `<button type="button" class="ldt-l ${V.st}" style="--i:${i}" data-o="${esc(V.o.id)}" title="${esc(prevFrase(V))}"><span class="ldt-n"><b>${esc(V.o.projeto)}</b><small>${esc(op.sub ? op.sub(V) : V.o.empreiteira || '')}</small></span>
      <span class="ldt-t"><u class="hj" style="left:${xh}%"></u><u class="fe${se ? ' tp' : ''}" style="left:${x0}%;width:${Math.max(.8, (pr ? xf : xh) - x0)}%"></u>${pr || se ? '' : `<u class="pv" style="left:${xh}%;width:${Math.max(1, xf - xh)}%"></u>`}${xp != null ? `<u class="pz" style="left:${xp}%"></u>` : ''}</span>
      <span class="ldt-f"><b>${pr ? 'pronta' : diaCurto(V.fim)}</b><small>${se && V.st !== 'vencida' ? (V.dias ? plural(V.dias, 'dia', 'dias') : 'hoje') : V.st === 'atrasa' ? '+' + V.atraso + ' d' : V.st === 'vencida' ? 'vencida' : V.st === 'justa' ? 'no limite' : V.st === 'ok' ? 'no prazo' : V.st === 'semprazo' ? 'sem prazo' : ''}</small></span></button>` }).join('')}
    <div class="ldt-leg">${so ? '<span><u class="fe tp"></u>desde o empenho</span>' : '<span><u class="fe"></u>já andou</span><span><u class="pv"></u>previsto</span>'}<span><u class="pz"></u>prazo</span></div></div>`;
}

/** A previsão em uma linha, para a tela; a explicação completa (ritmo, prazo) fica em prevFrase. */
function prevCurta(V) {
  if (!V) return ''; if (V.st === 'fim') return prevFrase(V);
  if (V.sem) return V.st === 'semprazo' ? 'Sem prazo cadastrado.' : V.st === 'vencida' ? `<i class="r">O prazo venceu há ${plural(V.diasVenc, 'dia', 'dias')}.</i>` : `Vence em <b>${diaCurto(V.prazo)}</b>, ${V.dias ? 'daqui a ' + plural(V.dias, 'dia', 'dias') : 'hoje'}.`;
  if (V.st === 'executada') return 'Todos os postes estão prontos.';
  const q = `Termina por volta de <b>${diaCurto(V.fim)}</b>`;
  return { vencida: `<i class="r">O prazo venceu há ${plural(V.diasVenc, 'dia', 'dias')}.</i> ${q}.`, atrasa: `${q}, <i class="r">${plural(V.atraso, 'dia', 'dias')} depois do prazo</i>.`, justa: `${q}, no limite do prazo.`, ok: `${q}, com ${plural(V.folga, 'dia útil', 'dias úteis')} de folga.` }[V.st] || q + '.';
}

/* Datas do eixo: em tela estreita elas se atropelavam. "Hoje" fica sempre; das outras, só as que cabem. */
function arrumarEixos(todos) {
  document.querySelectorAll(todos ? '.ldt' : '.ldt:not([data-ok])').forEach(l => {
    const L = [...l.querySelectorAll('.ldt-eixo .ldt-t i')]; if (!L.length || !l.clientWidth) return; l.dataset.ok = 1; L.forEach(i => i.classList.remove('some'));
    const R = []; [...L.filter(i => i.classList.contains('hj')), ...L.filter(i => !i.classList.contains('hj'))].forEach(i => { const r = i.getBoundingClientRect(), bate = R.some(k => r.left < k.right + 8 && r.right > k.left - 8); i.classList.toggle('some', bate); if (!bate) R.push(r) });
  });
}
{
  let espera = 0; const pede = todos => { if (espera) return; espera = requestAnimationFrame(() => { espera = 0; arrumarEixos(todos) }) };
  new MutationObserver(() => pede()).observe(document.body, { childList: true, subtree: true }); addEventListener('resize', () => { cancelAnimationFrame(espera); espera = 0; pede(true) });
}
