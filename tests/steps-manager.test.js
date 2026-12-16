import test from 'node:test';
import assert from 'node:assert/strict';

// The manager only needs Vue's ref wrapper; model and history tests do not
// require a browser or Vue's component runtime.
globalThis.Vue = { ref: value => ({ value }) };
const { getStepsManager } = await import('../js/steps-manager.js');
const { BTreap } = await import('../js/model/btreap.js');
const { assertMatchesDefinition } = await import('./oracle.js');

function setup() {
    let tree = new BTreap(3);
    let action = null;
    const manager = getStepsManager(() => {}, {
        captureState: () => tree.clone(),
        restoreState: snapshot => { tree = snapshot.clone(); },
        setAction: value => { action = value; },
    });
    return {
        manager,
        tree: () => tree,
        action: () => action,
    };
}

function insert(state, key) {
    state.manager.startOperation(() => state.tree().insert(key), { type: 'insert', key });
    state.manager.finishOperation();
}

function assertKeys(state, expected) {
    const keys = [];
    function collect(node) {
        if (!node) return;
        collect(node.left);
        keys.push(node.key);
        collect(node.right);
    }
    collect(state.tree().treapRoot);
    assert.deepEqual(keys, expected);
}

function drain(state, mode) {
    let steps = 0;
    while (state.manager.hasNextStep.value) {
        assert(steps++ < 10_000, 'Forward history did not terminate');
        state.manager.nextStep(mode);
    }
}

test('instant undo retains and redoes whole operations in chronological order', () => {
    const state = setup();
    for (const key of [1, 2, 3]) insert(state, key);
    state.manager.previousStep('instant');
    assertKeys(state, [1, 2]);
    assert.equal(state.manager.hasNextStep.value, true);
    assert.equal(state.action().key, 2);
    state.manager.nextStep('instant');
    assertKeys(state, [1, 2, 3]);
    assert.equal(state.manager.hasNextStep.value, false);

    state.manager.previousStep('instant');
    state.manager.previousStep('instant');
    assertKeys(state, [1]);
    state.manager.nextStep('instant');
    assertKeys(state, [1, 2]);
    assert.equal(state.manager.hasNextStep.value, true);
    state.manager.nextStep('instant');
    assertKeys(state, [1, 2, 3]);
    assert.equal(state.manager.hasNextStep.value, false);
    assertMatchesDefinition(state.tree(), 'instant undo/redo sequence');
});

test('phase and detailed undo can be continued after completion', () => {
    const state = setup();
    for (const key of [1, 2, 3]) insert(state, key);
    state.manager.previousStep('phase');
    assert.equal(state.manager.hasNextStep.value, true);
    state.manager.nextStep('phase');
    assertKeys(state, [1, 2, 3]);
    assert.equal(state.manager.hasNextStep.value, false);

    state.manager.previousStep('detailed');
    assert.equal(state.manager.hasNextStep.value, true);
    state.manager.nextStep('detailed');
    assertKeys(state, [1, 2, 3]);
    assert.equal(state.manager.hasNextStep.value, false);
    assertMatchesDefinition(state.tree(), 'phase and detailed undo/redo');
});

test('repeated phase undo skips empty checkpoints and still supports forward replay', () => {
    const state = setup();
    for (const key of [1, 2, 3]) insert(state, key);
    const phases = [];
    for (let index = 0; index < 6; index++) {
        state.manager.previousStep('phase');
        phases.push(state.manager.currentPhaseLabel.value);
    }
    assert.deepEqual(phases, [
        'Update abstract child and parent pointers',
        'Rebuild the top level of the B-treap',
        'Assign leader and perform promotions',
        'Update ancestor sizes',
        'Restore Treap heap order',
        'Insert 3 as a Treap leaf',
    ]);
    // Crossing into the preceding operation must not become stuck either.
    state.manager.previousStep('phase');
    assert.equal(state.manager.currentPhaseLabel.value, 'Update abstract child and parent pointers');
    drain(state, 'phase');
    assertKeys(state, [1, 2, 3]);
    assertMatchesDefinition(state.tree(), 'repeated phase undo over empty phases');
});

test('forward operations continue across operation boundaries in every mode', () => {
    for (const mode of ['phase', 'detailed']) {
        const state = setup();
        for (const key of [1, 2, 3, 4]) insert(state, key);
        state.manager.previousStep('instant');
        assertKeys(state, [1, 2, 3]);
        state.manager.previousStep(mode);
        assert.equal(state.manager.hasNextStep.value, true);
        drain(state, mode);
        assertKeys(state, [1, 2, 3, 4]);
        assertMatchesDefinition(state.tree(), `cross-boundary ${mode} undo/redo`);
    }
});

test('starting a new operation clears forward history instead of replaying it', () => {
    const state = setup();
    for (const key of [1, 2, 3]) insert(state, key);
    state.manager.previousStep('instant');
    assertKeys(state, [1, 2]);
    insert(state, 9);
    assertKeys(state, [1, 2, 9]);
    assert.equal(state.manager.hasNextStep.value, false);
    assert.equal(state.tree().lookup(3), null);
    assertMatchesDefinition(state.tree(), 'new operation discards redo branch');
});
