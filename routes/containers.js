const express = require("express");
const createDockerClient = require("../lib/dockerClient");
const { parseStats, demuxDockerLogs } = require("../lib/containerStream");

const router = express.Router();
const docker = createDockerClient();

const sse = (res, event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
};

router.get("/", async (req, res) => {
    const containers = await docker.listContainers({ all: true });
    res.json(containers);
});

const action = (name) => async (req, res) => {
    const container = docker.getContainer(req.params.id);
    await container[name]();
    res.json({ ok: true });
};

router.get("/:id/stats", async (req, res) => {
    const container = docker.getContainer(req.params.id);
    res.set({
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
    });
    res.flushHeaders();

    let closed = false;
    let statsStream = null;
    let infoTimer = null;
    const send = (event, data) => { if (!closed) sse(res, event, data); };

    const sendInfo = async () => {
        try {
            const info = await container.inspect({ size: true });
            send("info", {
                id: info.Id,
                name: info.Name.replace(/^\//, ""),
                state: info.State.Status,
                image: info.Config.Image,
                sizeRw: info.SizeRw || 0,
                sizeRootFs: info.SizeRootFs || 0,
            });
        } catch (err) {
            send("error", { message: err.message });
        }
    };

    await sendInfo();

    try {
        statsStream = await container.stats({ stream: true });
        let buffer = "";
        statsStream.on("data", (chunk) => {
            buffer += chunk.toString("utf8");
            const lines = buffer.split("\n");
            buffer = lines.pop();
            for (const line of lines) {
                if (!line.trim()) continue;
                try {
                    send("stats", parseStats(JSON.parse(line)));
                } catch {
                    // ignore partial or malformed stats frames
                }
            }
        });
        statsStream.on("end", () => send("ended", {}));
        statsStream.on("error", (err) => send("error", { message: err.message }));
        infoTimer = setInterval(sendInfo, 15000);
    } catch (err) {
        send("error", { message: err.message });
    }

    res.on("close", () => {
        closed = true;
        clearInterval(infoTimer);
        statsStream?.destroy();
    });
});

router.get("/:id/logs", async (req, res) => {
    const container = docker.getContainer(req.params.id);
    res.set({
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
    });
    res.flushHeaders();

    let closed = false;
    let logStream = null;
    let flushTimer = null;
    const send = (event, data) => { if (!closed) sse(res, event, data); };

    try {
        const info = await container.inspect();
        logStream = await container.logs({
            follow: true,
            stdout: true,
            stderr: true,
            timestamps: true,
            tail: 200,
        });
        let buffer = Buffer.alloc(0);
        let batch = [];
        const flush = () => {
            if (!batch.length) return;
            if (batch.length > 200) {
                const dropped = batch.length - 200;
                batch = [{ stream: "stdout", line: `… ${dropped} log lines dropped` }, ...batch.slice(-200)];
            }
            send("logs", batch);
            batch = [];
        };
        flushTimer = setInterval(flush, 100);
        logStream.on("data", (chunk) => {
            buffer = Buffer.concat([buffer, chunk]);
            const { lines, rest } = demuxDockerLogs(buffer, !!info.Config.Tty);
            buffer = rest;
            for (const item of lines) {
                if (item.line) batch.push({ ...item, line: item.line.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "") });
            }
        });
        logStream.on("end", () => { flush(); send("ended", {}); });
        logStream.on("error", (err) => send("error", { message: err.message }));
    } catch (err) {
        send("error", { message: err.message });
    }

    res.on("close", () => {
        closed = true;
        clearInterval(flushTimer);
        logStream?.destroy();
    });
});

router.post("/:id/start", action("start"));
router.post("/:id/stop", action("stop"));
router.post("/:id/restart", action("restart"));
router.delete("/:id", async (req, res) => {
    const container = docker.getContainer(req.params.id);
    await container.remove({ force: true });
    res.json({ ok: true });
});

module.exports = router;
