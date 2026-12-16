import test from 'node:test';
import assert from 'node:assert/strict';
import { BTreap } from '../js/model/btreap.js';
import { runOperation } from '../js/model/run-operation.js';
import { StepController } from '../js/steps/step-controller.js';
import { phase, detail } from '../js/steps/step-types.js';
import { assertMatchesDefinition, mulberry32, snapshot } from './oracle.js';

function syntheticOperation(values, events) {
    function* first() {
        yield detail('a1', () => { values.push(1); events.push(1); });
        yield detail('a2', () => { values.push(2); events.push(2); });
    }
    function* second() {
        yield detail('b1', () => { values.push(3); events.push(3); });
    }
    return (function* () {
        yield phase('A', first(), { macro: true });
        yield phase('B', second(), { macro: true });
        return 'done';
    })();
}

test('detailed stepping executes one detail and phase stepping executes one macro phase', () => {
    const values = [];
    const events = [];
    const controller = new StepController();
    controller.start(syntheticOperation(values, events));
    controller.nextDetailed();
    assert.deepEqual(values, [1]);
    controller.nextPhase();
    assert.deepEqual(values, [1, 2]);
    assert.equal(controller.active, true);
    controller.nextPhase();
    assert.deepEqual(values, [1, 2, 3]);
    assert.equal(controller.active, false);
    assert.equal(controller.operationResult, 'done');
    assert.deepEqual(events, [1, 2, 3]);
});

test('finish phase does not enter the following phase', () => {
    const values = [];
    const controller = new StepController();
    controller.start(syntheticOperation(values, []));
    controller.nextDetailed();
    controller.finishPhase();
    assert.deepEqual(values, [1, 2]);
    assert.equal(controller.active, true);
    controller.nextDetailed();
    assert.deepEqual(values, [1, 2, 3]);
    assert.equal(controller.active, false);
});

test('finish operation drains all remaining phases and returns the result', () => {
    const values = [];
    const controller = new StepController();
    controller.start(syntheticOperation(values, []));
    controller.nextDetailed();
    assert.deepEqual(values, [1]);
    controller.finishOperation();
    assert.deepEqual(values, [1, 2, 3]);
    assert.equal(controller.active, false);
    assert.equal(controller.operationResult, 'done');
});

test('phase execution batches change notifications', () => {
    let notifications = 0;
    const controller = new StepController({ onChange: () => notifications++ });
    controller.start(syntheticOperation([], []));
    notifications = 0;
    controller.nextPhase();
    assert.equal(notifications, 1);
});

test('replay restores detailed and phase checkpoints and allows continued execution', () => {
    const values = [];
    const logs = [];
    const controller = new StepController({
        captureState: () => [...values],
        restoreState: snapshot => values.splice(0, values.length, ...snapshot),
        onReset: () => { logs.length = 0; },
        onLog: log => logs.push(log),
    });
    controller.start(() => syntheticOperation(values, []));
    controller.nextDetailed();
    assert.deepEqual(values, [1]);
    controller.replay(controller.previousTarget('detailed'));
    assert.deepEqual(values, []);
    controller.nextDetailed();
    controller.nextPhase();
    assert.deepEqual(values, [1, 2]);
    controller.replay(controller.previousTarget('phase'));
    assert.deepEqual(values, []);
    controller.nextPhase();
    controller.finishOperation();
    assert.deepEqual(values, [1, 2, 3]);
    controller.replay(controller.previousTarget('detailed'));
    assert.deepEqual(values, [1, 2]);
    controller.finishOperation();
    assert.deepEqual(values, [1, 2, 3]);
    assert.equal(controller.operationResult, 'done');
    assert.equal(logs.at(-1).text, '2.1 b1');
});

test('detailed logs distinguish changes from unchanged values and replay consistently', () => {
    let tree = new BTreap(3);
    for (const key of [1, 2]) runOperation(tree.insert(key));
    const messages = [];
    const controller = new StepController({
        captureState: () => tree.clone(),
        restoreState: snapshot => { tree = snapshot.clone(); },
        onLog: entry => messages.push(entry.text),
        onReset: () => { messages.length = 0; },
    });
    controller.start(() => tree.insert(3));
    controller.finishOperation();
    const original = [...messages];
    assert.ok(messages.some(text => text.endsWith('Update size of node 3 from (0, 1) to (0, 2)')));
    assert.ok(messages.some(text => text.endsWith('Keep size of node 2 at (0, 1)')));
    assert.ok(messages.some(text => text.endsWith('Update leader of node 3 from NIL to 1')));
    controller.replay(controller.previousTarget('phase'));
    controller.finishOperation();
    assert.deepEqual(messages, original);
});

test('rewinding a real Btreap operation produces the same final state as direct execution', () => {
    let tree = new BTreap(3);
    for (let key = 1; key <= 16; key++) runOperation(tree.insert(key));
    const reference = tree.clone();
    const controller = new StepController({
        captureState: () => tree.clone(),
        restoreState: snapshot => { tree = snapshot.clone(); },
    });
    controller.start(() => tree.insert(17));
    controller.nextPhase();
    controller.nextDetailed();
    controller.nextDetailed();
    controller.replay(controller.previousTarget('phase'));
    controller.nextDetailed();
    controller.replay(controller.previousTarget('detailed'));
    controller.finishOperation();
    runOperation(reference.insert(17));
    assert.deepEqual(snapshot(tree), snapshot(reference));
    assertMatchesDefinition(tree, 'real operation after mixed rewinds');
});

test('mixed controller modes and direct execution produce identical valid B-treaps', () => {
    for (let seed = 0; seed < 5; seed++) {
        const rng = mulberry32(9000 + seed);
        const stepped = new BTreap(3);
        const direct = new BTreap(3);
        const keys = new Set();
        for (let operation = 0; operation < 60; operation++) {
            const key = Math.floor(rng() * 60) - 20;
            const inserting = keys.size === 0 || rng() < 0.55;
            const actualIterator = inserting ? stepped.insert(key) : stepped.delete(key);
            const controller = new StepController();
            controller.start(actualIterator);
            while (controller.active) {
                const choice = rng();
                if (choice < 0.4) controller.nextDetailed();
                else if (choice < 0.75) controller.nextPhase();
                else controller.finishOperation();
            }
            const expected = inserting ? runOperation(direct.insert(key)) : runOperation(direct.delete(key));
            assert.equal(controller.operationResult, expected);
            if (expected) inserting ? keys.add(key) : keys.delete(key);
            assertMatchesDefinition(stepped, `mixed seed=${seed} operation=${operation}`);
            assertMatchesDefinition(direct, `direct seed=${seed} operation=${operation}`);
        }
    }
});
