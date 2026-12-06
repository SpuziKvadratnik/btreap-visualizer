const MAX_ACTIONS = 1_000_000;

/** UI-independent interpreter for nested phase/detail generators. */
export class StepController {
    constructor({ onChange = () => {}, onLog = () => {} } = {}) {
        this.onChange = onChange;
        this.onLog = onLog;
        this.frames = [];
        this.active = false;
        this.operationResult = undefined;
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

    start(operationIterator) {
        if (this.active) throw new Error('Cannot start an operation while another is active');
        if (!operationIterator || typeof operationIterator.next !== 'function') {
            throw new Error('An operation generator is required');
        }
        this.frames = [this.makeFrame(operationIterator, null, null, [])];
        this.active = true;
        this.operationResult = undefined;
        this.lastAffects = null;
        this.nextLogId = 1;
        this.notify('start');
        this.settle();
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

    addLog(step, path, type) {
        this.onLog({
            id: this.nextLogId++,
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
