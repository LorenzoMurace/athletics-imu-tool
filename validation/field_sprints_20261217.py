#!/usr/bin/env python3
"""The five field runs of 2026-12-17 (lower back), as the page reads them: the numbers the paper quotes.

Sets 1-4 are sled-resisted (15, 5, 2 and 2 kg), set 5 is a progressive acceleration followed by
a slowdown (maintainer, 2026-12-18). No reference instrument: completeness and plausibility only.

For each recording the page itself is run in headless Chromium (Steps, lower back, contact rule
"Original", every other setting at the page's default, so "End at rest" is as the page chooses)
and the script prints:

  steps      counted landings (rows of the step table)
  with ct    steps that have a contact time; steps without one are listed with the reason
             (shared: no flight between the step and a neighbouring landing; none: no contact
             of the rule at that landing, or one without touchdown or toe-off)
  bounds     contacts within 100-300 ms and flights within 30-250 ms (the paper's bounds),
             numerator/denominator and every value outside
  medians    step time and contact time over steps 7-18 (sets 1-4); for set 5 over blocks of
             six steps (1-6, 7-12, ...; the last block is shorter), which is how the paper's
             figures were taken, over the six consecutive steps with the shortest median step
             time, and over the last five steps. A median of an even number of values is the
             mean of the middle two; the last step has no step time

"stretches" is the number of complete contacts of the rule itself (touchdown and toe-off found),
whether or not a counted step lies in them; it is given so that earlier counts can be traced.

Usage (from the repo root, the recordings are private and not in the repository):
  python build.py --debug --out build/viewer-test.html
  python validation/field_sprints_20261217.py [--page other.html] [--steps] [files ...]
--steps also lists every step. Without files: data/private/sprint_20261217_set1..5.txt.
"""
import asyncio, json, os, statistics, sys
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
args = sys.argv[1:]
PAGE = os.path.join(ROOT, 'build', 'viewer-test.html')
if '--page' in args:
    PAGE = os.path.abspath(args[args.index('--page') + 1]); del args[args.index('--page'):args.index('--page') + 2]
LIST = '--steps' in args
FILES = [a for a in args if not a.startswith('--')] or [os.path.join(ROOT, 'data', 'private', 'sprint_20261217_set%d.txt' % k) for k in range(1, 6)]
CT, FL = (100, 300), (30, 250)


async def run():
    out = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await (await b.new_context(viewport={'width': 390, 'height': 844})).new_page()
        await pg.goto('file:///' + PAGE.replace('\\', '/'))
        await pg.wait_for_timeout(400)
        await pg.click('[data-mode="steps"]'); await pg.click('[data-place="trunk"]'); await pg.click('[data-method="fall"]')
        for f in FILES:
            name = os.path.basename(f)
            async with pg.expect_file_chooser() as fc:
                await pg.click('#open')
            await (await fc.value).set_files(os.path.abspath(f))
            await pg.wait_for_function('window.__viewer.state().file==%s' % json.dumps(name))
            await pg.wait_for_timeout(400)
            st = json.loads(await pg.evaluate('JSON.stringify(window.__viewer.state())'))
            out.append((name, st))
        await b.close()
    return out


def med(xs):
    xs = [x for x in xs if x is not None]
    return ('%.1f' % statistics.median(xs)) if xs else '-'


def ms(x):
    return None if x is None else x * 1000


def rng(rows, a, b, key):
    """Values of steps a..b (1-based, inclusive)."""
    return [ms(r[key]) for r in rows[a - 1:b]]


tot = dict(steps=0, ct=0, ctin=0, fl=0, flin=0, st=0, stin=0)
outside = []
for name, st in asyncio.run(run()):
    rows = st['an']['rows']; cs = st['contacts'] or []
    ct = [(k + 1, ms(r['contact'])) for k, r in enumerate(rows) if r['contact'] is not None]
    fl = [(k + 1, ms(r['flight'])) for k, r in enumerate(rows) if r['flight'] is not None]
    no = [(k + 1, 'shared' if r.get('shared') else 'none') for k, r in enumerate(rows) if r['contact'] is None]
    stretch = [(c['to'] - c['td']) * 1000 for c in cs if c.get('td') is not None and c.get('to') is not None]
    ctout = [(k, v) for k, v in ct if not CT[0] <= v <= CT[1]]; flout = [(k, v) for k, v in fl if not FL[0] <= v <= FL[1]]
    stout = [v for v in stretch if not CT[0] <= v <= CT[1]]
    tot['steps'] += len(rows); tot['ct'] += len(ct); tot['ctin'] += len(ct) - len(ctout); tot['fl'] += len(fl); tot['flin'] += len(fl) - len(flout)
    tot['st'] += len(stretch); tot['stin'] += len(stretch) - len(stout)
    outside += [v for _, v in ctout]
    print('\n%s  End at rest %s, threshold %.2f g' % (name, 'on' if st['vel'] and st['vel'].get('rest') else 'off', st['an']['thr']))
    print('  steps %d, with a contact time %d, first at step %s; without: %s' % (len(rows), len(ct), ct[0][0] if ct else '-', ', '.join('%d (%s)' % x for x in no) or 'none'))
    print('  contacts within %d-%d ms: %d/%d; outside: %s' % (CT[0], CT[1], len(ct) - len(ctout), len(ct), ', '.join('step %d %.0f ms' % x for x in ctout) or 'none'))
    print('  flights within %d-%d ms: %d/%d; outside: %s' % (FL[0], FL[1], len(fl) - len(flout), len(fl), ', '.join('step %d %.0f ms' % x for x in flout) or 'none'))
    print('  stretches of the rule (complete contacts, with or without a counted step): %d, within bounds %d; outside: %s' % (len(stretch), len(stretch) - len(stout), ', '.join('%.0f' % v for v in stout) or 'none'))
    print('  steps 7-18: step time median %s ms, contact median %s ms (n %d)' % (med(rng(rows, 7, 18, 'interval')), med(rng(rows, 7, 18, 'contact')), sum(v is not None for v in rng(rows, 7, 18, 'contact'))))
    if 'set5' in name or LIST:
        n = len(rows)
        best = min(range(1, n - 5), key=lambda a: (statistics.median([x for x in rng(rows, a, a + 5, 'interval') if x is not None]), a))
        sp = [(r['speed'], k + 1) for k, r in enumerate(rows) if r.get('speed') is not None]
        blocks = [('steps %d-%d' % (a, min(a + 5, n)), a, min(a + 5, n)) for a in range(1, n + 1, 6)]
        for label, a, b2 in blocks + [('six consecutive steps with the shortest median step time, %d-%d' % (best, best + 5), best, best + 5), ('last five steps, %d-%d' % (n - 4, n), n - 4, n)]:
            c = rng(rows, a, b2, 'contact'); v = [r['speed'] for r in rows[a - 1:b2] if r.get('speed') is not None]
            print('  %s: step time median %s ms, contact median %s ms (n %d of %d)%s' % (label, med(rng(rows, a, b2, 'interval')), med(c), sum(x is not None for x in c), len(c), (', summed speed %.1f-%.1f m/s' % (min(v), max(v))) if v else ''))
        if sp:
            print('  fastest step by summed speed: no. %d, %.2f m/s (rough, no reference)' % (max(sp)[1], max(sp)[0]))
    if LIST:
        f = lambda x: '   -' if x is None else '%4.0f' % x
        for k, r in enumerate(rows):
            print('   %2d  t %7.3f  step %s  contact %s%s  flight %s' % (k + 1, r['t'], f(ms(r['interval'])), f(ms(r['contact'])), ' (shared)' if r.get('shared') else '', f(ms(r['flight']))))

print('\nAll files: %d steps; %d with a contact time, %d within %d-%d ms; %d flights, %d within %d-%d ms' % (tot['steps'], tot['ct'], tot['ctin'], CT[0], CT[1], tot['fl'], tot['flin'], FL[0], FL[1]))
print('Contacts outside: %s' % ' '.join('%.0f' % v for v in sorted(outside)))
print('Stretches of the rule: %d complete, %d within %d-%d ms' % (tot['st'], tot['stin'], CT[0], CT[1]))
