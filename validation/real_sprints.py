"""Reference-free checks of the lower-back rule on sprints recorded with the sensor itself.

    python3 build.py --debug --out build/viewer-test.html
    python3 validation/real_sprints.py <folder> label=file.txt [label=file.txt ...]

Labels are free words; a label starting with "ankle" runs the ankle rule instead. Labels that
share a prefix up to the first digit (sledA1, sledA2, ...) are treated as repeats of one
condition. The recordings are private (real people) and are not in the repository.

For each recording the page is run in headless Chromium and the script reports: the contacts
found and how many are within plausible bounds; whether a still period precedes the first step;
contact, flight and step interval at the start, the middle and the end of the sprint; the share
of flights in which the raw vertical acceleration rises above the level T (disturbances such as
a sled rope hitting the sensor); and, for every pair of repeats, the step-by-step difference at
matched step number, whose SD divided by sqrt(2) is the typical error of one step, true
variability included. Nothing here has a reference instrument.
"""
import asyncio, itertools, json, os, re, sys
import numpy as np
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FOLDER = sys.argv[1]
ITEMS = [a.split('=', 1) for a in sys.argv[2:] if '=' in a]


async def run():
    out = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await (await b.new_context(viewport={'width': 390, 'height': 900})).new_page()
        await pg.goto('file:///' + os.path.join(ROOT, 'build', 'viewer-test.html').replace('\\', '/'))
        await pg.wait_for_timeout(400)
        for label, f in ITEMS:
            await pg.click('[data-mode="steps"]')
            if label.startswith('ankle'):
                await pg.click('[data-place="leg"]')
            else:
                await pg.click('[data-place="trunk"]'); await pg.click('[data-method="fall"]')
            async with pg.expect_file_chooser() as fc:
                await pg.click('#open')
            await (await fc.value).set_files(os.path.join(FOLDER, f))
            await pg.wait_for_function('window.__viewer.state().file==%s' % json.dumps(os.path.basename(f)), timeout=20000)
            await pg.wait_for_timeout(300)
            st = json.loads(await pg.evaluate('JSON.stringify(window.__viewer.state())'))
            tr = await pg.evaluate('window.__viewer.trace()')
            src = ((st.get('an') or {}).get('ankle') or []) if label.startswith('ankle') else (st.get('contacts') or [])
            out[label] = dict(fs=st['fs'], dur=st['dur'], gaps=st['gaps'], contacts=[[c.get('td'), c.get('to')] for c in src], trace=tr)
        await b.close()
    return out


def steps(r):
    c = [x for x in r['contacts'] if x[0] is not None and x[1] is not None]
    ct = np.array([(b - a) * 1000 for a, b in c])
    fl = np.array([(c[k + 1][0] - c[k][1]) * 1000 for k in range(len(c) - 1)])
    si = np.array([(c[k + 1][0] - c[k][0]) * 1000 for k in range(len(c) - 1)])
    return ct, fl, si, c


D = asyncio.run(run())
m = lambda a: ('%.0f' % np.mean(a)) if len(a) else '-'
print('label        fs    gaps  n  contact ms: steps 1-3 / 10-20 / last 5 | flight 10-20 | step 10-20 | contact 80-300 | flight 30-250 | still before first step | flights with av > T')
for label, r in D.items():
    ct, fl, si, c = steps(r)
    tr = r['trace']
    note = ''
    if tr and c:
        av = np.array([np.nan if v is None else v for v in tr['av']], float); fs = tr['fs']; t0 = tr['t0']
        w = int(0.5 * fs); sd = np.array([np.nanstd(av[i:i + w]) for i in range(0, len(av) - w, w // 2)])
        still = (t0 + np.arange(len(sd)) * (w // 2) / fs)[sd < 0.05]
        before = still[still < c[0][0]]
        exc = 0; n = 0
        for q in range(len(c) - 1):
            i0 = int(round((c[q][1] - t0) * fs)) + 3; i1 = int(round((c[q + 1][0] - t0) * fs)) - 6
            seg = av[i0:i1] if i1 > i0 else av[:0]
            if seg.size and not np.all(np.isnan(seg)): n += 1; exc += np.nanmax(seg) > tr['TH']
        note = '%s | %d of %d (T %.2f g)' % (('yes, ends %.1f s before' % (c[0][0] - before.max() - 0.5)) if len(before) else 'no', exc, n, tr['TH'])
    print('%-12s %5.1f %4d %3d  %s / %s / %s | %s | %s | %d/%d | %d/%d | %s' % (label, r['fs'], r['gaps'], len(ct), m(ct[:3]), m(ct[9:20]), m(ct[-5:]), m(fl[9:20]), m(si[9:20]),
          np.sum((ct > 80) & (ct < 300)), len(ct), np.sum((fl > 30) & (fl < 250)), len(fl), note))
print('repeats at matched step number (steps 3-20): n, mean difference, SD of the difference, typical error SD/sqrt(2), ms')
groups = {}
for label in D:
    groups.setdefault(re.split(r'\d', label, 1)[0], []).append(label)
for g, labels in groups.items():
    for a, b in itertools.combinations(labels, 2):
        x = steps(D[a])[0][2:20]; y = steps(D[b])[0][2:20]; n = min(len(x), len(y)); d = x[:n] - y[:n]
        if n >= 5:
            print('   %-12s vs %-12s n %2d  mean %+5.1f  SD %4.1f  typical error %4.1f' % (a, b, n, d.mean(), d.std(ddof=1), d.std(ddof=1) / np.sqrt(2)))
