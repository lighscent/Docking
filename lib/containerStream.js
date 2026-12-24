function parseStats(s) {
    const cpuDelta = s.cpu_stats.cpu_usage.total_usage - (s.precpu_stats.cpu_usage?.total_usage || 0);
    const systemDelta = s.cpu_stats.system_cpu_usage - (s.precpu_stats.system_cpu_usage || 0);
    const cpus = s.cpu_stats.online_cpus || s.cpu_stats.cpu_usage.percpu_usage?.length || 1;
    const cpuPercent = systemDelta > 0 ? (cpuDelta / systemDelta) * cpus * 100 : 0;

    const mem = s.memory_stats || {};
    const memUsage = Math.max(0, (mem.usage || 0) - (mem.stats?.cache || 0));
    const memLimit = mem.limit || 0;
    const memPercent = memLimit > 0 ? (memUsage / memLimit) * 100 : 0;

    let rxBytes = 0;
    let txBytes = 0;
    for (const net of Object.values(s.networks || {})) {
        rxBytes += net.rx_bytes || 0;
        txBytes += net.tx_bytes || 0;
    }

    const blk = s.blkio_stats?.io_service_bytes_recursive || [];
    const readBytes = blk.filter((e) => e.op === "Read").reduce((sum, e) => sum + (e.value || 0), 0);
    const writeBytes = blk.filter((e) => e.op === "Write").reduce((sum, e) => sum + (e.value || 0), 0);

    return {
        read: s.read,
        cpuPercent: Number(cpuPercent.toFixed(2)),
        memory: { usage: memUsage, limit: memLimit, percent: Number(memPercent.toFixed(1)) },
        network: { rxBytes, txBytes },
        blockIO: { readBytes, writeBytes },
        pids: s.pids_stats?.current || 0,
    };
}

// Docker multiplexes non-TTY log streams with an 8-byte header: [type, 0, 0, 0, length(4 BE)].
function demuxDockerLogs(buffer, tty) {
    const lines = [];
    if (tty) {
        const text = buffer.toString("utf8");
        const parts = text.split("\n");
        buffer = Buffer.from(parts.pop(), "utf8");
        for (const line of parts) lines.push({ stream: "stdout", line });
        return { lines, rest: buffer };
    }

    let offset = 0;
    while (buffer.length - offset >= 8) {
        const stream = buffer[offset] === 2 ? "stderr" : "stdout";
        const length = buffer.readUInt32BE(offset + 4);
        if (buffer.length - offset < 8 + length) break;
        const text = buffer.slice(offset + 8, offset + 8 + length).toString("utf8");
        for (const line of text.replace(/\n$/, "").split("\n")) {
            lines.push({ stream, line });
        }
        offset += 8 + length;
    }
    return { lines, rest: buffer.slice(offset) };
}

module.exports = { parseStats, demuxDockerLogs };
