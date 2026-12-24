const page = document.getElementById("containerPage");
if (page) {
    const id = page.dataset.id;
    const out = document.getElementById("consoleOutput");
    const status = document.getElementById("consoleStatus");
    const toggle = document.getElementById("consoleToggle");
    const clearBtn = document.getElementById("consoleClear");

    let paused = false;
    let buffer = [];
    let pending = [];
    let frameScheduled = false;

    const fmt = (bytes) => {
        if (!bytes || bytes <= 0) return "0 B";
        const units = ["B", "KB", "MB", "GB", "TB"];
        const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
        return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
    };

    const setStatus = (text, color) => {
        status.textContent = text;
        status.className = `rounded-full border px-2 py-0.5 text-[10px] font-normal ${color || "border-line bg-canvas text-muted"}`;
    };

    const makeRow = (item) => {
        const row = document.createElement("div");
        row.className = "whitespace-pre-wrap break-all" + (item.stream === "stderr" ? " text-danger" : " text-ink");
        const match = item.line.match(/^(\S+)\s+(.*)$/);
        if (match) {
            const ts = document.createElement("span");
            ts.className = "text-muted";
            ts.textContent = match[1] + " ";
            const msg = document.createElement("span");
            if (item.stream === "stderr") msg.className = "text-danger";
            msg.textContent = match[2];
            row.append(ts, msg);
        } else {
            row.textContent = item.line;
        }
        return row;
    };

    const flushLines = (items) => {
        const nearBottom = out.scrollHeight - out.scrollTop - out.clientHeight < 60;
        const fragment = document.createDocumentFragment();
        for (const item of items) fragment.appendChild(makeRow(item));
        out.appendChild(fragment);
        const excess = out.childElementCount - 500;
        for (let i = 0; i < excess; i++) out.removeChild(out.firstChild);
        if (nearBottom) out.scrollTop = out.scrollHeight;
    };

    const scheduleFlush = () => {
        if (frameScheduled) return;
        frameScheduled = true;
        requestAnimationFrame(() => {
            frameScheduled = false;
            if (!pending.length || paused) return;
            const lines = pending.splice(0, 200);
            flushLines(lines);
            if (pending.length) scheduleFlush();
        });
    };

    const statsSource = new EventSource(`/api/containers/${id}/stats`);
    statsSource.addEventListener("info", (e) => {
        const info = JSON.parse(e.data);
        document.getElementById("statDisk").textContent = fmt(info.sizeRw);
        document.getElementById("statDiskSub").textContent = `Writable layer / rootfs ${fmt(info.sizeRootFs)}`;
    });
    statsSource.addEventListener("stats", (e) => {
        const s = JSON.parse(e.data);
        document.getElementById("statCpu").textContent = `${s.cpuPercent.toFixed(2)}%`;
        document.getElementById("barCpu").style.width = `${Math.min(s.cpuPercent, 100)}%`;
        document.getElementById("statPids").textContent = `${s.pids} processes`;

        document.getElementById("statMemory").textContent = fmt(s.memory.usage);
        document.getElementById("statMemorySub").textContent = `${fmt(s.memory.limit)} limit · ${s.memory.percent.toFixed(1)}%`;
        document.getElementById("barMemory").style.width = `${Math.min(s.memory.percent, 100)}%`;

        document.getElementById("statNetwork").textContent = `↓ ${fmt(s.network.rxBytes)}  ↑ ${fmt(s.network.txBytes)}`;
        document.getElementById("statBlockIo").textContent = `I/O ↓ ${fmt(s.blockIO.readBytes)}  ↑ ${fmt(s.blockIO.writeBytes)}`;
    });
    statsSource.addEventListener("ended", () => {
        statsSource.close();
        setStatus("stopped", "border-danger/30 bg-danger/10 text-danger");
    });
    statsSource.addEventListener("error", () => setStatus("reconnecting", "border-warning/30 bg-warning/10 text-warning"));

    const logsSource = new EventSource(`/api/containers/${id}/logs`);
    logsSource.addEventListener("open", () => {
        if (!paused) setStatus("live", "border-success/30 bg-success/10 text-success");
    });
    logsSource.addEventListener("logs", (e) => {
        const items = JSON.parse(e.data);
        if (paused) {
            for (const item of items) {
                buffer.push(item);
                if (buffer.length > 500) buffer.shift();
            }
            setStatus(`paused · ${buffer.length} buffered`, "border-warning/30 bg-warning/10 text-warning");
        } else {
            for (const item of items) {
                pending.push(item);
                if (pending.length > 1000) pending.shift();
            }
            scheduleFlush();
        }
    });
    logsSource.addEventListener("ended", () => {
        logsSource.close();
        setStatus("disconnected", "border-line bg-canvas text-muted");
    });
    logsSource.addEventListener("error", () => setStatus("reconnecting", "border-warning/30 bg-warning/10 text-warning"));

    toggle.addEventListener("click", () => {
        paused = !paused;
        toggle.innerHTML = paused
            ? '<svg class="icon"><use href="#i-play" /></svg>Resume'
            : '<svg class="icon"><use href="#i-pause" /></svg>Pause';
        if (paused) {
            pending = [];
            setStatus("paused", "border-warning/30 bg-warning/10 text-warning");
        } else {
            for (const item of buffer) pending.push(item);
            buffer = [];
            scheduleFlush();
            setStatus("live", "border-success/30 bg-success/10 text-success");
        }
    });

    clearBtn.addEventListener("click", () => {
        out.replaceChildren();
        buffer = [];
        pending = [];
    });

    window.addEventListener("pagehide", () => {
        statsSource.close();
        logsSource.close();
    });
}
