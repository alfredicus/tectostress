// Compare results as HTML: one plot per result, never mixed; only the visualizations chosen

jest.mock('../../components/Sphere/SphereComponent', () => ({ normalFromRow: () => [0, 1, 1] }));
import { compareHtml } from '../../components/Workflow/compareFigures';
import { compareItems, summarizeResult, trendPlunge } from '../compare';
import { InversionResultPayload } from '../types';

const axis = (v: [number, number, number], value: number) => ({ direction: v, value });
const payload = (misfits: number[], s1: [number, number, number]): InversionResultPayload => ({
    type: 'InversionResult',
    files: [{ id: 'f', name: 'f', headers: [], layout: { x: 0, y: 0, w: 1, h: 1 }, content: misfits.map((m, i) => ({ id: i, type: 'striated plane', strike: 0, dip: 45, misfit_angle: m })) }],
    solution: { stressRatio: 0.5, misfit: 0, stressTensorSolution: [], analysis: { principalStresses: { sigma1: axis(s1, -1), sigma2: axis([1, 0, 0], -0.5), sigma3: axis([0, 0, 1], 0) } } } as any,
} as any);

test('each visualization "per result" is a row with one plot per result', () => {
    const payloads = [payload([1, 2, 3], [0, 1, 0]), payload([10, 12], [0, 1, 0]), payload([20], [0, 1, 0])];
    const results = payloads.map((p, k) => summarizeResult(p, `R${k + 1}`));
    const html = compareHtml(payloads, results, compareItems(['misfit', 'axes', 'mohr']));
    expect((html.match(/class="compare-row"/g) ?? []).length).toBe(3);
    expect((html.match(/class="compare-cell"/g) ?? []).length).toBe(9);     // 3 rows × 3 results
    expect((html.match(/<svg/g) ?? []).length).toBe(9);                     // one drawing each, none shared
    expect(html).not.toContain('<table');                                   // table and angles not chosen
    expect(trendPlunge([0, 1, 0]).trend).toBe(0);
});

test('only what is chosen, in the chosen order', () => {
    const payloads = [payload([1], [0, 1, 0]), payload([2], [1, 1, 0])];
    const results = payloads.map((p, k) => summarizeResult(p, `R${k + 1}`));
    const html = compareHtml(payloads, results, compareItems(['angles', 'table']));
    expect(html.indexOf('Between')).toBeLessThan(html.indexOf('Mean misfit'));
    expect(html).not.toContain('compare-row');
    // A palette view drawn elsewhere (report) goes into its cell
    const withView = compareHtml(payloads, results, compareItems(['view.sphere']), { 'view.sphere': ['<img id="a">', '<img id="b">'] });
    expect(withView).toContain('<img id="a">');
    expect(withView).toContain('<img id="b">');
});

test('misfit histogram: data rejected by a Misfit filter in dashed bins, on top of the fitted ones', () => {
    const p = payload([1, 2, 12, 14], [0, 1, 0]);
    (p.files[0].content as any[]).forEach((r, i) => { r.misfit_class = i >= 2 ? 'rejected' : 'kept'; });
    const r = summarizeResult(p, 'Filtered');
    expect(r.rejected).toEqual([12, 14]);
    const html = compareHtml([p], [r], compareItems(['misfit']));
    expect((html.match(/stroke-dasharray/g) ?? []).length).toBe(1);   // one bin (10–15°) of rejected data
    expect(html).toContain('dashed: 2 not fitted');
    // Without a Misfit filter: no dashed bin
    const plain = compareHtml([payload([1, 12], [0, 1, 0])], [summarizeResult(payload([1, 12], [0, 1, 0]), 'All')], compareItems(['misfit']));
    expect(plain).not.toContain('stroke-dasharray');
});

test('the number of data kept, in the table and under each plot', () => {
    const p = payload([1, 2, 12, 14], [0, 1, 0]);
    (p.files[0].content as any[]).forEach((r, i) => { if (i === 3) r.misfit_fitted = false; if (i === 2) r.misfit_class = 'rejected'; });
    const r = summarizeResult(p, 'Two left out');
    expect([r.nKept, r.nData]).toEqual([2, 4]);
    const html = compareHtml([p], [r], compareItems(['table', 'axes']));
    expect(html).toContain('<td>2 / 4 (50 %)</td>');
    expect(html).toContain('· 2 / 4 kept');
});

test('Mohr diagram: data left out (rejected, not fitted) hollow and dashed, under the others', () => {
    const p = payload([1, 2, 12, 14], [0, 1, 0]);
    (p.files[0].content as any[]).forEach((r, i) => { if (i === 3) r.misfit_fitted = false; if (i === 2) r.misfit_class = 'rejected'; });
    const html = compareHtml([p], [summarizeResult(p, 'Two left out')], compareItems(['mohr']), {}, { mohr: { notFitted: true } });
    const circles = html.match(/<circle[^>]*>/g) ?? [];
    expect(circles).toHaveLength(4);
    expect(circles.filter(c => c.includes('stroke-dasharray'))).toHaveLength(2);
    expect(circles[0]).toContain('stroke-dasharray');                 // drawn first
    expect(circles[3]).not.toContain('stroke-dasharray');
    expect(html).toContain('dashed: 2 not fitted');
    const plain = compareHtml([payload([1, 2], [0, 1, 0])], [summarizeResult(payload([1, 2], [0, 1, 0]), 'All')], compareItems(['mohr']));
    expect(plain).not.toContain('stroke-dasharray');
});

test('settings of each visualization: Mohr without the not-fitted data by default, numbers on demand', () => {
    const { compareSettings } = require('../compare');
    expect(compareSettings(undefined, 'mohr')).toMatchObject({ fitted: true, notFitted: false, numbers: false });
    expect(compareSettings({ mohr: { pointSize: 99 } }, 'mohr').pointSize).toBe(8);      // clamped
    const p = payload([1, 2, 12, 14], [0, 1, 0]);
    (p.files[0].content as any[]).forEach((r, i) => { if (i >= 2) r.misfit_fitted = false; });
    const r = summarizeResult(p, 'R');
    const circles = (s?: unknown) => (compareHtml([p], [r], compareItems(['mohr']), {}, s).match(/<circle[^>]*>/g) ?? []);
    expect(circles()).toHaveLength(2);                                                   // default: fitted only
    expect(circles({ mohr: { notFitted: true } }).filter(c => c.includes('dasharray'))).toHaveLength(2);
    expect(circles({ mohr: { fitted: false, notFitted: true } })).toHaveLength(2);
    expect(compareHtml([p], [r], compareItems(['mohr']), {}, { mohr: { numbers: true } })).toMatch(/<text[^>]*>0<\/text>/);
});

test('settings of the tables and plots: columns, axes, histogram bins', () => {
    const payloads = [payload([1, 2], [0, 1, 0]), payload([3], [1, 1, 0])];
    const results = payloads.map((p, k) => summarizeResult(p, `R${k + 1}`));
    const html = compareHtml(payloads, results, compareItems(['table', 'angles', 'axes', 'misfit']), {}, {
        table: { regime: false, axes: false }, angles: { s2: true, s3: false }, axes: { s2: false, labels: true },
        misfit: { binWidth: 10, mean: false },
    });
    expect(html).not.toContain('>Regime<');
    expect(html).not.toContain('σ1 trend/plunge');
    expect(html).toContain('>SHmax<');
    expect(html).toContain('<th>σ2 axes</th>');
    expect(html).not.toContain('<th>σ3 axes</th>');
    const stereonet = compareHtml(payloads, results, compareItems(['axes']), {}, { axes: { s2: false } });
    expect(stereonet).not.toContain('<rect x');                                           // no σ2 square on the stereonet
    expect(compareHtml(payloads, results, compareItems(['axes']))).toContain('<rect x');
    expect(html).toContain('>σ1</text>');
    expect(html).not.toContain('mean ');
});

test('Mohr diagram: one colour per data type, as an option, with a legend', () => {
    const p = payload([1, 2, 3], [0, 1, 0]);
    (p.files[0].content as any[])[2].type = 'stylolite';
    const r = summarizeResult(p, 'R', '#123456');
    const fills = (s?: unknown) => (compareHtml([p], [r], compareItems(['mohr']), {}, s).match(/<circle[^>]*fill="(#[0-9a-f]{6})"/g) ?? []).join(' ');
    expect(fills()).toContain('#123456');                                   // default: the inversion's colour
    const byType = compareHtml([p], [r], compareItems(['mohr']), {}, { mohr: { byType: true } });
    expect(byType).not.toContain('fill="#123456"');
    expect(byType).toContain('#27ae60');                                    // stylolites
    expect(byType).toContain('>Stylolites</text>');
});

test('misfit histogram: hovering a bin lists its data; stacked by data type as an option', () => {
    const p = payload([1, 2, 3, 12], [0, 1, 0]);
    const rows = p.files[0].content as any[];
    rows[1].type = 'stylolite';
    rows[2].misfit_fitted = false;
    const r = summarizeResult(p, 'R', '#123456');
    const html = compareHtml([p], [r], compareItems(['misfit']));
    expect(html).toContain('<title>0–5° · 3 data\nFitted: 0, 1\nNot fitted: 2</title>');
    expect(html).toContain('<title>10–15° · 1 data\nFitted: 3</title>');
    const byType = compareHtml([p], [r], compareItems(['misfit']), {}, { misfit: { byType: true } });
    expect(byType).toContain('fill="#27ae60"');                              // stylolites, stacked
    expect(byType).not.toContain('fill="#123456"');
    expect(byType).toContain('>Stylolites</text>');
    expect(byType).toContain('Fitted: Faults: 0; Stylolites: 1');
});

test('misfit histogram: x axis up to the maximum chosen (90° by default), larger misfits in the last bin', () => {
    const { compareSettings } = require('../compare');
    const { sharedHistogramScale } = require('../../components/Workflow/compareFigures');
    const r = summarizeResult(payload([1, 40, 120], [0, 1, 0]), 'R');
    expect(sharedHistogramScale([r]).maxAngle).toBe(90);
    expect(sharedHistogramScale([r], compareSettings({ misfit: { maxAngle: 180 } }, 'misfit')).maxAngle).toBe(180);
    expect(compareSettings({ misfit: { maxAngle: 500 } }, 'misfit').maxAngle).toBe(180);
    const html = compareHtml([payload([1, 40, 120], [0, 1, 0])], [r], compareItems(['misfit']), {}, { misfit: { maxAngle: 30 } });
    expect(html).toContain('25–30° and more · 2 data');
});
