// Shared with global search so a category label does not require the full catalogue.
import { L } from './i18n.js';

// Filter order follows the permit families: offensive, defensive, supply, mission (user decision 2026-11-23).
export const categories = [
  { id: 'orbital', name: L('궤도', 'Orbitals'), hint: L('구축함이 내려보내는 포격', 'Strikes from your Super Destroyer'), color: 'var(--c-orbital)' },
  { id: 'eagle', name: L('이글', 'Eagles'), hint: L('짧은 간격의 근접 항공 지원', 'Close air support on short cooldowns'), color: 'var(--c-eagle)' },
  // The game 8.0.0 Buzzard bomber, next to the Eagles in a red of its own (user request 2026-12-09).
  { id: 'buzzard', name: L('버저드', 'Buzzard'), hint: L('버저드 폭격기의 융단폭격과 공습', 'Carpet bombing and strikes from the Buzzard bomber'), color: 'var(--c-buzzard)' },
  { id: 'defense', name: L('방어', 'Defensive'), hint: L('센트리·설치 무기·보호막', 'Sentries, emplacements, shields'), color: 'var(--c-defense)' },
  { id: 'support', name: L('지원 무기', 'Support Weapons'), hint: L('직접 들고 싸우는 세 번째 무기', 'The third weapon you carry into the fight'), color: 'var(--c-support)' },
  // Game 8.0.0: the stratagems whose detonator or designator is a Utility Item (보조 아이템, game strings) left the support
  // weapon slot for the Combat Belt's two utility slots, which take the same one twice too (user decision 2026-12-11).
  // Their data stays in data-support.js, marked belt.
  { id: 'belt', name: L('보조 아이템', 'Utility Items'), hint: L('전투 벨트에 넣고 기폭 장치나 지시기로 쓰는 폭약과 미사일', 'Charges and missiles used from the Combat Belt with a detonator or designator'), color: 'var(--c-support)' },
  { id: 'backpack', name: L('배낭', 'Backpacks'), hint: L('생존·기동·보급', 'Survival, mobility, supply'), color: 'var(--c-backpack)' },
  { id: 'vehicle', name: L('탈것', 'Vehicles & Exosuits'), hint: L('타고 싸우는 장비', 'Gear you ride into battle'), color: 'var(--c-vehicle)' },
  { id: 'mission', name: L('임무', 'Mission'), hint: L('보급과 임무 목표', 'Resupply and objectives'), color: 'var(--c-mission)' },
];
export const categoryOf = id => categories.find(item => item.id === id);
