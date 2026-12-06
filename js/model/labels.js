export const ROOT_LABEL = 'ROOT';

export function blockLabel(leaderKey, level) {
    return JSON.stringify([leaderKey, level]);
}

export function parseBlockLabel(label) {
    if (label === ROOT_LABEL) return null;
    return JSON.parse(label);
}

export function formatBlockLabel(label) {
    if (label === ROOT_LABEL) return 'Root';
    if (label == null) return 'NIL';
    const [leaderKey, level] = parseBlockLabel(label);
    return `(leader: ${leaderKey}, level: ${level})`;
}

export function treapElementId(key) {
    return `treap:${key}`;
}

export function memberElementId(key) {
    return `member:${key}`;
}

export function blockElementId(label) {
    return `block:${label}`;
}
