// Built-in workflows 1, 2, 3 phases: made on the synthetic examples C-a, E-a, S-a, which they load

import { createDefaultRegistry } from '../blocks';
import { validateWorkflow } from '../validate';
import { instantiateTemplate, PREDEFINED_WORKFLOWS } from '../templates';
import { missingExampleFiles } from '../../components/Workflow/exampleFiles';
import { resolveFileRef } from '../blocks/datasetUtils';

const registry = createDefaultRegistry();
const phases = ['one-phase', 'two-phases', 'three-phases'].map(id => PREDEFINED_WORKFLOWS.find(t => t.id === id)!);

test.each(phases.map(t => [t.name, t]))('%s: built-in, own files, valid', (_, t: any) => {
    expect(t.ownFiles).toBe(true);
    const wf = instantiateTemplate(t);
    const refs = wf.nodes.filter(n => n.type === 'data').flatMap(n => n.scientificParams.files);
    expect(refs.map((r: any) => r.name.slice(0, 3))).toEqual(['C-a', 'E-a', 'S-a']);
    // The examples are found, with the very content the workflow was made on
    const { load, unknown } = missingExampleFiles(refs, []);
    expect(unknown).toEqual([]);
    expect(load).toHaveLength(3);
    refs.forEach((r: any) => expect(resolveFileRef(r, load).status).toBe('ok'));
    // Nothing to load when they are in the Data tab already
    expect(missingExampleFiles(refs, load).load).toHaveLength(0);
    expect(validateWorkflow(wf, registry).filter(i => i.severity === 'error')).toEqual([]);
});

test('one inversion per phase (ANGLE), no DOT branch', () => {
    expect(phases.map(t => t.workflow.nodes.filter(n => n.type === 'inversion').length)).toEqual([1, 2, 3]);
});

test('a single Compare results, fed by every phase', () => {
    phases.forEach((t, k) => {
        const compares = t.workflow.nodes.filter(n => n.type === 'view.compare');
        expect(compares).toHaveLength(1);
        expect(t.workflow.edges.filter(e => e.target === compares[0].id)).toHaveLength(k + 1);
    });
});
