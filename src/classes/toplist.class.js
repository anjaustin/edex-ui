// Keep cells in place across samples. Only write values that changed.
function renderRows(table, list, template, values) {
    while (table.children.length > list.length) table.lastElementChild.remove();
    list.forEach((proc, i) => {
        let row = table.children[i];
        if (!row) {
            row = document.createElement("tr");
            row.innerHTML = template;
            table.append(row);
        }
        values(proc).forEach((value, column) => {
            const cell = row.cells[column];
            const label = cell.firstElementChild || cell;
            const text = String(value ?? "");
            if (label.textContent !== text) label.textContent = text;
        });
    });
}

const percent = value => `${Math.round(value * 10) / 10}%`;

class Toplist {
    constructor(parentId, onCount = () => {}) {
        if (!parentId) throw "Missing parameters";

        // Create DOM
        this.parent = document.getElementById(parentId);
        this._element = document.createElement("div");
        this._element.setAttribute("id", "mod_toplist");
        this._element.innerHTML = `<h1>TOP PROCESSES<i>PID | NAME | CPU | MEM</i></h1><br>
        <table id="mod_toplist_table"></table>`;
        this._element.onclick = () => this.processList();

        this.parent.append(this._element);

        this.onCount = onCount;
        this.poll();
    }
    // Only the open dialog needs all the rows. One sample drives the task
    // count, the top five and (when open) the sortable process table.
    poll(details) {
        clearInterval(this.listUpdater);
        this.details = details;
        this.listUpdater = setInterval(() => this.updateList(), details ? 1000 : 2000);
        this.updateList();
    }
    async updateList() {
        if (this.currentlyUpdating) return;
        const details = this.details;
        const group = window.settings.excludeThreadsFromToplist;
        const view = details ? (group ? "grouped" : undefined) : (group ? "topGrouped" : "top");
        this.currentlyUpdating = true;
        try {
            const {all, list} = await window.si.processes(view);
            if (this.details !== details) return;
            this.onCount(all);
            const top = details ? list.toSorted((a, b) => b.cpu - a.cpu || b.mem - a.mem).slice(0, 5) : list;
            this.renderTop(top);
            if (details) details(list);
        } catch (error) {
            console.warn(error);
        } finally {
            this.currentlyUpdating = false;
            // The dialog changed while the worker was sampling.
            if (this.details !== details) this.updateList();
        }
    }
    renderTop(list) {
        renderRows(document.getElementById("mod_toplist_table"), list,
            `<td></td> <td><strong></strong></td> <td></td> <td></td>`,
            proc => [proc.pid, proc.name, percent(proc.cpu), percent(proc.mem)]);
    }

    processList(){
        if (document.getElementById("processList")) return;
        let sortKey;
        let ascending = false;

        function setSortKey(fieldName){
            if (sortKey === fieldName){
                if (ascending){
                    sortKey = undefined;
                    ascending = false;
                }
                else{
                    ascending = true;
                }
            }
            else {
                sortKey = fieldName;
                ascending = false;
            }
        }

        function formatRuntime(ms){
            if (!Number.isFinite(ms) || ms < 0) return "--";
            const msInDay = 24 * 60 * 60 * 1000;
            let days = Math.floor(ms / msInDay);
            let remainingMS = ms % msInDay;

            const msInHour = 60 * 60 * 1000;
            let hours = Math.floor(remainingMS / msInHour);
            remainingMS = ms % msInHour;

            let msInMin = 60 * 1000;
            let minutes = Math.floor(remainingMS / msInMin);
            remainingMS = ms % msInMin;

            let seconds = Math.floor(remainingMS / 1000);

            return `${days < 10 ? "0" : ""}${days}:${hours < 10 ? "0" : ""}${hours}:${minutes < 10 ? "0" : ""}${minutes}:${seconds < 10 ? "0" : ""}${seconds}`;
        }

        function updateProcessList(list) {
            const now = Date.now();
            // A displayed local time can occur twice when daylight saving ends.
            for (const proc of list) proc.runtime = now - (proc.startedMs ?? Date.parse(proc.started));
            const direction = ascending ? 1 : -1;
            list.sort((a, b) => {
                switch (sortKey) {
                    case "PID": return direction * (a.pid - b.pid);
                    case "Name": return direction * a.name.localeCompare(b.name);
                    case "User": return direction * (a.user || "").localeCompare(b.user || "");
                    case "CPU": return direction * (a.cpu - b.cpu);
                    case "Memory": return direction * (a.mem - b.mem);
                    case "State": return direction * (a.state || "").localeCompare(b.state || "");
                    case "Started": return direction * (b.runtime - a.runtime);
                    case "Runtime": return direction * (a.runtime - b.runtime);
                    default: return b.cpu - a.cpu || b.mem - a.mem;
                }
            });
            renderRows(document.getElementById("processList"), list,
                `<td class="pid"></td> <td class="name"></td> <td class="user"></td> <td class="cpu"></td>
                 <td class="mem"></td> <td class="state"></td> <td class="started"></td> <td class="runtime"></td>`,
                proc => [proc.pid, proc.name, proc.user, percent(proc.cpu), percent(proc.mem),
                    proc.state, proc.started, formatRuntime(proc.runtime)]);
        }

        new Modal(
            {
                type: "custom",
                title: "Active Processes",
                html: `
<table id=\"processContainer\">
    <thead>
        <tr>
            <td class="pid header">PID</td>
            <td class="name header">Name</td>
            <td class="user header">User</td>
            <td class="cpu header">CPU</td>
            <td class="mem header">Memory</td>
            <td class="state header">State</td>
            <td class="started header">Started</td>
            <td class="runtime header">Runtime</td>
        </tr>
    </thead>
    <tbody id=\"processList\">
    </tbody>
  </table>`,
            },
            () => this.poll()
        );

        const headers = document.querySelectorAll("#processContainer .header");
        for (let header of headers){
            let title = header.textContent;
            header.addEventListener("click", () => {
                for (let header of headers) {
                    header.textContent = header.textContent.replace('\u25B2', "").replace('\u25BC', "");
                }
                setSortKey(title);
                if (sortKey){
                    header.textContent = `${title}${ascending ? '\u25B2' : '\u25BC'}`;
                }
            });
        }

        this.poll(updateProcessList);
    }
}

module.exports = {
    Toplist
};
