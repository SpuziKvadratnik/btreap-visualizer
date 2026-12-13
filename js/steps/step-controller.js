const MAX_ACTIONS = 1_000_000;
let nextExecutionId = 1;

/** UI-independent interpreter for nested phase/detail generators. */
export class StepController {
    constructor({ onChange = () => {}, onLog = () => {}, onReset = () => {}, captureState = null, restoreState = null } = {}) {
        this.onChange = onChange;
        this.onLog = onLog;
        this.onReset = onReset;
        this.captureState = captureState;
        this.restoreState = restoreState;
        this.frames = [];
        this.active = false;
        this.started = false;
        this.operationResult = undefined;
        this.operationFactory = null;
        this.initialState = null;
        this.detailCount = 0;
        this.macroHistory = [];
        this.lastAffects = null;
        this.nextFrameId = 1;
        this.nextLogId = 1;
        this.batchDepth = 0;
        this.pendingNotification = null;
    }

    makeFrame(iterator, parent, phase, path) {
        return {
            id: this.nextFrameId++,
            iterator,
            parent,
            phase,
            path,
            childCount: 0,
            pendingDetail: null,
        };
    }

    initializeRun(iterator, eventType) {
        this.frames = [this.makeFrame(iterator, null, null, [])];
        this.active = true;
        this.operationResult = undefined;
        this.lastAffects = null;
        this.detailCount = 0;
        this.macroHistory = [];
        this.executionId = nextExecutionId++;
        this.nextLogId = 1;
        this.onReset();
        this.notify(eventType);
        this.settle();
    }

    start(operationOrFactory) {
        if (this.active) throw new Error('Cannot start an operation while another is active');
        const factory = typeof operationOrFactory === 'function'
            ? operationOrFactory : () => operationOrFactory;
        const iterator = factory();
        if (!iterator || typeof iterator.next !== 'function') {
            throw new Error('An operation generator is required');
        }
        this.operationFactory = factory;
        this.initialState = this.captureState ? this.captureState() : null;
        this.started = true;
        this.initializeRun(iterator, 'start');
    }

    get currentMacroFrame() {
        for (let i = this.frames.length - 1; i >= 0; i--) {
            if (this.frames[i].phase?.macro) return this.frames[i];
        }
        return null;
    }

    get currentPhaseLabel() {
        return this.currentMacroFrame?.phase.label ?? null;
    }

    previousTarget(mode) {
        if (mode === 'instant') return 0;
        if (!this.started) return null;
        if (mode === 'detailed') return this.detailCount > 0 ? this.detailCount - 1 : null;
        if (mode !== 'phase') throw new Error(`Unknown step mode: ${mode}`);
        if (this.macroHistory.length === 0) return null;

        const current = this.currentMacroFrame;
        if (!current) {
            const lastIndex = this.macroHistory.length - 1;
            const lastStart = this.macroHistory[lastIndex].startDetailCount;
            if (lastStart < this.detailCount) return lastStart;
            // A completed operation can end with empty phases.  Skip all of
            // them instead of replaying the completed state's final index.
            for (let i = lastIndex - 1; i >= 0; i--) {
                if (this.macroHistory[i].startDetailCount < this.detailCount) {
                    return this.macroHistory[i].startDetailCount;
                }
            }
            return null;
        }
        const index = this.macroHistory.findIndex(entry =>
            entry.path.length === current.path.length && entry.path.every((part, i) => part === current.path[i])
        );
        if (index < 0) throw new Error('Current macro phase is missing from history');
        const currentStart = this.macroHistory[index].startDetailCount;
        if (this.detailCount > currentStart) return currentStart;

        // At a phase boundary, find the previous phase that began strictly
        // before this checkpoint.  Empty phases can share an index and would
        // otherwise cause an infinite rewind to the same state.
        for (let i = index - 1; i >= 0; i--) {
            if (this.macroHistory[i].startDetailCount < currentStart) {
                return this.macroHistory[i].startDetailCount;
            }
        }
        return null;
    }

    replay(targetDetailCount) {
        if (!this.started || !this.operationFactory) throw new Error('No operation is available to rewind');
        if (typeof this.restoreState !== 'function') throw new Error('State restoration is not configured');
        if (!Number.isInteger(targetDetailCount) || targetDetailCount < 0 || targetDetailCount > this.detailCount) {
            throw new Error(`Invalid rewind target: ${targetDetailCount}`);
        }
        return this.batched(() => {
            this.restoreState(this.initialState);
            this.initializeRun(this.operationFactory(), 'replay');
            this.guarded(() => {
                if (this.detailCount === targetDetailCount || !this.active) return 'replayed';
                this.nextDetailed();
                return null;
            });
            if (this.detailCount !== targetDetailCount) {
                throw new Error(`Operation ended before rewind target ${targetDetailCount}`);
            }
            return 'replayed';
        });
    }

    addLog(step, path, type) {
        this.onLog({
            id: `${this.executionId}:${this.nextLogId++}`,
            text: `${path.join('.')} ${step.label}`,
            level: Math.max(0, this.frames.length - 1),
            type,
            path,
        });
    }

    /**
     * Advance to one controller action.  With bufferDetails=true, a detail is
     * evaluated but retained without applying or logging it.  This lookahead
     * lets us detect operation completion without an extra user click.
     */
    advanceOne(bufferDetails = false) {
        if (!this.active) throw new Error('No operation is active');
        if (!this.frames.length) throw new Error('Active operation has no frames');
        const frame = this.frames[this.frames.length - 1];
        if (bufferDetails && frame.pendingDetail) return 'buffered';

        const result = frame.pendingDetail
            ? { done: false, value: frame.pendingDetail.step }
            : frame.iterator.next();
        if (result.done) {
            this.frames.pop();
            if (frame.parent == null) {
                this.active = false;
                this.operationResult = result.value;
                this.notify('complete');
                return 'complete';
            }
            this.notify('frameEnd', false);
            return 'frameEnd';
        }

        const step = result.value;
        if (!step || !['phase', 'detail'].includes(step.type)) throw new Error('Invalid generated step');
        let pendingDetail = frame.pendingDetail;
        if (!pendingDetail) {
            frame.childCount++;
            pendingDetail = { step, path: [...frame.path, frame.childCount] };
        }

        if (step.type === 'phase') {
            frame.pendingDetail = null;
            if (!step.body || typeof step.body[Symbol.iterator] !== 'function') {
                throw new Error(`Phase "${step.label}" has no iterator body`);
            }
            this.frames.push(this.makeFrame(
                step.body[Symbol.iterator](), frame, step, pendingDetail.path
            ));
            if (step.macro) {
                this.macroHistory.push({ path: [...pendingDetail.path], startDetailCount: this.detailCount });
            }
            this.addLog(step, pendingDetail.path, 'phase');
            if (step.affects) this.lastAffects = step.affects;
            this.notify('phaseStart', false);
            return 'phaseStart';
        }

        if (bufferDetails) {
            frame.pendingDetail = pendingDetail;
            return 'buffered';
        }

        frame.pendingDetail = null;
        step.apply();
        this.detailCount++;
        this.addLog(step, pendingDetail.path, 'detail');
        this.lastAffects = step.affects ?? null;
        this.notify('detail');
        return 'detail';
    }

    settle() {
        return this.guarded(() => {
            if (!this.active) return 'complete';
            const event = this.advanceOne(true);
            if (event === 'buffered' || event === 'complete') return event;
            return null;
        });
    }

    guarded(action) {
        let count = 0;
        while (count < MAX_ACTIONS) {
            count++;
            const event = action();
            if (event != null) return event;
        }
        throw new Error(`Operation exceeded ${MAX_ACTIONS} controller actions`);
    }

    batched(action) {
        this.batchDepth++;
        try {
            return action();
        } finally {
            this.batchDepth--;
            if (this.batchDepth === 0 && this.pendingNotification) {
                const pending = this.pendingNotification;
                this.pendingNotification = null;
                this.onChange(pending);
            }
        }
    }

    notify(type, affectsRendering = true) {
        const previousRender = this.pendingNotification?.affectsRendering ?? false;
        const event = {
            type,
            affectsRendering: affectsRendering || previousRender,
            active: this.active,
            result: this.operationResult,
            affects: this.lastAffects,
        };
        if (this.batchDepth > 0) {
            this.pendingNotification = event;
            return;
        }
        this.onChange(event);
    }

    nextDetailed() {
        const event = this.guarded(() => {
            const action = this.advanceOne(false);
            if (action === 'frameEnd' || action === 'phaseStart') return null;
            return action;
        });
        if (event === 'detail') this.settle();
        return event;
    }

    nextPhase() {
        return this.batched(() => {
            const target = this.currentMacroFrame;
            const event = this.guarded(() => {
                if (!this.active) return 'complete';
                const action = this.advanceOne(false);
                if (action === 'complete') return 'complete';
                if (target && !this.frames.includes(target)) return 'phase';
                return null;
            });
            if (event === 'phase') this.settle();
            return event;
        });
    }

    finishPhase() { return this.nextPhase(); }

    finishOperation() {
        return this.batched(() => this.guarded(() => {
            if (!this.active) return 'complete';
            const event = this.advanceOne(false);
            return event === 'complete' ? 'complete' : null;
        }));
    }
}
