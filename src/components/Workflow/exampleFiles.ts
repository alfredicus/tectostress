// exampleFiles.ts
// The example files of the Data tab a workflow refers to (built-in workflows made on the synthetic
// examples), built as the Data tab builds them, so a workflow can load those missing from the tab.

import { DataFile } from '../DataFile';
import { processCSV } from '../../io/CSVParsing';
import { resolveFileRef } from '../../workflow/blocks/datasetUtils';
import { SourceFileRef } from '../../workflow/types';
import { matelles } from '../data/matelles';
import { synthetic_1 } from '../data/synthetic-1';
import { synthetic_2 } from '../data/synthetic-2';
import { synthetic_faults } from '../data/synthetic-faults';
import { synthetic_phases } from '../data/synthetic-phases';

const MODELS: Record<string, { examples: Record<string, { name: string; csv: string }> }> = {
    synthetic_1, synthetic_2, synthetic_faults, synthetic_phases, matelles,
} as any;

/**
 * The files of `refs` missing from the Data tab (`files`) that are examples of the Data tab, ready
 * to load; `unknown`: names of the missing files that are not examples (the user loads them)
 */
export function missingExampleFiles(refs: SourceFileRef[], files: DataFile[]): { load: DataFile[]; unknown: string[] } {
    const load: DataFile[] = [];
    const unknown: string[] = [];
    refs.filter(ref => resolveFileRef(ref, files).status === 'missing').forEach((ref, k) => {
        for (const [modelKey, model] of Object.entries(MODELS)) {
            for (const [key, ex] of Object.entries(model.examples)) {
                if (ex.name !== ref.name) continue;
                const r = processCSV(ex.csv);
                const file: DataFile = {
                    id: `${modelKey}-${key}-${Date.now()}-${k}`, name: ex.name, headers: r.headers || [], content: r.data || [],
                    layout: { x: ((files.length + load.length) % 2) * 2, y: Math.floor((files.length + load.length) / 2) * 2, w: 4, h: 2 },
                };
                // Only the very content the workflow was made with
                if (resolveFileRef(ref, [file]).status === 'ok') { load.push(file); return; }
            }
        }
        unknown.push(ref.name);
    });
    return { load, unknown };
}
