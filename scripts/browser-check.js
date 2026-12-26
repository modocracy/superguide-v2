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
      await at('#demo-structure-q').fill('no_such_structure');
      expect(await at('#demo-result').isHidden(), 'hide unrelated verdict');
      await at('#demo-structure-q').press('Escape');
      expect(await at('#demo-result').isVisible(), 'clear search and restore verdict');

      await open('planets?tab=time', '#time-reverse');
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
      await tab.close();
    }
    expect(!errors.length, errors.join('\n'));
    return { checks, errors };
  } finally {
    await context.close();
  }
}
