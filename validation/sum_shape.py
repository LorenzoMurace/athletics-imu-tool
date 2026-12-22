#!/usr/bin/env python3
"""Horizontal speed in running: the old sum against the new one, on the page itself.

Old (window.__oldSum): one orientation that leans "up" towards the measured acceleration all the
time, and the speed left at a still moment taken off as a straight line in time. New: the
acceleration is listened to inside still blocks only, and the leftover is taken off in the shape
the tilt builds up (cumulative rotation energy; pinnedShaped in src/ui/velocity.js).

There is no measured speed for these recordings. What can be checked without one is the sideways
speed: on a straight run it is about zero, so whatever the sum shows there is error. Reported per
recording, for both sums:

  side   largest sideways speed, averaged over half a second (m/s); Forward and Side are the
         page's own axes (main direction of the velocity), fitted for each sum separately
  top    fastest step (mean speed over one step, m/s), its number and the distance covered up to it
  dist   horizontal distance at the end of the recording

Usage (from the repo root, after  python3 build.py --debug --out build/viewer-test.html):
  python3 validation/sum_shape.py data/private/sprint_20261217_set*.txt data/examples/sled_*.txt
"End at rest" is left at the page's default (on for a run that starts from a still moment).
"""
import asyncio, json, os, sys
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGE = os.path.join(ROOT, 'build', 'viewer-test.html')


async def main():
    rows = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await (await b.new_context(viewport={'width': 390, 'height': 844})).new_page()
        await pg.goto('file:///' + PAGE.replace('\\', '/'))
        await pg.wait_for_timeout(400)
        await pg.click('[data-mode="steps"]'); await pg.click('[data-place="trunk"]')
        for f in sys.argv[1:]:
            name = os.path.basename(f)
            async with pg.expect_file_chooser() as fc:
                await pg.click('#open')
            await (await fc.value).set_files(os.path.abspath(f))
            await pg.wait_for_function('window.__viewer.state().file==%s' % json.dumps(name))
            await pg.wait_for_timeout(300)
            r = {'file': name}
            for key, old in (('old', 'true'), ('new', 'false')):
                await pg.evaluate('window.__oldSum = %s; window.__viewer.set(null, null)' % old)
                await pg.wait_for_timeout(250)
                d = json.loads(await pg.evaluate('JSON.stringify({s: window.__viewer.series("Velocity", 2), fs: window.__viewer.state().fs, r: window.__viewer.state().an.rows, v: window.__viewer.state().vel})'))
                s = [x if x is not None else 0 for x in d['s']]; w = max(1, int(round(d['fs'] / 2)))
                c = [0]
                for x in s: c.append(c[-1] + x)
                side = max(abs(c[i + w] - c[i]) / w for i in range(0, max(1, len(s) - w)))
                sp = [(q['speed'], k) for k, q in enumerate(d['r']) if q.get('speed') is not None]
                top = max(sp) if sp else (None, None)
                upto = sum(q['dist'] for q in d['r'][:top[1]] if q.get('dist') is not None) if sp else None
                r[key] = (side, top[0], top[1] + 1 if sp else None, upto, d['v']['dEndH'], len(d['r']))
            rows.append(r)
        await pg.evaluate('window.__oldSum = false')
        await b.close()
    f = lambda x, d=1: '-' if x is None else ('%.' + str(d) + 'f') % x
    print('%-36s | side m/s: %5s %5s | top m/s (step no., m before it): %-20s %-20s | distance m: %5s %5s' % ('file', 'old', 'new', 'old', 'new', 'old', 'new'))
    for r in rows:
        o, n = r['old'], r['new']
        print('%-36s |           %5s %5s |                                 %-20s %-20s |             %5s %5s' % (
            r['file'][:36], f(o[0]), f(n[0]), '%s (%s, %s)' % (f(o[1], 2), o[2], f(o[3], 0)), '%s (%s, %s)' % (f(n[1], 2), n[2], f(n[3], 0)), f(o[4]), f(n[4])))
    lower = sum(1 for r in rows if r['new'][0] < r['old'][0])
    print('\nsideways speed lower with the new sum in %d of %d recordings' % (lower, len(rows)))

asyncio.run(main())
