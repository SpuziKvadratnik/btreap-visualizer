"""B-treap implementation corresponding to Classes.tex and Algorithms.tex.

The public operations are :meth:`BTreap.insert`, :meth:`BTreap.delete`, and
:meth:`BTreap.lookup`.  The remaining methods follow the named algorithms in
the supplied materials.  Conventional treap operations referenced but not
spelled out there are implemented in the final section of this file.
"""

from btreap_node import BTreapNode
from constants import ROOT_LABEL
from priority import priority_for_key
from treap_node import TreapNode


class BTreap:
    def __init__(self, alpha):
        if alpha <= 2:
            raise ValueError("alpha musi byt viac ako 2")

        self.alpha = alpha

        self.treap_root = None

        self.btreap_root = None
        self.btreap_nodes = {}

        # Storage used to repair pointers during operations.
        self.dirty_treap_nodes = set()
        self.dirty_btreap_nodes = set()

    # ------------------------------------------------------------------
    # Rank/count and dirty-node primitives
    # ------------------------------------------------------------------

    @staticmethod
    def rank(v):
        # Rank(NIL) is zero in the size recurrences: a leaf therefore obtains
        # m = max(rank(left), rank(right)) = 0 and size (0, 1).
        return 0 if v is None else v.size[0]

    @staticmethod
    def count(v):
        return 0 if v is None else v.size[1]

    def _mark_dirty(self, v):
        if v is not None:
            self.dirty_treap_nodes.add(v)

    def _mark_btreap_node_dirty(self, label):
        if label is not None:
            self.dirty_btreap_nodes.add(label)

    # ------------------------------------------------------------------
    # Shared counting and sizes
    # ------------------------------------------------------------------

    def count_at_rank(self, c, target, d):
        """CountAtRank from Algorithms.tex, treating d as virtually absent."""
        if c is None or self.rank(c) < target:
            return 0
        if self.rank(c) == target:
            return self.count(c)
        own = 0 if c is d else 1
        return (
            own
            + self.count_at_rank(c.left, target, d)
            + self.count_at_rank(c.right, target, d)
        )

    def get_rank_count(self, c, target):
        return self.count_at_rank(c, target, None)

    def get_virtual_rank_count(self, c, target, d):
        return self.count_at_rank(c, target, d)

    def update_size_internal(self, v, d):
        if v is None:
            return

        old_rank = self.rank(v)
        m = max(self.rank(v.left), self.rank(v.right))
        own = 0 if v is d else 1
        c = (
            own
            + self.get_virtual_rank_count(v.left, m, d)
            + self.get_virtual_rank_count(v.right, m, d)
        )

        if v is d:
            v.size = (m, c)
        elif v is self.treap_root and c > 1:
            v.size = (m + 1, 1)
        elif v is self.treap_root or c < self.alpha:
            v.size = (m, c)
        else:
            v.size = (m + 1, 1)

        self._mark_dirty(v)
        if v is not d and self.rank(v) != old_rank:
            self._mark_dirty(v.left)
            self._mark_dirty(v.right)

    def update_size(self, v):
        self.update_size_internal(v, None)

    def update_size_for_deletion(self, v, d):
        assert v is not None
        self.update_size_internal(v, d)

    # ------------------------------------------------------------------
    # Navigation among ancestors and counts on paths
    # ------------------------------------------------------------------

    def find_iterated_leader(self, v, i):
        while v is not None and self.rank(v) < i:
            v = v.parent
        return v

    def child_below(self, leader, v):
        if leader is None or v is None or leader is v:
            return None
        c = v
        while c is not None and c.parent is not leader:
            c = c.parent
        assert c is not None
        return c

    def find_ancestor_child_for_insertion(self, x, level):
        if x is self.treap_root:
            return True, None

        leader = self.find_iterated_leader(x.parent, level + 1)
        if leader is None:
            leader = self.treap_root
            assert self.rank(leader) == level
            leader.size = (level + 1, 1)
            leader.leader = None
            self._mark_dirty(leader)
            self.ensure_root_btreap_node()

        x_prime = self.child_below(leader, x)
        x.leader = leader.key
        self._mark_dirty(x)
        return False, x_prime

    def refresh_size_count_at_current_rank(self, w):
        r = self.rank(w)
        assert max(self.rank(w.left), self.rank(w.right)) <= r
        c = 1 + self.get_rank_count(w.left, r) + self.get_rank_count(w.right, r)
        w.size = (r, c)
        self._mark_dirty(w)

    def is_promotion_triggered(self, x, x_prime, level):
        if x_prime is x or self.rank(x_prime) != level:
            return False
        self.refresh_size_count_at_current_rank(x_prime)
        return self.count(x_prime) == self.alpha

    def refresh_path_sizes_at_level(self, x, x_prime, level):
        if x is x_prime:
            return
        w = x.parent
        while w is not None:
            assert self.rank(w) == level
            self.refresh_size_count_at_current_rank(w)
            if w is x_prime:
                return
            w = w.parent
        raise RuntimeError("invalid leader path")

    # ------------------------------------------------------------------
    # Allocation of B-treap blocks
    # ------------------------------------------------------------------

    def ensure_root_btreap_node(self):
        if self.btreap_root is None or self.btreap_root not in self.btreap_nodes:
            b = BTreapNode(ROOT_LABEL)
            self.btreap_root = b.label
            self.btreap_nodes[b.label] = b
        self._mark_btreap_node_dirty(self.btreap_root)
        return self.btreap_nodes[self.btreap_root]

    def ensure_b_node(self, leader, i):
        label = (leader.key, i)
        if label not in self.btreap_nodes:
            self.btreap_nodes[label] = BTreapNode(label)
        self._mark_btreap_node_dirty(label)
        return self.btreap_nodes[label]

    def ensure_leader_node(self, leader, i):
        if leader is self.treap_root and i == self.rank(self.treap_root):
            return self.ensure_root_btreap_node()
        return self.ensure_b_node(leader, i)

    def location_of(self, v):
        if v is self.treap_root or self.rank(v) == self.rank(self.treap_root) - 1:
            return self.btreap_root
        return (v.leader, self.rank(v) + 1)

    # ------------------------------------------------------------------
    # Moves in physical storage
    # ------------------------------------------------------------------

    def detach(self, w):
        label = w.btreap_location
        if label is None:
            return
        assert label in self.btreap_nodes
        assert w.key in self.btreap_nodes[label].treap_nodes

        b = self.btreap_nodes[label]
        del b.treap_nodes[w.key]
        w.btreap_location = None
        self._mark_btreap_node_dirty(label)
        if w.parent is not None:
            self._mark_dirty(w.parent)
        if not b.treap_nodes and label != self.btreap_root:
            del self.btreap_nodes[label]

    def detach_at_label(self, label, w):
        if label is None or label not in self.btreap_nodes:
            return
        b = self.btreap_nodes[label]
        if w.key in b.treap_nodes:
            del b.treap_nodes[w.key]
            w.btreap_location = None
        self._mark_btreap_node_dirty(label)
        if not b.treap_nodes and label != self.btreap_root:
            del self.btreap_nodes[label]

    def move_to_leader(self, w, leader, i):
        assert w is not self.treap_root
        assert self.rank(w) + 1 == i

        self.detach(w)
        w.leader = leader.key
        b = self.ensure_leader_node(leader, i)
        b.treap_nodes[w.key] = w
        w.btreap_location = b.label
        self._mark_dirty(w)
        if w.parent is not None:
            self._mark_dirty(w.parent)

    def relocate_rank_subtree(self, c, leader, i):
        if c is None or self.rank(c) < i - 1 or self.rank(c) >= i:
            return
        assert self.rank(c) == i - 1

        left = c.left
        right = c.right
        self.move_to_leader(c, leader, i)
        self.relocate_rank_subtree(left, leader, i)
        self.relocate_rank_subtree(right, leader, i)

    def place_by_rank(self, w):
        if w is self.treap_root:
            w.leader = None
            b = self.ensure_root_btreap_node()
            b.treap_nodes[w.key] = w
            w.btreap_location = b.label
            self._mark_dirty(w)
            return

        r = self.rank(w)
        leader = self.find_iterated_leader(w.parent, r + 1)
        assert leader is not None
        self.move_to_leader(w, leader, r + 1)

    # ------------------------------------------------------------------
    # Frontier maintenance
    # ------------------------------------------------------------------

    def is_frontier(self, v, i):
        if v is None or self.rank(v) < i:
            return False
        return (
            (v.left is not None and self.rank(v.left) < i)
            or (v.right is not None and self.rank(v.right) < i)
        )

    def refresh_frontier_shell(self, v, i):
        if v is None:
            return
        if v is self.treap_root and i == self.rank(v):
            self._mark_btreap_node_dirty(self.btreap_root)
            return

        label = (v.key, i)
        b = self.btreap_nodes.get(label)
        if self.is_frontier(v, i):
            if b is None:
                self.ensure_b_node(v, i)
        elif b is not None:
            for w in list(b.treap_nodes.values()):
                self.place_by_rank(w)

        if label in self.btreap_nodes and not self.btreap_nodes[label].treap_nodes:
            del self.btreap_nodes[label]
        self._mark_btreap_node_dirty(label)

    def update_frontiers_and_relocate(self, s, iterated_leader, i, u):
        if s is None:
            return
        if iterated_leader is not None:
            s_prime = self.child_below(iterated_leader, s)
            if s_prime is not None:
                self.relocate_rank_subtree(s_prime, iterated_leader, i)

        for v in self.path_between(s, u):
            self.refresh_frontier_shell(v, i)
        self.refresh_frontier_shell(iterated_leader, i)

    # ------------------------------------------------------------------
    # Promotions
    # ------------------------------------------------------------------

    def promote_node_at_level(self, x, x_prime, level):
        assert x_prime is not x
        assert self.rank(x_prime) == level
        assert self.count(x_prime) == self.alpha

        old_leader_key = x_prime.leader
        self.detach(x_prime)
        w = x.parent
        while w is not x_prime:
            assert w is not None and self.rank(w) == level
            self.refresh_size_count_at_current_rank(w)
            w = w.parent

        x_prime.size = (level + 1, 1)
        x_prime.leader = None
        self.ensure_b_node(x_prime, level + 1)
        self.relocate_rank_subtree(x_prime.left, x_prime, level + 1)
        self.relocate_rank_subtree(x_prime.right, x_prime, level + 1)
        self.refresh_frontier_shell(x_prime, level + 1)

        if old_leader_key is not None:
            old_leader = self.treap_lookup(old_leader_key)
            self.refresh_frontier_shell(old_leader, level + 1)
        self._mark_dirty(x_prime)

    def assign_to_btreap_node(self, x):
        if x is self.treap_root:
            return
        assert x.leader is not None

        leader = self.treap_lookup(x.leader)
        self.move_to_leader(x, leader, self.rank(x) + 1)
        self.refresh_frontier_shell(leader, self.rank(x) + 1)

    def promotion(self, u):
        x = u
        while True:
            level = self.rank(x)
            top, x_prime = self.find_ancestor_child_for_insertion(x, level)
            if top:
                return

            self.refresh_path_sizes_at_level(x, x_prime, level)
            if self.is_promotion_triggered(x, x_prime, level):
                self.promote_node_at_level(x, x_prime, level)
                x = x_prime
            else:
                self.assign_to_btreap_node(x)
                return

    # ------------------------------------------------------------------
    # Top level and link repair
    # ------------------------------------------------------------------

    def rebuild_top_level(self, x, level):
        assert x is self.treap_root

        root_node = self.ensure_root_btreap_node()
        old = list(root_node.treap_nodes.values())
        for w in old:
            w.btreap_location = None
        root_node.treap_nodes.clear()

        x.leader = None
        root_node.treap_nodes[x.key] = x
        x.btreap_location = root_node.label
        self._mark_dirty(x)

        for w in old:
            if w is not x:
                self.place_by_rank(w)

        if level >= 1:
            self.relocate_rank_subtree(x.left, x, level)
            self.relocate_rank_subtree(x.right, x, level)
            self.refresh_frontier_shell(x, level)

    def reconcile_dirty_placements(self):
        for v in list(self.dirty_treap_nodes):
            if v is self.treap_root:
                leader = None
                expected_location = self.btreap_root
            else:
                leader = self.find_iterated_leader(v.parent, self.rank(v) + 1)
                assert leader is not None
                if self.rank(v) == self.rank(self.treap_root) - 1:
                    expected_location = self.btreap_root
                else:
                    expected_location = (leader.key, self.rank(v) + 1)

            expected_leader = None if v is self.treap_root else leader.key
            if v.leader != expected_leader or v.btreap_location != expected_location:
                self.place_by_rank(v)
                if v is not self.treap_root:
                    i = self.rank(v) + 1
                    self.relocate_rank_subtree(v.left, leader, i)
                    self.relocate_rank_subtree(v.right, leader, i)

    def flush_dirty_links(self):
        for v in self.dirty_treap_nodes:
            own = self.location_of(v)
            for side in ("left", "right"):
                c = getattr(v, side)
                abstract_field = f"{side}_btreap_child"
                if c is None or self.location_of(c) == own:
                    setattr(v, abstract_field, None)
                else:
                    child_label = self.location_of(c)
                    setattr(v, abstract_field, child_label)
                    self._mark_btreap_node_dirty(child_label)

        for label in self.dirty_btreap_nodes:
            if label not in self.btreap_nodes:
                continue
            b = self.btreap_nodes[label]
            if label == self.btreap_root:
                b.parent_label = None
                continue

            leader_key, i = label
            leader = self.treap_lookup(leader_key)
            assert leader is not None
            b.parent_label = self.location_of(leader)
            assert b.parent_label in self.btreap_nodes

        self.dirty_treap_nodes.clear()
        self.dirty_btreap_nodes.clear()

    # ------------------------------------------------------------------
    # Insertion
    # ------------------------------------------------------------------

    def insert(self, key):
        """Insert key and return True; reject a duplicate by returning False."""
        u = TreapNode(key, priority_for_key(key))
        u.size = (0, 1)
        u.leader = None

        if self.treap_root is None:
            self.treap_root = u
            r = self.ensure_root_btreap_node()
            r.treap_nodes[u.key] = u
            u.btreap_location = r.label
            self.flush_dirty_links()
            return True

        if not self.insert_as_leaf(u):
            return False

        while u.parent is not None and u.priority < u.parent.priority:
            p = u.parent
            if u is p.left:
                self.right_rotate(p)
            else:
                self.left_rotate(p)
            self.update_size(p)
            self.update_size(u)

        a = u.parent
        while a is not None:
            self.update_size(a)
            a = a.parent

        if self.rank(u) > 0:
            a = self.treap_predecessor(u)
            b = self.treap_successor(u)
            for i in range(1, self.rank(u) + 1):
                leader_a = self.find_iterated_leader(a, i)
                if a is not None:
                    self.update_frontiers_and_relocate(a, leader_a, i, u)
                leader_b = self.find_iterated_leader(b, i)
                if b is not None:
                    self.update_frontiers_and_relocate(b, leader_b, i, u)

        if u.parent is not None:
            u.leader = u.parent.leader

        self.promotion(u)
        self.reconcile_dirty_placements()
        self.rebuild_top_level(self.treap_root, self.rank(self.treap_root))
        self.flush_dirty_links()
        return True

    # ------------------------------------------------------------------
    # Demotions
    # ------------------------------------------------------------------

    def leader_level_count(self, leader):
        k = self.rank(leader)
        return (
            1
            + self.get_rank_count(leader.left, k - 1)
            + self.get_rank_count(leader.right, k - 1)
        )

    def decrement_leader_path(self, w, w_leader):
        level = self.rank(w)
        v = w.parent
        while v is not w_leader:
            assert v is not None and self.rank(v) == level
            v.size = (level, self.count(v) - 1)
            self._mark_dirty(v)
            v = v.parent

    def demote_leader(self, w, w_leader):
        old_rank = self.rank(w_leader)
        level = old_rank - 1
        p = w_leader.parent
        assert self.rank(w) <= level and p is not None

        self.detach(w_leader)
        destination = self.ensure_leader_node(p, old_rank)
        for c in (w_leader.left, w_leader.right):
            self.relocate_rank_subtree(c, p, old_rank)

        w_leader.size = (level, self.alpha - 1)
        self.move_to_leader(w_leader, p, old_rank)
        self.refresh_size_count_at_current_rank(p)
        self.refresh_frontier_shell(p, old_rank)
        self.refresh_frontier_shell(w_leader, old_rank)
        self._mark_dirty(w_leader)
        self._mark_btreap_node_dirty(destination.label)

    def cascading_demotions(self, u):
        w = u
        demoted = False
        first_change = True

        while w is not self.treap_root and w.leader is not None:
            w_leader = self.treap_lookup(w.leader)
            before = self.leader_level_count(w_leader)
            self.decrement_leader_path(w, w_leader)

            if first_change:
                if self.rank(w) == self.rank(w_leader) - 1:
                    after = before - 1
                else:
                    after = before
            else:
                after = self.leader_level_count(w_leader)

            if w_leader is self.treap_root or after != self.alpha - 1:
                break

            self.demote_leader(w, w_leader)
            demoted = True
            first_change = False
            w = w_leader

        return demoted

    # ------------------------------------------------------------------
    # Rotation to a leaf for deletion
    # ------------------------------------------------------------------

    def rotate_down_for_deletion(self, u):
        rotation_partners = []

        while u.left is not None or u.right is not None:
            if u.left is None:
                x = u.right
                rotation = "left"
            elif u.right is None:
                x = u.left
                rotation = "right"
            elif u.left.priority < u.right.priority:
                x = u.left
                rotation = "right"
            else:
                x = u.right
                rotation = "left"

            changes_root = u is self.treap_root
            if changes_root:
                x_stored_label = x.btreap_location

            if rotation == "left":
                self.left_rotate(u)
            else:
                self.right_rotate(u)

            rotation_partners.append(x)
            self.update_size_for_deletion(u, u)
            self.update_size_for_deletion(x, u)

            if changes_root:
                self.detach_at_label(x_stored_label, x)
                x.leader = None
                root_node = self.ensure_root_btreap_node()
                root_node.treap_nodes[x.key] = x
                x.btreap_location = root_node.label
                self._mark_dirty(x)
                self._mark_btreap_node_dirty(root_node.label)

        return rotation_partners

    def deepest_member(self, nodes, i):
        for x in reversed(nodes):
            if self.rank(x) >= i:
                return x
        return None

    # ------------------------------------------------------------------
    # Reconstruction after deletion
    # ------------------------------------------------------------------

    def relocate_after_leader_deletion(self, nodes, initial_rank):
        for i in range(1, initial_rank + 1):
            v_i = self.deepest_member(nodes, i)
            if v_i is None:
                continue

            self.ensure_leader_node(v_i, i)
            for x in sorted(nodes, key=lambda node: node.priority):
                if self.rank(x) != i - 1 or not self.is_descendant_or_self(x, v_i):
                    continue

                move_x = False
                for x_prime in (x.left, x.right):
                    if (
                        x_prime is not None
                        and self.rank(x_prime) == i - 1
                        and x_prime.leader == v_i.key
                    ):
                        self.relocate_rank_subtree(x_prime, v_i, i)
                        move_x = True
                if move_x:
                    # Move x's whole rank-(i-1) subtree.  Moving only x leaves
                    # deeper followers with their old leader when x has one
                    # child already led by v_i and another led by an old leader.
                    self.relocate_rank_subtree(x, v_i, i)

            self.refresh_frontier_shell(v_i, i)

    def restore_leaders_without_demotions(self, nodes, initial_rank, old_leader):
        v_r = self.deepest_member(nodes, initial_rank)
        if v_r is None:
            return

        for x in nodes:
            if x is v_r or not self.is_descendant_or_self(v_r, x):
                continue

            if x is self.treap_root:
                assert old_leader is None
                x.leader = None
            elif old_leader is None:
                # This state is reachable when the deleted node was the root:
                # a non-root proper ancestor of v_r can require the new root
                # as its iterated leader.  Locate that current leader rather
                # than attempting to restore the deleted node's null leader.
                leader = self.find_iterated_leader(x.parent, self.rank(x) + 1)
                assert leader is not None
                self.move_to_leader(x, leader, self.rank(x) + 1)
            else:
                leader = self.treap_lookup(old_leader)
                self.move_to_leader(x, leader, self.rank(x) + 1)

            for y in (x.left, x.right):
                if (
                    y is not None
                    and self.rank(y) < self.rank(x)
                    and y.leader == x.key
                ):
                    i = self.rank(y) + 1
                    self.relocate_rank_subtree(y, x, i)
                    self.refresh_frontier_shell(x, i)
            self._mark_dirty(x)

    def rebuild_after_leader_deletion(self, nodes, initial_rank, old_leader, demoted):
        self.relocate_after_leader_deletion(nodes, initial_rank)
        if not demoted:
            self.restore_leaders_without_demotions(nodes, initial_rank, old_leader)

        for x in nodes:
            for i in range(1, initial_rank + 2):
                self.refresh_frontier_shell(x, i)

    def rehome_orphaned_shells(self):
        for label in list(self.btreap_nodes.keys()):
            if label == self.btreap_root:
                continue

            leader_key, i = label
            if self.treap_lookup(leader_key) is None:
                # Earlier relocations in this snapshot may already have emptied
                # and removed this shell.
                if label not in self.btreap_nodes:
                    continue
                b = self.btreap_nodes[label]
                for w in list(b.treap_nodes.values()):
                    self.place_by_rank(w)
                if label in self.btreap_nodes and not self.btreap_nodes[label].treap_nodes:
                    del self.btreap_nodes[label]

    # ------------------------------------------------------------------
    # Deletion
    # ------------------------------------------------------------------

    def delete(self, key):
        """Delete key and return True, or return False if it is absent."""
        u = self.treap_lookup_node(key)
        if u is None:
            return False

        initial_rank = self.rank(u)
        old_leader = u.leader
        demoted = self.cascading_demotions(u)

        stored_label = u.btreap_location
        rotation_partners = self.rotate_down_for_deletion(u)
        leaf_parent = u.parent

        self.detach_at_label(stored_label, u)
        self.remove_leaf_from_treap(u)
        self.dirty_treap_nodes.discard(u)

        if self.treap_root is None:
            self.btreap_nodes.clear()
            self.dirty_treap_nodes.clear()
            self.dirty_btreap_nodes.clear()
            self.btreap_root = None
            return True

        a = leaf_parent
        while a is not None:
            self.update_size(a)
            a = a.parent

        if initial_rank >= 1:
            self.rebuild_after_leader_deletion(
                rotation_partners, initial_rank, old_leader, demoted
            )

        self.rehome_orphaned_shells()
        self.reconcile_dirty_placements()

        r = self.treap_root
        r.leader = None
        self.rebuild_top_level(r, self.rank(r))

        for label in list(self.btreap_nodes.keys()):
            b = self.btreap_nodes[label]
            if label != self.btreap_root and not b.treap_nodes:
                del self.btreap_nodes[label]

        self.flush_dirty_links()
        return True

    # ------------------------------------------------------------------
    # Lookup
    # ------------------------------------------------------------------

    def treap_lookup_node(self, key):
        current = self.treap_root
        while current is not None:
            if key == current.key:
                return current
            current = current.left if key < current.key else current.right
        return None

    def treap_lookup(self, key):
        return self.treap_lookup_node(key)

    def lookup(self, key):
        """Return the TreapNode containing key, or None when it is absent."""
        return self.treap_lookup_node(key)

    # ------------------------------------------------------------------
    # Conventional treap helpers referenced by Algorithms.tex
    # ------------------------------------------------------------------

    def insert_as_leaf(self, u):
        if self.treap_root is None:
            self.treap_root = u
            return True

        current = self.treap_root
        while True:
            if u.key == current.key:
                return False
            if u.key < current.key:
                if current.left is None:
                    current.left = u
                    u.parent = current
                    return True
                current = current.left
            else:
                if current.right is None:
                    current.right = u
                    u.parent = current
                    return True
                current = current.right

    def left_rotate(self, x):
        y = x.right
        assert y is not None

        x.right = y.left
        if y.left is not None:
            y.left.parent = x

        y.parent = x.parent
        if x.parent is None:
            self.treap_root = y
        elif x is x.parent.left:
            x.parent.left = y
        else:
            x.parent.right = y

        y.left = x
        x.parent = y
        return y

    def right_rotate(self, x):
        y = x.left
        assert y is not None

        x.left = y.right
        if y.right is not None:
            y.right.parent = x

        y.parent = x.parent
        if x.parent is None:
            self.treap_root = y
        elif x is x.parent.left:
            x.parent.left = y
        else:
            x.parent.right = y

        y.right = x
        x.parent = y
        return y

    def remove_leaf_from_treap(self, u):
        assert u.left is None and u.right is None
        if u.parent is None:
            assert self.treap_root is u
            self.treap_root = None
        elif u is u.parent.left:
            u.parent.left = None
        else:
            assert u is u.parent.right
            u.parent.right = None
        u.parent = None
        u.left_btreap_child = None
        u.right_btreap_child = None

    @staticmethod
    def treap_predecessor(u):
        if u.left is not None:
            current = u.left
            while current.right is not None:
                current = current.right
            return current

        current = u
        while current.parent is not None and current is current.parent.left:
            current = current.parent
        return current.parent

    @staticmethod
    def treap_successor(u):
        if u.right is not None:
            current = u.right
            while current.left is not None:
                current = current.left
            return current

        current = u
        while current.parent is not None and current is current.parent.right:
            current = current.parent
        return current.parent

    def path_between(self, start, end):
        """Return the tree path from start to end, including both endpoints."""
        ancestors = set()
        current = start
        while current is not None:
            ancestors.add(current)
            current = current.parent

        current = end
        end_path = []
        while current is not None and current not in ancestors:
            end_path.append(current)
            current = current.parent
        assert current is not None

        start_path = []
        node = start
        while node is not current:
            start_path.append(node)
            node = node.parent
        start_path.append(current)
        return start_path + list(reversed(end_path))

    @staticmethod
    def is_descendant_or_self(node, ancestor):
        current = node
        while current is not None:
            if current is ancestor:
                return True
            current = current.parent
        return False
