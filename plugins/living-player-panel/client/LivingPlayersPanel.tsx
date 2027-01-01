import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { NavigationButton } from "@runelite/client/ui/NavigationButton";
import type { LivingPlayersPlugin } from "./LivingPlayersPlugin";
import { PAGE, type One, type Option } from "./LivingPlayersState";
import "./LivingPlayersPanel.css";

function PeopleIcon({ label }: { label: string }): JSX.Element {
    return (
        <svg className="rl-sidebar-icon-svg" viewBox="0 0 24 24" role="img" aria-label={label}>
            <g stroke="#8bc34a" fill="none">
                <circle cx="9" cy="8" r="3.5" />
                <path d="M2.5 20c0-4 3-6.5 6.5-6.5s6.5 2.5 6.5 6.5" />
                <circle cx="17" cy="9" r="2.5" />
                <path d="M17 14c2.7 0 4.5 2 4.5 5" />
            </g>
        </svg>
    );
}

const fact = (label: string, value: string | number | null) =>
    value === null || value === "" ? null : (
        <div>
            <dt>{label}</dt>
            <dd>{value}</dd>
        </div>
    );

function Character({ one, back }: { one: One; back: () => void }): JSX.Element {
    return (
        <>
            <button type="button" className="living-back" onClick={back}>
                Back to the list
            </button>
            <div className="living-now">
                <h3>{one.name}</h3>
                <p>{one.step ?? one.doing ?? "Just logged in"}</p>
            </div>
            <dl className="living-levels">
                {fact("Combat", one.combat)}
                {fact("Total level", one.total)}
                {fact("Quests", one.quests)}
            </dl>
            <dl className="living-facts">
                {fact("Doing", one.doing)}
                {fact("Why", one.why)}
                {fact("Goal", one.goal)}
                {fact("Last step", one.went && one.went.toLowerCase().replace(/_/g, " "))}
                {fact("At", one.at && `${one.at.x}, ${one.at.y}, ${one.at.z}`)}
            </dl>
            {one.recent.length ? (
                <>
                    <h4>Lately</h4>
                    <ul className="living-recent">
                        {one.recent.map((entry, index) => (
                            <li key={index}>{entry.text}</li>
                        ))}
                    </ul>
                </>
            ) : null}
        </>
    );
}

/** One setting as it stands. The server's own Plugins panel changes it. */
function Setting({ option }: { option: Option }): JSX.Element {
    const { type, value, label, help, values } = option;
    const shown = type === "boolean" ? (value ? "On" : "Off") : (values.find(choice => choice.value === value)?.label ?? String(value));
    return (
        <li>
            <div className="living-setting">
                <span>{label}</span>
                <strong className={value === false ? "living-off" : undefined}>{shown}</strong>
            </div>
            {help ? <p>{help}</p> : null}
        </li>
    );
}

/** More switches than this under one heading stand side by side, without their help. */
const SIDE_BY_SIDE = 8;

/** The settings under the server's own headings; in each, what takes a value comes before what is switched on or off. */
function Settings({ settings }: { settings: Option[] }): JSX.Element {
    if (!settings.length) return <p className="living-quiet">Waiting for the server.</p>;
    return (
        <>
            <p className="living-quiet">Change these in the server's Plugins panel. They count after a restart.</p>
            {[...new Set(settings.map(option => option.group))].map(group => {
                const all = settings.filter(option => option.group === group), switches = all.filter(option => option.type === "boolean");
                const small = switches.length === all.length && all.length > SIDE_BY_SIDE;
                return (
                    <section className="living-group" key={group ?? ""}>
                        {group ? <h4>{group}</h4> : null}
                        <ul className={small ? "living-settings living-switches" : "living-settings"}>
                            {[...all.filter(option => option.type !== "boolean"), ...switches].map(option => (
                                <Setting key={option.key} option={small ? { ...option, help: null } : option} />
                            ))}
                        </ul>
                    </section>
                );
            })}
        </>
    );
}

/** How many play, then the list, one character or the settings. */
export function LivingPlayersPanel({ plugin }: { plugin: LivingPlayersPlugin }): JSX.Element {
    const subscribe = useCallback((listener: () => void) => plugin.subscribe(listener), [plugin]);
    const getSnapshot = useCallback(() => plugin.getState(), [plugin]);
    const { status, list, one, said, find, settings } = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    const [amount, setAmount] = useState("5");
    const [stopping, setStopping] = useState(false);
    useEffect(() => plugin.opened(), [plugin]);
    if (!status) return <p className="rl-sidebar-panel-copy">Waiting for the server.</p>;
    const valid = /^[1-9]\d{0,3}$/.test(amount);
    const last = list ? list.from + list.rows.length : 0;
    return (
        <div className="rl-sidebar-panel-content rl-sidebar-scrollable living-panel">
            <div className="living-status">
                <div className="living-count">
                    <strong>{status.playing} playing</strong>
                    <span>{status.most} at most</span>
                </div>
                <progress value={status.playing} max={Math.max(status.most, 1)} aria-label="Playing, of the most there can be" />
                <p className="living-quiet">
                    {status.total} in all, {status.running ? "running" : "stopped"}. Server memory {status.memory} MB.
                </p>
            </div>
            {status.missing.length ? (
                <p className="living-notice living-warning" role="alert">
                    Missing: {status.missing.join(", ")}.
                </p>
            ) : null}
            <div className="living-views">
                <button type="button" aria-pressed={!settings} onClick={() => plugin.back()}>
                    Players
                </button>
                <button type="button" aria-pressed={!!settings} onClick={() => { if (!settings) plugin.openSettings(); }}>
                    Settings
                </button>
            </div>
            {said ? (
                <p className="living-notice" role="status">
                    {said}
                </p>
            ) : null}
            {settings ? (
                <Settings settings={settings} />
            ) : one ? (
                <Character one={one} back={() => plugin.back()} />
            ) : (
                <>
                    <div className="living-buttons">
                        <input type="number" min={1} max={9999} step={1} value={amount} aria-label="How many to add or remove" onChange={event => setAmount(event.target.value)} />
                        <button type="button" className="living-main" disabled={!valid} onClick={() => plugin.run("add", amount)}>
                            Add
                        </button>
                        <button type="button" disabled={!valid || !status.total} onClick={() => plugin.run("remove", amount)}>
                            Remove
                        </button>
                    </div>
                    <div className="living-buttons">
                        {!status.running ? (
                            <button type="button" disabled={!status.total} onClick={() => plugin.run("start")}>
                                Start all
                            </button>
                        ) : stopping ? (
                            <>
                                <button type="button" className="living-stop" onClick={() => { setStopping(false); plugin.run("stop"); }}>
                                    Log out all {status.total}
                                </button>
                                <button type="button" onClick={() => setStopping(false)}>
                                    Keep them
                                </button>
                            </>
                        ) : (
                            <button type="button" onClick={() => setStopping(true)}>
                                Stop all
                            </button>
                        )}
                    </div>
                    <input className="living-find" type="search" value={find} maxLength={20} placeholder="Find by name" aria-label="Find by name"
                        onChange={event => plugin.find(event.target.value)} />
                    {list && list.of > 0 ? (
                        <>
                            <ul className="living-list">
                                {list.rows.map(row => (
                                    <li key={row.name}>
                                        <button type="button" onClick={() => plugin.show(row.name)}>
                                            <strong>{row.name}</strong>
                                            <span>{row.step ?? row.doing ?? "Just logged in"}</span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                            <div className="living-pages">
                                <button type="button" disabled={list.from === 0} onClick={() => plugin.page(list.from - PAGE)}>
                                    Previous
                                </button>
                                <span>
                                    {list.from + 1} to {last} of {list.of}
                                </span>
                                <button type="button" disabled={last >= list.of} onClick={() => plugin.page(list.from + PAGE)}>
                                    Next
                                </button>
                            </div>
                        </>
                    ) : (
                        <p className="living-quiet">{find ? "Nobody by that name is playing." : "Nobody is playing."}</p>
                    )}
                </>
            )}
        </div>
    );
}

export function createLivingPlayersNavigationButton(plugin: LivingPlayersPlugin): NavigationButton {
    return NavigationButton.builder()
        .tooltip("Living Players")
        .icon(PeopleIcon)
        .priority(90)
        .panel(() => <LivingPlayersPanel plugin={plugin} />)
        .build();
}
