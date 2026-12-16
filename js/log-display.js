export function selectStepLogs(logs, mode, action, completed) {
    if (mode === 'instant') {
        if (!action) return [];
        const verb = action.type === 'insert'
            ? (completed ? 'Inserted' : 'Inserting')
            : (completed ? 'Deleted' : 'Deleting');
        return [{
            id: `operation-summary:${action.type}:${action.key}:${completed}`,
            type: 'instant',
            level: 0,
            text: `${verb} key ${action.key}`,
        }];
    }
    if (mode === 'phase') {
        return logs.filter(log => log.type === 'phase' && log.path.length === 1);
    }
    if (mode === 'detailed') return logs;
    throw new Error(`Unknown log mode: ${mode}`);
}
