#!/usr/bin/env python3
"""The three lower-back contact rules on recordings made with the sensor: counts only, no reference.

Lee 2010 is not offered in the page (taken out of the interface on 2026-12-21 because of the counts
printed here); its code is kept for validation and set through the debug hook window.__viewer.rule.
For each recording and each rule (Original, Benson 2019, Lee 2010) the page itself is run in
headless Chromium (Steps, lower back, every other setting at its default) and one line is printed:

  steps     counted landings (rows of the step table; the same for the three rules)
  with ct   steps that have a contact time
  before    landings counted before the first step with a contact time
  in        contact times within 100-300 ms
  median    median contact time (ms)
  rule      the rule the page used (it falls back to Original where the chosen rule cannot run)
  touchdown median time from the nearest counted landing (the highest peak of total acceleration)
            to the touchdown of the rule, over its complete contacts
For Lee 2010 also the sensor axis read and where the direction of running came from; the row
"lee-level" is the same rule reading the horizontal direction found instead of the nearest sensor
axis (debug hook, not in the shipped page).

Usage (from the repo root):
  python build.py --debug --out build/viewer-test.html
  python validation/lee_real.py [files ...]
Without files: data/examples/run_lower_back.txt, the two sled examples and, when present, the five
private field runs of 2026-12-17 (data/private/sprint_20261217_set1..5.txt).
"""
import asyncio, json, os, statistics, sys
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGE = os.path.join(ROOT, 'build', 'viewer-test.html')
FILES = sys.argv[1:] or [os.path.join(ROOT, 'data', 'examples', f) for f in ('run_lower_back.txt', 'sled_sprint_lower_back_unloaded.txt', 'sled_sprint_lower_back_10kg.txt')] + \
    [os.path.join(ROOT, 'data', 'private', 'sprint_20261217_set%d.txt' % k) for k in range(1, 6)]
FILES = [f for f in FILES if os.path.exists(f)]


async def run():
    tot = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await (await b.new_context(viewport={'width': 390, 'height': 844})).new_page()
        await pg.goto('file:///' + PAGE.replace('\\', '/'))
        await pg.wait_for_timeout(400)
        await pg.click('[data-mode="steps"]'); await pg.click('[data-place="trunk"]')
        for f in FILES:
            name = os.path.basename(f)
            await pg.click('[data-method="fall"]')
            async with pg.expect_file_chooser() as fc:
                await pg.click('#open')
            await (await fc.value).set_files(os.path.abspath(f))
            await pg.wait_for_function('window.__viewer.state().file==%s' % json.dumps(name))
            await pg.wait_for_timeout(400)
            print(name)
            for m in ('fall', 'benson', 'lee', 'lee-level'):
                # Lee 2010 has no button (validation only since 2026-12-21): every rule is set through the debug hook
                await pg.evaluate('window.__viewer.rule(%s)' % json.dumps(m[:3].replace('fal', 'fall').replace('ben', 'benson'))); await pg.wait_for_timeout(250)
                if m.startswith('lee'):
                    await pg.evaluate('window.__viewer.lee(null, %s)' % ('true' if m == 'lee-level' else 'false'))
                st = json.loads(await pg.evaluate('JSON.stringify(window.__viewer.state())'))
                rows = st['an']['rows']; ct = [r['contact'] * 1000 if r['contact'] is not None else None for r in rows]
                have = [c for c in ct if c is not None]; first = next((k for k, c in enumerate(ct) if c is not None), len(ct))
                inb = sum(1 for c in have if 100 <= c <= 300); extra = ''; ran = st['method'] == m[:3].replace('fal', 'fall').replace('ben', 'benson')
                # touchdown of each complete contact of the rule against the nearest counted landing (highest acceleration peak)
                off = [min((c['td'] - r['t'] for r in rows), key=abs) * 1000 for c in (st['contacts'] or []) if c.get('td') is not None and c.get('to') is not None] if rows else []
                extra += ', touchdown %s ms after the landing peak (median of %d contacts)' % (('%+.0f' % statistics.median(off)) if off else '-', len(off))
                if m == 'lee' and st['method'] == 'lee':
                    L = await pg.evaluate('window.__viewer.lee(null, false, true)')
                    extra += ', sensor axis %s%s, direction from %s' % ('-' if min(L['fwd']) < 0 else '+', 'xyz'[[abs(v) for v in L['fwd']].index(1)], L['sign'])
                print('  %-9s steps %3d, with ct %3d, before %2d, in 100-300 ms %3d, median %s ms, rule used %s%s' % (m, len(rows), len(have), first, inb, ('%.0f' % statistics.median(have)) if have else '-', st['method'], extra))
                t = tot.setdefault(m, [0, 0, 0, 0, 0, []]); t[0] += len(rows); t[4] += 1 - ran
                if ran:
                    t[1] += len(have); t[2] += first; t[3] += inb; t[5] += off
        await pg.evaluate('window.__viewer.lee(null)'); await pg.evaluate("window.__viewer.rule('fall')")
        await b.close()
    print('All recordings')
    for m, t in tot.items():
        print('  %-9s steps %d, with a contact time %d, landings before the first contact %d, within 100-300 ms %d, touchdown %+.0f ms after the landing peak (median); recordings where the rule did not run %d (not counted)' % (m, t[0], t[1], t[2], t[3], statistics.median(t[5]), t[4]))

asyncio.run(run())
