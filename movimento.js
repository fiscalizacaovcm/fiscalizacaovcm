/* Movimento: números que sobem, telas que entram e o desenho da obra que voa do cartão para a página dela.
 * O movimento mostra o que mudou; quem pediu "reduzir movimento" no aparelho vê a mesma tela, parada. */
'use strict';
const semMov = () => { try { return matchMedia('(prefers-reduced-motion:reduce)').matches } catch (e) { return false } };
const SUAVE = 'cubic-bezier(.2,.8,.2,1)';

/** Números que sobem até o valor: <b data-conta>46</b>. O texto final já está na tela; só o caminho é animado. */
function contar(raiz) {
  if (semMov()) return;
  raiz.querySelectorAll('[data-conta]').forEach(e => {
    const fim = e.textContent, v = +e.dataset.conta || numBR(fim); if (!(v > 1)) return;
    const t0 = performance.now(), dur = 700 + Math.min(500, v * 3), fr = t => {
      if (!e.isConnected) return; const f = Math.min(1, Math.max(0, (t - t0) / dur)); if (f >= 1) { e.textContent = fim; return }
      e.textContent = fmt(v * (1 - Math.pow(1 - f, 4))); requestAnimationFrame(fr);
    }; requestAnimationFrame(fr);
  });
}
/** Tela nova: liga as entradas do CSS (.entra) por um instante e solta os números. */
function entrar(el) {
  clearTimeout(entrar.t); el.classList.remove('entra'); if (semMov()) return;
  void el.offsetWidth; el.classList.add('entra'); entrar.t = setTimeout(() => el.classList.remove('entra'), 2000); contar(el);
}
/** O desenho clicado sai do cartão (decolar) e pousa no palco da página seguinte (pousar). */
const VOO = { de: null };
function decolar(el) { VOO.de = el && !semMov() ? { r: el.getBoundingClientRect(), c: el.cloneNode(true), t: Date.now() } : null }
function pousar(alvo) {
  const V = VOO.de; VOO.de = null; if (!V || !alvo || !V.r.width || Date.now() - V.t > 1500) return;
  const a = alvo.getBoundingClientRect(), c = V.c, k = Math.min(a.width / V.r.width, a.height / V.r.height) * .82, x = a.left + (a.width - V.r.width * k) / 2 - V.r.left, y = a.top + (a.height - V.r.height * k) / 2 - V.r.top, la = `translate(${x}px,${y}px) scale(${k})`;
  c.style.cssText = `position:fixed;left:${V.r.left}px;top:${V.r.top}px;width:${V.r.width}px;height:${V.r.height}px;max-width:none;z-index:45;pointer-events:none;transform-origin:0 0`; document.body.appendChild(c);
  c.animate([{ transform: 'none' }, { transform: la, opacity: 1, offset: .72, easing: 'linear' }, { transform: la, opacity: 0 }], { duration: 760, easing: SUAVE, fill: 'forwards' }).onfinish = () => c.remove();
}
/** Troca o conteúdo de um bloco com um empurrão de lado (1 = próximo, -1 = anterior). */
function trocarBloco(el, dir, novo) {
  if (!dir || semMov()) { novo(); return }
  el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-28 * dir}px)` }], { duration: 150, easing: 'ease-in', fill: 'forwards' }).onfinish = e => { e.target.cancel(); if (!el.isConnected) return; novo(); el.animate([{ opacity: 0, transform: `translateX(${36 * dir}px)` }, { opacity: 1, transform: 'none' }], { duration: 420, easing: SUAVE }) };
}
