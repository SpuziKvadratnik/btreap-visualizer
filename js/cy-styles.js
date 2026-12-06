const SHARED_SELECTION_STYLES = [
    {
        selector: 'node.is-dirty',
        style: { 'border-color': '#e6a23c', 'border-width': 4 },
    },
    {
        selector: 'node.is-affected',
        style: {
            'border-color': '#f3d34a',
            'border-width': 6,
            'overlay-opacity': 0,
            'z-index': 20,
        },
    },
    {
        selector: 'node.is-selected',
        style: { 'border-color': '#d63384', 'border-width': 5, 'z-index': 30 },
    },
    {
        selector: 'node.is-counterpart',
        style: { 'border-color': '#20a997', 'border-width': 5, 'z-index': 25 },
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
            'border-color': '#245c86',
            color: '#fff',
            'background-color': '#3478a7',
        },
    },
    {
        selector: 'node.empty-state',
        style: {
            width: 150,
            height: 60,
            'background-color': '#eef2f5',
            'border-color': '#ccd5dd',
            color: '#637381',
            'font-weight': 400,
            events: 'no',
        },
    },
    {
        selector: 'edge.treap-edge',
        style: {
            width: 2,
            'curve-style': 'taxi',
            'taxi-direction': 'vertical',
            'taxi-turn': '50%',
            'line-color': '#8b9aa8',
            'target-arrow-shape': 'none',
            'z-index': 1,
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
            'background-color': '#edf3f7',
            'background-opacity': 0.75,
            'border-width': 2,
            'border-color': '#73889a',
            color: '#273a49',
            'font-size': 12,
            'font-weight': 600,
            'text-valign': 'top',
            'text-margin-y': 'data(labelMargin)',
            'z-index': 1,
        },
    },
    {
        selector: 'node.member-node',
        style: {
            shape: 'ellipse',
            width: 'data(width)',
            height: 'data(height)',
            'background-color': '#4c8ebc',
            'border-width': 2,
            'border-color': '#245c86',
            color: '#fff',
            'font-weight': 600,
            'z-index': 10,
        },
    },
    {
        selector: 'node.empty-state',
        style: {
            width: 150,
            height: 60,
            'background-color': '#eef2f5',
            'border-color': '#ccd5dd',
            color: '#637381',
            events: 'no',
        },
    },
    {
        selector: 'edge',
        style: {
            width: 2,
            'curve-style': 'bezier',
            'line-color': '#8698a8',
            'target-arrow-color': '#8698a8',
            'target-arrow-shape': 'triangle',
            'z-index': 5,
        },
    },
    {
        selector: 'edge.parent-label-edge',
        style: {
            'line-color': '#73889a',
            'target-arrow-color': '#73889a',
            'line-style': 'dashed',
        },
    },
    {
        selector: 'edge.abstract-edge',
        style: {
            'curve-style': 'unbundled-bezier',
            'control-point-distances': '28',
            'control-point-weights': '0.5',
            width: 1.8,
            'line-color': '#d97706',
            'target-arrow-color': '#d97706',
            'source-label': 'data(pointerLabel)',
            'source-text-offset': 18,
            'font-size': 9,
            color: '#8c4d02',
            'text-background-color': '#fff',
            'text-background-opacity': 0.8,
            'text-background-padding': 2,
        },
    },
    ...SHARED_SELECTION_STYLES,
];
