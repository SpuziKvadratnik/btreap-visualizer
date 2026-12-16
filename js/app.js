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

        function fitPanels() {
            for (const cy of [treapCy, btreapCy]) {
                cy.resize();
                cy.fit(undefined, C.CY_PADDING);
            }
        }

        // Wait for Vue to finish sizing the panels and fit once per action,
        // including steps that only update the log.
        let fitPending = false;
        function scheduleFit() {
            if (fitPending) return;
            fitPending = true;
            Vue.nextTick(() => {
                fitPending = false;
                fitPanels();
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

            renderTreap(appState, treapCy, stepsManager.lastAffects.value, { fit: false });
            renderBTreap(appState, btreapCy, stepsManager.lastAffects.value, { fit: false });

            if (preserveViewport) {
                treapCy.viewport(treapViewport);
                btreapCy.viewport(btreapViewport);
            } else {
                scheduleFit();
            }
            syncSelection(treapCy, btreapCy, appState);
        }

        watch(() => appState.advancedView.value, () => renderCy({ preserveViewport: true }));
        watch(appState.normalizePriorities, () => {
            if (appState.advancedView.value) renderCy({ preserveViewport: true });
        });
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

            const resizeObserver = new ResizeObserver(fitPanels);
            resizeObserver.observe(document.getElementById(C.TREAP_CY_DOM));
            resizeObserver.observe(document.getElementById(C.BTREAP_CY_DOM));
        });

        return {
            ...appState,
            ...stepsManager,
            ...manager,
            insert() { manager.insert(); scheduleFit(); },
            deleteKey() { manager.deleteKey(); scheduleFit(); },
            nextStep() { manager.nextStep(); scheduleFit(); },
            previousStep() { manager.previousStep(); scheduleFit(); },
            ...ui,
        };
    },
}).mount('#app');
