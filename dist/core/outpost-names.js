// The Terminid tier uses 최상급 둥지 on both the map and the search result.
export const outpostTierNames = {
  'bug-stronghold': ['최상급 둥지', 'Stronghold'],
  'bot-fortress': ['요새', 'Fortress'],
};

export const outpostNames = item => outpostTierNames[item.tier].map(name => `${name} ${item.n}`);
