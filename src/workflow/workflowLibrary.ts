// workflowLibrary.ts
// Predefined workflows (§14.7 "My workflows"): the built-in ones, part of the program, and the
// user's own, kept in this browser. The user's can be renamed, duplicated and deleted; a built-in
// one can be duplicated (the copy is the user's) or hidden from the list.

import { WorkflowTemplate } from './templates';
import { Workflow } from './types';

export interface SavedWorkflow {
    id: string;
    name: string;
    description: string;
    savedAt: string;
    /** The workflow as in a file (serializeWorkflow), groups included */
    json: string;
}

export interface CatalogueEntry {
    id: string;
    name: string;
    description: string;
    builtIn: boolean;
    hidden: boolean;
}

const normalised = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
export const tidy = (s: string) => s.trim().replace(/\s+/g, ' ');

/**
 * Every predefined workflow: built-in first, then the user's (hidden ones flagged), each group in
 * the order chosen by the user (`order`: ids; entries not in it follow, in their own order)
 */
export function catalogue(builtIn: WorkflowTemplate[], saved: SavedWorkflow[], hidden: string[], order: string[] = []): CatalogueEntry[] {
    const rank = (e: CatalogueEntry) => { const k = order.indexOf(e.id); return k < 0 ? Infinity : k; };
    const sorted = (list: CatalogueEntry[]) => list.map((e, i) => ({ e, i })).sort((a, b) => rank(a.e) - rank(b.e) || a.i - b.i).map(x => x.e);
    return [
        ...sorted(builtIn.map(t => ({ id: t.id, name: t.name, description: t.description, builtIn: true, hidden: hidden.includes(t.id) }))),
        ...sorted(saved.map(s => ({ id: s.id, name: s.name, description: s.description, builtIn: false, hidden: false }))),
    ];
}

/** The order after moving entry `id` by `by` places (−1 up, +1 down) among the entries of its group */
export function moveEntry(entries: CatalogueEntry[], id: string, by: number): string[] {
    const entry = entries.find(e => e.id === id);
    if (!entry) return entries.map(e => e.id);
    const group = entries.filter(e => e.builtIn === entry.builtIn).map(e => e.id);
    const k = group.indexOf(id), target = k + by;
    if (target >= 0 && target < group.length) { group.splice(k, 1); group.splice(target, 0, id); }
    const others = entries.filter(e => e.builtIn !== entry.builtIn).map(e => e.id);
    return entry.builtIn ? [...group, ...others] : [...others, ...group];
}

/**
 * Why `name` and `description` cannot be used for a workflow of the list (`except`: the entry being
 * renamed), or null. Names are unique among all predefined workflows, hidden ones included.
 */
export function workflowNameProblem(name: string, description: string, entries: CatalogueEntry[], except?: string): string | null {
    if (!tidy(name)) return 'Give the workflow a name.';
    const taken = entries.find(e => e.id !== except && normalised(e.name) === normalised(name));
    if (taken) return `“${taken.name}” is already the name of a predefined workflow: choose another name.`;
    if (!tidy(description)) return 'Describe what the workflow does: it is shown in the list.';
    return null;
}

/** A free name for a copy: "Name (copy)", "Name (copy 2)"… */
export function copyName(name: string, entries: CatalogueEntry[]): string {
    const taken = (n: string) => entries.some(e => normalised(e.name) === normalised(n));
    if (!taken(`${name} (copy)`)) return `${name} (copy)`;
    for (let k = 2; ; k++) if (!taken(`${name} (copy ${k})`)) return `${name} (copy ${k})`;
}

/** The library with `workflow` added under `name` */
export function addWorkflow(saved: SavedWorkflow[], json: string, name: string, description: string, makeId: () => string): SavedWorkflow[] {
    return [...saved, { id: `my-${makeId()}`, name: tidy(name), description: tidy(description), savedAt: new Date().toISOString(), json }];
}

export function renameWorkflow(saved: SavedWorkflow[], id: string, name: string, description: string): SavedWorkflow[] {
    return saved.map(s => s.id === id ? { ...s, name: tidy(name), description: tidy(description) } : s);
}

/** The library with entry `id` holding `json` (Save): its name and description follow the workflow's */
export function updateWorkflow(saved: SavedWorkflow[], id: string, json: string, name: string, description: string): SavedWorkflow[] {
    return saved.map(s => s.id === id
        ? { ...s, json, name: tidy(name) || s.name, description: tidy(description) || s.description, savedAt: new Date().toISOString() }
        : s);
}

export function deleteWorkflow(saved: SavedWorkflow[], id: string): SavedWorkflow[] {
    return saved.filter(s => s.id !== id);
}

/** The workflow a saved entry describes, named as the entry */
export function withEntryName(workflow: Workflow, entry: { name: string; description: string }): Workflow {
    return { ...workflow, name: entry.name, description: entry.description };
}

/** Saved workflows read back (anything malformed is left out) */
export function readSaved(raw: string | null): SavedWorkflow[] {
    try {
        const list = JSON.parse(raw || '[]');
        return Array.isArray(list)
            ? list.filter(s => s && typeof s.id === 'string' && typeof s.name === 'string' && typeof s.json === 'string')
                .map(s => ({ description: '', savedAt: '', ...s }))
            : [];
    } catch {
        return [];
    }
}
