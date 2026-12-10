// Custom report (§18): views wired into a report, one section per figure

import { createDefaultRegistry } from '../blocks';
import { orderFigures } from '../blocks/reportBlock';
import { groupAsComposite, registryFor } from '../composite';
import { runWorkflow } from '../executor';
import { canConnect } from '../validate';
import { FigurePayload, ReportPayload } from '../types';
import { dataNode, edge, env, FAST_INVERSION, node, seedRandom, synthetic2Files, workflow } from './fixtures';

jest.setTimeout(60000);
const registry = createDefaultRegistry();

/** Data → Inversion → Stereonet (y 300), Mohr (y 100), Summary (y 200) → Custom report */
function wiredReport(sections: Record<string, any> = {}) {
    const files = synthetic2Files();
    const at = (n: ReturnType<typeof node>, y: number) => ({ ...n, position: { x: 600, y } });
    const wf = workflow([
        dataNode('d', files), node('i', 'inversion', FAST_INVERSION),
        { ...at(node('stereo', 'view.stereonet'), 300), typeVersion: 2 }, at(node('mohr', 'view.mohr'), 100), at(node('summary', 'view.summary'), 200),
        node('report', 'report.custom', { title: 'My analysis', introduction: 'Compression phase.', sections }),
    ], [
        edge('d', 'out', 'i'), edge('i', 'out', 'stereo', 'result'), edge('i', 'out', 'mohr'), edge('i', 'out', 'summary'),
        edge('stereo', 'figure', 'report', 'figures'), edge('mohr', 'figure', 'report', 'figures'), edge('summary', 'figure', 'report', 'figures'),
    ]);
    return { files, wf };
}

let restore: () => void;
beforeEach(() => { restore = seedRandom(4); });
afterEach(() => restore());

test('a view hands over what it shows as a figure', async () => {
    const { files, wf } = wiredReport();
    const r = await runWorkflow(wf, registry, env(files));
    const figure = r.nodes.mohr.outputs.figure as FigurePayload;
    expect(figure).toMatchObject({ type: 'Figure', viewType: 'view.mohr', viewNodeId: 'mohr' });
    expect(figure.source).toBe(r.nodes.i.outputs.out);
    expect(r.nodes.mohr.status).toBe('done');
});

test('one section per figure, in canvas order unless reordered, with titles and notes', async () => {
    const { files, wf } = wiredReport();
    let doc = ((await runWorkflow(wf, registry, env(files))).nodes.report.outputs.report as ReportPayload).document;
    expect(doc.title).toBe('My analysis');
    expect(doc.introduction).toBe('Compression phase.');
    expect(doc.sections!.map(s => s.viewNodeId)).toEqual(['mohr', 'summary', 'stereo']);   // top to bottom
    expect(doc.sections![0].lineage.map(p => p.blockType)).toEqual(['data', 'inversion']);

    const edited = wiredReport({ order: ['stereo', 'summary'], titles: { stereo: 'Faults and striations' }, notes: { stereo: 'Reverse faults dominate.' } });
    doc = ((await runWorkflow(edited.wf, registry, env(edited.files))).nodes.report.outputs.report as ReportPayload).document;
    expect(doc.sections!.map(s => s.viewNodeId)).toEqual(['stereo', 'summary', 'mohr']);  // placed first, then the rest
    expect(doc.sections![0]).toMatchObject({ title: 'Faults and striations', note: 'Reverse faults dominate.', viewType: 'view.stereonet' });
});

test('figures go to reports only, and reports take figures only', () => {
    const { wf } = wiredReport();
    wf.nodes.push(node('tag', 'add-tags'), node('plain', 'report'), node('rose', 'view.rose'));
    const ok = (source: string, port: string, target: string, targetPort: string) => canConnect(wf, registry, { source, sourcePort: port, target, targetPort }).ok;
    expect(ok('rose', 'figure', 'report', 'figures')).toBe(true);    // several figures on one input
    expect(ok('mohr', 'figure', 'report', 'figures')).toBe(false);   // already connected
    expect(ok('mohr', 'figure', 'tag', 'in')).toBe(false);          // not through a pass-through block
    expect(ok('mohr', 'figure', 'plain', 'in')).toBe(false);        // Generate report takes an inversion result
    expect(ok('i', 'out', 'report', 'figures')).toBe(false);        // a custom report takes figures
});

test('a figure from a view inside a group', async () => {
    const { files, wf } = wiredReport();
    const g = groupAsComposite(wf, registry, ['mohr', 'summary'], 'Views', () => 'g1');
    const r = await runWorkflow(g.workflow, registryFor(g.workflow, registry), env(files));
    const doc = (r.nodes.report.outputs.report as ReportPayload).document;
    expect(doc.sections!.map(s => s.viewNodeId).sort()).toEqual([`${g.nodeId}/mohr`, `${g.nodeId}/summary`, 'stereo'].sort());
});

test('order helper: chosen order first, then canvas position', () => {
    const wf = { nodes: [{ id: 'a', position: { x: 0, y: 50 } }, { id: 'b', position: { x: 0, y: 10 } }, { id: 'c', position: { x: 0, y: 30 } }] };
    const f = (id: string) => ({ viewNodeId: id });
    expect(orderFigures([f('a'), f('b'), f('c')], ['a'], wf).map(x => x.viewNodeId)).toEqual(['a', 'b', 'c']);
    expect(orderFigures([f('a'), f('b'), f('c')], [], wf).map(x => x.viewNodeId)).toEqual(['b', 'c', 'a']);
});

test('Compare results: several inversion results in one figure, named, into a custom report', async () => {
    const files = synthetic2Files();
    const wf = workflow([
        dataNode('d', files), node('i1', 'inversion', FAST_INVERSION, { label: 'All data' }),
        node('mf', 'misfit-filter', { threshold: 3 }), node('i2', 'inversion', FAST_INVERSION),
        node('cmp', 'view.compare'), node('report', 'report.custom'),
    ], [
        edge('d', 'out', 'i1'), edge('i1', 'out', 'mf'), edge('mf', 'kept', 'i2'),
        edge('i1', 'out', 'cmp'), edge('i2', 'out', 'cmp'), edge('cmp', 'figure', 'report', 'figures'),
    ]);
    // Only inversion results go in, as many as wanted
    expect(canConnect(wf, registry, { source: 'd', sourcePort: 'out', target: 'cmp', targetPort: 'in' }).ok).toBe(false);
    const r = await runWorkflow(wf, registry, env(files));
    const figure = r.nodes.cmp.outputs.figure as FigurePayload;
    expect(figure.sources).toEqual([r.nodes.i1.outputs.out, r.nodes.i2.outputs.out]);
    const section = (r.nodes.report.outputs.report as ReportPayload).document.sections![0];
    expect(section.title).toBe('Compare results');
    expect(section.sourceLabels).toEqual(['All data', 'Inversion (i2)']);
    // Each result in its inversion's colour (i1 first among inversions, i2 second)
    const { RESULT_COLORS } = require('../compare');
    expect(section.sourceColors).toEqual([RESULT_COLORS[0], RESULT_COLORS[1]]);
});
