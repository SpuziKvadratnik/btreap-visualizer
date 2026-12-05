"""Deterministic, key-fixed priorities for the underlying treap."""

import hashlib


def priority_for_key(key):
    """Return a stable pseudo-random priority derived only from *key*.

    Golovin's construction fixes the random bits and obtains priorities by
    hashing keys.  SHA-256 avoids Python's per-process hash randomization, so
    the same key set has the same treap representation in every process.
    """
    encoded = f"{type(key).__name__}:{key!r}".encode("utf-8")
    return int.from_bytes(hashlib.sha256(encoded).digest(), byteorder="big")
