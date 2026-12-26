// The simulations of the items in a side-by-side comparison, one beside another under the comparison table, played
// together by one button (user request 2026-12-23): strike simulations run on one clock from the moment the stratagems
// land, on maps of one scale, and recoil simulations fire at the same moment. Each is the detail's own element in its
// compact form (strike-sim.js, recoil-sim.js: data-compact), with the detail's default choices.
import { L } from '../core/i18n.js';
import { raw, escape } from './dom.js';
import { syncStrikeSims } from './strike-clock.js';
import { hasRecoilSim } from './recoil-sim.js';

// entries: [{ name, strike: stratagem id or null, recoil: weapon key ('gear/<id>', 'arsenal/<id>') or null }], in the
// comparison's column order. '' when fewer than two of them have a simulation: one alone compares with nothing.
export function compareSimsBlock(entries) {
  const sims = entries.map(({ name, strike, recoil }) => ({ name, strike, recoil: recoil && hasRecoilSim(recoil) ? recoil : null }));
  if (sims.filter(sim => sim.strike || sim.recoil).length < 2) return '';
  const strikes = sims.some(sim => sim.strike), recoils = sims.some(sim => sim.recoil);
  const cell = sim => `<div class="compare-sims-cell"><h4>${escape(sim.name)}</h4>${
    sim.strike ? `<small>${L('폭격 시뮬레이션', 'Strike simulation')}</small><strike-sim class="strike-sim" data-id="${escape(sim.strike)}" data-compact></strike-sim>`
    : sim.recoil ? `<small>${L('반동 시뮬레이션', 'Recoil simulation')}</small><recoil-sim class="recoil-sim" data-key="${sim.recoil}" data-compact></recoil-sim>`
    : `<p class="faint">${L('시뮬레이션 없음', 'No simulation')}</p>`}</div>`;
  const notes = [
    strikes ? L('폭격 시뮬레이션은 스트라타젬이 땅에 닿은 순간부터 같은 시계로 재생하고, 지도 축척은 모두 같습니다. 투척 거리 45m 기준이며 함선 모듈은 목록의 설정을 따릅니다.', 'Strike simulations play on one clock from the moment the stratagems land, on maps of one scale: a 45 m throw, with the list\'s ship module choice.') : '',
    recoils ? L('반동 시뮬레이션은 서서 조준한 기본 설정으로 동시에 발사합니다.', 'Recoil simulations fire together with their default choices, standing and aimed.') : '',
  ].filter(Boolean).join(' ');
  const what = strikes && recoils ? ['자세나 투척 거리', 'the stance or the throw distance'] : strikes ? ['투척 거리나 함선 모듈', 'the throw distance or the ship modules'] : ['자세나 부착물', 'the stance or the attachments'];
  return raw(`<section class="compare-sims" data-compare-sims>
    <div class="compare-sims-head"><h3>${L('시뮬레이션', 'Simulations')}</h3>
      <button class="button small primary" type="button" data-sims-play>${playLabel(strikes)}</button><output></output></div>
    <div class="compare-sims-grid" style="--cols:${sims.length}">${sims.map(cell).join('')}</div>
    <p class="caption">${notes} ${L(`${what[0]} 같은 선택은 위 표의 이름을 눌러 상세에서 바꿀 수 있습니다.`, `Choices such as ${what[1]} can be changed in an item's details: pick its name in the table above.`)}</p>
  </section>`);
}
const playLabel = strikes => (strikes ? L('모두 재생', 'Play all') : L('모두 발사', 'Fire all'));

// One playback per comparison: the strike simulations' shared clock (t, s after the stratagems land).
const playing = new WeakMap();
function stop(box) {
  cancelAnimationFrame(playing.get(box));
  playing.delete(box);
  const button = box.querySelector('[data-sims-play]');
  if (button) button.textContent = playLabel(!!box.querySelector('strike-sim'));
}
function play(box) {
  const strikes = [...box.querySelectorAll('strike-sim')].filter(sim => sim.built);
  const output = box.querySelector('.compare-sims-head output');
  for (const sim of box.querySelectorAll('recoil-sim')) if (sim.built) sim.fire();
  if (!strikes.length) return;
  // A new random layout for each, then one clock for all of them.
  const end = syncStrikeSims(strikes, true);
  box.querySelector('[data-sims-play]').textContent = L('정지', 'Stop');
  let t = 0, last = performance.now();
  const tick = now => {
    if (!box.isConnected) { playing.delete(box); return; }
    t = Math.min(end, t + Math.min(0.1, (now - last) / 1000)); last = now;
    for (const sim of strikes) sim.setTime(t);
    output.textContent = L(`${t.toFixed(1)} / ${end}초`, `${t.toFixed(1)} / ${end} s`);
    if (t >= end) { stop(box); return; }
    playing.set(box, requestAnimationFrame(tick));
  };
  playing.set(box, requestAnimationFrame(tick));
}
globalThis.document?.addEventListener('click', event => {
  const button = event.target.closest?.('[data-sims-play]');
  const box = button?.closest('[data-compare-sims]');
  if (!box) return;
  if (playing.has(box)) stop(box); else play(box);
});
