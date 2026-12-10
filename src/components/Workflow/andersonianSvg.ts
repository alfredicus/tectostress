// andersonianSvg.ts
// The Andersonian misfit landscape drawn as SVG (the view, Compare results, reports): misfit as
// colour over R′ (0–3: normal faulting, strike-slip, thrust faulting) and the SHmax azimuth
// (0–180°, from North, clockwise); the least misfit and the inversion's solution marked.

import { AndersonianGrid, andersonianGrid, solutionPosition } from '../../workflow/andersonian';
import { summarizeResult } from '../../workflow/compare';
import { inversionData } from '../../workflow/populations';
import { InversionResultPayload } from '../../workflow/types';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** Low misfit blue, high red (as the misfit landscape) */
function rainbow(t: number): string {
    t = Math.max(0, Math.min(1, t));
    const stops = [[0, 0, 255], [0, 255, 255], [0, 255, 0], [255, 255, 0], [255, 0, 0]];
    const x = t * (stops.length - 1), lo = Math.floor(x), hi = Math.min(lo + 1, stops.length - 1), f = x - lo;
    const c = stops[lo].map((v, i) => Math.round(v + (stops[hi][i] - v) * f));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/** The grid of an inversion result: the data it received, its criterion, its "Data fitted" (computed once per result) */
const grids = new WeakMap<InversionResultPayload, AndersonianGrid | null>();
export function resultGrid(p: InversionResultPayload): AndersonianGrid | null {
    if (grids.has(p)) return grids.get(p)!;
    const grid = computeGrid(p);
    grids.set(p, grid);
    return grid;
}
function computeGrid(p: InversionResultPayload): AndersonianGrid | null {
    const data = inversionData(p).map(e => e.datum).filter(d => d && typeof d.cost === 'function');
    if (!data.length) return null;
    return andersonianGrid(data, p.solution.misfitCriterion ?? 'ANGLE', { keep: p.solution.misfitKeepCount });
}

export interface AndersonianOptions {
    /** Colour scale shared by several plots (otherwise the grid's own) */
    range?: [number, number];
    solution?: boolean;
    best?: boolean;
}

/** The map of one result as SVG */
export function andersonianSvg(p: InversionResultPayload, grid: AndersonianGrid | null = resultGrid(p), opts: AndersonianOptions = {}): string {
    if (!grid) return '<p class="muted">No data to compute the Andersonian landscape.</p>';
    const { solution = true, best = true } = opts;
    const [lo, hi] = opts.range ?? [grid.min, grid.max];
    const W = 430, H = 300, left = 46, top = 22, plotW = 300, plotH = 230;
    const x = (r: number) => left + (r / 3) * plotW;
    const y = (t: number) => top + plotH - (t / 180) * plotH;   // N000° at the bottom, N180° at the top
    const cw = plotW / grid.nR, ch = plotH / grid.nTheta;
    const cells: string[] = [];
    for (let j = 0; j < grid.nTheta; j++) {
        for (let i = 0; i < grid.nR; i++) {
            const v = grid.values[j * grid.nR + i];
            cells.push(`<rect x="${(left + i * cw).toFixed(2)}" y="${(top + plotH - (j + 1) * ch).toFixed(2)}" width="${(cw + 0.4).toFixed(2)}" height="${(ch + 0.4).toFixed(2)}" fill="${rainbow(hi > lo ? (v - lo) / (hi - lo) : 0)}"/>`);
        }
    }
    const frame = `<rect x="${left}" y="${top}" width="${plotW}" height="${plotH}" fill="none" stroke="#111"/>`;
    // Regimes: dashed limits at R′ = 1 and 2, names above
    const limits = [1, 2].map(r => `<line x1="${x(r)}" y1="${top}" x2="${x(r)}" y2="${top + plotH}" stroke="#fff" stroke-width="1.2" stroke-dasharray="4 3"/>`).join('');
    const regimes = [['NF', 0.5, 'normal'], ['SS', 1.5, 'strike-slip'], ['TF', 2.5, 'thrust']]
        .map(([code, r, name]) => `<text x="${x(r as number)}" y="${top - 7}" text-anchor="middle" font-size="10" fill="#374151"><tspan font-weight="600">${code}</tspan> ${name}</text>`).join('');
    const xTicks = [0, 0.5, 1, 1.5, 2, 2.5, 3].map(r =>
        `<line x1="${x(r)}" y1="${top + plotH}" x2="${x(r)}" y2="${top + plotH + 4}" stroke="#111"/><text x="${x(r)}" y="${top + plotH + 15}" text-anchor="middle" font-size="9" fill="#374151">${r}</text>`).join('');
    const yTicks = [0, 45, 90, 135, 180].map(t =>
        `<line x1="${left - 4}" y1="${y(t)}" x2="${left}" y2="${y(t)}" stroke="#111"/><text x="${left - 6}" y="${y(t) + 3}" text-anchor="end" font-size="9" fill="#374151">N${String(t).padStart(3, '0')}°</text>`).join('');
    const labels = `<text x="${left + plotW / 2}" y="${H - 4}" text-anchor="middle" font-size="10" fill="#374151">R′ (regime stress ratio)</text>
<text transform="translate(11 ${top + plotH / 2}) rotate(-90)" text-anchor="middle" font-size="10" fill="#374151">SHmax azimuth (from N, clockwise)</text>`;
    // Least misfit (white ring) and the inversion's solution (black dot; hollow when far from Andersonian)
    const marks: string[] = [];
    if (best) marks.push(`<circle cx="${x(grid.best.rPrime)}" cy="${y(grid.best.theta)}" r="6" fill="none" stroke="#fff" stroke-width="2"><title>Least misfit: R′ ${grid.best.rPrime.toFixed(2)}, SHmax N${grid.best.theta.toFixed(0)}°, ${grid.best.misfit.toFixed(1)}${grid.unit}</title></circle>`);
    let note = '';
    const axes = solution ? summarizeResult(p, '').axes : undefined;
    const pos = axes ? solutionPosition(axes, p.solution.stressRatio) : null;
    if (pos) {
        const far = pos.fromVertical > 20;
        marks.push(`<circle cx="${x(pos.rPrime)}" cy="${y(pos.theta)}" r="4.5" fill="${far ? 'none' : '#111'}" stroke="${far ? '#111' : '#fff'}" stroke-width="1.5"><title>Solution: R′ ${pos.rPrime.toFixed(2)}, SHmax N${pos.theta.toFixed(0)}° (${pos.vertical} ${pos.fromVertical.toFixed(0)}° from vertical)</title></circle>`);
        if (far) note = `<text x="${left}" y="${H + 24}" font-size="9" fill="#b45309">Solution: ${pos.vertical} ${pos.fromVertical.toFixed(0)}° from vertical, the map assumes it vertical</text>`;
    }
    // Colour bar
    const barX = left + plotW + 22, barH = plotH;
    const bar = Array.from({ length: 40 }, (_, k) =>
        `<rect x="${barX}" y="${(top + (k * barH) / 40).toFixed(2)}" width="12" height="${(barH / 40 + 0.4).toFixed(2)}" fill="${rainbow(1 - k / 39)}"/>`).join('');
    const fmt = (v: number) => grid.unit === '°' ? `${v.toFixed(0)}°` : v.toFixed(3);
    const barText = `<text x="${barX + 16}" y="${top + 8}" font-size="9" fill="#374151">${fmt(hi)}</text><text x="${barX + 16}" y="${top + barH}" font-size="9" fill="#374151">${fmt(lo)}</text>
<text transform="translate(${barX + 40} ${top + barH / 2}) rotate(90)" text-anchor="middle" font-size="9" fill="#374151">${grid.unit === '°' ? 'mean angular misfit (ANGLE)' : 'mean misfit (DOT, 0–1)'}</text>`;
    // Legend of the marks shown, each on a patch of map colour so the white ring shows
    const keys: string[] = [];
    if (best) keys.push(`<circle cx="0" cy="0" r="5" fill="none" stroke="#fff" stroke-width="2"/>|least misfit on the map (grid cell)`);
    if (pos) keys.push(`<circle cx="0" cy="0" r="4" fill="${pos.fromVertical > 20 ? 'none' : '#111'}" stroke="${pos.fromVertical > 20 ? '#111' : '#fff'}" stroke-width="1.5"/>|solution of the inversion`);
    let kx = left;
    const legend = keys.map(k => {
        const [mark, text] = k.split('|');
        const out = `<rect x="${kx}" y="${H + 3}" width="14" height="14" rx="2" fill="${rainbow(0.15)}"/><g transform="translate(${kx + 7} ${H + 10})">${mark}</g><text x="${kx + 19}" y="${H + 14}" font-size="9" fill="#374151">${text}</text>`;
        kx += 30 + text.length * 4.6;
        return out;
    }).join('');
    const height = H + (keys.length ? 20 : 0) + (note ? 12 : 0);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}">
<title>${esc(`Andersonian misfit landscape · least misfit ${grid.best.misfit.toFixed(1)}${grid.unit} at R′ ${grid.best.rPrime.toFixed(2)}, SHmax N${grid.best.theta.toFixed(0)}°`)}</title>
<g shape-rendering="crispEdges">${cells.join('')}</g>${limits}${frame}${regimes}${xTicks}${yTicks}${labels}${marks.join('')}${bar}${barText}${legend}${note}</svg>`;
}
