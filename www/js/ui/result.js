/*
 * ui/result.js — tela de fim de partida/capítulo (VITÓRIA / DERROTA) sobre o
 * campo de batalha: título datilografado, resumo e dois botões grandes
 * (jogar de novo · menu principal). DOM simples, fora do canvas.
 */
import { vibrate } from '../settings.js';

export class ResultScreen {
  constructor() {
    const el = (this.el = document.createElement('div'));
    el.id = 'result';
    el.hidden = true;
    el.innerHTML = '<div class="box"><b class="tt"></b><p class="sb"></p><p class="st"></p><div class="bt"><button type="button" class="again"></button><button type="button" class="menu">MENU PRINCIPAL</button></div></div>';
    document.getElementById('hud').appendChild(el);
    this.onRetry = null;
    this.onMenu = null;
    el.querySelector('.again').addEventListener('click', (e) => { e.preventDefault(); vibrate(10); this.hide(); this.onRetry?.(); });
    el.querySelector('.menu').addEventListener('click', (e) => { e.preventDefault(); vibrate(10); this.hide(); this.onMenu?.(); });
  }

  show({ title, sub = '', stats = '', win = true, retry = 'JOGAR DE NOVO' }) {
    const el = this.el;
    el.querySelector('.tt').textContent = title;
    el.querySelector('.sb').textContent = sub;
    el.querySelector('.st').textContent = stats;
    el.querySelector('.again').textContent = retry;
    el.classList.toggle('win', !!win);
    el.hidden = false;
  }

  hide() { this.el.hidden = true; }
  get visible() { return !this.el.hidden; }
}
