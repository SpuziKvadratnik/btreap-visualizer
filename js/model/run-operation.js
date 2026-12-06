import assert from 'node:assert/strict';

/** Exhaust an operation generator without Vue or rendering (tests only). */
export function runOperation(iterator) {
    let result = iterator.next();
    while (!result.done) {
        const step = result.value;
        if (step.type === 'phase') {
            runOperation(step.body[Symbol.iterator]());
        } else {
            assert.equal(step.type, 'detail');
            step.apply();
        }
        result = iterator.next();
    }
    return result.value;
}
