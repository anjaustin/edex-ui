window.modals = {};
const stack = [];
let opener;

// CSS stacking alone doesn't take the terminal's helper textarea out of
// focus. Claim both input paths before any asynchronous content loads.
document.addEventListener("focusin", event => {
    const owner = stack.at(-1);
    if (!owner) return;
    if (owner.element.contains(event.target)) owner.lastFocus = event.target;
    else owner.focus();
});
document.addEventListener("keydown", event => {
    const owner = stack.at(-1);
    if (!owner || event.isComposing) return;
    if (event.key === "Escape" && !document.fullscreenElement) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat) owner.close();
    } else if (event.key === "Tab") {
        const fields = [...owner.element.querySelectorAll("button,input,select,textarea,[tabindex]")]
            .filter(el => !el.disabled && el.tabIndex >= 0 && !el.hidden);
        const current = fields.indexOf(document.activeElement);
        const next = current + (event.shiftKey ? -1 : 1);
        event.preventDefault();
        (fields[next] || fields[event.shiftKey ? fields.length - 1 : 0] || owner.element).focus();
    } else if (!owner.element.contains(event.target)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        owner.focus();
    }
}, true);

class Modal {
    static get active() { return stack.at(-1); }
    constructor(options, onclose) {
        if (!options || !options.type) throw "Missing parameters";

        this.type = options.type;
        this.id = crypto.randomUUID();
        this.title = options.title || options.type || "Modal window";
        this.message = options.message || "";
        this.onclose = onclose;
        this.classes = "modal_popup";
        let buttons = [];
        let augs = [];
        let zindex = 0;

        // Reserve a slot in window.modals
        window.modals[this.id] = {};

        switch(this.type) {
            case "error":
                this.classes += " error";
                zindex = 1500;
                buttons.push({label:"PANIC", action: () => this.close()}, {label:"RELOAD", action: () => window.reloadUI()});
                augs.push("tr-clip", "bl-rect", "r-clip");
                break;
            case "warning":
                this.classes += " warning";
                zindex = 1000;
                buttons.push({label:"OK", action: () => this.close()});
                augs.push("bl-clip", "tr-clip", "r-rect", "b-rect");
                break;
            case "custom":
                this.classes += " info custom";
                zindex = 500;
                buttons = [...(options.buttons || [])];
                buttons.push({label:"Close", action: () => this.close()});
                augs.push("tr-clip", "bl-clip");
                break;
            default:
                this.classes += " info";
                zindex = 500;
                buttons.push({label:"OK", action: () => this.close()});
                augs.push("tr-clip", "bl-clip");
                break;
        }

        let DOMstring = `<div id="modal_${this.id}" role="dialog" aria-labelledby="title_${this.id}" tabindex="-1" class="${this.classes}" style="z-index:${zindex+Object.keys(window.modals).length};" augmented-ui="${augs.join(" ")} exe">
            <h1 id="title_${this.id}"></h1>
            ${this.type === "custom" ? options.html : "<h5></h5>"}
            <div></div>
        </div>`;

        this.close = () => {
            if (this.closed || options.beforeClose?.() === false) return;
            this.closed = true;
            stack.splice(stack.indexOf(this), 1);
            window.removeEventListener("mousemove", modalMousemoveHandler);
            window.removeEventListener("mouseup", modalMouseupHandler);
            window.removeEventListener("touchmove", modalTouchmoveHandler);
            window.removeEventListener("touchend", modalTouchendHandler);
            window.removeEventListener("touchcancel", modalTouchendHandler);
            let modalElement = document.getElementById("modal_"+this.id);
            modalElement.setAttribute("class", "modal_popup "+this.type+" blink");
            modalElement.inert = true;
            modalElement.removeAttribute("aria-modal");
            window.audioManager.denied.play();
            setTimeout(() => {
                modalElement.remove();
                delete window.modals[this.id];
            }, 100);

            if (stack.length) stack.at(-1).focus();
            else {
                window.keyboard?.attach();
                if (opener?.isConnected && opener.closest("#fs_disp_container,#main_shell_tabs")) opener.focus();
                else window.term?.[window.currentTerm]?.term.focus();
                opener = undefined;
            }
            this.onclose?.();
        };

        this.focus = () => {
            if (this.closed) return;
            if (!stack.length) opener = document.activeElement;
            if (stack.at(-1) !== this) {
                stack.at(-1)?.element.classList.remove("focus");
                stack.at(-1)?.element.removeAttribute("aria-modal");
                const index = stack.indexOf(this);
                if (index >= 0) stack.splice(index, 1);
                stack.push(this);
            }
            window.keyboard?.detach();
            element.classList.add("focus");
            element.setAttribute("aria-modal", "true");
            if (!element.contains(document.activeElement)) {
                (this.lastFocus?.isConnected ? this.lastFocus : element).focus({preventScroll:true});
            }
        };

        let tmp = document.createElement("div");
        tmp.innerHTML = DOMstring;
        let element = tmp.firstChild;
        this.element = element;
        element.querySelector("h1").textContent = this.title;
        if (this.type !== "custom") element.querySelector("h5").textContent = this.message;
        for (const button of buttons) {
            const control = document.createElement("button");
            control.textContent = button.label;
            control.addEventListener("click", button.action);
            element.lastElementChild.append(control);
        }

        element.addEventListener("mousedown", () => {
            this.focus();
        });
        element.addEventListener("touchstart", () => {
            this.focus();
        });

        switch(this.type) {
            case "error":
                window.audioManager.error.play();
                break;
            case "warning":
                window.audioManager.alarm.play();
                break;
            default:
                window.audioManager.info.play();
                break;
        }
        window.modals[this.id] = this;
        document.body.appendChild(element);
        this.focus();

        // Allow dragging the modal around
        let draggedModal = document.getElementById(`modal_${this.id}`);
        let dragTarget = document.querySelector(`div#modal_${this.id} > h1:first-child`);

        draggedModal.zindex = draggedModal.getAttribute("style");

        const startDrag = () => {
            let rect = draggedModal.getBoundingClientRect();
            draggedModal.posX = rect.left;
            draggedModal.posY = rect.top;
        };

        // Mouse
        function modalMousedownHandler(e) {
            startDrag();
            draggedModal.lastMouseX = e.clientX;
            draggedModal.lastMouseY = e.clientY;

            draggedModal.setAttribute("style", `${draggedModal.zindex}background: rgba(var(--color_r), var(--color_g), var(--color_b), 0.5);left: ${draggedModal.posX}px;top: ${draggedModal.posY}px;`);

            window.addEventListener("mousemove", modalMousemoveHandler);
            window.addEventListener("mouseup", modalMouseupHandler);
        }
        function modalMousemoveHandler(e) {
            draggedModal.posX = draggedModal.posX + (e.clientX - draggedModal.lastMouseX);
            draggedModal.posY = draggedModal.posY + (e.clientY - draggedModal.lastMouseY);
            draggedModal.lastMouseX = e.clientX;
            draggedModal.lastMouseY = e.clientY;

            draggedModal.setAttribute("style", `${draggedModal.zindex}background: rgba(var(--color_r), var(--color_g), var(--color_b), 0.5);left: ${draggedModal.posX}px;top: ${draggedModal.posY}px;`);
        }
        function modalMouseupHandler(e) {
            window.removeEventListener("mousemove", modalMousemoveHandler);
            draggedModal.setAttribute("style", `${draggedModal.zindex}left: ${draggedModal.posX}px;top: ${draggedModal.posY}px;`);

            window.removeEventListener("mouseup", modalMouseupHandler);
        }
        dragTarget.addEventListener("mousedown", modalMousedownHandler);

        // Touch
        function modalTouchstartHandler(e) {
            startDrag();
            draggedModal.lastMouseX = e.changedTouches[0].clientX;
            draggedModal.lastMouseY = e.changedTouches[0].clientY;

            draggedModal.setAttribute("style", `${draggedModal.zindex}background: rgba(var(--color_r), var(--color_g), var(--color_b), 0.5);left: ${draggedModal.posX}px;top: ${draggedModal.posY}px;`);

            window.addEventListener("touchmove", modalTouchmoveHandler);
            window.addEventListener("touchend", modalTouchendHandler);
            window.addEventListener("touchcancel", modalTouchendHandler);
        }
        function modalTouchmoveHandler(e) {
            draggedModal.posX = draggedModal.posX + (e.changedTouches[0].clientX - draggedModal.lastMouseX);
            draggedModal.posY = draggedModal.posY + (e.changedTouches[0].clientY - draggedModal.lastMouseY);
            draggedModal.lastMouseX = e.changedTouches[0].clientX;
            draggedModal.lastMouseY = e.changedTouches[0].clientY;

            draggedModal.setAttribute("style", `${draggedModal.zindex}background: rgba(var(--color_r), var(--color_g), var(--color_b), 0.5);left: ${draggedModal.posX}px;top: ${draggedModal.posY}px;`);
        }
        function modalTouchendHandler(e) {
            window.removeEventListener("touchmove", modalTouchmoveHandler);
            draggedModal.setAttribute("style", `${draggedModal.zindex}left: ${draggedModal.posX}px;top: ${draggedModal.posY}px;`);

            window.removeEventListener("touchend", modalTouchendHandler);
            window.removeEventListener("touchcancel", modalTouchendHandler);
        }
        dragTarget.addEventListener("touchstart", modalTouchstartHandler);

    }
}

module.exports = {
    Modal
};
