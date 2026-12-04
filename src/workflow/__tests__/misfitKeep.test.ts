// Inversion fitting only its best data (SearchMethod.setMisfitKeepPercent of the stress library):
// as a percentage or a number of data; the other data are marked not fitted

import * as stressLib from '@alfredo-taboada/stress';
import { createDefaultRegistry } from '../blocks';
import { InversionBlock } from '../blocks/inversionBlock';
import { runWorkflow } from '../executor';
import { parseWorkflow } from '../persistence';
import { summarizeResult } from '../compare';
import { InversionResultPayload } from '../types';
import { countRows } from '../blocks/datasetUtils';
import { dataNode, edge, env, FAST_INVERSION, node, seedRandom, synthetic2Files, workflow } from './fixtures';

jest.setTimeout(60000);
const registry = createDefaultRegistry();
const hasSetter = typeof (stressLib as any).SearchMethod?.prototype?.setMisfitKeepPercent === 'function'
    || typeof (stressLib as any).MonteCarlo?.prototype?.setMisfitKeepPercent === 'function';

const run = async (fitted: number, fittedUnit: 'percent' | 'count') => {
    const files = synthetic2Files();
    const wf = workflow([dataNode('d', files), { ...node('i', 'inversion', { ...FAST_INVERSION, fitted, fittedUnit }), typeVersion: 2 }], [edge('d', 'out', 'i')]);
    const restore = seedRandom(2);
    try { return { r: await runWorkflow(wf, registry, env(files)), files }; } finally { restore(); }
};
const rowsOf = (p: InversionResultPayload) => p.files.flatMap(f => f.content as any[]);

test('all the data (100 %) leaves the cache key as before; a share or a number is kept', () => {
    const p = InversionBlock.normalizeParams!({ ...FAST_INVERSION, fitted: 100, fittedUnit: 'percent' });
    expect('fitted' in p).toBe(false);
    expect(InversionBlock.normalizeParams!({ ...FAST_INVERSION, fitted: 60, fittedUnit: 'percent' })).toMatchObject({ fitted: 60, fittedUnit: 'percent' });
    expect(InversionBlock.normalizeParams!({ ...FAST_INVERSION, fitted: 12, fittedUnit: 'count' })).toMatchObject({ fitted: 12, fittedUnit: 'count' });
});

test('a v1 workflow (misfitKeepPercent) is read as "fitted" in percent', () => {
    const json = JSON.stringify({ schemaVersion: 1, name: 'old', nodes: [
        { id: 'i', type: 'inversion', typeVersion: 1, scientificParams: { ...FAST_INVERSION, misfitKeepPercent: 60 }, presentationParams: {} },
    ], edges: [] });
    const { workflow: wf } = parseWorkflow(json, registry);
    expect(wf.nodes[0].typeVersion).toBe(2);
    expect(wf.nodes[0].scientificParams).toMatchObject({ fitted: 60, fittedUnit: 'percent' });
    expect('misfitKeepPercent' in wf.nodes[0].scientificParams).toBe(false);
});

(hasSetter ? test : test.skip)('a number of data: exactly that many fitted, the others (largest misfits) not fitted', async () => {
    const { r, files } = await run(12, 'count');
    expect(r.nodes.i.status).toBe('done');
    const out = r.nodes.i.outputs.out as InversionResultPayload;
    const n = countRows(files);
    expect(out.solution.misfitKeepCount).toBe(12);
    const rows = rowsOf(out).filter(row => typeof row.misfit_angle === 'number');
    const fitted = rows.filter(row => row.misfit_fitted === true);
    const notFitted = rows.filter(row => row.misfit_fitted === false);
    expect(fitted).toHaveLength(12);
    expect(notFitted).toHaveLength(rows.length - 12);
    expect(Math.max(...fitted.map(row => row.misfit_angle))).toBeLessThanOrEqual(Math.min(...notFitted.map(row => row.misfit_angle)));
    expect(out.resultsFile.content).toContainEqual({ parameter: 'data_fitted', value: 12, unit: '' });
    expect(r.nodes.i.logs.map(l => l.message).some(m => m.startsWith(`Misfit minimised over the best 12 of the ${n} data`))).toBe(true);
    // Shown dashed in comparisons
    expect(summarizeResult(out, 'x').rejected).toHaveLength(notFitted.length);
});

(hasSetter ? test : test.skip)('a percentage: that share of the data', async () => {
    const { r, files } = await run(50, 'percent');
    const out = r.nodes.i.outputs.out as InversionResultPayload;
    expect(out.solution.misfitKeepCount).toBe(Math.round(countRows(files) / 2));
});

test('all the data: nothing marked', async () => {
    const { r } = await run(100, 'percent');
    const out = r.nodes.i.outputs.out as InversionResultPayload;
    expect(out.solution.misfitKeepCount).toBeUndefined();
    expect(rowsOf(out).some(row => 'misfit_fitted' in row)).toBe(false);
});

(hasSetter ? test : test.skip)('outputs Fitted and Not fitted: the split, ready for the next phase', async () => {
    const { r, files } = await run(12, 'count');
    const all = r.nodes.i.outputs.out as InversionResultPayload;
    const fitted = r.nodes.i.outputs.fitted as InversionResultPayload;
    const notFitted = r.nodes.i.outputs.notFitted as InversionResultPayload;
    expect(countRows(fitted.files)).toBe(12);
    expect(countRows(notFitted.files)).toBe(countRows(files) - 12);
    // Same solution on every output, rows unchanged
    expect(fitted.solution).toBe(all.solution);
    expect(rowsOf(notFitted).every(row => row.misfit_fitted !== true)).toBe(true);
});

test('fitting all the data: Fitted is everything, Not fitted is empty', async () => {
    const { r, files } = await run(100, 'percent');
    expect(countRows((r.nodes.i.outputs.fitted as InversionResultPayload).files)).toBe(countRows(files));
    expect(countRows((r.nodes.i.outputs.notFitted as InversionResultPayload).files)).toBe(0);
});

(hasSetter ? test : test.skip)('phases chained without a Misfit filter: 60 → 20 fitted, 40 → next inversion', async () => {
    const { exampleFiles } = require('./fixtures');
    const { synthetic_phases } = require('../../components/data/synthetic-phases');
    const files = exampleFiles(synthetic_phases, 's').filter((f: any) => /^[CES]-a/.test(f.name));
    const inv = { ...FAST_INVERSION, fitted: 20, fittedUnit: 'count' };
    const wf = workflow([
        dataNode('d', files), { ...node('i1', 'inversion', inv), typeVersion: 2 },
        { ...node('i2', 'inversion', inv), typeVersion: 2 }, { ...node('i3', 'inversion', FAST_INVERSION), typeVersion: 2 },
    ], [edge('d', 'out', 'i1'), edge('i1', 'notFitted', 'i2'), edge('i2', 'notFitted', 'i3')]);
    const restore = seedRandom(4);
    try {
        const r = await runWorkflow(wf, registry, env(files));
        const n = (id: string, port: string) => countRows((r.nodes[id].outputs[port] as InversionResultPayload).files);
        expect([n('i1', 'out'), n('i1', 'fitted'), n('i1', 'notFitted')]).toEqual([60, 20, 40]);
        expect([n('i2', 'out'), n('i2', 'fitted'), n('i2', 'notFitted')]).toEqual([40, 20, 20]);
        expect(n('i3', 'out')).toBe(20);
    } finally { restore(); }
});

test('in a group, Fitted / Not fitted are outputs only when used outside', () => {
    const { groupAsComposite } = require('../composite');
    const wf0 = workflow([node('d', 'data'), { ...node('a', 'inversion', FAST_INVERSION), typeVersion: 2 }, node('s', 'view.summary'), { ...node('b', 'inversion', FAST_INVERSION), typeVersion: 2 }],
        [edge('d', 'out', 'a'), edge('a', 'out', 's')]);
    const quiet = groupAsComposite(wf0, registry, ['a', 's'], 'Phase', () => 'g1');
    expect(quiet.definition.outputs.map((o: any) => o.source.port)).toEqual(['out']);
    const chained = { ...wf0, edges: [...wf0.edges, edge('a', 'notFitted', 'b')] };
    const phase = groupAsComposite(chained, registry, ['a', 's'], 'Phase', () => 'g2');
    expect(phase.definition.outputs.map((o: any) => o.source.port).sort()).toEqual(['notFitted', 'out']);
});
