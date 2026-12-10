// reportHtml.tsx
// Turns a report document (§11.2) into a standalone HTML page. Figures are drawn by the app's own
// components, rendered off-screen, and embedded as SVG, so they match what the views show.

import React from 'react';
import { createRoot } from 'react-dom/client';
import StereonetComponent from '../Stereonet/StereonetComponent';
import MisfitHistogramComponent from '../Histo/MisfitHistogramComponent';
import { DataPayload, InversionResultPayload, Provenance, ReportDocument, ReportItem, ReportSection } from '../../workflow';
import { createDefaultRegistry } from '../../workflow/blocks';
import { ViewRenderer } from './WorkflowViews';
import { compareHtml, COMPARE_STYLE } from './compareFigures';
import { andersonianSvg } from './andersonianSvg';
import { compareItems, summarizeResult } from '../../workflow/compare';
import { ShowPopulation } from '../../workflow/populations';
import { countRows } from '../../workflow/blocks/datasetUtils';

const esc = (v: unknown) => String(v ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Render a component off-screen and return the SVG it draws (the largest one, so toolbar icons
 * are ignored). The components draw with d3 in effects, hence the short wait.
 */
async function captureSvg(element: React.ReactElement, selector = 'svg'): Promise<string | null> {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-10000px;top:0;width:720px;height:720px;overflow:hidden;';
    document.body.appendChild(host);
    const root = createRoot(host);
    try {
        root.render(element);
        await wait(600);
        const svgs = Array.from(host.querySelectorAll<SVGSVGElement>(selector));
        const area = (s: SVGSVGElement) => (Number(s.getAttribute('width')) || s.clientWidth) * (Number(s.getAttribute('height')) || s.clientHeight);
        const svg = svgs.sort((a, b) => area(b) - area(a))[0];
        if (!svg) return null;
        const copy = svg.cloneNode(true) as SVGSVGElement;
        copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        return new XMLSerializer().serializeToString(copy);
    } finally {
        root.unmount();
        host.remove();
    }
}

/** Trend and plunge (degrees) of an axis given as [east, north, up], on the lower hemisphere */
export function trendPlunge(v: number[]): { trend: number; plunge: number } {
    let [x, y, z] = v;
    const n = Math.hypot(x, y, z) || 1;
    [x, y, z] = [x / n, y / n, z / n];
    if (z > 0) [x, y, z] = [-x, -y, -z];
    return {
        trend: ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360,
        plunge: (Math.asin(-z) * 180) / Math.PI,
    };
}

const fmt = (v: number, digits = 1) => Number.isFinite(v) ? v.toFixed(digits) : '—';

function inversionSummary(p: InversionResultPayload): string {
    const s = p.solution;
    const misfit = s.misfitCriterion === 'DOT' ? fmt(s.misfit, 4) : `${fmt(s.misfit * 180)}°`;
    const axes = s.analysis?.principalStresses;
    const solved = (s as any).visualizationData?.processedDataCount as number | undefined;
    const shown = countRows(p.files);
    const axisRows = axes ? (['sigma1', 'sigma2', 'sigma3'] as const).map((k, i) => {
        const tp = trendPlunge(axes[k].direction);
        return `<tr><td>σ${i + 1}</td><td>${fmt(tp.trend)}°</td><td>${fmt(tp.plunge)}°</td><td>${fmt(axes[k].value, 3)}</td></tr>`;
    }).join('') : '';
    return `
<div class="metrics">
  <div><span>Stress ratio</span><b>${fmt(s.stressRatio, 3)}</b></div>
  <div><span>Fit</span><b>${fmt((1 - s.misfit) * 100)}%</b></div>
  <div><span>Misfit</span><b>${misfit}</b></div>
  <div><span>Data</span><b>${shown}</b></div>
</div>
${solved !== undefined && solved !== shown ? `<p class="muted">These ${shown} data are a subset: the solution above was computed from ${solved} data.</p>` : ''}
<p class="muted">Method: ${esc(p.method)} · ${esc(Object.entries(p.methodParams).map(([k, v]) => `${k} = ${v}`).join(', '))}</p>
${axisRows ? `<table class="axes"><thead><tr><th>Axis</th><th>Trend</th><th>Plunge</th><th>Value</th></tr></thead><tbody>${axisRows}</tbody></table>` : ''}`;
}

const HIDDEN_COLUMN = (key: string) =>
    key.startsWith('_') || key.startsWith('predicted_') || key === 'misfit_category' || /[A-Z]/.test(key);

function dataTable(payload: DataPayload, maxRows = 500): string {
    const rows = payload.files.flatMap(f => (f.content as any[]) ?? []);
    if (!rows.length) return '<p class="muted">No data.</p>';
    const columns: string[] = [];
    rows.forEach(r => Object.keys(r).forEach(k => { if (!HIDDEN_COLUMN(k) && !columns.includes(k)) columns.push(k); }));
    const cell = (v: unknown) => typeof v === 'number' ? (Number.isInteger(v) ? String(v) : v.toFixed(2)) : esc(v);
    const body = rows.slice(0, maxRows)
        .map(r => `<tr>${columns.map(c => `<td>${cell(r[c])}</td>`).join('')}</tr>`).join('');
    return `<div class="table-wrap"><table class="data"><thead><tr>${columns.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>` +
        (rows.length > maxRows ? `<p class="muted">First ${maxRows} of ${rows.length} rows.</p>` : '');
}

function provenanceTable(lineage: Provenance[], labelOf: (blockId: string) => string): string {
    const params = (p: Provenance) => esc(JSON.stringify(p.scientificParams, (k, v) =>
        k === 'files' && Array.isArray(v) ? v.map((f: any) => f.name) : v));
    const rows = lineage.map((p, i) => `
<tr>
  <td>${i + 1}</td>
  <td><b>${esc(labelOf(p.blockId))}</b><br><span class="muted">${esc(p.blockType)} v${p.blockVersion}</span></td>
  <td>${p.sourceFiles ? `Files: ${esc(p.sourceFiles.map(f => `${f.name} (${f.rowCount} rows, #${f.contentHash.slice(0, 8)})`).join(', '))}<br>` : ''}<code>${params(p)}</code></td>
  <td>${esc(new Date(p.startedAt).toLocaleString())}<br><span class="muted">${p.durationMs} ms · #${p.id.slice(0, 8)}</span></td>
</tr>`).join('');
    return `<table class="provenance"><thead><tr><th>#</th><th>Step</th><th>Parameters</th><th>Run</th></tr></thead><tbody>${rows}</tbody></table>`;
}

async function itemHtml(item: ReportItem, doc: ReportDocument, labelOf: (id: string) => string): Promise<string> {
    const p = item.payload;
    const parts: string[] = [];
    parts.push(`<h3>${esc(labelOf(item.nodeId))}${item.iteration !== undefined ? ` — iteration ${item.iteration}` : ''} <span class="muted">— ${p.type === 'InversionResult' ? 'inversion result' : 'dataset'}, ${countRows(p.files)} rows</span></h3>`);
    if (item.iterationParams?.length) {
        parts.push(`<p>Parameters of this iteration: ${item.iterationParams.map(v =>
            `<b>${esc(v.label ?? v.key)}</b> (${esc(v.blockName ?? v.node)}) = ${esc(v.value)}${esc(v.unit ?? '')}`).join(', ')}.</p>`);
    }
    if (item.outdated) parts.push('<p class="warning">From an earlier run: may not match the current workflow.</p>');
    if (item.note) parts.push(`<p>${esc(item.note)}</p>`);

    const figures: string[] = [];
    if (p.type === 'InversionResult') {
        parts.push(inversionSummary(p));
        const rows = p.files.flatMap(f => (f.content as any[]) ?? []);
        const misfits = rows.filter(r => typeof r.misfit_angle === 'number')
            .map(r => ({ category: r.misfit_category ?? 'Other', angle: r.misfit_angle as number }));
        if (misfits.length) {
            const svg = await captureSvg(<MisfitHistogramComponent misfits={misfits} totalData={rows.length} />);
            if (svg) figures.push(`<figure>${svg}<figcaption>Angular misfit</figcaption></figure>`);
        }
    }
    if (countRows(p.files) > 0) {
        const svg = await captureSvg(<StereonetComponent files={p.files} width={560} height={560} autoEnable={true} />,
            '[id^="stereonet-"] svg');
        if (svg) figures.unshift(`<figure>${svg}<figcaption>Stereonet${p.type === 'InversionResult' ? ' (predictions dashed, σ1 σ2 σ3 as stars)' : ''}</figcaption></figure>`);
    }
    if (figures.length) parts.push(`<div class="figures">${figures.join('')}</div>`);

    if (doc.includeTables) parts.push(`<details open><summary>Data</summary>${dataTable(p)}</details>`);
    if (doc.includeProvenance) parts.push(`<details open><summary>Provenance</summary>${provenanceTable(item.lineage, labelOf)}</details>`);
    return `<section class="item">${parts.join('\n')}</section>`;
}

const STYLE = `
body { font-family: -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #1f2937; margin: 2rem auto; max-width: 960px; padding: 0 1rem; line-height: 1.45; }
h1 { margin-bottom: .2rem; } h2 { border-bottom: 2px solid #e5e7eb; padding-bottom: .2rem; margin-top: 2rem; }
h3 { margin-bottom: .4rem; }
.muted { color: #6b7280; font-weight: normal; font-size: .9em; }
.warning { background: #fef3c7; color: #92400e; padding: .5rem .75rem; border-radius: 6px; }
.metrics { display: flex; flex-wrap: wrap; gap: .75rem; margin: .5rem 0; }
.metrics div { background: #f3f4f6; border-radius: 6px; padding: .4rem .8rem; min-width: 7rem; }
.metrics span { display: block; font-size: .8em; color: #6b7280; } .metrics b { font-size: 1.3em; }
table { border-collapse: collapse; font-size: .85em; margin: .5rem 0; }
th, td { border: 1px solid #e5e7eb; padding: .25rem .5rem; text-align: left; vertical-align: top; }
th { background: #f9fafb; }
.table-wrap { overflow-x: auto; }
.figures { display: flex; flex-wrap: wrap; gap: 1rem; align-items: flex-start; }
figure { margin: 0; } figure svg { max-width: 100%; height: auto; } figcaption { font-size: .85em; color: #6b7280; text-align: center; }
code { font-size: .85em; word-break: break-all; }
summary { cursor: pointer; font-weight: 600; margin: .5rem 0; }
.item { page-break-inside: avoid; margin-bottom: 1.5rem; }
.intro { font-size: 1.05em; }
${COMPARE_STYLE}
.figure { margin: .5rem 0; } .figure img, .figure svg { max-width: 100%; height: auto; }
@media print { body { margin: 0; } details > summary { list-style: none; } .item { page-break-inside: auto; } }
`;

/**
 * Any view drawn off-screen as the Workflow tab draws it, made static: controls removed, each
 * canvas (the 3-D sphere) replaced by a picture of it.
 */
async function captureView(viewType: string, payload: DataPayload, show: string, drawingsOnly: boolean): Promise<string | null> {
    // The misfit landscape is computed on the spot: give it time
    const waitMs = viewType === 'view.landscape' ? 6000 : 1500;
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-10000px;top:0;width:900px;overflow:hidden;';
    document.body.appendChild(host);
    const root = createRoot(host);
    try {
        root.render(<ViewRenderer viewType={viewType} payload={payload} registry={createDefaultRegistry()} show={show as ShowPopulation} auto />);
        await wait(waitMs);
        const copy = host.cloneNode(true) as HTMLElement;
        const originals = Array.from(host.querySelectorAll('canvas'));
        Array.from(copy.querySelectorAll('canvas')).forEach((canvas, i) => {
            try {
                const img = document.createElement('img');
                img.src = originals[i].toDataURL('image/png');
                img.style.maxWidth = '100%';
                canvas.replaceWith(img);
            } catch { canvas.remove(); }
        });
        copy.querySelectorAll('button, input, select, textarea, [role="button"], details').forEach(e => e.remove());
        copy.querySelectorAll('svg').forEach(s => s.setAttribute('xmlns', 'http://www.w3.org/2000/svg'));
        // Drawing views (sphere, Mohr diagram…): the pictures only, not their settings panels
        // (interface icons, class "lucide", are left out)
        const drawings = (el: Element): string[] => {
            const tag = el.tagName.toLowerCase();
            if (tag === 'img') return [el.outerHTML];
            if (tag === 'svg') return el.classList.contains('lucide') ? [] : [el.outerHTML];
            return Array.from(el.children).flatMap(drawings);
        };
        const html = (drawingsOnly ? drawings(copy).join('') : copy.innerHTML).trim();
        return html || null;
    } finally {
        root.unmount();
        host.remove();
    }
}

/** Views shown in a report by their drawings only (their panels are interactive settings) */
const DRAWING_VIEWS = ['view.sphere', 'view.mohr', 'view.rose', 'view.histogram', 'view.landscape'];

/** One view drawn for a report, as HTML (tables, SVG, or a picture of the 3-D sphere) */
async function viewFigure(viewType: string, p: DataPayload, show: string): Promise<string | null> {
    if (viewType === 'view.summary' && p.type === 'InversionResult') return inversionSummary(p);
    if (viewType === 'view.andersonian' && p.type === 'InversionResult') return andersonianSvg(p);
    if (viewType === 'view.stereonet') {
        return captureSvg(<StereonetComponent files={p.files} width={560} height={560} autoEnable={true} />, '[id^="stereonet-"] svg');
    }
    if (viewType === 'view.misfit-histogram') {
        const rows = p.files.flatMap(f => (f.content as any[]) ?? []);
        const misfits = rows.filter(r => typeof r.misfit_angle === 'number')
            .map(r => ({ category: r.misfit_category ?? 'Other', angle: r.misfit_angle as number }));
        return misfits.length ? captureSvg(<MisfitHistogramComponent misfits={misfits} totalData={rows.length} />) : null;
    }
    return captureView(viewType, p, show, DRAWING_VIEWS.includes(viewType));
}

/** One section of a custom report (§18): title, note, the figure, provenance */
async function sectionHtml(section: ReportSection, doc: ReportDocument, labelOf: (id: string) => string): Promise<string> {
    const p = section.source;
    const parts: string[] = [`<h2>${esc(section.title)}</h2>`];
    if (section.note) parts.push(`<p>${esc(section.note)}</p>`);
    let figure: string | null = null;
    if (section.viewType === 'view.compare') {
        const payloads = (section.sources ?? [p]).filter((x): x is InversionResultPayload => x.type === 'InversionResult');
        const results = payloads.map((x, k) => summarizeResult(x, section.sourceLabels?.[k] ?? `Result ${k + 1}`, section.sourceColors?.[k]));
        const items = compareItems(section.items);
        // The palette's views, drawn for each result as in their own sections
        const viewCells: Record<string, (string | null)[]> = {};
        for (const item of items.filter(i => i.id.startsWith('view.'))) {
            viewCells[item.id] = [];
            for (const x of payloads) viewCells[item.id].push(await viewFigure(item.id, x, 'both'));
        }
        figure = compareHtml(payloads, results, items, viewCells, section.itemSettings);
    } else {
        figure = await viewFigure(section.viewType, p, section.show);
    }
    parts.push(figure
        ? `<div class="figure">${figure}</div>`
        : '<p class="warning">This view could not be drawn in the report.</p>');
    if (doc.includeProvenance) parts.push(`<details><summary>Provenance</summary>${provenanceTable(section.lineage, labelOf)}</details>`);
    return `<section class="item">${parts.join('\n')}</section>`;
}

/** The complete HTML page of a report */
export async function buildReportHtml(doc: ReportDocument, labelOf: (blockId: string) => string): Promise<string> {
    const byTag = new Map<string, ReportItem[]>();
    doc.items.forEach(i => byTag.set(i.tag, [...(byTag.get(i.tag) ?? []), i]));

    const sections: string[] = [];
    if (doc.introduction) sections.push(`<p class="intro">${esc(doc.introduction)}</p>`);
    for (const section of doc.sections ?? []) sections.push(await sectionHtml(section, doc, labelOf));
    for (const [tag, items] of Array.from(byTag.entries())) {
        const html: string[] = [];
        for (const item of items) html.push(await itemHtml(item, doc, labelOf));
        sections.push(`${tag ? `<h2>${esc(tag)}</h2>` : ''}${html.join('\n')}`);
    }

    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(doc.title)}</title><style>${STYLE}</style></head>
<body>
<h1>${esc(doc.title)}</h1>
<p class="muted">${doc.author ? `${esc(doc.author)} · ` : ''}${esc(new Date(doc.createdAt).toLocaleString())} · workflow “${esc(doc.workflowName)}” ·
TectoStress ${esc(doc.appVersion)} · stress library ${esc(doc.stressLibVersion)}</p>
${doc.warnings.map(w => `<p class="warning">${esc(w)}</p>`).join('\n')}
${sections.join('\n')}
</body></html>`;
}
