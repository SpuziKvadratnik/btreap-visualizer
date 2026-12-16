import * as C from './constants.js';
import {
    ROOT_LABEL,
    formatBlockLabel,
    treapElementId,
    memberElementId,
    blockElementId,
} from './model/labels.js';

function elementClasses({ dirty = false, affected = false } = {}) {
    return `${dirty ? 'is-dirty ' : ''}${affected ? 'is-affected' : ''}`.trim();
}

function affectedByStep(key, label, affects) {
    return Boolean(affects && (affects.keys.includes(key) || (label && affects.labels.includes(label))));
}

function shortPriority(priority) {
    const text = priority.toString();
    return text.length > 12 ? `${text.slice(0, 12)}…` : text;
}

function treapLabel(node, advanced, normalizedPriority) {
    if (!advanced) return String(node.key);
    const priority = normalizedPriority ?? shortPriority(node.priority);
    return `Key: ${node.key}\nPriority: ${priority}\nRank: ${node.size[0]}  Count: ${node.size[1]}\nLeader: ${node.leader ?? 'NIL'}`;
}

function fitTextIntoNode(cy, ctx, selector = 'node') {
    cy.nodes(selector).forEach(node => {
        const lines = String(node.data('label')).split('\n');
        const width = Number(node.data('width'));
        const height = Number(node.data('height'));
        if (!width || !height) return;
        const fontFamily = 'Arial';
        let fontSize = C.MAX_FONT;
        while (fontSize >= C.MIN_FONT) {
            ctx.font = `${fontSize}px ${fontFamily}`;
            const textWidth = Math.max(...lines.map(line => ctx.measureText(line).width));
            const textHeight = lines.length * (fontSize + 3);
            if (textWidth <= width - C.NODE_TEXT_PADDING * 2 &&
                textHeight <= height - C.NODE_TEXT_PADDING * 2) break;
            fontSize--;
        }
        node.style('font-size', fontSize);
    });
}

function emptyElement(text) {
    return {
        data: { id: 'empty', label: text },
        classes: 'empty-state',
        position: { x: 0, y: 0 },
        grabbable: false,
        selectable: false,
    };
}

export function renderTreap(appState, cy, affects = null, { fit = true } = {}) {
    cy.elements().remove();
    const tree = appState.btreap.value;
    if (!tree.treapRoot) {
        cy.add(emptyElement('Empty Treap'));
        if (fit) cy.fit(undefined, C.CY_PADDING);
        return;
    }

    const elements = [];
    const ordered = [];
    const depths = new Map();
    function collect(node, depth, path) {
        if (!node) return;
        if (path.has(node)) throw new Error('Cycle encountered while rendering Treap');
        const nextPath = new Set(path).add(node);
        collect(node.left, depth + 1, nextPath);
        ordered.push(node);
        depths.set(node, depth);
        collect(node.right, depth + 1, nextPath);
    }
    collect(tree.treapRoot, 0, new Set());

    const advanced = appState.advancedView.value;
    const priorities = new Map();
    if (advanced && appState.normalizePriorities.value) {
        const values = [...new Set(ordered.map(node => node.priority))];
        values.sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
        values.forEach((value, index) => priorities.set(value, index));
    }

    ordered.forEach((node, index) => {
        const width = advanced ? C.TREAP_ADVANCED_WIDTH : C.TREAP_NODE_SIZE;
        const height = advanced ? C.TREAP_ADVANCED_HEIGHT : C.TREAP_NODE_SIZE;
        const dirty = tree.dirtyTreapNodes.has(node);
        const affected = affectedByStep(node.key, node.btreapLocation, affects);
        const id = treapElementId(node.key);
        elements.push({
            data: {
                id,
                key: node.key,
                label: treapLabel(node, advanced, priorities.get(node.priority)),
                width,
                height,
            },
            classes: `treap-node ${elementClasses({ dirty, affected })}`,
            position: {
                x: (index - (ordered.length - 1) / 2) * C.TREAP_X_GAP,
                y: depths.get(node) * C.TREAP_Y_GAP,
            },
            grabbable: false,
        });
        if (node.parent) {
            elements.push({
                data: {
                    id: `treap-edge:${node.parent.key}-${node.key}`,
                    source: treapElementId(node.parent.key),
                    target: id,
                },
                classes: `treap-edge ${node === node.parent.left ? 'left' : 'right'}`,
            });
        }
    });

    const rootIndex = ordered.findIndex(node => node === tree.treapRoot);
    const rootHeight = appState.advancedView.value ? C.TREAP_ADVANCED_HEIGHT : C.TREAP_NODE_SIZE;
    elements.push({
        data: { id: 'treap-root-label', label: 'root' },
        classes: 'treap-root-label',
        position: {
            x: (rootIndex - (ordered.length - 1) / 2) * C.TREAP_X_GAP,
            y: depths.get(tree.treapRoot) * C.TREAP_Y_GAP - rootHeight / 2 - 24,
        },
        grabbable: false,
        selectable: false,
        locked: true,
    });

    cy.add(elements);
    fitTextIntoNode(cy, appState.ctx, 'node.treap-node');
    if (fit) cy.fit(undefined, C.CY_PADDING);
}

function blockDimensions(block) {
    const count = block.treapNodes.size;
    const columns = Math.max(1, Math.min(C.BLOCK_MAX_COLUMNS, count || 1));
    const rows = Math.max(1, Math.ceil(count / C.BLOCK_MAX_COLUMNS));
    return {
        columns,
        rows,
        width: Math.max(C.BLOCK_MIN_WIDTH, columns * C.BLOCK_NODE_X_GAP + 24),
        height: C.BLOCK_HEADER_HEIGHT + rows * 86 + 16,
    };
}

function layoutBlocks(blocks) {
    const dimensions = new Map(blocks.map(block => [block.label, blockDimensions(block)]));
    const children = new Map(blocks.map(block => [block.label, []]));
    const roots = [];
    for (const block of blocks) {
        if (block.parentLabel && block.parentLabel !== block.label && children.has(block.parentLabel)) {
            children.get(block.parentLabel).push(block.label);
        } else roots.push(block.label);
    }
    for (const labels of children.values()) labels.sort();
    roots.sort((a, b) => a === 'ROOT' ? -1 : b === 'ROOT' ? 1 : a.localeCompare(b, undefined, { numeric: true }));

    const widths = new Map();
    const globallyPlaced = new Set();
    function subtreeWidth(label, path = new Set()) {
        if (widths.has(label)) return widths.get(label);
        if (path.has(label)) return dimensions.get(label).width;
        const nextPath = new Set(path).add(label);
        const childWidths = children.get(label).map(child => subtreeWidth(child, nextPath));
        const width = Math.max(dimensions.get(label).width,
            childWidths.reduce((sum, value) => sum + value, 0) + Math.max(0, childWidths.length - 1) * C.BLOCK_COLUMN_GAP);
        widths.set(label, width);
        return width;
    }

    const positions = new Map();
    function place(label, centerX, topY, path = new Set()) {
        if (globallyPlaced.has(label) || path.has(label)) return;
        globallyPlaced.add(label);
        const dim = dimensions.get(label);
        positions.set(label, { x: centerX, y: topY + dim.height / 2 });
        const nextPath = new Set(path).add(label);
        const childLabels = children.get(label);
        const totalWidth = childLabels.reduce((sum, child) => sum + subtreeWidth(child, nextPath), 0) +
            Math.max(0, childLabels.length - 1) * C.BLOCK_COLUMN_GAP;
        let cursor = centerX - totalWidth / 2;
        for (const child of childLabels) {
            const width = subtreeWidth(child, nextPath);
            place(child, cursor + width / 2, topY + dim.height + C.BLOCK_ROW_GAP, nextPath);
            cursor += width + C.BLOCK_COLUMN_GAP;
        }
    }

    const totalWidth = roots.reduce((sum, label) => sum + subtreeWidth(label), 0) +
        Math.max(0, roots.length - 1) * C.BLOCK_COLUMN_GAP;
    let cursor = -totalWidth / 2;
    for (const root of roots) {
        const width = subtreeWidth(root);
        place(root, cursor + width / 2, 0);
        cursor += width + C.BLOCK_COLUMN_GAP;
    }
    for (const block of blocks) {
        if (!globallyPlaced.has(block.label)) place(block.label, 0, 0);
    }
    return { positions, dimensions };
}

export function renderBTreap(appState, cy, affects = null, { fit = true } = {}) {
    cy.elements().remove();
    const tree = appState.btreap.value;
    const blocks = [...tree.btreapNodes.values()];
    if (blocks.length === 0) {
        cy.add(emptyElement('Empty B-treap'));
        if (fit) cy.fit(undefined, C.CY_PADDING);
        return;
    }

    const { positions, dimensions } = layoutBlocks(blocks);
    const elements = [];
    for (const block of blocks) {
        const blockId = blockElementId(block.label);
        const dim = dimensions.get(block.label);
        const blockPosition = positions.get(block.label);
        const dirty = tree.dirtyBtreapNodes.has(block.label);
        const affected = affectedByStep(null, block.label, affects);
        elements.push({
            data: {
                id: blockId,
                label: formatBlockLabel(block.label),
                blockLabel: block.label,
                width: dim.width,
                height: dim.height,
                labelMargin: (C.BLOCK_HEADER_HEIGHT - dim.height) / 2,
            },
            classes: `block-node ${block.label === ROOT_LABEL ? 'root-block ' : ''}${elementClasses({ dirty, affected })}`,
            position: blockPosition,
            grabbable: false,
        });

        const members = [...block.treapNodes.values()].sort((a, b) => a.key - b.key);
        members.forEach((node, index) => {
            const memberWidth = dim.columns;
            const column = index % memberWidth;
            const row = Math.floor(index / memberWidth);
            const contentWidth = (memberWidth - 1) * C.BLOCK_NODE_X_GAP;
            const x = blockPosition.x - contentWidth / 2 + column * C.BLOCK_NODE_X_GAP;
            const y = blockPosition.y - dim.height / 2 + C.BLOCK_HEADER_HEIGHT + C.MEMBER_NODE_SIZE / 2 + row * 86;
            const memberAffected = affectedByStep(node.key, block.label, affects);
            const memberDirty = tree.dirtyTreapNodes.has(node);
            elements.push({
                data: {
                    id: memberElementId(node.key),
                    key: node.key,
                    location: block.label,
                    label: appState.advancedView.value
                        ? `${node.key}\nr${node.size[0]} · c${node.size[1]}`
                        : String(node.key),
                    width: C.MEMBER_NODE_SIZE,
                    height: C.MEMBER_NODE_SIZE,
                },
                classes: `member-node ${elementClasses({ dirty: memberDirty, affected: memberAffected })}`,
                position: { x, y },
                grabbable: false,
            });

            if (appState.advancedView.value) {
                for (const side of ['left', 'right']) {
                    const childLabel = node[`${side}BtreapChild`];
                    if (!childLabel || !tree.btreapNodes.has(childLabel)) continue;
                    elements.push({
                        data: {
                            id: `abstract:${node.key}:${side}`,
                            source: memberElementId(node.key),
                            target: blockElementId(childLabel),
                            pointerLabel: side,
                        },
                        classes: `abstract-edge ${side}`,
                    });
                }
            }
        });
    }

    for (const block of blocks) {
        if (!block.parentLabel || !tree.btreapNodes.has(block.parentLabel)) continue;
        elements.push({
            data: {
                id: `parent-label:${block.label}`,
                source: blockElementId(block.label),
                target: blockElementId(block.parentLabel),
            },
            classes: 'parent-label-edge',
        });
    }

    cy.add(elements);
    fitTextIntoNode(cy, appState.ctx, 'node.member-node');
    if (fit) cy.fit(undefined, C.CY_PADDING);
}

export function setupSelection(treapCy, btreapCy, appState) {
    treapCy.on('tap', 'node.treap-node', event => {
        appState.selectedKey.value = event.target.data('key');
        appState.selectedBlockLabel.value = null;
        appState.selectionSource.value = 'treap';
    });
    btreapCy.on('tap', 'node.member-node', event => {
        appState.selectedKey.value = event.target.data('key');
        appState.selectedBlockLabel.value = null;
        appState.selectionSource.value = 'btreap';
    });
    btreapCy.on('tap', 'node.block-node', event => {
        appState.selectedBlockLabel.value = event.target.data('blockLabel');
        appState.selectedKey.value = null;
        appState.selectionSource.value = 'block';
    });
    for (const cy of [treapCy, btreapCy]) {
        cy.on('tap', event => {
            if (event.target === cy) appState.clearSelection();
        });
    }
}

export function syncSelection(treapCy, btreapCy, appState) {
    for (const cy of [treapCy, btreapCy]) cy.elements().removeClass('is-selected is-counterpart');
    const tree = appState.btreap.value;
    const key = appState.selectedKey.value;
    const label = appState.selectedBlockLabel.value;
    const source = appState.selectionSource.value;
    if (key != null) {
        treapCy.getElementById(treapElementId(key)).addClass(source === 'treap' ? 'is-selected' : 'is-counterpart');
        btreapCy.getElementById(memberElementId(key)).addClass(source === 'btreap' ? 'is-selected' : 'is-counterpart');
        const node = tree.lookup(key);
        if (node?.btreapLocation) {
            btreapCy.getElementById(blockElementId(node.btreapLocation)).addClass('is-counterpart');
        }
    }
    if (label != null) {
        btreapCy.getElementById(blockElementId(label)).addClass('is-selected');
        const block = tree.btreapNodes.get(label);
        if (block) {
            for (const memberKey of block.treapNodes.keys()) {
                btreapCy.getElementById(memberElementId(memberKey)).addClass('is-counterpart');
                treapCy.getElementById(treapElementId(memberKey)).addClass('is-counterpart');
            }
        }
    }
}
