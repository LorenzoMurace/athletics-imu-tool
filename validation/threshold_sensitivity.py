"""How much does the lower-back result depend on the level T of the free-fall rule?

    python3 build.py --debug --out build/viewer-test.html
    python3 validation/threshold_sensitivity.py

1. Reads from the page, for each of the 135 lower-back trials, the vertical acceleration and its
   10 Hz copy (window.__viewer.trace()), cached in validation/work/traces_lb.json.
2. Repeats the page's rule in Python (same steps as findContacts of src/ui/steps.js) and checks that it
   returns the page's own contacts.
3. Scores the rule with the page's level (20th percentile + 0.5 g, limited to 0.2-0.8 g) and with
   fixed levels from 0 to 0.8 g, with the joint right/left alignment of paper_stats.py.

The levels are compared on the same data, so this is a sensitivity analysis and not a test: it
must not be used to pick a level and then report that level's error as validated.
"""
import asyncio, json, os
import numpy as np
from paper_stats import rows_joint, boot, by_speed, ref_count, W, HERE

ROOT = os.path.dirname(HERE)
TR = os.path.join(W, 'trials')
CACHE = os.path.join(W, 'traces_lb.json')


async def dump():
    from playwright.async_api import async_playwright
    meta = json.load(open(os.path.join(TR, 'meta.json')))
    out = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await (await b.new_context(viewport={'width': 390, 'height': 900})).new_page()
        await pg.goto('file://' + os.path.join(ROOT, 'build', 'viewer-test.html'))
        await pg.wait_for_timeout(400)
        await pg.click('[data-place="trunk"]'); await pg.click('[data-method="fall"]')
        for nm in sorted(m for m in meta if m.startswith('lb_')):
            async with pg.expect_file_chooser() as fc:
                await pg.click('#open')
            await (await fc.value).set_files(os.path.join(TR, nm))
            await pg.wait_for_function('window.__viewer.state().file==%s' % json.dumps(nm))
            await pg.wait_for_timeout(50)
            out[nm] = await pg.evaluate('window.__viewer.trace()')
        await b.close()
    json.dump(out, open(CACHE, 'w'))
    return out


def contacts(tr, fixed=None):
    """findContacts of src/ui/steps.js, default level mode. Returns ([[td, to], ...], T)."""
    fs, t0 = tr['fs'], tr['t0']
    av = np.array([np.nan if v is None else v for v in tr['av']], float)
    af = np.array([np.nan if v is None else v for v in tr['af']], float)
    n = len(av)
    t = lambda k: t0 + k / fs
    peaks = []
    for i in range(1, n - 1):
        if af[i] > 1.5 and af[i] >= af[i - 1] and af[i] > af[i + 1]:
            if peaks and t(i) - t(peaks[-1]) < 0.15:
                if af[i] > af[peaks[-1]]:
                    peaks[-1] = i
            else:
                peaks.append(i)
    T = 0.3
    if len(peaks) >= 2:
        seg = np.sort(af[peaks[0]:peaks[-1] + 1])
        T = min(0.8, max(0.2, seg[int(np.floor(len(seg) * 0.2))] + 0.5))
    if fixed is not None:
        T = fixed

    def cross(x, k):
        d = x[k] - x[k - 1]
        return t(k - 1) + ((T - x[k - 1]) / d if d else 0) / fs

    out = []
    span = int(round(0.04 * fs))
    for p in peaks:
        j = k = p
        td = to = None
        while j < n - 1 and af[j] >= T:
            j += 1
        if af[j] < T and t(j) - t(p) < 1:
            to = cross(af, j)
            best = None
            for q in range(max(1, j - span), min(n - 1, j + span) + 1):
                if av[q - 1] >= T and av[q] < T:
                    tc = cross(av, q)
                    if best is None or abs(tc - to) < abs(best - to):
                        best = tc
            if best is not None:
                to = best
        while k > 0 and af[k] >= T:
            k -= 1
        if af[k] < T and t(p) - t(k) < 1:
            td = t(k)
            a = max(1, k - 10)
            for q in range(a, p + 1):
                if av[q] >= 2:
                    q0 = q
                    while q - 1 >= a and av[q - 1] < av[q] and av[q - 1] >= T:
                        q -= 1
                    if av[q - 1] < T and av[q] > av[q - 1]:
                        td = cross(av, q)
                    else:   # the rise starts above T: its mean slope up to the 2 g sample is extended down to T
                        c = q
                        while c - 1 >= a and av[c - 1] >= T:
                            c -= 1
                        tc = cross(av, c) if (av[c - 1] < T and av[c] > av[c - 1]) else t(c)
                        hi = q0 if q0 > q else min(p, q + 1)
                        while hi < p and av[hi + 1] > av[hi] and hi - q < 2:
                            hi += 1
                        sl = (av[hi] - av[q]) / max(1, hi - q)
                        td = max(tc, t(q) - (av[q] - T) / sl / fs) if sl > 0 else t(q)
                    break
        if out and to is not None and out[-1][1] == to:
            continue
        out.append([td, to])
    return out, T


def main():
    traces = json.load(open(CACHE)) if os.path.exists(CACHE) else asyncio.run(dump())
    page = json.load(open(os.path.join(W, 'results_lb_fall.json')))
    worst, nbad = 0.0, 0
    for nm, tr in traces.items():
        c, _ = contacts(tr)
        if len(c) != len(page[nm]):
            nbad += 1
            continue
        for a, b in zip(c, page[nm]):
            for x, y in zip(a, b):
                if (x is None) != (y is None):
                    nbad += 1
                elif x is not None:
                    worst = max(worst, abs(x - y) * 1000)
    print('Python copy of the rule against the page: %d trials, %d disagreements, largest time difference %.4f ms' % (len(traces), nbad, worst))
    res = {}
    for name, fixed in [('page rule', None)] + [('fixed %.1f g' % v, v) for v in (0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8)]:
        path = os.path.join(W, 'results_lb_sens.json')
        json.dump({nm: contacts(tr, fixed)[0] for nm, tr in traces.items()}, open(path, 'w'))
        RR, RL, used, n, amb = rows_joint(path)
        row = {}
        for side, R in (('R', RR), ('L', RL)):
            s = boot(R)
            sp = by_speed(R)
            row[side] = dict(n=s['n'], coverage=100.0 * s['n'] / used['cov'][side][1], median=s['median'], iqr=s['iqr'], within20=s['within20'],
                             within_trial_iqr=s['within_trial_iqr'], between_trial_iqr=s['between_trial_iqr'],
                             speed={v: d['median'] for v, d in sp.items()})
            print('%-12s %s  n %3d (%2.0f%%)  median %+6.1f [%+6.1f, %+6.1f]  IQR %5.1f [%4.1f, %4.1f]  within20 %4.1f%%  within-trial IQR %4.1f  by speed %s'
                  % (name, side, s['n'], row[side]['coverage'], s['median'][0], s['median'][1], s['median'][2], s['iqr'][0], s['iqr'][1], s['iqr'][2],
                     s['within20'][0], s['within_trial_iqr'], ' / '.join('%+.0f' % d['median'] for d in sp.values())))
        row['R']['errors'] = [dict(v=r['v'], e=r['est'] - r['ref']) for r in RR]
        res[name] = row
        os.remove(path)
    json.dump(res, open(os.path.join(W, 'threshold_sensitivity.json'), 'w'), indent=1)


if __name__ == '__main__':
    main()
