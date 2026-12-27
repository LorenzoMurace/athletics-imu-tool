#!/usr/bin/env python3
"""Regression suite for the WitMotion trace viewer.

Builds the test page (src/ -> build/viewer-test.html, debug hook kept), opens it in headless
Chromium at phone size, loads recordings through the real file picker, and reads results through
window.__viewer. Two kinds of check:

  truth   simulated recordings with known answers (tests/fixtures/README.md); tolerances are
          the accuracy the page has been shown to reach. A failure here is a real regression.
  golden  values the page produced on real recordings when they were last accepted
          (tests/expected.json). A failure means "the output changed": look at why, and only if
          the change is intended, accept it with  --update.

Usage (from the repo root):
  python3 tests/regression.py              run everything, exit 1 on any failure
  python3 tests/regression.py -k squat     only cases whose name contains "squat"
  python3 tests/regression.py --part 1/3   every third case, starting at the first; the parts can run at the same time
  python3 tests/regression.py --update     re-record golden values (never changes truth checks)
  python3 tests/regression.py --shots      also save phone screenshots to build/shots/

Real recordings live in data/private/ (not committed). Cases that need them are skipped when
the files are missing.
Needs: pip install playwright && python3 -m playwright install chromium
"""
import asyncio, json, math, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FIX = os.path.join(ROOT, 'tests', 'fixtures')
PRIV = os.path.join(ROOT, 'data', 'private')
PAGE = os.path.join(ROOT, 'build', 'viewer-test.html')
EXPECTED = os.path.join(ROOT, 'tests', 'expected.json')
SHOTS = os.path.join(ROOT, 'build', 'shots')

args = sys.argv[1:]
UPDATE = '--update' in args
SHOT = '--shots' in args
FILTER = args[args.index('-k') + 1] if '-k' in args else None

PART = [int(v) for v in args[args.index('--part') + 1].split('/')] if '--part' in args else None
if PART:                          # its own test page, so that parts running together do not overwrite it
    PAGE = os.path.join(ROOT, 'build', 'viewer-test-%d.html' % PART[0])
    if UPDATE:
        sys.exit('--update records all the golden values at once: run it without --part')

results = []          # (case, check, ok, detail)
golden_now = {}       # case -> {key: value} recorded this run
golden = json.load(open(EXPECTED)) if os.path.exists(EXPECTED) else {}


def report(case, check, ok, detail=''):
    results.append((case, check, ok, detail))
    print(('  ok   ' if ok else '  FAIL ') + check + ('  ' + detail if detail else ''))


def truth(case, name, got, want, tol):
    ok = got is not None and abs(got - want) <= tol
    report(case, name, ok, 'got %s, true %s, tolerance ±%s' % (rnd(got), want, tol))


def gold(case, key, got, tol):
    """Compare with the recorded value; record the new one."""
    golden_now.setdefault(case, {})[key] = got
    want = golden.get(case, {}).get(key, None)
    if UPDATE:
        return
    if want is None:
        report(case, key, False, 'no golden value yet (run with --update to record %s)' % rnd(got))
        return
    if isinstance(want, list):
        ok = isinstance(got, list) and len(got) == len(want) and all(
            (a is None and b is None) or (a is not None and b is not None and abs(a - b) <= tol) for a, b in zip(got, want))
    elif isinstance(want, (int, float)) and got is not None:
        ok = abs(got - want) <= tol
    else:
        ok = got == want
    report(case, key, ok, '' if ok else 'got %s, golden %s (tolerance ±%s)' % (rnd(got), rnd(want), tol))


def rnd(x):
    if isinstance(x, float):
        return round(x, 4)
    if isinstance(x, list):
        return [rnd(v) for v in x]
    return x


def ms_list(xs):
    return [None if x is None else round(x * 1000) for x in xs]


# ---------------------------------------------------------------- page helpers
class Page:
    def __init__(self, pg):
        self.pg = pg

    async def open(self, path):
        name = os.path.basename(path)
        async with self.pg.expect_file_chooser() as fc:
            await self.pg.click('#open')
        ch = await fc.value
        await ch.set_files(path)
        await self.pg.wait_for_function('window.__viewer.state().file==%s' % json.dumps(name))
        await self.pg.wait_for_timeout(250)

    async def click(self, sel):
        await self.pg.click(sel)
        await self.pg.wait_for_timeout(150)

    async def state(self, expr='window.__viewer.state()'):
        return json.loads(await self.pg.evaluate('JSON.stringify(%s)' % expr))

    async def shot(self, name, selector=None):
        if not SHOT:
            return
        os.makedirs(SHOTS, exist_ok=True)
        if selector:
            await self.pg.locator(selector).first.scroll_into_view_if_needed()
            await self.pg.wait_for_timeout(150)
        await self.pg.screenshot(path=os.path.join(SHOTS, name + '.png'))


def need(*files):
    missing = [f for f in files if not os.path.exists(f)]
    if missing:
        print('  skip  (missing %s)' % ', '.join(os.path.relpath(m, ROOT) for m in missing))
        return False
    return True


# ---------------------------------------------------------------- cases
async def case_sample(P, c):
    st = await P.state()
    truth(c, 'embedded sample: samples', st['N'], 1000, 0)
    truth(c, 'embedded sample: rate (Hz)', st['fs'], 200, 0)


async def case_velocity(P, c):
    """Synthetic jump with known velocity and displacement (README in fixtures)."""
    await P.open(os.path.join(FIX, 'sim-velocity.txt'))
    v = (await P.state())['vel']
    truth(c, 'peak upward velocity (m/s)', v['peakUp'], 1.96, 0.03)
    truth(c, 'peak horizontal velocity (m/s)', v['peakH'], 1.47, 0.05)
    truth(c, 'upward displacement (m)', v['dUp'], 0.785, 0.02)
    truth(c, 'horizontal displacement (m)', v['dH'], 0.735, 0.03)
    gold(c, 'vel info', {k: (round(x, 3) if isinstance(x, float) else x) for k, x in v.items() if isinstance(x, (int, float))} if v else None, 0)
    await P.shot('velocity', '.panel >> nth=3')


async def case_thigh(P, c):
    await P.open(os.path.join(FIX, 'sim-thigh.txt'))
    await P.click('[data-mode="steps"]')
    await P.click('[data-place="thigh"]')
    cyc = [x for x in ((await P.state())['an']['thigh'] or []) if x.get('ok')]
    rate = len(cyc) / sum(x['time'] for x in cyc) if cyc else None
    rng = sum(x['rom'] for x in cyc) / len(cyc) if cyc else None
    truth(c, 'cycle rate (/s)', rate, 3.00, 0.03)
    truth(c, 'mean range, top minus previous low (deg)', rng, 80, 2)
    await P.click('[data-place="trunk"]')


async def case_bar_any(P, c):
    await P.open(os.path.join(FIX, 'sim-bar.txt'))
    await P.click('[data-mode="bar"]')
    await P.click('[data-lift="up"]')
    await P.pg.fill('#barLoad', '100')
    await P.pg.wait_for_timeout(150)
    b = (await P.state())['an']['bar']
    gold(c, 'reps', len(b['reps']), 0)
    gold(c, 'peak (m/s)', [round(r['peak'], 3) for r in b['reps']], 0.01)
    gold(c, 'mean (m/s)', [round(r['mean'], 3) for r in b['reps']], 0.01)
    # the power profile (W/kg per sample) must agree with the per-rep power figures at 100 kg
    for i, r in enumerate(b['reps']):
        truth(c, 'rep %d profile length (samples)' % (i + 1), len(r['pprof']), round(r['time'] * (await P.state())['fs']) + 1, 1)
        truth(c, 'rep %d peak of power profile (W)' % (i + 1), max(r['pprof']) * 100, r['pp'], 0.5)
        truth(c, 'rep %d mean of power profile (W)' % (i + 1), sum(r['pprof']) / len(r['pprof']) * 100, r['mp'], 0.5)
    svgs = await P.pg.evaluate('document.querySelectorAll("#analysis svg.fprof").length')
    truth(c, 'power profile plot drawn', svgs, 1, 0)


async def case_snatch(P, c):
    await P.open(os.path.join(FIX, 'sim-snatch.txt'))
    await P.click('[data-mode="bar"]')
    await P.click('[data-lift="snatch"]')
    b = (await P.state())['an']['bar']
    truth(c, 'lifts found', len(b['reps']), 2, 0)
    pl = (await P.state())['plate']
    report(c, 'sensor on the bar axis: no lever-arm correction', not (pl and pl['applied']), json.dumps(pl and {k: pl[k] for k in ('dist', 'used', 'segs')}))
    for i, r in enumerate(b['reps'][:2]):
        truth(c, 'lift %d peak velocity (m/s)' % (i + 1), r['peak'], 2.05, 0.03)
        truth(c, 'lift %d peak height (m)' % (i + 1), r['height'], 1.091, 0.02)
        truth(c, 'lift %d drop (m)' % (i + 1), r.get('drop'), 0.255, 0.02)
        truth(c, 'lift %d catch height (m)' % (i + 1), r.get('catchH'), 0.836, 0.02)
        truth(c, 'lift %d finish height (m)' % (i + 1), r.get('finishH'), 1.304, 0.03)
    await P.shot('snatch', '#metrics')


async def case_snatch_plate(P, c):
    """The same two snatches with the sensor on a plate 12.2 cm from the bar axis, a hand spin of the
    plate before the set; truths from generators/gen_snatch_plate.py."""
    await P.open(os.path.join(FIX, 'sim-snatch-plate.txt'))
    await P.click('[data-mode="bar"]')
    await P.click('[data-lift="snatch"]')
    st = await P.state()
    pl, b = st['plate'], st['an']['bar']
    report(c, 'lever arm found and applied', bool(pl and pl['applied']), json.dumps(pl and {k: pl[k] for k in ('dist', 'sd', 'used', 'turns', 'rms')}))
    if pl:
        truth(c, 'lever arm (m)', pl['dist'], 0.1221, 0.01)
        truth(c, 'spin used for it (turns)', pl['turns'], 1.86, 0.3)
    truth(c, 'lifts found', len(b['reps']), 2, 0)
    for i, r in enumerate(b['reps'][:2]):
        truth(c, 'lift %d peak velocity (m/s)' % (i + 1), r['peak'], 2.05, 0.05)
        truth(c, 'lift %d peak height (m)' % (i + 1), r['height'], 1.091, 0.03)
        truth(c, 'lift %d drop (m)' % (i + 1), r.get('drop'), 0.255, 0.03)
        truth(c, 'lift %d catch height (m)' % (i + 1), r.get('catchH'), 0.836, 0.03)
        truth(c, 'lift %d finish height (m)' % (i + 1), r.get('finishH'), 1.304, 0.04)
    text = await P.pg.inner_text('#metrics')
    report(c, 'note says the sensor sits off the axis', 'from the bar axis' in text)
    await P.shot('snatch-plate', '#metrics')
    # the same recording with the correction switched off, to show what it removes
    await P.pg.evaluate('window.__plateOff = true')
    await P.open(os.path.join(FIX, 'sim-snatch-plate.txt'))
    b2 = (await P.state())['an']['bar']
    report(c, 'without the correction (for the record)', True, 'lifts %d, peaks %s m/s, heights %s m' % (len(b2['reps']), [round(r['peak'], 2) for r in b2['reps']], [round(r['height'], 2) for r in b2['reps']]))
    await P.pg.evaluate('window.__plateOff = false')


async def case_jumpsquat(P, c):
    """Three simulated jump squats, bar tight on the shoulders; true values from generators/gen_jumpsquat.py."""
    await P.open(os.path.join(FIX, 'sim-jumpsquat.txt'))
    await P.click('[data-mode="bar"]')
    await P.click('[data-lift="jump"]')
    await P.pg.fill('#barLoad', '60')
    await P.pg.wait_for_timeout(150)
    b = (await P.state())['an']['bar']
    G = 9.80665
    T = [(1.2, 0.35), (1.5, 0.40), (1.8, 0.45)]
    truth(c, 'jump squats found', len(b['reps']), 3, 0)
    for i, (r, (v, d)) in enumerate(zip(b['reps'], T)):
        tf = 2 * v / G
        truth(c, 'rep %d take-off velocity (m/s)' % (i + 1), r.get('vto'), v, 0.05)
        truth(c, 'rep %d flight time (s)' % (i + 1), r.get('flight'), round(tf, 4), 0.010)
        truth(c, 'rep %d height from flight time (m)' % (i + 1), r.get('hF'), round(G * tf * tf / 8, 4), 0.015)
        truth(c, 'rep %d height from take-off velocity (m)' % (i + 1), r.get('hV'), round(v * v / (2 * G), 4), 0.02)
        truth(c, 'rep %d depth (m)' % (i + 1), r.get('depth'), d, 0.03)
    report(c, 'heights agree (no disagreement note)', not any(r.get('hDiff') for r in b['reps']))
    for i, r in enumerate(b['reps']):
        truth(c, 'rep %d peak of power profile (W)' % (i + 1), max(r['pprof']) * 60, r['pp'], 0.5)
    truth(c, 'power profile plot drawn', await P.pg.evaluate('document.querySelectorAll("#analysis svg.fprof").length'), 1, 0)
    text = await P.pg.inner_text('#metrics')
    report(c, 'load convention explained', 'system' in text and 'velocity-based-training' in text)
    await P.shot('jumpsquat', '#metrics')
    await P.pg.fill('#barLoad', '')


async def case_legpress(P, c):
    """Simulated pad on a 45 deg rail, 150 kg; true values from generators/gen_legpress.py."""
    await P.open(os.path.join(FIX, 'sim-legpress-pad.txt'))
    await P.click('[data-mode="bar"]')
    await P.click('[data-lift="lpss"]')
    await P.pg.fill('#barLoad', '150')
    await P.pg.wait_for_timeout(150)
    b = (await P.state())['an']['bar']
    T = [(3200, 0.248, 1.669), (3600, 0.209, 1.749), (4000, 0.187, 1.856)]
    truth(c, 'pushes found', len(b['reps']), 3, 0)
    truth(c, 'rail incline (deg)', b['lpss']['incline'], 45, 1)
    for i, (r, (F, push, v)) in enumerate(zip(b['reps'], T)):
        truth(c, 'push %d peak force (N)' % (i + 1), r['Fpk'], F, 0.02 * F)
        truth(c, 'push %d release speed (m/s)' % (i + 1), r['v'], v, 0.03)
        truth(c, 'push %d push time (s)' % (i + 1), r['push'], push, 0.015)
        truth(c, 'push %d speed from air time (m/s)' % (i + 1), r.get('vAir'), v, 0.12)
    await P.shot('legpress', '#metrics')


async def case_squats(P, c):
    files = sorted(f for f in os.listdir(PRIV) if f.startswith('squat_')) if os.path.isdir(PRIV) else []
    if not files:
        need(os.path.join(PRIV, 'squat_*.txt'))
        return
    await P.click('[data-mode="bar"]')
    await P.click('[data-lift="squat"]')
    for f in files:
        await P.open(os.path.join(PRIV, f))
        st = await P.state()
        b = st['an']['bar']
        report(c, f + ': sensor on the bar, no lever-arm correction', not (st['plate'] and st['plate']['applied']))
        truth(c, f + ': squats found', len(b['reps']), 2, 0)      # every set had exactly 2 reps
        gold(c, f + ' mean (m/s)', [round(r['mean'], 3) for r in b['reps']], 0.02)
        gold(c, f + ' depth (m)', [round(r['depth'], 3) for r in b['reps']], 0.02)
        if f == 'squat_a_5.txt':
            # the same two reps whatever the window, as long as it holds the start of their rises
            # (14.5 s: inside the first descent; the lift was found or lost with the window start before 2026-12-16)
            depths = [round(r['depth'], 2) for r in b['reps']]
            for a, z in [(5, 30), (10, 27), (14.5, 27), (15, 23)]:
                await P.pg.evaluate('window.__viewer.set(%s, %s)' % (a, z))
                await P.pg.wait_for_timeout(250)
                b2 = (await P.state())['an']['bar']
                truth(c, f + ': same reps with the window %s-%s s' % (a, z), len(b2['reps']), 2, 0)
                truth(c, f + ': same depths with the window %s-%s s' % (a, z), [round(r['depth'], 2) for r in b2['reps']] == depths, True, 0)
            await P.pg.evaluate('window.__viewer.set(null, null)')
            await P.pg.wait_for_timeout(250)


async def case_run_lower_back(P, c):
    f = os.path.join(PRIV, 'rec_20261114_122557.txt')
    if not need(f):
        return
    await P.open(f)
    await P.click('[data-mode="steps"]')
    await P.click('[data-place="trunk"]')
    for m in ('fall', 'benson'):
        await P.click('[data-method="%s"]' % m)
        rows = (await P.state())['an']['rows']
        gold(c, 'contact %s (ms)' % m, ms_list([r['contact'] for r in rows]), 2)
    gold(c, 'interval (ms)', ms_list([r['interval'] for r in rows]), 2)
    await P.click('[data-method="fall"]')
    await P.shot('run-lower-back', '#metrics')


async def case_ankle(P, c):
    for name in ('rec_20261114_152904.txt', 'rec_20261114_153626.txt'):
        f = os.path.join(PRIV, name)
        if not need(f):
            continue
        await P.open(f)
        await P.click('[data-mode="steps"]')
        await P.click('[data-place="leg"]')
        a = (await P.state())['an']['ankle'] or []
        gold(c, name + ' contact (ms)', [None if x.get('to') is None else round((x['to'] - x['td']) * 1000) for x in a], 3)
        await P.click('[data-place="trunk"]')


async def case_jumps(P, c):
    f = os.path.join(PRIV, 'rec_20261114_101300.txt')
    if not need(f):
        return
    await P.open(f)
    await P.click('[data-mode="jumps"]')
    j = (await P.state())['an']['jumps']
    gold(c, 'bounds [flight, contact] (ms)', [x for pair in j for x in pair], 3)
    await P.click('[data-mode="steps"]')


async def case_legpress_on_leg(P, c):
    """On the ankle the sensor turns with the limb: the page must warn."""
    f = os.path.join(PRIV, 'legpress_ankle.txt')
    if not need(f):
        return
    await P.open(f)
    await P.click('[data-mode="bar"]')
    await P.click('[data-lift="lpss"]')
    b = (await P.state())['an']['bar']
    lp = b.get('lpss') or {}
    report(c, 'warns that the sensor is not on the pad', lp.get('share', 1) < 0.8 or lp.get('rot', 0) > 60,
           'share %.2f, rotation %.0f deg/s' % (lp.get('share', 0), lp.get('rot', 0)))
    text = await P.pg.inner_text('#metrics')
    report(c, 'warning text shown', 'Fix it to the pad' in text)


async def case_day(P, c):
    """A training day: two people alternating, sets listed with best/mean and the change from the previous set."""
    await P.pg.evaluate('window.__viewer.dayClear(); window.__viewer.rosterClear()')
    await P.open(os.path.join(FIX, 'sim-bar.txt'))
    await P.click('[data-mode="bar"]')
    await P.click('[data-lift="up"]')
    await P.pg.fill('#whoName', 'Anna')
    await P.pg.fill('#dayLoad', '80')
    await P.pg.wait_for_timeout(150)
    await P.click('#dayAdd')
    d = (await P.state())['day']
    truth(c, 'first set listed', len(d['sets']), 1, 0)
    if d['sets']:
        s0 = d['sets'][0]
        report(c, 'set carries who, kind, load', s0['who'] == 'Anna' and s0['kind'] == 'Lift mean velocity' and s0['load'] == 80, json.dumps({k: s0[k] for k in ('who', 'kind', 'load', 'count', 'unit')}))
        report(c, 'no change on the first set', s0['dBest'] is None and s0['dayBest'])
    await P.open(os.path.join(FIX, 'sim-snatch.txt'))
    await P.click('[data-lift="snatch"]')
    await P.pg.fill('#whoName', 'Marco')
    await P.pg.fill('#dayLoad', '')
    await P.pg.wait_for_timeout(150)
    await P.click('#dayAdd')
    await P.open(os.path.join(FIX, 'sim-bar.txt'))
    await P.click('[data-lift="up"]')
    await P.pg.fill('#whoName', 'Anna')
    await P.pg.fill('#dayLoad', '80')
    await P.pg.wait_for_timeout(150)
    await P.click('#dayAdd')
    d = (await P.state())['day']
    truth(c, 'three sets listed', len(d['sets']), 3, 0)
    if len(d['sets']) == 3:
        s2 = d['sets'][2]
        report(c, 'Anna set 2 compared with set 1 (same file: change 0)', s2['n'] == 2 and s2['dBest'] is not None and abs(s2['dBest']) < 1e-6 and abs(s2['dMean']) < 1e-6, json.dumps({k: s2[k] for k in ('n', 'dBest', 'dMean', 'dayBest')}))
        report(c, 'Marco counted apart', d['sets'][1]['who'] == 'Marco' and d['sets'][1]['n'] == 1 and d['sets'][1]['kind'] == 'Snatch peak velocity')
    txt = await P.pg.inner_text('#dayTable')
    report(c, 'table names both people', 'Anna' in txt and 'Marco' in txt)
    report(c, 'already-added recording cannot be added twice', await P.pg.evaluate('document.getElementById("dayAdd").disabled'))
    # the comparison panel: Anna's two sets side by side, every number of the set, Show buttons
    cols = await P.pg.evaluate('document.querySelectorAll("#dayPanel .dcmp thead th").length - 1')
    truth(c, 'comparison panel lines up Anna\'s two sets', cols, 2, 0)
    ptxt = await P.pg.inner_text('#dayPanel')
    report(c, 'panel carries reps, best, mean and the other numbers of the set', all(w in ptxt for w in ('reps', 'best', 'mean', 'peak velocity', 'mean power')), ptxt[:160].replace('\n', ' | '))
    report(c, 'the set on screen is marked Shown', 'Shown' in ptxt)
    await P.pg.click('#dayPanel button[data-id]:not([disabled])')
    await P.pg.wait_for_timeout(300)
    report(c, 'Show opens the other set with its settings', (await P.state())['file'] == 'sim-bar.txt' and (await P.pg.get_attribute('[data-lift="up"]', 'aria-pressed')) == 'true')
    charts = await P.pg.evaluate('document.querySelectorAll("#dayChart svg").length')
    truth(c, 'one chart per kind of metric', charts, 2, 0)
    summ = await P.pg.evaluate('window.__viewer.dayText()')
    csv = await P.pg.evaluate('window.__viewer.dayCsv()')
    report(c, 'summary text lists sets and best of the day', 'Set 1' in summ and 'best of the day' in summ and 'Marco' in summ)
    truth(c, 'CSV has one row per set plus the header', len(csv.strip().split('\n')), 4, 0)
    await P.shot('day', '#day')
    # the athlete's sets file: written as the sets end, and opened again later it brings them back
    js = await P.pg.evaluate('window.__viewer.daySets("Anna")')
    o = json.loads(js)
    truth(c, 'sets file holds Anna\'s two sets with their recordings', len(o['sets']), 2, 0)
    report(c, 'sets file carries the analysis and the recording text', o['format'] == 'witmotion-trace-viewer sets' and 'AccX' in o['sets'][0]['recording'] and o['sets'][1]['best'] == o['sets'][0]['best'])
    path = os.path.join(ROOT, 'build', 'Anna_test.sets.json')
    with open(path, 'w', encoding='utf-8') as fh:
        fh.write(js)
    await P.pg.evaluate('window.__viewer.dayClear()')
    async with P.pg.expect_file_chooser() as fc:
        await P.pg.click('#open')
    await (await fc.value).set_files(path)
    await P.pg.wait_for_function('window.__viewer.state().day.sets.length === 2')
    await P.pg.wait_for_timeout(300)
    d = (await P.state())['day']
    truth(c, 'opening the sets file brings the two sets back', len(d['sets']), 2, 0)
    report(c, 'restored sets are marked saved in that file and the last one is shown', all(s['saved'] == 'Anna_test.sets.json' for s in d['sets']) and (await P.state())['file'] == 'sim-bar.txt' and 'Shown' in (await P.pg.inner_text('#dayPanel')))
    await P.open(os.path.join(FIX, 'sim-snatch.txt'))
    await P.pg.fill('#whoName', 'Marco')
    await P.pg.fill('#dayLoad', '')
    await P.click('[data-lift="snatch"]')
    await P.pg.wait_for_timeout(150)
    await P.click('#dayAdd')
    # the roster: names used so far, plus one added by Enter, kept across a reload; a name with no set today can be taken off
    await P.pg.fill('#whoName', 'Sara')
    await P.pg.press('#whoName', 'Enter')
    await P.pg.wait_for_timeout(150)
    roster = await P.pg.evaluate('window.__viewer.roster()')
    truth(c, 'roster holds the two athletes of the day and the name added with Enter', len(roster), 3, 0)
    report(c, 'chips show every name; only the name without a set today has a remove control', (await P.pg.evaluate('document.querySelectorAll("#dayWho .chip").length')) == 3 and (await P.pg.evaluate('document.querySelectorAll("#dayWho .chip-x").length')) == 1)
    # the day survives a reload (IndexedDB)
    await P.pg.reload()
    await P.pg.wait_for_timeout(800)
    d = (await P.state())['day']
    truth(c, 'sets restored after a reload', len(d['sets']), 3, 0)
    truth(c, 'roster restored after a reload', len(await P.pg.evaluate('window.__viewer.roster()')), 3, 0)
    P.pg.once('dialog', lambda dlg: asyncio.ensure_future(dlg.accept()))
    await P.pg.click('#dayWho .chip-x')
    await P.pg.wait_for_timeout(150)
    truth(c, 'the x takes the name off the roster', len(await P.pg.evaluate('window.__viewer.roster()')), 2, 0)
    # tapping a row shows that recording with its settings
    await P.pg.locator('#dayTable tbody tr').nth(2).click()
    await P.pg.wait_for_timeout(300)
    st = await P.state()
    report(c, 'tapping a row shows its recording with its setting', st['file'] == 'sim-snatch.txt' and (await P.pg.get_attribute('[data-lift="snatch"]', 'aria-pressed')) == 'true', st['file'])
    await P.pg.evaluate('window.__viewer.dayClear()')
    await P.pg.fill('#whoName', '')
    await P.pg.fill('#dayLoad', '')


async def case_sprint(P, c):
    """Simulated sprint with known speed, distance and steps, and a gyroscope that makes "up" drift
    about 9 degrees over the run (tests/fixtures/README.md): the tilt closure, the trial length, and
    a set of the day that follows the contact rule."""
    await P.pg.evaluate('window.__viewer.dayClear(); window.__viewer.rosterClear()')
    await P.open(os.path.join(FIX, 'sim-sprint.txt'))
    await P.click('[data-mode="steps"]')
    await P.click('[data-place="trunk"]')
    await P.click('[data-method="fall"]')
    await P.pg.fill('#trialLen', '')
    await P.pg.wait_for_timeout(200)
    st = await P.state()
    v = st['vel']
    truth(c, 'steps counted over the whole recording', st['an']['nIn'], 34, 0)
    truth(c, 'peak horizontal speed (m/s), tilt closure on', v['peakH'], 7.77, 1.2)
    truth(c, 'horizontal distance at the end (m), tilt closure on', v['dEndH'], 42.17, 6.5)
    report(c, 'closure found the tilt between the two still moments', v['closure'] is not None and 6 < v['closure']['tilt'] < 12, json.dumps(v['closure']))
    gold(c, 'peak speed, distance (closure on)', [round(v['peakH'], 2), round(v['dEndH'], 1)], 0.05)
    await P.pg.evaluate('window.__noClosure = true; window.__viewer.set(null, null)')
    await P.pg.wait_for_timeout(200)
    v0 = (await P.state())['vel']
    await P.pg.evaluate('window.__noClosure = false; window.__viewer.set(null, null)')
    await P.pg.wait_for_timeout(200)
    report(c, 'without the closure the same recording reads far lower (the error the closure removes)', v0['peakH'] < 5.5 and v0['dEndH'] < 30,
           'peak %.2f m/s, distance %.1f m without; true 7.77 m/s, 42.2 m' % (v0['peakH'], v0['dEndH']))
    gold(c, 'peak speed, distance (closure off)', [round(v0['peakH'], 2), round(v0['dEndH'], 1)], 0.05)
    # a run from a still start that ends quietly is taken to end at rest, until the switch is touched
    st = await P.state()
    chip = P.pg.locator('[data-vel="rest"]').first
    report(c, '“End at rest” is on by default for a run that starts and ends quietly', st['vel']['rest'] is True and await chip.get_attribute('aria-pressed') == 'true')
    await chip.click(); await P.pg.wait_for_timeout(250)
    off = (await P.state())['vel']['rest']
    await chip.click(); await P.pg.wait_for_timeout(250)
    report(c, 'the switch still turns it off and on', off is False and (await P.state())['vel']['rest'] is True)
    # the old sum (straight-line removal, acceleration listened to throughout) for the record
    await P.pg.evaluate('window.__oldSum = true; window.__viewer.set(null, null)')
    await P.pg.wait_for_timeout(250)
    vo = (await P.state())['vel']
    await P.pg.evaluate('window.__oldSum = false; window.__viewer.set(null, null)')
    await P.pg.wait_for_timeout(250)
    report(c, 'new sum is at least as close to the true peak speed as the old one', abs(v['peakH'] - 7.765) <= abs(vo['peakH'] - 7.765) + 0.02, 'new %.2f, old %.2f, true 7.77 m/s' % (v['peakH'], vo['peakH']))
    # step length: the mean is the distance over the steps; single steps do not alternate (true lengths change smoothly)
    st = await P.state()
    L = [r['length'] for r in st['an']['rows'][3:20] if r['length'] is not None]
    zig = max(abs(L[k + 1] - 2 * L[k] + L[k - 1]) for k in range(1, len(L) - 1)) if len(L) > 2 else None
    truth(c, 'step lengths change smoothly from step to step (m, second difference)', zig, 0, 0.12)
    report(c, 'analysis and summary give the mean step length and the top speed', 'mean step length' in (await P.pg.inner_text('#metrics')) and 'mean step length' in st['an']['summary'] and 'top speed' in st['an']['summary'])
    # trial length: only the steps that land within 20 m count
    await P.pg.fill('#trialLen', '20')
    await P.pg.wait_for_timeout(300)
    st = await P.state()
    T = st['an']['trial']
    report(c, 'trial length applied', bool(T and T['ok'] and T['closed']), json.dumps(T)[:200])
    if T and T['ok']:
        truth(c, 'steps inside the 20 m trial', st['an']['nIn'], 15, 1)
        truth(c, 'time to 20 m from the first movement (s)', T['time'], 3.70, 0.4)
        report(c, 'later steps stay in the table, flagged as outside', sum(1 for r in st['an']['rows'] if r['out']) == 34 - st['an']['nIn'])
        report(c, 'summary and analysis give the time to the distance', ('Time: %.2f s from the first movement' % T['time']) in st['an']['summary'] and 'time, rough' in (await P.pg.inner_text('#metrics')), '%.2f' % T['time'])
        report(c, 'summary says which steps the numbers are for', 'Trial: 20 m' in st['an']['summary'] and ('%d steps, ' % st['an']['nIn']) in st['an']['summary'])
        gold(c, 'trial: steps, mean contact (ms)', [st['an']['nIn'], round(st['an']['ctMean'] * 1000, 1)], 0.5)
    grey = await P.pg.locator('#metrics tr.out').count()
    report(c, 'steps after the trial are greyed in the table', grey == 34 - st['an']['nIn'], '%d rows' % grey)
    # a set of the day carries the trial; changing a setting of the same analysis rewrites it; another mode waits for "Update this set"
    await P.pg.fill('#whoName', 'Zed')
    await P.pg.wait_for_timeout(150)
    report(c, 'the day field mirrors the trial length', await P.pg.input_value('#dayTrial') == '20')
    await P.click('#dayAdd')
    d = (await P.state())['day']['sets']
    report(c, 'set of the day holds the trial and its steps only', len(d) == 1 and d[0]['trial'] == 20 and d[0]['count'] <= st['an']['nIn'] and d[0]['kind'] == 'Lower back contact',
           json.dumps({k: d[0].get(k) for k in ('kind', 'trial', 'count')}) if d else 'no set')
    csv = await P.pg.evaluate('window.__viewer.dayCsv()')
    report(c, 'set of the day keeps the time to the distance (panel, day text, table file)', bool(d) and abs(d[0]['trialTime'] - T['time']) < 1e-6
           and '\ntime\t' in (await P.pg.inner_text('#dayPanel')) and 'time to' not in (await P.pg.inner_text('#dayPanel')) and ('20 m in %.2f s' % T['time']) in (await P.pg.evaluate('window.__viewer.dayText()'))
           and csv.splitlines()[0].endswith('trial_m,trial_time_s') and csv.splitlines()[1].endswith('20,%.2f' % T['time']), csv.splitlines()[1][-40:])
    ptxt = await P.pg.inner_text('#dayPanel'); dtxt = await P.pg.evaluate('window.__viewer.dayText()')
    report(c, 'a running set counts steps, not reps (panel, table heading, day text)', '\nsteps\t' in ptxt and 'reps' not in ptxt and 'Steps' in (await P.pg.inner_text('#dayTable thead')) and ' steps, best ' in dtxt and '. Steps: ' in dtxt, ptxt[:120].replace('\n', ' | '))
    report(c, 'panel carries top speed and step length', 'top speed' in ptxt and 'step length' in ptxt)
    mean_fall = d[0]['mean'] if d else None
    await P.click('[data-method="benson"]')
    await P.pg.wait_for_timeout(200)
    d = (await P.state())['day']['sets']
    report(c, 'changing the rule to Benson rewrites the set and its summary', d[0]['kind'] == 'Lower back contact, Benson' and 'Benson 2019' in d[0]['summary'] and d[0]['method'] == 'benson' and d[0]['mean'] != mean_fall,
           json.dumps({k: d[0].get(k) for k in ('kind', 'method', 'mean')}))
    report(c, 'day summary and table name the rule', 'Benson' in await P.pg.evaluate('window.__viewer.dayText()') and 'Benson' in await P.pg.evaluate('window.__viewer.dayCsv()'))
    await P.click('[data-method="fall"]')
    await P.pg.wait_for_timeout(200)
    d = (await P.state())['day']['sets']
    report(c, 'back to Original restores the original values', d[0]['kind'] == 'Lower back contact' and abs(d[0]['mean'] - mean_fall) < 1e-9)
    await P.pg.fill('#dayTrial', '')
    await P.pg.wait_for_timeout(250)
    d = (await P.state())['day']['sets']
    btn = (await P.pg.inner_text('#dayAdd')).strip()
    report(c, 'clearing the trial length rewrites the set by itself (every setting of the same analysis is followed)', d[0].get('trial') is None and d[0].get('trialTime') is None and d[0]['count'] > 20 and btn == 'In today’s sets', btn)
    await P.click('[data-mode="jumps"]')
    d = (await P.state())['day']['sets']
    report(c, 'another kind of analysis does not rewrite the set; the button offers “Update this set”', d[0]['kind'] == 'Lower back contact' and (await P.pg.inner_text('#dayAdd')).strip() == 'Update this set', d[0]['kind'])
    await P.click('[data-mode="steps"]')
    # tapping the set later brings its settings back
    await P.pg.fill('#trialLen', '20')
    await P.pg.wait_for_timeout(200)

    await P.open(os.path.join(FIX, 'sim-velocity.txt'))
    await P.pg.fill('#trialLen', '')
    await P.pg.wait_for_timeout(150)
    await P.pg.locator('#dayTable tr[data-id]').first.click()
    await P.pg.wait_for_timeout(400)
    st2 = await P.state()
    report(c, 'tapping the set shows it with its trial length again, unchanged', await P.pg.input_value('#trialLen') == '20' and st2['file'] == 'sim-sprint.txt' and st2['day']['sets'][0]['trial'] == 20 and (await P.pg.inner_text('#dayAdd')).strip() == 'In today’s sets')
    w = await P.pg.evaluate('document.documentElement.scrollWidth')
    truth(c, 'no sideways scrolling at 390 px with the trial fields', w, 390, 0)
    await P.shot('sprint-trial', '#metrics')
    await P.shot('sprint-day', '#day')
    # the speed is summed along the body's own forward direction: in the slowdown the steps shorten
    st = await P.state()
    R = [r for r in st['an']['rows'] if r.get('speed') is not None and r.get('length') is not None]
    kf = max(range(len(R)), key=lambda k: R[k]['speed'])
    report(c, 'speed summed along the body’s forward direction; no step after the fastest is longer than the longest before it (+0.1 m)',
           st['vel']['along'] >= 1 and kf + 2 < len(R) and max(r['length'] for r in R[kf + 1:]) <= max(r['length'] for r in R[:kf + 1]) + 0.1,
           'fastest no. %d of %d' % (kf + 1, len(R)))
    # distance to the stop: the measured distance from still to still (true 42.17 m) constrains the sum
    await P.pg.fill('#trialLen', '20')
    await P.pg.wait_for_timeout(300)
    s0 = await P.state()
    await P.pg.fill('#stopLen', '42.17')
    await P.pg.wait_for_timeout(500)
    s1 = await P.state()
    top = lambda s: max(r['speed'] for r in s['an']['rows'] if r.get('speed') is not None)
    truth(c, 'with the distance to the stop: distance at the end (m)', s1['vel']['dEndH'], 42.17, 0.15)
    truth(c, 'with the distance to the stop: fastest step (m/s; true mean speed of the fastest step)', top(s1), 7.71, 0.08)
    truth(c, 'with the distance to the stop: time to 20 m (s)', s1['an']['trial']['time'], 3.70, 0.05)
    report(c, 'the distance to the stop brings the fastest step and the 20 m time closer to the truth', abs(top(s1) - 7.71) < abs(top(s0) - 7.71) and abs(s1['an']['trial']['time'] - 3.70) < abs(s0['an']['trial']['time'] - 3.70),
           'fastest %.2f -> %.2f (true 7.71), 20 m in %.2f -> %.2f s (true 3.70)' % (top(s0), top(s1), s0['an']['trial']['time'], s1['an']['trial']['time']))
    report(c, 'summary says the distance was given and what the sensor summed', 'Measured: distance to the stop 42.17 m (the sensor alone summed' in s1['an']['summary'] and 'the speeds were multiplied by 1.1' in s1['an']['summary'])
    await P.pg.fill('#stopLen', '90')
    await P.pg.wait_for_timeout(400)
    s2 = await P.state()
    report(c, 'a distance more than 40% off is not used, and the summary says so', abs(top(s2) - top(s0)) < 1e-6 and 'Not used' in s2['an']['summary'])
    # time at a mark: 20 m in 3.70 s (true), alone and together with the distance to the stop
    await P.pg.fill('#stopLen', '')
    await P.pg.fill('#markLen', '20'); await P.pg.fill('#markTime', '3.70')
    await P.pg.wait_for_timeout(500)
    s3 = await P.state()
    truth(c, 'time at a mark alone: time to 20 m (s)', s3['an']['trial']['time'], 3.70, 0.06)
    truth(c, 'time at a mark alone: fastest step (m/s)', top(s3), 7.71, 0.08)
    truth(c, 'time at a mark alone: distance at the end (m)', s3['vel']['dEndH'], 42.17, 0.5)
    await P.pg.fill('#stopLen', '42.17')
    await P.pg.wait_for_timeout(500)
    s4 = await P.state()
    truth(c, 'mark and stop distance: time to 20 m (s)', s4['an']['trial']['time'], 3.70, 0.06)
    truth(c, 'mark and stop distance: distance at the end (m)', s4['vel']['dEndH'], 42.17, 0.15)
    truth(c, 'mark and stop distance: fastest step (m/s)', top(s4), 7.71, 0.08)
    report(c, 'summary states the mark, what the sensor had by then, and the change', '20 m in 3.70 s (the sensor alone was at' in s4['an']['summary'] and 'multiplied by' in s4['an']['summary'],
           'mark alone: fastest %.2f, end %.1f m, 20 m in %.2f s | both: fastest %.2f, 20 m in %.2f s' % (top(s3), s3['vel']['dEndH'], s3['an']['trial']['time'], top(s4), s4['an']['trial']['time']))
    await P.pg.fill('#markTime', '30')
    await P.pg.wait_for_timeout(400)
    report(c, 'a mark time after the end of the run is not used', 'Not used: the run ends before that time.' in (await P.state())['an']['summary'])
    await P.pg.fill('#markLen', ''); await P.pg.fill('#markTime', '')
    await P.pg.wait_for_timeout(300)
    truth(c, 'no sideways scrolling at 390 px with the stop field', await P.pg.evaluate('document.documentElement.scrollWidth'), 390, 0)
    await P.pg.fill('#stopLen', '')
    await P.pg.wait_for_timeout(300)
    # load and distance together make a sled trial; the kilograms do not come along from a lift
    report(c, 'Steps on the lower back shows a sled load field, empty after lifting', await P.pg.is_visible('#loadBox') and (await P.pg.inner_text('#loadLabel')) == 'Sled load' and await P.pg.input_value('#barLoad') == '')
    await P.pg.fill('#barLoad', '10')
    await P.pg.wait_for_timeout(300)
    d = (await P.state())['day']['sets']
    summ = (await P.state())['an']['summary']
    dtxt = await P.pg.evaluate('window.__viewer.dayText()'); csv = await P.pg.evaluate('window.__viewer.dayCsv()')
    report(c, 'load and distance typed: the set becomes a sled trial (kind, summary, day text, table file)',
           bool(d) and d[0].get('sled') is True and d[0]['load'] == 10 and d[0]['trial'] == 20 and d[0]['kind'].endswith(', sled')
           and 'Sled trial: 10 kg on the sled over 20 m.' in summ and 'sled 10 kg' in dtxt and ',10,' in csv.splitlines()[1],
           json.dumps({k: d[0].get(k) for k in ('kind', 'sled', 'load', 'trial')}) if d else 'no set')
    truth(c, 'no sideways scrolling at 390 px with a sled trial', await P.pg.evaluate('document.documentElement.scrollWidth'), 390, 0)
    await P.shot('sprint-sled', '#day')
    await P.pg.fill('#barLoad', '')
    await P.pg.wait_for_timeout(300)
    d = (await P.state())['day']['sets']
    report(c, 'load removed: an ordinary sprint again', bool(d) and not d[0].get('sled') and d[0]['load'] is None and d[0]['kind'] == 'Lower back contact')
    await P.pg.fill('#barLoad', '10')
    await P.click('[data-mode="bar"]')
    report(c, 'the sled load does not follow into lifting', await P.pg.input_value('#barLoad') == '')
    await P.click('[data-mode="steps"]')
    t0 = await P.pg.input_value('#trialLen')
    await P.pg.fill('#trialLen', '')
    await P.pg.fill('#dayLoad', '40')
    await P.click('[data-mode="bar"]')
    report(c, 'kilograms typed in Today without a trial length stay when a lift is chosen, in both fields', await P.pg.input_value('#barLoad') == '40' and await P.pg.input_value('#dayLoad') == '40')
    await P.click('[data-mode="steps"]')
    report(c, 'and are gone again from lifting to Steps', await P.pg.input_value('#barLoad') == '' and await P.pg.input_value('#dayLoad') == '')
    await P.pg.fill('#trialLen', t0)
    await P.click('[data-mode="bar"]')
    await P.click('[data-mode="steps"]')
    await P.pg.fill('#trialLen', '')
    await P.pg.evaluate('window.__viewer.dayClear(); window.__viewer.rosterClear()')
    await P.pg.fill('#whoName', '')


async def case_ui(P, c):
    """Phone layout and controls."""
    await P.open(os.path.join(FIX, 'sim-snatch.txt'))
    w = await P.pg.evaluate('document.documentElement.scrollWidth')
    truth(c, 'no sideways scrolling at 390 px (page width)', w, 390, 0)
    # the banner that confirms a save: brief, nothing to press, a swipe sends it away
    await P.pg.evaluate("window.__viewer.saved('Anna_set1.txt')")
    await P.pg.wait_for_timeout(300)
    b = await P.pg.evaluate("(() => { const e = document.getElementById('toast'), r = e.getBoundingClientRect(); return [e.classList.contains('on'), e.textContent, e.getAttribute('role'), r.left + r.width / 2, r.top + r.height / 2, r.height, r.right <= 390 && r.left >= 0]; })()")
    report(c, 'a save shows a small banner with the file name', b[0] and b[1] == 'Saved: Anna_set1.txt' and b[2] == 'status' and b[5] < 60 and b[6], str(b))
    await P.pg.mouse.move(b[3], b[4])
    await P.pg.mouse.down()
    await P.pg.mouse.move(b[3] + 70, b[4], steps=4)
    await P.pg.mouse.up()
    report(c, 'a swipe sends the banner away', not await P.pg.evaluate("document.getElementById('toast').classList.contains('on')"))
    await P.pg.wait_for_timeout(350)
    await P.pg.evaluate("window.__viewer.saved('Anna_set2.txt')")
    await P.pg.wait_for_timeout(250)
    report(c, 'the next banner is back in its place', await P.pg.evaluate("(() => { const e = document.getElementById('toast'), r = e.getBoundingClientRect(); return e.classList.contains('on') && Math.abs(r.left + r.width / 2 - 195) < 3 && getComputedStyle(e).opacity > 0.9; })()"))
    await P.pg.wait_for_timeout(2900)
    report(c, 'and goes away by itself in under three seconds', not await P.pg.evaluate("document.getElementById('toast').classList.contains('on')"))
    n = await P.pg.locator('.panel .hide').count()
    report(c, 'every panel has a Hide button', n >= 6, '%d buttons' % n)
    await P.pg.locator('.panel .hide').nth(1).click()
    await P.pg.wait_for_timeout(100)
    hid = await P.pg.evaluate('JSON.parse(localStorage.getItem("wtv-hidden")||"[]")')
    report(c, 'hidden panel remembered', len(hid) == 1, str(hid))
    await P.pg.locator('.panel .hide').nth(1).click()
    rd = await P.pg.inner_text('.p3-read')
    report(c, '3D view shows speed readout', 'm/s' in rd, rd[:60])
    for sel in ['.p3 button[aria-label="Zoom in"]', '.p3 button[aria-label="Zoom out"]', '.p3 button[aria-label="Reset zoom and position"]', '[data-method="fall"]', '[data-method="benson"]', '[data-lift="squat"]', '[data-lift="jump"]',
                '[data-lift="snatch"]', '[data-lift="lpss"]', '[data-lift="up"]', '[data-place="thigh"]']:
        report(c, 'control exists ' + sel, await P.pg.locator(sel).count() == 1)
    report(c, 'two contact rules are offered, and Lee 2010 is not one of them', await P.pg.locator('[data-method]').count() == 2 and await P.pg.locator('[data-method="lee"]').count() == 0 and 'Lee' not in await P.pg.inner_text('body'))
    report(c, 'lifting mode button reads Lifting', (await P.pg.inner_text('[data-mode="bar"]')).strip() == 'Lifting')
    report(c, 'leg press button reads LPSS (push and release only)', (await P.pg.inner_text('[data-lift="lpss"]')).strip() == 'LPSS')


async def case_shared_contact(P, c):
    """A stretch between two flights that holds two counted landings is nobody's contact time:
    no value for either step, the flight after it for the last one only, a note, and the mean
    without it (2026-12-21; before, both steps showed the whole stretch, 554 ms twice in set 5)."""
    f = os.path.join(ROOT, 'data', 'examples', 'bounds_lower_back.txt')
    if need(f):
        await P.open(f)
        await P.click('[data-mode="steps"]')
        await P.click('[data-place="trunk"]')
        await P.click('[data-method="fall"]')
        st = await P.state()
        rows = st['an']['rows']
        sh = [k + 1 for k, r in enumerate(rows) if r.get('shared')]
        gold(c, 'bounds example: steps that share a stretch', sh, 0)
        report(c, 'steps that share a stretch have no contact time', len(sh) >= 2 and all(rows[k - 1]['contact'] is None for k in sh))
        report(c, 'only the last of them has the flight that follows', all(rows[k - 1]['flight'] is None for k in sh[:-1]) and rows[sh[-1] - 1]['flight'] is not None if sh else False)
        ct = [r['contact'] for r in rows if r['contact'] is not None]
        report(c, 'no contact time appears on two steps', len(set(ct)) == len(ct))
        truth(c, 'mean contact is the mean of the contacts shown (ms)', st['an']['ctMean'] * 1000, sum(ct) / len(ct) * 1000, 0.01)
        txt = await P.pg.inner_text('#metrics')
        report(c, 'analysis and summary say which steps have no contact time', ('No contact time for steps %s' % ', '.join(map(str, sh))) in txt and ('No contact time for steps %s' % ', '.join(map(str, sh))) in st['an']['summary'])
    f = os.path.join(PRIV, 'sprint_20261217_set5.txt')
    if need(f):
        await P.open(f)
        rows = (await P.state())['an']['rows']
        gold(c, 'set 5: steps', len(rows), 0)
        gold(c, 'set 5: contact of the first eight steps (ms)', ms_list([r['contact'] for r in rows[:8]]), 2)
        gold(c, 'set 5: flight of the first eight steps (ms)', ms_list([r['flight'] for r in rows[:8]]), 2)
        gold(c, 'set 5: interval of the first eight steps (ms)', ms_list([r['interval'] for r in rows[:8]]), 2)
        ct = [r['contact'] for r in rows if r['contact'] is not None]
        report(c, 'set 5: no contact time over 300 ms is shown', max(ct) < 0.3, 'longest %.0f ms' % (max(ct) * 1000))
        report(c, 'set 5: no contact time appears on two steps', len(set(ct)) == len(ct))


async def case_lee(P, c):
    """Port of Lee 2010 (lower back), kept for validation only and not offered in the page (taken out
    of the interface on 2026-12-21: 118 of 244 steps timed on real recordings, docs/validation.md).
    The rule is set through the debug hook __viewer.rule('lee'). Simulated steady running with known
    touchdowns and toe-offs (tests/fixtures/sim-run-foreaft.txt), and the rule's own contacts on the
    tracked running example as golden values."""
    await P.open(os.path.join(FIX, 'sim-run-foreaft.txt'))
    await P.click('[data-mode="steps"]')
    await P.click('[data-place="trunk"]')
    await P.pg.evaluate("window.__viewer.rule('lee')")
    st = await P.state()
    cs = [x for x in (st['contacts'] or []) if x.get('td') is not None and x.get('to') is not None]
    report(c, 'the page used Lee 2010', st['method'] == 'lee', str(st['method']))
    truth(c, 'simulated run: contacts with touchdown and toe-off', len(cs), 16, 0)
    truth(c, 'simulated run: largest touchdown error (ms)', max(abs(x['td'] - (0.3 + 0.3 * k)) for k, x in enumerate(cs)) * 1000 if len(cs) == 16 else None, 0, 5)
    truth(c, 'simulated run: largest toe-off error (ms)', max(abs(x['to'] - (0.45 + 0.3 * k)) for k, x in enumerate(cs)) * 1000 if len(cs) == 16 else None, 0, 5)
    rows = st['an']['rows']
    truth(c, 'simulated run: steps counted', len(rows), 16, 0)
    truth(c, 'simulated run: steps with a contact time', sum(1 for r in rows if r['contact'] is not None), 16, 0)
    truth(c, 'simulated run: mean contact (ms)', st['an']['ctMean'] * 1000 if st['an']['ctMean'] else None, 150, 5)
    # the simulated sprint has no braking peak above 15 m/s2: the rule cannot run there
    await P.open(os.path.join(FIX, 'sim-sprint.txt'))
    st = await P.state()
    report(c, 'where the rule cannot run the free-fall rule is used', st['method'] == 'fall', str(st['method']))
    f = os.path.join(ROOT, 'data', 'examples', 'run_lower_back.txt')
    if need(f):
        await P.open(f)
        st = await P.state()
        gold(c, 'running example: rule used', st['method'], 0)
        gold(c, 'running example: contacts of the rule (ms)', ms_list([x['to'] - x['td'] if x.get('to') is not None else None for x in st['contacts']]), 2)
    await P.pg.evaluate("window.__viewer.rule('fall')")
    report(c, 'back to Original', (await P.state())['method'] == 'fall' and await P.pg.get_attribute('[data-method="fall"]', 'aria-pressed') == 'true')


async def case_beep(P, c):
    """The start beep: made while recording, marked in the trace, saved in the file and read back."""
    hidden = await P.pg.is_hidden('#beepBtn')
    # a made-up sensor through the page's own packet reader: 200 Hz, each sample carrying its number in
    # X, delivered 40-70 ms late in order; questions reach it in 10-20 ms and are answered in the stream
    await P.pg.evaluate('''() => {
      const V = window.__viewer; V.liveFake(true); let made = 0, free = 0; const line = [], t0 = performance.now(), late = () => 40 + Math.random() * 30;
      const pack = (f, v) => { const b = new Uint8Array(20), d = new DataView(b.buffer); b[0] = 0x55; b[1] = f; v(d); return Array.from(b); };
      const put = (at, b) => { free = Math.max(free, at + late()); line.push([free, b]); };
      window.__sensor = { t0: performance.timeOrigin + t0, asked: [] };
      const cmds = [];
      V.fakeTx(q => { const A = window.__sensor.asked; A.push(Array.from(q)); if (A.length !== 2) cmds.push([performance.now() + 10 + Math.random() * 10, q[3]]); return Promise.resolve(); });   // the second question is lost
      window.__feed = setInterval(() => {
        const now = performance.now();
        while (t0 + made * 5 <= now) {
          const at = t0 + made * 5, k = made++;
          while (cmds.length && cmds[0][0] <= at) { const q = cmds.shift(); put(q[0], pack(0x71, d => d.setUint8(2, q[1]))); }
          put(at, pack(0x61, d => { d.setInt16(2, k, true); d.setInt16(6, 2048, true); }));
        }
        let out = []; while (line.length && line[0][0] <= now) out = out.concat(line.shift()[1]);
        if (out.length) V.ingest(out);
      }, 15); }''')
    await P.pg.click('#recBtn')
    await P.pg.wait_for_timeout(1800)
    report(c, 'Beep is offered only while recording', hidden and await P.pg.is_visible('#beepBtn'))
    # on the touch: the beep is there before the finger lifts
    await P.pg.evaluate('''() => document.getElementById('beepBtn').addEventListener('pointerdown', () => { window.__down = performance.timeOrigin + performance.now(); }, true)''')
    await P.pg.hover('#beepBtn')
    await P.pg.mouse.down()
    n = len((await P.state('window.__viewer.beeps()'))['live'])
    await P.pg.mouse.up()
    truth(c, 'it sounds on the touch, before the finger lifts', n, 1, 0)
    b = await P.state('window.__viewer.beeps()')
    lag = b['live'][0] - await P.pg.evaluate('window.__down')
    report(c, 'the sound is heard within 200 ms of the touch (this computer)', 0 <= lag < 200, '%.0f ms' % lag)
    await P.pg.wait_for_timeout(500)
    truth(c, 'lifting the finger adds no second beep', len((await P.state('window.__viewer.beeps()'))['live']), 1, 0)
    await P.pg.wait_for_timeout(1200)
    await P.shot('beep-live', '#live')
    await P.pg.click('#recBtn')
    await P.pg.evaluate('clearInterval(window.__feed); window.__viewer.liveFake(false)')
    # the check made on connecting: a sensor that keeps silent, and one that cannot be written to
    await P.pg.evaluate('() => { window.__viewer.fakeTx(() => Promise.resolve()); window.__viewer.ask(true); }')
    await P.pg.wait_for_timeout(3200)
    a = await P.pg.evaluate('window.__viewer.ask()')
    report(c, 'a sensor that does not answer is reported', a['state'] == 'no' and 'did not answer' in a['why'], str(a))
    await P.pg.evaluate("() => { window.__viewer.fakeTx(() => Promise.reject(new Error('GATT write not permitted'))); window.__viewer.ask(true); }")
    await P.pg.wait_for_timeout(300)
    a = await P.pg.evaluate('window.__viewer.ask()')
    report(c, 'a refused question is reported with its reason', a['state'] == 'no' and 'not permitted' in a['why'], str(a))
    await P.pg.evaluate('window.__viewer.fakeTx(null)')
    b = await P.state('window.__viewer.beeps()')
    truth(c, 'one mark in the trace', len(b['t']), 1, 0)
    asked = await P.pg.evaluate('window.__sensor.asked')
    report(c, 'the sensor is only asked to read, a few times, after the beep', 3 <= len(asked) <= 9 and all(q[:3] == [0xFF, 0xAA, 0x27] and 0x30 <= q[3] <= 0x3F and q[4] == 0 for q in asked), '%d questions' % len(asked))
    truth(c, 'one lost answer does not stop the others', b['syncs'], len(asked) - 1, 1)
    first = round((await P.pg.evaluate('window.__viewer.series("Acceleration", 0)[0]')) * 2048)
    true_t = (b['live'][0] - await P.pg.evaluate('window.__sensor.t0')) / 1000 - first * 0.005
    err = (b['t'][0] - true_t) * 1000
    report(c, 'the true moment lies within the stated ±', b['pm'][0] is not None and abs(err) <= b['pm'][0] * 1000 + 2, 'off by %.1f ms, stated ±%s ms' % (err, b['pm'][0] and round(b['pm'][0] * 1000, 1)))
    txt = await P.pg.evaluate('window.__viewer.recText()')
    rows = [r.split('\t') for r in txt.split('\r\n')[:-1]]
    report(c, 'the file has a Beep column with one entry and a Sync column with every answer', rows[0][-2:] == ['Beep', 'Sync'] and sum(1 for r in rows[1:] if r[-2]) == 1 and sum(1 for r in rows[1:] if r[-1]) == b['syncs'] and all(len(r) == 13 for r in rows))
    path = os.path.join(ROOT, 'build', 'beep_test.txt')
    with open(path, 'w', encoding='utf-8', newline='') as fh:
        fh.write(txt)
    await P.open(path)
    again = (await P.state('window.__viewer.beeps()'))['t']
    truth(c, 'the mark is at the same time in the reopened file', again[0] if again else None, b['t'][0], 0.002)
    # the line itself: a column of ink through the acceleration panel
    dark = await P.pg.evaluate('''() => { const V = window.__viewer.state(), c = document.querySelector('.panel canvas'), r = c.width / c._w;
      const x = Math.round(Math.round((window.__viewer.beeps().t[0] - V.view.t0) / (V.view.t1 - V.view.t0) * c._w) * r), h = c.height, d = c.getContext('2d').getImageData(x, 0, 1, h).data;
      let n = 0; for (let y = 0; y < h; y++) if (d[4 * y + 3] > 200 && d[4 * y] + d[4 * y + 1] + d[4 * y + 2] < 200) n++; return n / h; }''')
    report(c, 'a vertical line is drawn at the beep', dark > 0.6, '%.0f%% of the height' % (dark * 100))
    await P.pg.evaluate('window.__viewer.set(window.__viewer.beeps().t[0] + 0.3, null)')
    rd = await P.pg.inner_text('#readout')
    report(c, 'a marker reads its time after the beep', 'after beep' in rd and any(('%d ms (±' % m) in rd for m in range(297, 304)), rd)
    await P.shot('beep-trace', '#panels')
    await P.pg.evaluate('window.__viewer.set(null, null)')
    await P.open(os.path.join(FIX, 'sim-bar.txt'))
    old = await P.pg.evaluate('window.__viewer.recText()')
    report(c, 'a recording without beeps is saved as before', 'Beep' not in old and (await P.state('window.__viewer.beeps()'))['t'] == [])


async def case_forcecurve(P, c):
    """A bar on pins pushed at a beep, 20 / 60 / 100 / 160 kg; true values from generators/gen_forcecurve.py."""
    # per weight: force at 300, 500 and 700 ms after each beep (None: not lifted yet), peak force
    T = {20: ([356, 356, 356], [244, 201, 177], [31, 37, 41], 356), 60: ([993, 796, 891], [835, 1068, 1068], [115, 89, 94], 1068), 100: ([None, 991, None], [1371, 1404, 1387], [406, 509, 438], 1435), 160: ([None] * 3, [None] * 3, [None] * 3, None)}
    END = {20: [518, 503, 493], 60: [527, 566, 549], 100: [607, 572, 592]}
    LIFT = {20: [216.3, 200.9, 190.9], 60: [229.9, 269.1, 251.9], 100: [333.4, 297.8, 317.5]}
    await P.pg.evaluate('window.__viewer.dayClear(); window.__viewer.rosterClear()')
    await P.pg.evaluate('window.__viewer.set(null, null)')
    num = lambda s: None if '<' in s else float(s)
    for kg in (60, 20, 160, 100):          # not in order: the page sorts by weight
        await P.open(os.path.join(FIX, 'sim-forcecurve-%d.txt' % kg))
        await P.click('[data-mode="bar"]')
        await P.click('[data-lift="squat"]')
        if await P.pg.get_attribute('#curveBtn', 'aria-pressed') != 'true':
            await P.click('#curveBtn')
        await P.pg.fill('#whoName', 'Anna')
        await P.pg.fill('#barLoad', str(kg))
        await P.pg.wait_for_timeout(150)
        reps = (await P.state())['an']['bar']['reps']
        truth(c, '%d kg: pushes found' % kg, len(reps), 3, 0)
        rows = await P.pg.evaluate("[...document.querySelectorAll('#metrics tbody tr')].map(r => [...r.cells].map(x => x.innerText))")
        W = '< %d' % round(kg * 9.80665)
        report(c, '%d kg: time from the beep to the lift' % kg, all(r[1] == '–' if kg == 160 else abs(float(r[1]) - LIFT[kg][i]) <= 10 for i, r in enumerate(rows)), '%s, true %s' % ([r[1] for r in rows], LIFT.get(kg)))
        for col, ms, tr in ((2, 300, T[kg][0]), (3, 500, T[kg][1]), (4, 700, T[kg][2])):
            got = [r[col] for r in rows]
            # a push that lifts or ends within 10 ms of the time may read either way; once it is over, a dash
            over = lambda i, g: kg in END and ((ms > END[kg][i] and g == '–') or (abs(END[kg][i] - ms) <= 12 and (g == '–' or num(g) <= kg * 9.80665 + 80)))
            ok = all(over(i, g) or ((g == W) if t is None else (g != '–' and num(g) is not None and abs(num(g) - t) <= 80) or (kg in LIFT and abs(LIFT[kg][i] - ms) < 10 and g == W)) for i, (g, t) in enumerate(zip(got, tr)))
            report(c, '%d kg: force at %d ms within 80 N of the truth, less than the weight, or over' % (kg, ms), ok, '%s, true %s' % (got, tr))
        if kg == 160:
            report(c, '160 kg never lifts: its peak is less than its weight', [r[5] for r in rows] == [W] * 3, str([r[5] for r in rows]))
        else:
            truth(c, '%d kg: peak force (N)' % kg, max(num(r[5]) for r in rows), T[kg][3], T[kg][3] * 0.03)
            report(c, '%d kg: lift-off within the stated ± of the beep, plus 5 ms' % kg, all(r['pm'] is not None and abs(r['lo'] * 1000 - x) <= r['pm'] * 1000 + 5 for r, x in zip(reps, LIFT[kg])))
        if kg in END:
            report(c, '%d kg: the curve ends with the push, within 15 ms' % kg, all(abs(r['end'] * 1000 - x) <= 15 for r, x in zip(reps, END[kg])), '%s, true %s' % ([round(r['end'] * 1000) for r in reps], END[kg]))
        if kg == 100:      # the lighter weights hold a flat top, where any moment can be the highest
            report(c, '100 kg: time to peak within 30 ms', all(abs(float(r[6]) - x) <= 30 for r, x in zip(rows, (583, 547, 567))), str([r[6] for r in rows]))
        await P.click('#dayAdd')
    await P.shot('forcecurve-analysis', '#analysis')
    g = await P.pg.evaluate('''() => { const d = document.getElementById('dayCurves'), L = [...d.querySelectorAll('.curveline')].map(x => x.style.stroke);
      return { lines: L.length, colours: new Set(L).size, below: d.getBoundingClientRect().top >= document.getElementById('dayTable').getBoundingClientRect().bottom - 1,
        rows: [...d.querySelectorAll('tbody tr')].map(r => [...r.cells].map(x => x.innerText.trim())), wide: document.documentElement.scrollWidth, table: document.getElementById('dayTable').innerText }; }''')
    report(c, 'the graph under the table of the day has nine curves in three colours', g['lines'] == 9 and g['colours'] == 3 and g['below'], str((g['lines'], g['colours'], g['below'])))
    report(c, 'weights in order, then the highest and its share of the peak', [r[0].split(' ')[0] for r in g['rows']] == ['20', '60', '100', '160', 'Highest', '%'], str(g['rows']))
    report(c, '100 kg had mostly not lifted by 300 ms; at 700 ms every push is over', g['rows'][2][2] == '< 981' and g['rows'][4][4] == '–' and [r[4] for r in g['rows'][:3]] == ['–'] * 3 and g['rows'][5][4] == '–' and g['rows'][5][5] == '100%')
    report(c, 'the weight that never lifted is in the table of the day as less than its weight', '< 1569' in g['table'])
    truth(c, 'no sideways scrolling at 390 px', g['wide'], 390, 0)
    await P.shot('forcecurve-force', '#dayCurves')
    await P.shot('forcecurve-table', '#dayTable')
    await P.pg.locator('#dayCurves [data-curve="V"]').click()
    await P.pg.wait_for_timeout(150)
    report(c, 'the graph switches to velocity', 'Velocity, m/s' in await P.pg.inner_text('#dayCurves'))
    await P.pg.locator('#dayCurves [data-curve="F"]').click()
    # dragging a time line of the graph: the nearest line follows the finger, the tables follow on release
    async def drag(a, b, sel='#dayCurves'):
        await P.pg.locator(sel + ' .curvegraph').first.scroll_into_view_if_needed()
        pos = await P.pg.evaluate("""([sel, a, b]) => { const g = document.querySelector(sel + ' .curvegraph'), r = g.getBoundingClientRect(), d = g.dataset.x.split(',').map(Number);
          const X = s => r.left + (d[1] + s / d[3] * (d[2] - d[1])) / d[0] * r.width; return [X(a), X(b), r.top + r.height / 2]; }""", [sel, a, b])
        await P.pg.mouse.move(pos[0], pos[2])
        await P.pg.mouse.down()
        await P.pg.mouse.move((pos[0] + pos[1]) / 2, pos[2] + 3, steps=3)
        mid = await P.pg.evaluate("sel => [...document.querySelectorAll(sel + ' .curvegraph .curveat text')].map(x => parseInt(x.textContent))", sel)
        await P.pg.mouse.move(pos[1], pos[2], steps=3)
        await P.pg.mouse.up()
        await P.pg.wait_for_timeout(120)
        return mid, await P.pg.evaluate("[...document.querySelectorAll('#dayCurves thead th')].slice(2, -2).map(x => parseInt(x.innerText))")
    near = lambda got, want: len(got) == len(want) and all(abs(a - b) <= 10 for a, b in zip(got, want))
    mid, g1 = await drag(0.3, 0.4)
    report(c, 'a line follows the drag and shows its time on the way', near(mid, [350, 500, 700]) and near(g1, [400, 500, 700]), '%s then %s' % (mid, g1))
    _, g2 = await drag(0.7, 0.45)
    report(c, 'a line dragged past another: the times stay in order', near(g2, [400, 450, 500]), str(g2))
    _, g3 = await drag(0.62, 0.3)
    report(c, 'a drag that starts away from the lines moves nothing', g3 == g2, str(g3))
    _, g3 = await drag(0.5, 0.6)
    n3 = await P.pg.evaluate("[...document.querySelectorAll('.curvegraph')].map(g => g.querySelectorAll('.curveat').length)")
    report(c, 'always three lines, in every graph', near(g3, [400, 450, 600]) and set(n3) == {3}, '%s %s' % (g3, n3))
    txt = await P.pg.evaluate('window.__viewer.dayText()')
    report(c, 'the summary of every set follows the times', txt.count(' at %d ms' % g3[0]) >= 12 and ' at 300 ms' not in txt, txt[-400:])
    await P.pg.locator('#dayCurves [data-curve="reset"]').click()
    await P.pg.wait_for_timeout(120)
    report(c, 'the button brings 300, 500 and 700 ms back', await P.pg.evaluate("[...document.querySelectorAll('#dayCurves thead th')].slice(2, -2).map(x => parseInt(x.innerText))") == [300, 500, 700])
    # "From lift": the times start where the bar leaves the pins, with three times of their own
    await P.pg.locator('#dayCurves [data-curve="lift"]').click()
    await P.pg.wait_for_timeout(150)
    g = await P.pg.evaluate("""(() => { const d = document.getElementById('dayCurves'); return {
        head: [...d.querySelectorAll('thead th')].slice(2, -2).map(x => parseInt(x.innerText)),
        rows: [...d.querySelectorAll('tbody tr')].map(r => [...r.cells].map(x => x.innerText.trim())),
        x0: [...d.querySelectorAll('.curveline')].map(l => parseFloat(l.getAttribute('points'))), wait: d.querySelectorAll('.curvewait').length }; })()""")
    report(c, 'From lift: its own times, 50, 100 and 200 ms', g['head'] == [50, 100, 200], str(g['head']))
    # F = 1500 N (1 - exp(-(t + time to lift-off) / 0.12 s)), at most m (g + 8 m/s2)
    LT = {0: (356, 356, 356), 1: (899, 1068, 1068), 2: (1158, 1274, 1402)}
    report(c, 'From lift: force 50, 100 and 200 ms after the lift within 40 N of the truth', all(abs(num(g['rows'][k][2 + j]) - LT[k][j]) <= 40 for k in LT for j in range(3)), str([r[2:5] for r in g['rows'][:3]]))
    report(c, 'From lift: every curve starts at zero, and only the weight never lifted keeps its dotted line', len(set(g['x0'])) == 1 and g['wait'] == 1 and g['rows'][3][2] == '< 1569', '%s %d' % (set(g['x0']), g['wait']))
    report(c, 'From lift: time to peak counts from the lift (100 kg: 250 ms)', abs(float(g['rows'][2][6]) - 250) <= 30, g['rows'][2][6])
    _, gl = await drag(0.2, 0.15)
    txt = await P.pg.evaluate('window.__viewer.dayText()')
    report(c, 'From lift: a line is dragged, the summaries say "after lift", a weight never lifted has no times', near(gl, [50, 100, 150]) and ' N 150 ms after lift' in txt and ' at 300 ms' not in txt and 'not lifted, peak < 1569 N' in txt, str(gl))
    await P.shot('forcecurve-lift', '#dayCurves')
    await P.pg.locator('#dayCurves [data-curve="reset"]').click()
    await P.pg.locator('#dayCurves [data-curve="beep"]').click()
    await P.pg.wait_for_timeout(150)
    report(c, 'From beep again: 300, 500 and 700 ms were kept', await P.pg.evaluate("[...document.querySelectorAll('#dayCurves thead th')].slice(2, -2).map(x => parseInt(x.innerText))") == [300, 500, 700])
    o = json.loads(await P.pg.evaluate('window.__viewer.daySets("Anna")'))
    report(c, 'the sets file keeps the curves', all(len(s['curves']) == 3 for s in o['sets']))
    txt = await P.pg.evaluate('window.__viewer.dayText() + window.__viewer.dayCsv()')
    report(c, 'the summary says "less than the weight" and holds no broken numbers', '< 1569 N at 300 ms' in txt and 'not lifted' in txt and 'lifted at ' in txt and 'NaN' not in txt and 'undefined' not in txt and 'null' not in txt, txt[:200])
    # the switch belongs to Squat and Jump squat: gone on another lift, and off again Squat counts squats
    await P.click('[data-lift="snatch"]')
    report(c, 'the switch is gone on Snatch', await P.pg.is_hidden('#curveBtn') and not (await P.state())['an']['bar'].get('curve'))
    await P.click('[data-lift="squat"]')
    report(c, 'and is still on when Squat comes back', (await P.state())['an']['bar'].get('curve') is True)
    # a squat set and a test set of the day bring their own switch back
    await P.click('#curveBtn')
    await P.pg.wait_for_timeout(100)
    report(c, 'turning the switch off leaves the set of the day alone', (await P.pg.inner_text('#dayAdd')) == 'Update this set' and len(await P.pg.query_selector_all('#dayCurves .curveline')) == 9)
    await P.pg.locator('#dayTable tr[data-id]').first.click()
    await P.pg.wait_for_timeout(300)
    report(c, 'showing a test set turns the switch on', await P.pg.get_attribute('#curveBtn', 'aria-pressed') == 'true')
    # jumps from pins: the same reading, up to take-off, and apart from the squats in the day
    await P.open(os.path.join(FIX, 'sim-forcecurve-jump-60.txt'))
    await P.click('[data-lift="jump"]')
    await P.pg.fill('#barLoad', '60')
    await P.pg.wait_for_timeout(150)
    b = (await P.state())['an']['bar']
    report(c, 'the switch works with Jump squat', b.get('curve') is True and b['lift'] == 'jump' and await P.pg.is_visible('#curveBtn'))
    truth(c, 'jumps from pins: pushes found', len(b['reps']), 3, 0)
    report(c, 'jumps from pins: lift-off within 10 ms, end of the push within 15 ms', all(abs(r['lo'] * 1000 - x) <= 10 and abs(r['end'] * 1000 - y) <= 15 for r, x, y in zip(b['reps'], (253.1, 249.5, 280.5), (521, 517, 548))), str([(round(r['lo'] * 1000), round(r['end'] * 1000)) for r in b['reps']]))
    truth(c, 'jumps from pins: peak force of the push, not of the landing (N)', max(r['pf'] for r in b['reps']), 1068, 32)
    truth(c, 'jumps from pins: peak velocity (m/s)', b['reps'][0]['peak'], 1.756, 0.03)
    rows = await P.pg.evaluate("[...document.querySelectorAll('#metrics tbody tr')].map(r => [...r.cells].map(x => x.innerText))")
    report(c, 'jumps from pins: force at 300 and 500 ms within 80 N, over by 700 ms', all(abs(float(r[2]) - x) <= 80 and abs(float(r[3]) - y) <= 80 and r[4] == '–' for r, x, y in zip(rows, (884, 902, 725), (1068, 1055, 1068))), str(rows))
    await P.click('#dayAdd')
    g = await P.pg.evaluate("[...document.querySelectorAll('#dayCurves .curvetitle')].map(t => t.innerText)")
    n = await P.pg.evaluate("[...document.querySelectorAll('#dayCurves .curvegraph')].map(s => s.querySelectorAll('.curveline').length)")
    report(c, 'squats and jumps have their own graph in the day', len(g) == 2 and g[0].startswith('Squat') and g[1].startswith('Jump squat') and n == [9, 3], str((g, n)))
    report(c, 'and the jump is not compared with squats at the same weight', 'Force curve test (jump), 60 kg' in (await P.pg.inner_text('#dayTable')).replace('\u00a0', ' ') and '(jump)' in await P.pg.evaluate('window.__viewer.dayText()'))
    truth(c, 'no sideways scrolling with both kinds in the day', await P.pg.evaluate('document.documentElement.scrollWidth'), 390, 0)
    w = await P.pg.evaluate("(() => { const t = document.querySelector('#dayTable table').getBoundingClientRect(), d = document.getElementById('dayTable').getBoundingClientRect(); return t.right - d.right; })()")
    report(c, 'the table of the day stays inside its box', w <= 1, '%.0f px over' % w)
    await P.shot('forcecurve-jump', '#dayTable')
    await P.pg.locator('#dayTable tr[data-id]').first.click()
    await P.pg.wait_for_timeout(300)
    report(c, 'showing a squat set brings Squat back, with the switch', await P.pg.get_attribute('[data-lift="squat"]', 'aria-pressed') == 'true' and await P.pg.get_attribute('#curveBtn', 'aria-pressed') == 'true')
    # a bar that vibrates: "Smooth" averages over one period of the ripple found in the pushes
    await P.open(os.path.join(FIX, 'sim-forcecurve-ripple-jump-40.txt'))
    await P.click('[data-lift="jump"]')
    if await P.pg.get_attribute('#curveBtn', 'aria-pressed') != 'true':
        await P.click('#curveBtn')
    await P.pg.fill('#barLoad', '40')
    await P.pg.wait_for_timeout(150)
    b = (await P.state())['an']['bar']
    report(c, 'vibrating bar: ripple of 11.5 Hz found in every push, within 0.6 Hz', all(abs((r.get('rf') or 0) - 11.5) <= 0.6 for r in b['reps']), str([r.get('rf') for r in b['reps']]))
    grab = "[...document.querySelectorAll('#metrics tbody tr')].map(r => [...r.cells].map(x => x.innerText))"
    raw = await P.pg.evaluate(grab)
    report(c, 'vibrating bar, as measured: the peak is a crest of the ripple, a quarter above the push', all(num(r[5]) > 712 * 1.2 for r in raw), str([r[5] for r in raw]))
    await P.click('#dayAdd')
    await P.pg.locator('#metrics [data-curve="smooth"]').click()
    await P.pg.wait_for_timeout(150)
    sm = await P.pg.evaluate(grab)
    truth(c, 'Smooth: peak force, against the push without the vibration (N; 903 as measured)', max(num(r[5]) for r in sm), 712, 712 * 0.10)
    report(c, 'Smooth: force 250 ms after the lift within 12% (15% above as measured)', all(abs(num(r[3]) - 712) <= 712 * 0.12 for r in sm[1:]) and sm[0][3] == '–', str([r[3] for r in sm]))
    report(c, 'Smooth: lift-off and the end of the push are not moved', [r[1] for r in sm] == [r[1] for r in raw] and [r[4] for r in sm] == [r[4] for r in raw])
    d = [s for s in (await P.state())['day']['sets'] if s.get('load') == 40][0]
    txt = await P.pg.evaluate('window.__viewer.dayText()')
    report(c, 'Smooth: the set of the day, its summary and both graphs follow', abs(d['best'] - 712) <= 712 * 0.10 and 'Force smoothed: the band around the ripple of each push' in txt
           and await P.pg.evaluate("[...document.querySelectorAll('[data-curve=\"smooth\"]')].every(b => b.getAttribute('aria-pressed') === 'true')"), '%.0f N' % d['best'])
    await P.shot('forcecurve-smooth', '#metrics')
    await P.open(os.path.join(FIX, 'sim-forcecurve-ripple-100.txt'))
    await P.click('[data-lift="squat"]')
    await P.pg.fill('#barLoad', '100')
    await P.pg.wait_for_timeout(150)
    sm = await P.pg.evaluate(grab)
    report(c, 'Smooth, slow push with a faint 7 Hz ripple: no clear ripple, the band stays, and the page says so', all(num(r[5]) > 1480 for r in sm) and 'no clear ripple was found' in await P.pg.inner_text('#metrics'), str([r[5] for r in sm]))
    await P.open(os.path.join(FIX, 'sim-forcecurve-60.txt'))
    await P.pg.fill('#barLoad', '60')
    await P.pg.wait_for_timeout(150)
    sm = await P.pg.evaluate(grab)
    was = [[963, 895, 1072], [747, 1068, 1072], [854, 1070, 1071]]
    report(c, 'Smooth on a push without a ripple: only the 30 Hz cut, forces within 10 N of the measured ones', all(abs(num(r[k]) - w[j]) <= 10 for r, w in zip(sm, was) for j, k in enumerate((2, 3, 5))) and all(r[4] == '–' for r in sm), str(sm))
    await P.pg.locator('#metrics [data-curve="smooth"]').click()
    await P.pg.wait_for_timeout(150)
    d = [s for s in (await P.state())['day']['sets'] if s.get('load') == 40][0]
    report(c, 'Smooth off: the measured values are back', d['best'] > 712 * 1.2 and 'Force smoothed' not in await P.pg.evaluate('window.__viewer.dayText()'), '%.0f N' % d['best'])
    # two sets at one weight: the weight opens into its sets, and a set can be picked out in the graph
    await P.pg.locator('#dayTable tr[data-id]', has_text='(jump), 60').click()
    await P.pg.wait_for_timeout(300)
    await P.pg.fill('#barLoad', '40')
    await P.pg.wait_for_timeout(300)
    look = """(() => { const d = document.getElementById('dayCurves'), r = d.querySelector('tr[data-open]'), g = r && r.closest('table').previousElementSibling.previousElementSibling;
        const L = g ? [...g.querySelectorAll('.curveline')].map(l => l.getAttribute('style')) : [];
        return { row: r ? r.innerText.replace(/\s+/g, ' ') : '', sets: [...d.querySelectorAll('tr[data-hi]')].map(x => x.cells[0].innerText.replace(/\s+/g, ' ')), now: d.querySelectorAll('tr.curveset.now').length,
          strong: L.filter(s => /opacity:1$/.test(s)).length, faint: L.filter(s => /opacity:.18$/.test(s)).length, n: L.length, wide: document.documentElement.scrollWidth, h: r ? r.getBoundingClientRect().height : 0 }; })()"""
    g = await P.pg.evaluate(look)
    report(c, 'two sets at 40 kg: one line for the weight, closed, six pushes', '40 kg ×6' in g['row'] and g['sets'] == [] and g['n'] == 6 and g['faint'] == 0 and g['h'] >= 30, str(g))
    await P.pg.locator('#dayCurves tr[data-open]').click()
    g = await P.pg.evaluate(look)
    report(c, 'a tap on the weight shows its sets one by one', len(g['sets']) == 2 and all(s.startswith('Set ') and s.endswith('×3') for s in g['sets']) and g['wide'] == 390, str(g['sets']))
    hi = await P.pg.evaluate("""(() => { const R = [...document.querySelectorAll('#dayCurves tr[data-open]')][0].closest('tbody').rows, n = x => parseFloat(x.replace('< ', '')) || 0;
        const top = [...R].find(r => r.cells[0].innerText.trim() === 'Highest'), body = [...R].filter(r => !r.classList.contains('curvesum')), sets = body.filter(r => r.classList.contains('curveset'));
        return { top: [2, 3, 5].map(k => n(top.cells[k].innerText)), all: [2, 3, 5].map(k => Math.max(...body.map(r => n(r.cells[k].innerText)))), sets: [2, 3, 5].map(k => Math.max(...sets.map(r => n(r.cells[k].innerText)))), wt: [2, 3, 5].map(k => n(body[0].cells[k].innerText)) }; })()""")
    report(c, 'with the sets open, "Highest" is the highest of every line above it', hi['top'] == hi['all'] and hi['top'] == hi['sets'] and hi['top'] != hi['wt'], str(hi))
    await P.pg.locator('#dayCurves tr[data-hi]').first.click()
    g = await P.pg.evaluate(look)
    report(c, 'a tap on a set picks out its three curves, the others fade', g['now'] == 1 and g['strong'] == 3 and g['faint'] == 3, str(g))
    await P.shot('forcecurve-sets', '#dayCurves')
    await P.pg.locator('#dayCurves tr[data-hi]').first.click()
    await P.pg.locator('#dayCurves tr[data-open]').click()
    g = await P.pg.evaluate(look)
    report(c, 'a second tap on each brings the one line back', g['sets'] == [] and g['faint'] == 0 and g['now'] == 0, str(g))
    # without a beep the page says what is missing
    await P.open(os.path.join(FIX, 'sim-bar.txt'))
    report(c, 'a recording without a beep says so', 'has no beep' in await P.pg.inner_text('#metrics'))
    await P.click('#curveBtn')
    await P.pg.evaluate('window.__viewer.dayClear()')
    await P.pg.fill('#whoName', '')
    await P.pg.fill('#barLoad', '')


CASES = [('sample', case_sample), ('velocity', case_velocity), ('thigh', case_thigh), ('bar-any', case_bar_any),
         ('snatch', case_snatch), ('snatch-plate', case_snatch_plate), ('jumpsquat', case_jumpsquat), ('legpress', case_legpress), ('squats', case_squats),
         ('run-lower-back', case_run_lower_back), ('ankle', case_ankle), ('jumps', case_jumps), ('shared-contact', case_shared_contact), ('lee', case_lee), ('sprint', case_sprint), ('day', case_day),
         ('legpress-on-leg', case_legpress_on_leg), ('ui', case_ui), ('beep', case_beep), ('forcecurve', case_forcecurve)]


async def main():
    from playwright.async_api import async_playwright
    subprocess.check_call([sys.executable, os.path.join(ROOT, 'build.py'), 'test', PAGE], cwd=ROOT, stdout=subprocess.DEVNULL)
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True, is_mobile=True)
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('file://' + PAGE)
        await pg.wait_for_timeout(400)
        P = Page(pg)
        for name, fn in (CASES[PART[0] - 1::PART[1]] if PART else CASES):
            if FILTER and FILTER not in name:
                continue
            print('[%s]' % name)
            try:
                await fn(P, name)
            except Exception as e:  # a crash in one case should not hide the others
                report(name, 'case ran', False, repr(e)[:300])
        report('page', 'no JavaScript errors', not errs, '; '.join(errs[:3]))
        await b.close()
    if UPDATE:
        merged = dict(golden)
        merged.update(golden_now)
        json.dump(merged, open(EXPECTED, 'w'), indent=1, sort_keys=True)
        print('golden values written to tests/expected.json')
    bad = [r for r in results if not r[2]]
    print('\n%d checks, %d failed' % (len(results), len(bad)))
    for r in bad:
        print('  FAIL [%s] %s  %s' % r[0:2] + (r[3],) if False else '  FAIL [%s] %s  %s' % (r[0], r[1], r[3]))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    asyncio.run(main())
