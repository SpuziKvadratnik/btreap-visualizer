import { BTreap } from './model/btreap.js';

export function validKey(value) {
    return value !== null && value !== undefined && value !== '' && Number.isSafeInteger(Number(value));
}

export function getBTreapManager(appState, stepsManager) {
    function isBusy() { return stepsManager.stepping.value; }

    function parsedKey() {
        if (!validKey(appState.keyInput.value)) {
            appState.notice.value = 'Enter an integer key first.';
            return null;
        }
        return Number(appState.keyInput.value);
    }

    function insert() {
        if (isBusy()) return;
        const key = parsedKey();
        if (key == null) return;
        if (appState.btreap.value.lookup(key)) {
            appState.notice.value = `Key ${key} is already present.`;
            return;
        }
        appState.notice.value = null;
        appState.lastAction.value = { type: 'insert', key };
        appState.clearSelection();
        stepsManager.startOperation(() => appState.btreap.value.insert(key), { type: 'insert', key });
        if (appState.stepMode.value === 'instant') stepsManager.finishOperation();
    }

    function deleteKey() {
        if (isBusy()) return;
        const key = parsedKey();
        if (key == null) return;
        if (!appState.btreap.value.lookup(key)) {
            appState.notice.value = `Key ${key} is not present.`;
            return;
        }
        appState.notice.value = null;
        appState.lastAction.value = { type: 'delete', key };
        appState.clearSelection();
        stepsManager.startOperation(() => appState.btreap.value.delete(key), { type: 'delete', key });
        if (appState.stepMode.value === 'instant') stepsManager.finishOperation();
    }

    function nextStep() {
        if (!isBusy()) return;
        appState.notice.value = null;
        if (appState.stepMode.value === 'instant') {
            stepsManager.finishOperation();
            return;
        }
        stepsManager.nextStep(appState.stepMode.value);
    }

    function finish() {
        if (!isBusy()) return;
        appState.notice.value = null;
        if (appState.stepMode.value === 'instant') {
            stepsManager.finishOperation();
            return;
        }
        stepsManager.finish(appState.stepMode.value);
    }

    function previousStep() {
        if (!appState.btreap.value.treapRoot) return;
        appState.notice.value = null;
        stepsManager.previousStep(appState.stepMode.value);
    }

    function resetBtreap() {
        if (isBusy()) return;
        const alpha = Number(appState.alphaInput.value);
        if (!Number.isInteger(alpha) || alpha <= 2) {
            appState.notice.value = 'Alpha must be an integer greater than 2.';
            return;
        }
        if (appState.btreap.value.treapRoot && !confirm('Reset the current B-treap?')) return;
        appState.replaceBTreap(new BTreap(alpha));
        appState.clearSelection();
        appState.notice.value = `Created an empty B-treap with alpha = ${alpha}.`;
        appState.lastAction.value = null;
        stepsManager.resetOperations();
    }

    return {
        isBusy,
        insert,
        deleteKey,
        previousStep,
        nextStep,
        finish,
        resetBtreap,
    };
}
