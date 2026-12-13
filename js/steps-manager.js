import { StepController } from './steps/step-controller.js';

const { ref } = Vue;

export function getStepsManager(renderCy, {
    captureState = null,
    restoreState = null,
    setAction = () => {},
    clearSelection = () => {},
} = {}) {
    const stepLogs = ref([]);
    const stepping = ref(false);
    const lastAffects = ref(null);
    const operationResult = ref(undefined);
    const currentPhaseLabel = ref(null);
    const logHistories = new WeakMap();
    const operationActions = new WeakMap();
    const previousControllers = [];
    const redoControllers = [];
    const hasNextStep = ref(false);

    function syncView(event = { affectsRendering: true, type: 'sync' }) {
        stepLogs.value = logHistories.get(controller) ?? [];
        stepping.value = controller.active;
        operationResult.value = controller.operationResult;
        lastAffects.value = controller.lastAffects;
        currentPhaseLabel.value = controller.currentPhaseLabel;
        hasNextStep.value = controller.active || redoControllers.length > 0;
        if (event.affectsRendering || event.type === 'start') renderCy({ event });
    }

    function createController() {
        let instance;
        instance = new StepController({
            captureState,
            restoreState,
            onReset() {
                const logs = [];
                logHistories.set(instance, logs);
                if (instance === controller) stepLogs.value = logs;
            },
            onLog(log) {
                const logs = logHistories.get(instance);
                if (instance === controller) {
                    if (stepLogs.value !== logs) stepLogs.value = logs;
                    // Appending through Vue's reactive ref also appends to the
                    // shared raw history, exactly once, and notifies the view.
                    stepLogs.value.push(log);
                } else {
                    logs.push(log);
                }
            },
            onChange(event) {
                if (instance === controller) syncView(event);
            },
        });
        logHistories.set(instance, []);
        return instance;
    }

    let controller = createController();

    function startOperation(operationOrFactory, action) {
        if (controller.active) throw new Error('Cannot start steps while busy');
        redoControllers.length = 0;
        if (controller.started) previousControllers.push(controller);
        controller = createController();
        operationActions.set(controller, action);
        setAction(action);
        controller.start(operationOrFactory);
    }

    function nextStep(mode) {
        if (!controller.active && redoControllers.length > 0) {
            if (controller.started) previousControllers.push(controller);
            const next = redoControllers.pop();
            switchController(next);
            next.replay(0);
        }
        if (mode === 'instant') return finishOperation();
        if (mode === 'phase') return controller.nextPhase();
        if (mode === 'detailed') return controller.nextDetailed();
        throw new Error(`Unknown step mode: ${mode}`);
    }

    function finishOperation() { return controller.finishOperation(); }

    function switchController(next) {
        controller = next;
        setAction(operationActions.get(controller) ?? null);
        syncView();
    }

    function previousStep(mode) {
        if (!controller.started) return;
        clearSelection();
        if (mode === 'instant') {
            if (previousControllers.length > 0) {
                redoControllers.push(controller);
                // The current operation's initial snapshot is the previous
                // operation's completed state, so no replay is needed here.
                restoreState(controller.initialState);
                switchController(previousControllers.pop());
            } else {
                controller.replay(0);
            }
            return;
        }

        let target = controller.previousTarget(mode);
        if (target == null) {
            if (previousControllers.length > 0) {
                redoControllers.push(controller);
                switchController(previousControllers.pop());
                target = controller.previousTarget(mode);
            }
            // With no earlier operation, rewind to the beginning of this one.
            controller.replay(target ?? 0);
        } else {
            controller.replay(target);
        }
    }

    function resetOperations() {
        previousControllers.length = 0;
        redoControllers.length = 0;
        controller = createController();
        setAction(null);
        syncView();
    }

    return {
        stepLogs,
        stepping,
        lastAffects,
        operationResult,
        currentPhaseLabel,
        hasNextStep,
        startOperation,
        nextStep,
        finishOperation,
        previousStep,
        resetOperations,
    };
}
