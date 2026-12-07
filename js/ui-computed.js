import { validKey } from './btreap-manager.js';
import { selectStepLogs } from './log-display.js';

const { computed } = Vue;

export function getUIComputed(appState, manager, steps) {
    const statusText = computed(() => {
        if (steps.stepping.value) {
            return steps.currentPhaseLabel.value
                ? `${steps.currentPhaseLabel.value}…`
                : 'Operation ready.';
        }
        if (appState.notice.value) return appState.notice.value;
        if (steps.operationResult.value === true && appState.lastAction.value) {
            return `${appState.lastAction.value.type === 'insert' ? 'Insertion' : 'Deletion'} complete.`;
        }
        return 'Select an operation.';
    });

    const canInsert = computed(() => !manager.isBusy() && validKey(appState.keyInput.value));
    const canDelete = computed(() => !manager.isBusy() && validKey(appState.keyInput.value));
    const finishButtonText = computed(() => appState.stepMode.value === 'detailed'
        ? 'Finish phase' : 'Finish operation');
    const visibleLogs = computed(() => selectStepLogs(
        steps.stepLogs.value,
        appState.logMode.value,
        appState.lastAction.value,
        steps.operationResult.value === true,
    ));

    return {
        statusText,
        canInsert,
        canDelete,
        finishButtonText,
        visibleLogs,
    };
}
