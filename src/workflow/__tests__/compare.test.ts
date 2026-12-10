// Comparing inversion results (§14.6)

import { createDefaultRegistry } from '../blocks';
import { axisAngle, histogram, mohrPoint, pairwiseAngles, sigma2Normalised, summarizeResult, trendPlunge, Axis } from '../compare';
import { runWorkflow } from '../executor';
import { InversionResultPayload } from '../types';
import { exampleFiles, dataNode, edge, env, node, seedRandom, workflow } from './fixtures';
import { synthetic_phases } from '../../components/data/synthetic-phases';

jest.setTimeout(120000);

const axis = (v: [number, number, number], value: number): Axis => ({ vector: v, value, ...trendPlunge(v) });
/** Compression N–S: σ1 North, σ2 East, σ3 Up; values in the library's convention (compression negative) */
const compression = { s1: axis([0, 1, 0], -1), s2: axis([1, 0, 0], -0.5), s3: axis([0, 0, 1], 0) };

test('axes: trend/plunge on the lower hemisphere, angle without sense', () => {
    expect(trendPlunge([0, 1, 0])).toEqual({ trend: 0, plunge: 0 });
    expect(trendPlunge([0, 0, 1]).plunge).toBeCloseTo(90);
    expect(axisAngle([0, 1, 0], [0, -1, 0])).toBeCloseTo(0);
    expect(axisAngle([0, 1, 0], [1, 0, 0])).toBeCloseTo(90);
    expect(axisAngle([0, 1, 0], [1, 1, 0])).toBeCloseTo(45);
});

test('normalised Mohr point: σ1 → 1, σ3 → 0, whatever the sign convention', () => {
    const north = mohrPoint(compression, [0, 1, 0])!;
    expect(north.sigma).toBeCloseTo(1); expect(north.tau).toBeCloseTo(0);
    const up = mohrPoint(compression, [0, 0, 1])!;
    expect(up.sigma).toBeCloseTo(0); expect(up.tau).toBeCloseTo(0);
    const east = mohrPoint(compression, [1, 0, 0])!;
    expect(east.sigma).toBeCloseTo(0.5);
    const at45 = mohrPoint(compression, [0, 1, 1])!;          // between σ1 and σ3
    expect(at45.sigma).toBeCloseTo(0.5); expect(at45.tau).toBeCloseTo(0.5);
    // Engineer's convention (compression positive): the same picture
    const positive = { s1: axis([0, 1, 0], 3), s2: axis([1, 0, 0], 2), s3: axis([0, 0, 1], 1) };
    expect(mohrPoint(positive, [0, 1, 1])!.sigma).toBeCloseTo(0.5);
    expect(sigma2Normalised(compression)).toBeCloseTo(0.5);
});

test('histograms share their bins', () => {
    expect(histogram([0, 4.9, 5, 12, 95], 5, 20)).toEqual([2, 1, 1, 1]);   // beyond max: last bin
});

test('two synthetic phases: recovered axes far apart, each close to its truth', async () => {
    const restore = seedRandom(9);
    try {
        const files = exampleFiles(synthetic_phases as any, 'syn');
        const ca = files.find(f => f.name.startsWith('C-a'))!;
        const sa = files.find(f => f.name.startsWith('S-a'))!;
        const wf = workflow([
            dataNode('dc', [ca]), dataNode('ds', [sa]),
            node('ic', 'inversion', { method: 'Monte Carlo (Euler)', misfitCriterion: 'ANGLE', methodParams: { nbRandomTrials: 20000 } }),
            node('is', 'inversion', { method: 'Monte Carlo (Euler)', misfitCriterion: 'ANGLE', methodParams: { nbRandomTrials: 20000 } }),
        ], [edge('dc', 'out', 'ic'), edge('ds', 'out', 'is')]);
        const r = await runWorkflow(wf, createDefaultRegistry(), env(files));
        const c = summarizeResult(r.nodes.ic.outputs.out as InversionResultPayload, 'Compression');
        const s = summarizeResult(r.nodes.is.outputs.out as InversionResultPayload, 'Strike-slip');
        expect(c.nData).toBe(20);
        expect(c.misfits).toHaveLength(20);
        // Truth: compression σ1 N–S horizontal, σ3 vertical; strike-slip σ1 N045, σ3 N135
        expect(axisAngle(c.axes!.s1.vector, [0, 1, 0])).toBeLessThan(10);
        expect(axisAngle(c.axes!.s3.vector, [0, 0, 1])).toBeLessThan(10);
        expect(axisAngle(s.axes!.s1.vector, [Math.SQRT1_2, Math.SQRT1_2, 0])).toBeLessThan(10);
        const [pair] = pairwiseAngles([c, s]);
        expect(pair.sigma1).toBeGreaterThan(35);          // N000 vs N045
        expect(pair.sigma3).toBeGreaterThan(80);          // vertical vs horizontal
    } finally { restore(); }
});

test('the visualizations of a comparison: chosen ones in order, default otherwise', () => {
    const { compareItems, DEFAULT_COMPARE_ITEMS } = require('../compare');
    expect(compareItems(undefined).map((i: any) => i.id)).toEqual(DEFAULT_COMPARE_ITEMS);
    expect(compareItems(['mohr', 'unknown', 'view.sphere', 'table']).map((i: any) => i.id)).toEqual(['mohr', 'view.sphere', 'table']);
    expect(compareItems([])).toEqual([]);
});

test('every view that draws one inversion result can be compared', () => {
    const { COMPARE_ITEMS } = require('../compare');
    const { createDefaultRegistry } = require('../blocks');
    const registry = createDefaultRegistry();
    const resultViews = registry.list()
        .filter((b: any) => b.role === 'view' && b.type !== 'view.compare' && b.type !== 'view.dashboard'
            && b.inputs.some((p: any) => p.type === 'InversionResult' || p.type === 'Dataset'))
        .map((b: any) => b.type)
        // own plots of the comparison replace these
        .filter((t: string) => !['view.misfit-histogram', 'view.mohr', 'view.andersonian'].includes(t));
    const ids = COMPARE_ITEMS.map((i: any) => i.id);
    resultViews.forEach((t: string) => expect([t, ids.includes(t)]).toEqual([t, true]));
});

test('each inversion has its own colour, the same on the canvas and in comparisons', () => {
    const { blockColor, freeInversionColor, resultColors, RESULT_COLORS } = require('../compare');
    const n = (id: string, type: string, color?: string) => ({ id, type, presentationParams: color ? { color } : {} });
    const nodes = [n('d', 'data'), n('a', 'inversion'), n('mf', 'misfit-filter'), n('b', 'inversion', '#123456'), n('c', 'inversion')];
    // Stored colour, otherwise the palette colour of its rank among inversions
    expect(blockColor(nodes, 'a')).toBe(RESULT_COLORS[0]);
    expect(blockColor(nodes, 'b')).toBe('#123456');
    expect(blockColor(nodes, 'c')).toBe(RESULT_COLORS[2]);
    expect(blockColor(nodes, 'mf')).toBeUndefined();
    // Inside a group: the run id "group/inner" finds the inner block
    expect(blockColor(nodes, 'g1/b')).toBe('#123456');
    // A new inversion: a colour nobody uses
    expect([RESULT_COLORS[0], '#123456', RESULT_COLORS[2]]).not.toContain(freeInversionColor(nodes));
    // A comparison: inversion colours kept; another block, or a colour used twice, gets a free one
    const colors = resultColors(nodes, ['b', 'mf', 'a', 'a']);
    expect(colors[0]).toBe('#123456');
    expect(colors[2]).toBe(RESULT_COLORS[0]);
    expect(new Set(colors).size).toBe(4);
});

test('stress regime from the plunges (World Stress Map classes)', () => {
    const { stressRegime } = require('../compare');
    const tp = (trend: number, plunge: number) => {
        const r = (d: number) => d * Math.PI / 180;
        return axis([Math.cos(r(plunge)) * Math.sin(r(trend)), Math.cos(r(plunge)) * Math.cos(r(trend)), -Math.sin(r(plunge))], 0);
    };
    const regime = (p1: number, p2: number, p3: number) => stressRegime({ s1: tp(0, p1), s2: tp(90, p2), s3: tp(180, p3) });
    // The three Andersonian regimes of the synthetic phases
    expect(regime(2, 3, 85)).toMatchObject({ code: 'TF', vertical: { axis: 'σ3' } });
    expect(regime(86, 3, 2)).toMatchObject({ code: 'NF', vertical: { axis: 'σ1' } });
    expect(regime(3, 85, 4)).toMatchObject({ code: 'SS', vertical: { axis: 'σ2' } });
    expect(regime(3, 85, 4).vertical.fromVertical).toBeCloseTo(5);
    // Transitional, and undetermined
    expect(regime(45, 40, 10).code).toBe('NS');
    expect(regime(10, 40, 45).code).toBe('TS');
    expect(regime(30, 30, 40).code).toBe('U');
});

test('SHmax azimuth from North, clockwise, in every regime', () => {
    const { shMaxAzimuth } = require('../compare');
    const deg = (d: number) => d * Math.PI / 180;
    const h = (trend: number): [number, number, number] => [Math.sin(deg(trend)), Math.cos(deg(trend)), 0];
    const up: [number, number, number] = [0, 0, 1];
    // Compression: σ1 N–S horizontal → N000
    expect(shMaxAzimuth({ s1: axis(h(0), -1), s2: axis(h(90), -0.5), s3: axis(up, 0) })).toBeCloseTo(0);
    // Strike-slip: σ1 N045 → N045
    expect(shMaxAzimuth({ s1: axis(h(45), -1), s2: axis(up, -0.5), s3: axis(h(135), 0) })).toBeCloseTo(45);
    // Extension: σ1 vertical, σ2 N120, σ3 N030 → SHmax along σ2, N120
    expect(shMaxAzimuth({ s1: axis(up, -1), s2: axis(h(120), -0.5), s3: axis(h(30), 0) })).toBeCloseTo(120);
    // Radial extension (σ2 = σ3, horizontal): undetermined
    expect(shMaxAzimuth({ s1: axis(up, -1), s2: axis(h(0), 0), s3: axis(h(90), 0) })).toBeNull();
});
