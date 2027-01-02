type Box = Window & { z: number };
type Polygon = { polygon: [number, number][]; z: number };
export type MultiZone = Box & { contains?: (x: number, y: number) => boolean };
/** A border segment on the grid: the line between two tiles, from (x1, y1) to (x2, y2), one axis constant. */
export type Segment = { x1: number; y1: number; x2: number; y2: number };

/** Cache edge crossings only for visible rows. Match the server's half-open tile-centre rule. */
export function multiZone(zone: Box | Polygon): MultiZone {
    if (!("polygon" in zone)) return zone;
    const { polygon, z } = zone;
    const xs = polygon.map(p => p[0]), ys = polygon.map(p => p[1]);
    const rows = new Map<number, number[]>();
    return {
        z, minX: Math.min(...xs), maxX: Math.max(...xs) - 1,
        minY: Math.min(...ys), maxY: Math.max(...ys) - 1,
        contains(x, y) {
            let cuts = rows.get(y);
            if (!cuts) {
                cuts = [];
                const cy = y + 0.5;
                for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
                    const [ax, ay] = polygon[i], [bx, by] = polygon[j];
                    if ((ay > cy) !== (by > cy)) cuts.push(ax + (bx - ax) * (cy - ay) / (by - ay));
                }
                cuts.sort((a, b) => a - b);
                rows.set(y, cuts);
            }
            for (let i = 0; i < cuts.length; i += 2) {
                if (x + 0.5 < cuts[i]) return false;
                if (x + 0.5 < cuts[i + 1]) return true;
            }
            return false;
        },
    };
}

/** Wilderness.LEVELLED_AREAS' surface strip: level = floor((y - 3520) / 8) + 1, from x 2944 to 3391. */
const WILDERNESS = { minX: 2944, maxX: 3391, minY: 3520 };
/** The y of the first tile of a Wilderness level (the line below it). */
export const wildernessLineY = (level: number) => WILDERNESS.minY + (level - 1) * 8;

export type Window = { minX: number; maxX: number; minY: number; maxY: number };

export function isMultiAt(zones: readonly MultiZone[], x: number, y: number, z: number): boolean {
    return zones.some((b) => b.z === z && x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY && (!b.contains || b.contains(x, y)));
}

/**
 * The borders between multi and non-multi tiles on a plane inside the window (tiles, inclusive),
 * as runs: a horizontal run is the line at y between tiles y - 1 and y.
 */
export function multiBorders(zones: readonly MultiZone[], z: number, w: Window): Segment[] {
    const near = zones.filter((b) => b.z === z && b.minX <= w.maxX + 1 && b.maxX >= w.minX - 1 && b.minY <= w.maxY + 1 && b.maxY >= w.minY - 1);
    const out: Segment[] = [];
    if (near.length === 0) return out;
    // Scan one axis along each grid line, extending a run while the two tiles beside the line differ.
    const scan = (lo: number, hi: number, aLo: number, aHi: number, differs: (line: number, t: number) => boolean, push: (line: number, from: number, to: number) => void) => {
        for (let line = lo; line <= hi + 1; line++) {
            let from = -1;
            for (let t = aLo; t <= aHi + 1; t++) {
                const d = t <= aHi && differs(line, t);
                if (d && from < 0) from = t;
                else if (!d && from >= 0) { push(line, from, t); from = -1; }
            }
        }
    };
    const m = (x: number, y: number) => isMultiAt(near, x, y, z);
    scan(w.minY, w.maxY, w.minX, w.maxX, (y, x) => m(x, y - 1) !== m(x, y), (y, a, b) => out.push({ x1: a, y1: y, x2: b, y2: y }));
    scan(w.minX, w.maxX, w.minY, w.maxY, (x, y) => m(x - 1, y) !== m(x, y), (x, a, b) => out.push({ x1: x, y1: a, x2: x, y2: b }));
    return out;
}

/** The level 20 and 30 lines (the edge of those levels' first tile row), clipped to the window. */
export function wildernessLines(w: Window): Segment[] {
    const x1 = Math.max(w.minX, WILDERNESS.minX);
    const x2 = Math.min(w.maxX + 1, WILDERNESS.maxX + 1);
    return [20, 30].map(wildernessLineY).filter((y) => y >= w.minY && y <= w.maxY + 1 && x2 > x1).map((y) => ({ x1, y1: y, x2, y2: y }));
}
