/* Barra do ambiente de desenvolvimento: versão, o que mudou, entrar como cada papel e reiniciar os dados de teste. */
(function () {
  'use strict';
  const css = `#devbar{position:fixed;left:10px;bottom:10px;z-index:99999;font:13px/1.4 Inter,system-ui,sans-serif}@media(max-width:640px){#devbar{bottom:84px;left:8px;opacity:.92}#devbar #devbt{padding:4px 9px!important;font-size:11px!important}}
#devbar>button{background:#111827;color:#fff;border:0;border-radius:999px;padding:8px 14px;font-weight:700;box-shadow:0 4px 14px #0004;cursor:pointer}
#devbar>button i{font-style:normal;color:#fbbf24}
#devpn{display:none;position:absolute;left:0;bottom:44px;width:min(380px,92vw);max-height:72vh;overflow:auto;background:#fff;color:#111827;border-radius:14px;box-shadow:0 12px 40px #0005;padding:14px}
#devpn.on{display:block}#devpn h4{margin:12px 0 6px;font-size:13px}#devpn h4:first-child{margin-top:0}
#devpn ul{margin:0;padding-left:18px}#devpn li{margin:3px 0}
#devpn .k{display:flex;align-items:center;gap:8px;width:100%;text-align:left;background:#f3f4f6;border:0;border-radius:8px;padding:7px 9px;margin:3px 0;cursor:pointer;font:inherit;color:inherit}
#devpn .k b{font-family:ui-monospace,monospace;font-size:12px}#devpn .k span{color:#6b7280;font-size:12px}
#devpn .rz{margin-top:12px;width:100%;background:#fee2e2;color:#991b1b;border:0;border-radius:8px;padding:9px;font-weight:700;cursor:pointer}
#devpn .nt{color:#6b7280;font-size:12px;margin-top:8px}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const el = document.createElement('div'); el.id = 'devbar';
  el.innerHTML = `<button id="devbt" type="button">DESENVOLVIMENTO <i>v${esc(window.VERSAO_DEV || '')}</i></button><div id="devpn"></div>`;
  document.body.appendChild(el);
  const pn = el.querySelector('#devpn');
  el.querySelector('#devbt').onclick = () => { pn.classList.toggle('on'); if (pn.classList.contains('on')) montar() };
  async function montar() {
    let M = { versao: '', mudancas: [] }; try { M = await (await fetch('./dev/mudancas.json', { cache: 'no-store' })).json() } catch (e) { }
    await DEV.pronto;
    const ch = (DEV.sheet('chaves') || []).slice(1).filter(r => r[0] && String(r[4] || 'SIM').toUpperCase() !== 'NÃO');
    pn.innerHTML = `<h4>Nesta versão (${esc(M.versao)})</h4><ul>${(M.mudancas || []).map(m => `<li>${esc(m)}</li>`).join('')}</ul>
      <h4>Entrar como</h4>${ch.map(r => `<button class="k" type="button" data-c="${esc(r[0])}"><b>${esc(r[0])}</b><span>${esc(r[3] || r[2] || '')} · ${esc(r[1])}${r[2] && r[3] ? ' · ' + esc(r[2]) : ''}</span></button>`).join('')}
      <h4>Rede Copel (ponte)</h4>
      <div class="nt" style="margin-top:0">As obras de teste já vêm com a rede. Para obras que você empenhar aqui: 1) copie o pedido; 2) no PC da Copel rode <b>python ponte.py --dev</b> na pasta da ponte; 3) importe o arquivo <b>resposta_dev.json</b> que ela gerar.</div>
      <button class="k" type="button" id="devped"><b>1. Copiar pedido para a ponte</b><span id="devpedn"></span></button>
      <label class="k" style="cursor:pointer"><b>3. Importar resposta da ponte</b><span>resposta_dev.json</span><input type="file" id="devresp" accept=".json,application/json" style="display:none"></label>
      <div class="nt" id="devpmsg"></div>
      <details style="margin-top:6px"><summary style="cursor:pointer;font-size:12px;font-weight:700">Situação de cada obra</summary><ul id="devdiag" style="font-size:12px;padding-left:16px"></ul></details>
      <button class="rz" type="button" id="devrz">Reiniciar os dados de teste</button>
      <div class="nt">Ambiente só de testes: roda o servidor de verdade dentro do navegador, com planilha e Drive simulados. Os dados ficam só neste navegador. A rede Copel (chave, mapa) vem dos dados de teste de Ventania, sem a ponte.</div>`;
    pn.querySelectorAll('[data-c]').forEach(b => b.onclick = () => {
      try { sessionStorage.setItem('devLogin', b.dataset.c); Object.keys(localStorage).filter(k => k.startsWith('desenvolvimento:')).forEach(k => localStorage.removeItem(k)) } catch (e) { }
      location.hash = ''; location.reload();
    });
    try { pn.querySelector('#devdiag').innerHTML = DEV.diagnostico().map(o => `<li><b>${esc(o.projeto)}</b> · <span style="color:${o.ok ? '#15803d' : o.falta ? '#b91c1c' : '#92400e'}">${esc(o.tx)}</span></li>`).join('') || '<li>nenhuma obra ativa</li>' } catch (e) { console.warn(e) }
    try { const p0 = DEV.pedidoPonte(); pn.querySelector('#devpedn').textContent = `${p0.rede.length} obra(s) para a rede · ${p0.chave.length + p0.semChave.length ? p0.semChave.length + ' sem chave' : 'nenhuma sem chave'}` } catch (e) { }
    pn.querySelector('#devped').onclick = async () => {
      const msg = pn.querySelector('#devpmsg');
      try { const p = DEV.pedidoPonte(); await navigator.clipboard.writeText(JSON.stringify(p)); msg.textContent = p.rede.length || p.semChave.length ? `Pedido copiado (${p.rede.length} obra(s) para a rede). Agora rode python ponte.py --dev no PC da Copel.` : 'Pedido copiado, mas não há nenhuma obra para a ponte: veja "Situação de cada obra".' }
      catch (e) { msg.textContent = 'Não deu para copiar aqui: ' + e.message }
    };
    pn.querySelector('#devresp').onchange = async e => {
      const msg = pn.querySelector('#devpmsg'), f = e.target.files[0]; if (!f) return;
      try {
        const R = DEV.respostaPonte(JSON.parse(await f.text()));
        if (!R.itens) { msg.innerHTML = '<b style="color:#b91c1c">O arquivo veio vazio:</b> a ponte não achou nenhuma obra para processar. Abra "Situação de cada obra" abaixo para ver o motivo de cada uma.'; e.target.value = ''; pn.querySelector('details').open = true; return }
        msg.textContent = `Gravado: rede de ${R.rede} obra(s), chave de ${R.chave}${R.erros.length ? ' · ' + R.erros.length + ' erro(s): ' + R.erros.slice(0, 3).join('; ') : ''}. Recarregando…`; setTimeout(() => location.reload(), 1500)
      }
      catch (err) { msg.textContent = 'Erro: ' + err.message }
    };
    pn.querySelector('#devrz').onclick = async e => {
      const b = e.currentTarget;
      if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = 'Clique de novo para confirmar (apaga o que você fez aqui)'; return }
      b.textContent = 'Reiniciando…'; await DEV.reiniciar();
    };
  }
  // entra sozinho com o código escolhido em "Entrar como"
  let c = null; try { c = sessionStorage.getItem('devLogin') } catch (e) { }
  if (c) {
    const t0 = Date.now();
    const iv = setInterval(() => {
      const cod = document.getElementById('cod'), btn = document.getElementById('entrar');
      if (cod && btn) { clearInterval(iv); try { sessionStorage.removeItem('devLogin') } catch (e) { } cod.value = c; btn.click() }
      else if (Date.now() - t0 > 8000) clearInterval(iv);
    }, 150);
  }
})();
