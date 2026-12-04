// Predefined workflows: built-in (read-only, can be hidden or duplicated) and the user's own

import { PREDEFINED_WORKFLOWS } from '../templates';
import {
    addWorkflow, catalogue, copyName, deleteWorkflow, readSaved, renameWorkflow, workflowNameProblem,
} from '../workflowLibrary';

let n = 0;
const makeId = () => `w${++n}`;
const builtInName = PREDEFINED_WORKFLOWS[0].name;

test('the current workflow is added under a unique name, with a description', () => {
    let saved = addWorkflow([], '{"nodes":[]}', '  Clean   and invert ', 'Invert, reject, re-invert', makeId);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ name: 'Clean and invert', description: 'Invert, reject, re-invert', json: '{"nodes":[]}' });
    const entries = catalogue(PREDEFINED_WORKFLOWS, saved, []);
    expect(entries.map(e => e.builtIn)).toEqual([true, true, false]);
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
