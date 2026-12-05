"""Node stored in the underlying treap."""


class TreapNode:
    def __init__(self, key, priority):
        self.key = key
        self.priority = priority

        self.parent = None
        self.left = None
        self.right = None

        # (rank, size_in_L^rank)
        self.size = (0, 1)
        # Key of deepest ancestor in L_{rank + 1}^alpha[T]
        self.leader = None

        # Transient back-pointer to the physical node currently storing this key.
        # Needed while rank changes make LocationOf differ from the old location.
        self.btreap_location = None

        # Abstract pointers to children in external B-treap nodes.
        # Stored as label tuples: (leader_key, partition_level), or ROOT_LABEL.
        self.left_btreap_child = None
        self.right_btreap_child = None
