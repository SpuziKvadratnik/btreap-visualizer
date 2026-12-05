"""Physical node (external-memory block) of a B-treap."""


class BTreapNode:
    def __init__(self, label):
        # Ordinary labels are (leader_key, partition_level).  The root uses
        # constants.ROOT_LABEL.  A leader may occur in multiple disjoint
        # frontiers, so the partition level is part of the unique label.
        self.label = label

        # Map: key -> TreapNode
        self.treap_nodes = {}

        self.parent_label = None
