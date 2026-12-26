/* Barra do ambiente de desenvolvimento: versão, o que mudou, entrar como cada papel e reiniciar os dados de teste. */
(function () {
  'use strict';
  const css = `#devbar{position:fixed;left:16px;bottom:14px;z-index:300;font:14.5px/1.4 Atkinson,system-ui,sans-serif}
#devbar>button{background:#fdf3d3;color:#7a5600;border:0;border-radius:8px;padding:8px 13px;font:inherit;font-weight:650;cursor:pointer}#devbar>button i{font-style:normal}
body:not(:has(.login)) #devbar>button{display:none}
.ambtag{cursor:pointer}
@media(max-width:760px){body:not(:has(.login)) #devbar{left:50%;bottom:auto;top:0;transform:translateX(-50%)}body:not(:has(.login)) #devbar>button{display:block;font-size:11px;line-height:1.2;padding:1px 12px 3px;border-radius:0 0 8px 8px;background:#e0a100;color:#1e1e1c;white-space:nowrap}body:has(.cr) #devbar{display:none}}
#devpn{display:none;position:fixed;right:16px;top:76px;width:min(420px,calc(100vw - 24px));max-height:calc(100vh - 100px);overflow:auto;background:#fff;color:#1e1e1c;border:1px solid #dededb;border-radius:14px;box-shadow:0 18px 50px -12px #0006;padding:16px;font:14.5px/1.4 Atkinson,system-ui,sans-serif;z-index:301}
body:has(.login) #devpn{right:auto;left:16px;top:auto;bottom:64px}@media(max-width:760px){#devpn{right:12px;left:12px;top:72px;width:auto}}
#devpn.on{display:block}#devpn h4{margin:16px 0 6px;font-size:15.5px}#devpn h4:first-child{margin-top:0}
#devpn ul{margin:0;padding-left:18px}#devpn li{margin:3px 0}
#devpn .k{display:flex;align-items:center;gap:8px;width:100%;text-align:left;background:#f5f5f4;border:0;border-radius:8px;padding:9px 11px;margin:3px 0;cursor:pointer;font:inherit;color:inherit}
#devpn .k.on{background:#1e1e1c;color:#fff}#devpn .k.on span{color:#ffffffc0}#devpn .k b{font-size:14.5px}#devpn .k span{color:#5d5f60;font-size:13.5px}
#devpn .rz{margin-top:12px;width:100%;background:#fee2e2;color:#991b1b;border:0;border-radius:8px;padding:9px;font-weight:700;cursor:pointer}
#devpn .nt{color:#5d5f60;font-size:13px;margin-top:8px}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const el = document.createElement('div'); el.id = 'devbar';
  el.innerHTML = `<button id="devbt" type="button">Ambiente de teste <i>v${esc(window.VERSAO_DEV || '')}</i></button>`;
  document.body.appendChild(el); const pn = document.createElement('div'); pn.id = 'devpn'; document.body.appendChild(pn);   // fora do botão: o celular desloca a barra e levaria o quadro junto
  const abre = () => { pn.classList.toggle('on'); if (pn.classList.contains('on')) montar() };
  el.querySelector('#devbt').onclick = abre;
  const tag = document.querySelector('#topo .ambtag'); if (tag) { tag.textContent = 'Ambiente de teste v' + (window.VERSAO_DEV || ''); tag.title = 'O que mudou, entrar como outro perfil e reiniciar os dados'; tag.onclick = abre }
  document.addEventListener('pointerdown', e => { if (pn.classList.contains('on') && !pn.contains(e.target) && !el.contains(e.target) && e.target !== tag) pn.classList.remove('on') });
  async function montar() {
    let M = { versao: '', mudancas: [] }; try { M = await (await fetch('./dev/mudancas.json', { cache: 'no-store' })).json() } catch (e) { }
    await DEV.pronto;
    const PAPEL = { gestor: 'gestão', 'supervisor empreiteira': 'supervisão', 'dono empreiteira': 'dono', empreiteira: 'código geral da empreiteira' };
    const ETAPAS = [['Só Obras', 'próxima etapa', []], ['Obras e Campo', 'fotos e aprovação', ['campo']], ['Mais PDE e PLV', 'desligamentos', ['campo', 'pde']], ['Tudo ligado', 'medição e modificação', ['campo', 'pde', 'medicao', 'mods']]];
    const cfg = (DEV.sheet('config') || []).find(r => r[0] === 'modulos'); let ligados = ['campo', 'pde', 'medicao', 'mods']; try { const M = JSON.parse(cfg[1]); ligados = ligados.filter(k => M[k] === 'todas') } catch (e) { }
    const agora = ETAPAS.findIndex(e => e[2].join() === ligados.join());
    const ch = (DEV.sheet('chaves') || []).slice(1).filter(r => r[0] && String(r[4] || 'SIM').toUpperCase() !== 'NÃO');
    pn.innerHTML = `<h4>Entrar como</h4>${ch.map(r => `<button class="k" type="button" data-c="${esc(r[0])}"><b>${esc(r[3] || r[2] || r[0])}</b><span>${esc(PAPEL[r[1]] || r[1])}${r[2] && r[3] ? ', ' + esc(r[2]) : ''}</span></button>`).join('')}
      <h4>Ver como fica em cada etapa</h4><p class="nt" style="margin:0 0 6px">Liga só os módulos daquela etapa e recarrega. É a mesma chave que o gestor tem em Conta.</p>${ETAPAS.map(([n, d, m], i) => `<button class="k${i === agora ? ' on' : ''}" type="button" data-et="${i}"><b>${n}</b><span>${i === agora ? 'você está aqui' : d}</span></button>`).join('')}
      <h4>O que mudou na ${esc(M.versao)}</h4><ul>${(M.mudancas || []).slice(0, 14).map(m => `<li>${esc(m)}</li>`).join('')}</ul>
      <h4>Rede Copel (ponte)</h4>
      <div class="nt" style="margin-top:0">As obras de teste já vêm com a rede. Para obras que você empenhar aqui: 1) copie o pedido; 2) no PC da Copel rode <b>python ponte.py --dev</b> na pasta da ponte; 3) importe o arquivo <b>resposta_dev.json</b> que ela gerar.</div>
      <button class="k" type="button" id="devped"><b>1. Copiar pedido para a ponte</b><span id="devpedn"></span></button>
      <label class="k" style="cursor:pointer"><b>3. Importar resposta da ponte</b><span>resposta_dev.json</span><input type="file" id="devresp" accept=".json,application/json" style="display:none"></label>
      <div class="nt" id="devpmsg"></div>
      <details style="margin-top:6px"><summary style="cursor:pointer;font-size:12px;font-weight:700">Situação de cada obra</summary><ul id="devdiag" style="font-size:12px;padding-left:16px"></ul></details>
      <button class="rz" type="button" id="devrz">Reiniciar os dados de teste</button>
      <div class="nt">Ambiente só de testes: roda o servidor de verdade dentro do navegador, com planilha e Drive simulados. Os dados ficam só neste navegador. A rede Copel (chave, mapa) vem dos dados de teste de Ventania, sem a ponte.</div>`;
    pn.querySelectorAll('[data-et]').forEach(b => b.onclick = () => {
      const m = {}; ETAPAS[+b.dataset.et][2].forEach(k => m[k] = 'todas'); b.querySelector('span').textContent = 'abrindo…'; DEV.api('salvarModulos', { modulos: m }); setTimeout(() => { location.hash = '#inicio'; location.reload() }, 900);
    });
    pn.querySelectorAll('[data-c]').forEach(b => b.onclick = () => {
      try { sessionStorage.setItem('devLogin', b.dataset.c); Object.keys(localStorage).filter(k => k.startsWith('desenvolvimento:')).forEach(k => localStorage.removeItem(k)) } catch (e) { }
      location.hash = ''; location.reload();
    });
    try { pn.querySelector('#devdiag').innerHTML = DEV.diagnostico().map(o => `<li><b>${esc(o.projeto)}</b> <span style="color:${o.ok ? '#15803d' : o.falta ? '#b91c1c' : '#92400e'}">${esc(o.tx)}</span></li>`).join('') || '<li>nenhuma obra ativa</li>' } catch (e) { console.warn(e) }
    try { const p0 = DEV.pedidoPonte(); pn.querySelector('#devpedn').textContent = `${p0.rede.length} obra(s) para a rede, ${p0.chave.length + p0.semChave.length ? p0.semChave.length + ' sem chave' : 'nenhuma sem chave'}` } catch (e) { }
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
        msg.textContent = `Gravado: rede de ${R.rede} obra(s), chave de ${R.chave}${R.erros.length ? ', ' + R.erros.length + ' erro(s): ' + R.erros.slice(0, 3).join('; ') : ''}. Recarregando…`; setTimeout(() => location.reload(), 1500)
      }
      catch (err) { msg.textContent = 'Erro: ' + err.message }
    };
    pn.querySelector('#devrz').onclick = async e => {
      const b = e.currentTarget;
      if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = 'Clique de novo para confirmar (apaga o que você fez aqui)'; return }
      b.textContent = 'Reiniciando…'; await DEV.reiniciar();
    };
  }
  // tela de entrada: atalhos para testar como cada pessoa
  const atalhos = () => {
    const cx = document.querySelector('.login .card'); if (!cx || cx.querySelector('#devat')) return;
    const d = document.createElement('div'); d.id = 'devat'; d.style.cssText = 'margin-top:26px;border-top:1px solid #dededb;padding-top:18px';
    d.innerHTML = '<p style="font-weight:650;margin-bottom:10px">Ambiente de teste: entre como</p>' + [['CEP-GEST-0001', 'Gestora'], ['CEP-FISC-0001', 'Fiscal'], ['CEP-SUPE-0001', 'Supervisora da empreiteira'], ['CEP-ENCA-0001', 'Encarregado']].map(([c, t]) => `<button type="button" class="btn sm" style="width:auto;margin:0 8px 8px 0" data-at="${c}">${t}</button>`).join('');
    cx.appendChild(d); d.querySelectorAll('[data-at]').forEach(b => b.onclick = () => { const i = document.getElementById('cod'); i.value = b.dataset.at; document.getElementById('entrar').click() });
  };
  new MutationObserver(atalhos).observe(document.getElementById('app'), { childList: true }); atalhos();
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
