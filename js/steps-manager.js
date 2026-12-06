import { StepController } from './steps/step-controller.js';

const { ref } = Vue;

export function getStepsManager(renderCy) {
    const stepLogs = ref([]);
    const stepping = ref(false);
    const lastAffects = ref(null);
    const operationResult = ref(undefined);
    const currentPhaseLabel = ref(null);

    const controller = new StepController({
        onLog(log) {
            stepLogs.value.push(log);
        },
        onChange(event) {
            stepping.value = controller.active;
            operationResult.value = controller.operationResult;
            lastAffects.value = controller.lastAffects;
            currentPhaseLabel.value = controller.currentPhaseLabel;
            if (event.affectsRendering || event.type === 'start') renderCy({ event });
        },
    });

    function startOperation(iterator) {
        if (controller.active) throw new Error('Cannot start steps while busy');
        stepLogs.value = [];
        controller.start(iterator);
    }

    function nextStep(mode) {
        if (mode === 'phase') return controller.nextPhase();
        if (mode === 'detailed') return controller.nextDetailed();
        throw new Error(`Unknown step mode: ${mode}`);
    }

    function finish(mode) {
        if (mode === 'phase') return controller.finishOperation();
        if (mode === 'detailed') return controller.finishPhase();
        throw new Error(`Unknown step mode: ${mode}`);
    }

    function finishOperation() { return controller.finishOperation(); }

    return {
        stepLogs,
        stepping,
        lastAffects,
        operationResult,
        currentPhaseLabel,
        startOperation,
        nextStep,
        finish,
        finishOperation,
    };
}
