import { initAppState } from './app-state.js';
import { getBTreapManager } from './btreap-manager.js';
import * as C from './constants.js';
import { BTREAP_CY_STYLE, TREAP_CY_STYLE } from './cy-styles.js';
import {
    renderBTreap,
    renderTreap,
    setupSelection,
    syncSelection,
} from './rendering.js';
import { getStepsManager } from './steps-manager.js';
import { getUIComputed } from './ui-computed.js';

const { createApp, onMounted, watch } = Vue;

createApp({
    setup() {
        const appState = initAppState();
        const stepsManager = getStepsManager(renderCy, {
            captureState: () => appState.btreap.value.clone(),
            restoreState: snapshot => appState.replaceBTreap(snapshot.clone()),
            setAction: action => { appState.lastAction.value = action; },
            clearSelection: appState.clearSelection,
        });
        const manager = getBTreapManager(appState, stepsManager);
        const ui = getUIComputed(appState, manager, stepsManager);

        let treapCy = null;
        let btreapCy = null;

        function createCytoscape(container, style) {
            return cytoscape({
                container,
                minZoom: 0.04,
                maxZoom: 4,
                style,
                layout: { name: 'preset' },
                boxSelectionEnabled: false,
            });
        }

        function renderCy({ preserveViewport = false } = {}) {
            if (!treapCy || !btreapCy) return;
            const treapViewport = preserveViewport
                ? { zoom: treapCy.zoom(), pan: { ...treapCy.pan() } }
                : null;
            const btreapViewport = preserveViewport
                ? { zoom: btreapCy.zoom(), pan: { ...btreapCy.pan() } }
                : null;

            renderTreap(appState, treapCy, stepsManager.lastAffects.value, { fit: !preserveViewport });
            renderBTreap(appState, btreapCy, stepsManager.lastAffects.value, { fit: !preserveViewport });

            if (preserveViewport) {
                treapCy.viewport(treapViewport);
                btreapCy.viewport(btreapViewport);
            }
            syncSelection(treapCy, btreapCy, appState);
        }

        watch(() => appState.advancedView.value, () => renderCy({ preserveViewport: true }));
        watch(() => appState.btreap.value, () => renderCy());
        watch(() => appState.stepMode.value, mode => {
            if (mode === 'instant' && stepsManager.stepping.value) stepsManager.finishOperation();
        });
        watch([
            () => appState.selectedKey.value,
            () => appState.selectedBlockLabel.value,
            () => appState.selectionSource.value,
        ], () => {
            if (treapCy && btreapCy) syncSelection(treapCy, btreapCy, appState);
        });

        onMounted(() => {
            treapCy = createCytoscape(document.getElementById(C.TREAP_CY_DOM), TREAP_CY_STYLE);
            btreapCy = createCytoscape(document.getElementById(C.BTREAP_CY_DOM), BTREAP_CY_STYLE);
            setupSelection(treapCy, btreapCy, appState);
            renderCy();

            const resizeObserver = new ResizeObserver(() => {
                treapCy.resize();
                btreapCy.resize();
                treapCy.fit(undefined, C.CY_PADDING);
                btreapCy.fit(undefined, C.CY_PADDING);
            });
            resizeObserver.observe(document.getElementById(C.TREAP_CY_DOM));
            resizeObserver.observe(document.getElementById(C.BTREAP_CY_DOM));
        });

        return {
            ...appState,
            ...stepsManager,
            ...manager,
            ...ui,
        };
    },
}).mount('#app');
