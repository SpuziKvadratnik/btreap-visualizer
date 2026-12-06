import assert from 'node:assert/strict';
import { ROOT_LABEL, blockLabel, parseBlockLabel } from '../js/model/labels.js';
import { priorityForKey } from '../js/model/priority.js';

class ExpectedNode {
    constructor(key) {
        this.key = key;
        this.priority = priorityForKey(key);
        this.parent = null;
        this.left = null;
        this.right = null;
        this.rank = 0;
        this.size = null;
        this.leader = null;
        this.location = null;
    }
}

function descendants(root) {
    if (root == null) return [];
    return [...descendants(root.left), root, ...descendants(root.right)];
}

function buildExpectedTreap(keys) {
    const nodes = new Map(keys.map(key => [key, new ExpectedNode(key)]));
    function build(sortedKeys) {
        if (sortedKeys.length === 0) return null;
        let rootKey = sortedKeys[0];
        for (const key of sortedKeys) if (nodes.get(key).priority < nodes.get(rootKey).priority) rootKey = key;
        const root = nodes.get(rootKey);
        const split = sortedKeys.indexOf(rootKey);
        root.left = build(sortedKeys.slice(0, split));
        root.right = build(sortedKeys.slice(split + 1));
        if (root.left) root.left.parent = root;
        if (root.right) root.right.parent = root;
        return root;
    }
    return { root: build([...keys].sort((a, b) => a - b)), nodes };
}

export function expectedRepresentation(keys, alpha) {
    if (keys.size === 0) return null;
    const { root, nodes } = buildExpectedTreap([...keys]);
    const allNodes = descendants(root);
    const subtree = new Map();
    function record(node) {
        subtree.set(node, descendants(node));
        if (node.left) record(node.left);
        if (node.right) record(node.right);
    }
    record(root);

    const levels = [new Set(allNodes)];
    while (levels.at(-1).size > 1) {
        const previous = levels.at(-1);
        const next = new Set();
        for (const node of previous) {
            const weight = subtree.get(node).filter(descendant => previous.has(descendant)).length;
            if (weight >= alpha) next.add(node);
        }
        next.add(root);
        levels.push(next);
    }
    levels.forEach((members, level) => members.forEach(node => { node.rank = level; }));

    const expectedBlocks = new Map();
    for (const node of allNodes) {
        const rank = node.rank;
        node.size = [rank, subtree.get(node).filter(member => levels[rank].has(member)).length];
        if (node === root) node.leader = null;
        else {
            let leader = node.parent;
            while (leader != null && !levels[rank + 1].has(leader)) leader = leader.parent;
            assert(leader, `Missing expected leader for ${node.key}`);
            node.leader = leader.key;
        }
        node.location = node === root || rank === root.rank - 1
            ? ROOT_LABEL : blockLabel(node.leader, rank + 1);
        if (!expectedBlocks.has(node.location)) expectedBlocks.set(node.location, []);
        expectedBlocks.get(node.location).push(node.key);
    }
    return { root, nodes, levels, expectedBlocks };
}

export function snapshot(tree) {
    function nodeSnapshot(node) {
        if (!node) return null;
        return {
            key: node.key,
            priority: node.priority,
            size: [...node.size],
            leader: node.leader,
            location: node.btreapLocation,
            leftAbstract: node.leftBtreapChild,
            rightAbstract: node.rightBtreapChild,
            parent: node.parent?.key ?? null,
            left: nodeSnapshot(node.left),
            right: nodeSnapshot(node.right),
        };
    }
    const blocks = {};
    for (const label of [...tree.btreapNodes.keys()].sort()) {
        const block = tree.btreapNodes.get(label);
        blocks[label] = {
            parent: block.parentLabel,
            keys: [...block.treapNodes.keys()].sort((a, b) => a - b),
        };
    }
    return { root: nodeSnapshot(tree.treapRoot), rootLabel: tree.btreapRoot, blocks };
}

export function assertMatchesDefinition(tree, context = '') {
    const actualNodes = descendants(tree.treapRoot);
    const actualKeys = actualNodes.map(node => node.key);
    const storedKeys = [...tree.btreapNodes.values()].flatMap(block => [...block.treapNodes.keys()]);
    assert.deepEqual(actualKeys, [...actualKeys].sort((a, b) => a - b), `BST order: ${context}`);
    assert.deepEqual([...storedKeys].sort((a, b) => a - b), actualKeys, `Stored keys: ${context}`);
    assert.equal(new Set(storedKeys).size, storedKeys.length, `Duplicate stored keys: ${context}`);

    if (tree.treapRoot == null) {
        assert.equal(tree.btreapRoot, null, context);
        assert.equal(tree.btreapNodes.size, 0, context);
        assert.equal(tree.dirtyTreapNodes.size, 0, context);
        assert.equal(tree.dirtyBtreapNodes.size, 0, context);
        return;
    }

    const expected = expectedRepresentation(new Set(actualKeys), tree.alpha);
    function compareShape(actual, wanted) {
        if (wanted == null) return assert.equal(actual, null, context);
        assert(actual, `Missing ${wanted.key}: ${context}`);
        assert.equal(actual.key, wanted.key, context);
        assert.equal(actual.priority, wanted.priority, context);
        assert.deepEqual(actual.size, wanted.size, `Size at ${actual.key}: ${context}`);
        assert.equal(actual.leader, wanted.leader, `Leader at ${actual.key}: ${context}`);
        assert.equal(actual.btreapLocation, wanted.location, `Location at ${actual.key}: ${context}`);
        for (const side of ['left', 'right']) {
            const child = actual[side];
            const abstract = actual[`${side}BtreapChild`];
            const expectedAbstract = child == null || child.btreapLocation === actual.btreapLocation
                ? null : child.btreapLocation;
            assert.equal(abstract, expectedAbstract, `Abstract ${side} pointer at ${actual.key}: ${context}`);
        }
        compareShape(actual.left, wanted.left);
        compareShape(actual.right, wanted.right);
    }
    compareShape(tree.treapRoot, expected.root);

    for (const node of actualNodes) {
        if (node.parent) assert(node.priority > node.parent.priority, `Heap order: ${context}`);
        if (node.left) assert.equal(node.left.parent, node, context);
        if (node.right) assert.equal(node.right.parent, node, context);
        const block = tree.btreapNodes.get(node.btreapLocation);
        assert(block, `Physical block missing at ${node.key}: ${context}`);
        assert.equal(block.treapNodes.get(node.key), node, context);
    }

    assert.deepEqual([...tree.btreapNodes.keys()].sort(), [...expected.expectedBlocks.keys()].sort(), `Block labels: ${context}`);
    for (const [label, keys] of expected.expectedBlocks) {
        const block = tree.btreapNodes.get(label);
        assert.deepEqual([...block.treapNodes.keys()].sort((a, b) => a - b), keys.sort((a, b) => a - b), context);
        if (label === ROOT_LABEL) assert.equal(block.parentLabel, null, context);
        else {
            const [leaderKey, level] = parseBlockLabel(label);
            const leader = expected.nodes.get(leaderKey);
            assert(expected.levels[level].has(leader), context);
            assert((leader.left && !expected.levels[level].has(leader.left)) ||
                (leader.right && !expected.levels[level].has(leader.right)), `Frontier ${label}: ${context}`);
            assert.equal(block.parentLabel, leader.location, `Parent label ${label}: ${context}`);
        }
    }
    assert.equal(tree.dirtyTreapNodes.size, 0, `Dirty Treap nodes: ${context}`);
    assert.equal(tree.dirtyBtreapNodes.size, 0, `Dirty B-treap blocks: ${context}`);
}

export function runCanonical(keys, alpha) {
    // Lazy import avoidance: callers pass an empty tree built by their BTreap.
    throw new Error('Use assertCanonicalSnapshot with a caller-supplied reference tree');
}

export function assertCanonicalSnapshot(tree, reference, keys, context = '') {
    assert.deepEqual(snapshot(tree), snapshot(reference), `History independence: ${context}`);
    assert.deepEqual([...keys].sort((a, b) => a - b),
        [...new Set([...tree.btreapNodes.values()].flatMap(b => [...b.treapNodes.keys()]))].sort((a, b) => a - b), context);
}

export function mulberry32(seed) {
    let value = seed >>> 0;
    return () => {
        value = (value + 0x6d2b79f5) >>> 0;
        let t = value;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
