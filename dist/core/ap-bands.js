// Armor penetration bands used for filtering and labels (kept apart from catalog.js
// so gear views can label penetration bands without loading the full catalogue).
import { L } from './i18n.js';

export const apBands = [
  { id: 'tank', name: L('대전차', 'Anti-tank'), test: item => item.ap >= 5, label: 'AP 5+' },
  { id: 'heavy', name: L('중장갑', 'Heavy armor'), test: item => item.ap === 4, label: 'AP 4' },
  { id: 'medium', name: L('일반 장갑', 'Medium armor'), test: item => item.ap === 3, label: 'AP 3' },
  { id: 'light', name: L('경장갑', 'Light armor'), test: item => item.ap != null && item.ap <= 2, label: 'AP ≤2' },
  { id: 'utility', name: L('지원용', 'Utility'), test: item => Boolean(item.utility), label: L('피해 없음', 'No damage') },
  { id: 'unknown', name: L('미확인', 'Unverified'), test: item => item.ap == null && !item.utility, label: 'AP ?' },
];
export const apBandOf = item => apBands.find(band => band.test(item));
