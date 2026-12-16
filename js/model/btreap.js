import { BTreapNode } from './btreap-node.js';
import { ROOT_LABEL, blockLabel, parseBlockLabel } from './labels.js';
import { priorityForKey } from './priority.js';
import { TreapNode } from './treap-node.js';
import { phase, detail, affects as focus } from '../steps/step-types.js';

function assert(condition, message = 'Assertion failed') {
    if (!condition) throw new Error(message);
}

function blockName(label) {
    if (label == null) return 'NIL';
    return label === ROOT_LABEL ? 'root block' : `block (${parseBlockLabel(label).join(', ')})`;
}

function updateMessage(field, before, after) {
    return before === after ? `Keep ${field} at ${before}` : `Update ${field} from ${before} to ${after}`;
}

function sizeUpdate(node, size) {
    return updateMessage(`size of node ${node.key}`, `(${node.size.join(', ')})`, `(${size.join(', ')})`);
}

function leaderUpdate(node, leader) {
    return updateMessage(`leader of node ${node.key}`, node.leader ?? 'NIL', leader ?? 'NIL');
}

function pointerUpdate(field, before, after) {
    return updateMessage(field, blockName(before), blockName(after));
}

export class BTreap {
    constructor(alpha) {
        if (!Number.isInteger(alpha) || alpha <= 2) throw new Error('alpha must be greater than 2');
        this.alpha = alpha;
        this.treapRoot = null;
        this.btreapRoot = null;
        this.btreapNodes = new Map();
        this.dirtyTreapNodes = new Set();
        this.dirtyBtreapNodes = new Set();
    }

    clone() {
        const copy = new BTreap(this.alpha);
        const nodes = new Map();
        const cloneNode = (node, parent = null) => {
            if (node == null) return null;
            const cloned = new TreapNode(node.key, node.priority);
            nodes.set(node.key, cloned);
            cloned.parent = parent;
            cloned.size = [...node.size];
            cloned.leader = node.leader;
            cloned.btreapLocation = node.btreapLocation;
            cloned.leftBtreapChild = node.leftBtreapChild;
            cloned.rightBtreapChild = node.rightBtreapChild;
            cloned.left = cloneNode(node.left, cloned);
            cloned.right = cloneNode(node.right, cloned);
            return cloned;
        };
        copy.treapRoot = cloneNode(this.treapRoot);
        copy.btreapRoot = this.btreapRoot;
        for (const [label, block] of this.btreapNodes) {
            const clonedBlock = new BTreapNode(label);
            clonedBlock.parentLabel = block.parentLabel;
            for (const [key, node] of block.treapNodes) {
                clonedBlock.treapNodes.set(key, nodes.get(key));
            }
            copy.btreapNodes.set(label, clonedBlock);
        }
        for (const node of this.dirtyTreapNodes) copy.dirtyTreapNodes.add(nodes.get(node.key));
        copy.dirtyBtreapNodes = new Set(this.dirtyBtreapNodes);
        return copy;
    }

    static rank(v) {
        return v == null ? 0 : v.size[0];
    }

    static count(v) {
        return v == null ? 0 : v.size[1];
    }

    rank(v) { return BTreap.rank(v); }
    count(v) { return BTreap.count(v); }

    markDirty(v) {
        if (v != null) this.dirtyTreapNodes.add(v);
    }

    markBTreapNodeDirty(label) {
        if (label != null) this.dirtyBtreapNodes.add(label);
    }

    countAtRank(c, target, d) {
        if (c == null || this.rank(c) < target) return 0;
        if (this.rank(c) === target) return this.count(c);
        const own = c === d ? 0 : 1;
        return own + this.countAtRank(c.left, target, d) + this.countAtRank(c.right, target, d);
    }

    getRankCount(c, target) { return this.countAtRank(c, target, null); }
    getVirtualRankCount(c, target, d) { return this.countAtRank(c, target, d); }

    *updateSizeInternal(v, d) {
        if (v == null) return;
        const oldRank = this.rank(v);
        const m = Math.max(this.rank(v.left), this.rank(v.right));
        const own = v === d ? 0 : 1;
        const c = own + this.getVirtualRankCount(v.left, m, d) + this.getVirtualRankCount(v.right, m, d);
        let size;
        if (v === d) size = [m, c];
        else if (v === this.treapRoot && c > 1) size = [m + 1, 1];
        else if (v === this.treapRoot || c < this.alpha) size = [m, c];
        else size = [m + 1, 1];
        const exclusion = d ? `, excluding node ${d.key}` : '';
        yield detail(sizeUpdate(v, size) + exclusion, () => {
            v.size = size;
            this.markDirty(v);
            if (v !== d && this.rank(v) !== oldRank) {
                this.markDirty(v.left);
                this.markDirty(v.right);
            }
        }, focus([v.key]));
    }

    *updateSize(v) { yield* this.updateSizeInternal(v, null); }

    *updateSizeForDeletion(v, d) {
        assert(v != null);
        yield* this.updateSizeInternal(v, d);
    }

    findIteratedLeader(v, i) {
        while (v != null && this.rank(v) < i) v = v.parent;
        return v;
    }

    childBelow(leader, v) {
        if (leader == null || v == null || leader === v) return null;
        let c = v;
        while (c != null && c.parent !== leader) c = c.parent;
        assert(c != null, 'Node is not below the supplied leader');
        return c;
    }

    *findAncestorChildForInsertion(x, level) {
        if (x === this.treapRoot) return [true, null];
        let leader = this.findIteratedLeader(x.parent, level + 1);
        if (leader == null) {
            leader = this.treapRoot;
            assert(this.rank(leader) === level);
            yield detail(`Promote root ${leader.key} to level ${level + 1}`, () => {
                leader.size = [level + 1, 1];
                leader.leader = null;
                this.markDirty(leader);
            }, focus([leader.key]));
            yield* this.ensureRootBTreapNode();
        }
        const xPrime = this.childBelow(leader, x);
        yield detail(leaderUpdate(x, leader.key), () => {
            x.leader = leader.key;
            this.markDirty(x);
        }, focus([x.key, leader.key]));
        return [false, xPrime];
    }

    *refreshSizeCountAtCurrentRank(w) {
        const r = this.rank(w);
        assert(Math.max(this.rank(w.left), this.rank(w.right)) <= r);
        const c = 1 + this.getRankCount(w.left, r) + this.getRankCount(w.right, r);
        yield detail(updateMessage(`count of node ${w.key} at rank ${r}`, this.count(w), c), () => {
            w.size = [r, c];
            this.markDirty(w);
        }, focus([w.key]));
    }

    *isPromotionTriggered(x, xPrime, level) {
        if (xPrime === x || this.rank(xPrime) !== level) return false;
        yield* this.refreshSizeCountAtCurrentRank(xPrime);
        return this.count(xPrime) === this.alpha;
    }

    *refreshPathSizesAtLevel(x, xPrime, level) {
        if (x === xPrime) return;
        let w = x.parent;
        while (w != null) {
            assert(this.rank(w) === level);
            yield* this.refreshSizeCountAtCurrentRank(w);
            if (w === xPrime) return;
            w = w.parent;
        }
        throw new Error('invalid leader path');
    }

    *ensureRootBTreapNode() {
        if (this.btreapRoot == null || !this.btreapNodes.has(this.btreapRoot)) {
            yield detail('Create root B-treap block', () => {
                const b = new BTreapNode(ROOT_LABEL);
                this.btreapRoot = b.label;
                this.btreapNodes.set(b.label, b);
                this.markBTreapNodeDirty(b.label);
            }, focus([], [ROOT_LABEL]));
        } else {
            this.markBTreapNodeDirty(this.btreapRoot);
        }
        return this.btreapNodes.get(this.btreapRoot);
    }

    *ensureBNode(leader, i) {
        const label = blockLabel(leader.key, i);
        if (!this.btreapNodes.has(label)) {
            yield detail(`Create B-treap block (${leader.key}, ${i})`, () => {
                this.btreapNodes.set(label, new BTreapNode(label));
                this.markBTreapNodeDirty(label);
            }, focus([leader.key], [label]));
        } else {
            this.markBTreapNodeDirty(label);
        }
        return this.btreapNodes.get(label);
    }

    *ensureLeaderNode(leader, i) {
        if (leader === this.treapRoot && i === this.rank(this.treapRoot)) {
            return yield* this.ensureRootBTreapNode();
        }
        return yield* this.ensureBNode(leader, i);
    }

    locationOf(v) {
        if (v === this.treapRoot || this.rank(v) === this.rank(this.treapRoot) - 1) return this.btreapRoot;
        return blockLabel(v.leader, this.rank(v) + 1);
    }

    *detach(w) {
        const label = w.btreapLocation;
        if (label == null) return;
        assert(this.btreapNodes.has(label), `Missing block ${label}`);
        const b = this.btreapNodes.get(label);
        assert(b.treapNodes.has(w.key));
        yield detail(`Remove node ${w.key} from ${blockName(label)}`, () => {
            b.treapNodes.delete(w.key);
            w.btreapLocation = null;
            this.markBTreapNodeDirty(label);
            if (w.parent != null) this.markDirty(w.parent);
            if (b.treapNodes.size === 0 && label !== this.btreapRoot) this.btreapNodes.delete(label);
        }, focus([w.key], [label]));
    }

    *detachAtLabel(label, w) {
        if (label == null || !this.btreapNodes.has(label)) return;
        const b = this.btreapNodes.get(label);
        yield detail(`Remove node ${w.key} from ${blockName(label)}`, () => {
            if (b.treapNodes.has(w.key)) {
                b.treapNodes.delete(w.key);
                w.btreapLocation = null;
            }
            this.markBTreapNodeDirty(label);
            if (b.treapNodes.size === 0 && label !== this.btreapRoot) this.btreapNodes.delete(label);
        }, focus([w.key], [label]));
    }

    *moveToLeader(w, leader, i) {
        assert(w !== this.treapRoot);
        assert(this.rank(w) + 1 === i);
        yield* this.detach(w);
        const b = yield* this.ensureLeaderNode(leader, i);
        yield detail(`${leaderUpdate(w, leader.key)} and move node ${w.key} to ${blockName(b.label)}`, () => {
            w.leader = leader.key;
            b.treapNodes.set(w.key, w);
            w.btreapLocation = b.label;
            this.markDirty(w);
            if (w.parent != null) this.markDirty(w.parent);
        }, focus([w.key, leader.key], [b.label]));
    }

    *relocateRankSubtree(c, leader, i) {
        if (c == null || this.rank(c) < i - 1 || this.rank(c) >= i) return;
        assert(this.rank(c) === i - 1);
        const left = c.left;
        const right = c.right;
        yield* this.moveToLeader(c, leader, i);
        yield* this.relocateRankSubtree(left, leader, i);
        yield* this.relocateRankSubtree(right, leader, i);
    }

    *placeByRank(w) {
        if (w === this.treapRoot) {
            const b = yield* this.ensureRootBTreapNode();
            yield detail(`Place root ${w.key} in root block`, () => {
                w.leader = null;
                b.treapNodes.set(w.key, w);
                w.btreapLocation = b.label;
                this.markDirty(w);
            }, focus([w.key], [b.label]));
            return;
        }
        const r = this.rank(w);
        const leader = this.findIteratedLeader(w.parent, r + 1);
        assert(leader != null);
        yield* this.moveToLeader(w, leader, r + 1);
    }

    isFrontier(v, i) {
        if (v == null || this.rank(v) < i) return false;
        return (v.left != null && this.rank(v.left) < i) || (v.right != null && this.rank(v.right) < i);
    }

    *refreshFrontierShell(v, i) {
        if (v == null) return;
        if (v === this.treapRoot && i === this.rank(v)) {
            this.markBTreapNodeDirty(this.btreapRoot);
            return;
        }
        const label = blockLabel(v.key, i);
        const b = this.btreapNodes.get(label) ?? null;
        if (this.isFrontier(v, i)) {
            if (b == null) yield* this.ensureBNode(v, i);
        } else if (b != null) {
            for (const w of [...b.treapNodes.values()]) yield* this.placeByRank(w);
        }
        if (this.btreapNodes.has(label) && this.btreapNodes.get(label).treapNodes.size === 0) {
            yield detail(`Remove empty ${blockName(label)}`, () => {
                this.btreapNodes.delete(label);
            }, focus([v.key], [label]));
        }
        this.markBTreapNodeDirty(label);
    }

    *updateFrontiersAndRelocate(s, iteratedLeader, i, u) {
        if (s == null) return;
        if (iteratedLeader != null) {
            const sPrime = this.childBelow(iteratedLeader, s);
            if (sPrime != null) yield* this.relocateRankSubtree(sPrime, iteratedLeader, i);
        }
        for (const v of this.pathBetween(s, u)) yield* this.refreshFrontierShell(v, i);
        yield* this.refreshFrontierShell(iteratedLeader, i);
    }

    *promoteNodeAtLevel(x, xPrime, level) {
        assert(xPrime !== x && this.rank(xPrime) === level && this.count(xPrime) === this.alpha);
        const oldLeaderKey = xPrime.leader;
        yield* this.detach(xPrime);
        let w = x.parent;
        while (w !== xPrime) {
            assert(w != null && this.rank(w) === level);
            yield* this.refreshSizeCountAtCurrentRank(w);
            w = w.parent;
        }
        yield detail(`Promote ${xPrime.key} from rank ${level} to ${level + 1}`, () => {
            xPrime.size = [level + 1, 1];
            xPrime.leader = null;
        }, focus([xPrime.key]));
        yield* this.ensureBNode(xPrime, level + 1);
        yield* this.relocateRankSubtree(xPrime.left, xPrime, level + 1);
        yield* this.relocateRankSubtree(xPrime.right, xPrime, level + 1);
        yield* this.refreshFrontierShell(xPrime, level + 1);
        if (oldLeaderKey != null) {
            const oldLeader = this.treapLookup(oldLeaderKey);
            yield* this.refreshFrontierShell(oldLeader, level + 1);
        }
        this.markDirty(xPrime);
    }

    *assignToBTreapNode(x) {
        if (x === this.treapRoot) return;
        assert(x.leader != null);
        const leader = this.treapLookup(x.leader);
        yield* this.moveToLeader(x, leader, this.rank(x) + 1);
        yield* this.refreshFrontierShell(leader, this.rank(x) + 1);
    }

    *promotion(u) {
        let x = u;
        while (true) {
            const level = this.rank(x);
            const [top, xPrime] = yield* this.findAncestorChildForInsertion(x, level);
            if (top) return;
            yield* this.refreshPathSizesAtLevel(x, xPrime, level);
            if (yield* this.isPromotionTriggered(x, xPrime, level)) {
                yield phase(`Promote ${xPrime.key} at level ${level}`, this.promoteNodeAtLevel(x, xPrime, level));
                x = xPrime;
            } else {
                yield* this.assignToBTreapNode(x);
                return;
            }
        }
    }

    *rebuildTopLevel(x, level) {
        assert(x === this.treapRoot);
        const rootNode = yield* this.ensureRootBTreapNode();
        const old = [...rootNode.treapNodes.values()];
        yield detail('Clear root block for top-level rebuild', () => {
            for (const w of old) w.btreapLocation = null;
            rootNode.treapNodes.clear();
        }, focus(old.map(w => w.key), [rootNode.label]));
        yield detail(`Place ${x.key} in root block`, () => {
            x.leader = null;
            rootNode.treapNodes.set(x.key, x);
            x.btreapLocation = rootNode.label;
            this.markDirty(x);
        }, focus([x.key], [rootNode.label]));
        for (const w of old) if (w !== x) yield* this.placeByRank(w);
        if (level >= 1) {
            yield* this.relocateRankSubtree(x.left, x, level);
            yield* this.relocateRankSubtree(x.right, x, level);
            yield* this.refreshFrontierShell(x, level);
        }
    }

    *reconcileDirtyPlacements() {
        for (const v of [...this.dirtyTreapNodes]) {
            let leader;
            let expectedLocation;
            if (v === this.treapRoot) {
                leader = null;
                expectedLocation = this.btreapRoot;
            } else {
                leader = this.findIteratedLeader(v.parent, this.rank(v) + 1);
                assert(leader != null);
                expectedLocation = this.rank(v) === this.rank(this.treapRoot) - 1
                    ? this.btreapRoot : blockLabel(leader.key, this.rank(v) + 1);
            }
            const expectedLeader = v === this.treapRoot ? null : leader.key;
            if (v.leader !== expectedLeader || v.btreapLocation !== expectedLocation) {
                yield* this.placeByRank(v);
                if (v !== this.treapRoot) {
                    const i = this.rank(v) + 1;
                    yield* this.relocateRankSubtree(v.left, leader, i);
                    yield* this.relocateRankSubtree(v.right, leader, i);
                }
            }
        }
    }

    *flushDirtyLinks() {
        for (const v of [...this.dirtyTreapNodes]) {
            for (const side of ['left', 'right']) {
                const c = v[side];
                const own = this.locationOf(v);
                const field = `${side}BtreapChild`;
                const childLabel = c == null || this.locationOf(c) === own ? null : this.locationOf(c);
                yield detail(pointerUpdate(`${side} abstract pointer of node ${v.key}`, v[field], childLabel), () => {
                    v[field] = childLabel;
                    if (childLabel != null) this.markBTreapNodeDirty(childLabel);
                }, focus([v.key, ...(c ? [c.key] : [])], childLabel ? [childLabel] : []));
            }
        }
        for (const label of [...this.dirtyBtreapNodes]) {
            if (!this.btreapNodes.has(label)) continue;
            const b = this.btreapNodes.get(label);
            if (label === this.btreapRoot) {
                yield detail('Set root block parent to NIL', () => { b.parentLabel = null; }, focus([], [label]));
            } else {
                const [leaderKey] = parseBlockLabel(label);
                const leader = this.treapLookup(leaderKey);
                assert(leader != null);
                const parentLabel = this.locationOf(leader);
                yield detail(pointerUpdate(`parent pointer of ${blockName(label)}`, b.parentLabel, parentLabel), () => {
                    b.parentLabel = parentLabel;
                    assert(this.btreapNodes.has(parentLabel));
                }, focus([leaderKey], [label, parentLabel]));
            }
        }
        yield detail('Clear temporary update markers', () => {
            this.dirtyTreapNodes.clear();
            this.dirtyBtreapNodes.clear();
        });
    }

    *insertInitialRoot(u) {
        yield detail(`Insert ${u.key} as Treap root`, () => { this.treapRoot = u; }, focus([u.key]));
        const r = yield* this.ensureRootBTreapNode();
        yield detail(`Store ${u.key} in root block`, () => {
            r.treapNodes.set(u.key, u);
            u.btreapLocation = r.label;
        }, focus([u.key], [r.label]));
        yield* this.flushDirtyLinks();
    }

    *insertAsLeaf(u) {
        if (this.treapRoot == null) {
            yield detail(`Insert ${u.key} as root`, () => { this.treapRoot = u; }, focus([u.key]));
            return true;
        }
        let current = this.treapRoot;
        while (true) {
            if (u.key === current.key) return false;
            const side = u.key < current.key ? 'left' : 'right';
            if (current[side] == null) {
                yield detail(`Insert ${u.key} as ${side} child of ${current.key}`, () => {
                    current[side] = u;
                    u.parent = current;
                }, focus([u.key, current.key]));
                return true;
            }
            current = current[side];
        }
    }

    *restoreInsertHeapOrder(u) {
        while (u.parent != null && u.priority < u.parent.priority) {
            const p = u.parent;
            const direction = u === p.left ? 'right' : 'left';
            yield detail(`Perform a ${direction} rotation at node ${p.key}`, () => {
                if (direction === 'right') this.rightRotate(p);
                else this.leftRotate(p);
            }, focus([u.key, p.key]));
            yield* this.updateSize(p);
            yield* this.updateSize(u);
        }
    }

    *updateInsertAncestors(u) {
        let a = u.parent;
        while (a != null) {
            yield* this.updateSize(a);
            a = a.parent;
        }
    }

    *updateInsertFrontiers(u) {
        if (this.rank(u) <= 0) return;
        const a = this.treapPredecessor(u);
        const b = this.treapSuccessor(u);
        for (let i = 1; i <= this.rank(u); i++) {
            const leaderA = this.findIteratedLeader(a, i);
            if (a != null) yield* this.updateFrontiersAndRelocate(a, leaderA, i, u);
            const leaderB = this.findIteratedLeader(b, i);
            if (b != null) yield* this.updateFrontiersAndRelocate(b, leaderB, i, u);
        }
    }

    *promoteInsertedNode(u) {
        if (u.parent != null) {
            yield detail(`${leaderUpdate(u, u.parent.leader)} using parent ${u.parent.key}`, () => {
                u.leader = u.parent.leader;
            }, focus([u.key, u.parent.key]));
        }
        yield* this.promotion(u);
    }

    *insert(key) {
        const u = new TreapNode(key, priorityForKey(key));
        if (this.treapRoot == null) {
            yield phase('Create initial root', this.insertInitialRoot(u), { macro: true });
            return true;
        }
        const context = { inserted: false };
        yield phase(`Insert ${key} as a Treap leaf`, (function* (tree) {
            context.inserted = yield* tree.insertAsLeaf(u);
        })(this), { macro: true });
        if (!context.inserted) return false;
        yield phase('Restore Treap heap order', this.restoreInsertHeapOrder(u), { macro: true });
        yield phase('Update ancestor sizes', this.updateInsertAncestors(u), { macro: true });
        yield phase('Update frontiers and relocate nodes', this.updateInsertFrontiers(u), { macro: true });
        yield phase('Assign leader and perform promotions', this.promoteInsertedNode(u), { macro: true });
        yield phase('Correct node placements in B-treap blocks', this.reconcileDirtyPlacements(), { macro: true });
        yield phase('Rebuild the top level of the B-treap', this.rebuildTopLevel(this.treapRoot, this.rank(this.treapRoot)), { macro: true });
        yield phase('Update abstract child and parent pointers', this.flushDirtyLinks(), { macro: true });
        return true;
    }

    leaderLevelCount(leader) {
        const k = this.rank(leader);
        return 1 + this.getRankCount(leader.left, k - 1) + this.getRankCount(leader.right, k - 1);
    }

    *decrementLeaderPath(w, wLeader) {
        const level = this.rank(w);
        let v = w.parent;
        while (v !== wLeader) {
            assert(v != null && this.rank(v) === level);
            yield detail(`Decrease count of node ${v.key} at rank ${level} from ${this.count(v)} to ${this.count(v) - 1}`, () => {
                v.size = [level, this.count(v) - 1];
                this.markDirty(v);
            }, focus([v.key]));
            v = v.parent;
        }
    }

    *demoteLeader(w, wLeader) {
        const oldRank = this.rank(wLeader);
        const level = oldRank - 1;
        const p = wLeader.parent;
        assert(this.rank(w) <= level && p != null);
        yield phase(`Demote leader ${wLeader.key} to rank ${level}`, (function* (tree) {
            yield* tree.detach(wLeader);
            const destination = yield* tree.ensureLeaderNode(p, oldRank);
            for (const c of [wLeader.left, wLeader.right]) yield* tree.relocateRankSubtree(c, p, oldRank);
            yield detail(sizeUpdate(wLeader, [level, tree.alpha - 1]), () => {
                wLeader.size = [level, tree.alpha - 1];
            }, focus([wLeader.key]));
            yield* tree.moveToLeader(wLeader, p, oldRank);
            yield* tree.refreshSizeCountAtCurrentRank(p);
            yield* tree.refreshFrontierShell(p, oldRank);
            yield* tree.refreshFrontierShell(wLeader, oldRank);
            tree.markDirty(wLeader);
            tree.markBTreapNodeDirty(destination.label);
        })(this));
    }

    *cascadingDemotions(u) {
        let w = u;
        let demoted = false;
        let firstChange = true;
        while (w !== this.treapRoot && w.leader != null) {
            const wLeader = this.treapLookup(w.leader);
            const before = this.leaderLevelCount(wLeader);
            yield* this.decrementLeaderPath(w, wLeader);
            let after;
            if (firstChange) after = this.rank(w) === this.rank(wLeader) - 1 ? before - 1 : before;
            else after = this.leaderLevelCount(wLeader);
            if (wLeader === this.treapRoot || after !== this.alpha - 1) break;
            yield* this.demoteLeader(w, wLeader);
            demoted = true;
            firstChange = false;
            w = wLeader;
        }
        return demoted;
    }

    *rotateDownForDeletion(u, context) {
        while (u.left != null || u.right != null) {
            let x;
            let rotation;
            if (u.left == null) { x = u.right; rotation = 'left'; }
            else if (u.right == null) { x = u.left; rotation = 'right'; }
            else if (u.left.priority < u.right.priority) { x = u.left; rotation = 'right'; }
            else { x = u.right; rotation = 'left'; }
            const changesRoot = u === this.treapRoot;
            const xStoredLabel = x.btreapLocation;
            yield detail(`Perform a ${rotation} rotation to move node ${u.key} down`, () => {
                if (rotation === 'left') this.leftRotate(u);
                else this.rightRotate(u);
                context.rotationPartners.push(x);
            }, focus([u.key, x.key]));
            yield* this.updateSizeForDeletion(u, u);
            yield* this.updateSizeForDeletion(x, u);
            if (changesRoot) {
                yield* this.detachAtLabel(xStoredLabel, x);
                const rootNode = yield* this.ensureRootBTreapNode();
                yield detail(`Place new root ${x.key} in root block`, () => {
                    x.leader = null;
                    rootNode.treapNodes.set(x.key, x);
                    x.btreapLocation = rootNode.label;
                    this.markDirty(x);
                    this.markBTreapNodeDirty(rootNode.label);
                }, focus([x.key], [rootNode.label]));
            }
        }
    }

    deepestMember(nodes, i) {
        for (let index = nodes.length - 1; index >= 0; index--) {
            if (this.rank(nodes[index]) >= i) return nodes[index];
        }
        return null;
    }

    *relocateAfterLeaderDeletion(nodes, initialRank) {
        for (let i = 1; i <= initialRank; i++) {
            const vI = this.deepestMember(nodes, i);
            if (vI == null) continue;
            yield* this.ensureLeaderNode(vI, i);
            const ordered = [...nodes].sort((a, b) => a.priority < b.priority ? -1 : a.priority > b.priority ? 1 : 0);
            for (const x of ordered) {
                if (this.rank(x) !== i - 1 || !this.isDescendantOrSelf(x, vI)) continue;
                let moveX = false;
                for (const xPrime of [x.left, x.right]) {
                    if (xPrime != null && this.rank(xPrime) === i - 1 && xPrime.leader === vI.key) {
                        yield* this.relocateRankSubtree(xPrime, vI, i);
                        moveX = true;
                    }
                }
                if (moveX) yield* this.relocateRankSubtree(x, vI, i);
            }
            yield* this.refreshFrontierShell(vI, i);
        }
    }

    *restoreLeadersWithoutDemotions(nodes, initialRank, oldLeader) {
        const vR = this.deepestMember(nodes, initialRank);
        if (vR == null) return;
        for (const x of nodes) {
            if (x === vR || !this.isDescendantOrSelf(vR, x)) continue;
            if (x === this.treapRoot) {
                assert(oldLeader == null);
                yield detail(`Set leader of root ${x.key} to NIL`, () => { x.leader = null; }, focus([x.key]));
            } else {
                const leader = oldLeader == null
                    ? this.findIteratedLeader(x.parent, this.rank(x) + 1)
                    : this.treapLookup(oldLeader);
                assert(leader != null);
                yield* this.moveToLeader(x, leader, this.rank(x) + 1);
            }
            for (const y of [x.left, x.right]) {
                if (y != null && this.rank(y) < this.rank(x) && y.leader === x.key) {
                    const i = this.rank(y) + 1;
                    yield* this.relocateRankSubtree(y, x, i);
                    yield* this.refreshFrontierShell(x, i);
                }
            }
            this.markDirty(x);
        }
    }

    *rebuildAfterLeaderDeletion(nodes, initialRank, oldLeader, demoted) {
        yield phase('Relocate followers after leader deletion', this.relocateAfterLeaderDeletion(nodes, initialRank));
        if (!demoted) {
            yield phase('Restore ancestor leaders', this.restoreLeadersWithoutDemotions(nodes, initialRank, oldLeader));
        }
        for (const x of nodes) {
            for (let i = 1; i <= initialRank + 1; i++) yield* this.refreshFrontierShell(x, i);
        }
    }

    *rehomeOrphanedShells() {
        for (const label of [...this.btreapNodes.keys()]) {
            if (label === this.btreapRoot) continue;
            const [leaderKey] = parseBlockLabel(label);
            if (this.treapLookup(leaderKey) == null) {
                if (!this.btreapNodes.has(label)) continue;
                const b = this.btreapNodes.get(label);
                for (const w of [...b.treapNodes.values()]) yield* this.placeByRank(w);
                if (this.btreapNodes.has(label) && this.btreapNodes.get(label).treapNodes.size === 0) {
                    yield detail(`Remove orphaned empty ${blockName(label)}`, () => {
                        this.btreapNodes.delete(label);
                    }, focus([], [label]));
                }
            }
        }
    }

    *detachAndRemoveDeletedNode(u, storedLabel, context) {
        yield* this.detachAtLabel(storedLabel, u);
        yield detail(`Remove leaf ${u.key} from Treap`, () => {
            this.removeLeafFromTreap(u);
            this.dirtyTreapNodes.delete(u);
        }, focus([u.key], storedLabel ? [storedLabel] : []));
        if (this.treapRoot == null) {
            yield detail('Clear empty B-treap', () => {
                this.btreapNodes.clear();
                this.dirtyTreapNodes.clear();
                this.dirtyBtreapNodes.clear();
                this.btreapRoot = null;
            });
        }
    }

    *updateDeletionAncestors(context) {
        let a = context.leafParent;
        while (a != null) {
            yield* this.updateSize(a);
            a = a.parent;
        }
    }

    *finishDeletionCleanup() {
        for (const label of [...this.btreapNodes.keys()]) {
            const b = this.btreapNodes.get(label);
            if (label !== this.btreapRoot && b.treapNodes.size === 0) {
                yield detail(`Remove empty ${blockName(label)}`, () => { this.btreapNodes.delete(label); }, focus([], [label]));
            }
        }
    }

    *delete(key) {
        const u = this.treapLookupNode(key);
        if (u == null) return false;
        const initialRank = this.rank(u);
        const oldLeader = u.leader;
        const context = {
            demoted: false,
            rotationPartners: [],
            leafParent: null,
        };
        yield phase('Perform cascading demotions', (function* (tree) {
            context.demoted = yield* tree.cascadingDemotions(u);
        })(this), { macro: true });
        const storedLabel = u.btreapLocation;
        yield phase('Rotate deleted node down to a leaf', this.rotateDownForDeletion(u, context), { macro: true });
        context.leafParent = u.parent;
        yield phase('Detach and remove deleted leaf', this.detachAndRemoveDeletedNode(u, storedLabel, context), { macro: true });
        if (this.treapRoot == null) return true;
        yield phase('Update ancestor sizes after deletion', this.updateDeletionAncestors(context), { macro: true });
        if (initialRank >= 1) {
            yield phase('Reconstruct leaders and followers', this.rebuildAfterLeaderDeletion(
                context.rotationPartners, initialRank, oldLeader, context.demoted
            ), { macro: true });
        }
        yield phase('Reassign orphaned blocks and correct node placements', (function* (tree) {
            yield* tree.rehomeOrphanedShells();
            yield* tree.reconcileDirtyPlacements();
        })(this), { macro: true });
        const r = this.treapRoot;
        yield phase('Rebuild the top level and remove empty blocks', (function* (tree) {
            yield detail(`Set leader of root ${r.key} to NIL`, () => { r.leader = null; }, focus([r.key]));
            yield* tree.rebuildTopLevel(r, tree.rank(r));
            yield* tree.finishDeletionCleanup();
        })(this), { macro: true });
        yield phase('Update abstract child and parent pointers', this.flushDirtyLinks(), { macro: true });
        return true;
    }

    treapLookupNode(key) {
        let current = this.treapRoot;
        while (current != null) {
            if (key === current.key) return current;
            current = key < current.key ? current.left : current.right;
        }
        return null;
    }

    treapLookup(key) { return this.treapLookupNode(key); }
    lookup(key) { return this.treapLookupNode(key); }

    leftRotate(x) {
        const y = x.right;
        assert(y != null);
        x.right = y.left;
        if (y.left != null) y.left.parent = x;
        y.parent = x.parent;
        if (x.parent == null) this.treapRoot = y;
        else if (x === x.parent.left) x.parent.left = y;
        else x.parent.right = y;
        y.left = x;
        x.parent = y;
        return y;
    }

    rightRotate(x) {
        const y = x.left;
        assert(y != null);
        x.left = y.right;
        if (y.right != null) y.right.parent = x;
        y.parent = x.parent;
        if (x.parent == null) this.treapRoot = y;
        else if (x === x.parent.left) x.parent.left = y;
        else x.parent.right = y;
        y.right = x;
        x.parent = y;
        return y;
    }

    removeLeafFromTreap(u) {
        assert(u.left == null && u.right == null);
        if (u.parent == null) {
            assert(this.treapRoot === u);
            this.treapRoot = null;
        } else if (u === u.parent.left) u.parent.left = null;
        else {
            assert(u === u.parent.right);
            u.parent.right = null;
        }
        u.parent = null;
        u.leftBtreapChild = null;
        u.rightBtreapChild = null;
    }

    static treapPredecessor(u) {
        if (u.left != null) {
            let current = u.left;
            while (current.right != null) current = current.right;
            return current;
        }
        let current = u;
        while (current.parent != null && current === current.parent.left) current = current.parent;
        return current.parent;
    }

    treapPredecessor(u) { return BTreap.treapPredecessor(u); }

    static treapSuccessor(u) {
        if (u.right != null) {
            let current = u.right;
            while (current.left != null) current = current.left;
            return current;
        }
        let current = u;
        while (current.parent != null && current === current.parent.right) current = current.parent;
        return current.parent;
    }

    treapSuccessor(u) { return BTreap.treapSuccessor(u); }

    pathBetween(start, end) {
        const ancestors = new Set();
        let current = start;
        while (current != null) {
            ancestors.add(current);
            current = current.parent;
        }
        current = end;
        const endPath = [];
        while (current != null && !ancestors.has(current)) {
            endPath.push(current);
            current = current.parent;
        }
        assert(current != null);
        const startPath = [];
        let node = start;
        while (node !== current) {
            startPath.push(node);
            node = node.parent;
        }
        startPath.push(current);
        return startPath.concat(endPath.reverse());
    }

    static isDescendantOrSelf(node, ancestor) {
        let current = node;
        while (current != null) {
            if (current === ancestor) return true;
            current = current.parent;
        }
        return false;
    }

    isDescendantOrSelf(node, ancestor) { return BTreap.isDescendantOrSelf(node, ancestor); }
}
