// dataTypeColors.ts
// One colour per kind of data (faults, joints, stylolites…), the same in every Mohr diagram:
// data carry their raw type string, mapped through TypeSynonyms to the canonical group owning the
// colour; any other type keeps its own name and takes a colour from the fallback palette.

import { beautifyName, TypeSynonyms } from '@/utils';

export const CANONICAL_TYPES = ['fault', 'joint', 'stylolite', 'dilation band', 'compaction band'];

export const TYPE_COLORS: Record<string, string> = {
    fault:              '#e74c3c',
    joint:              '#3498db',
    stylolite:          '#27ae60',
    'dilation band':    '#8e44ad',
    'compaction band':  '#0097a7',
};
export const TYPE_LABELS: Record<string, string> = {
    fault:              'Faults',
    joint:              'Joints',
    stylolite:          'Stylolites',
    'dilation band':    'Dilation bands',
    'compaction band':  'Compaction bands',
};
export const FALLBACK_COLORS = ['#f39c12', '#16a085', '#d35400', '#7f8c8d', '#c0392b'];

/** Canonical group a datum belongs to, or its own beautified type when it matches none. */
export function groupOf(raw: unknown): string {
    const t = String(raw ?? '').trim();
    if (!t) return 'unknown';
    for (const canonical of CANONICAL_TYPES) {
        try {
            if (TypeSynonyms.isSameType(canonical, t)) return canonical;
        } catch {
            // Canonical type missing from the synonym table — try the next one.
        }
    }
    return beautifyName(t) || 'unknown';
}

/** Colour of a kind of data; `others`: the kinds without their own colour, in order of appearance */
export function typeColor(group: string, others: string[] = []): string {
    if (TYPE_COLORS[group]) return TYPE_COLORS[group];
    const k = others.indexOf(group);
    return FALLBACK_COLORS[(k < 0 ? 0 : k) % FALLBACK_COLORS.length];
}

export const typeLabel = (group: string): string => TYPE_LABELS[group] ?? beautifyName(group);
