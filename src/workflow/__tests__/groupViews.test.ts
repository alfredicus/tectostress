// The views of a group, in the order shown in its result

import { createDefaultRegistry } from '../blocks';
import { groupAsComposite, registryFor } from '../composite';
import { groupViews, moveView, VIEW_ORDER_KEY } from '../groupViews';
import { edge, node, workflow } from './fixtures';

const base = createDefaultRegistry();
const isView = (type: string) => base.get(type)?.role === 'view';
const at = (n: ReturnType<typeof node>, x: number, y: number) => ({ ...n, position: { x, y } });

/** Inversion → [ Summary (y 300), [ Mohr (y 0), Rose (y 100) ] (y 100) , Stereonet (y 0) ] */
function nested() {
    let k = 0;
    const wf0 = workflow([
        node('i', 'inversion'), at(node('summary', 'view.summary'), 0, 300), at(node('mohr', 'view.mohr'), 0, 400),
        at(node('rose', 'view.rose'), 0, 500), { ...at(node('stereo', 'view.stereonet'), 0, 0), typeVersion: 2 },
    ], [edge('i', 'out', 'summary'), edge('i', 'out', 'mohr'), edge('i', 'out', 'rose'), edge('i', 'out', 'stereo', 'result')]);
    const inner = groupAsComposite(wf0, base, ['mohr', 'rose'], 'Mohr + Rose', () => `g${++k}`);
    const outer = groupAsComposite(inner.workflow, registryFor(inner.workflow, base), ['summary', inner.nodeId, 'stereo'], 'All', () => `g${++k}`);
    const group = outer.workflow.nodes.find(n => n.id === outer.nodeId)!;
    return { group, composites: outer.workflow.composites!, innerId: inner.nodeId };
}

test('by default, top to bottom inside the group, nested groups included', () => {
    const { group, composites, innerId } = nested();
    const views = groupViews(group, composites, isView);
    expect(views.map(v => v.key)).toEqual(['stereo', 'summary', `${innerId}/mohr`, `${innerId}/rose`]);
    expect(views[2].path).toEqual(['Mohr + Rose']);
});

test('in the order chosen by the user; views not placed follow', () => {
    const { group, composites, innerId } = nested();
    const ordered = { ...group, presentationParams: { ...group.presentationParams, [VIEW_ORDER_KEY]: [`${innerId}/rose`, 'summary'] } };
    expect(groupViews(ordered, composites, isView).map(v => v.key)).toEqual([`${innerId}/rose`, 'summary', 'stereo', `${innerId}/mohr`]);
});

test('moving a view up or down', () => {
    const { group, composites } = nested();
    const views = groupViews(group, composites, isView);
    expect(moveView(views, 1, -1)).toEqual([views[1].key, views[0].key, views[2].key, views[3].key]);
    expect(moveView(views, 0, -1)).toEqual(views.map(v => v.key));   // already first
});
