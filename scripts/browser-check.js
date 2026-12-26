async page => {
  // Optional Playwright CLI run-code check. Uses a fresh context and the local preview only.
  const context = await page.context().browser().newContext({ reducedMotion: 'reduce' });
  const errors = [];
  let checks = 0;
  const expect = (ok, what) => {
    if (!ok) throw new Error(what);
    checks++;
  };
  try {
    await context.route('https://**', route => route.abort());
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async url => { window.copiedLink = url; } } });
    });
    for (const [lang, width] of [['ko', 375], ['en', 1280]]) {
      const tab = await context.newPage();
      tab.setDefaultTimeout(10000);
      tab.on('pageerror', error => errors.push(error.message));
      await tab.setViewportSize({ width, height: 840 });
      const at = selector => tab.locator(selector);
      const open = async (route, selector) => {
        await tab.goto('http://127.0.0.1:4173/?lang=' + lang + '#/' + route, { waitUntil: 'domcontentloaded' });
        await tab.waitForFunction(view => document.body.dataset.view === view && !document.querySelector('#view[aria-busy]'), route.split(/[/?]/)[0]);
        await at(selector).first().waitFor();
      };
      const reload = () => tab.reload({ waitUntil: 'domcontentloaded' });
      const query = () => new URLSearchParams(new URL(tab.url()).hash.split('?')[1]);
      const jump = async term => {
        await tab.keyboard.press('Control+k');
        await at('#palette-input').fill(term);
        await at('#pal-0').waitFor();
        await tab.keyboard.press('Enter');
        await at('#palette[open]').waitFor({ state: 'hidden' });
      };

      // Exercise the optional zoom file even on checkouts with ordinary maps only.
      // Neither the sample image nor its URL is part of the site.
      const zoomTest = './assets/outposts/zoom-test.svg';
      const mapId = 'bug_nature_outpost_stronghold_01';
      await tab.route('**/data/outposts.js*', async route => {
        const response = await route.fetch();
        const sample = `outposts.find(o => o.id === '${mapId}').views.find(v => v[0] === 'se')[4] = '${zoomTest}';`;
        await route.fulfill({ response, body: await response.text() + '\n' + sample });
      });
      let requests = 0;
      await tab.route('**/assets/outposts/zoom-test.svg', route => {
        requests++;
        return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="2800" height="1904"/>' });
      });
      await open('outposts/' + mapId, '[data-op-map] img');
      const map = at('[data-op-map]'), picture = map.locator('img');
      const normal = await picture.getAttribute('src');
      await picture.evaluate(img => img.decode());
      expect(requests === 0 && await picture.getAttribute('data-zoom-src') === zoomTest, 'start with the normal map');
      await map.press('=');
      await tab.waitForFunction(src => document.querySelector('[data-op-map] img')?.getAttribute('src') === src, zoomTest);
      const centered = await picture.evaluate(img => img.style.transform);
      await map.press('ArrowRight');
      expect(requests === 1 && centered.includes('scale(1.5)') && await picture.evaluate(img => img.style.transform) !== centered, 'zoom once and pan');
      await map.press('0');
      expect(await picture.getAttribute('src') === normal, 'fit restores the ordinary map');
      await at('[data-op-zoom="in"]').click();
      expect(await picture.getAttribute('src') === zoomTest && requests === 1, 'reuse the decoded picture');
      await at('#sheet [data-close]').first().click();
      await tab.waitForFunction(() => location.hash === '#/outposts' && !document.querySelector('#sheet[open]'));
      expect(await map.count() === 0, 'release the zoomed map when the sheet closes');

      // Same-view search should leave the detail, while Back restores it.
      for (const [route, term, destination] of [
        ['arsenal/epoch', 'Ship modules', '.module-planner'],
        ['gear?tab=armor&d=sa-12-servo-assisted', 'Boosters', '#gear-boosters [data-list-query]'],
      ]) {
        await open(route, route.startsWith('gear') ? '#sheet[open] .armor-detail-art' : '#sheet[open] #sheet-title');
        const title = await at('#sheet #sheet-title').textContent();
        await jump(term);
        await at(destination).waitFor();
        await at('#sheet[open]').waitFor({ state: 'hidden' });
        await tab.goBack();
        await tab.waitForFunction(expected => document.querySelector('#sheet[open] #sheet-title')?.textContent === expected, title);
        expect(await at('#sheet #sheet-title').textContent() === title, lang + ' restore ' + route);
      }

      await open('arsenal?tab=modules', '.module-planner');
      await at('.module-planner summary').click();
      const section = at('[data-plan-section]').first();
      await section.locator('[data-tier-pick="from"]').selectOption('2');
      expect(await section.locator('[data-tier-pick="to"]').inputValue() === '2', 'prevent a target below the current tier');
      await section.locator('[data-tier-pick="to"]').selectOption('4');
      const cost = await at('.module-remaining').innerText();
      await at('#arsenal-modules [data-list-query]').fill('MG-43');
      await at('[data-plan-copy]').click();
      expect(await tab.evaluate(() => window.copiedLink === location.href), 'copied plan link');
      await reload();
      expect(await at('.module-remaining').innerText() === cost, 'restore module costs');
      expect(await at('#module-donation-access-license').isVisible(), 'search by affected weapon');

      await open('warbonds', '#wb-q');
      const bond = await at('#wb-list article').first().elementHandle();
      await at('#wb-q').fill('no_such_warbond');
      expect(await at('#wb-list .empty').isVisible(), 'show an empty list');
      await at('#wb-q').fill('');
      await at('#wb-sort').selectOption('new');
      expect(await bond.evaluate(el => el.isConnected), 'restore and reorder the same cards');

      for (const [view, id] of [['gear', 'liberator'], ['arsenal', 'machine-gun']]) {
        await open(view, '#' + view + '-q');
        const search = at('#' + view + '-q');
        const toggle = at('main [data-compare="' + id + '"]');
        const detail = at('main [data-open="' + id + '"]');
        const card = await detail.elementHandle();
        await detail.click();
        await at('#sheet[open] #sheet-title').waitFor();
        await at('#sheet [data-close]').first().click();
        await at('#sheet[open]').waitFor({ state: 'hidden' });
        expect(await card.evaluate(el => el.isConnected), view + ': keep the grid behind a detail');
        await toggle.click();
        await search.fill('no_such_item');
        expect(await toggle.count() === 0, view + ': a filtered-out card is not focusable');
        await at('main [data-compare-clear]').click();
        await search.fill('');
        expect(await toggle.getAttribute('aria-pressed') === 'false' && !await at('main .card.selected').count(),
          view + ': clear the comparison even for detached cards');
      }
      const cooldown = at('[data-id="machine-gun"] .card-cooldown');
      const enabled = await cooldown.getAttribute('aria-label');
      await at('#arsenal-q').fill('500');
      await at('[data-mod="off"]').click();
      await at('#arsenal-q').fill('');
      expect(await cooldown.getAttribute('aria-label') !== enabled, 'invalidate filtered cooldowns when modules change');
      await at('[data-mod="on"]').click();
      expect(await cooldown.getAttribute('aria-label') === enabled, 'restore module cooldowns');
      await open('arsenal?compare=orbital-precision,orbital-gatling', '#sheet [data-sims-play]');
      await tab.waitForFunction(() => {
        const sims = [...document.querySelectorAll('#sheet strike-sim')];
        return sims.length === 2 && sims.every(sim => sim.built);
      });
      await at('#sheet [data-sims-play]').click();
      await tab.waitForFunction(() => document.querySelector('#sheet .compare-sims output')?.textContent);
      expect(await tab.evaluate(() => {
        const [a, b] = document.querySelectorAll('#sheet strike-sim');
        return a.tEnd > 0 && a.tEnd === b.tEnd;
      }), 'strike comparisons keep a shared clock');

      await open('gear', '#gear-q');
      for (const id of ['liberator', 'liberator-carbine', 'coyote']) await at('main [data-compare="' + id + '"]').click();
      await at('[data-compare-tray]:visible [data-compare-open]').click();
      await at('#sheet [data-compare-diff]').check();
      await at('#sheet [data-compare-remove="coyote"]').click();
      expect(query().get('compare') === 'liberator,liberator-carbine' && query().get('diff') === '1', 'update comparison link');
      await reload();
      expect(await at('#sheet [data-compare-diff]').isChecked(), 'restore difference filter');
      expect(await at('#sheet .compare-table tr[hidden]').count() > 0, 'hide identical rows');
      await at('#sheet [data-close]').first().click();
      await at('#sheet[open]').waitFor({ state: 'hidden' });

      await open('demolition?s=research', '#demo-result h2');
      const research = await at('#demo-structures [data-structure="research"]').elementHandle();
      await at('#demo-structure-q').fill('no_such_structure');
      expect(await at('#demo-result').isHidden(), 'hide unrelated verdict');
      await at('#demo-structure-q').press('Escape');
      expect(await at('#demo-result').isVisible(), 'clear search and restore verdict');
      expect(await research.evaluate(node => node.isConnected && node.getAttribute('aria-current') === 'true'),
        'restore the selected structure in its original group');
      for (const [route, input, list, term, id] of [
        ['g=halt&m=stun', '#demo-gear-q', '#demo-gear', 'Purifier', 'data-gear'],
        ['w=epoch&m=charged', '#demo-q', '#demo-weapons', '500', 'data-weapon'],
      ]) {
        await open('demolition?' + route, input);
        await at(input).fill(term);
        expect(await at('#demo-result').isHidden(), 'filter out the original demolition selection');
        const next = at(list + ' button').first();
        const chosen = await next.getAttribute(id);
        await next.click();
        await at(input).fill('');
        const current = at(list + ' [aria-current="true"]');
        expect(await current.count() === 1 && await current.getAttribute(id) === chosen &&
          await at('#demo-result').isVisible(), 'only the new demolition selection is current when groups return');
      }

      await open('planets?tab=time', '#time-reverse');
      const clock = await at('.time-table tbody tr').first().elementHandle();
      await at('#time-search').fill('no_such_planet');
      expect(await at('#time-empty').isVisible(), 'hide the table without matches');
      await at('#time-search').fill('');
      await at('[data-time-sort]').click();
      expect(await clock.evaluate(row => row.isConnected), 'reuse the same row after clearing and sorting');
      await at('#time-reverse').check();
      const rows = await at('.time-table tbody tr').count();
      await reload();
      await at('#time-reverse').waitFor();
      expect(rows > 0 && await at('#time-reverse').isChecked() && await at('.time-table tbody tr').count() === rows, 'restore clock filters');

      await open('superstore', '#ss-q');
      await at('#ss-q').fill('SS-500');
      await at('#ss-kind').selectOption('armor');
      expect(await at('.ss-page:visible [data-match]').count() === 1, 'highlight the set piece only');
      expect(await at('.ss-page:visible .wb-tile').count() > 1, 'keep neighboring items in place');

      await open('gear?tab=loadout&p=liberator', '#lo-save-name');
      await at('#lo-save-name').fill(lang + ' test');
      const pin = at('[data-pin="p"]');
      const summary = await at('.lo-summary').elementHandle();
      await pin.focus();
      for (const pressed of ['true', 'false']) {
        await tab.keyboard.press('Space');
        expect(await pin.getAttribute('aria-pressed') === pressed && await pin.evaluate(el => el === document.activeElement),
          'pin toggles with the keyboard and keeps focus');
        expect(await summary.evaluate(el => el.isConnected), 'pinning keeps the existing result');
      }
      await at('[data-lo-save-form] button').click();
      const entry = at('[data-lo-load]').filter({ hasText: lang + ' test' });
      await entry.waitFor();
      await entry.locator('..').locator('[data-lo-delete]').click();
      await at('[data-lo-restore]').click();
      expect(await entry.isVisible(), 'undo deletion');

      // A stratagem pick opens the next slot automatically. Closing early with
      // Back, or leaving through search and coming back, must keep prior picks.
      async function pick(slot, code, id) {
        await at('[data-slot="st' + slot + '"]').click();
        await at('#lo-q').fill(code);
        await at('#sheet [data-choose="' + id + '"]').click();
        await at('#sheet [data-pick-slot="st' + (slot + 1) + '"][aria-current="true"]').waitFor();
      }
      await pick(0, 'MG-43', 'machine-gun');
      await tab.goBack();
      await at('#sheet[open]').waitFor({ state: 'hidden' });
      expect(query().get('st') === 'machine-gun,,,', 'Back keeps a partial loadout');
      await pick(1, 'AC-8', 'autocannon');
      await jump('Planets');
      await at('[data-planet-tab]').first().waitFor();
      await tab.goBack();
      await at('#lo-save-name').waitFor();
      expect(query().get('st') === 'machine-gun,autocannon,,', 'search returns to the edited loadout');
      expect(await at('.lo-slot.filled').count() === 3, 'a primary and two stratagems stay visible');
      await tab.goBack();
      await at('#ss-q').waitFor();
      expect(await at('#ss-q').inputValue() === 'SS-500', 'no extra picker or search history entry');

      const requested = new Set();
      tab.on('request', request => requested.add(new URL(request.url()).pathname.split('/').at(-1)));
      await open('enemy/charger', '[data-render-gallery]');
      expect(!requested.has('enemy-render-images.js'), 'no gallery metadata in the initial enemy view');
      await at('[data-render-gallery]').click();
      await at('#sheet .render-gallery figure:visible img').waitFor();
      await at('[data-gallery-view="front"]').click();
      expect(await at('.render-gallery figure[data-view="front"]:visible').count() === 1, 'switch gallery photos');
      await at('#sheet [data-close]').first().click();
      await at('#sheet[open]').waitFor({ state: 'hidden' });
      if (await at('#enemy-q').isHidden()) await at('[data-picker-toggle]').click();
      await at('#enemy-q').fill('Stalker');
      await at('[data-enemy="stalker"]').click();
      if (await at('#enemy-q').isHidden()) await at('[data-picker-toggle]').click();
      await at('#enemy-q').fill('');
      expect(await at('[data-enemy][aria-current="true"]').count() === 1 &&
        await at('[data-enemy="stalker"]').getAttribute('aria-current') === 'true', 'restore filtered enemies with only the new selection active');

      await tab.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }));
      requested.clear();
      await tab.goto('http://127.0.0.1:4173/?lang=' + lang + '&test=save-data#/warbonds', { waitUntil: 'domcontentloaded' });
      await at('#wb-q').waitFor();
      const first = at('#wb-list [data-open="scope-of-authority"]');
      await first.focus();
      await at('[data-action="palette"]').first().focus();
      expect(!requested.has('warbond-sheet.js') && !requested.has('palette.js'), 'skip speculative imports on Save-Data');
      await first.click();
      await at('#sheet[open] .wb-board').first().waitFor();
      expect(requested.has('warbond-sheet.js'), 'explicitly open a board on Save-Data');
      expect(!['personal-weapons.js', 'armor.js', 'catalog.js', 'warbond-item.js'].some(file => requested.has(file)),
        'reading the board alone does not load equipment catalogs');
      for (const [item, file] of [
        ['gear/sightliner', 'personal-weapons.js'], ['arsenal/nova', 'catalog.js'], ['armor/ss-15-focal-point', 'armor.js'],
      ]) {
        const reward = at(`#sheet [data-wb-item="${item}"]`);
        await reward.click();
        await at('#wb-item-title').waitFor();
        expect(requested.has(file) && query().get('item') === item && await at('.wb-item-pane .detail-grid').first().isVisible(),
          item + ' loads the selected reward and opens its detail');
        await at('.wb-item-pane [data-wb-item-close]:visible').first().click();
        await reward.waitFor();
        expect(await reward.evaluate(node => node === document.activeElement), 'return focus to ' + item);
      }
      await at('#sheet [data-close]').first().click();
      await at('#sheet[open]').waitFor({ state: 'hidden' });
      await tab.keyboard.press('Control+k');
      await at('#palette-input').fill('a');
      await at('#pal-1').waitFor();
      await at('#palette-input').press('ArrowDown');
      expect(await at('#palette-results [aria-selected="true"]').count() === 1 &&
        await at('#pal-1').getAttribute('aria-selected') === 'true' &&
        await at('#palette-input').getAttribute('aria-activedescendant') === 'pal-1', 'move only the active option');
      await tab.close();
    }
    expect(!errors.length, errors.join('\n'));
    return { checks, errors };
  } finally {
    await context.close();
  }
}
