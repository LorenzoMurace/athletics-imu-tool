#!/usr/bin/env python3
"""The reference-free recordings of the first sessions (Nov-Dec 2026), as the current page reads
them: the numbers of the paper's sections II.H and III.B, each traced to its files.

Sled sprints at the sacrum (20 and 27 Nov), back-squat sets, snatch sets, continuous squats,
a leg-cycle drill at the sacrum and a skipping drill on the thigh. No reference instrument:
completeness and plausibility only. The recordings are private and are not in the repository;
nothing is written to disk, everything is printed.

    python build.py --debug --out build/viewer-field.html
    python validation/field_first_sessions.py [--page other.html] [--steps] [--folder Wit/Wit]

The page itself is run in headless Chromium at 390 px with every setting at its default except
those named: Steps / Lower back / Original (and Benson 2019), Steps / Thigh, Lifting / Squat,
Jump squat, Snatch.

Sprints, two ways of counting (both printed):
  stretches  complete contacts of the rule (touchdown and toe-off found); flight = next touchdown
             minus toe-off; step interval = touchdown to touchdown. This is how
             validation/real_sprints.py counted (docs/validation.md, "Sprints with the sensor
             itself").
  rows       the step table of the page (counted landings), with its contact, flight and step
             time; a row may have no contact time.
Step-interval outlier: an interval more than 40% above or below the median of the six nearest
other intervals of the same sprint (three before and three after; at the ends the window slides).
Quartiles are numpy's default (linear interpolation).
"""
import asyncio, json, os, sys
import numpy as np
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
args = sys.argv[1:]
PAGE = os.path.join(ROOT, 'build', 'viewer-field.html')
FOLDER = os.path.join(ROOT, 'Wit', 'Wit')
if '--page' in args:
    PAGE = os.path.abspath(args[args.index('--page') + 1])
if '--folder' in args:
    FOLDER = os.path.abspath(args[args.index('--folder') + 1])
LIST = '--steps' in args

# The recordings are private and their file names can name people: the names are kept in
# validation/private_files.json (git-ignored), {label: path under the folder}; only labels appear here.
_PF = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'private_files.json')
if not os.path.exists(_PF):
    sys.exit('needs validation/private_files.json (private, not in the repository): {label: file under --folder}')
F = json.load(open(_PF, encoding='utf-8'))
# label, file, subject, sled load kg
SPRINTS = [
    ('A1', F['A1'], 1, 0),
    ('A2', F['A2'], 1, 0),
    ('A3', F['A3'], 1, 10),
    ('A4', F['A4'], 1, 10),
    ('A6', F['A6'], 1, 10),
    ('B7a', F['B7a'], 2, 7),
    ('B7b', F['B7b'], 2, 7),
    ('B2', F['B2'], 2, 2),      # the discarded eighth
]
OTHER_RUNS = [('jog', F['jog']), ('legcycle', F['legcycle']), ('backforth', F['backforth']),
              ('skip-as-trunk', F['skip-as-trunk'])]
SQUATS = [  # label, file, subject, load kg (None: not in the name)
    ('S1-1', F['S1-1'], 1, None), ('S1-2', F['S1-2'], 1, None),
    ('S1-3', F['S1-3'], 1, None), ('S1-4', F['S1-4'], 1, None),
    ('S1-105.2', F['S1-105.2'], 1, 105), ('S1-105.3', F['S1-105.3'], 1, 105), ('S1-105.4', F['S1-105.4'], 1, 105),
    ('S2-1', F['S2-1'], 2, None), ('S2-2', F['S2-2'], 2, None), ('S2-3', F['S2-3'], 2, None),
    ('S3-bis', F['S3-bis'], 3, None), ('S3-85.2', F['S3-85.2'], 3, 85), ('S3-85.3', F['S3-85.3'], 3, 85),
]
CONT = [('C1', F['C1'], 1), ('C3', F['C3'], 3)]
SNATCH = [('N50', F['N50'], 50), ('N60.1', F['N60.1'], 60), ('N60.2', F['N60.2'], 60), ('N60.3', F['N60.3'], 60)]
THIGH = [('skip', F['skip'])]


class Page:
    async def start(self, p):
        self.b = await p.chromium.launch()
        self.pg = await (await self.b.new_context(viewport={'width': 390, 'height': 844})).new_page()
        self.errs = []
        self.pg.on('pageerror', lambda e: self.errs.append(str(e)))
        await self.pg.goto('file:///' + PAGE.replace('\\', '/'))
        await self.pg.wait_for_timeout(400)

    async def click(self, sel):
        await self.pg.click(sel); await self.pg.wait_for_timeout(250)

    async def open(self, rel):
        path = os.path.join(FOLDER, rel)
        async with self.pg.expect_file_chooser() as fc:
            await self.pg.click('#open')
        await (await fc.value).set_files(path)
        await self.pg.wait_for_function('window.__viewer.state().file==%s' % json.dumps(os.path.basename(path)), timeout=30000)
        await self.pg.wait_for_timeout(400)

    async def state(self):
        return json.loads(await self.pg.evaluate('JSON.stringify((function(){var s=window.__viewer.state(); delete s.barDbg; return s;})())'))


def stretches(st):
    c = [(x['td'], x['to']) for x in (st.get('contacts') or []) if x.get('td') is not None and x.get('to') is not None]
    ct = np.array([(b - a) * 1000 for a, b in c]); fl = np.array([(c[k + 1][0] - c[k][1]) * 1000 for k in range(len(c) - 1)])
    si = np.array([(c[k + 1][0] - c[k][0]) * 1000 for k in range(len(c) - 1)])
    return c, ct, fl, si


def outliers(si):
    out = []
    n = len(si)
    for k in range(n):
        lo = max(0, min(k - 3, n - 7)); idx = [q for q in range(lo, min(n, lo + 7)) if q != k]
        if len(idx) < 3: continue
        m = np.median(si[idx])
        if abs(si[k] - m) > 0.4 * m: out.append((k + 1, float(si[k]), float(m)))
    return out


def within(x, lo, hi):
    return int(np.sum((x >= lo) & (x <= hi)))


def f0(x):
    return '-' if x is None or (isinstance(x, float) and np.isnan(x)) else '%.0f' % x


def medr(v):
    v = [x for x in v if x is not None]
    return float(np.median(v)) if v else float('nan')


async def main():
    R = {}
    async with async_playwright() as p:
        P = Page(); await P.start(p)
        # ---- lower-back runs
        for label, f, *_ in SPRINTS + OTHER_RUNS:
            await P.click('[data-mode="steps"]'); await P.click('[data-place="trunk"]'); await P.click('[data-method="fall"]')
            await P.open(f)
            a = await P.state()
            await P.click('[data-method="benson"]'); await P.pg.wait_for_timeout(300)
            b = await P.state()
            await P.click('[data-method="fall"]')
            R[label] = (a, b)
        # ---- thigh
        for label, f in THIGH + [('legcycle-as-thigh', F['legcycle'])]:
            await P.click('[data-mode="steps"]'); await P.click('[data-place="thigh"]')
            await P.open(f)
            R[label] = await P.state()
            await P.click('[data-place="trunk"]')
        # ---- lifts
        await P.click('[data-mode="bar"]')
        for label, f, *_ in SQUATS + CONT:
            await P.click('[data-lift="squat"]'); await P.open(f); a = await P.state()
            await P.click('[data-lift="jump"]'); j = await P.state()
            await P.click('[data-lift="up"]'); u = await P.state()
            await P.click('[data-lift="squat"]')
            R[label] = (a, j, u)
        for label, f, _ in SNATCH:
            await P.click('[data-lift="snatch"]'); await P.open(f); R[label] = await P.state()
        errs = P.errs
        await P.b.close()

    print('page: %s; page errors: %s' % (os.path.relpath(PAGE, ROOT), errs[:3] or 'none'))
    tot_dur = {}

    print('\n=== SLED SPRINTS, lower back, Original rule ===')
    hdr = 'label subj load  fs    dur  gaps | rows  with-ct | stretches ct100-300 ct80-300 | flights fl30-250 | interval outliers | thr  T'
    print(hdr)
    agg = {}
    for label, f, subj, load in SPRINTS:
        a, b = R[label]; rows = a['an']['rows']; c, ct, fl, si = stretches(a)
        rct = np.array([r['contact'] * 1000 for r in rows if r.get('contact') is not None]); rfl = np.array([r['flight'] * 1000 for r in rows if r.get('flight') is not None])
        riv = np.array([r['interval'] * 1000 for r in rows if r.get('interval') is not None])
        o = outliers(si); ro = outliers(riv)
        tot_dur[f] = a['dur']
        print('%-5s S%d %3d kg %5.1f %5.1f %2d | %3d %3d | %3d %3d %3d | %3d %3d | %s | %.2f g' % (label, subj, load, a['fs'], a['dur'], a['gaps'], len(rows), len(rct), len(ct), within(ct, 100, 300), within(ct, 80, 300),
              len(fl), within(fl, 30, 250), ', '.join('no.%d %.0f ms (nb %.0f)' % x for x in o) or 'none', a['an']['thr']))
        print('        file: %s' % f)
        print('        stretches outside 100-300: %s ; flights outside 30-250: %s' % (' '.join('%d:%.0f' % (k + 1, v) for k, v in enumerate(ct) if not 100 <= v <= 300) or 'none', ' '.join('%d:%.0f' % (k + 1, v) for k, v in enumerate(fl) if not 30 <= v <= 250) or 'none'))
        print('        rows: contact within 100-300 %d/%d, 80-300 %d/%d; flight within 30-250 %d/%d; rows without contact: %s; row-interval outliers: %s' % (within(rct, 100, 300), len(rct), within(rct, 80, 300), len(rct), within(rfl, 30, 250), len(rfl),
              ', '.join('%d(%s)' % (k + 1, 'shared' if r.get('shared') else 'none') for k, r in enumerate(rows) if r.get('contact') is None) or 'none', ', '.join('no.%d %.0f (nb %.0f)' % x for x in ro) or 'none'))
        print('        rows outside: contact %s ; flight %s' % (' '.join('%d:%.0f' % (k + 1, r['contact'] * 1000) for k, r in enumerate(rows) if r.get('contact') is not None and not 100 <= r['contact'] * 1000 <= 300) or 'none',
              ' '.join('%d:%.0f' % (k + 1, r['flight'] * 1000) for k, r in enumerate(rows) if r.get('flight') is not None and not 30 <= r['flight'] * 1000 <= 250) or 'none'))
        # impacts before the first contact
        ev = a['an'].get('rows') or []
        print('        first stretch touchdown %.2f s; first row at %.2f s; rows before the first stretch: %d; trial: %s' % (c[0][0] if c else float('nan'), rows[0]['t'] if rows else float('nan'), sum(1 for r in rows if c and r['t'] < c[0][0] - 0.05), json.dumps(a['an'].get('trial'))[:160]))
        q = lambda v: (np.percentile(v, 25), np.percentile(v, 75)) if len(v) else (float('nan'), float('nan'))
        print('        stretches: contact median %.0f, IQR %.0f (Q1 %.0f Q3 %.0f), mean steps 10-20 %.0f; step interval mean 10-20 %.0f' % ((np.median(ct), q(ct)[1] - q(ct)[0]) + q(ct) + (np.mean(ct[9:20]), np.mean(si[9:20]))))
        print('        stretches medians: steps 7-18 contact %.1f step %.1f | steps 10-20 contact %.1f step %.1f' % (np.median(ct[6:18]), np.median(si[6:18]), np.median(ct[9:20]), np.median(si[9:20])))
        print('        rows medians:      steps 7-18 contact %.1f step %.1f | steps 10-20 contact %.1f step %.1f' % (medr([r['contact'] and r['contact'] * 1000 for r in rows[6:18]]), medr([r['interval'] and r['interval'] * 1000 for r in rows[6:18]]),
              medr([r['contact'] and r['contact'] * 1000 for r in rows[9:20]]), medr([r['interval'] and r['interval'] * 1000 for r in rows[9:20]])))
        # Benson
        bc_all = b.get('contacts') or []; bc, bct, bfl, bsi = stretches(b)
        noto = sum(1 for x in bc_all if x.get('td') is not None and x.get('to') is None); notd = sum(1 for x in bc_all if x.get('td') is None)
        brows = b['an']['rows']; brct = [r['contact'] for r in brows if r.get('contact') is not None]
        print('        BENSON: contacts listed %d, complete %d, touchdown without toe-off %d, without touchdown %d; rows %d with contact %d; contact median %.0f IQR %.0f; step-long (>= 200 ms) %d; within 100-300: %d/%d; info %s' % (
              len(bc_all), len(bct), noto, notd, len(brows), len(brct), np.median(bct) if len(bct) else float('nan'), (q(bct)[1] - q(bct)[0]) if len(bct) else float('nan'), int(np.sum(bct >= 200)), within(bct, 100, 300), len(bct), json.dumps(b.get('benson'))[:200]))
        print('        BENSON rows without a contact time: %s' % (', '.join('%d(%s)' % (k + 1, 'shared' if r.get('shared') else 'none') for k, r in enumerate(brows) if r.get('contact') is None) or 'none'))
        agg[label] = dict(n=len(ct), c100=within(ct, 100, 300), c80=within(ct, 80, 300), nf=len(fl), f=within(fl, 30, 250), o=len(o), rows=len(rows), rct=len(rct), rc100=within(rct, 100, 300), rc80=within(rct, 80, 300), rf=len(rfl), rfin=within(rfl, 30, 250),
                          ball=len(bc_all), bcomp=len(bct), bnoto=noto, bnotd=notd, iqr=q(ct)[1] - q(ct)[0], biqr=(q(bct)[1] - q(bct)[0]) if len(bct) else float('nan'), ro=len(ro))
        if LIST:
            for k, r in enumerate(rows):
                print('          %2d t %7.3f step %s contact %s flight %s' % (k + 1, r['t'], f0(r['interval'] and r['interval'] * 1000), f0(r['contact'] and r['contact'] * 1000), f0(r['flight'] and r['flight'] * 1000)))
            print('          stretch contacts: ' + ' '.join('%.0f' % v for v in ct))
            print('          benson contacts:  ' + ' '.join('%.0f' % v for v in bct))
    for name, labs in (('seven (A1,A2,A3,A4,A6,B7a,B7b)', ['A1', 'A2', 'A3', 'A4', 'A6', 'B7a', 'B7b']), ('subject 1 (five)', ['A1', 'A2', 'A3', 'A4', 'A6']), ('all eight', [s[0] for s in SPRINTS])):
        s = lambda k: sum(agg[l][k] for l in labs)
        print('TOTAL %s: stretches %d, 100-300: %d, 80-300: %d; flights %d, 30-250: %d; interval outliers %d | rows %d, with ct %d, 100-300 %d, 80-300 %d, flights %d in %d, row outliers %d | Benson listed %d complete %d no toe-off %d no touchdown %d' % (
              name, s('n'), s('c100'), s('c80'), s('nf'), s('f'), s('o'), s('rows'), s('rct'), s('rc100'), s('rc80'), s('rf'), s('rfin'), s('ro'), s('ball'), s('bcomp'), s('bnoto'), s('bnotd')))
    print('IQR of contact per sprint, subject 1: Original %s ; Benson %s' % (' '.join('%.0f' % agg[l]['iqr'] for l in ['A1', 'A2', 'A3', 'A4', 'A6']), ' '.join('%.0f' % agg[l]['biqr'] for l in ['A1', 'A2', 'A3', 'A4', 'A6'])))
    print('IQR of contact per sprint, subject 2: Original %s ; Benson %s' % (' '.join('%.0f' % agg[l]['iqr'] for l in ['B7a', 'B7b', 'B2']), ' '.join('%.0f' % agg[l]['biqr'] for l in ['B7a', 'B7b', 'B2'])))

    print('\n=== OTHER LOWER-BACK RUNS / DRILLS (Steps, lower back, Original) ===')
    for label, f in OTHER_RUNS:
        a, b = R[label]; an = a['an']; rows = an['rows']; c, ct, fl, si = stretches(a); iv = an.get('iv') or {}
        tot_dur[f] = a['dur']
        print('%-14s %s: fs %.1f dur %.2f s gaps %d | rows %d, nIn %s, rate %s /s, interval mean %s ms sd %s -> variation %s %% (page: 100*SD/mean of the step intervals in the window; SD as the page computes it), min-max %s-%s | stretches %d, contact median %s, range %s | thr %.2f' % (
              label, f, a['fs'], a['dur'], a['gaps'], len(rows), an.get('nIn'), ('%.2f' % an['rate']) if an.get('rate') else '-', f0(iv.get('mean') and iv['mean'] * 1000), f0(iv.get('sd') and iv['sd'] * 1000),
              ('%.1f' % (100 * iv['sd'] / iv['mean'])) if iv.get('mean') else '-', f0(iv.get('min') and iv['min'] * 1000), f0(iv.get('max') and iv['max'] * 1000), len(ct), f0(np.median(ct)) if len(ct) else '-', ('%.0f-%.0f' % (ct.min(), ct.max())) if len(ct) else '-', an['thr']))
        riv = [r['interval'] * 1000 for r in rows if r.get('interval') is not None]
        if riv: print('               row intervals ms: %s ; SD sample %.1f, SD population %.1f, mean %.1f' % (' '.join('%.0f' % v for v in riv), np.std(riv, ddof=1), np.std(riv), np.mean(riv)))
        print('               summary: %s' % (an.get('summary') or '')[:600].replace('\n', ' | '))

    print('\n=== THIGH (Steps, Thigh) ===')
    for label in ('skip', 'legcycle-as-thigh'):
        a = R[label]; C = [x for x in (a['an'].get('thigh') or []) if x.get('ok')]; allc = a['an'].get('thigh') or []
        T = [x['time'] for x in C]
        print('%-18s file %s fs %.1f dur %.2f gaps %d: cycles ok %d (listed %d); cycle mean %s ms, rate %s /s, variation %s %%, range of motion %s' % (label, a['file'], a['fs'], a['dur'], a['gaps'], len(C), len(allc), f0(np.mean(T) * 1000) if T else '-',
              ('%.2f' % (1 / np.mean(T))) if T else '-', ('%.1f' % (100 * np.std(T, ddof=1) / np.mean(T))) if len(T) > 1 else '-', ('%.0f-%.0f deg' % (min(x['rom'] for x in C), max(x['rom'] for x in C))) if C else '-'))
        tot_dur[a['file']] = a['dur']

    print('\n=== SQUAT SETS (Lifting, Squat; also Jump squat and Any lift counts) ===')
    sm = {}
    for label, f, subj, load in SQUATS + [(l, f, s, None) for l, f, s in CONT]:
        a, j, u = R[label]; bar = a['an'].get('bar') or {}; reps = bar.get('reps') or []
        jr = ((j['an'] or {}).get('bar') or {}).get('reps') or []; ur = ((u['an'] or {}).get('bar') or {}).get('reps') or []
        mv = [r['mean'] for r in reps]; tot_dur[os.path.basename(f) if label.startswith('S3-85.2') else f] = a['dur']
        sm[label] = float(np.mean(mv)) if mv else float('nan')
        pl = a.get('plate') or {}
        print('%-9s S%d load %s  fs %.1f dur %.1f gaps %d | squat reps %d (skipped %s): mean v %s -> set mean %.3f; peak %s; depth cm %s; off shoulders ms %s | jump-squat mode reps %d: mean v %s | any-lift reps %d | plate applied %s dist %s | %s' % (
              label, subj, load if load else '?', a['fs'], a['dur'], a['gaps'], len(reps), bar.get('skipped'), ' '.join('%.2f' % v for v in mv), sm[label], ' '.join('%.2f' % r['peak'] for r in reps), ' '.join('%.0f' % (100 * (r.get('depth') or r.get('rom') or 0)) for r in reps),
              ' '.join(f0(r.get('off') and r['off'] * 1000) for r in reps), len(jr), ' '.join('%.2f' % r['mean'] for r in jr), len(ur), pl.get('applied'), pl.get('dist'), f))
        if label in ('C1', 'C3') or LIST:
            print('          squat reps t0: %s ; jump reps t0: %s ; keys %s' % (' '.join('%.1f' % r['t0'] for r in reps), ' '.join('%.1f' % r['t0'] for r in jr), sorted(reps[0].keys()) if reps else '-'))
    print('set means at equal load: 105 kg (S1): %s -> max-min %.3f ; pairwise %s' % (' '.join('%.3f' % sm[l] for l in ('S1-105.2', 'S1-105.3', 'S1-105.4')), max(sm[l] for l in ('S1-105.2', 'S1-105.3', 'S1-105.4')) - min(sm[l] for l in ('S1-105.2', 'S1-105.3', 'S1-105.4')),
          ' '.join('%.3f' % abs(sm[a] - sm[b]) for a, b in (('S1-105.2', 'S1-105.3'), ('S1-105.2', 'S1-105.4'), ('S1-105.3', 'S1-105.4')))))
    print('                         85 kg (S3): %.3f %.3f -> diff %.3f' % (sm['S3-85.2'], sm['S3-85.3'], abs(sm['S3-85.2'] - sm['S3-85.3'])))
    allm = [r['mean'] for l, *_ in SQUATS for r in (R[l][0]['an'].get('bar') or {}).get('reps') or []]
    print('13 sets: reps found %s ; mean velocity per rep %.2f-%.2f' % (' '.join(str(len((R[l][0]['an'].get('bar') or {}).get('reps') or [])) for l, *_ in SQUATS), min(allm), max(allm)))

    print('\n=== SNATCH SETS (Lifting, Snatch) ===')
    for label, f, load in SNATCH:
        a = R[label]; bar = a['an'].get('bar') or {}; reps = bar.get('reps') or []; tot_dur[f] = a['dur']
        print('%-6s %d kg fs %.1f dur %.1f gaps %d | lifts %d (skipped %s): peak %s ; height m %s ; caught %s ; t0 %s | plate applied %s | %s' % (label, load, a['fs'], a['dur'], a['gaps'], len(reps), bar.get('skipped'), ' '.join('%.2f' % r['peak'] for r in reps),
              ' '.join('%.2f' % (r.get('height') or 0) for r in reps), ' '.join(str(r.get('caught')) for r in reps), ' '.join('%.1f' % r['t0'] for r in reps), (a.get('plate') or {}).get('applied'), f))

    print('\n=== TOTAL RECORDING TIME of the files above (distinct files) ===')
    grp = lambda fs: sum(v for k, v in tot_dur.items() if k in fs)
    sp7 = [s[1] for s in SPRINTS[:7]]
    print('seven sprints %.1f s; eighth %.1f s; 13 squat sets %.1f s; continuous %.1f s; snatch %.1f s; leg cycle %.1f s; skipping %.1f s' % (grp(sp7), tot_dur[SPRINTS[7][1]], grp([s[1] for s in SQUATS]),
          grp([c[1] for c in CONT]), grp([s[1] for s in SNATCH]), tot_dur[F['legcycle']], tot_dur[F['skip']]))
    for k, v in tot_dur.items(): print('   %6.1f s  %s' % (v, k))

asyncio.run(main())
