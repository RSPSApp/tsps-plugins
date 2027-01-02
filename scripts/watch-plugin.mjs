import { lstatSync, readdirSync, watch } from "node:fs";
import { join } from "node:path";

// Windows can report reads as changes. Ignore access times.
export function snapshot(dir) {
    return JSON.stringify(readdirSync(dir, { recursive: true }).sort().map(name => {
        const info = lstatSync(join(dir, name), { bigint: true, throwIfNoEntry: false });
        return [name, info?.size.toString(), info?.mtimeNs.toString()];
    }));
}

export async function watchPlugin(dir, build) {
    let previous;
    let running = false;
    let pending = false;
    let timer;
    async function update() {
        if (running) {
            pending = true;
            return;
        }
        const current = snapshot(dir);
        if (previous === current) return;
        previous = current;
        running = true;
        try {
            await build();
        } finally {
            running = false;
            if (pending) schedule();
        }
    }
    function schedule() {
        pending = false;
        clearTimeout(timer);
        timer = setTimeout(() => update().catch(error => console.error(error.message)), 250);
    }
    const watcher = watch(dir, { recursive: true }, schedule);
    try {
        await update();
        return watcher;
    } catch (error) {
        watcher.close();
        clearTimeout(timer);
        throw error;
    }
}
