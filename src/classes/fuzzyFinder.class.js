class FuzzyFinder {
    constructor() {
        this.disp = new Modal({
            type: "custom", title: "Insert a path into the terminal",
            html: `<input type="search" id="fuzzyFinder" placeholder="Search the displayed directory..." />
                <ul id="fuzzyFinder-results"></ul><h5 role="status"></h5>`,
            buttons: [{label: "Insert path", action: () => this.submit()}]
        }, () => {
            this.input.removeAttribute("id");
            this.results.removeAttribute("id");
            delete window.activeFuzzyFinder;
        });
        this.input = this.disp.element.querySelector("#fuzzyFinder");
        this.results = this.disp.element.querySelector("#fuzzyFinder-results");
        this.status = this.disp.element.querySelector('[role="status"]');
        this.input.addEventListener("input", () => this.search(this.input.value));
        this.input.addEventListener("change", e => { if (e.detail === "enter") this.submit(); });
        this.input.addEventListener("keydown", e => {
            if (e.key === "Enter") this.submit();
            else if (e.key === "Escape") this.disp.close();
            else if (e.key === "ArrowDown") this.select(this.selected + 1);
            else if (e.key === "ArrowUp") this.select(this.selected < 0 ? -1 : this.selected - 1);
            else return;
            e.preventDefault();
        });
        this.search("");
        this.input.focus();
    }
    select(index) {
        const count = this.matches.length;
        if (!count) return;
        this.selected = (index + count) % count;
        this.status.textContent = "";
        Array.from(this.results.children).forEach((li, i) => li.classList.toggle("fuzzyFinderMatchSelected", i === this.selected));
    }
    refresh() {
        this.search(this.input.value, false);
    }
    search(text, selectFirst = true) {
        const query = text.toLowerCase();
        const prefix = [], other = [];
        const display = window.fsDisp;
        this.generation = display.generation;
        this.directory = display.cwd;
        for (const file of display.disks || display.failed ? [] : this.directory) {
            if (!file.path || (file.hidden && window.settings.hideDotfiles)) continue;
            const name = file.name.toLowerCase();
            if (name.startsWith(query)) prefix.push(file);
            else if (other.length < 5 && name.includes(query)) other.push(file);
            if (prefix.length === 5) break;
        }
        this.matches = prefix.concat(other).slice(0, 5);
        this.results.replaceChildren();
        for (let i = 0; i < 5; i++) {
            const li = document.createElement("li");
            li.textContent = this.matches[i]?.name || (i === 0 ? "No results" : "");
            if (this.matches[i]) li.addEventListener("click", () => this.select(i));
            this.results.append(li);
        }
        this.selected = -1;
        if (selectFirst) this.select(0);
        this.status.textContent = this.selected < 0 && this.matches.length ? "Listing changed. Select a result." : "";
    }
    submit() {
        const display = window.fsDisp;
        if (this.disp.closed || display.loading) return;
        if (this.generation !== display.generation || this.directory !== display.cwd) {
            this.refresh();
            return;
        }
        const file = this.matches[this.selected];
        if (!file || display.disks || display.failed || (file.hidden && window.settings.hideDotfiles)) return;
        display.insertPath(file.path);
        this.disp.close();
    }
}
module.exports = { FuzzyFinder };
