// compare.ts
// Comparing inversion results (§14.6): what each solution is, and how far apart they are.
// Pure functions, used by the Compare results view and by reports.

import { InversionResultPayload } from './types';

export type Vec3 = [number, number, number];

export interface Axis {
    /** Unit vector, geographic frame (East, North, Up) */
    vector: Vec3;
    /** Principal value as given by the solution */
    value: number;
    /** Lower hemisphere, degrees */
    trend: number;
    plunge: number;
}

export interface ResultSummary {
    label: string;
    /** Colour of the result in every plot: that of its Inversion block */
    color: string;
    nData: number;
    /** Data kept: neither rejected by a Misfit filter nor left out by "Data fitted" */
    nKept: number;
    stressRatio: number;
    /** Mean of the per-datum angles between measured and predicted (degrees); undefined without them */
    misfitMean?: number;
    misfits: number[];
    /**
     * Misfits of the data not fitted: rejected by a Misfit filter, or left out by an inversion
     * fitting only its best data; also counted in `misfits`
     */
    rejected: number[];
    /** Each datum with a misfit: its number (id), raw type, and whether it was left out of the fit */
    entries: MisfitEntry[];
    axes?: { s1: Axis; s2: Axis; s3: Axis };
}

export interface MisfitEntry { misfit: number; id: string | number; type: string; out: boolean }

const norm = (v: number[]): Vec3 => {
    const n = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / n, v[1] / n, v[2] / n];
};

/** Trend and plunge (degrees) of an axis, on the lower hemisphere */
export function trendPlunge(v: number[]): { trend: number; plunge: number } {
    let [x, y, z] = norm(v);
    if (z > 0) [x, y, z] = [-x, -y, -z];
    // (+ 0: a horizontal axis has plunge 0, not −0)
    return { trend: ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360 + 0, plunge: (Math.asin(-z) * 180) / Math.PI + 0 };
}

/** Angle between two axes (no sense), degrees in [0, 90] */
export function axisAngle(a: number[], b: number[]): number {
    const u = norm(a), v = norm(b);
    const c = Math.abs(u[0] * v[0] + u[1] * v[1] + u[2] * v[2]);
    return (Math.acos(Math.min(1, c)) * 180) / Math.PI;
}

const rowsOf = (p: InversionResultPayload) => p.files.flatMap(f => ((f.content ?? (f as any).data) as any[]) ?? []);

export function summarizeResult(p: InversionResultPayload, label: string, color = RESULT_COLORS[0]): ResultSummary {
    const rows = rowsOf(p);
    const misfits = rows.map(r => Number(r.misfit_angle)).filter(Number.isFinite);
    const rejected = rows.filter(r => r.misfit_class === 'rejected' || r.misfit_fitted === false)
        .map(r => Number(r.misfit_angle)).filter(Number.isFinite);
    const entries: MisfitEntry[] = rows
        .map((r, i) => ({ misfit: Number(r.misfit_angle), id: r.id ?? i + 1, type: String(r.type ?? ''), out: r.misfit_class === 'rejected' || r.misfit_fitted === false }))
        .filter(e => Number.isFinite(e.misfit));
    const ps = p.solution.analysis?.principalStresses;
    const axis = (a: { value: number; direction: number[] }): Axis => ({ vector: norm(a.direction), value: a.value, ...trendPlunge(a.direction) });
    return {
        label,
        color,
        nData: rows.length,
        nKept: rows.filter(r => r.misfit_class !== 'rejected' && r.misfit_fitted !== false).length,
        stressRatio: p.solution.stressRatio,
        misfitMean: misfits.length ? misfits.reduce((a, b) => a + b, 0) / misfits.length : undefined,
        misfits,
        rejected,
        entries,
        axes: ps ? { s1: axis(ps.sigma1), s2: axis(ps.sigma2), s3: axis(ps.sigma3) } : undefined,
    };
}

export interface PairAngles { a: number; b: number; sigma1: number; sigma2: number; sigma3: number }

/** Angles between the σ1, σ2 and σ3 axes, for every pair of results */
export function pairwiseAngles(results: ResultSummary[]): PairAngles[] {
    const out: PairAngles[] = [];
    results.forEach((r, a) => results.forEach((q, b) => {
        if (b <= a || !r.axes || !q.axes) return;
        out.push({ a, b, sigma1: axisAngle(r.axes.s1.vector, q.axes.s1.vector), sigma2: axisAngle(r.axes.s2.vector, q.axes.s2.vector), sigma3: axisAngle(r.axes.s3.vector, q.axes.s3.vector) });
    }));
    return out;
}

/** Counts per bin [k·width, (k+1)·width), the same bins for every series; the last bin takes `max` */
export function histogram(values: number[], width: number, max: number): number[] {
    const n = Math.max(1, Math.ceil(max / width));
    const counts = Array(n).fill(0);
    values.forEach(v => {
        if (!Number.isFinite(v) || v < 0) return;
        counts[Math.min(n - 1, Math.floor(v / width))]++;
    });
    return counts;
}

/**
 * Normalised Mohr coordinates of a plane (σ1 = 1, σ3 = 0, compression positive whatever the sign
 * convention of the solution): the tensor is rebuilt from the principal axes and values.
 */
export function mohrPoint(axes: { s1: Axis; s2: Axis; s3: Axis }, normal: number[]): { sigma: number; tau: number } | null {
    const n = norm(normal);
    const { s1, s2, s3 } = axes;
    const range = s1.value - s3.value;
    if (Math.abs(range) < 1e-12) return null;
    // t = Σ λi (di·n) di, with λ normalised: λ1 = 1, λ3 = 0
    const lam = [s1, s2, s3].map(a => (a.value - s3.value) / range);
    const t: Vec3 = [0, 0, 0];
    [s1, s2, s3].forEach((a, i) => {
        const d = a.vector;
        const k = lam[i] * (d[0] * n[0] + d[1] * n[1] + d[2] * n[2]);
        t[0] += k * d[0]; t[1] += k * d[1]; t[2] += k * d[2];
    });
    const sigma = t[0] * n[0] + t[1] * n[1] + t[2] * n[2];
    const tau = Math.hypot(t[0] - sigma * n[0], t[1] - sigma * n[1], t[2] - sigma * n[2]);
    return { sigma, tau };
}

/** Normalised position of σ2 (= the stress ratio R when σ1 > σ2 > σ3) */
export const sigma2Normalised = (axes: { s1: Axis; s2: Axis; s3: Axis }) =>
    (axes.s2.value - axes.s3.value) / (axes.s1.value - axes.s3.value);

/** Categorical colours: one per result, the same in every figure */
export const RESULT_COLORS = ['#e41a1c', '#377eb8', '#4daf4a', '#984ea3', '#ff7f00', '#a65628', '#f781bf', '#666666'];
export const colorOfResult = (k: number) => RESULT_COLORS[k % RESULT_COLORS.length];

/**
 * Name of a compared result: the label of the block that produced it, otherwise its kind and id
 * (e.g. "Misfit filter (mf-2)"). Giving blocks labels makes comparisons readable.
 */
export function resultLabel(nodes: { id: string; type: string; label?: string }[], blockId: string): string {
    const node = nodes.find(n => n.id === blockId) ?? nodes.find(n => n.id === blockId.split('/').pop());
    if (node?.label) return node.label;
    const kind = (node?.type ?? 'result').replace(/[-.]/g, ' ').replace(/^\w/, c => c.toUpperCase());
    return `${kind} (${blockId})`;
}

// ---- What a comparison shows (chosen by the user, in order) ---------------------------------

export interface CompareItem {
    id: string;
    label: string;
    /** 'all': one for the whole comparison; 'each': one plot per result, in a row */
    scope: 'all' | 'each';
}

/** Every visualization a comparison can show; ids starting with "view." are the views of the palette */
export const COMPARE_ITEMS: CompareItem[] = [
    { id: 'table', label: 'Summary table', scope: 'all' },
    { id: 'angles', label: 'Angles between results (σ1, σ3)', scope: 'all' },
    { id: 'axes', label: 'Principal axes (stereonet)', scope: 'each' },
    { id: 'misfit', label: 'Misfit histogram', scope: 'each' },
    { id: 'mohr', label: 'Mohr diagram (normalised)', scope: 'each' },
    { id: 'andersonian', label: 'Andersonian landscape (R′, SHmax)', scope: 'each' },
    { id: 'view.summary', label: 'Inversion parameters', scope: 'each' },
    { id: 'view.stereonet', label: 'Stereonet of the data', scope: 'each' },
    { id: 'view.sphere', label: 'Sphere', scope: 'each' },
    { id: 'view.rose', label: 'Rose diagram', scope: 'each' },
    { id: 'view.histogram', label: 'Data histogram', scope: 'each' },
    { id: 'view.landscape', label: 'Misfit landscape', scope: 'each' },
    { id: 'view.mcmc-stats', label: 'MCMC statistics', scope: 'each' },
];

export const DEFAULT_COMPARE_ITEMS = ['table', 'angles', 'axes', 'misfit', 'mohr'];

/** The items chosen (stored on the block), known ones only, in their order; the default otherwise */
export function compareItems(stored: unknown): CompareItem[] {
    const ids = Array.isArray(stored) ? stored.filter((x): x is string => typeof x === 'string') : DEFAULT_COMPARE_ITEMS;
    return ids.map(id => COMPARE_ITEMS.find(i => i.id === id)).filter((i): i is CompareItem => !!i);
}

// ---- Settings of each visualization (the ⚙ button of the side panel) -------------------------

export interface CompareSetting {
    key: string;
    label: string;
    kind: 'boolean' | 'number';
    default: boolean | number;
    min?: number;
    max?: number;
    step?: number;
    unit?: string;
}

export type ItemSettings = Record<string, boolean | number>;

const flag = (key: string, label: string, value: boolean): CompareSetting => ({ key, label, kind: 'boolean', default: value });

/** The settings a visualization of a comparison offers (none for the palette's views: they have their own) */
export const COMPARE_SETTINGS: Record<string, CompareSetting[]> = {
    table: [
        flag('data', 'Number of data', true), flag('kept', 'Data kept', true), flag('regime', 'Regime', true),
        flag('shmax', 'SHmax', true), flag('ratio', 'Stress ratio R', true), flag('misfit', 'Mean misfit', true),
        flag('axes', 'σ1, σ2, σ3 trend / plunge', true),
    ],
    angles: [flag('s1', 'σ1 axes', true), flag('s2', 'σ2 axes', false), flag('s3', 'σ3 axes', true)],
    axes: [flag('s1', 'σ1', true), flag('s2', 'σ2', true), flag('s3', 'σ3', true), flag('labels', 'Axis names', false)],
    misfit: [
        flag('fitted', 'Data fitted', true), flag('notFitted', 'Data not fitted (dashed)', true),
        { key: 'binWidth', label: 'Bin width', kind: 'number', default: 5, min: 1, max: 30, step: 1, unit: '°' },
        { key: 'maxAngle', label: 'Maximum misfit (x axis)', kind: 'number', default: 90, min: 10, max: 180, step: 5, unit: '°' },
        flag('mean', 'Mean misfit', true), flag('byType', 'One colour per data type (stacked)', false),
    ],
    andersonian: [
        flag('shared', 'Same colour scale for every result', true), flag('solution', 'Solution of the inversion (●)', true),
        flag('best', 'Least misfit (○)', true),
    ],
    mohr: [
        flag('fitted', 'Data fitted', true), flag('notFitted', 'Data not fitted (dashed)', false),
        flag('numbers', 'Data numbers', false), flag('byType', 'One colour per data type', false),
        { key: 'pointSize', label: 'Point size', kind: 'number', default: 3, min: 1, max: 8, step: 0.5, unit: 'px' },
    ],
};

/** The settings of item `id`, from those stored on the block ({ [id]: { key: value } }), defaults otherwise */
export function compareSettings(stored: unknown, id: string): ItemSettings {
    const own = stored && typeof stored === 'object' ? (stored as Record<string, any>)[id] : undefined;
    const out: ItemSettings = {};
    for (const s of COMPARE_SETTINGS[id] ?? []) {
        const v = own?.[s.key];
        out[s.key] = s.kind === 'boolean'
            ? (typeof v === 'boolean' ? v : s.default)
            : (typeof v === 'number' && Number.isFinite(v) ? Math.min(s.max ?? v, Math.max(s.min ?? v, v)) : s.default);
    }
    return out;
}

// ---- Colour of each inversion (the same on the canvas and in comparisons) ---------------------

type ColoredNode = { id: string; type: string; presentationParams?: Record<string, any> };

/**
 * Colour of an Inversion block: the one stored on it, otherwise the palette colour of its rank among
 * the Inversion blocks. The canvas and comparisons both use it.
 */
export function blockColor(nodes: ColoredNode[], blockId: string): string | undefined {
    const node = nodes.find(n => n.id === blockId) ?? nodes.find(n => n.id === blockId.split('/').pop());
    if (!node || node.type !== 'inversion') return undefined;
    const stored = node.presentationParams?.color;
    if (typeof stored === 'string' && stored) return stored;
    const rank = nodes.filter(n => n.type === 'inversion').findIndex(n => n.id === node.id);
    return RESULT_COLORS[Math.max(0, rank) % RESULT_COLORS.length];
}

/** First palette colour not used by the Inversion blocks already there (for a new one) */
export function freeInversionColor(nodes: ColoredNode[]): string {
    const used = new Set(nodes.filter(n => n.type === 'inversion').map(n => blockColor(nodes, n.id)));
    return RESULT_COLORS.find(c => !used.has(c)) ?? RESULT_COLORS[used.size % RESULT_COLORS.length];
}

/**
 * Colours of compared results: each one's Inversion colour; a result from another block (Misfit
 * filter, Resample…), or a colour already taken in this comparison, gets the next free one.
 */
export function resultColors(nodes: ColoredNode[], blockIds: string[]): string[] {
    const wanted = blockIds.map(id => blockColor(nodes, id));
    const used = new Set<string>();
    const out: (string | undefined)[] = wanted.map(c => (c && !used.has(c) ? (used.add(c), c) : undefined));
    return out.map(c => {
        if (c) return c;
        const free = RESULT_COLORS.find(x => !used.has(x)) ?? RESULT_COLORS[used.size % RESULT_COLORS.length];
        used.add(free);
        return free;
    });
}

// ---- Stress regime (Andersonian, World Stress Map classification) -----------------------------

export interface Regime {
    /** World Stress Map code: NF, NS, SS, TS, TF, or U (undetermined) */
    code: 'NF' | 'NS' | 'SS' | 'TS' | 'TF' | 'U';
    name: string;
    /** The principal axis closest to the vertical, and its angle from the vertical (degrees) */
    vertical: { axis: 'σ1' | 'σ2' | 'σ3'; fromVertical: number };
}

const REGIME_NAMES: Record<Regime['code'], string> = {
    NF: 'normal faulting (extension)',
    NS: 'normal / strike-slip',
    SS: 'strike-slip',
    TS: 'thrust / strike-slip',
    TF: 'thrust faulting (compression)',
    U: 'undetermined',
};

/**
 * Stress regime from the plunges of the principal axes, as in the World Stress Map (Zoback, 1992):
 * Anderson's three regimes (one principal axis vertical) and the transitional ones; U when no
 * axis is close enough to the vertical.
 */
export function stressRegime(axes: { s1: Axis; s2: Axis; s3: Axis }): Regime {
    const p1 = axes.s1.plunge, p2 = axes.s2.plunge, p3 = axes.s3.plunge;
    let code: Regime['code'] = 'U';
    if (p1 >= 52 && p3 <= 35) code = 'NF';
    else if (p1 >= 40 && p1 < 52 && p3 <= 20) code = 'NS';
    else if ((p1 < 40 && p2 >= 45 && p3 <= 20) || (p1 <= 20 && p2 >= 45 && p3 < 40)) code = 'SS';
    else if (p1 <= 20 && p3 >= 40 && p3 < 52) code = 'TS';
    else if (p1 <= 35 && p3 >= 52) code = 'TF';
    const steepest = ([['σ1', p1], ['σ2', p2], ['σ3', p3]] as const).reduce((a, b) => (b[1] > a[1] ? b : a));
    return { code, name: REGIME_NAMES[code], vertical: { axis: steepest[0], fromVertical: 90 - steepest[1] } };
}

/**
 * Azimuth of SHmax, the maximum horizontal compressive stress (degrees from North, clockwise, in
 * [0, 180)): the horizontal direction where the horizontal normal stress is largest, from the full
 * tensor (Lund & Townend, 2007), so it holds in every regime. Undefined (null) when the horizontal
 * stresses are nearly equal (radial stress).
 */
export function shMaxAzimuth(axes: { s1: Axis; s2: Axis; s3: Axis }): number | null {
    const range = axes.s1.value - axes.s3.value;
    if (Math.abs(range) < 1e-12) return null;
    // Normalised tensor, compression positive: Σ λi di diᵀ with λ1 = 1, λ3 = 0
    const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    [axes.s1, axes.s2, axes.s3].forEach(a => {
        const lam = (a.value - axes.s3.value) / range;
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) S[i][j] += lam * a.vector[i] * a.vector[j];
    });
    // σh(θ) for the horizontal direction (sin θ, cos θ, 0): maximal where tan 2θ = 2 S_EN / (S_NN − S_EE)
    const sEE = S[0][0], sNN = S[1][1], sEN = S[0][1];
    if (Math.hypot(sNN - sEE, 2 * sEN) < 1e-6) return null;
    const theta = (0.5 * Math.atan2(2 * sEN, sNN - sEE) * 180) / Math.PI;
    return ((theta % 180) + 180) % 180;
}
