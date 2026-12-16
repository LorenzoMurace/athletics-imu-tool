"""Reference-free consistency checks on recordings made with the WitMotion sensor itself.

    python3 build.py --debug --out build/viewer-test.html
    python3 validation/real_recordings.py <folder with .txt recordings> [name filter]

The recordings are private (real people) and are not in the repository; pass their folder.
For every file the page is run in headless Chromium and the script stores, in
validation/work/real_recordings.json:
  time axis    sampling rate found, duration, number of gaps
  lower back   contacts by the free-fall rule and by the Benson port, level T, the vertical
               acceleration at its 10th percentile, mean vertical acceleration over whole steps
  lifting      what the page reports for each repetition
Nothing here has a reference instrument: these are checks of consistency, not of accuracy.
"""
import asyncio, json, os, sys
import numpy as np
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = os.path.abspath(sys.argv[1])
FILT = sys.argv[2].lower() if len(sys.argv) > 2 else ''
OUT = os.path.join(HERE, 'work', 'real_recordings.json')


def files():
    out = []
    for d, _, fs in os.walk(SRC):
        for f in sorted(fs):
            if f.lower().endswith('.txt') and not f.startswith('.') and FILT in f.lower():
                out.append(os.path.join(d, f))
    return out


async def load(pg, path):
    nm = os.path.basename(path)
    async with pg.expect_file_chooser() as fc:
        await pg.click('#open')
    await (await fc.value).set_files(path)
    await pg.wait_for_function('window.__viewer.state().file==%s' % json.dumps(nm), timeout=20000)
    await pg.wait_for_timeout(200)


async def state(pg):
    return json.loads(await pg.evaluate('JSON.stringify(window.__viewer.state())'))


def complete(c):
    return [(x['td'], x['to']) for x in (c or []) if x.get('td') is not None and x.get('to') is not None]


async def main():
    res = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await (await b.new_context(viewport={'width': 390, 'height': 900})).new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('file://' + os.path.join(ROOT, 'build', 'viewer-test.html'))
        await pg.wait_for_timeout(400)
        for path in files():
            nm = os.path.relpath(path, SRC).replace('\\', '/')
            r = res[nm] = {}
            try:
                await pg.click('[data-mode="steps"]'); await pg.click('[data-place="trunk"]'); await pg.click('[data-method="fall"]')
                await load(pg, path)
                st = await state(pg)
                r.update(fs=st['fs'], dur=st['dur'], gaps=st['gaps'], N=st['N'])
                r['fall'] = complete(st.get('contacts'))
                tr = await pg.evaluate('window.__viewer.trace()')
                if tr:
                    av = np.array([np.nan if v is None else v for v in tr['av']], float)
                    r['T'] = tr['TH']; r['av_p10'] = float(np.nanpercentile(av, 10)); r['av_min'] = float(np.nanmin(av)); r['av_max'] = float(np.nanmax(av))
                    c = r['fall']
                    if len(c) >= 3:      # mean vertical acceleration over whole steps (touchdown to touchdown): 1 g if periodic
                        i0 = int(round((c[0][0] - tr['t0']) * tr['fs'])); i1 = int(round((c[-1][0] - tr['t0']) * tr['fs']))
                        r['mean_av_steps'] = float(np.nanmean(av[i0:i1]))
                        fl = [np.nanmean(av[int(round((c[k][1] - tr['t0']) * tr['fs'])):int(round((c[k + 1][0] - tr['t0']) * tr['fs']))]) for k in range(len(c) - 1)
                              if 0.02 < c[k + 1][0] - c[k][1] < 0.6]
                        r['mean_av_flight'] = float(np.nanmean(fl)) if fl else None
                await pg.click('[data-method="benson"]'); await pg.wait_for_timeout(200)
                st = await state(pg)
                r['benson'] = complete(st.get('contacts')); r['benson_all'] = len(st.get('contacts') or [])
                await pg.click('[data-method="fall"]')
                await pg.click('[data-place="leg"]'); await pg.wait_for_timeout(200)
                st = await state(pg)
                r['ankle'] = [[c.get('td'), c.get('to')] for c in (st['an'] or {}).get('ankle') or []] if st.get('an') else []
                await pg.click('[data-place="trunk"]')
                for lift in ('squat', 'snatch', 'lpss'):
                    await pg.click('[data-mode="bar"]'); await pg.click('[data-lift="%s"]' % lift); await pg.wait_for_timeout(250)
                    st = await state(pg)
                    r[lift] = (st['an'] or {}).get('bar') if st.get('an') else None
                await pg.click('[data-mode="steps"]')
            except Exception as e:
                r['error'] = str(e)[:200]
            f, bn = r.get('fall', []), r.get('benson', [])
            ct = lambda c: ('%3d contacts, median %3.0f ms' % (len(c), np.median([(b - a) * 1000 for a, b in c]))) if c else '  0 contacts'
            print('%-52s %5.1f s %3s Hz gaps %2s | fall %s | benson %s | T %s p10 %s' % (nm[:52], r.get('dur', 0), r.get('fs'), r.get('gaps'), ct(f), ct(bn),
                  ('%.2f' % r['T']) if 'T' in r else '-', ('%.2f' % r['av_p10']) if 'av_p10' in r else '-'), r.get('error', ''))
        await b.close()
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(res, open(OUT, 'w'), indent=1)
    print('->', os.path.relpath(OUT, ROOT), errs[:3])

asyncio.run(main())
