import test from 'node:test';
import assert from 'node:assert/strict';
import { BTreap } from '../js/model/btreap.js';
import { runOperation } from '../js/model/run-operation.js';
import { StepController } from '../js/steps/step-controller.js';
import { sha256Hex } from '../js/model/priority.js';
import { assertMatchesDefinition, assertCanonicalSnapshot, mulberry32, snapshot } from './oracle.js';

function insert(tree, key) { return runOperation(tree.insert(key)); }
function remove(tree, key) { return runOperation(tree.delete(key)); }

function permutations(values) {
    if (values.length <= 1) return [values];
    return values.flatMap((value, index) => permutations(values.filter((_, i) => i !== index))
        .map(rest => [value, ...rest]));
}

test('SHA-256 implementation matches the standard vector', () => {
    assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('constructor validates alpha and empty operations are harmless', () => {
    for (const alpha of [2, 1, 0, -2, 3.5, NaN]) assert.throws(() => new BTreap(alpha));
    const tree = new BTreap(3);
    assert.equal(remove(tree, 10), false);
    assert.equal(tree.lookup(10), null);
    assertMatchesDefinition(tree, 'empty');
});

test('lookup returns actual present nodes and null for absent keys', () => {
    const tree = new BTreap(3);
    for (const key of [-7, 3, 11]) {
        assert.equal(insert(tree, key), true);
        assert.equal(tree.lookup(key)?.key, key);
        assert.equal(tree.lookup(key)?.btreapLocation != null, true);
    }
    assert.equal(tree.lookup(2), null);
    assert.equal(insert(tree, 3), false);
    assert.equal(tree.lookup(3)?.key, 3);

    const controller = new StepController();
    controller.start(tree.insert(4));
    controller.finishOperation();
    assert.equal(tree.lookup(4)?.key, 4);
    assert.equal(tree.lookup(99), null);

    controller.start(tree.delete(4));
    controller.finishOperation();
    assert.equal(tree.lookup(4), null);
    assert.equal(remove(tree, 99), false);
    assert.equal(tree.lookup(99), null);
    assertMatchesDefinition(tree, 'lookup after direct and stepped operations');
});

test('clone preserves the exact structure without sharing mutable state', () => {
    const original = new BTreap(3);
    for (let key = 1; key <= 20; key++) insert(original, key);
    const cloned = original.clone();
    assert.deepEqual(snapshot(cloned), snapshot(original));
    assertMatchesDefinition(cloned, 'deep clone');
    assert.notEqual(cloned.treapRoot, original.treapRoot);
    for (const key of [1, 5, 10, 20]) {
        assert.notEqual(cloned.lookup(key), original.lookup(key));
        assert.equal(cloned.btreapNodes.get(cloned.lookup(key).btreapLocation).treapNodes.get(key), cloned.lookup(key));
    }
    const originalSnapshot = snapshot(original);
    remove(original, 5);
    assert.equal(original.lookup(5), null);
    assert.equal(cloned.lookup(5)?.key, 5);
    assert.notDeepEqual(snapshot(original), originalSnapshot);
    assertMatchesDefinition(original, 'original after cloned-state independence');
});

test('sequential operations and duplicates satisfy the independent definition', () => {
    for (const alpha of [3, 4, 5, 8]) {
        const tree = new BTreap(alpha);
        const keys = new Set();
        for (let key = 1; key <= 60; key++) {
            assert.equal(insert(tree, key), true);
            keys.add(key);
            assertMatchesDefinition(tree, `insert alpha=${alpha} key=${key}`);
            assert.equal(insert(tree, key), false);
            assertMatchesDefinition(tree, `duplicate alpha=${alpha} key=${key}`);
        }
        for (let key = 1; key <= 60; key += 2) {
            assert.equal(remove(tree, key), true);
            keys.delete(key);
            assertMatchesDefinition(tree, `delete alpha=${alpha} key=${key}`);
        }
        while (keys.size) {
            const key = keys.values().next().value;
            assert.equal(remove(tree, key), true);
            keys.delete(key);
            assertMatchesDefinition(tree, `drain alpha=${alpha} key=${key}`);
        }
        assert.equal(remove(tree, 1000), false);
    }
});

test('seeded randomized operations and history independence', () => {
    for (const alpha of [3, 4, 6]) {
        for (let seed = 0; seed < 8; seed++) {
            const rng = mulberry32(alpha * 1000 + seed);
            const tree = new BTreap(alpha);
            const keys = new Set();
            for (let operation = 0; operation < 150; operation++) {
                const key = Math.floor(rng() * 100) - 35;
                if (keys.size === 0 || rng() < 0.56) {
                    assert.equal(insert(tree, key), !keys.has(key));
                    keys.add(key);
                } else {
                    assert.equal(remove(tree, key), keys.has(key));
                    keys.delete(key);
                }
                assertMatchesDefinition(tree, `random alpha=${alpha} seed=${seed} op=${operation}`);
            }
            const reference = new BTreap(alpha);
            for (const key of [...keys].sort((a, b) => a - b)) insert(reference, key);
            assertCanonicalSnapshot(tree, reference, keys, `alpha=${alpha} seed=${seed}`);
        }
    }
});

test('all five-key insertion permutations produce one canonical representation', () => {
    let canonical = null;
    for (const order of permutations([0, 1, 2, 3, 4])) {
        const tree = new BTreap(3);
        for (const key of order) {
            insert(tree, key);
            assertMatchesDefinition(tree, `permutation ${order} after ${key}`);
        }
        const reference = new BTreap(3);
        for (const key of order) insert(reference, key);
        if (canonical == null) canonical = reference;
        assertCanonicalSnapshot(tree, canonical, new Set(order), `${order}`);
        for (const key of [...order].reverse()) {
            assert.equal(remove(tree, key), true);
            assertMatchesDefinition(tree, `permutation ${order} delete ${key}`);
        }
    }
});
