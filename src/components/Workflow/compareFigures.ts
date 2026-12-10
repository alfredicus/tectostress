// compareFigures.ts
// The Compare results view (§14.6) as plain HTML and SVG, the same in the Workflow tab and in a
// custom report. The items shown are chosen by the user; an item "for each result" is a row with
// one plot per result (never mixed), all plots of a row on the same scale.

import { InversionResultPayload } from '../../workflow';
import {
    CompareItem, compareSettings, histogram, ItemSettings, MisfitEntry, shMaxAzimuth, stressRegime, mohrPoint, pairwiseAngles, ResultSummary, sigma2Normalised,
} from '../../workflow/compare';
import { isLeftOut } from '../../workflow/populations';
import { normalFromRow } from '../Sphere/SphereComponent';
import { andersonianSvg, resultGrid } from './andersonianSvg';
import { groupOf, TYPE_COLORS, typeColor, typeLabel } from '../Mohr/dataTypeColors';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const fmt = (v: number | undefined, digits = 1) => v === undefined || !Number.isFinite(v) ? '—' : v.toFixed(digits);
const rad = (d: number) => (d * Math.PI) / 180;

export const swatch = (color: string) =>
    `<span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${color};margin-right:4px"></span>`;

/** σ1 circle, σ2 square, σ3 triangle */
function marker(kind: 1 | 2 | 3, x: number, y: number, color: string): string {
    const s = 6;
    if (kind === 1) return `<circle cx="${x}" cy="${y}" r="${s}" fill="${color}" stroke="#111" stroke-width="0.8"/>`;
    if (kind === 2) return `<rect x="${x - s}" y="${y - s}" width="${2 * s}" height="${2 * s}" fill="${color}" stroke="#111" stroke-width="0.8"/>`;
    return `<polygon points="${x},${y - s - 1} ${x - s},${y + s - 1} ${x + s},${y + s - 1}" fill="${color}" stroke="#111" stroke-width="0.8"/>`;
}

/** Principal axes of one result on a Schmidt net (equal area, lower hemisphere) */
export function axesStereonetSvg(result: ResultSummary, color: string, set: ItemSettings = compareSettings(undefined, 'axes')): string {
    const R = 110, c = 130, size = 260;
    const project = (trend: number, plunge: number) => {
        const r = R * Math.SQRT2 * Math.sin(rad(90 - plunge) / 2);
        return [c + r * Math.sin(rad(trend)), c - r * Math.cos(rad(trend))];
    };
    const ticks = ['N', 'E', 'S', 'W'].map((t, i) => {
        const [x, y] = [c + (R + 11) * Math.sin(rad(90 * i)), c - (R + 11) * Math.cos(rad(90 * i))];
        return `<text x="${x}" y="${y + 4}" text-anchor="middle" font-size="11" fill="#374151">${t}</text>`;
    }).join('');
    const points = result.axes ? ([1, 2, 3] as const).filter(i => set[`s${i}`]).map(i => {
        const a = i === 1 ? result.axes!.s1 : i === 2 ? result.axes!.s2 : result.axes!.s3;
        const [x, y] = project(a.trend, a.plunge);
        const name = set.labels ? `<text x="${x + 9}" y="${y - 6}" font-size="11" fill="#111">σ${i}</text>` : '';
        return marker(i, x, y, color) + name;
    }).join('') : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
<circle cx="${c}" cy="${c}" r="${R}" fill="white" stroke="#111" stroke-width="1.2"/>
<line x1="${c - 5}" y1="${c}" x2="${c + 5}" y2="${c}" stroke="#9ca3af"/><line x1="${c}" y1="${c - 5}" x2="${c}" y2="${c + 5}" stroke="#9ca3af"/>
${ticks}${points}</svg>`;
}

/** Scale shared by the misfit histograms of a row: same bins, same axes */
export interface HistogramScale { width: number; maxAngle: number; top: number }

/** The data a histogram shows: fitted, not fitted (rejected), or both */
const shownEntries = (r: ResultSummary, set: ItemSettings): MisfitEntry[] =>
    r.entries.filter(e => e.out ? set.notFitted : set.fitted);

export function sharedHistogramScale(results: ResultSummary[], set: ItemSettings = compareSettings(undefined, 'misfit')): HistogramScale {
    const width = Number(set.binWidth) || 5;
    const shown = results.map(r => shownEntries(r, set).map(e => e.misfit));
    // x axis up to the maximum chosen (90° by default), a whole number of bins; larger misfits in the last bin
    const maxAngle = Math.ceil((Number(set.maxAngle) || 90) / width) * width;
    const top = Math.max(1, ...shown.flatMap(m => histogram(m, width, maxAngle)));
    return { width, maxAngle, top };
}

/**
 * Misfit histogram of one result, on the shared scale: the data fitted in solid bins, the data not
 * fitted (rejected by a Misfit filter, left out by "Data fitted") in dashed bins on top of them;
 * optionally stacked by data type, one colour each. Hovering a bin lists its data (numbers).
 */
export function misfitHistogramSvg(result: ResultSummary, color: string, scale: HistogramScale,
    set: ItemSettings = compareSettings(undefined, 'misfit')): string {
    const { width, maxAngle, top } = scale;
    const nBins = Math.max(1, Math.ceil(maxAngle / width));
    const binOf = (v: number) => Math.min(nBins - 1, Math.floor(v / width));
    const shown = shownEntries(result, set).filter(e => e.misfit >= 0);
    const W = 300, H = 190, left = 34, bottom = 30, plotW = W - left - 10, plotH = H - bottom - 10;
    const x = (angle: number) => left + (angle / maxAngle) * plotW;
    const y = (n: number) => 10 + plotH - (n / top) * plotH;
    // Data types (by colour) in order of appearance; a single group without the option
    const withGroup = shown.map(e => ({ ...e, group: set.byType ? groupOf(e.type) : '' }));
    const groups = Array.from(new Set(withGroup.map(e => e.group)));
    const others = groups.filter(g => !TYPE_COLORS[g]);
    const colorOf = (g: string) => set.byType ? typeColor(g, others) : color;
    const bars = Array.from({ length: nBins }, (_, i) => {
        const inBin = withGroup.filter(e => binOf(e.misfit) === i);
        if (!inBin.length) return '';
        const bx = x(i * width) + 0.5, w = x(width) - x(0) - 1;
        let base = 0;
        const segment = (n: number, c: string, out: boolean) => {
            const r = out
                ? `<rect x="${bx}" y="${y(base + n)}" width="${w}" height="${y(base) - y(base + n)}" fill="${c}" fill-opacity="0.12" stroke="${c}" stroke-width="1.5" stroke-dasharray="5 3"/>`
                : `<rect x="${bx}" y="${y(base + n)}" width="${w}" height="${y(base) - y(base + n)}" fill="${c}" fill-opacity="0.75" stroke="#111" stroke-width="0.4"/>`;
            base += n;
            return r;
        };
        // Fitted (solid) at the bottom, by type, then the data not fitted (dashed) on top
        const parts = [false, true].flatMap(out => groups.map(g => {
            const n = inBin.filter(e => e.out === out && e.group === g).length;
            return n ? segment(n, colorOf(g), out) : '';
        })).join('');
        // Tooltip over the whole column: the data of the bin, by population (and type)
        const list = (out: boolean) => {
            const these = inBin.filter(e => e.out === out);
            if (!these.length) return '';
            const ids = (es: typeof these) => es.map(e => e.id).join(', ');
            const body = set.byType
                ? groups.map(g => { const es = these.filter(e => e.group === g); return es.length ? `${typeLabel(g)}: ${ids(es)}` : ''; }).filter(Boolean).join('; ')
                : ids(these);
            return `\n${out ? 'Not fitted' : 'Fitted'}: ${body}`;
        };
        const beyond = i === nBins - 1 && inBin.some(e => e.misfit >= maxAngle);
        const title = `${i * width}–${(i + 1) * width}°${beyond ? ' and more' : ''} · ${inBin.length} data${list(false)}${list(true)}`;
        const hover = `<rect x="${x(i * width)}" y="10" width="${x(width) - x(0)}" height="${plotH}" fill="transparent" pointer-events="all"><title>${esc(title)}</title></rect>`;
        return parts + hover;
    }).join('');
    const nOut = shown.filter(e => e.out).length;
    const rejectedNote = nOut ? ` · dashed: ${nOut} not fitted` : '';
    const mean = set.mean ? ` · mean ${fmt(result.misfitMean)}°` : '';
    const legend = set.byType ? groups.map((g, k) =>
        `<rect x="${W - 100}" y="${8 + 12 * k}" width="8" height="8" fill="${colorOf(g)}"/><text x="${W - 88}" y="${15 + 12 * k}" font-size="10" fill="#374151">${esc(typeLabel(g))}</text>`).join('') : '';
    const tick = maxAngle <= 90 ? 10 : maxAngle <= 120 ? 20 : 30;
    const xTicks = Array.from({ length: Math.floor(maxAngle / tick) + 1 }, (_, i) => i * tick)
        .map(a => `<text x="${x(a)}" y="${H - bottom + 13}" text-anchor="middle" font-size="9" fill="#374151">${a}</text>`).join('');
    const yTicks = [0, Math.round(top / 2), top]
        .map(n => `<text x="${left - 5}" y="${y(n) + 3}" text-anchor="end" font-size="9" fill="#374151">${n}</text>`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<line x1="${left}" y1="${y(0)}" x2="${W - 10}" y2="${y(0)}" stroke="#111"/><line x1="${left}" y1="10" x2="${left}" y2="${y(0)}" stroke="#111"/>
${bars}${legend}${xTicks}${yTicks}
<text x="${left + plotW / 2}" y="${H - 3}" text-anchor="middle" font-size="10" fill="#374151">Angular misfit (°)${mean}${rejectedNote}</text></svg>`;
}

/** Normalised Mohr diagram of one result (σ1 = 1, σ3 = 0): the same scale for every result */
export function mohrSvg(result: ResultSummary, payload: InversionResultPayload, color: string,
    set: ItemSettings = compareSettings(undefined, 'mohr')): string {
    const W = 300, H = 170, left = 15, base = H - 20, scale = W - 2 * left;
    const X = (s: number) => left + s * scale;
    const Y = (t: number) => base - t * scale;
    const arc = (a: number, b: number) => {
        const r = ((b - a) / 2) * scale;
        return `<path d="M${X(a)},${base} A${r},${r} 0 0 1 ${X(b)},${base}" fill="none" stroke="#111" stroke-width="1"/>`;
    };
    if (!result.axes) return '<p>No principal axes in this result.</p>';
    const s2 = sigma2Normalised(result.axes);
    // Data left out (rejected by a Misfit filter, not fitted) hollow and dashed, drawn first, under the others
    const points = payload.files.flatMap(f => ((f.content as any[]) ?? []))
        .map((row, i) => {
            const n = normalFromRow(row);
            return n ? { ...mohrPoint(result.axes!, n), out: isLeftOut(row), id: row.id ?? i + 1, group: groupOf(row.type) } : null;
        })
        .filter((p): p is { sigma: number; tau: number; out: boolean; id: any; group: string } => !!p)
        .filter(p => p.out ? set.notFitted : set.fitted)
        .sort((a, b) => Number(b.out) - Number(a.out));
    const nOut = points.filter(p => p.out).length;
    const r = Number(set.pointSize) || 3;
    // One colour per data type (option), otherwise the inversion's colour; the types shown in a legend
    const groups = Array.from(new Set(points.map(p => p.group)));
    const others = groups.filter(g => !TYPE_COLORS[g]);
    const colorOf = (p: { group: string }) => set.byType ? typeColor(p.group, others) : color;
    const legend = set.byType ? groups.map((g, k) =>
        `<circle cx="${left + 4}" cy="${12 + 12 * k}" r="3.5" fill="${typeColor(g, others)}"/><text x="${left + 11}" y="${15 + 12 * k}" font-size="10" fill="#374151">${esc(typeLabel(g))}</text>`).join('') : '';
    const circles = points.map(p => (p.out
        ? `<circle cx="${X(p.sigma)}" cy="${Y(p.tau)}" r="${r}" fill="#fff" fill-opacity="0.6" stroke="${colorOf(p)}" stroke-width="1" stroke-dasharray="2,1.2"/>`
        : `<circle cx="${X(p.sigma)}" cy="${Y(p.tau)}" r="${r}" fill="${colorOf(p)}" fill-opacity="0.8" stroke="#111" stroke-width="0.4"/>`)
        + (set.numbers ? `<text x="${X(p.sigma) + r + 1}" y="${Y(p.tau) - r}" font-size="8" fill="#374151">${esc(p.id)}</text>` : '')).join('');
    const note = nOut ? `<text x="${W - left}" y="12" text-anchor="end" font-size="10" fill="#374151">dashed: ${nOut} not fitted</text>` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<line x1="${left}" y1="${base}" x2="${W - left}" y2="${base}" stroke="#111"/>
${arc(0, 1)}${arc(0, s2)}${arc(s2, 1)}${circles}${legend}${note}
<text x="${X(0)}" y="${H - 5}" text-anchor="middle" font-size="10">σ3</text><text x="${X(s2)}" y="${H - 5}" text-anchor="middle" font-size="10">σ2</text><text x="${X(1)}" y="${H - 5}" text-anchor="middle" font-size="10">σ1</text></svg>`;
}

/** "20 / 40 (50 %)": the data kept out of all */
export const keptText = (r: ResultSummary) =>
    `${r.nKept} / ${r.nData}${r.nData ? ` (${Math.round((100 * r.nKept) / r.nData)} %)` : ''}`;

/** "TF · thrust faulting (compression) · σ3 3° from vertical" */
export function regimeText(r: ResultSummary): string {
    if (!r.axes) return '—';
    const g = stressRegime(r.axes);
    return `<b>${g.code}</b> · ${esc(g.name)} <span style="color:#6b7280">· ${g.vertical.axis} ${fmt(g.vertical.fromVertical, 0)}° from vertical</span>`;
}

/** "N045°": azimuth of SHmax from North, clockwise */
export function shMaxText(r: ResultSummary): string {
    const az = r.axes ? shMaxAzimuth(r.axes) : null;
    return az === null ? '—' : `N${String(Math.round(az) % 180).padStart(3, '0')}°`;
}

/** Summary table: one row per result */
export function summaryTableHtml(results: ResultSummary[], set: ItemSettings = compareSettings(undefined, 'table')): string {
    const axis = (r: ResultSummary, key: 's1' | 's2' | 's3') => r.axes ? `${fmt(r.axes[key].trend, 0)}° / ${fmt(r.axes[key].plunge, 0)}°` : '—';
    // Columns shown, each with its header and its cell
    const columns: { on: boolean; th: string; td: (r: ResultSummary) => string }[] = [
        { on: !!set.data, th: '<th>Data</th>', td: (r: ResultSummary) => String(r.nData) },
        { on: !!set.kept, th: '<th title="Neither rejected by a Misfit filter nor left out by “Data fitted”">Kept</th>', td: keptText },
        { on: !!set.regime, th: '<th title="World Stress Map classification (Zoback, 1992) from the plunges of σ1, σ2, σ3: NF normal, NS normal/strike-slip, SS strike-slip, TS thrust/strike-slip, TF thrust, U undetermined">Regime</th>', td: regimeText },
        { on: !!set.shmax, th: '<th title="Azimuth of the maximum horizontal compressive stress, from North, clockwise (0–180°); — when the horizontal stresses are nearly equal">SHmax</th>', td: shMaxText },
        { on: !!set.ratio, th: '<th>R</th>', td: (r: ResultSummary) => fmt(r.stressRatio, 2) },
        { on: !!set.misfit, th: '<th>Mean misfit</th>', td: (r: ResultSummary) => `${fmt(r.misfitMean)}°` },
        ...(['s1', 's2', 's3'] as const).map(key => ({ on: !!set.axes, th: `<th>σ${key[1]} trend/plunge</th>`, td: (r: ResultSummary) => axis(r, key) })),
    ].filter(c => c.on);
    const rows = results.map(r => `<tr><td>${swatch(r.color)}${esc(r.label)}</td>${columns.map(c => `<td>${c.td(r)}</td>`).join('')}</tr>`).join('');
    return `<table class="compare"><thead><tr><th>Result</th>${columns.map(c => c.th).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
}

/** Angles between the σ1 axes and between the σ3 axes, every pair */
export function anglesTableHtml(results: ResultSummary[], set: ItemSettings = compareSettings(undefined, 'angles')): string {
    const pairs = pairwiseAngles(results);
    if (!pairs.length) return '<p class="muted">Angles between results: connect at least two results.</p>';
    const axes = (['sigma1', 'sigma2', 'sigma3'] as const).filter(a => set[`s${a.slice(-1)}`]);
    return `<table class="compare"><thead><tr><th>Between</th>${axes.map(a => `<th>σ${a.slice(-1)} axes</th>`).join('')}</tr></thead><tbody>${
        pairs.map(p => `<tr><td>${swatch(results[p.a].color)}${esc(results[p.a].label)} — ${swatch(results[p.b].color)}${esc(results[p.b].label)}</td>${axes.map(a => `<td>${fmt(p[a])}°</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

/** A table of the whole comparison (summary, angles), with its settings */
export const tableHtml = (id: string, results: ResultSummary[], stored?: unknown) =>
    id === 'table' ? summaryTableHtml(results, compareSettings(stored, 'table')) : anglesTableHtml(results, compareSettings(stored, 'angles'));

/** The plot of an item computed here (axes, misfit, Mohr) for one result; null for the palette's views */
export function ownPlot(item: string, results: ResultSummary[], k: number, payload: InversionResultPayload, stored?: unknown,
    /** Every result of the row (shared scales) */
    rowPayloads?: InversionResultPayload[]): string | null {
    const result = results[k];
    const set = compareSettings(stored, item);
    switch (item) {
        case 'axes': return axesStereonetSvg(result, result.color, set);
        case 'misfit': return misfitHistogramSvg(result, result.color, sharedHistogramScale(results, set), set);
        case 'mohr': return mohrSvg(result, payload, result.color, set);
        case 'andersonian': {
            const grid = resultGrid(payload);
            // A shared scale: from every result of the row with the same misfit criterion (ANGLE in
            // degrees and DOT in 0–1 cannot share one: the DOT maps would be all blue)
            const range = set.shared && rowPayloads && grid
                ? rowPayloads.map(resultGrid).filter((g): g is NonNullable<typeof g> => !!g && g.unit === grid.unit)
                    .reduce<[number, number]>((r, g) => [Math.min(r[0], g.min), Math.max(r[1], g.max)], [Infinity, -Infinity])
                : undefined;
            return andersonianSvg(payload, grid, { range: range && Number.isFinite(range[0]) ? range : undefined, solution: !!set.solution, best: !!set.best });
        }
    }
    return null;
}

/** Caption of a row's cell: which result it is */
export const cellCaption = (result: ResultSummary, k: number) =>
    `${swatch(result.color)}${esc(result.label)} <span style="color:#6b7280">· ${result.nKept} / ${result.nData} kept</span>`;

/**
 * The whole comparison as HTML (reports). `viewCells[item][k]`: the palette views (stereonet of the
 * data, sphere…) already drawn for each result.
 */
export function compareHtml(
    payloads: InversionResultPayload[], results: ResultSummary[], items: CompareItem[],
    viewCells: Record<string, (string | null)[]> = {},
    /** Settings of each visualization, as stored on the block */
    settings?: unknown,
): string {
    if (payloads.length === 0) return '<p>Connect inversion results to compare.</p>';
    const parts = items.map(item => {
        if (item.scope === 'all') return tableHtml(item.id, results, settings);
        const cells = results.map((r, k) => {
            const plot = ownPlot(item.id, results, k, payloads[k], settings, payloads) ?? viewCells[item.id]?.[k] ?? '<p class="muted">Not available.</p>';
            return `<figure class="compare-cell">${plot}<figcaption>${cellCaption(r, k)}</figcaption></figure>`;
        }).join('');
        return `<div class="compare-row"><div class="compare-row-title">${esc(item.label)}</div><div class="compare-cells">${cells}</div></div>`;
    });
    return `<div class="compare-view">${parts.join('\n')}</div>`;
}

/** Styles of the comparison (Workflow tab and reports) */
export const COMPARE_STYLE = `
.compare-view table.compare { border-collapse: collapse; font-size: 12px; margin: 4px 0 12px; }
.compare-view table.compare th, .compare-view table.compare td { border: 1px solid #e5e7eb; padding: 3px 8px; text-align: left; }
.compare-view table.compare th { background: #f9fafb; }
.compare-view .compare-row { margin: 6px 0 14px; }
.compare-view .compare-row-title { font-weight: 600; font-size: 13px; color: #1f2937; margin-bottom: 4px; }
.compare-view .compare-cells { display: flex; gap: 16px; align-items: flex-start; overflow-x: auto; }
.compare-view .compare-cell { margin: 0; flex: 0 0 auto; }
.compare-view .compare-cell figcaption { font-size: 11px; color: #4b5563; text-align: center; margin-top: 2px; }
.compare-view .compare-cell img, .compare-view .compare-cell svg { max-width: 100%; height: auto; }
.compare-view .muted { font-size: 11px; color: #6b7280; }`;
