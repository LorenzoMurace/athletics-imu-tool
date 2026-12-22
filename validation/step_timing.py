#!/usr/bin/env python3
"""Step timing on the lower back: the highest acceleration peak of a step against its touchdown.

The page times a step at the highest peak of total acceleration. That peak is the impact on one
foot and the later push on the other in some runners, which makes successive step intervals
alternate short / long although the feet land evenly. Touchdown (the start of the contact found by
the contact rule) is the same event on both feet.

The dataset has no left-to-right reference, only the stride time of each foot from the photocells.
So this reports (1) the alternation of successive step intervals, mean |I(k+1) - I(k)| per trial,
for both timings (constant-speed running: small in truth), and (2) the error of the stride time
(two steps) against the photocell stride of the right foot, where the two timings should agree.

    python3 build.py --debug --out build/viewer-test.html
    python3 validation/step_timing.py            # -> prints the table; needs validation/work/trials
"""
import asyncio, json, os, statistics as S
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
TR = os.path.join(HERE, 'work', 'trials')
meta = json.load(open(os.path.join(TR, 'meta.json')))


async def main():
    rows = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await (await b.new_context(viewport={'width': 390, 'height': 900})).new_page()
        await pg.goto('file:///' + os.path.join(ROOT, 'build', 'viewer-test.html').replace('\\', '/'))
        await pg.wait_for_timeout(400)
        await pg.click('[data-place="trunk"]'); await pg.click('[data-method="fall"]')
        for nm in sorted(m for m in meta if m.startswith('lb_')):
            async with pg.expect_file_chooser() as fc:
                await pg.click('#open')
            await (await fc.value).set_files(os.path.join(TR, nm))
            await pg.wait_for_function('window.__viewer.state().file==%s' % json.dumps(nm))
            await pg.wait_for_timeout(50)
            st = json.loads(await pg.evaluate('JSON.stringify({r: window.__viewer.state().an.rows, c: window.__viewer.state().contacts})'))
            pk = [r['t'] for r in st['r']]
            td = []
            for t in pk:   # the touchdown of the contact each peak falls in, as the page pairs them
                c = [c for c in st['c'] if c.get('td') is not None and c.get('to') is not None and c['td'] - 0.03 <= t <= c['to'] + 0.03]
                td.append(c[0]['td'] if c else None)
            rows.append((nm, pk, td, meta[nm]))
        await b.close()
    alt = lambda I: S.mean(abs(b - a) for a, b in zip(I, I[1:])) if len(I) > 2 else None
    A_pk, A_td, E_pk, E_td, used = [], [], [], [], 0
    for nm, pk, td, m in rows:
        # the longest run of consecutive steps that each have a touchdown (a trimmed trial starts or ends inside a contact)
        best = (0, 0); i = 0
        while i < len(td):
            j = i
            while j < len(td) and td[j] is not None: j += 1
            if j - i > best[1] - best[0]: best = (i, j)
            i = j + 1
        pk, td = pk[best[0]:best[1]], td[best[0]:best[1]]
        if len(pk) < 4: continue
        used += 1
        Ip = [b - a for a, b in zip(pk, pk[1:])]; It = [b - a for a, b in zip(td, td[1:])]
        A_pk.append(alt(Ip)); A_td.append(alt(It))
        ref = S.median(m['sd']) if m.get('sd') else None
        if ref:
            E_pk += [pk[k + 2] - pk[k] - ref for k in range(len(pk) - 2)]; E_td += [td[k + 2] - td[k] - ref for k in range(len(td) - 2)]
    q = lambda v: (1000 * S.median(v), 1000 * (S.quantiles(v, n=4)[2] - S.quantiles(v, n=4)[0]))
    print('%d of %d lower-back trials with four or more consecutive steps paired to a contact' % (used, len(rows)))
    print('alternation of successive step intervals, per trial: peak median %.1f ms (IQR %.1f), touchdown median %.1f ms (IQR %.1f); lower with touchdown in %d of %d'
          % (q(A_pk) + q(A_td) + (sum(1 for a, c in zip(A_pk, A_td) if c < a), used)))
    print('trials with alternation above 20 ms: peak %d, touchdown %d' % (sum(a > 0.02 for a in A_pk), sum(a > 0.02 for a in A_td)))
    print('stride time minus photocell stride (right foot, trial median): peak median %.1f ms (IQR %.1f), touchdown median %.1f ms (IQR %.1f), n = %d strides' % (q(E_pk) + q(E_td) + (len(E_pk),)))

asyncio.run(main())
