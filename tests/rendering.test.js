import test from 'node:test';
import assert from 'node:assert/strict';
import { setupSelection, syncSelection } from '../js/rendering.js';
import { blockElementId, memberElementId, treapElementId } from '../js/model/labels.js';

class FakeElement {
    constructor() { this.classes = new Set(); }
    addClass(classes) {
        for (const value of classes.split(' ')) this.classes.add(value);
        return this;
    }
    removeClass(classes) {
        for (const value of classes.split(' ')) this.classes.delete(value);
        return this;
    }
}

class FakeCy {
    constructor() {
        this.elementsById = new Map();
        this.handlers = new Map();
    }
    getElementById(id) {
        if (!this.elementsById.has(id)) this.elementsById.set(id, new FakeElement());
        return this.elementsById.get(id);
    }
    elements() {
        const elements = [...this.elementsById.values()];
        return {
            removeClass(classes) {
                for (const element of elements) element.removeClass(classes);
                return this;
            },
        };
    }
    on(event, selector, callback) {
        if (callback == null) {
            callback = selector;
            selector = '*';
        }
        this.handlers.set(`${event}:${selector}`, callback);
    }
}

function assertClasses(cy, id, expected) {
    assert.deepEqual([...cy.getElementById(id).classes].sort(), [...expected].sort());
}

function state() {
    const nodes = new Map([1, 4, 8].map(key => [key, { key, btreapLocation: '[6,1]' }]));
    return {
        btreap: {
            value: {
                lookup: key => nodes.get(key) ?? null,
                btreapNodes: new Map([['[6,1]', { treapNodes: new Map([[1, {}], [4, {}]]) }]]),
            },
        },
        selectedKey: { value: null },
        selectedBlockLabel: { value: null },
        selectionSource: { value: null },
        clearSelection() {
            this.selectedKey.value = null;
            this.selectedBlockLabel.value = null;
            this.selectionSource.value = null;
        },
    };
}

test('selection tracks exact selected/counterpart classes and removes stale classes', () => {
    const treapCy = new FakeCy();
    const btreapCy = new FakeCy();
    const appState = state();
    appState.selectedKey.value = 1;
    appState.selectionSource.value = 'treap';
    syncSelection(treapCy, btreapCy, appState);
    assertClasses(treapCy, treapElementId(1), ['is-selected']);
    assertClasses(btreapCy, memberElementId(1), ['is-counterpart']);
    assertClasses(btreapCy, blockElementId('[6,1]'), ['is-counterpart']);

    appState.selectionSource.value = 'btreap';
    syncSelection(treapCy, btreapCy, appState);
    assertClasses(treapCy, treapElementId(1), ['is-counterpart']);
    assertClasses(btreapCy, memberElementId(1), ['is-selected']);

    appState.selectedKey.value = 4;
    appState.selectionSource.value = 'treap';
    syncSelection(treapCy, btreapCy, appState);
    assertClasses(treapCy, treapElementId(1), []);
    assertClasses(btreapCy, memberElementId(1), []);
    assertClasses(treapCy, treapElementId(4), ['is-selected']);

    appState.clearSelection();
    syncSelection(treapCy, btreapCy, appState);
    for (const cy of [treapCy, btreapCy]) {
        for (const element of cy.elementsById.values()) assert.equal(element.classes.size, 0);
    }
});

test('block selection highlights all corresponding Treap members and clears correctly', () => {
    const treapCy = new FakeCy();
    const btreapCy = new FakeCy();
    const appState = state();
    appState.selectedBlockLabel.value = '[6,1]';
    appState.selectionSource.value = 'block';
    syncSelection(treapCy, btreapCy, appState);
    assertClasses(btreapCy, blockElementId('[6,1]'), ['is-selected']);
    for (const key of [1, 4]) {
        assertClasses(treapCy, treapElementId(key), ['is-counterpart']);
        assertClasses(btreapCy, memberElementId(key), ['is-counterpart']);
    }
    appState.clearSelection();
    syncSelection(treapCy, btreapCy, appState);
    for (const cy of [treapCy, btreapCy]) {
        for (const element of cy.elementsById.values()) assert.equal(element.classes.size, 0);
    }
});

test('Cytoscape selection and background handlers update shared state', () => {
    const treapCy = new FakeCy();
    const btreapCy = new FakeCy();
    const appState = state();
    setupSelection(treapCy, btreapCy, appState);
    treapCy.handlers.get('tap:node.treap-node')({ target: { data: () => 7 } });
    assert.equal(appState.selectedKey.value, 7);
    assert.equal(appState.selectionSource.value, 'treap');
    btreapCy.handlers.get('tap:node.member-node')({ target: { data: field => field === 'key' ? 8 : null } });
    assert.equal(appState.selectedKey.value, 8);
    assert.equal(appState.selectedBlockLabel.value, null);
    assert.equal(appState.selectionSource.value, 'btreap');
    btreapCy.handlers.get('tap:node.block-node')({ target: { data: () => '[8,1]' } });
    assert.equal(appState.selectedKey.value, null);
    assert.equal(appState.selectedBlockLabel.value, '[8,1]');
    assert.equal(appState.selectionSource.value, 'block');
    treapCy.handlers.get('tap:*')({ target: treapCy });
    assert.equal(appState.selectedKey.value, null);
    assert.equal(appState.selectedBlockLabel.value, null);
    assert.equal(appState.selectionSource.value, null);
});
