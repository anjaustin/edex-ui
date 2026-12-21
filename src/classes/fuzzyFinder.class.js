class FuzzyFinder {
    constructor() {
        window.keyboard.detach();
        this.disp = new Modal({
            type: "custom", title: "Fuzzy cwd file search",
            html: `<input type="search" id="fuzzyFinder" placeholder="Search file in cwd..." />
                <ul id="fuzzyFinder-results"></ul>`,
            buttons: [{label: "Select", action: () => this.submit()}]
        }, () => {
            delete window.activeFuzzyFinder;
            window.restoreInput();
        });
        this.input = document.getElementById("fuzzyFinder");
        this.results = document.getElementById("fuzzyFinder-results");
        this.input.addEventListener("input", () => this.search(this.input.value));
        this.input.addEventListener("change", e => { if (e.detail === "enter") this.submit(); });
        this.input.addEventListener("keydown", e => {
            if (e.key === "Enter") this.submit();
            else if (e.key === "Escape") this.disp.close();
            else if (e.key === "ArrowDown") this.select(this.selected + 1);
            else if (e.key === "ArrowUp") this.select(this.selected - 1);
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
        Array.from(this.results.children).forEach((li, i) => li.classList.toggle("fuzzyFinderMatchSelected", i === this.selected));
    }
    search(text) {
        const query = text.toLowerCase();
        const prefix = [], other = [];
        for (const file of window.fsDisp.cwd) {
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
        this.select(0);
    }
    submit() {
        const file = this.matches[this.selected];
        if (file) window.fsDisp.insertPath(file.path);
        this.disp.close();
    }
}
module.exports = { FuzzyFinder };
