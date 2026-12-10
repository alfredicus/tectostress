// groupViews.ts
// The views a group shows in its result (§13): those it contains at every depth, top to bottom as
// they sit inside it, or in the order chosen by the user (stored on the group block, presentation).

import { innerPresentation } from './composite';
import { CompositeDefinition, WorkflowNode } from './types';

export interface GroupView {
    /** Path from the group, e.g. "mohr" or "inner-group/mohr": appended to the group's run id */
    key: string;
    /** The view block, with the display settings stored on the outer group */
    node: WorkflowNode;
    /** Names of the groups leading to it (empty when directly in the group) */
    path: string[];
}

/** Key of the presentation parameter holding the order chosen by the user */
export const VIEW_ORDER_KEY = 'viewOrder';

const byPosition = (a: WorkflowNode, b: WorkflowNode) => a.position.y - b.position.y || a.position.x - b.position.x;

/**
 * The views of `group` (at every depth, loops and inactive inner groups left out): in the order
 * stored on the group if any (views not in it follow), otherwise top to bottom, left to right.
 */
export function groupViews(
    group: WorkflowNode,
    composites: CompositeDefinition[],
    isView: (type: string) => boolean,
): GroupView[] {
    const collect = (node: WorkflowNode, def: CompositeDefinition, prefix: string, path: string[]): GroupView[] =>
        [...def.nodes].sort(byPosition).flatMap(inner => {
            const shown = { ...inner, presentationParams: innerPresentation(node, inner) };
            const key = prefix ? `${prefix}/${inner.id}` : inner.id;
            if (isView(inner.type)) return [{ key, node: shown, path }];
            const innerDef = composites.find(c => c.type === inner.type);
            if (!innerDef || innerDef.loop || !inner.active) return [];
            return collect(shown, innerDef, key, [...path, inner.label || innerDef.title]);
        });
    const def = composites.find(c => c.type === group.type);
    if (!def) return [];
    const views = collect(group, def, '', []);
    const order: string[] = Array.isArray(group.presentationParams?.[VIEW_ORDER_KEY]) ? group.presentationParams[VIEW_ORDER_KEY] : [];
    const rank = (v: GroupView) => { const k = order.indexOf(v.key); return k < 0 ? Infinity : k; };
    return views.map((v, i) => ({ v, i })).sort((a, b) => rank(a.v) - rank(b.v) || a.i - b.i).map(x => x.v);
}

/** The order after moving the view at `index` by `by` places (−1 up, +1 down) */
export function moveView(views: GroupView[], index: number, by: number): string[] {
    const keys = views.map(v => v.key);
    const target = index + by;
    if (target < 0 || target >= keys.length) return keys;
    const [moved] = keys.splice(index, 1);
    keys.splice(target, 0, moved);
    return keys;
}
