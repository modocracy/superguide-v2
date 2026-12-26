// Strike simulation on an orbital, Eagle or Buzzard stratagem's detail: a top-down map of where and when the shells or bombs
// land around the thrown stratagem, played back in time (after an hd2-modding prototype, user requests 2026-11-28).
// Inputs: data/strike-sim.js (scripts/build-strike-sim.mjs), from the game data sheets and the game recordings of
// the hd2-modding repository (db/source/game_sheets/strike_measured.json, strike_sim.json).
// Rules:
// - Orbitals: salvo after salvo (shells per salvo and the gaps from the game data); each shell lands at a random spot
//   evenly inside the spread area around the stratagem: a square for the 380, 120, Napalm and Smoke (half side =
//   the game value, x 0.85 with Atmospheric Monitoring; it lines up with the world axes, so it turns with the throw:
//   a random angle each playback), a circle (measured radius) for the Gatling and Walking Barrage; the Walking
//   Barrage moves each salvo away from the Helldiver; the Gatling fires one explosive round in four; the Airburst
//   bursts in the air into 12 fragments each, which land where a recorded call's did, turned by a random angle (the
//   recordings carry no throw direction). A new random layout every time playback starts over.
// - Eagles: the measured drop layout turned to the throw (forward = from the Helldiver towards the stratagem); the
//   strafing run starts at the stratagem and runs away from the Helldiver; the 500 kg lands about 5 m short and its
//   main blast follows 0.8 s later; the Eagle crosses the throw at a right angle (Airstrike, Cluster, Napalm, Smoke,
//   Gas) or comes from behind the Helldiver (500 kg, Strafing Run, Rockets).
// - Buzzards (user request 2026-12-23): the bombs of one recorded call, a new one picked every time playback starts
//   over, placed from the stratagem (forward = the throw) at the times recorded; the Buzzard comes from behind the
//   Helldiver along the throw. The Mini-Nuke's main blast follows its landing as the 500 kg's does. Ship modules
//   change nothing here (whether the Eagle modules apply is not known).
// - Arrival: from the moment the stratagem lands and activates to the first impact. Orbitals: the call-in (activation
//   delay, -1 s with the Targeting Software Upgrade) plus the shell's flight; Eagles: as recorded.
// - Safe distance: how far back from the stratagem, on the side the Helldiver threw from, the knockdown radius stops
//   reaching, plus the 3 m between the camera and the character (the distance shown on the stratagem's beam is the
//   camera's). Random orbital barrages: the square's corner, the farthest shell where one was measured, else the
//   spread radius.
//   Smoke deals no damage: no safe distance.
// - Ship modules follow the list's choice (core/modules.js); the arsenal re-renders the detail when it changes.
// The map draws no shell trajectories (the Super Destroyer's position changes between drops).
// Compact form (data-compact, a side-by-side comparison: compare-sims.js): the numbers, the map and the timeline only,
// no controls of its own; the comparison plays every one of its simulations on one clock (syncStrikeSims) and their
// maps share the smallest scale among them, so their sizes compare.
import { strikeSim } from '../data/strike-sim.js';
import { syncStrikeSims } from './strike-clock.js';
export { syncStrikeSims };
import { orbitals, eagles, buzzards } from '../data/data-offense.js';
import { L, T } from '../core/i18n.js';
import { raw } from './dom.js';
import { modulesOn } from '../core/modules.js';
import { detailDisclosure } from './item-detail.js';
import { tipLabel } from './tips.js';

const DISTS = [30, 45, 60];
// '도착' explains itself on hover or focus (user request 2026-11-28).
const safeLabel = () => String(tipLabel(L('안전 거리', 'Safe distance'), L('던진 자리에서 스트라타젬 반대쪽으로 물러섰을 때 충격파가 닿지 않는 거리에 카메라와 캐릭터 사이 3m를 더한 값으로, 스트라타젬 기둥에 보이는 거리와 비교하는 값.', 'How far back from the stratagem, on the side you threw from, the knockdown stops reaching, plus the 3 m between the camera and the character; compare it with the distance on the stratagem\'s beam.')));
const arrivalLabel = () => String(tipLabel(L('도착', 'Arrives in'), L('스트라타젬이 땅에 닿아 작동한 순간부터 첫 착탄까지의 시간.', 'From the moment the stratagem lands and activates to the first impact.')));
const CAM = 3; // camera behind the character (m)
const GREY = '#8a8c8a'; // a finished impact, as the recoil simulation's older hits
const mid = a => (a[0] + a[1]) / 2;
const round1 = v => Math.round(v * 10) / 10;

function rng(seed) { let x = seed % 2147483647 || 1; return () => (x = x * 16807 % 2147483647) / 2147483647; }
export const salvos = (s, mod) => (mod && s.moreGuns ? s.salvo + 1 : s.salvo);
// Square spread (sq): half side = the game value, x 0.85 with Atmospheric Monitoring. effR is the centre-to-corner
// distance for squares (map frame, safe distance), else the spread radius (measured where one was measured).
export const sqHalf = (s, mod) => round1(s.r * (mod && s.atmos ? 0.85 : 1));
const sqSide = (s, mod) => Math.round(sqHalf(s, mod) * 2);
export const effR = (s, mod) => (s.sq ? sqHalf(s, mod) * Math.SQRT2 : s.rm || s.r);
const spreadText = (s, mod) => (s.sq ? `${sqSide(s, mod)} x ${sqSide(s, mod)}m` : `${effR(s, mod)}m`);
const where = (s, mod) => (s.sq
  ? L(`한 변 <b>${sqSide(s, mod)}m</b> 정사각형 안 무작위 위치에 떨어짐. 정사각형은 동서남북에 맞춰 놓여 던진 방향에 따라 기울기가 달라짐(그림은 그중 한 경우)`,
    `land at random spots within a <b>${sqSide(s, mod)} m</b> square. The square lines up with north, south, east and west, so it sits at a different angle to each throw (one shown)`)
  : L(`탄착 반경 <b>${effR(s, mod)}m</b> 안 무작위 위치에 떨어짐`, `land at random spots within the <b>${effR(s, mod)} m</b> spread radius`));
export const effBlast = (s, mod) => (s.blast && mod && s.dense ? s.blast.map(v => Math.round(v * 11) / 10) : s.blast);
const per = s => (s.n - 1) * s.within + s.between; // one salvo's start to the next
const isSmoke = s => s.smoke || s.kind === 'smoke';

// How far the Airburst's recorded fragments (s.frags: per call, per shell, [x, y] m from the middle of the call's
// impacts; game sheet strike_measured.json, user request 2026-12-23) landed from that middle, nearest first.
export const fragDistances = s => s.frags.flat(2).map(([x, y]) => Math.hypot(x, y)).sort((a, b) => a - b);

// Every impact: t (s after the stratagem lands), x (m, right of the throw line), y (m from the Helldiver along it),
// r0 / r1 (inner / outer blast) and k: hit, air (a blast above or after), pt (fragment or bomblet), dud (no blast),
// open (a Cluster bomb opening). dist = throw distance (m); seed = the random layout.
export function gen(s, { mod = true, dist = 45, seed = 7 } = {}) {
  const out = [], r = rng(seed * 97 + 13);
  if (s.type === 'orbital') {
    const S = salvos(s, mod), P = per(s), t0 = (s.arrival ? mid(s.arrival) : 1) + (mod ? 0 : 1), bl = effBlast(s, mod) || [1, 3], R = effR(s, mod);
    const h = s.sq ? sqHalf(s, mod) : 0;
    if (s.sq) out.rot = r() * Math.PI / 2; // the square's angle to the throw (kept on the sorted array)
    // The Airburst: one recorded call, turned by a random angle.
    const air = s.airburst ? { call: s.frags[Math.floor(r() * s.frags.length)], turn: 2 * Math.PI * r() } : null;
    for (let k = 0; k < S; k++) {
      const cy = dist + (s.move ? s.move * P * k : 0);
      for (let j = 0; j < s.n; j++) {
        let x, y;
        if (s.sq) { const p = (2 * r() - 1) * h, q = (2 * r() - 1) * h, c = Math.cos(out.rot), sn = Math.sin(out.rot); x = p * c - q * sn; y = cy + p * sn + q * c; }
        else { const u = Math.sqrt(r()), a = 2 * Math.PI * r(); x = R * u * Math.cos(a); y = cy + R * u * Math.sin(a); }
        const t = t0 + k * P + j * s.within;
        if (s.gatling && j % 4) { out.push({ t, x, y, r0: 0, r1: 0, k: 'dud' }); continue; }
        if (s.airburst) {
          out.push({ t, x, y, r0: 0, r1: 3, k: 'air' });
          const c = Math.cos(air.turn), sn = Math.sin(air.turn);
          for (const [fx, fy] of air.call[k % air.call.length]) out.push({ t: t + 0.1 + 0.1 * r(), x: fx * c - fy * sn, y: cy + fx * sn + fy * c, r0: s.sub ? s.sub[0] : 0, r1: s.sub ? s.sub[1] : 0, k: 'pt' });
          continue;
        }
        out.push({ t, x, y, r0: bl[0], r1: bl[1], k: 'hit' });
      }
    }
  } else {
    // A Buzzard: one recorded call, its times already counted from the stratagem's landing.
    const drop = s.calls ? s.calls[Math.floor(r() * s.calls.length)] : s.hits;
    const t0 = s.calls ? 0 : mid(s.arrival), bl = s.blast, sh = s.shift || 0;
    // Strafing: the first round on the stratagem, the run centred on the throw line.
    const o = s.kind === 'strafing' ? [0, [...s.hits].sort((p, q) => p[0] - q[0])[0][1], s.hits.reduce((a, h) => a + h[2], 0) / s.hits.length] : [0, 0, 0];
    for (const h of drop) out.push({ t: t0 + h[0], x: -(h[2] - o[2]), y: dist + h[1] - o[1] + sh, r0: bl ? bl[0] : s.sub ? s.sub[0] : 0, r1: bl ? bl[1] : s.sub ? s.sub[1] : 0, k: bl ? 'hit' : 'pt' });
    if (s.late) for (const h of drop) out.push({ t: t0 + h[0] + s.late.delay, x: -(h[2] - o[2]), y: dist + h[1] - o[1] + sh, r0: s.late.blast[0], r1: s.late.blast[1], k: 'air' });
    for (const h of s.open ?? []) out.push({ t: t0 + h[0], x: -h[2], y: dist + h[1] + sh, k: 'open' });
  }
  return out.sort((a, b) => a.t - b.t);
}

// The count shown and its label, and the first and last impact.
export function stats(s, ev, mod = true) {
  const hits = ev.filter(e => e.k !== 'open'), t1 = hits[0].t, t2 = hits.at(-1).t;
  const opens = ev.filter(e => e.k === 'open').length;
  let n = hits.length, lab = s.type === 'orbital' ? L('포탄 수', 'Shells') : s.kind === 'strafing' ? L('탄환 수', 'Rounds') : s.kind === 'rockets' ? L('로켓 수', 'Rockets') : L('폭탄 수', 'Bombs');
  if (s.airburst) { n = salvos(s, mod) * s.n; lab = L(`포탄 수(파편 ${n * 12})`, `Shells (${n * 12} fragments)`); }
  if (s.late) n = hits.filter(e => e.k === 'hit').length; // a landing and its main blast are one bomb
  if (s.kind === 'cluster') { const b = !mod && s.xxl ? opens - 1 : opens; lab = L(`자탄 수(모탄 ${b})`, `Bomblets (${b} bombs)`); }
  if (!mod && s.xxl) n -= s.kind === 'cluster' ? 8 : 1;
  return { n, lab, t1, dur: t2 - t1 };
}

// Safe distance: haz = knockdown radius (or the outer blast), real = how far it reaches towards the Helldiver from
// the stratagem, hud = real + camera, rounded (null for smoke).
export function safety(s, ev, { mod = true, dist = 45 } = {}) {
  if (isSmoke(s)) return { haz: 0, real: 0, hud: null };
  const bl = effBlast(s, mod) || [0, 0];
  const haz = round1((s.stag || (s.late ? s.late.blast[1] : s.sub ? s.sub[1] : bl[1])) * (mod && s.dense ? 1.1 : 1));
  let real;
  if (s.type === 'orbital' && !s.rail) real = (s.reach ? s.reach + effR(s, mod) - (s.rm || s.r) : s.airburst ? Math.ceil(fragDistances(s).at(-1)) : effR(s, mod)) + haz;
  else real = Math.max(haz, ...ev.filter(v => v.k !== 'open').map(v => (Math.abs(v.x) < haz ? -(v.y - dist) + Math.sqrt(haz * haz - v.x * v.x) : 0)));
  return { haz, real, hud: Math.round(real + CAM) };
}

export function arrivalText(s, mod = true) {
  if (!s.arrival) return L('미확인', 'Unknown');
  const o = s.type === 'orbital' && !mod ? 1 : 0;
  // The Railcannon to one decimal: 1.8 s from activation to impact with ship modules (game recording and the
  // in-game measurement, user decision 2026-11-28), +1 s without the Targeting Software Upgrade.
  if (s.rail) { const v = round1(s.arrival[0] + o); return L(`${v}초`, `${v} s`); }
  const a = Math.round(s.arrival[0] + o), b = Math.round(s.arrival[1] + o);
  if (a === 0 && b === 0) return L('즉시', 'Instant');
  return a === b ? L(`약 ${a}초`, `about ${a} s`) : L(`${a}~${b}초`, `${a}~${b} s`);
}

// What the layout and the flashing circles mean, the lingering effect and the ship modules in play.
const LINGER = {
  'orbital-gas': () => L('가스 구름이 15초 동안 남아 피해를 줌(반경 15m), 약 20초 보임', 'a gas cloud lingers and hurts for 15 s (radius 15 m), visible for about 20 s'),
  'eagle-gas': () => L('가스 구름이 15초 동안 남아 피해를 줌(반경 12m), 약 20초 보임, 바람을 따라 흐름', 'a gas cloud lingers and hurts for 15 s (radius 12 m), visible for about 20 s, drifting with the wind'),
  'eagle-napalm': () => L('불이 12~20초 남음(폭탄에 가까울수록 오래)', 'fire burns for 12~20 s (longer nearer the bombs)'),
  'orbital-napalm': () => L('포탄마다 불바다가 남아 탄착 범위 밖까지 번짐, 안전 거리 50m 이상', 'every shell leaves a sea of fire that spreads past the spread area; keep 50 m or more away'),
  'orbital-ems': () => L('맞은 적은 기절하고, 정전기장이 15초 동안 남아 들어온 적을 느리게 함(반경 13m)', 'enemies hit are stunned; a static field lingers for 15 s and slows enemies that walk in (radius 13 m)'),
  'orbital-smoke': () => L('연막이 30초 동안 남음(반경 12m)', 'smoke lingers for 30 s (radius 12 m)'),
  'eagle-smoke': () => L('폭탄마다 연막이 30초 동안 남음(반경 12m)', 'each bomb leaves smoke for 30 s (radius 12 m)'),
};
// A Buzzard's layout in words, its numbers from the recorded calls (past = beyond the stratagem along the throw).
function buzzardNote(s) {
  const range = list => { const a = Math.round(Math.min(...list)), b = Math.round(Math.max(...list)); return a === b ? `${a}` : `${a}~${b}`; };
  if (s.calls.every(call => call.length === 1)) {
    const off = Math.round(Math.max(...s.calls.flat().map(h => Math.hypot(h[1], h[2]))));
    return L(`폭탄 1개가 스트라타젬 위치에서 약 ${off}m 안에 떨어짐. 땅에 박힐 때 작은 폭발(중심 ${s.blast[0]}m, 외곽 ${s.blast[1]}m)이 나고, ${s.late.delay}초 뒤 같은 자리에서 본 폭발이 일어남.`,
      `One bomb, landing within about ${off} m of the stratagem. A small blast as it hits the ground (inner ${s.blast[0]} m, outer ${s.blast[1]} m), then the main blast at the same spot ${s.late.delay} s later.`);
  }
  const count = range(s.calls.map(call => call.length)), near = range(s.calls.map(call => Math.min(...call.map(h => h[1])))), far = range(s.calls.map(call => Math.max(...call.map(h => h[1]))));
  const side = Math.round(Math.max(...s.calls.flat().map(h => Math.abs(h[2])))), time = (Math.max(...s.calls.map(call => call.at(-1)[0] - call[0][0]))).toFixed(1);
  return L(`폭탄 <b>${count}개</b>가 스트라타젬 위치를 약 ${near}m 지난 곳부터 약 ${far}m 지난 곳까지 던진 방향으로 길게 떨어지고, 좌우로는 약 ${side}m 안에 흩어짐. 첫 폭탄에서 마지막 폭탄까지 약 ${time}초. 배치는 호출마다 다름(그림은 그중 한 번).`,
    `<b>${count}</b> bombs land in a long run along the throw, from about ${near} m to about ${far} m past the stratagem and within about ${side} m to either side. About ${time} s from the first bomb to the last. The layout changes with every call (one call shown).`);
}
function caption(id, s, mod) {
  const b = [], bl = effBlast(s, mod), m = v => `${v}m`;
  if (s.rail) {
    b.push(L('포탄 1발. 근처에 큰 표적이 있으면 그 표적을 자동 조준하고, 없으면 스트라타젬 위치에 떨어짐. 그림은 표적이 없을 때.',
      'One shell. It locks on to a large target nearby, or lands on the stratagem when there is none. Drawn with no target.'));
    b.push(`<br><span class="faint">${L(`번쩍이는 원은 폭발 반경 ${m(bl[1])}(경계까지 최대 피해).`, `The flashing circle is the blast radius, ${m(bl[1])} (full damage to the edge).`)}</span>`);
  } else if (s.type === 'orbital') {
    const S = salvos(s, mod);
    if (!s.moreGuns) {
      const N = s.n * S;
      b.push(N === 1 ? L('포탄 <b>1발</b>.', '<b>One</b> shell.') : s.between > 0 ? L(`포탄 <b>${N}발</b>, <b>${s.between}초</b> 간격.`, `<b>${N}</b> shells, <b>${s.between} s</b> apart.`) : L(`포탄 <b>${N}발</b>이 한꺼번에 떨어짐.`, `<b>${N}</b> shells land at once.`));
      b.push(L(`포탄은 ${where(s, mod)}.`, `They ${where(s, mod)}.`));
    } else {
      const gap = s.n > 1 ? (s.within < 0.1 ? L(`(초당 약 <b>${Math.round(1 / s.within)}발</b>)`, ` (about <b>${Math.round(1 / s.within)}</b> a second)`) : L(`(포탄 간격 <b>${s.within}초</b>)`, ` (<b>${s.within} s</b> apart)`)) : '';
      const between = S > 1 && s.between > 0 ? L(`, 일제 타격 간격 <b>${s.between}초</b>`, `, <b>${s.between} s</b> between salvos`) : '';
      b.push(L(`일제 타격 <b>${S}회</b>${mod ? `(${s.salvo}회 + 추가 포대 1회)` : ''}, 한 번에 포탄 <b>${s.n}발</b>${gap}${between}. 포탄은 ${where(s, mod)}.`,
        `<b>${S}</b> salvos${mod ? ` (${s.salvo} + 1 from More Guns)` : ''}, <b>${s.n}</b> shells each${gap}${between}. Shells ${where(s, mod)}.`));
    }
    if (s.move) b.push(L(`일제 타격마다 헬다이버에게서 멀어지는 쪽으로 약 <b>${m(Math.round(s.move * per(s)))}</b> 이동.`, `Each salvo moves about <b>${m(Math.round(s.move * per(s)))}</b> further from the Helldiver.`));
    if (s.gatling) {
      const tot = s.n * S, ex = tot / 4;
      b.push(L(`포탄 ${tot}발 중 4발마다 1발(<b>${ex}발</b>)은 폭발탄으로, 맞은 자리에서 한 번 더 폭발함(중심 ${m(bl[0])}, 외곽 ${m(bl[1])}). 나머지 <b>${tot - ex}발</b>은 폭발 없이 맞은 대상에만 피해를 줌(지도의 작은 회색 점).`,
        `One in four of the ${tot} rounds (<b>${ex}</b>) is explosive and bursts where it lands (inner ${m(bl[0])}, outer ${m(bl[1])}). The other <b>${tot - ex}</b> do not explode and hurt only what they hit (small grey dots on the map).`));
    }
    if (s.airburst) {
      const far = fragDistances(s), at = share => Math.round(far[Math.floor(far.length * share)]);
      b.push(L(`포탄은 공중에서 터지고, 포탄마다 파편 12개가 흩어져 떨어짐. 파편의 절반은 스트라타젬에서 약 ${at(0.5)}m 안, 90%는 약 ${at(0.9)}m 안에 떨어지고 가장 먼 것은 약 ${Math.ceil(far.at(-1))}m.`,
        `Shells burst in the air, each scattering 12 fragments. Half of them land within about ${at(0.5)} m of the stratagem, 90% within about ${at(0.9)} m, and the farthest about ${Math.ceil(far.at(-1))} m out.`));
    }
    const ring = s.sub ? L(` 번쩍이는 원은 파편 폭발 반경 중심 ${m(s.sub[0])}, 외곽 ${m(s.sub[1])}.`, ` Flashing circles: fragment blast, inner ${m(s.sub[0])}, outer ${m(s.sub[1])}.`)
      : bl ? L(` 번쩍이는 원은 폭발 반경 중심 ${m(bl[0])}, 외곽 ${m(bl[1])}.`, ` Flashing circles: blast radius, inner ${m(bl[0])}, outer ${m(bl[1])}.`) : '';
    b.push(`<br><span class="faint">${s.sq ? L('점선 사각형은 탄착 범위.', 'The dashed square is the spread area.') : L('점선 큰 원은 탄착 반경.', 'The large dashed circle is the spread radius.')}${ring}</span>`);
  } else {
    const notes = {
      napalm: () => L('옆으로 한 줄, 배치와 순서는 호출마다 다름(대표 1회).', 'One line across; the layout and order change with every call (one call shown).'),
      strafing: () => L('던진 방향을 따라 가까운 쪽에서 먼 쪽으로 이어짐.', 'Runs along the throw, from the near end to the far end.'),
      cluster: () => L('모탄이 옆쪽 약 200m, 높이 약 125m에서 내려오며 열리고 모탄마다 자탄 8개.', 'The bombs open as they come down from about 200 m to the side and 125 m up, 8 bomblets each.'),
      '500kg': () => L('폭탄 1개가 스트라타젬 위치보다 약 5m 헬다이버 쪽에 떨어짐. 땅에 박힐 때 작은 폭발(중심 1m, 외곽 3m)이 나고, 0.8초 뒤 같은 자리에서 본 폭발이 일어남.',
        'One bomb, landing about 5 m short of the stratagem towards the Helldiver. A small blast as it hits the ground (inner 1 m, outer 3 m), then the main blast at the same spot 0.8 s later.'),
      rockets: () => L('로켓 6발, 2발씩 0.15초 간격으로 3번.', 'Six rockets, two at a time, three times 0.15 s apart.'),
    };
    b.push((s.calls ? () => buzzardNote(s) : notes[s.kind] ?? (() => L('매번 같은 배치(호출마다 1~2m 안에서 같음).', 'The same layout every time (within 1~2 m between calls).')))());
    const ring = s.late ? L(`번쩍이는 원은 본 폭발 반경 중심 ${m(s.late.blast[0])}, 외곽 ${m(s.late.blast[1])}.`, `Flashing circle: main blast, inner ${m(s.late.blast[0])}, outer ${m(s.late.blast[1])}.`)
      : bl ? L(`번쩍이는 원은 폭발 반경 중심 ${m(bl[0])}, 외곽 ${m(bl[1])}.`, `Flashing circles: blast radius, inner ${m(bl[0])}, outer ${m(bl[1])}.`)
        : s.sub ? L(`번쩍이는 원은 자탄 폭발 반경 중심 ${m(s.sub[0])}, 외곽 ${m(s.sub[1])}.`, `Flashing circles: bomblet blast, inner ${m(s.sub[0])}, outer ${m(s.sub[1])}.`)
          : L('폭발 반경 값 없음(점으로만).', 'No blast radius (dots only).');
    b.push(`<br><span class="faint">${ring}</span>`);
  }
  if (LINGER[id]) b.push(`<br>${L('남는 효과', 'Lingering')}: ${LINGER[id]()}`);
  const mods = [];
  if (s.type === 'orbital') mods.push(mod ? L('표적화 소프트웨어 -1초', 'Targeting Software Upgrade -1 s') : L('호출 +1초(표적화 소프트웨어 없음)', 'call-in +1 s (no Targeting Software Upgrade)'));
  if (s.moreGuns) mods.push(mod ? L('추가 포대 일제 타격 +1회', 'More Guns +1 salvo') : L('추가 포대 없음', 'no More Guns'));
  if (s.atmos) mods.push(mod ? L('대기 모니터링 분산 -15%', 'Atmospheric Monitoring -15% spread') : L('대기 모니터링 없음: 탄착 범위가 넓어짐', 'no Atmospheric Monitoring: a wider spread'));
  if (s.dense && mod) mods.push(L('고밀도 폭발물 폭발 반경과 충격파 반경 +10%', 'High-Density Explosives +10% blast and knockdown radius'));
  if (s.xxl) mods.push(mod ? L('XXL 무기 베이 폭탄 +1', 'XXL Weapons Bay +1 bomb') : L('XXL 무기 베이 없음: 폭탄 수만 1개 적게(그림은 적용 상태 배치)', 'no XXL Weapons Bay: one bomb fewer (the map keeps the layout with it)'));
  if (mods.length) b.push(`<br><span class="faint">${mod ? L('함선 모듈 적용', 'Ship modules on') : L('함선 모듈 미적용', 'Ship modules off')}: ${mods.join(', ')}.</span>`);
  return b.join(' ');
}

function safetyText(s, sf) {
  if (sf.hud == null) return `${safeLabel()} -: ${L('연막은 피해를 주지 않음.', 'smoke deals no damage.')}`;
  const knock = s.stag ? L('충격파 반경', 'knockdown radius') : L('폭발 외곽 반경', 'outer blast radius');
  let parts;
  if (s.type === 'orbital' && !s.rail) {
    const base = Math.round(sf.real - sf.haz);
    const what = s.sq ? L('정사각형 중심에서 모서리', 'square centre to corner') : s.reach ? L('가장 멀리 떨어지는 포탄', 'farthest shell') : s.airburst ? L('가장 멀리 떨어지는 파편', 'farthest fragment') : L('탄착 반경', 'spread radius');
    parts = L(`${what} ${base}m + ${knock} ${sf.haz}m`, `${what} ${base} m + ${knock} ${sf.haz} m`);
  } else {
    parts = L(`헬다이버 쪽으로 가장 멀리 미치는 ${s.stag ? '충격파' : '폭발'} ${Math.round(sf.real)}m`, `${s.stag ? 'knockdown' : 'blast'} reaching ${Math.round(sf.real)} m towards the Helldiver`);
  }
  const ems = s.ems ? L(' 폭발에는 피해가 없고, 이 거리 안에서는 기절하거나 넘어짐.', ' The blast deals no damage; inside this distance you are stunned or knocked down.') : '';
  return L(`${safeLabel()} <b>${sf.hud}m</b> = ${parts} + 카메라와 캐릭터 사이 ${CAM}m.${ems}`, `${safeLabel()} <b>${sf.hud} m</b> = ${parts} + ${CAM} m between the camera and the character.${ems}`);
}

// 'At a glance': every simulated orbital, Eagle and Buzzard in one table under a toggle with the same arrow as 'Changes under
// planet conditions and ship modules' (.planet-effects, user requests 2026-11-28), with the
// same ship module choice and a 45 m throw; a row opens that stratagem.
export function compareRows(mod = true) {
  return [...orbitals, ...eagles, ...buzzards].filter(item => strikeSim[item.id]).map(item => {
    const s = strikeSim[item.id], ev = gen(s, { mod, dist: 45, seed: 7 }), st = stats(s, ev, mod), sf = safety(s, ev, { mod, dist: 45 });
    return { id: item.id, name: T(item.name), type: s.type, n: st.n, arrival: arrivalText(s, mod), dur: st.dur > 0.05 ? st.dur.toFixed(1) : '-',
      r: s.type === 'orbital' && !s.rail ? (s.sq ? spreadText(s, mod).replace('m', '') : L(`반경 ${effR(s, mod)}`, `radius ${effR(s, mod)}`)) : '-', safe: sf.hud ?? '-' };
  });
}
function compareTable(current, mod) {
  const rows = compareRows(mod).map(r => `<tr${r.id === current ? ' aria-current="true"' : ''}><th scope="row"><a href="#/arsenal/${r.id}" data-strike-open="${r.id}">${r.name}</a></th><td>${r.n}</td><td>${r.arrival}</td><td>${r.dur}</td><td>${r.r}</td><td>${r.safe}</td></tr>`).join('');
  return `<details class="strike-sim-compare planet-effects"><summary>${L('한눈에 비교', 'At a glance')}</summary>
    <div class="compare-scroll"><table class="compare-table ballistic-table">
      <thead><tr><th>${L('스트라타젬', 'Stratagem')}</th><th>${L('발사체 수', 'Projectiles')}</th><th>${arrivalLabel()}</th><th>${L('지속(초)', 'Lasts (s)')}</th><th>${L('탄착 범위(m)', 'Spread (m)')}</th><th>${L('안전 거리(m)', 'Safe (m)')}</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
    <p class="caption">${L(`함선 모듈 ${mod ? '적용' : '미적용'}, 투척 거리 45m 기준. 이름을 누르면 그 스트라타젬이 열림.`, `Ship modules ${mod ? 'on' : 'off'}, 45 m throw. Pick a name to open that stratagem.`)}</p></details>`;
}

let uid = 0;
// Set when a name in 'At a glance' opens another stratagem: its simulation opens and scrolls into view.
let focusNext = false;
// Node (the checks) has no HTMLElement: the element is defined only in a browser.
const Base = globalThis.HTMLElement ?? class {};
class StrikeSim extends Base {
  connectedCallback() {
    this.s = strikeSim[this.dataset.id];
    if (!this.s || this.built) return;
    this.built = true;
    this.mod = modulesOn();
    this.compact = this.hasAttribute('data-compact');
    this.dist = 45; this.seed = 7; this.T = 0; this.playing = false;
    this.mark = `ss${++uid}`;
    const s = this.s, eagle = s.type !== 'orbital'; // an Eagle or a Buzzard: a drop layout, not a spread area
    // One bomb (the 500kg, the Mini-Nuke) has no width or depth to show (user request 2026-11-30).
    const spread = !eagle || (s.calls ? s.calls[0] : s.hits).length > 1;
    // The numbers as a table like the key stats (.detail-grid, user request 2026-11-28).
    this.innerHTML = `<dl class="detail-grid strike-sim-stats">
        <div><dt data-f="nl"></dt><dd data-f="n"></dd></div>
        <div><dt>${arrivalLabel()}</dt><dd data-f="arrival"></dd></div>
        ${spread ? `<div><dt>${eagle ? L('옆 폭', 'Width') : s.sq ? L('탄착 범위', 'Spread area') : L('탄착 반경', 'Spread radius')}</dt><dd data-f="r"></dd></div>` : ''}
        ${eagle && spread ? `<div><dt>${L('앞 폭', 'Depth')}</dt><dd data-f="depth"></dd></div>` : ''}
        <div><dt>${safeLabel()}</dt><dd data-f="safe"></dd></div>
      </dl>
      <div class="strike-sim-field"><svg class="strike-sim-map" role="img" aria-label="${L('착탄 지도', 'Impact map')}"></svg></div>
      <div class="strike-sim-player">
      <div class="strike-sim-tl"><svg aria-hidden="true"></svg></div>
      <div class="strike-sim-ctl">
        <button class="button small primary" type="button" data-play>${L('재생', 'Play')}</button>
        <input type="range" min="0" max="20" step="0.05" value="0" aria-label="${L('시간', 'Time')}">
        <output></output>
      </div>
      </div>
      <div class="strike-sim-option"><span>${L('투척 거리', 'Throw distance')}</span>
        <div class="segmented" role="group" aria-label="${L('투척 거리', 'Throw distance')}">${DISTS.map(d => `<button type="button" data-dist="${d}" aria-pressed="${d === this.dist}">${d}m</button>`).join('')}</div>
      </div>
      <div class="strike-sim-option"><span>${L('함선 모듈', 'Ship modules')}</span>
        <div class="segmented" role="group" aria-label="${L('함선 모듈', 'Ship modules')}"><button type="button" data-sim-mod="on" aria-pressed="${this.mod}">${L('적용', 'On')}</button><button type="button" data-sim-mod="off" aria-pressed="${!this.mod}">${L('미적용', 'Off')}</button></div>
      </div>
      <p class="strike-sim-cap"></p>
      ${compareTable(this.dataset.id, this.mod)}`;
    this.map = this.querySelector('.strike-sim-map');
    this.tl = this.querySelector('.strike-sim-tl svg');
    this.range = this.querySelector('input[type=range]');
    this.out = this.querySelector('output');
    this.playButton = this.querySelector('[data-play]');
    this.playButton.addEventListener('click', () => this.toggle(true));
    this.range.addEventListener('input', () => { this.stop(); this.setTime(+this.range.value); });
    this.querySelectorAll('[data-dist]').forEach(b => b.addEventListener('click', () => {
      this.dist = Number(b.dataset.dist);
      this.querySelectorAll('[data-dist]').forEach(o => o.setAttribute('aria-pressed', String(o === b)));
      this.select(this.T);
    }));
    // Ship modules: the same choice as the list's (the address's mod), so the counts above the simulation follow it
    // too; the detail is drawn again with this simulation open and in view (user request 2026-11-30).
    this.querySelectorAll('[data-sim-mod]').forEach(b => b.addEventListener('click', () => {
      const on = b.dataset.simMod === 'on';
      if (on === this.mod) return;
      const [path, query = ''] = location.hash.split('?'), params = new URLSearchParams(query);
      if (on) params.delete('mod'); else params.set('mod', 'off');
      focusNext = true;
      location.replace(`${path}${params.size ? `?${params}` : ''}`);
    }));
    this.resizer = new ResizeObserver(() => { this.layout(); this.draw(); });
    this.resizer.observe(this);
    this.select();
    // A name in 'At a glance' opens that stratagem with the rest of the address kept (panel or full screen, ship
    // modules), its simulation open and in view (user request 2026-11-28).
    this.addEventListener('click', event => {
      const link = event.target.closest('a[data-strike-open]');
      if (!link) return;
      event.preventDefault();
      const id = link.dataset.strikeOpen;
      if (id === this.dataset.id) { this.reveal(); return; }
      const [, query = ''] = location.hash.split('?'), params = new URLSearchParams(query);
      params.delete('m');
      focusNext = true;
      location.hash = `#/arsenal/${id}${params.size ? `?${params}` : ''}`;
    });
    // Opening the 'Strike simulation' toggle starts playback at once (user request 2026-11-30); closing it stops.
    if (this.compact) { syncStrikeSims(this.group()); return; }
    const box = this.closest('details');
    box?.addEventListener('toggle', () => { if (box.open && !this.playing) this.toggle(); else if (!box.open) this.stop(); });
    if (focusNext) { focusNext = false; this.reveal(); }
  }

  // Open the simulation's disclosure and scroll its section to the top, just below the sheet's sticky header.
  reveal() {
    const box = this.closest('.strike-sim-block') ?? this;
    if (box.tagName === 'DETAILS') box.open = true;
    const header = this.closest('.sheet')?.querySelector('.sheet-top');
    box.style.scrollMarginTop = `${(header?.offsetHeight ?? 0) + 8}px`;
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    requestAnimationFrame(() => box.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' }));
  }

  disconnectedCallback() { cancelAnimationFrame(this.raf); this.resizer?.disconnect(); }

  q(name) { return this.querySelector(`[data-f="${name}"]`); }

  // The simulations it shares a clock and a map scale with: those of its comparison, or itself alone.
  group() {
    const box = this.compact ? this.closest('[data-compare-sims]') : null;
    return box ? [...box.querySelectorAll('strike-sim')].filter(sim => sim.built && sim.ev) : [this];
  }

  select(keepT) {
    const s = this.s, mod = this.mod;
    this.ev = gen(s, { mod, dist: this.dist, seed: this.seed });
    const st = stats(s, this.ev, mod);
    this.tEnd = this.ownEnd = Math.ceil(this.ev.at(-1).t + 1.5);
    this.tS = Math.max(0, Math.round((st.t1 - 1) * 10) / 10); // playback starts 1 s before the first impact
    this.range.min = this.tS; this.range.max = this.tEnd;
    this.q('n').textContent = st.n; this.q('nl').textContent = st.lab;
    this.q('arrival').textContent = arrivalText(s, mod);
    if (s.type !== 'orbital') {
      // A Buzzard: the call now on the map.
      const drop = s.calls ? this.ev.filter(e => e.k === 'hit').map(e => [e.t, e.y, e.x]) : s.hits;
      if (drop.length > 1) {
        const span = i => `${Math.round(Math.max(...drop.map(h => h[i])) - Math.min(...drop.map(h => h[i])))}m`;
        this.q('r').textContent = span(2); this.q('depth').textContent = span(1);
      }
    } else this.q('r').textContent = s.rail ? '-' : spreadText(s, mod);
    const sf = safety(s, this.ev, { mod, dist: this.dist });
    this.q('safe').textContent = sf.hud == null ? '-' : `${sf.hud}m`;
    this.querySelector('.strike-sim-cap').innerHTML = `${caption(this.dataset.id, s, mod)}<br>${safetyText(s, sf)}`;
    this.layout();
    this.setTime(keepT == null ? this.tEnd : Math.min(keepT, this.tEnd));
  }

  // Map frame: every impact with its outer blast and the spread circles fit, centred on the throw line.
  layout() {
    const W = this.map.clientWidth, H = this.map.clientHeight, s = this.s, mod = this.mod, d = this.dist;
    if (!W || !H) { this.geo = this.fit = null; return; }
    const c = [[0, 0, 0], [0, d, 0]];
    for (const v of this.ev) if (v.k !== 'open' || Math.abs(v.x) < 90) c.push([v.x, v.y, v.r1 || 0]);
    if (s.type === 'orbital') for (let i = 0; i < (s.move ? salvos(s, mod) : 1); i++) c.push([0, d + (s.move ? s.move * per(s) * i : 0), effR(s, mod)]);
    const bx0 = Math.min(...c.map(p => p[0] - p[2])) - 8, bx1 = Math.max(...c.map(p => p[0] + p[2])) + 8;
    const y0 = Math.min(...c.map(p => p[1] - p[2])) - 8, y1 = Math.max(...c.map(p => p[1] + p[2])) + 10;
    let half = Math.max(-bx0, bx1);
    const fit = () => Math.min(W / (2 * half), H / (y1 - y0));
    let k = fit();
    // Walking Barrage: room for its arrow and label beside the spread circles.
    if (s.move) for (let i = 0; i < 4; i++) { const need = effR(s, mod) + (effBlast(s, mod) || [0, 0])[1] + 76 / k; if (half >= need) break; half = need; k = fit(); }
    this.fit = { W, H, k, cy: (y0 + y1) / 2 };
    // Alone, its own scale; in a comparison every map takes the smallest one, and the others are drawn again.
    const group = this.group(), scale = Math.min(...group.map(sim => sim.fit?.k ?? Infinity));
    for (const sim of group) {
      if (!sim.fit) continue;
      const f = sim.fit;
      sim.geo = { W: f.W, H: f.H, k: scale, X: x => f.W / 2 + x * scale, Y: y => f.H / 2 - (y - f.cy) * scale };
      if (sim !== this && sim.range) sim.draw();
    }
  }

  draw() {
    if (!this.geo) return;
    const { W, H, k, X, Y } = this.geo, s = this.s, mod = this.mod, d = this.dist, T = this.T;
    // One red (the orbitals') for every simulation's blasts, impacts and timeline, Eagles and Buzzards too (user request
    // 2026-12-23).
    const col = 'var(--c-orbital)';
    let g = '';
    const step = k * 10 < 12 ? 50 : 10;
    for (let v = -500; v <= 500; v += step) {
      const sx = X(v), sy = Y(v);
      if (sx > 0 && sx < W) g += `<line x1="${sx}" y1="0" x2="${sx}" y2="${H}" stroke="var(--line)"/>`;
      if (sy > 0 && sy < H) g += `<line x1="0" y1="${sy}" x2="${W}" y2="${sy}" stroke="var(--line)"/>`;
    }
    if (s.type === 'orbital' && s.sq) { // the square, turned by the angle gen picked
      const h = sqHalf(s, mod), c = Math.cos(this.ev.rot || 0), sn = Math.sin(this.ev.rot || 0);
      g += `<path d="${[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q], i) => `${i ? 'L' : 'M'}${X(h * (p * c - q * sn))} ${Y(d + h * (p * sn + q * c))}`).join('')}Z" fill="none" stroke="${col}" stroke-opacity="0.55" stroke-dasharray="3 4"/>`;
    } else if (s.type === 'orbital' && !s.rail) for (let i = 0; i < (s.move ? salvos(s, mod) : 1); i++) g += `<circle cx="${X(0)}" cy="${Y(d + (s.move ? s.move * per(s) * i : 0))}" r="${Math.max(effR(s, mod) * k, 3)}" fill="none" stroke="${col}" stroke-opacity="${s.move ? 0.35 : 0.55}" stroke-dasharray="3 4"/>`;
    g += `<path d="M${X(0)} ${Y(0)}V${Y(d)}" stroke="var(--text-3)" stroke-dasharray="3 3" stroke-width="1.2"/>`;
    // Where the outer blasts have reached so far (one group opacity, so overlaps do not darken).
    g += `<g opacity=".13">${this.ev.filter(e => e.t <= T && e.r1 > 0).map(e => `<circle cx="${X(e.x)}" cy="${Y(e.y)}" r="${e.r1 * k}" fill="${col}"/>`).join('')}</g>`;
    g += `<defs><marker id="${this.mark}" markerUnits="userSpaceOnUse" markerWidth="14" markerHeight="12" refX="11" refY="6" orient="auto"><path d="M0 0L13 6L0 12L4 6z" fill="var(--text-2)"/></marker></defs>`;
    const arrow = (x1, y1, x2, y2, label, lx, ly, anchor = 'start') => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="var(--text-2)" stroke-width="1.6" marker-end="url(#${this.mark})"/><g class="lbl"><text x="${lx}" y="${ly}" text-anchor="${anchor}">${label}</text></g>`;
    if (s.move) {
      const y2 = d + s.move * per(s) * (salvos(s, mod) - 1), ax = X(effR(s, mod) + (effBlast(s, mod) || [0, 0])[1]) + 8;
      g += arrow(ax, Y(d), ax, Y(y2), L('진행 방향', 'Advance'), ax + 8, (Y(d) + Y(y2)) / 2 + 4);
    }
    // Eagle heading: across the throw (left to right) or from behind the Helldiver; a Buzzard always from behind.
    const heading = s.type === 'buzzard' ? L('버저드 방향', 'Buzzard heading') : L('이글 방향', 'Eagle heading');
    if (s.type !== 'orbital') g += s.side ? arrow(8, Y(d) - 22, 44, Y(d) - 22, heading, 8, Y(d) - 30) : arrow(X(0) - 16, Y(0) - 6, X(0) - 16, Y(0) - 46, heading, X(0) - 22, Y(0) - 22, 'end');
    for (const e of this.ev) {
      if (e.t > T) continue;
      const age = T - e.t, x = X(e.x), y = Y(e.y);
      if (e.k === 'open') { if (Math.abs(e.x) < 90) g += `<circle cx="${x}" cy="${y}" r="4" fill="none" stroke="${col}" stroke-width="1.4"/>`; continue; }
      const c = e.k === 'dud' ? 'var(--text-3)' : col;
      if (age < 1.4 && e.r1 * k > 2) {
        const f = 1 - age / 1.4;
        g += `<circle cx="${x}" cy="${y}" r="${e.r1 * k}" fill="${c}" fill-opacity="${0.22 * f}" stroke="${c}" stroke-opacity="${0.45 * f}" stroke-dasharray="3 4"/>`;
        if (e.r0) g += `<circle cx="${x}" cy="${y}" r="${e.r0 * k}" fill="${c}" fill-opacity="${0.5 * f}"/>`;
      }
      g += `<circle cx="${x}" cy="${y}" r="${e.k === 'hit' || e.k === 'air' ? 2.8 : 1.8}" fill="${age < 1.4 ? c : GREY}"/>`;
    }
    g += `<circle cx="${X(0)}" cy="${Y(d)}" r="4" fill="var(--text)"/>`; // the stratagem
    g += `<path d="M${X(0)},${Y(0) - 7} l6,12 h-12z" fill="var(--text)"/>`; // the Helldiver
    g += `<g class="lbl"><text x="${X(0) + 11}" y="${Y(0) + 4}">${L('헬다이버', 'Helldiver')}</text></g>`;
    this.map.innerHTML = g;
    // Timeline: a tick per impact, the playhead in the accent colour.
    const TW = this.tl.clientWidth, tX = t => 6 + (TW - 12) * (t - this.tS) / (this.tEnd - this.tS);
    let h = '';
    const span = this.tEnd - this.tS, st = span > 25 ? 10 : span > 10 ? 5 : 1;
    for (let t = Math.ceil(this.tS / st) * st; t <= this.tEnd; t += st) h += `<text x="${tX(t)}" y="38" font-size="11" font-weight="650" fill="var(--text-3)" text-anchor="middle">${t}</text>`;
    h += `<path d="M6 24H${TW - 6}" stroke="var(--line)"/>`;
    for (const e of this.ev) if (e.k === 'hit' || e.k === 'air' || e.k === 'dud' || (e.k === 'pt' && s.type === 'eagle')) h += `<path d="M${tX(e.t)} ${e.k === 'dud' ? 14 : 6}V24" stroke="${e.k === 'dud' ? 'var(--text-3)' : col}" stroke-width="1.4"/>`;
    h += `<path d="M${tX(T)} 2V27" stroke="var(--accent)" stroke-width="2"/>`;
    this.tl.innerHTML = h;
  }

  setTime(t) {
    this.T = Math.max(this.tS, Math.min(this.tEnd, t));
    this.range.value = this.T;
    this.out.textContent = L(`${this.T.toFixed(1)} / ${this.tEnd}초`, `${this.T.toFixed(1)} / ${this.tEnd} s`);
    this.draw();
  }

  stop() { this.playing = false; cancelAnimationFrame(this.raf); this.playButton.textContent = L('재생', 'Play'); }

  // Play from the start or the end: a new random layout; play after a stop: carry on with the same one.
  // Reduced motion (many phones turn it on in power saving) skips only the automatic start on opening; the Play button
  // always plays (user report 2026-12-13: it never played on a phone).
  toggle(asked = false) {
    if (this.playing) { this.stop(); return; }
    if (this.T >= this.tEnd || this.T <= this.tS + 1e-6) { this.seed++; this.select(); this.setTime(this.tS); }
    if (!asked && matchMedia('(prefers-reduced-motion: reduce)').matches) { this.setTime(this.tEnd); return; }
    this.playing = true; this.playButton.textContent = L('정지', 'Stop');
    let last = performance.now();
    const tick = now => {
      if (!this.playing) return;
      this.setTime(this.T + Math.min(0.1, (now - last) / 1000)); last = now;
      if (this.T >= this.tEnd) { this.stop(); return; }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }
}

if (globalThis.customElements && !customElements.get('strike-sim')) customElements.define('strike-sim', StrikeSim);

export const hasStrikeSim = id => !!strikeSim[id];

// The simulation for an orbital, Eagle or Buzzard stratagem as a disclosure of its own after the blast radius, closed at first
// on the panel; on full screen an open section like the others. '' when the stratagem has no inputs.
export function strikeSimBlock(id, expanded = false) {
  if (!hasStrikeSim(id)) return '';
  return detailDisclosure(L('폭격 시뮬레이션', 'Strike simulation'), raw(`<strike-sim class="strike-sim" data-id="${id}"></strike-sim>`), { className: 'strike-sim-block', expanded });
}
