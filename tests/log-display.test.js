import test from 'node:test';
import assert from 'node:assert/strict';
import { selectStepLogs } from '../js/log-display.js';

const logs = [
    { id: 1, type: 'phase', path: [1], level: 0, text: '1 First phase' },
    { id: 2, type: 'detail', path: [1, 1], level: 1, text: '1.1 First detail' },
    { id: 3, type: 'phase', path: [1, 2], level: 1, text: '1.2 Nested phase' },
    { id: 4, type: 'detail', path: [1, 2, 1], level: 2, text: '1.2.1 Nested detail' },
    { id: 5, type: 'phase', path: [2], level: 0, text: '2 Second phase' },
];

test('phase log mode shows only top-level phases', () => {
    const visible = selectStepLogs(logs, 'phase', { type: 'insert', key: 5 }, true);
    assert.deepEqual(visible.map(log => log.text), ['1 First phase', '2 Second phase']);
});

test('detailed log mode retains phases and every substep', () => {
    assert.equal(selectStepLogs(logs, 'detailed', { type: 'insert', key: 5 }, true), logs);
});

test('instant log mode shows exactly one completed operation summary', () => {
    const visible = selectStepLogs(logs, 'instant', { type: 'insert', key: 5 }, true);
    assert.equal(visible.length, 1);
    assert.equal(visible[0].text, 'performed insert on key 5');
    assert.equal(visible[0].level, 0);
});

test('instant log mode distinguishes active operations and empty histories', () => {
    assert.equal(selectStepLogs(logs, 'instant', { type: 'delete', key: -3 }, false)[0].text,
        'performing delete on key -3');
    assert.deepEqual(selectStepLogs(logs, 'instant', null, false), []);
    assert.throws(() => selectStepLogs(logs, 'invalid', null, false));
});
