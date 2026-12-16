const SHARED_SELECTION_STYLES = [
    {
        selector: 'node.is-dirty',
        style: { 'border-color': '#c38a32', 'border-width': 4 },
    },
    {
        selector: 'node.is-affected',
        style: {
            'border-color': '#e3b94f',
            'border-width': 6,
            'overlay-opacity': 0,
            'z-index': 20,
        },
    },
    {
        selector: 'node.is-selected',
        style: { 'border-color': '#9f442d', 'border-width': 5, 'z-index': 30 },
    },
    {
        selector: 'node.is-counterpart',
        style: { 'border-color': '#568c7a', 'border-width': 5, 'z-index': 25 },
    },
];

export const TREAP_CY_STYLE = [
    {
        selector: 'node',
        style: {
            label: 'data(label)',
            'font-family': 'Arial',
            'font-size': 16,
            'font-weight': 600,
            'text-wrap': 'wrap',
            'text-valign': 'center',
            'text-halign': 'center',
            width: 'data(width)',
            height: 'data(height)',
            'border-width': 2,
            'border-color': '#a85f3e',
            color: '#4d2f22',
            'background-color': '#efb995',
        },
    },
    {
        selector: 'node.empty-state',
        style: {
            width: 150,
            height: 60,
            'background-color': '#fbf0e8',
            'border-color': '#e2d3c9',
            color: '#74635a',
            'font-weight': 400,
            events: 'no',
        },
    },
    {
        selector: 'edge.treap-edge',
        style: {
            width: 2,
            'curve-style': 'straight',
            'line-color': '#b9a69a',
            'target-arrow-shape': 'none',
            'z-index': 1,
        },
    },
    {
        selector: 'node.treap-root-label',
        style: {
            width: 80,
            height: 28,
            'background-opacity': 0,
            'border-width': 0,
            color: '#82492f',
            'font-size': 18,
            'font-weight': 700,
            events: 'no',
            'z-index': 20,
        },
    },
    ...SHARED_SELECTION_STYLES,
];

export const BTREAP_CY_STYLE = [
    {
        selector: 'node',
        style: {
            label: 'data(label)',
            'font-family': 'Arial',
            'font-size': 16,
            'text-wrap': 'wrap',
            'text-valign': 'center',
            'text-halign': 'center',
        },
    },
    {
        selector: 'node.block-node',
        style: {
            shape: 'roundrectangle',
            width: 'data(width)',
            height: 'data(height)',
            'background-color': '#f8e9dd',
            'background-opacity': 0.82,
            'border-width': 2,
            'border-color': '#b3927e',
            color: '#5c4030',
            'font-size': 12,
            'font-weight': 600,
            'text-valign': 'center',
            'text-margin-y': 'data(labelMargin)',
            'text-max-width': 172,
            'z-index-compare': 'manual',
        },
    },
    {
        selector: 'node.block-node.root-block',
        style: {
            'font-size': 16,
        },
    },
    {
        selector: 'node.member-node',
        style: {
            shape: 'ellipse',
            width: 'data(width)',
            height: 'data(height)',
            'background-color': '#e8ab83',
            'border-width': 2,
            'border-color': '#a85f3e',
            color: '#4d2f22',
            'font-weight': 600,
            'z-index': 10,
        },
    },
    {
        selector: 'node.empty-state',
        style: {
            width: 150,
            height: 60,
            'border-width': 2,
            'border-style': 'solid',
            'border-color': '#e2d3c9',
            'background-color': '#fbf0e8',
            color: '#74635a',
            events: 'no',
        },
    },
    {
        selector: 'edge',
        style: {
            width: 2,
            'curve-style': 'bezier',
            'line-color': '#b9a69a',
            'target-arrow-color': '#b9a69a',
            'target-arrow-shape': 'triangle',
            'z-index': 5,
        },
    },
    {
        selector: 'edge.parent-label-edge',
        style: {
            'line-color': '#b3927e',
            'target-arrow-color': '#b3927e',
            'line-style': 'dashed',
        },
    },
    {
        selector: 'edge.abstract-edge',
        style: {
            'z-index-compare': 'manual',
            'curve-style': 'unbundled-bezier',
            'control-point-distances': '28',
            'control-point-weights': '0.5',
            width: 1.8,
            'line-color': '#b86a45',
            'target-arrow-color': '#b86a45',
            'source-label': 'data(pointerLabel)',
            'source-text-offset': 22,
            'font-size': 12,
            'font-weight': 600,
            color: '#82492f',
            'text-background-color': '#fffdfb',
            'text-background-opacity': 1,
            'text-background-padding': 2,
        },
    },
    {
        selector: 'edge.abstract-edge.right',
        style: { 'source-text-offset': 78 },
    },
    ...SHARED_SELECTION_STYLES,
    // Keep highlighted block fills behind their pointers and members.
    {
        selector: 'node.block-node',
        style: { 'z-index': 1 },
    },
];
