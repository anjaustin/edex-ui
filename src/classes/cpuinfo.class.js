class Cpuinfo {
    constructor(parentId) {
        if (!parentId) throw "Missing parameters";

        // Create initial DOM
        this.parent = document.getElementById(parentId);
        this.parent.insertAdjacentHTML("beforeend", `<div id="mod_cpuinfo"></div>`);
        this.container = document.getElementById("mod_cpuinfo");

        // Init Smoothie
        let TimeSeries = require("smoothie").TimeSeries;
        let SmoothieChart = require("smoothie").SmoothieChart;

        this.series = [];
        this.charts = [];
        const initialize = () => window.si.cpu().then(data => {
            let divide = Math.ceil(data.cores/2);
            this.divide = divide;
            this.maxSpeed = data.speedMax;
            // systeminformation 6.1.1 can substitute the timebase for both
            // fields on Apple Silicon. Its public result has no source flag.
            this.unverifiedSpeed = window.edex.platform === "darwin" && data.manufacturer === "Apple";

            const cpuName = `${data.manufacturer} ${data.brand}`.slice(0, 30);

            let innercontainer = document.createElement("div");
            innercontainer.setAttribute("id", "mod_cpuinfo_innercontainer");
            innercontainer.innerHTML = `<h1>CPU USAGE<i></i></h1>
                <div>
                    <h1># <em>1</em> - <em>${divide}</em><br>
                    <i id="mod_cpuinfo_usagecounter0">Avg. --%</i></h1>
                    <canvas id="mod_cpuinfo_canvas_0" height="60"></canvas>
                </div>
                <div>
                    <h1># <em>${divide+1}</em> - <em>${data.cores}</em><br>
                    <i id="mod_cpuinfo_usagecounter1">Avg. --%</i></h1>
                    <canvas id="mod_cpuinfo_canvas_1" height="60"></canvas>
                </div>
                <div>
                    <div>
                        <h1>${(window.edex.platform === "win32") ? "CORES" : "TEMP"}<br>
                        <i id="mod_cpuinfo_temp">${(window.edex.platform === "win32") ? data.cores : "--°C"}</i></h1>
                    </div>
                    <div>
                        <h1>SPD<br>
                        <i id="mod_cpuinfo_speed_min">--GHz</i></h1>
                    </div>
                    <div>
                        <h1>MAX<br>
                        <i id="mod_cpuinfo_speed_max">--GHz</i></h1>
                    </div>
                    <div>
                        <h1>TASKS<br>
                        <i id="mod_cpuinfo_tasks">---</i></h1>
                    </div>
                </div>`;
            innercontainer.querySelector("i").textContent = cpuName;
            if (data.cores === 1) innercontainer.querySelector("#mod_cpuinfo_canvas_1").parentElement.style.display = "none";
            this.container.append(innercontainer);
            this.tasks = innercontainer.querySelector("#mod_cpuinfo_tasks");
            if (this.taskCount !== undefined) this.tasks.textContent = this.taskCount;

            for (var i = 0; i < 2; i++) {
                this.charts.push(new SmoothieChart({
                    limitFPS: 30,
                    responsive: true,
                    millisPerPixel: 50,
                    grid:{
                        fillStyle:'transparent',
                        strokeStyle:'transparent',
                        verticalSections:0,
                        borderVisible:false
                    },
                    labels:{
                        disabled: true
                    },
                    yRangeFunction: () => {
                        return {min:0,max:100};
                    }
                }));
            }

            for (var i = 0; i < data.cores; i++) {
                // Create TimeSeries
                this.series.push(new TimeSeries());

                let serie = this.series[i];
                let options = {
                    lineWidth: 1.7,
                    strokeStyle: `rgb(${window.theme.r},${window.theme.g},${window.theme.b})`
                };

                if (i < divide) {
                    this.charts[0].addTimeSeries(serie, options);
                } else {
                    this.charts[1].addTimeSeries(serie, options);
                }
            }

            for (var i = 0; i < 2; i++) {
                this.charts[i].streamTo(document.getElementById(`mod_cpuinfo_canvas_${i}`), 500);
            }

            // Init updater
            this.updatingCPUload = false;
            this.updateCPUload();
            if (window.edex.platform !== "win32") {this.updateCPUtemp();}
            this.updatingCPUspeed = false;
            this.updateCPUspeed();
            this.loadUpdater = setInterval(() => {
                this.updateCPUload();
            }, 500);
            if (window.edex.platform !== "win32") {
                this.tempUpdater = setInterval(() => {
                    this.updateCPUtemp();
                }, 2000);
            }
            this.speedUpdater = setInterval(() => {
                this.updateCPUspeed();
            }, 1000);
        }, error => {
            console.warn(error);
            setTimeout(initialize, 5000);
        });
        initialize();
    }
    updateCPUload() {
        if (this.updatingCPUload) return;
        this.updatingCPUload = true;
        window.si.currentLoad().then(data => {
            let average = [[], []];

            if (!data?.cpus) return;

            data.cpus.forEach((e, i) => {
                if (!this.series[i] || !Number.isFinite(e.load)) return;
                this.series[i].append(Date.now(), e.load);

                if (i < this.divide) {
                    average[0].push(e.load);
                } else {
                    average[1].push(e.load);
                }
            });
            average.forEach((stats, i) => {
                average[i] = stats.length ? Math.round(stats.reduce((a, b) => a + b, 0)/stats.length) : "--";

                try {
                    document.getElementById(`mod_cpuinfo_usagecounter${i}`).innerText = `Avg. ${average[i]}%`;
                } catch(e) {
                    // Fail silently, DOM element is probably getting refreshed (new theme, etc)
                }
            });
        }).catch(console.warn).finally(() => { this.updatingCPUload = false; });
    }
    updateCPUtemp() {
        if (this.updatingCPUtemp) return;
        this.updatingCPUtemp = true;
        window.si.cpuTemperature().then(data => {
            try {
                document.getElementById("mod_cpuinfo_temp").innerText = data.max > 0 ? `${data.max}°C` : "--°C";
            } catch(e) {
                // See above notice
            }
        }).catch(console.warn).finally(() => { this.updatingCPUtemp = false; });
    }
    updateCPUspeed() {
        if (this.unverifiedSpeed) {
            for (const key of ["min", "max"]) {
                const field = document.getElementById(`mod_cpuinfo_speed_${key}`);
                field.innerText = "N/A";
                field.title = "CPU frequency unavailable: the provider may return a timebase fallback.";
            }
            return;
        }
        if (this.updatingCPUspeed) return;
        this.updatingCPUspeed = true;
        window.si.cpuCurrentSpeed().then(data => {
            const ghz = n => Number.isFinite(n) && n > 0 ? `${n}GHz` : "--GHz";
            document.getElementById("mod_cpuinfo_speed_min").innerText = ghz(data.avg);
            document.getElementById("mod_cpuinfo_speed_max").innerText = ghz(this.maxSpeed || data.max);
        }).catch(console.warn).finally(() => { this.updatingCPUspeed = false; });
    }
    updateCPUtasks(count) {
        // The first process snapshot can arrive before cpu() builds the panel.
        this.taskCount = count;
        if (this.tasks) this.tasks.textContent = count;
    }
}

module.exports = {
    Cpuinfo
};
