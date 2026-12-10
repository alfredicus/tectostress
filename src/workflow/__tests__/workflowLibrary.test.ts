// Predefined workflows: built-in (read-only, can be hidden or duplicated) and the user's own

import { PREDEFINED_WORKFLOWS } from '../templates';
import {
    addWorkflow, catalogue, copyName, deleteWorkflow, moveEntry, readSaved, renameWorkflow, updateWorkflow, workflowNameProblem,
} from '../workflowLibrary';

let n = 0;
const makeId = () => `w${++n}`;
const builtInName = PREDEFINED_WORKFLOWS[0].name;

test('the current workflow is added under a unique name, with a description', () => {
    let saved = addWorkflow([], '{"nodes":[]}', '  Clean   and invert ', 'Invert, reject, re-invert', makeId);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ name: 'Clean and invert', description: 'Invert, reject, re-invert', json: '{"nodes":[]}' });
    const entries = catalogue(PREDEFINED_WORKFLOWS, saved, []);
    expect(entries.map(e => e.builtIn)).toEqual([...PREDEFINED_WORKFLOWS.map(() => true), false]);
    expect(workflowNameProblem('clean AND invert', 'x', entries)).toMatch(/already the name/);
    expect(workflowNameProblem(builtInName.toUpperCase(), 'x', entries)).toMatch(/already the name/);
    expect(workflowNameProblem('Other', ' ', entries)).toMatch(/Describe/);
    expect(workflowNameProblem('', 'x', entries)).toMatch(/Give the workflow a name/);
    expect(workflowNameProblem('Other', 'x', entries)).toBeNull();
    // Renaming keeps its own name allowed
    expect(workflowNameProblem('Clean and invert', 'new text', entries, saved[0].id)).toBeNull();
    saved = renameWorkflow(saved, saved[0].id, 'Renamed', 'Other text');
    expect(saved[0]).toMatchObject({ name: 'Renamed', description: 'Other text' });
    expect(deleteWorkflow(saved, saved[0].id)).toEqual([]);
});

test('hidden built-in workflows are flagged, and their names stay taken', () => {
    const entries = catalogue(PREDEFINED_WORKFLOWS, [], [PREDEFINED_WORKFLOWS[0].id]);
    expect(entries[0].hidden).toBe(true);
    expect(workflowNameProblem(builtInName, 'x', entries)).toMatch(/already the name/);
});

test('copies get a free name', () => {
    const saved = addWorkflow([], '{}', `${builtInName} (copy)`, 'd', makeId);
    const entries = catalogue(PREDEFINED_WORKFLOWS, saved, []);
    expect(copyName(builtInName, entries)).toBe(`${builtInName} (copy 2)`);
    expect(copyName('Fresh', entries)).toBe('Fresh (copy)');
});

test('storage read back safely', () => {
    expect(readSaved(null)).toEqual([]);
    expect(readSaved('not json')).toEqual([]);
    expect(readSaved('[{"id":"a","name":"A","json":"{}"},{"bad":1}]')).toEqual([{ id: 'a', name: 'A', json: '{}', description: '', savedAt: '' }]);
});

test('Save: the entry holds the edited workflow, the others are unchanged', () => {
    let saved = addWorkflow([], '{"v":1}', 'Phases', 'Three phases', makeId);
    saved = addWorkflow(saved, '{"o":1}', 'Other', 'Other one', makeId);
    const updated = updateWorkflow(saved, saved[0].id, '{"v":2}', ' Phases  v2 ', '');
    expect(updated[0]).toMatchObject({ id: saved[0].id, json: '{"v":2}', name: 'Phases v2', description: 'Three phases' });
    expect(updated[1]).toBe(saved[1]);
});

test('predefined workflows in the order chosen, each group apart (built-in first)', () => {
    const saved = addWorkflow(addWorkflow([], '{}', 'Mine A', 'a', makeId), '{}', 'Mine B', 'b', makeId);
    const base = catalogue(PREDEFINED_WORKFLOWS, saved, []);
    const [b1, b2] = base.filter(e => e.builtIn).map(e => e.id);
    const order = moveEntry(base, b2, -1);
    const ordered = catalogue(PREDEFINED_WORKFLOWS, saved, [], order);
    expect(ordered.map(e => e.id).slice(0, 2)).toEqual([b2, b1]);
    expect(ordered.slice(PREDEFINED_WORKFLOWS.length).map(e => e.name)).toEqual(['Mine A', 'Mine B']);
    // A built-in entry cannot move among the user's
    const lastBuiltIn = ordered.filter(e => e.builtIn).pop()!.id;
    expect(moveEntry(ordered, lastBuiltIn, 1)).toEqual(ordered.map(e => e.id));
    const mine = moveEntry(ordered, saved[1].id, -1);
    expect(catalogue(PREDEFINED_WORKFLOWS, saved, [], mine).slice(PREDEFINED_WORKFLOWS.length).map(e => e.name)).toEqual(['Mine B', 'Mine A']);
});
