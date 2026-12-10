// Andersonian misfit landscape: the synthetic sets are best fitted where they were made

jest.mock('../../components/Sphere/SphereComponent', () => ({ normalFromRow: () => null }));

import { createDefaultRegistry } from '../blocks';
import { runWorkflow } from '../executor';
import { andersonianGrid, andersonianState, rPrimeOf, solutionPosition } from '../andersonian';
import { summarizeResult } from '../compare';
import { InversionResultPayload } from '../types';
import { dataNode, edge, env, exampleFiles, FAST_INVERSION, node, seedRandom, workflow } from './fixtures';
import { synthetic_phases } from '../../components/data/synthetic-phases';

jest.setTimeout(120000);
const registry = createDefaultRegistry();

const invert = async (prefix: string) => {
    const files = exampleFiles(synthetic_phases as any, 's').filter(f => f.name.startsWith(prefix));
    const wf = workflow([dataNode('d', files), { ...node('i', 'inversion', FAST_INVERSION), typeVersion: 2 }], [edge('d', 'out', 'i')]);
    const restore = seedRandom(3);
    try { return (await runWorkflow(wf, registry, env(files))).nodes.i.outputs.out as InversionResultPayload; } finally { restore(); }
};
const thetaGap = (a: number, b: number) => { const d = Math.abs(a - b) % 180; return Math.min(d, 180 - d); };

test('the state at (R′, θ): one axis vertical, continuous at R′ = 1 and 2', () => {
    const nf = andersonianState(0.5, 30);
    expect(nf.regime).toBe('NF');
    expect(nf.Hrot[0]).toEqual([0, 0, 1]);
    expect(andersonianState(1.5, 30)).toMatchObject({ regime: 'SS', R: 0.5 });
    const tf = andersonianState(2.25, 0);
    expect(tf).toMatchObject({ regime: 'TF', R: 0.25 });
    expect(tf.Hrot[0][1]).toBeCloseTo(1);                          // σ1 along N
    expect(tf.Hrot[1]).toEqual([0, 0, 1]);                         // σ3 vertical
    expect(rPrimeOf('σ1', 0.3)).toBe(0.3);
    expect(rPrimeOf('σ2', 0.3)).toBe(1.7);
    expect(rPrimeOf('σ3', 0.3)).toBe(2.3);
});

test.each([
    ['C-a', 2.5, 0],     // compression: σ1 N–S, σ3 vertical, R = 0.5
    ['E-a', 0.5, 0],     // extension: σ1 vertical, σ3 E–W → SHmax N–S
    ['S-a', 1.5, 45],    // strike-slip: σ1 N045, σ2 vertical
])('%s: least misfit near R′ = %s, SHmax N%s', async (prefix, rPrime, theta) => {
    const p = await invert(prefix as string);
    const grid = andersonianGrid(p.run.data as any, 'ANGLE', { nR: 30, nTheta: 36 });
    expect(Math.abs(grid.best.rPrime - (rPrime as number))).toBeLessThanOrEqual(0.15);
    expect(thetaGap(grid.best.theta, theta as number)).toBeLessThanOrEqual(7.5);
    expect(grid.best.misfit).toBeLessThan(10);
    expect(grid.max).toBeGreaterThan(30);
    // The inversion's solution lies there too
    const r = summarizeResult(p, 'x');
    const pos = solutionPosition(r.axes!, p.solution.stressRatio)!;
    expect(Math.abs(pos.rPrime - (rPrime as number))).toBeLessThan(0.2);
    expect(thetaGap(pos.theta, theta as number)).toBeLessThan(10);
});

test('Compare results: ANGLE and DOT maps do not share a colour scale', async () => {
    const { compareHtml } = require('../../components/Workflow/compareFigures');
    const { compareItems } = require('../compare');
    const files = exampleFiles(synthetic_phases as any, 's').filter(f => f.name.startsWith('S-a'));
    const run = async (misfitCriterion: string) => {
        const wf = workflow([dataNode('d', files), { ...node('i', 'inversion', { ...FAST_INVERSION, misfitCriterion }), typeVersion: 2 }], [edge('d', 'out', 'i')]);
        const restore = seedRandom(3);
        try { return (await runWorkflow(wf, registry, env(files))).nodes.i.outputs.out as InversionResultPayload; } finally { restore(); }
    };
    const payloads = [await run('ANGLE'), await run('DOT')];
    const html: string = compareHtml(payloads, payloads.map((p, k) => summarizeResult(p, `R${k}`)), compareItems(['andersonian']));
    const svgs = html.split('<svg').slice(1);
    // The DOT map keeps its own scale (top of the bar below 1) and is not all blue
    expect(svgs[1]).toContain('mean misfit (DOT, 0–1)');
    expect(svgs[1]).toMatch(/>0\.9\d\d</);
    expect(svgs[1]).toContain('rgb(255,');
});
