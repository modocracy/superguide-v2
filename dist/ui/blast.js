// Blast radius figure shared by the stratagem and gear detail sheets.
import { html } from './dom.js';
import { L, num } from '../core/i18n.js';
import { apBandOf } from '../core/ap-bands.js';
import { blastFalloff, WIDE_BLASTS } from '../core/attack-stats.js';
import { blastScale, blastTilt } from '../data/blast-scale.js';
import { blastShock } from '../data/blast-shock.js';

// An enemy standing in the middle of the rings and a Helldiver at the outer edge, at the same scale, so the radius
// reads against something known (user request 2026-12-11, after the user's sketch of rings on the ground). The enemy
// is picked by the outer radius as before, each kept to roughly seven to ten tenths of the circle where a clean
// picture allows (user decisions 2026-11-20 and 2026-11-23). The pictures are the HD2 project's three-quarter renders
// of the game models with the pixel the ground under them falls on (data/blast-scale.js, scripts/tools/
// blast-scale-renders.py); sizes in the caption are from the models' rest pose, rounded.
const SCALE_ENEMIES = [
  { upTo: 2, id: 'rocket-devastator', name: L('로켓 데버스테이터', 'Rocket Devastator'), height: 2.8 },
  { upTo: 2.5, id: 'hulk-obliterator', name: L('헐크 오블리터레이터', 'Hulk Obliterator'), height: 3.9 },
  { upTo: 4, id: 'charger', name: L('차저', 'Charger'), span: 5 },
  { upTo: 5.5, id: 'gatekeeper', name: L('게이트키퍼', 'Gatekeeper'), height: 7.5 },
  { upTo: 7, id: 'annihilator-tank', name: L('어나이얼레이터 탱크', 'Annihilator Tank'), span: 10, lengthwise: true },
  { upTo: 9, id: 'bile-titan', name: L('바일 타이탄', 'Bile Titan'), span: 13 },
  { upTo: 13, id: 'stingray', name: L('스팅레이', 'Stingray'), span: 17, lengthwise: true },
  { upTo: Infinity, id: 'warp-ship', name: L('착륙한 워프 함선', 'grounded Warp Ship'), span: 34, lengthwise: true },
];

// The shockwave radius of the blast drawn: the item's datamine explosion with the same inner and outer radii
// (data/blast-shock.js), else a shockwave stat of its own (the Hellbombs' 45 m).
const shockOf = (item, key) => {
  const near = (a, b) => Math.abs(a - b) < 0.05;
  return blastShock[key]?.find(([inner, outer]) => near(inner, item.innerRadius) && near(outer, item.radius))?.[2]
    ?? item.extraStats?.find(stat => stat.label === '충격파 반경')?.value ?? null;
};

// Stat card caption under the full-damage radius.
export const blastCaption = item => item.innerRadius >= item.radius ? L('경계까지 최대 피해', 'Full damage to the edge')
  : L(`최대 피해 · ${num(item.radius)}m까지 감소`, `Full damage · fades out by ${num(item.radius)}m`);

let figureCount = 0;

// low: the same weapon's smallest blast when it grows with the charge (Epoch): the figure is drawn at item's size and
// its numbers read 'low~high' (user request 2026-11-25). key: the item's 'arsenal/<id>' or 'gear/<id>', for its
// shockwave.
export function blastFigure(item, low = null, key = null) {
  if (item.radius == null || item.innerRadius == null) return '';
  const span = (a, b) => (low && a !== b ? `${num(a)}~${num(b)}` : num(b));
  // The falloff ring fades from the inner circle to nothing at the outer edge along the damage curve
  // (core/attack-stats.js blastFalloff), so the full-damage core reads as the range that counts (user decision 2026-11-23).
  // Half damage: x = 1/4 of the band on the standard curve (1 - sqrt x), x = sqrt(1/2) on the wide one (1 - x^2).
  const fade = `blast-fade-${++figureCount}`;
  const wide = WIDE_BLASTS.has(item.id) || WIDE_BLASTS.has(`${item.id}/${item.blastMode}`);
  const flat = item.innerRadius >= item.radius;
  const halfOf = it => Math.round((it.innerRadius + (it.radius - it.innerRadius) * (wide ? Math.SQRT1_2 : 0.25)) * 10) / 10;
  const half = halfOf(item);
  const inR = span(low?.innerRadius, item.innerRadius), outR = span(low?.radius, item.radius), halfR = span(low && halfOf(low), half);
  // Falloff penetration as core/combat.js blastAt has it (one less, never below 2), named by armor class, since
  // big blasts still go through medium or heavy armor out there.
  const fallAp = item.splashAp != null ? Math.max(2, item.splashAp - 1) : null;
  const fallBand = fallAp != null ? apBandOf({ ap: fallAp }).name : '';
  const lowFall = low?.splashAp != null ? Math.max(2, low.splashAp - 1) : fallAp;
  const fallAt = lowFall !== fallAp ? `${lowFall}~${fallAp}` : `${fallAp}`, bandAt = lowFall !== fallAp ? `${apBandOf({ ap: lowFall }).name}~${fallBand}` : fallBand;
  const fallKo = fallAp == null ? '관통력도 1 낮아짐' : fallAp === item.splashAp ? `관통력은 그대로 AP ${fallAt}(${bandAt})` : `관통력은 AP ${fallAt}(${bandAt}, 1 낮음)`;
  const fallEn = fallAp == null ? 'with 1 less penetration' : fallAp === item.splashAp ? `still at AP ${fallAt} (${bandAt})` : `at AP ${fallAt} (${bandAt}), 1 less`;
  const b = text => html`<b style="color:var(--text)">${text}</b>`;
  const shock = shockOf(item, key), lowShock = low && shockOf(low, key);
  const shockR = shock != null ? span(lowShock ?? shock, shock) : null;
  // Rings on the ground as seen from about 29 degrees up, like the pictures: a circle of r metres is r * k wide and
  // r * k * blastTilt high on screen. The outermost ring fills the width.
  const W = 300, cx = W / 2, k = (cx - 4) / Math.max(item.radius, shock ?? 0);
  const ring = r => ({ rx: r * k, ry: r * k * blastTilt });
  const ref = SCALE_ENEMIES.find(enemy => item.radius <= enemy.upTo);
  // A picture standing with its ground pixel on the ground point (x, y), relative to the rings' centre.
  const place = (id, x, y) => {
    const pic = blastScale[id], s = pic.mpp * k;
    return { src: pic.src, x: x - pic.ground[0] * s, y: y - pic.ground[1] * s, w: pic.width * s, h: pic.height * s };
  };
  const unit = place(ref.id, 0, 0);
  // The Helldiver on the outer edge, front right, where the falloff ends.
  const edge = ring(item.radius), angle = Math.PI / 5;
  const diver = place('helldiver', edge.rx * Math.cos(angle), edge.ry * Math.sin(angle));
  const outerRing = ring(shock ?? item.radius);
  const top = Math.min(-outerRing.ry, unit.y, diver.y) - 4, bottom = Math.max(outerRing.ry, unit.y + unit.h, diver.y + diver.h) + 4;
  const H = bottom - top, cy = -top;
  const at = pic => html`<image class="blast-unit" href="${pic.src}" x="${cx + pic.x}" y="${cy + pic.y}" width="${pic.w}" height="${pic.h}" preserveAspectRatio="none"/>`;
  // fill: the falloff ring's fade; the other rings take theirs from app.css, which wins over the attribute.
  const ellipse = (r, cls, fill = 'none') => { const e = ring(r); return html`<ellipse class="${cls}" cx="${cx}" cy="${cy}" rx="${e.rx}" ry="${e.ry}" fill="${fill}"/>`; };
  const refSize = ref.lengthwise ? L(`길이 약 ${num(ref.span)}m`, `about ${num(ref.span)} m long`) : ref.span ? L(`다리 폭 약 ${num(ref.span)}m`, `legs about ${num(ref.span)} m across`) : L(`키 약 ${num(ref.height)}m`, `about ${num(ref.height)} m tall`);
  const legend = html`<ul class="blast-legend">
      <li><i class="blast-key-inner"></i>${L('중심', 'Inner')} ${b(`${inR}m`)}</li>
      ${flat ? '' : html`<li><i class="blast-key-outer"></i>${L('외곽', 'Outer')} ${b(`${outR}m`)}</li>`}
      ${shockR != null ? html`<li><i class="blast-key-shock"></i>${L('충격파', 'Shockwave')} ${b(`${shockR}m`)}</li>` : ''}
    </ul>`;
  return html`<section class="block"><h3>${L('폭발 반경', 'Blast radius')}</h3><div class="blast">
    <svg width="${W}" height="${Math.round(H)}" viewBox="0 0 ${W} ${Math.round(H)}" role="img" aria-label="${shockR != null ? L(`폭발 반경: 중심 ${inR}m, 외곽 ${outR}m, 충격파 ${shockR}m`, `Blast radius: inner ${inR}m, outer ${outR}m, shockwave ${shockR}m`) : L(`폭발 반경: 중심 ${inR}m, 외곽 ${outR}m`, `Blast radius: inner ${inR}m, outer ${outR}m`)}">
      <defs><radialGradient id="${fade}">
        ${[0, 0.25, 0.5, 0.75, 1].map(x => html`<stop offset="${(item.innerRadius + (item.radius - item.innerRadius) * x) / item.radius}" style="stop-color:var(--blast-outer);stop-opacity:${Math.round(0.28 * blastFalloff(x, wide) * 1000) / 1000}"/>`)}
      </radialGradient></defs>
      ${shock != null ? ellipse(shock, 'blast-ring-shock') : ''}
      ${ellipse(item.radius, 'blast-ring-outer', `url(#${fade})`)}
      ${ellipse(item.innerRadius, 'blast-ring-inner')}
      ${at(unit)}${at(diver)}
    </svg>
    <div class="blast-text">${legend}
    <p>${L(html`${flat
        ? html`${b(`${outR}m`)} 안 어디서나 최대 피해, 바깥은 피해 없음.`
        : html`${b(`중심 ${inR}m`)}까지 최대 피해(실제 효과 범위).<br>바깥은 ${b(`${halfR}m`)}에서 절반, ${b(`${outR}m`)}까지 줄어들고 ${fallKo}.`}${shockR != null ? html`<br>충격파는 ${b(`${shockR}m`)}까지 퍼져 헬다이버를 날리고 적을 밀쳐 냅니다(피해 없음).` : ''}<br><span class="faint">${shockR != null ? '함선 강화 제외.' : '충격파·함선 강화 제외.'} 같은 축척: 가운데 ${ref.name}(${refSize}), 외곽 헬다이버(키 약 1.9m).</span>`,
      html`${flat
        ? html`Full damage anywhere within ${b(`${outR}m`)}, none beyond.`
        : html`Full damage within ${b(`${inR}m`)}: the range that counts.<br>Outside it, half at ${b(`${halfR}m`)}, fading out by ${b(`${outR}m`)}, ${fallEn}.`}${shockR != null ? html`<br>The shockwave reaches ${b(`${shockR}m`)}, launching Helldivers and pushing enemies back (no damage).` : ''}<br><span class="faint">${shockR != null ? 'No ship modules.' : 'No shockwaves or ship modules.'} Middle: a ${ref.name} (${refSize}); at the edge: a Helldiver (about 1.9 m tall), same scale.</span>`)}</p></div>
  </div></section>`;
}
