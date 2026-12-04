// reportBlock.ts
// Generate report: gathers the tagged items of the run into a report document (§11.2).
// The document is plain data; the Workflow tab renders it as HTML (and PDF through printing).

import { CompareBlock, VIEW_BLOCKS } from './viewBlocks';
import { resultColors, resultLabel } from '../compare';
import { BlockDefinition, FigurePayload, Provenance, ReportDocument, ReportItem, ReportSection } from '../types';

/** Every provenance record a value depends on, sources first, each once */
export function lineageOf(start: Provenance, lookup: (id: string) => Provenance | undefined): Provenance[] {
    const out: Provenance[] = [];
    const seen = new Set<string>();
    const visit = (p: Provenance) => {
        if (seen.has(p.id)) return;
        seen.add(p.id);
        p.inputs.forEach(id => {
            const input = lookup(id);
            if (input) visit(input);
        });
        out.push(p);
    };
    visit(start);
    return out;
}

export const ReportBlock: BlockDefinition = {
    type: 'report',
    // v2: the report of the inversion result connected to it (v1 gathered the tagged items of the run)
    version: 2,
    title: 'Generate report',
    description: 'Report of an inversion result (solution, misfits, stereonet, data, provenance): HTML, or PDF by printing',
    category: 'Report',
    role: 'report',
    inputs: [{
        id: 'in', label: 'Inversion result', type: 'InversionResult',
        meaning: { InversionResult: 'Reported: solution, misfits, stereonet, data and how they were obtained' },
    }],
    outputs: [],
    params: [
        { key: 'title', label: 'Title', kind: 'string', scope: 'scientific', default: 'Stress inversion report' },
        { key: 'author', label: 'Author', kind: 'string', scope: 'scientific', default: '' },
        { key: 'includeTables', label: 'Include data tables', kind: 'boolean', scope: 'scientific', default: true },
        { key: 'includeProvenance', label: 'Include provenance', kind: 'boolean', scope: 'scientific', default: true },
    ],
    // v1 → v2: the tag filter has no meaning any more
    migrate({ scientific, presentation }) {
        const { tags, ...rest } = scientific;
        return { scientific: rest, presentation };
    },

    async execute(ctx) {
        const input = ctx.inputs.in[0];
        const source = ctx.workflow.nodes.find(n => n.id === input.provenance.blockId);
        const item: ReportItem = {
            tag: '',
            nodeId: input.provenance.blockId,
            nodeLabel: source?.label || source?.type || input.provenance.blockId,
            outdated: false,
            payload: input,
            lineage: lineageOf(input.provenance, ctx.provenance),
        };
        const document: ReportDocument = {
            title: String(ctx.params.title || 'Stress inversion report'),
            author: String(ctx.params.author ?? '').trim() || undefined,
            createdAt: new Date().toISOString(),
            workflowName: ctx.workflow.name,
            appVersion: ctx.env.appVersion,
            stressLibVersion: ctx.env.stressLibVersion,
            tags: [],
            includeTables: ctx.params.includeTables !== false,
            includeProvenance: ctx.params.includeProvenance !== false,
            items: [item],
            warnings: [],
        };
        ctx.log('info', `Report of “${item.nodeLabel}”`);
        return {
            outputs: { report: { type: 'Report', document } },
            provenanceInputs: [input.provenance.id],
        };
    },
};

/** Sections of a custom report as edited in the side panel, by view (run id) */
export interface CustomSections {
    order?: string[];
    titles?: Record<string, string>;
    notes?: Record<string, string>;
}

/**
 * Order of the figures in a custom report: the order chosen in the side panel first, then the
 * figures not placed yet, top to bottom (then left to right) as their views sit on the canvas.
 */
export function orderFigures<F extends { viewNodeId: string }>(figures: F[], order: string[], workflow: { nodes: { id: string; position: { x: number; y: number } }[] }): F[] {
    const rank = (f: F) => { const k = order.indexOf(f.viewNodeId); return k < 0 ? Infinity : k; };
    const position = (f: F) => workflow.nodes.find(n => n.id === f.viewNodeId.split('/')[0])?.position ?? { x: Infinity, y: Infinity };
    return [...figures].sort((a, b) => rank(a) - rank(b)
        || position(a).y - position(b).y || position(a).x - position(b).x);
}

export const CustomReportBlock: BlockDefinition = {
    type: 'report.custom',
    version: 1,
    title: 'Custom report',
    description: 'Your report: the views connected to it (stereonet, sphere, Mohr diagram, inversion parameters…), in your order, with your titles and notes. HTML, or PDF by printing',
    category: 'Report',
    role: 'report',
    inputs: [{
        id: 'figures', label: 'Figures', type: 'Figure', multiple: true,
        meaning: { Figure: 'One section of the report per figure (connect the Figure output of views)' },
    }],
    outputs: [],
    params: [
        { key: 'title', label: 'Title', kind: 'string', scope: 'scientific', default: 'Stress analysis' },
        { key: 'author', label: 'Author', kind: 'string', scope: 'scientific', default: '' },
        { key: 'introduction', label: 'Introduction', kind: 'string', scope: 'scientific', default: '', help: 'A paragraph at the top of the report' },
        { key: 'includeProvenance', label: 'Include provenance', kind: 'boolean', scope: 'scientific', default: true },
        // Order, titles and notes of the sections: edited in the side panel (one row per figure)
        { key: 'sections', label: 'Sections', kind: 'object', scope: 'scientific', default: {} },
    ],

    async execute(ctx) {
        const figures = (ctx.inputs.figures ?? []) as unknown as FigurePayload[];
        const sections = (ctx.params.sections ?? {}) as CustomSections;
        const presentationOf = (viewNodeId: string) => {
            const node = ctx.workflow.nodes.find(n => n.id === viewNodeId);
            return String(node?.presentationParams?.show ?? 'both');
        };
        const ordered = orderFigures(figures, sections.order ?? [], ctx.workflow);
        const document: ReportDocument = {
            title: String(ctx.params.title || 'Stress analysis'),
            author: String(ctx.params.author ?? '').trim() || undefined,
            createdAt: new Date().toISOString(),
            workflowName: ctx.workflow.name,
            appVersion: ctx.env.appVersion,
            stressLibVersion: ctx.env.stressLibVersion,
            tags: [],
            includeTables: false,
            includeProvenance: ctx.params.includeProvenance !== false,
            items: [],
            warnings: figures.length === 0 ? ['No figure: connect the Figure output of views to this report'] : [],
            introduction: String(ctx.params.introduction ?? '').trim() || undefined,
            sections: ordered.map((f): ReportSection => {
                const view = ctx.workflow.nodes.find(n => n.id === f.viewNodeId);
                return {
                    viewNodeId: f.viewNodeId,
                    viewType: f.viewType,
                    title: sections.titles?.[f.viewNodeId]?.trim() || view?.label
                        || [...VIEW_BLOCKS, CompareBlock].find(b => b.type === f.viewType)?.title || f.viewType,
                    note: sections.notes?.[f.viewNodeId]?.trim() || undefined,
                    show: presentationOf(f.viewNodeId),
                    source: f.source,
                    ...(f.sources ? {
                        items: Array.isArray(view?.presentationParams?.items) ? view!.presentationParams.items : undefined,
                        itemSettings: view?.presentationParams?.itemSettings,
                        sources: f.sources,
                        sourceLabels: f.sources.map(s => resultLabel(ctx.workflow.nodes, s.provenance.blockId)),
                        sourceColors: resultColors(ctx.workflow.nodes, f.sources.map(s => s.provenance.blockId)),
                    } : {}),
                    lineage: lineageOf(f.source.provenance, ctx.provenance),
                };
            }),
        };
        ctx.log('info', `${document.sections!.length} section(s) in the report`);
        return {
            outputs: { report: { type: 'Report', document } },
            provenanceInputs: figures.map(f => f.provenance.id),
        };
    },
};
