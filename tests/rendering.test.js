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
        this.collection = new FakeElement();
        this.handlers = new Map();
    }
    getElementById(id) {
        if (!this.elementsById.has(id)) this.elementsById.set(id, new FakeElement());
        return this.elementsById.get(id);
    }
    elements() { return this.collection; }
    on(event, selector, callback) { this.handlers.set(`${event}:${selector}`, callback); }
}

function state() {
    return {
        btreap: { value: model() },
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

function model() {
    return {
        lookup: key => ({ key, btreapLocation: '[6,1]' }),
        btreapNodes: new Map([['[6,1]', { treapNodes: new Map([[1, {}], [4, {}]]) }]]),
    };
}

test('selection has one selected element and one coordinated counterpart', () => {
    const treapCy = new FakeCy();
    const btreapCy = new FakeCy();
    const appState = state();
    appState.selectedKey.value = 1;
    appState.selectionSource.value = 'treap';
    syncSelection(treapCy, btreapCy, appState);
    assert(treapCy.getElementById(treapElementId(1)).classes.has('is-selected'));
    assert(btreapCy.getElementById(memberElementId(1)).classes.has('is-counterpart'));
    assert(btreapCy.getElementById(blockElementId('[6,1]')).classes.has('is-counterpart'));

    appState.selectionSource.value = 'btreap';
    syncSelection(treapCy, btreapCy, appState);
    assert(treapCy.getElementById(treapElementId(1)).classes.has('is-counterpart'));
    assert(btreapCy.getElementById(memberElementId(1)).classes.has('is-selected'));
});

test('block selection highlights all corresponding Treap members', () => {
    const treapCy = new FakeCy();
    const btreapCy = new FakeCy();
    const appState = state();
    appState.selectedBlockLabel.value = '[6,1]';
    appState.selectionSource.value = 'block';
    syncSelection(treapCy, btreapCy, appState);
    assert(btreapCy.getElementById(blockElementId('[6,1]')).classes.has('is-selected'));
    for (const key of [1, 4]) {
        assert(treapCy.getElementById(treapElementId(key)).classes.has('is-counterpart'));
        assert(btreapCy.getElementById(memberElementId(key)).classes.has('is-counterpart'));
    }
});

test('Cytoscape selection handlers update shared selection state', () => {
    const treapCy = new FakeCy();
    const btreapCy = new FakeCy();
    const appState = state();
    setupSelection(treapCy, btreapCy, appState);
    treapCy.handlers.get('tap:node.treap-node')({ target: { data: () => 7 } });
    assert.equal(appState.selectedKey.value, 7);
    assert.equal(appState.selectionSource.value, 'treap');
    btreapCy.handlers.get('tap:node.member-node')({ target: { data: field => field === 'key' ? 8 : '[8,1]' } });
    assert.equal(appState.selectedKey.value, 8);
    assert.equal(appState.selectedBlockLabel.value, null);
    assert.equal(appState.selectionSource.value, 'btreap');
    btreapCy.handlers.get('tap:node.block-node')({ target: { data: () => '[8,1]' } });
    assert.equal(appState.selectedKey.value, null);
    assert.equal(appState.selectedBlockLabel.value, '[8,1]');
});
