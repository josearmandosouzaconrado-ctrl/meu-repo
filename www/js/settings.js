/*
 * settings.js — opções do jogador (menu OPÇÕES), persistidas em localStorage.
 *   sound:     som ligado/desligado
 *   vibration: vibração háptica nos toques e explosões
 *   quality:   'auto' | 2 (alta) | 1 (média) | 0 (baixa) — resolução interna e partículas
 * `vibrate()` é o único ponto do jogo que chama a vibração (respeita a opção).
 */
const KEY = 'linha-de-frente.opts';
const DEFAULTS = { sound: true, vibration: true, quality: 'auto' };

export const settings = { ...DEFAULTS };
try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* modo privado */ }

export function saveSettings() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* modo privado */ }
}

export function vibrate(pattern) {
  if (!settings.vibration) return;
  try { navigator.vibrate?.(pattern); } catch { /* sem vibração */ }
}

/** Aplica a qualidade escolhida ao engine (auto = adaptativa pelo FPS). */
export function applyQuality(engine) {
  if (settings.quality === 'auto') { engine.enableAutoQuality(); engine.setQuality(2); }
  else engine.setQuality(settings.quality | 0, true);
}
