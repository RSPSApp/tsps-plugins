import type { GameStateChanged, PluginMessage } from "@runelite/api/events";
import { GameState } from "@runelite/api/GameState";
import { Plugin, type PluginDescriptor } from "@runelite/client/plugins/Plugin";
import { inject } from "@runelite/client/plugins/PluginInjector";
import { ClientToolbar } from "@runelite/client/ui/ClientToolbar";
import type { NavigationButton } from "@runelite/client/ui/NavigationButton";
import { send } from "../../../network/serverConnection/connection/send";
import { createLivingPlayersNavigationButton } from "./LivingPlayersPanel";
import { LivingPlayersState, type Request } from "./LivingPlayersState";

const CHANNEL = "living-player-panel";
/** How often an open panel asks again. */
const REFRESH_MS = 5000;

/**
 * A panel for a server's own Living Players, for its administrators. The server decides who may ask: until it has answered as it does
 * to an administrator there is no button, and one it refuses later loses the button.
 */
export class LivingPlayersPlugin extends Plugin {
    static descriptor: PluginDescriptor = {
        name: "Living Player Panel",
        description: "For server administrators: see what the server's Living Players are doing, add, remove, start or stop them, and look up their settings.",
        tags: ["admin", "bots", "living players"],
        enabledByDefault: false,
        configKey: "livingplayersplugin",
    };

    private readonly toolbar = inject(ClientToolbar);
    private readonly state = new LivingPlayersState();
    private readonly listeners = new Set<() => void>();
    private navigation?: NavigationButton;
    private timer?: ReturnType<typeof setInterval>;
    private version = 0;
    private snapshot = this.take();

    protected async startUp(): Promise<void> {
        // Refused harmlessly while logged out; onGameStateChanged asks again at the login.
        this.ask({ type: "status" });
    }

    protected async shutDown(): Promise<void> {
        this.forget();
    }

    onGameStateChanged(event: GameStateChanged): void {
        if (event.getGameState() === GameState.LOGGED_IN) {
            if (!this.state.status) this.ask({ type: "status" });
        } else if (event.getGameState() !== GameState.LOADING) this.forget();
    }

    onPluginMessage(event: PluginMessage): void {
        if (!this.isStarted() || event.channel !== CHANNEL || !this.state.accept(event.data)) return;
        this.showButton(!!this.state.status);
        this.publish();
    }

    /** The panel is open: its figures are asked for now, and again while it stays open. */
    opened(): () => void {
        this.refresh();
        clearInterval(this.timer);
        const timer = (this.timer = setInterval(() => this.refresh(), REFRESH_MS));
        return () => clearInterval(timer);
    }
    subscribe(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }
    getState() {
        return this.snapshot;
    }

    page(from: number): void {
        this.ask({ type: "list", from: Math.max(0, from), find: this.state.find });
    }
    find(part: string): void {
        this.state.find = part;
        this.publish();
        this.page(0);
    }
    show(name: string): void {
        this.state.chosen = name;
        this.ask({ type: "one", name });
    }
    back(): void {
        this.state.one = this.state.chosen = this.state.settings = this.state.said = undefined;
        this.publish();
        if (!this.state.list) this.page(0);
    }
    openSettings(): void {
        this.state.settings = [];
        this.state.one = this.state.chosen = this.state.said = undefined;
        this.publish();
        this.ask({ type: "settings" });
    }
    /** The same words as the server's ::living command. */
    run(...words: string[]): void {
        this.ask({ type: "do", words });
    }

    private refresh(): void {
        this.ask({ type: "status" });
        if (this.state.settings) return;
        if (this.state.chosen) this.show(this.state.chosen);
        else this.page(this.state.list?.from ?? 0);
    }
    private ask(data: Request): void {
        send({ type: "plugin_message", payload: { channel: CHANNEL, data } });
    }
    private showButton(shown: boolean): void {
        if (shown === !!this.navigation) return;
        if (this.navigation) this.toolbar.removeNavigation(this.navigation);
        this.navigation = shown ? createLivingPlayersNavigationButton(this) : undefined;
        if (this.navigation) this.toolbar.addNavigation(this.navigation);
        else clearInterval(this.timer);
    }
    private forget(): void {
        this.state.clear();
        this.showButton(false);
        this.publish();
    }
    private take() {
        const { status, list, one, said, find, settings } = this.state;
        return { status, list, one, said, find, settings, version: this.version };
    }
    private publish(): void {
        this.version++;
        this.snapshot = this.take();
        for (const listener of [...this.listeners]) listener();
    }
}
