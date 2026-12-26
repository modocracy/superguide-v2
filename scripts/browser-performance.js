async page => {
  // Optional local Playwright CLI benchmark. Compare the same browser, viewport
  // and sequences on both builds. Never turn host-dependent times into a gate.
  const base = 'http://127.0.0.1:4173/';
  const runs = 5;
  const context = await page.context().browser().newContext({ viewport: { width: 1200, height: 820 }, reducedMotion: 'reduce' });
  const results = {}, errors = [];
  // Scenario, route, ready selector, control, ordered inputs, result selector.
  const scenarios = [
    ['global', 'warbonds', '#wb-q', '#palette-input', ['리', '리버', '리버레', '리버레이터', '기', '기관', '기관총', '500', 'Dune', '사막', 'Super', 'A', 'e', '차', '차저', 'ㄱㄷ', 'AP', '이글', '행성'], '#palette-results [role=option]'],
    ['gear', 'gear', '#gear-q', '#gear-q', ['리', '리버', '리버레', '리버레이터', '', 'AR', 'AR-23', 'AR-23A', '', '세', '세열', ''], '#gear-grid article'],
    ['arsenal', 'arsenal', '#arsenal-q', '#arsenal-q', ['기', '기관', '기관총', '', '이', '이글', '', '5', '50', '500', ''], '#arsenal-grid article'],
    ['warbond', 'warbonds', '#wb-q', '#wb-q', ['듄', '', '사', '사막', '사막군단', '', 'War', 'Warh', '', 'a', 'e', ''], '#wb-list article'],
    ['store', 'superstore', '#ss-q', '#ss-q', ['S', 'SS', 'SS-', 'SS-5', 'SS-500', '', '전', '전쟁', '', 'a', 'e', ''], '#view .ss-page:not([hidden])'],
    ['planet', 'planets?tab=time', '#time-search', '#time-search', ['나', '나비', '나비 V', '나비 VII', '', 'a', 'an', 'and', '', '레', '레스트', ''], '#time-list tbody tr'],
    ['demolition', 'demolition', '#demo-structure-q', '#demo-structure-q', ['제', '제조', '제조기', '', '일', '일루', '일루미닛', '', '테', '테르', ''], '#demo-structures button'],
    ['demoGear', 'demolition?g=halt&m=stun', '#demo-gear-q', '#demo-gear-q', ['H', 'Ha', 'Halt', '이', '이럽터', 'no_such_weapon', '', '한', 'Thermite', '테르밋', ''], '#demo-gear button'],
    ['demoWeapons', 'demolition?w=epoch&m=charged', '#demo-q', '#demo-q', ['E', 'Ep', 'Epoch', '5', '500', 'no_such_stratagem', '', '기관', '이', '이글', ''], '#demo-weapons button'],
    ['enemy', 'enemy/charger', '#enemy-q', '#enemy-q', ['차', '차저', '', '기', '기계', '', '오', '오토', '오토마톤', ''], '[data-enemy]'],
    ['pin', 'gear?tab=loadout&p=liberator', '#lo-save-name', '[data-pin="p"]', [1, 2, 3, 4, 5, 6], '#view .lo-slot.filled'],
  ];
  try {
    await context.route('https://**', route => route.abort());
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
    });
    for (const [key, path, ready, field, terms, count] of scenarios) {
      const tab = await context.newPage();
      tab.setDefaultTimeout(10000);
      tab.on('pageerror', error => errors.push([key, error.message]));
      await tab.goto(base + '?lang=ko#/' + path, { waitUntil: 'domcontentloaded' });
      await tab.locator(ready).first().waitFor();
      if (key === 'global') {
        await tab.keyboard.press('Control+k');
        await tab.locator('#pal-0').waitFor();
      }
      await tab.locator(field).first().waitFor();
      await tab.waitForTimeout(160);
      results[key] = await tab.evaluate(async ({ key, field, terms, count, runs }) => {
        const samples = [], sizes = [];
        // One warmup. Force layout after each individual action. Do not count
        // test-driver round trips, browser startup, image downloads or paint.
        for (let round = 0; round <= runs; round++) {
          await new Promise(resolve => requestAnimationFrame(resolve));
          let ms = 0;
          for (const term of terms) {
            const input = document.querySelector(field);
            const start = performance.now();
            if (key === 'pin') input.click();
            else {
              input.value = term;
              input.dispatchEvent(new Event('input', { bubbles: true }));
            }
            void document.body.offsetHeight;
            ms += performance.now() - start;
            if (!round) sizes.push(document.querySelectorAll(count).length);
          }
          if (round) samples.push(Number(ms.toFixed(1)));
        }
        const sorted = [...samples].sort((a, b) => a - b);
        return { medianMs: sorted[Math.floor(sorted.length / 2)], samples, sizes };
      }, { key, field, terms, count, runs });
      await tab.close();
    }
    if (errors.length) throw Error(JSON.stringify(errors));
    return { results, errors };
  } finally {
    await context.close();
  }
}
