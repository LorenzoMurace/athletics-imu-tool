#!/usr/bin/env python3
"""Tilt closure between still moments (algorithms.md section 3a): what it changes, on the page itself.

For every recording given, the page (debug build) is opened in headless Chromium in Steps / Lower
back, once with the closure switched off (window.__noClosure) and once with it on, and reports

  check   the largest horizontal speed the sum builds up from one still moment to the next, before
          the final correction takes it out (VEL.info.resid). The truth is zero, and the closure
          does not use it: it only uses the direction of gravity at the still moments.
  peak    peak horizontal speed after the final correction
  dist    horizontal distance at the end of the recording

A recording with no still moment after the motion has no check (shown as "-"); with --rest the
"End at rest" option is switched on for those, which treats the last sample as still.

Usage (from the repo root, after  python3 build.py --debug --out build/viewer-test.html):
  python3 validation/tilt_closure.py data/private/sprint_20261217_set*.txt data/private/rec_20261114_122557.txt ...
  python3 validation/tilt_closure.py --rest data/private/sprint_20261217_set4.txt
"""
import asyncio, json, os, statistics, sys
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGE = os.path.join(ROOT, 'build', 'viewer-test.html')
args = [a for a in sys.argv[1:] if not a.startswith('--')]
REST = '--rest' in sys.argv


async def main():
    rows = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await (await b.new_context(viewport={'width': 390, 'height': 844})).new_page()
        await pg.goto('file:///' + PAGE.replace('\\', '/'))
        await pg.wait_for_timeout(400)
        await pg.click('[data-mode="steps"]')
        await pg.click('[data-place="trunk"]')
        for f in args:
            name = os.path.basename(f)
            async with pg.expect_file_chooser() as fc:
                await pg.click('#open')
            await (await fc.value).set_files(os.path.abspath(f))
            await pg.wait_for_function('window.__viewer.state().file==%s' % json.dumps(name))
            await pg.wait_for_timeout(300)
            chip = pg.locator('.chip', has_text='End at rest').first
            if (await chip.get_attribute('aria-pressed') == 'true') != REST:
                await chip.click()
            r = {'file': name}
            for key, off in (('off', 'true'), ('on', 'false')):
                await pg.evaluate('window.__noClosure = %s; window.__viewer.set(null, null)' % off)
                await pg.wait_for_timeout(250)
                st = json.loads(await pg.evaluate('JSON.stringify(window.__viewer.state())'))
                v = st['vel']
                r[key] = (v.get('resid'), v['peakH'], v['dEndH'])
                if key == 'on':
                    r['tilt'] = v['closure']['tilt'] if v.get('closure') else None
                    r['dur'] = st['dur']
            rows.append(r)
        await pg.evaluate('window.__noClosure = false')
        await b.close()
    f1 = lambda x, d=2: '-' if x is None else ('%.' + str(d) + 'f') % x
    print('%-38s %6s %6s | check m/s: %6s %6s | peak m/s: %6s %6s | distance m: %6s %6s' % ('file', 'dur s', 'tilt°', 'off', 'on', 'off', 'on', 'off', 'on'))
    for r in rows:
        print('%-38s %6.1f %6s |            %6s %6s |           %6s %6s |             %6s %6s' % (
            r['file'][:38], r['dur'], f1(r['tilt'], 1), f1(r['off'][0]), f1(r['on'][0]), f1(r['off'][1]), f1(r['on'][1]), f1(r['off'][2], 1), f1(r['on'][2], 1)))
    both = [r for r in rows if r['off'][0] is not None and r['on'][0] is not None]
    if both:
        a = [r['off'][0] for r in both]; c = [r['on'][0] for r in both]
        print('\n%d recordings with a check: median %.2f m/s without the closure, %.2f m/s with it; lower with it in %d' % (
            len(both), statistics.median(a), statistics.median(c), sum(1 for x, y in zip(a, c) if y < x)))


if __name__ == '__main__':
    asyncio.run(main())
