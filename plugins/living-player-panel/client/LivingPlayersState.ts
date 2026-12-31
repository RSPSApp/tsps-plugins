/** What the server's Living Player plugin says, checked before it is shown: it arrives from a server the client does not control. */
export type Status = { total: number; running: boolean; playing: number; most: number; missing: string[]; memory: number };
export type Row = { name: string; doing: string | null; step: string | null; total: number | null };
export type Listing = { from: number; of: number; rows: Row[] };
export type One = Row & {
    why: string | null; went: string | null; goal: string | null; combat: number | null; quests: number | null;
    at: { x: number; y: number; z: number } | null; recent: { at: number; text: string }[];
};
type Value = string | number | boolean;
/** A setting of the server plugin: `values` are the choices of an "enum", `group` the heading it stands under. */
export type Option = {
    key: string; label: string; help: string | null; group: string | null; type: "number" | "boolean" | "string" | "enum"; value: Value;
    values: { value: string; label: string }[];
};
/** Requests, as the server plugin reads them. */
export type Request = { type: "status" } | { type: "list"; from: number; find: string } | { type: "one"; name: string } | { type: "do"; words: string[] }
    | { type: "settings" };
export const PAGE = 25;

const record = (value: unknown): Record<string, unknown> | undefined =>
    value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
const count = (value: unknown): number | undefined => (Number.isInteger(value) && (value as number) >= 0 ? (value as number) : undefined);
const text = (value: unknown): string | null => (typeof value === "string" ? value.slice(0, 240) : null);
const items = (value: unknown, most: number): unknown[] => (Array.isArray(value) ? value.slice(0, most) : []);

function readRow(value: unknown): Row | undefined {
    const row = record(value), name = text(row?.name);
    return row && name ? { name, doing: text(row.doing), step: text(row.step), total: count(row.total) ?? null } : undefined;
}

const JS_TYPE = { number: "number", boolean: "boolean", string: "string", enum: "string" } as const;
function readOption(value: unknown): Option | undefined {
    const option = record(value), key = text(option?.key), label = text(option?.label), type = option?.type as Option["type"];
    if (!option || !key || !label || !Object.hasOwn(JS_TYPE, String(type)) || typeof option.value !== JS_TYPE[type]) return undefined;
    const values = items(option.values, 20).map(record).flatMap(choice => {
        const chosen = text(choice?.value);
        return chosen === null ? [] : [{ value: chosen, label: text(choice?.label) ?? chosen }];
    });
    if (type === "enum" && !values.length) return undefined;
    return { key, label, help: text(option.help), group: text(option.group), type, value: option.value as Value, values };
}

export class LivingPlayersState {
    /** Undefined until the server answers as one with the plugin does to an administrator. */
    status?: Status;
    list?: Listing;
    one?: One;
    /** The character that was asked for: an answer about any other comes too late and is left out. */
    chosen?: string;
    /** Defined while the settings are open: empty until the server has sent them. */
    settings?: Option[];
    /** What the last button or a missing character had to say. */
    said?: string;
    find = "";

    clear(): void {
        this.status = this.list = this.one = this.chosen = this.said = this.settings = undefined;
        this.find = "";
    }

    /** Takes one message; false for one that changes nothing. */
    accept(value: unknown): boolean {
        const data = record(value);
        switch (data?.type) {
            case "unavailable": // no such plugin on this server
            case "refused": // not, or no longer, an administrator
                this.clear();
                return true;
            case "status": {
                const [total, playing, most] = [data.total, data.playing, data.most].map(count);
                if (total === undefined || playing === undefined || most === undefined) return false;
                this.status = { total, playing, most, running: data.running === true,
                    missing: items(data.missing, 8).map(text).filter((entry): entry is string => !!entry),
                    memory: count(data.memory) ?? 0 };
                return true;
            }
            case "list": {
                const from = count(data.from), of = count(data.of);
                if (from === undefined || of === undefined) return false;
                this.list = { from, of, rows: items(data.rows, PAGE).map(readRow).filter((row): row is Row => !!row) };
                return true;
            }
            case "one": {
                const row = readRow(data), at = record(data.at);
                if (!row || row.name !== this.chosen) return false;
                const [x, y, z] = [at?.x, at?.y, at?.z].map(count);
                this.one = { ...row, why: text(data.why), went: text(data.went), goal: text(data.goal), combat: count(data.combat) ?? null,
                    quests: count(data.quests) ?? null, at: x === undefined || y === undefined ? null : { x, y, z: z ?? 0 },
                    recent: items(data.recent, 8).map(record).flatMap(entry => {
                        const line = text(entry?.text);
                        return line ? [{ at: Number(entry?.at) || 0, text: line }] : [];
                    }) };
                return true;
            }
            case "settings":
                if (!this.settings || !Array.isArray(data.rows)) return false;
                this.settings = items(data.rows, 40).map(readOption).filter((option): option is Option => !!option);
                return true;
            case "gone":
                if (!this.chosen || text(data.name) !== this.chosen) return false;
                this.said = `${this.chosen} is not playing now.`;
                this.one = this.chosen = undefined;
                return true;
            case "said":
                this.said = text(data.text) ?? undefined;
                return true;
            default:
                return false;
        }
    }
}
