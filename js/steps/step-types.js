export function phase(label, body, { macro = false, affects = null } = {}) {
    return {
        type: 'phase',
        label,
        body,
        macro,
        affects,
    };
}

export function detail(label, apply, affects = null) {
    return {
        type: 'detail',
        label,
        apply,
        affects,
    };
}

export function affects(keys = [], labels = []) {
    return { keys: [...keys], labels: [...labels] };
}
