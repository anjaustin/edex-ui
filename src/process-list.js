// Group before ranking: threads can collectively enter the top five. A
// display name is not a process identity. Never change the provider's rows.
function groupThreads(list) {
    const groups = new Map();
    for (const proc of list) {
        const id = proc.tgid || proc.pid;
        const previous = groups.get(id);
        if (!previous && id === proc.pid) {
            groups.set(id, proc);
            continue;
        }
        const row = { ...(previous && proc.pid !== id ? previous : proc), pid: id };
        row.cpu = (previous?.cpu || 0) + proc.cpu;
        row.mem = (previous?.mem || 0) + proc.mem;
        groups.set(id, row);
    }
    return Array.from(groups.values());
}

function processList({all, list}, view) {
    if (view === "grouped" || view === "topGrouped") list = groupThreads(list);
    if (view === "top" || view === "topGrouped") {
        list = list.toSorted((a, b) => b.cpu - a.cpu || b.mem - a.mem).slice(0, 5);
        return {all, list: list.map(({pid, name, cpu, mem}) => ({pid, name, cpu, mem}))};
    }
    return {all, list: list.map(({pid, tgid, name, user, cpu, mem, state, started, startedMs}) =>
        ({pid, tgid, name, user, cpu, mem, state, started, startedMs}))};
}

module.exports = {processList};
