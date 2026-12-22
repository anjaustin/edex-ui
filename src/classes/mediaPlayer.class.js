class MediaPlayer {
    constructor(opts) {
        const modalElementId = "modal_" + opts.modalId;
        const type = opts.type;
        const icons = require("../assets/icons/file-icons.json");
        const iconcolor = `rgb(${window.theme.r}, ${window.theme.g}, ${window.theme.b})`;
        const mediaContainer = document.getElementById(modalElementId).querySelector(".media_container");
        const media = document.getElementById(modalElementId).querySelector(type);
        const mediaControls = document.getElementById(modalElementId).querySelector(".media_controls");
        const playpause = document.getElementById(modalElementId).querySelector(".playpause");
        const volumeIcon = document.getElementById(modalElementId).querySelector(".volume_icon");
        const volume = document.getElementById(modalElementId).querySelector(".volume");
        const volumeBar = document.getElementById(modalElementId).querySelector(".volume_bar");
        const progress = document.getElementById(modalElementId).querySelector(".progress");
        const progressBar = document.getElementById(modalElementId).querySelector(".progress_bar");
        const fullscreen = document.getElementById(modalElementId).querySelector(".fs");
        const mediaTime = document.getElementById(modalElementId).querySelector(".media_time");

        let volumeDrag = false;
        let fullscreenTimeout;
        const controller = new AbortController();
        const options = { signal: controller.signal };
        const status = document.createElement("div");
        status.setAttribute("role","status");
        mediaContainer.append(status);
        const report = error => {
            if (!controller.signal.aborted && error.name !== "AbortError") status.textContent = error.message;
        };
        this.dispose = () => {
            controller.abort();
            clearTimeout(fullscreenTimeout);
            mediaContainer.removeEventListener("mousemove", this.handleFullscreenControls);
            if (document.fullscreenElement === mediaContainer) document.exitFullscreen().catch(report);
            media.pause();
            media.replaceChildren();
            media.load();
        };
        media.controls = false;
        mediaControls.setAttribute("data-state", "visible");
        const control = (element, role, label) => {
            element.tabIndex = 0;
            element.setAttribute("role", role);
            element.ariaLabel = label;
            element.addEventListener("focus", () => {
                clearTimeout(fullscreenTimeout);
                this.fullscreenVisible();
            });
            if (role === "slider") {
                element.ariaValueMin = "0";
                element.ariaValueMax = "100";
                element.ariaValueNow = element === volume ? "100" : "0";
            }
            element.addEventListener("keydown", event => {
                if (role === "button") {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    if (!event.repeat) element.click();
                    return;
                }
                const delta = {ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1};
                if (!Object.hasOwn(delta, event.key) && !["Home","End"].includes(event.key)) return;
                event.preventDefault();
                const max = element === volume ? 1 : media.duration;
                if (!Number.isFinite(max) || max <= 0) return;
                const value = element === volume ? media.volume : media.currentTime;
                const next = event.key === "Home" ? 0 : event.key === "End" ? max :
                    Math.max(0, Math.min(max, value + delta[event.key] * (element === volume ? 0.05 : 5)));
                if (element === volume) {
                    media.muted = false;
                    media.volume = next;
                } else media.currentTime = next;
                element.ariaValueNow = String(Math.round(100 * next / max));
            });
        };
        control(playpause, "button", "Play");
        control(volumeIcon, "button", "Mute");
        control(volume, "slider", "Volume");
        control(progress, "slider", "Seek");
        if (fullscreen) control(fullscreen, "button", "Enter fullscreen");

        this.changeButtonState = (type) => {
            playpause.ariaLabel = media.paused || media.ended ? "Play" : "Pause";
            if (media.paused || media.ended) {
                playpause.setAttribute("data-state", "play");
                playpause.innerHTML = `
                    <svg viewBox="0 0 ${icons["play"].width} ${icons["play"].height}" fill="${iconcolor}">
                        ${icons["play"].svg}
                    </svg>`;
            } else {
                playpause.setAttribute("data-state", "pause");
                playpause.innerHTML = `
                    <svg viewBox="0 0 ${icons["pause"].width} ${icons["pause"].height}" fill="${iconcolor}">
                        ${icons["pause"].svg}
                    </svg>`;
            }
        };

        this.setFullscreenData = (state) => {
            if (fullscreen === null) { return; }
            fullscreen.ariaLabel = state ? "Exit fullscreen" : "Enter fullscreen";
            mediaContainer.setAttribute("data-fullscreen", !!state);
            fullscreen.setAttribute("data-state", !!state ? "cancel-fullscreen" : "go-fullscreen");
            const buttonIcon = !!state ? "fullscreen-exit" : "fullscreen";
            fullscreen.innerHTML = `
                <svg viewBox="0 0 ${icons[buttonIcon].width} ${icons[buttonIcon].height}" fill="${iconcolor}">
                    ${icons[buttonIcon].svg}
                </svg>`;
        };

        this.handleFullscreen = async () => {
            status.textContent = "";
            try {
                if (document.fullscreenElement === mediaContainer) await document.exitFullscreen();
                else await mediaContainer.requestFullscreen();
            } catch (error) { report(error); }
        };

        this.handleFullscreenControls = () => {
            this.fullscreenVisible();
            clearTimeout(fullscreenTimeout);
            fullscreenTimeout = setTimeout(this.fullscreenHidden, 2000);
        };

        this.fullscreenHidden = () => {
            if (mediaControls.querySelector(":focus-visible")) return;
            mediaContainer.style.cursor = "none";
            mediaControls.classList.add("fullscreen_hidden");
        };

        this.fullscreenVisible = () => {
            mediaContainer.style.cursor = "default";
            mediaControls.classList.remove("fullscreen_hidden");
        };

        this.mediaTimeToHMS = (time) => {
            let seconds = parseInt(time)
            const hours = parseInt(seconds / 3600);
            seconds = seconds % 3600;
            const minutes = parseInt(seconds / 60);
            seconds = seconds % 60;
            return (hours < 10 ? "0" : "") + hours + ":" +
                (minutes < 10 ? "0" : "") + minutes + ":" +
                (seconds < 10 ? "0" : "") + seconds;
        };

        const fraction = (element,x) => {
            const {left,width} = element.getBoundingClientRect();
            if (width > 0) return Math.max(0,Math.min(1,(x - left) / width));
        };
        this.updateVolume = x => {
            const vol = fraction(volume,x);
            if (vol == null) return;
            media.volume = vol;
        };

        this.updateVolumeIcon = (vol) => {
            let icon = (vol > 0) ? "volume" : "mute";
            volumeIcon.innerHTML = `<svg viewBox="0 0 ${icons[icon].width} ${icons[icon].height}" fill="${iconcolor}">
                                        ${icons[icon].svg}
                                    </svg>`;
        };

        media.addEventListener("loadedmetadata", () => {
            mediaTime.textContent = "00:00:00";
            status.textContent = "";
        });
        const failed = () => report(Error(`Cannot play this ${type} file.`));
        media.addEventListener("error", failed, options);
        media.querySelector("source")?.addEventListener("error", failed, options);
        media.addEventListener("play", () => { this.changeButtonState("playpause") }, false);
        media.addEventListener("pause", () => { this.changeButtonState("playpause") }, false);
        media.addEventListener("timeupdate", () => {
            if (Number.isFinite(media.duration) && media.duration > 0) {
                progressBar.style.width = Math.floor((media.currentTime / media.duration) * 100) + "%";
                progress.ariaValueNow = String(Math.round(100 * media.currentTime / media.duration));
            }
            mediaTime.textContent = this.mediaTimeToHMS(media.currentTime);
        });

        volume.addEventListener("mousedown", (e) => {
            volumeDrag = true;
            media.muted = false;
            this.updateVolume(e.clientX);
        });

        volumeIcon.addEventListener("click", () => {
            media.muted = !media.muted;
        });
        media.addEventListener("volumechange", () => {
            volumeIcon.ariaLabel = media.muted ? "Unmute" : "Mute";
            volume.ariaValueNow = String(Math.round(media.volume * 100));
            volumeBar.style.clip = `rect(0px, ${media.volume * 5}vw,2vh,0px)`;
            this.updateVolumeIcon(media.muted ? 0 : media.volume);
        }, options);

        progress.addEventListener("click", function(e) {
            const pos = fraction(progress,e.clientX);
            if (pos == null || !Number.isFinite(media.duration) || media.duration <= 0) return;
            media.currentTime = pos * media.duration;
        });
        playpause.addEventListener("click", () => {
            if (media.paused || media.ended) media.play().catch(report);
            else media.pause();
        });
        if (fullscreen) fullscreen.addEventListener("click", () => { this.handleFullscreen() });

        document.addEventListener("fullscreenchange", () => {
            const active = document.fullscreenElement === mediaContainer;
            this.setFullscreenData(active);
            if (active) {
                this.handleFullscreenControls();
                mediaContainer.addEventListener("mousemove", this.handleFullscreenControls, options);
            } else {
                clearTimeout(fullscreenTimeout);
                mediaContainer.removeEventListener("mousemove", this.handleFullscreenControls);
                this.fullscreenVisible();
            }
        }, options);
        document.addEventListener("mouseup", (e) => {
            if (volumeDrag) {
                volumeDrag = false;
                this.updateVolume(e.clientX);
            }
        }, options);
        document.addEventListener("mousemove", (e) => {
            if (volumeDrag) {
                this.updateVolume(e.clientX);
            }
        }, options);
    }
}

module.exports = {
    MediaPlayer
};
