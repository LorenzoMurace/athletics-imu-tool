#!/usr/bin/env python3
"""The page's port of Lee 2010 (lower back) on the dataset and against MATLAB.

The rule was offered in the page on 2026-12-21 and taken out of the interface the same day (118 of
244 steps timed on real recordings, lee_real.py). The code stays in src/ui/steps.js for validation
and is set through the debug hook window.__viewer.rule('lee'); "as shipped" below means the reading
that was offered that day.

Nothing is tuned. Four sets of events on the 135 lower-back trials at 200 Hz:
  page     the page as shipped: the fore-aft direction and its sign found from the recording, the
           sensor axis closest to it read. validation/work/results_lb_lee.json, written by
               python validation/page_eval.py lb trunk lee
  level    the same, reading the horizontal direction found instead of the nearest sensor axis
           (debug hook window.__viewer.lee(null, true)): results_lb_lee_level.json, written here
  known    the port fed the dataset's own fore-aft axis (sensor z, backwards positive, as MATLAB
           was; hook window.__viewer.lee([0, 0, -1])), which separates the fidelity of the port
           from the finding of the axes: results_lb_lee_axes.json, written here
  MATLAB   the authors' function Lee_2010.m with its peak distance scaled in time
           (published_benchmark.py): validation/work/published/200/lb_Lee_2010_scaled.json

Each is scored against the photocells as in published_benchmark.py (pairing by order, both feet,
trial bootstrap, change between trials), and the three page sets are compared with MATLAB contact
by contact. A trial where the rule cannot run (the page then shows the Original rule's
contacts) counts as no events. Usage, from the repo root, after the debug build and page_eval:
    python validation/lee_port.py            # the page runs are made if their files are missing
    python validation/lee_port.py --rerun    # make them again
Writes validation/work/lee_port.json.
"""
import asyncio, json, os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import published_benchmark as pb

W = os.path.join(HERE, 'work'); TR = os.path.join(W, 'trials')
PAGE = os.path.join(ROOT, 'build', 'viewer-test.html')
A = os.path.join(W, 'results_lb_lee.json'); C = os.path.join(W, 'results_lb_lee_axes.json'); LV = os.path.join(W, 'results_lb_lee_level.json'); AX = os.path.join(W, 'lee_axes_found.json')
M = os.path.join(W, 'published', '200', 'lb_Lee_2010_scaled.json')
KNOWN = [0, 0, -1]     # forwards in the sensor's axes: z points backwards at the lower back


async def run_page():
    """The page on the 135 lower-back trials: the directions it finds, the horizontal reading, the known axis."""
    from playwright.async_api import async_playwright
    meta = json.load(open(os.path.join(TR, 'meta.json'))); res = {}; lev = {}; found = {}; fell = {'level': [], 'known': []}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await (await b.new_context(viewport={'width': 390, 'height': 900})).new_page()
        await pg.goto('file:///' + PAGE.replace('\\', '/'))
        await pg.wait_for_timeout(400)
        await pg.click('[data-place="trunk"]'); await pg.evaluate("window.__viewer.rule('lee')")   # no button: validation only since 2026-12-21

        async def contacts(which):
            a = json.loads(await pg.evaluate('JSON.stringify(window.__viewer.state().contacts)')) or []
            if await pg.evaluate('window.__viewer.state().method') != 'lee':   # the page fell back to Original
                a = []; fell[which].append(nm)
            return [[c.get('td'), c.get('to')] for c in a]
        for nm in sorted(m for m in meta if m.startswith('lb_')):
            await pg.evaluate('window.__viewer.lee(null)')
            async with pg.expect_file_chooser() as fc:
                await pg.click('#open')
            await (await fc.value).set_files(os.path.join(TR, nm))
            await pg.wait_for_function('window.__viewer.state().file==%s' % json.dumps(nm))
            await pg.wait_for_timeout(50)
            found[nm] = await pg.evaluate('window.__viewer.lee(null)')
            await pg.evaluate('window.__viewer.lee(null, true)'); lev[nm] = await contacts('level')
            await pg.evaluate('window.__viewer.lee(%s)' % json.dumps(KNOWN)); res[nm] = await contacts('known')
        await b.close()
    json.dump(res, open(C, 'w')); json.dump(lev, open(LV, 'w')); json.dump(found, open(AX, 'w'))
    for k, v in fell.items():
        print('%s: the rule did not run in %d trials: %s' % (k, len(v), ' '.join(v)))


def agree(page, matlab, tol=0.0051):
    """Event by event: each MATLAB touchdown with the nearest page touchdown; the toe-offs of the matched contacts."""
    out = dict(matlab=0, page=0, td_matched=0, td_same=0, to_both=0, to_same=0, to_only_matlab=0, to_only_page=0, dtd=[], dto=[], dct=[], trials_identical=0)
    for nm in sorted(matlab):
        m = matlab[nm]; p = page.get(nm, []); out['matlab'] += len(m); out['page'] += len(p); same = len(m) == len(p)
        for td, to in m:
            if not p: same = False; continue
            j = min(range(len(p)), key=lambda i: abs(p[i][0] - td)); d = p[j][0] - td
            if abs(d) > 0.05: same = False; continue
            out['td_matched'] += 1; out['dtd'].append(d * 1000); out['td_same'] += abs(d) <= tol
            if abs(d) > tol: same = False
            pt = p[j][1]
            if to is not None and pt is not None:
                out['to_both'] += 1; out['dto'].append((pt - to) * 1000); out['to_same'] += abs(pt - to) <= tol; out['dct'].append(((pt - p[j][0]) - (to - td)) * 1000)
                if abs(pt - to) > tol: same = False
            elif to is not None: out['to_only_matlab'] += 1; same = False
            elif pt is not None: out['to_only_page'] += 1; same = False
        out['trials_identical'] += same
    for k in ('dtd', 'dto', 'dct'):
        v = np.array(out.pop(k)); out[k + '_median'] = float(np.median(v)); out[k + '_p95_abs'] = float(np.percentile(np.abs(v), 95))
    out['trials'] = len(matlab)
    return out


def show(label, s):
    c = s.get('change', {}); sr = c.get('same_runner', {}); x = c.get('v15_to_v20', {}); bs = s['by_speed']
    print('%s\n  events %d (with toe-off %d); trials paired %d, broken %d; paired stances %d of %d (%.1f%%)' % (label, s['events'], s['events_with_toe_off'], s['trials_paired'], s['trials_broken'], s['n'], s['ref'], s['coverage']))
    print('  median %.1f ms [%.1f, %.1f], IQR %.1f ms [%.1f, %.1f], within 20 ms %.1f%%, 2.5-97.5%% %.0f to %.0f' % (s['median'], s['median_ci'][0], s['median_ci'][1], s['iqr'], s['iqr_ci'][0], s['iqr_ci'][1], s['within20'], s['p2_5'], s['p97_5']))
    print('  by speed 15/20/25 km/h: ' + ' / '.join('%.1f (IQR %.1f, n %d)' % (bs[v]['median'], bs[v]['iqr'], bs[v]['n']) for v in pb.SPEEDS))
    if sr: print('  change between two trials of one runner at one speed: p95 %.1f ms, median abs %.1f ms (%d pairs)' % (sr['p95'], sr['median_abs'], sr['pairs']))
    if 'signed_median' in x: print('  15 to 20 km/h within runner: photocells %.1f ms, rule %.1f ms, signed error %.1f ms, right sign %.0f%% (%d pairs)' % (x['ref_change_median'], x['est_change_median'], x['signed_median'], x['sign_right_pct'], x['pairs']))


def main():
    if '--rerun' in sys.argv or not (os.path.exists(C) and os.path.exists(LV)):
        asyncio.run(run_page())
    out = {}
    for key, label, path in (('page', 'Page as shipped (direction found, nearest sensor axis read), against the photocells', A),
                             ('level', 'Page reading the horizontal direction found, against the photocells', LV),
                             ('known', 'Page port fed the dataset fore-aft axis, against the photocells', C),
                             ('matlab', 'MATLAB Lee_2010 (peak distance scaled), against the photocells', M)):
        s, rows = pb.score_file('lb', path); out[key] = s; show(label, s)
        s['trials_rule_ran'] = sum(1 for v in json.load(open(path)).values() if v)
        print('  trials with events %d of 135' % s['trials_rule_ran'])
    mm = json.load(open(M))
    for key, label, path in (('page_vs_matlab', 'Page as shipped against MATLAB, contact by contact', A), ('level_vs_matlab', 'Horizontal reading against MATLAB, contact by contact', LV),
                             ('known_vs_matlab', 'Port fed the known axis against MATLAB, contact by contact', C)):
        g = agree(json.load(open(path)), mm); out[key] = g
        print('%s\n  touchdowns: MATLAB %d, page %d, matched %d, within 5 ms %d (%.1f%%), median difference %.1f ms' % (label, g['matlab'], g['page'], g['td_matched'], g['td_same'], 100.0 * g['td_same'] / g['matlab'], g['dtd_median']))
        print('  toe-offs: in both %d, within 5 ms %d (%.1f%%), median difference %.1f ms; only MATLAB %d, only page %d; contact time median difference %.1f ms; trials with every event the same %d of %d' % (
            g['to_both'], g['to_same'], 100.0 * g['to_same'] / max(1, g['to_both']), g['dto_median'], g['to_only_matlab'], g['to_only_page'], g['dct_median'], g['trials_identical'], g['trials']))
    # the same comparison on the trials where both ran (MATLAB stops with an error in some, the page falls back in others)
    pc = json.load(open(C)); both = {k: v for k, v in mm.items() if v and pc.get(k)}
    g = agree(pc, both); out['known_vs_matlab_both_ran'] = g
    print('Port fed the known axis against MATLAB on the %d trials where both gave events: touchdowns %d of %d within 5 ms, toe-offs %d of %d, trials identical %d' % (g['trials'], g['td_same'], g['matlab'], g['to_same'], g['to_both'], g['trials_identical']))
    print('  MATLAB events but none from the port: %s; port events but none from MATLAB: %s' % (' '.join(k for k, v in mm.items() if v and not pc.get(k)) or 'none', ' '.join(k for k, v in pc.items() if v and not mm.get(k)) or 'none'))
    if os.path.exists(AX):
        F = json.load(open(AX)); az = []; pitch = []; rev = []; ax = {}; how = {}; z = np.array(KNOWN, float)
        for nm, f in F.items():
            if not f or not f.get('found'): how['none'] = how.get('none', 0) + 1; continue
            u = np.array(f['up']); zh = z - (z @ u) * u; pitch.append(np.degrees(np.arcsin(min(1, abs(z @ u))))); zh /= np.linalg.norm(zh)
            d = float(np.dot(f['found'], zh)); az.append(np.degrees(np.arccos(min(1, abs(d)))))
            if d < 0: rev.append(nm)
            how[f['sign']] = how.get(f['sign'], 0) + 1; k = 'xyz'[int(np.argmax(np.abs(f['fwd'])))]; ax[k] = ax.get(k, 0) + 1
        out['axes'] = dict(trials=len(F), azimuth_median=float(np.median(az)), azimuth_p95=float(np.percentile(az, 95)), azimuth_max=float(max(az)), pitch_median=float(np.median(pitch)), pitch_min=float(min(pitch)), pitch_max=float(max(pitch)),
                           reversed=rev, by_speed_reversed={v: sum(1 for r in rev if '_%s_' % v in r) for v in pb.SPEEDS}, sensor_axis_read=ax, sign_from=how)
        print('Directions found by the page: horizontal fore-aft direction off the true one by median %.1f deg (95th percentile %.1f, largest %.1f); forwards and backwards exchanged in %d of %d trials (%s); sensor axis read %s; sign from %s' % (
            np.median(az), np.percentile(az, 95), max(az), len(rev), len(F), ', '.join('%s %d' % kv for kv in out['axes']['by_speed_reversed'].items()), ax, how))
        print('Sensor fore-aft axis from the horizontal: median %.1f deg (%.1f to %.1f)' % (np.median(pitch), min(pitch), max(pitch)))
    json.dump(out, open(os.path.join(W, 'lee_port.json'), 'w'), indent=1, default=float)


if __name__ == '__main__':
    main()
