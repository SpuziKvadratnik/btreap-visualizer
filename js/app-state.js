import { BTreap } from './model/btreap.js';
import { DEFAULT_ALPHA } from './constants.js';

const { ref, shallowRef, markRaw } = Vue;

export function initAppState() {
    const canvas = document.createElement('canvas');
    const btreap = shallowRef(markRaw(new BTreap(DEFAULT_ALPHA)));

    function replaceBTreap(tree) {
        btreap.value = markRaw(tree);
    }

    function clearSelection() {
        selectedKey.value = null;
        selectedBlockLabel.value = null;
        selectionSource.value = null;
    }

    const selectedKey = ref(null);
    const selectedBlockLabel = ref(null);
    const selectionSource = ref(null);

    return {
        btreap,
        replaceBTreap,
        alphaInput: ref(DEFAULT_ALPHA),
        keyInput: ref(null),
        selectedKey,
        selectedBlockLabel,
        selectionSource,
        clearSelection,
        advancedView: ref(false),
        normalizePriorities: ref(true),
        showPriorityTip: ref(false),
        stepMode: ref('instant'),
        logMode: ref('phase'),
        notice: ref(null),
        lastAction: ref(null),
        ctx: canvas.getContext('2d'),
    };
}
