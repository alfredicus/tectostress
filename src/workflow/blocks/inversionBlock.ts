// inversionBlock.ts
// Stress inversion, through the same service as the Run tab.

import {
    buildResultsFile, computePredictions, enrichFiles, predictionKey, runInversion, MisfitCriterion,
} from '../../inversion/InversionService';
import { CONFIG_DATA, defaultMethodParams } from '../../inversion/methods';
import { BlockDefinition } from '../types';
import { countRows, filterRows, stripInversionFields } from './datasetUtils';

const METHODS = CONFIG_DATA.search.list.filter(m => m.active && m.params.length > 0);

export const InversionBlock: BlockDefinition = {
    type: 'inversion',
    // v2: data fitted as a percentage or a number of data (v1: misfitKeepPercent, a percentage)
    version: 2,
    title: 'Inversion',
    description: 'Stress inversion of a dataset',
    category: 'Processing',
    role: 'computation',
    inputs: [{
        id: 'in', label: 'Data', type: 'Dataset', meaning: {
            Dataset: 'The measured data are inverted',
            InversionResult: 'Its measured data are inverted again; its solution and predictions are discarded',
        },
    }],
    // The whole result, and the data split by "Data fitted": fitted / not fitted (all fitted at
    // 100 %). Both keep the solution, like the Misfit filter's outputs; "Not fitted" goes on to the
    // next phase
    outputs: [
        { id: 'out', label: 'Inversion result', type: 'InversionResult' },
        { id: 'fitted', label: 'Fitted', type: 'InversionResult', secondary: true },
        { id: 'notFitted', label: 'Not fitted', type: 'InversionResult', secondary: true },
    ],
    params: [
        {
            key: 'method', label: 'Search method', kind: 'select', scope: 'scientific',
            default: METHODS[0]?.name ?? '', options: METHODS.map(m => ({ value: m.name, label: m.name }))
        },
        {
            key: 'misfitCriterion', label: 'Misfit criterion', kind: 'select', scope: 'scientific', default: 'ANGLE',
            options: [{ value: 'ANGLE', label: 'Angle' }, { value: 'DOT', label: 'Dot product' }]
        },
        {
            key: 'fitted', label: 'Data fitted', kind: 'number', scope: 'scientific', default: 100,
            min: 1, step: 1, perIteration: true,
            help: 'The misfit minimised is the mean over the best fitted data only: this share or number of them (100 %: all). The others are not fitted (dashed in misfit histograms); the solution may ignore them, e.g. another tectonic phase',
        },
        {
            key: 'fittedUnit', label: 'Data fitted in', kind: 'select', scope: 'scientific', default: 'percent',
            options: [{ value: 'percent', label: 'Percent of the data' }, { value: 'count', label: 'Number of data' }],
        },
        { key: 'methodParams', label: 'Method parameters', kind: 'methodParams', scope: 'scientific', default: {}, dependsOn: 'method' },
    ],

    // Only the parameters of the chosen method count, with its defaults filled in, so switching
    // method and back gives the same cache key
    normalizeParams(params) {
        const defaults = defaultMethodParams(params.method);
        const stored = params.methodParams ?? {};
        const methodParams = Object.fromEntries(
            Object.entries(defaults).map(([k, v]) => [k, stored[k] !== undefined ? Number(stored[k]) : v]));
        // All the data (100 %) is the plain mean, as before these parameters existed: left out, so
        // results computed before keep their cache key
        const { fitted, fittedUnit, misfitKeepPercent, ...rest } = params;
        const value = Number(fitted);
        const all = !(value > 0) || (fittedUnit !== 'count' && value >= 100);
        return { ...rest, methodParams, ...(all ? {} : { fitted: value, fittedUnit: fittedUnit === 'count' ? 'count' : 'percent' }) };
    },

    // v1 → v2: the percentage becomes "fitted" in percent
    migrate({ scientific, presentation }, fromVersion) {
        if (fromVersion >= 2) return { scientific, presentation };
        const { misfitKeepPercent, ...rest } = scientific;
        return {
            scientific: { ...rest, ...(misfitKeepPercent !== undefined ? { fitted: Number(misfitKeepPercent), fittedUnit: 'percent' } : {}) },
            presentation,
        };
    },

    async execute(ctx) {
        const input = ctx.inputs.in[0];
        const { method, misfitCriterion, methodParams } = ctx.params;
        const misfitKeep = ctx.params.fitted !== undefined
            ? { value: Number(ctx.params.fitted), unit: ctx.params.fittedUnit === 'count' ? 'count' as const : 'percent' as const }
            : undefined;
        if (ctx.signal?.aborted) throw new Error('Cancelled');
        if (input.type === 'InversionResult') {
            ctx.log('info', 'The input is an inversion result: its measured data are inverted again; its solution and predictions are discarded');
        }

        // A dataset that went through an earlier inversion is inverted from its measurements only
        const files = stripInversionFields(input.files);

        const run = await runInversion(
            { files, method, params: methodParams, misfitCriterion: misfitCriterion as MisfitCriterion, misfitKeep },
            {
                onStep: (message, progress) => ctx.progress(progress / 100, message),
                onLog: (level, message, details) => ctx.log(level, message, details),
            }
        );
        const predictions = computePredictions(run, run.solution);

        // Rows carry their misfit category too, so the misfit histogram survives filtering, and
        // the index of their datum in the inversion (`_datum`), so views of a subset (kept or
        // rejected data, §14.4) use exactly the data they receive
        const datumOf = new Map(run.origins.map((o, i) => [predictionKey(o.fileId, o.rowIndex), i]));
        // Fitting only the best data: the others (largest misfits) are marked not fitted
        const keepCount = run.solution.misfitKeepCount;
        const notFitted = new Set<string>();
        if (keepCount !== undefined) {
            const ranked = Array.from(predictions.entries())
                .filter(([, p]) => typeof p.misfitAngle === 'number')
                .sort((a, b) => a[1].misfitAngle! - b[1].misfitAngle!);
            ranked.slice(keepCount).forEach(([key]) => notFitted.add(key));
            ctx.log('info', `${ranked.length - Math.min(keepCount, ranked.length)} datum(s) not fitted (largest misfits)`);
        }
        const enriched = enrichFiles(files, run.solution, predictions).map(file => ({
            ...file,
            content: (file.content as any[]).map((row, i) => {
                const key = predictionKey(file.id, i);
                const category = predictions.get(key)?.category;
                const datum = datumOf.get(key);
                const fit = keepCount !== undefined && predictions.has(key) ? { misfit_fitted: !notFitted.has(key) } : {};
                return category || datum !== undefined || 'misfit_fitted' in fit
                    ? { ...row, ...(category ? { misfit_category: category } : {}), ...(datum !== undefined ? { _datum: datum } : {}), ...fit }
                    : row;
            }),
        }));

        const result = {
            type: 'InversionResult' as const,
            files: enriched,
            solution: run.solution,
            resultsFile: buildResultsFile(run.solution, method, methodParams),
            run: { data: run.data, engine: run.engine, origins: run.origins },
            method,
            methodParams,
        };
        // Fitting only the best data: a datum without prediction (e.g. zero shear stress) had the
        // largest cost, it is not fitted either. Fitting all: everything is fitted
        const isFitted = (row: Record<string, any>) =>
            keepCount === undefined || row.misfit_fitted === true;
        const fittedFiles = filterRows(enriched, isFitted);
        const notFittedFiles = filterRows(enriched, row => !isFitted(row));
        if (keepCount !== undefined) {
            ctx.log('info', `Outputs: ${countRows(fittedFiles)} fitted, ${countRows(notFittedFiles)} not fitted`);
        }
        return {
            outputs: {
                out: result,
                fitted: { ...result, files: fittedFiles },
                notFitted: { ...result, files: notFittedFiles },
            },
        };
    },
};
