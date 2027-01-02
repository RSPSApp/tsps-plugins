"use strict";

// One step of a character's own life: what it sees, what it decides, and the watch it keeps while one of the Do modules plays the
// step.
const DoTrade = require("./DoTrade.LivingPlayer");
const DoSafety = require("./DoSafety.LivingPlayer");
const DoGather = require("./DoGather.LivingPlayer");
const DoQuest = require("./DoQuest.LivingPlayer");
const { OWN_BOATS, BOAT_PORT } = DoQuest;
const DoMake = require("./DoMake.LivingPlayer");
const DoFight = require("./DoFight.LivingPlayer");
const DoBuild = require("./DoBuild.LivingPlayer");
const Banks = require("./Banks.LivingPlayer");
const Facts = require("./data/Facts.LivingPlayer");
const Account = require("./Account.LivingPlayer");
const { possessions, remember, rememberShared } = require("./Possessions.LivingPlayer");
const { marketPrice, reserve, purchaseCost, leastCost, cannotPay, buySlots, cashToBank, cashErrand, cashFor, hasTeleportRunes, teleportSupply, questBuy, toldToBuy, travelKit, TRAVEL_MIN_TRIP } = require("./Supplies.LivingPlayer");
const Places = require("./Places.LivingPlayer");
const { bagItems, coinsHeld } = require("./Bag.LivingPlayer");
const Inventory = require("./Inventory.LivingPlayer");
const Questing = require("./Questing.LivingPlayer");
const Cooking = require("./Cooking.LivingPlayer");
const Danger = require("./Danger.LivingPlayer");
const Exchange = require("./Exchange.LivingPlayer");
const Life = require("./Life.LivingPlayer");
const World = require("./World.LivingPlayer");
const Journal = require("./Journal.LivingPlayer");
const Fighting = require("./Fighting.LivingPlayer");
const Activity = require("./Activity.LivingPlayer");
const Agenda = require("./Agenda.LivingPlayer");
const Choices = require("./Choices.LivingPlayer");
const Helper = require("./Helper.LivingPlayer");
const Settings = require("./Settings.LivingPlayer");
const Persona = require("./Persona.LivingPlayer");
const Progression = require("./Progression.LivingPlayer");
const Objectives = require("./Objectives.LivingPlayer");
const Gathering = require("./Gathering.LivingPlayer");
const Registry = require("./Registry.LivingPlayer");
const Refusal = require("./Refusal.LivingPlayer");
const Styles = require("./Styles.LivingPlayer");
const Duel = require("./Duel.LivingPlayer.js");
const Food = require("./Food.LivingPlayer");
const Hunter = require("./Hunter.LivingPlayer");
const Slayer = require("./Slayer.LivingPlayer");
const Town = require("./Town.LivingPlayer");
const Words = require("./Words.LivingPlayer");
const Selling = require("./Selling.LivingPlayer");
const Gear = require("./Gear.LivingPlayer");
const Production = require("./Production.LivingPlayer");
const Interaction = require("./Interaction.LivingPlayer");
const Agility = require("./Agility.LivingPlayer");
const Farming = require("./Farming.LivingPlayer");
const Construction = require("./Construction.LivingPlayer");
const Rewards = require("./Rewards.LivingPlayer");
const Dream = require("./Dream.LivingPlayer");
const Goals = require("./Goals.LivingPlayer");
const Window = require("./Window.LivingPlayer");
const Sneaking = require("./Sneaking.LivingPlayer");
const {
    worldOf, playsMembers, withQuestCombat, adaptersFor, reqWith, withGates, fightCandidates, lootOfFor, combatStyle
} = require("./Options.LivingPlayer");
const {
    reachOrWalk, lastSerial, inDeathsOffice, sendWalk, noRoom, pastObstacle, tryBarrier, otherSide, overRocks,
    fetchSpawn, leaveDeathsOffice, openPouchesNow
} = require("./Reaching.LivingPlayer");
const { clickJitter } = require("./Timing.LivingPlayer");
const {
    nearestKeepers, groundTiles, EXCHANGE_AT, WILD, REACH, onMap, GEAR_SHOPPING, byRoute, unreachableToRemember,
    reachableNear, DEADLY_BELOW, nearestBank
} = require("./Nearest.LivingPlayer");

// One step of the character's own life, by what a player would do: walk, pick up, fish. Every action is checked afterwards.
async function live(ctx, observation, persona, life, account, session = {}) {
    const { sdk, params } = ctx;
    const world = worldOf(ctx);
    const danger = { flee: null, fought: [] };
    const actions = reachOrWalk(ctx.actions, sdk, () => danger.flee ? "leaving: " + (danger.flee.name ?? "attacked") : null, clickJitter(persona));
    // Route plans to await, remembered in the character's own state (Routes).
    const plan = ctx.plan;
    const t0 = Date.now();
    const chatFrom = lastSerial(sdk);
    const learned = life?.learned ?? {};
    const { skilling, economy, knowledge } = Facts;
    const level = observation.skills.find(s => s.name === "fishing")?.baseLevel ?? 1;
    const lastBank = life?.bank ?? null;
    // Members content counts when the world is a members world (a client rule, sdk.client.queries.membersWorld) and the plan's `members`
    // toggle is on (default): a free-to-play character on a members world plays free content only (owner, 2026-12-20).
    const onMembers = playsMembers(sdk, params);
    const sections = skilling ? skilling.train.methodsFor("fishing", level, { members: onMembers }) : [];
    // A Group Ironman's group storage, as the client was sent it (it is sent only while the storage is open, so a non-empty list is a sighting).
    const shared = typeof sdk.client.read.getWidgetItems === "function" ? sdk.client.read.getWidgetItems(Account.GROUP_STORAGE_INV) ?? [] : [];
    const poss = possessions({ ...observation, lastBank, reserveCoins: reserve({ persona }).coins, sharedOpen: shared.length > 0, shared, lastShared: life?.shared ?? null });
    const here = sdk.client.read.location(sdk.client.read.self());
    // What it learned about places, with old empty-spawn lists carried over; the clock is the player's own (a player knows the time).
    const now = Date.now();
    let places = Places.migrate(life, now);
    const inv = bagItems(sdk);
    const rawBefore = inv.filter(item => /^raw /i.test(item.name)).length;
    // Raw meat a started quest still needs (Druidic Ritual's beef, rat, bear and chicken) is the quest's, not a catch: banking it "to cook
    // later" was refused by the inventory guard and left an idle step, 38 times over (seen live: Stress 4, Raw beef and Raw rat meat).
    const questRaw = Inventory.questItems(Questing.QUESTS, (k, q) => Boolean(life?.questsStarted?.[q.key]) && !(() => { try { return Boolean(sdk.client.queries.questComplete(sdk.client.read.self(), q.name)); } catch { return false; } })());
    const raw = [...new Set(inv.filter(item => /^raw /i.test(item.name) && !questRaw.has(item.name.toLowerCase())).map(item => item.name))];
    const cooked = [...new Set(inv.filter(item => Cooking.isCooked(item.name)).map(item => item.name))];
    const cookLevel = observation.skills.find(s => s.name === "cooking")?.baseLevel ?? 1;
    const { mode, build, policy } = account;
    // Under attack: an account that never fights leaves at once; anyone leaves when its health falls below 60%.
    const me = sdk.client.read.getPlayer?.() ?? {};
    const maxHp = observation.skills.find(s => s.name === "hitpoints")?.baseLevel ?? 10;
    // Attacked: a monster (an NPC with Attack) facing it (Danger.threats), not getPlayer().inCombat, which a banker or guard facing it
    // also sets (seen live: a bot at 5/15 by Falador's bankers "fled" 20+ cycles in a row, each one "got away").
    const attackers = Danger.threats({ npcs: sdk.client.read.getNearbyNpcs?.({ radius: 10 }) ?? [], me }).sort((a, b) => (b.combatLevel ?? 1) - (a.combatLevel ?? 1));
    const attacked = attackers.length > 0;
    const lowHealth = attacked && (me.hitpoints ?? maxHp) < 0.6 * maxHp;
    // A price it saw in a shop itself beats the economy package's estimate (Journal: remembered, with when it was seen).
    // The Grand Exchange guide price, as a player looks it up (sdk.client.read.itemValue: the GE, a price check, the Wiki). The economy's
    // stored quotes cover 183 tools and gear: without this a fighter valued cowhide, bones and raw beef at nothing, left them, and its
    // selling trips never counted them as stock (seen live: Mid 8 killed 40 cows and left every hide "not interested").
    // A guide of 1 is the game's mark for an item with no market (an enchanted meat, a coin pouch: "You can't trade that item on the
    // Grand Exchange", seen live, Mid 4 offering its Druidic Ritual meats): no price, so never stock for a trip.
    // One that cannot be traded has a guide price all the same (a Dramen staff, a Runecraft cape, seen live): not for sale to anybody.
    const guidePrice = id => { try { return id == null ? null : marketPrice(world.item(id), sdk.data.db.itemValue?.(id)); } catch { return null; } };
    // To buy at: what the Exchange's offer screen showed for it lately, when that is more (Exchange.askOf).
    const buyGuide = id => { const guide = guidePrice(id); return id == null ? guide : Exchange.askOf(life?.asks, world.item(id)?.name, guide, now); };
    const bought = economy?.acquire?.guided?.(economy.acquire, guidePrice) ?? economy?.acquire;
    const acquire = bought && { ...bought, tooFar: keepers => Life.pastExchange(nearestKeepers(sdk, keepers, here, places, now, "", policy.wilderness)[0]?.d, groundTiles(EXCHANGE_AT, World.surface(here))) };
    // The least a shop purchase may cost it (Supplies.leastCost): under that it earns first instead of setting off.
    const buyLeast = s => { const id = world.itemId(s.item); return leastCost(s, { guide: buyGuide(id), value: world.shopValue(id), shown: life?.unaffordable?.[String(s.item).toLowerCase()]?.price, persona }); };
    const rememberedPrice = id => {
        const name = Object.keys(Life.ITEM_ID).find(n => Life.ITEM_ID[n] === id);
        const seen = name ? Journal.priceOf(life, name, now) : null;
        return seen?.buy != null ? { buy: seen.buy, from: "seen " + seen.confidence } : economy?.priceOf?.(id) ?? null;
    };
    // Which activity. A plan that names one is obeyed (an explicit test assignment, still within the account's rules). Otherwise the
    // character chooses from the whole game (Choices: the knowledge catalogue, account rules first, one goal per family, its own
    // priorities, ambitions and circumstances, and the goal it committed to for its session). Without the catalogue: the older chooser.
    const questDone = name => { try { return Boolean(sdk.client.queries.questComplete(sdk.client.read.self(), name)); } catch { return false; } };
    const knownMonsters = Object.values(life?.monsters ?? {}).map(m => Fighting.opinion(m)).filter(Boolean);
    const auto = !params.activity || params.activity === "auto";
    const abandonedNow = a => {
        const entry = Journal.recentlyAbandoned(life, a, now);
        return Boolean(session.bored?.has(a)) || Activity.holdUntil(life?.holds?.[a]) > now
            || Boolean(entry && (!Activity.toolStop(entry.text) || now - entry.at < 5 * 60000));
    };
    // How long it keeps to what it chose: the same clock a step runs to (Agenda: until bored of it, a grinder for its session).
    const commitMinutes = Agenda.commitment({ agenda: session.agenda ?? {}, left: session.left ?? Infinity });
    const lvAll = Object.fromEntries(observation.skills.map(s => [String(s.name).toLowerCase(), s.baseLevel]));
    const priority = auto && params.priority && params.priority !== "auto" ? params.priority : null;
    const skip = new Set(session.skip ?? []);
    if (priority && abandonedNow(priority)) skip.add(priority);
    // What it gave up on and is not to retry yet (a hold with a retry time, longer each time it fails again): not a choice for now.
    for (const [a, h] of Object.entries(life?.holds ?? {})) if (Activity.holdUntil(h) > now) skip.add(a);
    const catalogue = auto ? (knowledge?.catalogue?.() ?? null)?.map(e => withQuestCombat(e, life?.questCombat)) ?? null : null;
    const lookupQC = k => withQuestCombat(knowledge?.lookup?.(k), life?.questCombat);
    let chose, kept = null, planned = null;
    // What can be played: the fixed adapters, and every quest the client's Quest Helper supports (Choices.helperAdapter).
    const registry = [Choices.helperAdapter(sdk.client.read.getQuestHelper?.()?.catalog?.quests ?? [], Helper.keyFor, { members: onMembers, held: Settings.questHeld(k => Questing.questHeld(life?.questLog, k, Date.now(), Helper.PLAYS), params) }), ...adaptersFor(world)];
    // Asked to quest with a quest as its wish: that quest (seen live: Spook, asked for The Restless Ghost, fetched an egg for
    // Cook's Assistant, the first unfinished walkthrough).
    const wishedQuest = params.activity === "questing" ? Object.entries(Questing.QUESTS).find(([, q]) => q.key === params.wish)?.[0] ?? null : null;
    // A quest it has no walkthrough of its own for is played from Quest Helper's steps (Helper), when the SDK can ask it.
    const helperWish = params.activity === "questing" && params.wish && !wishedQuest ? String(params.wish) : null;
    // Asked to quest with none named, and its own walkthroughs all done: the next quest Quest Helper can play (seen live: 28 quest
    // bots idled on "no quest left that it plays" with the bridge's whole list open to them).
    // Its list loads only once a quest is asked: after a login it is empty, so it opens the panel on the quest it was playing first.
    if (params.activity === "questing" && !params.wish && !(sdk.client.read.getQuestHelper?.()?.catalog?.quests?.length) && typeof actions?.questHelper === "function") {
        const open = Choices.helperOpen(life?.questLog, life?.questsStarted);
        if (open) await actions.questHelper(String(open).replace(/^quests\//, "").replace(/-/g, "_"), { timeoutTicks: 60 }).catch(() => null);
    }
    const helperAfter = params.activity === "questing" && !params.wish && Object.values(Questing.QUESTS).every(q => questDone(q.name))
        ? Choices.helperNext(sdk.client.read.getQuestHelper?.()?.catalog?.quests ?? [], { members: onMembers, held: Settings.questHeld(k => Questing.questHeld(life?.questLog, k, Date.now(), Helper.PLAYS), params), seed: persona?.seed ?? persona?.name ?? null }) : null;
    const helperQuest = helperWish ?? helperAfter;
    if (!auto) chose = { activity: params.activity, why: ["asked to"], ...(wishedQuest ? { quest: wishedQuest } : {}), ...(helperQuest ? { helperQuest } : {}) };
    else if (catalogue) {
        const names = new Map(catalogue.filter(e => e.family === "quests").map(e => [e.key, e.name])), seenDone = new Map(); // one quest-tab read per quest per step
        const doneKey = k => names.has(k) ? (seenDone.has(k) ? seenDone.get(k) : seenDone.set(k, questDone(names.get(k))).get(k)) : null;
        const seed = persona.seed ?? Persona.seedFor(observation.name);
        const whole = { ...persona, seed, ambitions: persona.ambitions ?? Persona.ambitionsFor(seed) };
        // Its lifetime ambitions, worked back to one step it can take (Progression), saved in its note across sessions. A preference
        // for the chooser, not an order: account rules, safety and a manual priority come first.
        try {
            planned = Progression.plan({ catalogue, lookup: lookupQC, requirementsOf: reqWith(withGates(knowledge.requirementsOf, world, catalogue), learned), guide: knowledge.guideOrder?.() ?? [], persona: whole,
                rules: policy, registry, levels: lvAll, combatLevel: Fighting.combatLevel(lvAll), done: doneKey, saved: life?.progress ?? null,
                minutesLeft: session.left ?? Infinity, now, abandoned: abandonedNow, seed, wish: params.wish || null,
                diaries: Objectives.DIARY_TASKS.map(r => ({ key: r.key, needs: Objectives.diaryNeeds(r, world), done: Boolean(life?.diaryDone?.[r.key]) || Objectives.diaryAside(life?.diaryStuck, r.key, Date.now()) })) });
            if (planned.step && skip.has(planned.step.activity)) planned = { ...planned, step: null };
        } catch (error) { planned = { error: String(error?.message ?? error).slice(0, 100), step: null, parents: [], retired: [] }; }
        const plannedLabel = planned.step ? Progression.label(planned.step, knowledge.lookup) : null;
        const pick = Choices.reconsider(catalogue, { priority, skip, persona: whole, seed, rules: policy, goal: planned.step ? { entry: planned.step.entry, why: "towards " + plannedLabel, bonus: Math.max(1, Math.min(Choices.GOAL_BONUS, 1 + planned.step.score)) } : null,
            levels: lvAll, combatLevel: Fighting.combatLevel(lvAll), registry, learned, coins: (poss.coins.carried ?? 0) + (poss.coins.banked ?? 0),
            done: doneKey,
            stats: life?.stats ?? {}, last: life?.goal?.session ?? null, monstersHard: knownMonsters.length > 0 && knownMonsters.every(o => o.tooHard), abandoned: abandonedNow,
            // Its circumstances: a quest it started (kept across restarts), what it holds, quests finished lately, time left today.
            started: k => Boolean(life?.questsStarted?.[k]), has: n => (poss.holds?.(n)?.total ?? 0) > 0,
            recentQuests: (life?.census?.questTimes ?? []).filter(t => now - t < 2 * 3600000).length, minutesLeft: session.left ?? Infinity,
            committed: life?.chosen?.key ? life.chosen : null, now }, { holds: life?.holds ?? {}, until: Activity.holdUntil });
        // Nothing even after every hold was reconsidered: say what is held and what the account's rules leave out.
        if (!pick.activity && (priority || skip.has("fishing") || abandonedNow("fishing"))) return { acted: false, step: { do: "idle", why: "no permitted alternative available (held: " + ([...skip].join(", ") || "none") + "; blocked " + (pick.left?.blocked ?? 0) + ", forbidden " + (pick.left?.forbidden ?? 0) + ")" }, priority };
        chose = pick.activity ? { activity: pick.activity, key: pick.key, quest: pick.offer?.quest ?? null, helperQuest: pick.offer?.helperQuest ?? null, why: pick.why, goal: pick.goal, alternatives: pick.alternatives.map(a => a.key), ambition: pick.ambition?.key ?? null, left: pick.left }
            : { activity: "fishing", why: pick.why };
        if (pick.key && life?.chosen?.key === pick.key) kept = life.chosen;
    } else {
        const quests = Questing.wantsToQuest({ persona, rules: policy, done: questDone }) && !abandonedNow("questing");
        chose = quests ? { activity: "questing", why: ["wants to finish a quest"] } : Gathering.motives({ activities: Registry.activities(Registry.forWorld(world)), persona, policy, abandoned: abandonedNow, levels: lvAll, stats: life?.stats ?? {},
            monstersHard: knownMonsters.length > 0 && knownMonsters.every(o => o.tooHard), last: life?.goal?.session ?? null });
        kept = life?.chosen && !quests && (commitMinutes == null || now - life.chosen.at < commitMinutes * 60000) && !abandonedNow(life.chosen.activity) ? life.chosen : null;
        if (kept && kept.activity !== chose.activity) Object.assign(chose, { activity: kept.activity, why: ["keeps to what it chose " + Math.round((now - kept.at) / 60000) + " min ago"] });
    }
    // An exact method (a Registry key, from an objective, the note or the `method` parameter) is checked against the account before
    // anything is spent: level, build, membership, combat level. It then rides through preparation, travel, execution and verification
    // as `step.key`; a method the catalogue no longer lists is dropped and the choice stands.
    const wanted = params.method || life?.chosen?.method || null;
    if (wanted) {
        const reg = Registry.forWorld(world), found = reg.methods.find(m => m.key === wanted);
        const ok = Registry.eligible(reg, wanted, { levels: lvAll, rules: policy, account: { members: observation.members ?? onMembers, combatLevel: Fighting.combatLevel(lvAll) } });
        if (ok.ok) { chose.method = found.method.name; chose.methodKey = wanted; if ((found.asked ?? found.activity) !== chose.activity) { chose.activity = found.asked ?? found.activity; chose.why = ["asked for method " + wanted, ...(chose.why ?? [])]; } }
        else if (params.method) chose.methodBlocked = wanted + ": " + ok.why;
        // A quest the game refused it until done (learned): the exact method waits for it, whatever the registry says.
        const gate = found ? Refusal.questsFor(learned, "skills/" + found.skill).map(k => knowledge?.lookup?.(k)?.name ?? k).filter(n => !questDone(n)) : [];
        if (ok.ok && gate.length) { delete chose.method; delete chose.methodKey; if (params.method) chose.methodBlocked = wanted + ": needs " + gate.join(", ") + " first (refused before)"; }
    }
    // A pinned diary task whose level it lacks: it trains that skill first (no levels are given), then plays the task.
    // Or the one its achievement-diaries ambition has ready (Progression: every level it needs is met, not done yet).
    // A task the tab already counted is done: not played again, pinned or not (seen live: a bot chopped on after the count rose).
    // The plan's own ask (a pinned `method`, a named activity) comes before the diary task its ambition has ready: an explicit test is that
    // test (seen live: a probe pinned to cooking shrimps walked to Varrock to browse Thessalia's shop for a diary).
    const asked = Boolean(params.method) || (params.activity && params.activity !== "auto");
    const diaryPinned = Objectives.DIARY_TASKS.find(r => r.key === (params.diary || (asked ? null : planned?.diaryReady)) && !life?.diaryDone?.[r.key] && (r.key === params.diary || !Objectives.diaryAside(life?.diaryStuck, r.key, Date.now()))) ?? null;
    const diaryShort = diaryPinned ? Objectives.diaryGap(diaryPinned, { world, levels: lvAll }) : null;
    if (diaryShort) Object.assign(chose, { activity: diaryShort.skill, diaryGap: diaryShort, why: ["trains " + diaryShort.skill + " to " + diaryShort.level + " for " + diaryPinned.key, ...(chose.why ?? [])] });
    const activity = chose.activity;
    const products = [...new Set(inv.filter(item => Gathering.isProduct(world, item.name)).map(item => item.name))];
    const skillLevel = name => World.levelOf(observation.skills, name);
    // A fighter: the monster its level and nerve allow, where the map shows it (npcClusters by name), its weapon, its loot.
    const lv = Object.fromEntries(observation.skills.map(s => [String(s.name).toLowerCase(), s.baseLevel]));
    const wielded = (() => { try { return sdk.client.read.getEquipmentItem?.(3)?.name ?? null; } catch { return null; } })();
    // The nearest cluster of a monster, skipping one where it just failed (a fenced field: "I can't reach that!" at every cow, live
    // 2026-12-18, a bot at Lumbridge's east field), so the next fight goes to another field. Places keys a fight by its cluster.
    // `farArea`: the same however far off, for when none is near (only the route planner says a place cannot be reached).
    // A boss kept in a pen is met at its gate (Fighting.penned).
    const bosses = Fighting.penned({ world, done: questDone }), gateOf = name => bosses.find(p => p.name.toLowerCase() === name.toLowerCase())?.at ?? null;
    const monsterArea = (name, reach, several = false) => gateOf(name) ? (Places.avoid(places, Places.key("fight", gateOf(name).x, gateOf(name).y, name.toLowerCase()), now) ? null : gateOf(name)) : Fighting.areaOf(World.clusters(sdk, "names", [name.toLowerCase()], here) ?? [], { name, here, places, now, allowed: a => (policy.wilderness && !several) || !WILD(sdk, a), reach, several });
    const farArea = name => monsterArea(name, Infinity);
    // The fight picker's candidates (TSPS's spawned monsters, by catalogue level), the one its chooser picked, and what each drops.
    const fightFrom = fightCandidates(world, knowledge?.catalogue?.() ?? null, lvAll.slayer ?? 1), lootOf = lootOfFor(world);
    const preferFight = /^monsters\//.test(chose.key ?? "") ? knowledge?.lookup?.(chose.key)?.name ?? null : null;
    const fightOpts = { awayOf: at => Fighting.overGround(at, here), candidates: bosses.length ? fightFrom.filter(m => !gateOf(m.name)).concat(bosses) : fightFrom, prefer: preferFight, seed: persona.seed ?? observation.name, lootOf };
    // What the monsters it fought drop (wiki tables), or the old table's.
    const dropped = new Set([...Fighting.MONSTERS.flatMap(m => m.loot), ...Object.keys(life?.monsters ?? {}).flatMap(n => lootOf(n))].map(n => String(n).toLowerCase()));
    // Melee, Ranged or Magic (Styles): the style furthest behind, with a kit from what it owns and what the shops sell, every fact from
    // TSPS (sdk.data.db.item: a bow's ammunition, bonuses, wear requirements; skillMethods: combat spells and their runes; canCast).
    // What it lately failed to buy (no keeper it could reach, or a price it could not pay; Life.unaffordableAfter): the next best instead.
    const membersWorld = () => onMembers;
    const buyFailed = (name, via = "shop") => { if (via === "ge" && life?.unaffordable?.[String(name).toLowerCase()]?.via !== "ge") return false; if ((session.unreachable ?? []).some(n => String(n).toLowerCase() === String(name).toLowerCase())) return true; const e = life?.unaffordable?.[String(name).toLowerCase()]; return Boolean(e) && now - e.at < Life.failedFor(e) && (e.unreachable === true || (poss.coins.carried ?? 0) + (poss.coins.banked ?? 0) < e.price); };
    const combat = activity === "combat" || activity === "slayer" ? (() => { try { return combatStyle({ sdk, world, inv, poss, lv, persona, policy, economy, knowledge, wielded, failed: buyFailed, questDone }); } catch (error) { return { style: "melee", error: String(error?.message ?? error).slice(0, 80) }; } })() : null;
    // What its kit uses stays in the bag. Loot is the rest of what they drop.
    const kitNames = Styles.uses(combat, world.methods("magic") ?? []), kitUses = new Set(kitNames.map(n => n.toLowerCase()));
    const loot = [...new Set(inv.filter(i => dropped.has(String(i.name).toLowerCase()) && !/^coins$/i.test(i.name) && !Fighting.FOOD.test(i.name) && !kitUses.has(String(i.name).toLowerCase())).map(i => i.name))];
    // What a fight would be in what it wears, before it goes (Duel.judge): damage dealt and taken, how long its food lasts.
    fightOpts.judge = Duel.judgeFor({ sdk, world, levels: lv, style: combat?.style ?? null, spell: combat?.kit?.spell ?? null, food: Fighting.foodWanted(persona, {}),
        foods: [...inv.map(i => i.name), ...[...(poss.banked ?? new Map())].filter(([, n]) => n > 0).map(([n]) => n)] });
    let fighting = activity === "combat" ? await Fighting.withRoute({
        // A toll on the way (a pass, coins) is bought by the walk itself; anything else is noted, with what lies around it (Places.gate).
        plan: async at => {
            const r = await plan?.(at.x, at.y, at.z ?? 0, REACH);
            return r?.result === "needs-requirements" && Places.itemNeeds((r.needs ?? []).map(n => n.menu + " (" + (n.unmet ?? []).join(", ") + ")").join("; ")) ? { result: "planned" } : r;
        },
        refuse: (far, route) => { places = Places.note(Places.gate(places, far.area.x, far.area.y, now), far.k, false, now); },
        choose: () => Fighting.next({ levels: lv, rules: policy, persona, carried: inv.map(i => i.name), wielded, full: inv.length >= 28, items: loot, area: name => monsterArea(name, undefined, true), farArea: name => monsterArea(name, Infinity, true), places, now, monsters: life?.monsters ?? {}, worn: (sdk.client.read.getEquipment?.() ?? []).map(i => i.name), style: combat?.style ?? "melee", ...fightOpts }) ?? { do: "idle", why: "a " + policy.build + " build does not fight" },
    }) : null;
    if (fighting?.do === "fight" && combat) Object.assign(fighting, { style: combat.style, spell: combat.kit?.spell ?? null, ammo: combat.kit?.ammo?.name ?? null });
    const edible = i => Food.edible(i, world.itemId);
    const hasFood = inv.some(edible);
    const has = name => inv.some(i => String(i.name).toLowerCase() === name.toLowerCase());
    // An item a monster drops (a quest's meat, a herb): fight a monster TSPS lists that drops it, at its level and nerve; else the
    // strongest monster it may fight now, to train toward it. Shared by questing and production.
    const fightForItem = (names, item) => {
        // Each monster's combat level (TSPS's fight rows, the first of a name) and the Slayer level the game asks for (the catalogue's).
        const combatOf = new Map(world.methods("attack").filter(m => m.kind === "fight").reverse().map(m => [m.name.toLowerCase(), m.combatLevel]));
        const slayerLevels = new Map(fightCandidates(world, knowledge?.catalogue?.() ?? null, Infinity).map(m => [m.name.toLowerCase(), m.slayerLevel ?? 1]));
        const levelOf = name => combatOf.get(name.toLowerCase()), slayerOf = name => slayerLevels.get(name.toLowerCase()) ?? 1;
        // Only those it may fight (Fighting.mayFight, the rule the fight itself uses), then the nearest first (seen live: Burier went from Lumbridge for a Highwayman, 112 tiles, in the drop table's order, past
        // the chickens 80 tiles off, and found none there): a player goes to the closest place the wiki says drops it.
        // Beyond walking range when none is near: it travels for a quest item rather than train on whatever stands close.
        const step = Fighting.itemFight({ names, item, levelOf, slayerOf, levels: lv, persona, rules: policy, carried: inv.map(i => i.name), here, near: name => monsterArea(name), far: farArea, seen: name => Fighting.inView(sdk.client.read.getNearbyNpcs?.({ radius: 32 }) ?? [], name, here) });
        if (step) return step;
        const train = Fighting.next({ levels: lv, rules: policy, persona, carried: inv.map(i => i.name), wielded, full: inv.length >= 28, items: loot, area: name => monsterArea(name, undefined, true), farArea: name => monsterArea(name, Infinity, true), places, now, monsters: life?.monsters ?? {}, ...fightOpts });
        return train?.do === "fight" ? { ...train, why: "trains combat to fight a " + names[0].toLowerCase() + " for " + item.toLowerCase() } : null;
    };
    // An input a gatherer brings (soft clay from its rocks): the lowest gather method TSPS lists for it, at its level, played as Gathering
    // plays a pinned method. Production asks this before it fights for the item (live probe 2026-12-18: an earthen nagua for soft clay).
    const gatherFor = (item, count = 1) => {
        const want = String(item).toLowerCase();
        // A fletched input (javelin shafts) too: chop the logs and cut that product (live probe: fought a tortured gorilla for shafts).
        const m = Registry.forWorld(world).methods.filter(r => ["gather", "fletch", "trap", "trap-site"].includes(r.capability) && r.stage === "executable" && (r.method.quests ?? []).every(questDone) && (r.method.outputs ?? []).some(o => String(o).toLowerCase() === want) && (r.level ?? 1) <= skillLevel(r.skill))
            .sort((a, b) => (a.level ?? 1) - (b.level ?? 1))[0];
        if (!m) return null;
        // Caught in a trap (jerboa tails): Hunter lays it until it has as many.
        if (m.skill === "hunter") {
            const trap = Hunter.next({ world, registry: Registry.forWorld(world), pin: m.name, level: skillLevel("hunter"), poss, persona, acquire, obtain: knowledge?.route.obtain, here, places, now, policy, wanted: { item, count } });
            return trap.do !== "idle" ? { ...trap, why: trap.why ?? "traps for " + want } : null;
        }
        const fletch = m.capability === "fletch";
        const step = Gathering.next({ world, combat: Fighting.combatLevel(lvAll), skill: fletch ? "woodcutting" : m.skill, pin: m.name, ...(fletch ? { focus: "fletching", levels: { fletching: skillLevel("fletching"), firemaking: skillLevel("firemaking") }, enough: (m.method.inputs ?? []).every(i => inv.filter(x => x.name.toLowerCase() === i.name.toLowerCase()).reduce((n, x) => n + (x.amount ?? 1), 0) >= (i.count ?? 1)) } : {}), level: skillLevel(fletch ? "woodcutting" : m.skill), free: 28 - inv.length, poss, persona, acquire, obtain: knowledge?.route.obtain, here, places, now, failed: buyFailed, full: inv.length >= 28, items: fletch ? [...new Set(inv.map(i => i.name))] : [], policy, attacked, questDone });
        return step && step.do !== "idle" ? { ...step, why: "gathers " + want + " for " + activity } : null;
    };
    // A Slayer task's monsters (read.slayerTaskMonsters): the nearest TSPS lists that it may fight, as fightForItem, with the loot
    // of their drop tables worth taking (read.drops), for as many kills as the task has left.
    const fightTask = (names, task) => {
        const facts = world.methods("attack") ?? [];
        const known = n => facts.find(m => m.kind === "fight" && m.name.toLowerCase() === String(n).toLowerCase());
        const away = a => Math.max(Math.abs(a.x - here.x), Math.abs(a.y - here.y)) + World.FLOOR_TILES * Math.abs((a.z ?? 0) - (here.z ?? 0));
        // A Wilderness master's task (Krystilia) counts only in the Wilderness (Wiki: Krystilia): her monsters are fought there, never
        // at a safe spawn of the same name, and only by an account whose rules allow the Wilderness.
        const wildOnly = Boolean(task.master) && (world.npcsNamedOffering([task.master], "assignment", here) ?? []).some(a => WILD(sdk, a));
        if (wildOnly && !policy.wilderness) return null;
        const areaOf = (name, reach) => !wildOnly ? monsterArea(name, reach) : (World.clusters(sdk, "names", [name.toLowerCase()], here) ?? [])
            .filter(a => WILD(sdk, a) && !Places.avoid(places, Places.key("fight", a.x, a.y, name.toLowerCase()), now)).sort((p, q) => away(p) - away(q))[0] ?? null;
        const placed = World.nearFirst(reach => Fighting.taskSites(names.map(known).filter(Boolean), { levels: lv, persona, rules: policy, here, at: m => areaOf(m.name, reach) }), { near: 150 });
        const wornNames = (sdk.client.read.getEquipment?.() ?? []).map(i => i?.name).filter(Boolean);
        for (const { m, at } of placed) {
            const step = Fighting.fightFor({ name: m.name, level: m.combatLevel, levels: lv, persona, rules: policy, carried: inv.map(i => i.name), at, need: null });
            if (!step) continue;
            // The gear this monster asks for (TSPS's `needs`, Slayer.kit): worn, taken out or bought before it sets off; a monster
            // whose gear it cannot get is passed over for the next of the task (audit 2026-12-20: an unarmed character accepted a Kurask).
            const kit = Slayer.kit(m.needs, { worn: wornNames, carried: inv.map(i => i.name), banked: policy.bank === false ? [] : [...(poss.banked?.entries?.() ?? [])].filter(([, n]) => n > 0).map(([n]) => world.item(world.itemId(n))?.name ?? n),
                wielded, ammo: combat?.kit?.ammo?.name ?? null, spell: combat?.kit?.spell ?? null, done: questDone, kills: Math.min(task.remaining ?? 1, 30) });
            if (!kit.ok) {
                const gear = { skill: "slayer", preparing: "Slayer gear for " + m.name, forMethod: "slayer" };
                if (kit.equip) return { do: "equip", item: kit.equip, ...gear, why: kit.why };
                if (kit.withdraw) return { do: "withdraw", from: "bank", items: [kit.withdraw], amounts: { [kit.withdraw]: kit.amount ?? 1 }, ...gear, why: kit.why };
                const bought = (kit.get ?? []).filter(n => !buyFailed(n) || !buyFailed(n, "ge")).map(n => Life.toolStep({ tool: n, id: world.itemId?.(n), amount: kit.amount ?? 1, forMethod: "slayer", poss, rules: Life.routesLeft(policy, n, buyFailed), acquire, persona, obtain: knowledge?.route.obtain, places, now, here })
                    ?? (buyFailed(n) ? null : Gathering.shopFor({ world, poss, name: n, forMethod: "slayer" }))).find(s => s?.do === "buy" || s?.do === "withdraw" || s?.do === "fetch");
                if (bought) return { ...bought, ...gear, why: "needs " + (bought.item ?? bought.items?.[0] ?? "gear") + " for " + m.name + ": " + kit.why };
                continue;
            }
            step.needsWorn = kit.keep;
            const table = (() => { try { return world.drops({ npc: m.name }) ?? []; } catch { return []; } })();
            const loot = [...new Set(table.filter(d => !d.tertiary && (/^(bones|coins)$/i.test(d.name ?? "") ? policy.trains?.("prayer") !== false || /^coins$/i.test(d.name) : (world.item(d.id)?.value ?? 0) >= 100)).map(d => d.name))].slice(0, 12);
            return { ...step, loot, kills: Math.max(1, Math.min(task.remaining, 10 + Math.round((persona.patience ?? 50) / 10))), bury: policy.trains?.("prayer") !== false };
        }
        return null;
    };
    // Slayer (Slayer): the task as the client's overlay shows it, a master for its levels, the task's monsters fought as combat is.
    const slayerStep = activity === "slayer" ? (() => { try {
        const task = sdk.client.read.getSlayerTask?.() ?? null;
        if (task == null) return { do: "idle", why: "this SDK cannot show a Slayer task (read.getSlayerTask)", skill: "slayer" };
        // The masters: the NPCs whose menu offers Assignment, with what it learned of each (Slayer.mastersAfter).
        const masters = Slayer.mastersFrom(Slayer.assigners(world.npcKeys("nameOptions")), life?.slayerMasters ?? {});
        const where = m => { const at = world.npcsNamedOffering(m.names ?? [m.name], "assignment", here)?.[0] ?? null;
            return at && (membersWorld() || !(sdk.data.cache.membersArea?.(at.x, at.y) ?? false)) && (policy.wilderness || !WILD(sdk, at)) && !Places.avoid(places, Places.key("slayer", at.x, at.y, m.name.toLowerCase()), now) ? at : null; };
        return Slayer.next({ pin: chose.methodKey && /^slayer:task:/.test(chose.methodKey) ? Registry.forWorld(world).methods.find(m => m.key === chose.methodKey)?.method.at?.npcs ?? null : null, task, masters, combat: Fighting.combatLevel(lvAll), slayer: lvAll.slayer ?? 1, rules: policy, where, monsters: t => sdk.data.server.slayerTaskMonsters?.(t) ?? [], fight: fightTask });
    } catch (error) { return { do: "idle", why: "slayer: " + String(error?.message ?? error).slice(0, 80), skill: "slayer" }; } })() : null;
    if (slayerStep?.do === "fight") { fighting = slayerStep; if (combat) Object.assign(fighting, { style: combat.style, spell: combat.kit?.spell ?? null, ammo: combat.kit?.ammo?.name ?? null }); }
    // A quest from Quest Helper's steps: ask the client's panel (actions.questHelper), play the step it shows (Helper.stepFor).
    const mineTrip = (ore, amount, why) => Gathering.mineFor({ world, ore, level: skillLevel("Mining"), here, places, now, minutes: amount > 10 ? 4 : 2, why });
    let helperStep = null, helperItems = null;
    if (activity === "questing" && chose.helperQuest) {
        if (typeof actions?.questHelper !== "function") helperStep = { do: "idle", why: "this SDK has no Quest Helper (actions.questHelper)" };
        else {
            const catalog = (sdk.client.read.getQuestHelper?.()?.catalog?.quests) ?? [];
            const key = Helper.keyFor(chose.helperQuest, catalog) ?? String(chose.helperQuest).replace(/^quests\//, "").replace(/-/g, "_");
            const askGuide = async () => Questing.orNearer(actions, key, await actions.questHelper(key, { timeoutTicks: 60, radius: Questing.scene(here) }).catch(error => ({ success: false, message: String(error?.message ?? error) })).then(Town.noteGuide));
            const first = await askGuide();
            const name = catalog.find(q => q.questKey === key)?.name ?? first?.result?.questProgress?.find?.(q => q.questKey === key)?.name ?? key;
            const answer = await Questing.resync({ sdk, actions, asked: first, name, ask: askGuide, synced: session.synced });
            // Items it finds no way to get just now: what the guide leaves out is done without, too.
            const lostNow = new Set();
            const told = () => Helper.toldOn(answer.result, key, life?.questLog?.[key], here, id => sdk.client.read.getVarbit?.(id), { varpOf: id => sdk.client.read.getVarp?.(id) ?? 0, before: session.guided?.[key] ?? null, has, worn: n => (poss.holds?.(n)?.worn ?? 0) > 0, lies: id => (sdk.client.read.getGroundItems?.({ radius: 15 }) ?? []).some(i => i.id === id), sees: id => (sdk.client.read.getNearbyLocs?.({ radius: 15 }) ?? []).some(l => l.id === id), seesNpc: id => (sdk.client.read.getNearbyNpcs?.({ radius: 20 }) ?? []).some(n => n.id === id && (n.hitpoints ?? 1) > 0), countId: id => inv.filter(i => i.id === id).reduce((t, i) => t + (i.amount ?? i.count ?? 1), 0), count: n => inv.filter(i => String(i.name).toLowerCase() === String(n).toLowerCase()).reduce((t, i) => t + (i.amount ?? i.count ?? 1), 0), without: n => lostNow.has(n) });
            const asked = answer?.result ? { ...answer, result: told() } : answer;
            if (asked?.success) (session.guided ??= {})[key] = asked.result; // the guide's step of before, for the next time it is asked (Helper.toldOn)
            // Held means carried or worn; the bank is the next place it looks (Helper.getFrom).
            const holds = n => has(n) || (poss.holds?.(n)?.worn ?? 0) > 0;
            // How many it holds (carried and worn): a step that asks for six is not met by one.
            const heldCount = n => inv.filter(i => String(i.name).toLowerCase() === String(n).toLowerCase()).reduce((t, i) => t + (i.amount ?? i.count ?? 1), 0) + (poss.holds?.(n)?.worn ?? 0);
            const countId = id => [...inv, ...(sdk.client.read.getEquipment?.() ?? [])].filter(i => i?.id === id).reduce((t, i) => t + (i.amount ?? i.count ?? 1), 0);
            // Before it starts: what the overview lists, got first (Helper.prep); an item it finds no way to get is not waited for.
            const noWay = new Set();
            // The bank, then a spawn, shop or the Exchange (quest items may come off it), then gathered, then a monster that drops it
            // (world.drops, fightForItem: the nearest it can fight), as Production gets a material.
            const droppedBy = item => { try { return [...new Set((world.drops?.({ item }) ?? []).map(d => d.npc?.name).filter(Boolean))]; } catch { return []; } };
            const getting = s => {
                if (s?.do !== "qh-get") return null;
                const seen = Questing.lying({ step: s, ground: sdk.client.read.getGroundItems?.({ radius: 15 }) ?? [], fails: Questing.failsAt(life?.questLog, s) });
                if (seen || s.exact) return seen;
                const buyNow = () => questBuy({ item: s.item, count: s.count ?? 1, guide: buyGuide(s.ids?.[0]), coins: (poss.coins.carried ?? 0) + (poss.coins.banked ?? 0), rules: policy, unaffordable: life?.unaffordable, now });
                const got = Helper.getFrom(s, poss, policy, id => world.item?.(id)?.name) ?? Helper.askGiver(s) ?? Life.toolStep({ tool: s.item, id: s.ids?.[0], forMethod: "questing", poss, rules: policy, acquire, persona, obtain: knowledge?.route.obtain, places, now, here, skipShop: (session.unreachable ?? []).some(n => String(n).toLowerCase() === String(s.item).toLowerCase()), shopTiles: keepers => nearestKeepers(sdk, keepers, here, places, now, s.item, policy.wilderness)[0]?.d ?? null, buyNow })
                // Small change to it: bought on the Exchange rather than gathered or fought for (2026-12-23: accounts with 9M hunted dwarves for two iron bars).
                    ?? buyNow()
                    ?? gatherFor(s.item, heldCount(s.item) + (s.count ?? 1))
                // A shop that stocks it under one of its items' own names, paid from every coin it has, as Questing.next's getItem does
                // (seen live: 7 bots at A Ruff Situation's stuffed dog found "no way" to get "Needle or costume needle").
                    ?? Helper.itemNames(s, id => world.item?.(id)?.name).map(name => Gathering.shopFor({ world, poss: { ...poss, coins: { ...poss.coins, spendable: (poss.coins.carried ?? 0) + (poss.coins.banked ?? 0) } }, name, forMethod: "questing" })).map(s => Helper.canBuy(s, session.unreachable)).find(Boolean)
                    ?? Questing.anotherKind({ step: s, nameOf: id => world.item?.(id)?.name ?? null, price: buyGuide, buy: (item, guide) => questBuy({ item, count: s.count ?? 1, guide, coins: (poss.coins.carried ?? 0) + (poss.coins.banked ?? 0), rules: policy, unaffordable: life?.unaffordable, now }) });
                if (got) return got;
                const names = policy.combat === false ? [] : droppedBy(s.item);
                const fought = names.length ? fightForItem(names, s.item) : null;
                return fought ? { ...fought, skill: fought.skill ?? "combat", questNeeds: [s.item], why: fought.why ?? "kills for " + s.item.toLowerCase() } : null;
            };
            const nameOf = id => { try { return world.item(id)?.name ?? null; } catch { return null; } };
            const slotOf = id => { try { const s = world.item(id)?.equipSlot; return Number.isInteger(s) && s >= 0 ? s : null; } catch { return null; } };
            // Whether it stacks: the item's own data when the SDK gives it, else what the bag shows (one item over several slots does not).
            const stacks = id => { const known = (() => { try { return world.item(id)?.stackable; } catch { return undefined; } })(); return Helper.stacksBy(known, inv.filter(i => i.id === id).length); };
            helperItems = { all: Helper.holding(asked?.result, { nameOf, quest: key }), step: Helper.holding(asked?.result, { nameOf, quest: key, stepOnly: true }) };
            const room = 28 - inv.length;
            const bookOn = (() => { try { return sdk.client.read.spellbook?.(sdk.client.read.self()) ?? null; } catch { return null; } })();
            const prepNow = () => Helper.prep(asked.result, { made: life?.questLog?.[key]?.made, room, questKey: key, questName: name, has: holds, count: heldCount, countId, nameOf, slotOf, stacks, skip: n => noWay.has(n), done: questDone, book: bookOn });
            let ready = asked?.success ? prepNow() : null;
            for (let i = 0; i < 6 && ready?.do === "qh-get"; i++) {
                const got = getting(ready);
                if (got) { ready = { ...got, quest: key, questName: name, why: ready.why }; break; }
                noWay.add(ready.label ?? ready.item);
                ready = prepNow();
            }
            if (ready?.do === "qh-get") ready = null;
            const lost = new Set();
            const stepNow = () => Helper.stepFor(asked.result, { room, questKey: key, questName: name, has: holds, count: heldCount, countId, nameOf, slotOf, stacks, without: (n, item) => Helper.goesWithout({ here, name: n, item, lost, cooling: (life?.homeCooldown ?? 0) > now }), wears: ids => Questing.wearsOf(inv, ids) });
            helperStep = ready ?? (asked?.success ? Helper.forBook(asked.result, { questKey: key, questName: name, book: bookOn }) ?? stepNow() : { do: "idle", qh: "unavailable", why: "Quest Helper: " + String(asked?.message ?? "no answer").slice(0, 100) });
            helperStep = Questing.lighten({ step: helperStep, bag: inv, worn: sdk.client.read.getEquipment?.() ?? [] }) ?? helperStep;
            const paper = asked?.success && policy.bank !== false && !Questing.bankless(life?.questLog?.[key]) ? Questing.onPaper(asked.result, inv, { nameOf }) : [];
            const notes = paper.filter(n => inv.some(i => i.name === n && stacks(i.id)));
            const burn = asked?.success ? Questing.lightUp({ step: { quest: key, questName: name, helperQuest: true, skill: "questing" }, result: asked.result, inv, nameOf, stacks }) : null;
            if (burn) helperStep = burn.do === "qh-get" ? getting(burn) ?? helperStep : burn;
            if (notes.length) helperStep = { do: "bank", items: notes, keepers: [], notes: true, forMethod: "questing", skill: "questing", helperQuest: true, quest: key, questName: name, why: "banks its noted " + notes.join(", ").toLowerCase() + " to take it out as items for " + name };
            // What the one it talks to asked for, which the guide does not name (Forgettable Tale's Rowdy dwarf, the bar a gate's guard lets it by for): got as any item is.
            const wants = life?.questLog?.[key]?.wants ?? null, names = Questing.askedNames(wants);
            const wanted = wants && /^qh-(npc|loc|walk|use)$/.test(helperStep.do) && !names.some(n => holds(n) && heldCount(n) >= Questing.askedCount(wants)) ? names.map(n => world.itemId(n)).find(id => id != null) : null;
            if (wanted != null) helperStep = getting({ ...helperStep, do: "qh-get", item: world.item(wanted)?.name ?? wants, ids: [wanted], count: Questing.askedCount(wants), why: "was asked for " + wants + " for " + name }) ?? helperStep;
            // Several it was told to gather, one after another (Fairytale I's three for the Nature Spirit).
            for (const n of Helper.unnamed(asked?.result) && /^qh-(npc|loc|walk|use)$/.test(helperStep.do) ? life?.questLog?.[key]?.list ?? [] : []) {
                const called = Questing.askedNames(n), id = called.some(holds) ? null : called.map(c => world.itemId(c)).find(i => i != null);
                const got = id == null ? null : getting({ ...helperStep, do: "qh-get", item: world.item(id)?.name ?? n, ids: [id], count: 1, why: "was told to gather " + n + " for " + name });
                if (got) { helperStep = got; break; }
            }
            const forWay = Questing.wayItem(helperStep, life, { count: heldCount, itemId: n => world.itemId(n) });
            if (forWay) helperStep = getting(forWay) ?? helperStep;
            const owed = Questing.owedNow(helperStep, life?.questLog?.[key], holds), owedId = owed.name ? world.itemId(owed.name) : null;
            helperStep = (owedId != null ? getting({ ...helperStep, do: "qh-get", item: owed.name, ids: [owedId], count: 1, why: "fetches " + owed.name + ", asked for where no bank is, for " + name }) : null) ?? owed.step;
            // An item the step needs: out of its bank if it is there, else got as any item is (a spawn, a shop, the Grand Exchange).
            // One it finds no way to get is handed over on the way, or lies where the step points: the step is played without it (Clock
            // Tower's cogs, the Child's blanket: held for days on "no way found to get", seen live).
            // With next to no coins the item is only too dear: it says so, and earns them first (the earning below).
            const penniless = (poss.coins.carried ?? 0) + (poss.coins.banked ?? 0) < 100;
            for (let i = 0; i < 8 && helperStep.do === "qh-get"; i++) {
                const got = getting(helperStep);
                if (got) { helperStep = got; break; }
                if (penniless) { helperStep = { ...helperStep, do: "idle", why: "no way found to get " + helperStep.item + " for " + name }; break; }
                lost.add(helperStep.label ?? helperStep.item); lostNow.add(helperStep.item);
                if (asked?.success) asked.result = told();
                helperStep = asked?.success ? stepNow() : { ...helperStep, do: "idle", why: "no way found to get " + helperStep.item + " for " + name };
            }
            // Told to buy them on the Exchange: bought, or the coins earned (seen live: 6 of 10 wooden cats, 2,840 coins, the step tried 300 times).
            helperStep = toldToBuy({ step: helperStep, itemOf: n => { const id = world.itemId(n) ?? world.itemId(n[0].toUpperCase() + n.slice(1)); return id == null ? null : { id, name: nameOf(id) ?? n }; }, guide: buyGuide, count: id => poss.holds?.(nameOf(id))?.total ?? countId(id), carried: countId, coins: (poss.coins.carried ?? 0) + (poss.coins.banked ?? 0), rules: policy }) ?? helperStep;
            // Gone each time it came for it, and there is another way to one: a bank, a shop, the Exchange.
            const elsewhere = Questing.gotElsewhere({ step: helperStep, fails: Questing.failsAt(life?.questLog, helperStep), ground: sdk.client.read.getGroundItems?.({ radius: 15 }) ?? [], nameOf });
            if (elsewhere) helperStep = getting(elsewhere) ?? helperStep;
            if (/^qh-/.test(helperStep?.do ?? "") && (Words.fightAhead(helperStep.why, asked?.result?.overview?.combatRequirements ?? [], asked?.result?.activeStep?.recommended ?? []) || Questing.packsFood({ step: helperStep, log: life?.questLog?.[helperStep.quest], here: sdk.client.read.location(sdk.client.read.self()) }))) helperStep = { ...helperStep, fightAhead: true, ...(Questing.feedsFriend(helperStep) ? { feeds: Questing.feedsFriend(helperStep) } : {}) };
            if (Questing.fellLately(life?.questLog?.[helperStep?.quest])) helperStep = { ...helperStep, fellHere: true };
            helperStep = Questing.startsFight(helperStep, Fighting.combatLevel(lvAll), asked?.result?.overview?.combatRequirements ?? []);
            helperStep = Questing.roused(helperStep, sdk.client.read.getNearbyNpcs?.({ radius: 20 }) ?? [], sdk.client.read.getPlayer?.()?.index);
            // An NPC it points at with no place ("the bartender in the Blue Moon Inn"): the nearest the map has of the name the words give.
            helperStep = Questing.whereItLives(helperStep, { here, npcs: sdk.client.read.getNearbyNpcs?.({ radius: 20 }) ?? [], names: world.npcKeys?.("names") ?? [], npcsNamed: n => world.npcsNamed(n, here) });
            helperStep = Questing.toFire({ step: helperStep, inv }) ?? helperStep;
            // Done at any furnace, anvil, range or wheel: the nearest the map has.
            if (helperStep?.station) {
                const spot = Questing.stationSite({ station: helperStep.station, wild: world.wild, sites: (n, at) => world.sites(n, at, 8, { anyFloor: true }), here: onMap(sdk, here), done: questDone, tries: Questing.failsAt(life?.questLog, helperStep) });
                if (spot) helperStep = { ...helperStep, at: spot };
            }
            if (helperStep && !helperStep.quest) helperStep = { ...helperStep, quest: key, questName: name };
            helperStep = Questing.remake({ log: life?.questLog?.[key], step: helperStep, held: inv.map(i => i.name) }) ?? helperStep;
            helperStep = Helper.overFirst({ step: helperStep, here: onMap(sdk, here), varbitOf: id => sdk.client.read.getVarbit?.(id) }) ?? helperStep;
            helperStep = Questing.fireGone(helperStep, { locs: sdk.client.read.getNearbyLocs?.({ radius: 20 }) ?? [], inv }) ?? helperStep;
            helperStep = Questing.getAgain({ step: helperStep, log: life?.questLog?.[key], held: inv.map(i => i.name), locs: sdk.client.read.getNearbyLocs?.({ radius: 40 }) ?? [] }) ?? helperStep;
            helperStep = Questing.castBeside({ step: helperStep, inv, here: onMap(sdk, here), locs: sdk.client.read.getNearbyLocs?.({ radius: 20 }) ?? [], sites: (n, at) => world.sites(n, at, 8) }) ?? helperStep;
            helperStep = Questing.bloomFor({ step: helperStep, inv, here: onMap(sdk, here), sites: (n, at) => world.sites(n, at, 8), tries: Questing.triesOf(life, key) }) ?? helperStep;
            const can = Questing.fillCan({ step: helperStep, inv, tries: Questing.triesOf(life, key), here: onMap(sdk, here), sites: at => world.sitesNamed(["Fountain", "Sink", "Well", "Waterpump", "Water pump"], at, 8) ?? [] });
            if (can) helperStep = (can.do === "qh-get" ? getting({ ...can, ids: [world.itemId(can.item)] }) : can) ?? helperStep;
            const sow = Questing.replant({ step: helperStep, inv, locs: sdk.client.read.getNearbyLocs?.({ radius: 15 }) ?? [] });
            if (sow) helperStep = (sow.do === "qh-get" ? getting({ ...sow, ids: [world.itemId(sow.item)] }) : sow) ?? helperStep;
            const pouch = Questing.fillPouch({ step: helperStep, inv, itemId: n => world.itemId(n) });
            if (pouch) helperStep = (pouch.do === "qh-get" ? getting({ ...pouch, ids: [world.itemId(pouch.item)] }) : pouch) ?? helperStep;
            helperStep = Questing.orElse({ step: helperStep, log: life?.questLog?.[key] }) ?? helperStep;
            helperStep = Questing.toAltar({ step: helperStep, inv, worn: sdk.client.read.getEquipment?.() ?? [], rows: world.methods("runecrafting") ?? [] }) ?? helperStep;
            helperStep = Questing.wayBack({ log: life?.questLog?.[key], step: helperStep, here: onMap(sdk, here), held: inv.map(i => i.name) }) ?? helperStep;
            helperStep = Questing.crossBack({ log: life?.questLog?.[key], step: helperStep, here: onMap(sdk, here) }) ?? helperStep;
            helperStep = Questing.furtherOn({ log: life?.questLog?.[key], step: helperStep, seen: sdk.client.read.getNearbyLocs?.({ radius: 12 }) ?? [], here });
            helperStep = Questing.toNamedPlace({ log: life?.questLog?.[key], step: helperStep });
            helperStep = Questing.besideMark({ step: helperStep, fails: Questing.failsAt(life?.questLog, helperStep) });
            helperStep = Questing.pastMaze({ step: helperStep, sites: n => world.sites(n, onMap(sdk, here), 6), fails: Questing.failsAt(life?.questLog, helperStep) });
            helperStep = Questing.pastThem({ log: life?.questLog?.[key], step: helperStep, npcs: sdk.client.read.getNearbyNpcs?.({ radius: 15 }) ?? [] }) ?? helperStep;
            helperStep = Questing.mineFirst({ step: helperStep, held: inv.map(i => i.name), mine: mineTrip }) ?? helperStep;
            // The catalogue entry it plays, on every step of it (an errand for an item too): a death there is that quest's (questCombatAfter).
            if (helperStep) helperStep = { ...helperStep, entry: chose.helperQuest };
        }
        // Quest Helper has no step it can play (no answer, an item with no way to get it): a quest Questing walks through itself plays that.
        const own = helperStep?.do === "idle" ? Object.entries(Questing.QUESTS).find(([, q]) => q.key === chose.helperQuest)?.[0] : null;
        if (own) { chose = { ...chose, quest: own }; helperStep = null; }
    }
    const questing = helperStep ?? (activity === "questing" ? (Questing.next({ quest: chose.quest ?? null, skip: (id, q) => (life?.questCombat?.[q.key] ?? 0) > Fighting.combatLevel(lvAll), count: n => inv.filter(i => String(i.name).toLowerCase() === n.toLowerCase()).reduce((t, i) => t + (i.amount ?? i.count ?? 1), 0),
        started: k => Boolean(life?.questsStarted?.[k]), done: questDone, has, mining: skillLevel("Mining"), held: n => (life?.questMarks ?? []).includes(n),
        hasPickaxe: () => inv.some(i => Questing.PICKAXE.test(i.name)) || (sdk.client.read.getEquipment?.() ?? []).some(i => Questing.PICKAXE.test(i?.name ?? "")),
        mine: mineTrip,
        // The quest's varp as the client was sent it; NPCs and locs where the map places them; a fight with TSPS's level for the monster,
        // else the strongest monster it may fight now, to train toward it.
        varp: id => sdk.client.read.getVarp?.(id) ?? 0,
        worn: n => (sdk.client.read.getEquipment?.() ?? []).some(i => String(i?.name ?? "").toLowerCase() === n.toLowerCase()),
        where: npc => world.npcsNamed([npc], here)?.[0] ?? null,
        site: loc => world.sites(loc, here, 1, { anyFloor: true })[0] ?? null,
        fight: fightForItem,
        // The economy's routes, else a shop the game lists that stocks it (sdk.client.read.shops), paid from every coin it has: a quest item is
        // needed, not a luxury (seen live: a bot asked Fred for shears 6 times; the economy knew no route, general stores sell them for 1).
        // The bank first (Helper.getFrom: what it holds there, or a bank it has not seen whole), as a Quest Helper step's item is (live
        // 2026-12-21: 50 quest bots with an Egg banked went to buy one, found no shop and gave Cook's Assistant up).
        stored: n => poss.holds?.(n)?.banked ?? 0,
        getItem: (name, id, quest = {}) => Helper.getFrom({ do: "qh-get", item: name, count: 1, quest: quest.quest, questName: quest.questName ?? "a quest" }, poss, policy) ?? Life.toolStep({ tool: name, id, forMethod: "questing", poss, rules: policy, acquire, persona, obtain: knowledge?.route.obtain, places, now, here, skipShop: (session.unreachable ?? []).some(n => String(n).toLowerCase() === String(name).toLowerCase()), shopTiles: keepers => nearestKeepers(sdk, keepers, here, places, now, name, policy.wilderness)[0]?.d ?? null,
            buyNow: () => questBuy({ item: name, guide: buyGuide(id), coins: (poss.coins.carried ?? 0) + (poss.coins.banked ?? 0), rules: policy, unaffordable: life?.unaffordable, now }) })
            ?? questBuy({ item: name, guide: buyGuide(id), coins: (poss.coins.carried ?? 0) + (poss.coins.banked ?? 0), rules: policy, unaffordable: life?.unaffordable, now })
            ?? Gathering.shopFor({ world, poss: { ...poss, coins: { ...poss.coins, spendable: (poss.coins.carried ?? 0) + (poss.coins.banked ?? 0) } }, name, forMethod: "questing" }) })
        ?? { do: "idle", why: "no quest left that it plays" }) : null);
    // A selling trip (Selling.trip) from its stock: bag and bank (the last look in its bank), less what it keeps, priced from the
    // Exchange's quote and the item's value. Only an account that banks and may use the Exchange. `first`: items that lead the trip.
    const sellingTrip = ({ between = false, needCoins = 0, first = [] } = {}) => {
        if (policy.bank === false || !policy.exchange || chose?.activity === "questing") return null;
        try {
            const names = new Map();
            for (const i of inv) names.set(String(i.name).toLowerCase(), { name: i.name, carried: (names.get(String(i.name).toLowerCase())?.carried ?? 0) + (i.amount ?? i.count ?? 1), banked: 0 });
            for (const [n, c] of poss.banked ?? new Map()) { const k = String(n).toLowerCase(); const e = names.get(k) ?? { name: world.item(world.itemId(n))?.name ?? n, carried: 0, banked: 0 }; e.banked = c; names.set(k, e); }
            const quoteOf = n => { const id = world.itemId(n); const p = id != null ? economy?.acquire?.plan?.(id, n, { coins: 1e9, persona, owned: false }) : null;
                return (p ? [p.route, ...(p.alternatives ?? [])] : []).find(r => r?.via === "ge")?.price ?? guidePrice(id); };
            const st = Selling.stock({ items: [...names.values()], keep: n => keepFor(n), // Food is kept, unless it holds far more than it will eat (seen live: a bot banked 293 shrimps and had 2 coins).
                skip: n => Places.avoid(places, Places.key("sell", 0, 0, n), now) || (Fighting.FOOD.test(n) && ((names.get(String(n).toLowerCase())?.carried ?? 0) + (names.get(String(n).toLowerCase())?.banked ?? 0)) <= 50) || /^coin pouch$/i.test(n),
                priceOf: n => { const q = quoteOf(n); return q ? { quote: q, value: world.shopValue(world.itemId(n)) ?? 0 } : null; },
                min: Selling.minWorth({ coins: (poss.coins.carried ?? 0) + (poss.coins.banked ?? 0), urgent: needCoins > 0 }) });
            const lead = first.map(f => st.find(s => s.name.toLowerCase() === String(f).toLowerCase())).filter(Boolean);
            const ordered = [...lead, ...st.filter(s => !lead.includes(s))];
            return Selling.trip({ stock: ordered, persona, slots: membersWorld() ? Exchange.SLOTS.members : Exchange.SLOTS.free, needCoins, between });
        } catch { return null; }
    };
    // One rule for what it keeps rather than sells (Account.keeps): what a skill it is keen on uses, what a quest it has started needs.
    // And what Quest Helper says its unfinished quests need (Questing.helperNeeds: kept, and picked up from a kill: Imp Catcher's beads).
    const helperNeeds = Questing.helperNeeds(life?.questHelper ?? {}, id => world.item(id)?.name ?? null, n => (poss.holds?.(n)?.carried ?? 0) + (poss.holds?.(n)?.banked ?? 0) + (poss.holds?.(n)?.worn ?? 0));
    const questNeeds = [...new Set([...Object.values(Questing.QUESTS).filter(q => life?.questsStarted?.[q.key] && !questDone(q.name)).flatMap(q => [...(q.needs ?? []), ...(q.marks ?? [])]), ...helperNeeds])]; // and what a step of it made (marks: the enchanted meats)
    const keepForAccount = Account.keeps({ world, levels: lvAll, rules: policy, persona, needs: questNeeds, has: n => poss.has(n), method: chose.methodKey ? Registry.forWorld(world).methods.find(m => m.key === chose.methodKey)?.method ?? null : null });
    // Its best gear sets (Gear.keepSet: per style and slot, what it can wear now and the best it owns) are never sold, whatever errand needs coins.
    const bestGear = (() => { try {
        const ids = [...(sdk.client.read.getEquipment?.() ?? []).map(i => i?.id), ...inv.map(i => i?.id), ...[...(poss.banked?.keys?.() ?? [])].map(n => world.itemId(n))].filter(id => id != null && id > 0);
        return Gear.keepSet({ owned: [...new Set(ids)].map(id => world.item(id)).filter(Boolean), canWear: id => world.canWear(lvAll, id, questDone) });
    } catch { return new Set(); } })();
    const keepFor = n => keepForAccount(n) || (bestGear.has(String(n ?? "").toLowerCase()) ? "its best gear" : null);
    // For sale when a fighter needs coins: the old surplus (hides, feathers, onions, gems) and anything a gathering or smithing method makes.
    const saleMemo = new Map();
    // Where this run last saw the NPC a Quest Helper follow step names (by the step's text), so a new attempt looks there first.
    const forSale = n => { if (!saleMemo.has(n)) saleMemo.set(n, Fighting.SURPLUS.test(n) || Gathering.isProduct(world, n)); return saleMemo.get(n); };
    const lifeStep = (extra = {}) => Life.next({ failed: buyFailed, itemId: n => world.itemId(n),
        alternativeShops: (name, keepers, alternatives) => {
            if ((session.unreachable ?? []).some(n => n.toLowerCase() === name.toLowerCase())) return [];
            const remembered = life?.unaffordable?.[name.toLowerCase()];
            if (!remembered?.unreachable) return [];
            const listed = (world.shops?.({ item: name }) ?? []).filter(s => !s.currency || /^coins?$/i.test(s.currency))
                .flatMap(s => (s.keepers ?? []).map(k => k.name ?? k));
            const scoped = Object.keys(places).some(k => k.startsWith("shop:") && k.endsWith(":" + name.toLowerCase()) && Places.avoid(places, k, now));
            const sellers = [...new Set([...keepers, ...alternatives, ...listed])];
            return [...new Set(nearestKeepers(sdk, sellers, here, places, now, name, policy.wilderness)
                .filter(k => scoped || !keepers.includes(k.keeper))
                .map(k => k.keeper))];
        }, keep: keepFor, policy, attacked, level, sections, poss, persona, obtain: knowledge?.route.obtain, acquire, priceOf: rememberedPrice, here, places, now, full: inv.length >= 28, raw, cooked, cookedCount: inv.filter(extra.forFood ? edible : item => Cooking.isCooked(item.name)).length,
        // The bag as it is: raw fish it can cook by the item, empty slots by the slot; a hurry (hurt, or the session nearly over) cooks what it has.
        rawCount: inv.filter(item => Cooking.cookable([item.name], cookLevel).length && !questRaw.has(item.name.toLowerCase())).length, free: 28 - inv.length, hurry: lowHealth || (session?.left ?? Infinity) < 2,
        bankedRaw: Cooking.FOOD.reduce((t, f) => t + (poss.holds?.(f.raw)?.banked ?? 0), 0), draining: life?.batch === "cooking", cookLevel, likes: persona.likes ?? {},
        spotKnown: (kind, ids) => !kind || ((ids?.length ? World.clusters(sdk, "ids", ids.map(String), here) : World.clusters(sdk, "fishingSpots", [kind], here)) ?? []).some(s => (policy.wilderness || !WILD(s)) && !Places.unsafeApproach(places, here, s, now) && !Places.avoid(places, Places.key("spot", s.x, s.y, kind + ":" + (s.z ?? 0)), now) && !Places.gatedNear(places, s.x, s.y, now)), ...extra });
    // Ready to fight? Food in the bag first: take banked food out, else fish and cook for it (the life loop), then go.
    // Armed first (a weapon from the bank, a spawn or a shop), then fed.
    const melee = (combat?.style ?? "melee") === "melee";
    // Ready for a fight: a weapon, worn gear, room and food, for whatever fight comes (training, a quest's or an item's drop, a task):
    // a player gears up before any fight (owner, 2026-12-20: "when bots decide to fight things... they should actually use eq").
    // Food it carries as notes (the Grand Exchange hands a bought lot over noted), which it cannot eat (Fighting.supply): food never
    // stacks, so a slot of more than one is notes, and a single note is the food's id plus one (the cache's note follows its item).
    const noShot = Questing.spentBow({ name: wielded }, sdk.client.read.getEquipment?.() ?? [], inv); // a bow with nothing to shoot is no weapon
    const meleeDef = n => { try { const d = world.item(world.itemId(n)); return d && d.equipSlot === Gear.SLOT.weapon && Array.isArray(d.bonuses) && Gear.weaponStyle(d) === "melee" ? d : null; } catch { return null; } };
    let dressing = false; // bare after a death: the gear it can pay for before a bronze blade
    const armingNow = () => {
        if (dressing) return null;
        // Melee weapons by the game's definition of the item (meleeDef): the ones its bank holds that it may wield, scored as gear is.
        const bankedWeapons = policy.bank === false ? [] : [...(poss.banked?.entries?.() ?? [])].filter(([, n]) => n > 0).map(([name]) => meleeDef(name)).filter(d => d && (!d.members || membersWorld()) && world.canWear(lv, d.id, questDone)).map(d => ({ name: d.name, score: Gear.score(d, "melee") }));
        return Fighting.arm({ carried: inv.map(i => i.name), wielded: noShot ? null : wielded, attack: lv.attack ?? 1, banked: n => poss.holds?.(n)?.banked ?? 0, rules: policy, isWeapon: n => Boolean(meleeDef(n)), bankedWeapons,
            route: w => Life.toolStep({ tool: w.name, id: w.id, forMethod: "combat", poss, rules: Life.routesLeft(policy, w.name, buyFailed), acquire, persona, obtain: knowledge?.route.obtain, places, now, here }) });
    };
    const prepFor = fighting => {
        const arming = fighting?.do === "fight" && melee ? armingNow() : null;
        // Between trips: better gear for the style it fights with (Gear), as a player keeps a list for its levels: wear what it carries, take
        // out what it banked, else buy it (a shop, the Exchange) or hunt the monster that drops it, whichever costs it less (owner, 2026-12-20:
        // "even hunting items that can be bought sometimes can make players money or get upgrades"). Other styles' gear stays in the bank.
        // Also with food in the bag: a fighter nearly always carries some, so "no food" kept every bot in no armour (seen live: LpFight
        // 8299, 3990 coins, wore a Bronze pickaxe and nothing else; Mid 3 at combat 57 wore only a bow).
        const gearing = fighting?.do === "fight" && !arming ? (() => { try {
            const reach = Fighting.combatLevel(lv) + 2;
            // The monsters it may fight (TSPS's levels), the strongest first: their tables hold the gear worth hunting at its level.
            const monsters = [...new Set((world.methods("attack") ?? []).filter(m => m.kind === "fight" && (m.combatLevel ?? Infinity) <= reach && (!m.members || membersWorld()) && fightOpts.judge({ name: m.name, level: m.combatLevel })?.fit !== false).sort((a, b) => (b.combatLevel ?? 0) - (a.combatLevel ?? 0)).map(m => m.name))].slice(0, 25);
            const gePrice = id => { const name = world.item(id)?.name; const p = name ? economy?.acquire?.plan?.(id, name, { coins: 1e9, persona, owned: false }) : null;
                // The Exchange's guide when the economy has no quote (it rarely has one for armour): a player sees that price on the Exchange.
                return (p ? [p.route, ...(p.alternatives ?? [])] : []).find(r => r?.via === "ge" && policy.routes(r))?.price ?? (policy.routes({ via: "ge" }) ? guidePrice(id) : null); };
            // Bought in one place, not in the other (GEAR_SHOPPING's names); what it owns is another matter.
            const failedGear = (n, via) => (via ? buyFailed(n, via) : false) || Places.avoid(places, Places.key("gear", 0, 0, via ? n + " " + via : n), now);
            const { worn, candidates } = Gear.gather({ resting: where => Places.avoid(places, GEAR_SHOPPING[where], now), shopValue: world.shopValue, item: world.item, itemId: world.itemId, worn: sdk.client.read.getEquipment?.() ?? [], carried: inv, banked: policy.bank !== false ? [...(poss.banked?.entries?.() ?? [])] : [],
                shops: world.allShops?.() ?? [], monsters: policy.combat === false ? [] : monsters, drops: npc => world.drops({ npc }), gePrice, failed: failedGear,
                market: policy.routes({ via: "ge" }) ? Gear.MARKET.map(n => world.itemId(n)).filter(id => id != null) : [] });
            const g = Gear.next({ level: Fighting.combatLevel(lv), locked: [...(fighting?.needsWorn ?? []), ...Questing.neededHere(here)], style: combat?.style ?? "melee", worn, candidates: candidates.filter(c => !(["carried", "bank"].includes(c.where) && failedGear(c.def.name))), canWear: id => world.canWear(lv, id, questDone),
                coins: (poss.coins.carried ?? 0) + (poss.coins.banked ?? 0) - reserve({ persona }).coins, members: membersWorld(), persona });
            if (!g) return null;
            // A hunt is a fight for the item at the likeliest monster it may fight (fightForItem), as a quest's drop is.
            // Only a fight at that monster: fightForItem falls back to training on anything (seen live: Mid 5 "hunted" an Amulet of avarice on cows).
            if (g.do === "hunt") { const f = fightForItem([g.npc], g.item); return f && String(f.target ?? "").toLowerCase() === String(g.npc).toLowerCase() ? { ...f, gear: g.gear, hunting: g.item, why: g.why } : null; }
            if (g.do === "buy") return { ...g, amount: 1, ...(g.via === "ge" ? { implemented: true } : {}) };
            return g;
        } catch (error) { return null; } })() : null;
        const dressed = Object.fromEntries((sdk.client.read.getEquipment?.() ?? []).map(i => [Gear.SLOTS.find(s => Gear.SLOT[s] === world.item(i?.id)?.equipSlot), i]));
        const upgrading = fighting?.do === "fight" && melee && !arming && !Gear.fightsFirst(Fighting.combatLevel(lv), dressed) ? Fighting.upgrade({ wielded, attack: lv.attack ?? 1, carried: inv.map(i => i.name),
            coins: poss.coins.carried ?? 0, bankedCoins: poss.coins.banked ?? 0, banked: poss.banked, rules: policy, persona,
            // A shop that sells it (its keepers and price from the economy package), whatever it carries now: it may sell surplus to pay.
            route: w => { const plan = economy?.acquire?.plan?.(w.id, w.name, { coins: 1e9, persona, owned: false, obtain: knowledge?.route.obtain });
                const r = plan ? [plan.route, ...(plan.alternatives ?? [])].find(r => r && r.via === "shop" && r.keepers?.length && policy.routes(r)) : null;
                return r ? { do: "buy", item: w.name, amount: 1, via: "shop", keepers: r.keepers, price: r.price ?? null, forMethod: "combat" } : null; },
            priceOf: w => { const p = rememberedPrice(w.id); return typeof p === "number" ? p : p?.buy ?? null; }, unsellable: n => Places.avoid(places, Places.key("sell", 0, 0, n), now) || Boolean(keepFor(n)), surplus: forSale,
            saleValue: n => Journal.priceOf(life, n, now)?.sell ?? null }) : null;
        // What it took out of the bank to sell (an errand for coins) stays in the bag until it is sold (seen live: a bot withdrew
        // 24 ore to sell, then banked it to make room for combat, and again, and again).
        const selling = Life.sellingNow(life?.selling, now);
        const room = fighting?.do === "fight" && !upgrading ? Fighting.makeRoom({ carried: inv.map(i => i.name).filter(n => !selling.has(String(n).toLowerCase())), rules: policy, keep: [...kitNames, ...Activity.justTaken(session?.transfers)] }) : null;
        const kitStep = fighting?.do === "fight" && !melee && combat?.prep ? { ...combat.prep, preparing: combat.style === "ranged" ? "a ranged kit" : "runes for " + (combat.kit?.spell ?? "magic") } : null;
        return Fighting.readyOrder({ upgrading, room, kitStep, arming, gearing });
    };
    const fightStep = prepFor(fighting) ?? fighting;
    const dressAgain = () => { const own = armingNow(); if (own?.do === "withdraw") return own; dressing = true; try { return prepFor({ do: "fight" }) ?? own; } finally { dressing = false; } };
    // Production by the make menu (Production): an activity with such methods that Gathering does not already feed, or a pinned make method.
    const pinned = chose.methodKey ? Registry.forWorld(world).methods.find(m => m.key === chose.methodKey) : null;
    const executor = Registry.executorFor(pinned, { fed: Boolean(Gathering.feeds(world)[activity]), makes: Production.methodsOf(Registry.forWorld(world), activity).length, interacts: Interaction.methodsOf(Registry.forWorld(world), activity).length, produceCaps: Production.CAPS });
    const producing = !chose.methodBlocked && executor === "produce";
    const interacting = !chose.methodBlocked && executor === "interact";
    // Agility laps (Agility): a pinned course, or Agility chosen as the activity.
    const lapping = !chose.methodBlocked && !producing && !interacting && (pinned?.capability === "agility:lap" || activity === "agility");
    // Hunter traps laid from the bag (Hunter): a pinned trap method, or Hunter chosen as the activity.
    const hunting = !chose.methodBlocked && !producing && !interacting && !lapping && (pinned?.capability === "trap" || activity === "hunter");
    // Farming patches (Farming): a pinned crop, or Farming chosen as the activity; its planted patches are its memory (life.farm).
    const farming = !chose.methodBlocked && !producing && !interacting && !lapping && !hunting && (pinned?.capability === "farm" || activity === "farming");
    // Furniture in its own house (Construction): a pinned piece, or Construction chosen as the activity; its house is its memory (life.house).
    const building = !chose.methodBlocked && !producing && !interacting && !lapping && !hunting && !farming && (pinned?.capability === "build" || activity === "construction");
    const spellbookNow = () => { try { return sdk.client.read.spellbook?.(sdk.client.read.self()) ?? null; } catch { return null; } };
    let step = chose.methodBlocked ? { do: "idle", why: "method not allowed: " + chose.methodBlocked }
        : lowHealth && !Questing.diesHere(questing) && !((fighting || Fighting.fightsOn(questing)) && hasFood) && !(questing && Life.pennedNow(life, now, here)) ? { do: "flee", why: "health low (" + me.hitpoints + "/" + maxHp + ")" }
        : questing ? questing
        : slayerStep && slayerStep.do !== "fight" ? slayerStep
        : fighting ? fightStep
        : lapping ? Agility.next({ registry: Registry.forWorld(world), courses: world.courses(), startOf: c => world.courseStart(c), pin: chose.method ?? null, level: skillLevel("agility"), here, places, now, policy, persona, attacked, hp: me.hitpoints, maxHp, nearby: (here?.z ?? 0) > 0 ? (sdk.client.read.getNearbyLocs?.({ radius: 20 }) ?? []) : [] })
        : farming ? Farming.next({ world, registry: Registry.forWorld(world), pin: chose.method ?? null, level: skillLevel("farming"), poss, persona, acquire, obtain: knowledge?.route.obtain, here, places, now, policy, farm: life?.farm ?? {} })
        : building ? Construction.next({ world, registry: Registry.forWorld(world), pin: chose.method ?? null, level: skillLevel("construction"), levels: lvAll, poss, persona, acquire, obtain: knowledge?.route.obtain, here, places, now, policy, house: Construction.knownHouse(life?.house ?? {}, sdk.client.read.getVarbit?.(Construction.HOUSE_VARBIT)), gather: gatherFor })
        : hunting ? Hunter.next({ world, registry: Registry.forWorld(world), pin: chose.method ?? null, level: skillLevel("hunter"), poss, persona, acquire, obtain: knowledge?.route.obtain, here, places, now, policy })
        : interacting ? Interaction.next({ world, registry: Registry.forWorld(world), skill: activity, pin: chose.method ?? null, level: skillLevel(activity), poss, persona, acquire, obtain: knowledge?.route.obtain, here, places, now, policy, attacked, questDone })
        : producing ? Production.next({ world, registry: Registry.forWorld(world), skill: activity, pin: chose.method ?? null, level: lvAll[activity] ?? skillLevel(activity), free: 28 - inv.length, poss, persona, acquire, obtain: knowledge?.route.obtain, here, places, now, policy, fight: policy.combat ? fightForItem : null, gather: gatherFor, questDone, taught: Production.taughtOf({ varbitOf: id => sdk.client.read.getVarbit?.(id), questDone, diaryDone: (diary, tier) => { try { return sdk.client.queries.diaryStates({ diary, tier }).some(s => s.complete); } catch { return false; } } }), book: spellbookNow(), levels: lvAll })
        : activity !== "fishing" ? Gathering.next({ world, combat: Fighting.combatLevel(lvAll), skill: Gathering.feeds(world)[activity] ?? activity, pin: chose.method ?? null, focus: Gathering.feeds(world)[activity] ? activity : null, level: skillLevel(Gathering.feeds(world)[activity] ?? activity), levels: { firemaking: skillLevel("Firemaking"), smithing: skillLevel("Smithing"), fletching: skillLevel("Fletching"), runecrafting: skillLevel("Runecrafting") }, free: 28 - inv.length, poss, persona, acquire, obtain: knowledge?.route.obtain, here, places, now, full: inv.length >= 28, items: products, policy, attacked, questDone, failed: buyFailed, keep: keepFor, haul: life?.haul ?? null })
        : lifeStep(pinned?.capability === "fish" ? { pin: pinned.method, raw: [...new Set([...raw, ...inv.map(i => i.name).filter(n => pinned.method.outputs?.includes(n))])] } : {});
    // On an Agility course's roofs: the lap is finished first, whatever comes next (the course is the only way down).
    // In a mine only a teleport reaches (rune essence): out by the portal before anything else (Gathering.leaveFirst).
    // Equip for incidental fights first. Check food once the final target is known.
    if (step?.do === "fight" && step !== fightStep && !step.preparing && !lowHealth && !(step.quest && Questing.bankless(life?.questLog?.[step.quest]))) {
        const prep = prepFor(step);
        const errand = step.quest ? { quest: step.quest, questName: step.questName } : {};
        if (prep && !["prepare", "fight"].includes(prep.do)) step = { ...prep, ...errand, why: (prep.why ? prep.why + ", " : "") + "before fighting " + (step.target ?? "") };
    }
    step = Gathering.leaveFirst(world, step, sdk.client.read.getNearbyLocs?.({ radius: 32 }) ?? []) ?? step;
    let finish = (here?.z ?? 0) > 0 ? Agility.finishFirst(step, { courses: world.courses(), here, nearby: sdk.client.read.getNearbyLocs?.({ radius: 20 }) ?? [] }) : null;
    if (finish && await Agility.stairsDown({ sdk, here, nearby: sdk.client.read.getNearbyLocs?.({ radius: 20 }) ?? [] })) finish = null;
    if (finish) {
        // Stuck on the course (no obstacle it can reach: saved on a tightrope when the server stopped mid-crossing, seen live:
        // Ghosty, Fresh 4, a bot, Stress 4, LpFight 8299, four misses every cycle): after two tries it casts Home Teleport, as a
        // stranded player does, instead of trying the same obstacle for good.
        if (Places.streak(places, finish.k) >= 2 && !inDeathsOffice(sdk)) step = { do: "home", why: "stuck on the " + finish.area.name + " (no obstacle it can reach): home teleport" };
        else step = finish;
    }
    // The same when agility is what it chose: the course's own resume lap (Agility.next, "carries on along ... from obstacle N") failed
    // twice from here (seen live: Tamsin, "I can't reach that!" mid clothes line on Varrock's roofs, every cycle for an hour).
    else if (step?.do === "lap" && step.resumeAt != null && (here?.z ?? 0) > 0 && Places.streak(places, step.k) >= 2 && !inDeathsOffice(sdk))
        step = { do: "home", why: "stuck on the " + (step.area?.name ?? "course") + " (no obstacle it can reach): home teleport" };
    const errand = step;
    const casts = name => Boolean(sdk.client.queries.canCast?.(sdk.client.read.self(), name));
    // Stranded (no shop or bank it can reach from here, lately): Lumbridge Home Teleport, the free spell every player has.
    // Only far from Lumbridge, where the spell lands: at home a missing keeper is a missing keeper, not a lost character.
    const awayFromHome = Life.away(here, step) || Life.nothingBelow(step, here, Questing.errandFails(life?.questLog, step));
    // Also stranded on an upper floor, near home or not (seen live: a bot upstairs in a Draynor house, 120 tiles from Lumbridge,
    // failed "no bank known nearby" 76 times).
    if (Life.strandedNow(life, now, here) && (awayFromHome || (here.z ?? 0) > 0) && !lowHealth && !inDeathsOffice(sdk) && !Questing.playsHere(step)) step = { do: "home", why: "no shop or bank it can reach from here", ...(step.quest ? { quest: step.quest, questName: step.questName } : {}) };
    // Every way out of here too dangerous for it (Life.hemmedAfter): from home it goes about its errands.
    if (Life.hemmedNow(life, step, here, now) && awayFromHome && !attacked && !lowHealth && !inDeathsOffice(sdk)) step = { do: "home", why: "every way out of here is too dangerous for it: home, and on from there" };
    if (step?.quest && Questing.seeksOut(step, here, life?.questLog?.[step.quest]) && !attacked && !lowHealth && !inDeathsOffice(sdk)) step = Questing.wayOut(step, life?.questLog?.[step.quest]) ?? step;
    if (step?.do === "home") step = Questing.overWall(step, { errand, here, locs: sdk.client.read.getNearbyLocs?.({ radius: 10 }) ?? [], refused: l => Places.streak(places, Places.key("exit", l.x, l.y)) > 0 });
    // The fare or pass a quest's way asked for, out of the bank first (not where no bank is in reach).
    if (!attacked && !Life.strandedNow(life, now, here) && policy.bank !== false) {
        const purse = { carried: n => inv.filter(i => i.name === n).reduce((t, i) => t + (i.amount ?? i.count ?? 1), 0), banked: n => n === "Coins" ? poss.coins.banked ?? 0 : poss.holds?.(n)?.banked ?? 0 };
        // Not out of a quest's own copy of a place, nor under the map: it has what it came with.
        const banks = here.x < Questing.INSTANCE_X && here.y < 9000;
        const entry = step.quest ? life?.questLog?.[step.quest] : null;
        if (entry?.fare) step = { ...step, fare: entry.fare };
        step = Questing.fareStep(step, life, purse) ?? (banks ? Questing.coinStep(step, { ...purse, free: 28 - inv.length }, entry) ?? Questing.disarmStep(step, { worn: (sdk.client.read.getEquipment?.() ?? []).filter(i => i?.id > 0), bag: inv, free: 28 - inv.length, log: entry }) : null) ?? step;
    }
    // Home Teleport still cooling down (the game said how long): it waits a minute and looks again, as a player does, instead of
    // casting into the same refusal every cycle (Life.homeCooldownAfter).
    step = Life.homeOrWait(step, life?.homeCooldown, now, casts);
    // A quest errand where monsters of its level or above live (the Cauldron of Thunder's skeletons in Taverley Dungeon): food in the bag
    // first, as before a fight, taken from the bank or fished and cooked (seen live: a bot, combat 13, went down with four
    // meats and no food, and a Skeleton killed it at the cauldron). The map tells a player what lives there, as the wiki does.
    if ((step.do === "use-on-loc" || step.do === "talk") && step.at && policy.combat !== false) {
        const strong = (() => { try { return world.monstersNear?.(step.at, Fighting.combatLevel(lvAll)) ?? []; } catch { return []; } })();
        const food = strong.length ? Fighting.supply({ carried: inv.map(i => i.name), noted: inv.filter(i => Food.isFood(i.name) && !edible(i)).map(i => i.name), step, banked: n => poss.holds?.(n)?.banked ?? 0, persona, rules: policy }) : null;
        if (food) step = food.do === "prepare" ? { ...lifeStep({ forFood: true, foodWant: Fighting.foodWanted(persona, step) }), preparing: "food for " + (step.questName ?? "an errand") } : { ...food, preparing: "food for " + (step.questName ?? "an errand") };
    }
    // A quest NPC who hands something over needs room for it: put away what it carries first, never the quest's own items or tools.
    const handout = Inventory.handouts(inv.map(i => i.name), n => world.item?.(inv.find(i => i.name === n)?.id), step.quest && !life?.questLog?.[step.quest] ? { [step.quest]: {} } : life?.questLog);
    if (helperItems) { helperItems.fails = Questing.failsAt(life?.questLog, step); helperItems.made = Questing.madeItems(life?.questLog); helperItems.noRoom = Questing.toldNoRoom(sdk.client.read.getChat?.({ limit: 8 }) ?? [], session.roomTold ?? 0) || Questing.saidNoRoom(life?.questLog, step); }
    const intended = step;
    const gift = Questing.roomForGift(step, inv.map(i => i.name), policy, Fighting.makeRoom, { ...helperItems, handout, here, bankless: Questing.bankless(life?.questLog?.[step.quest]), arms: wielded && !noShot ? null : inv.find(i => meleeDef(i.name))?.name });
    const onTheWay = Life.wayKept(life, now);
    // What its bag may part with on `step` (Inventory.guard).
    const bagRules = step => ({ handout, questItems: new Map([...Inventory.questItems(Questing.QUESTS, (k, q) => (Boolean(life?.questsStarted?.[q.key]) || chose?.key === q.key || step.questName === q.name) && !questDone(q.name)), ...Questing.madeItems(life?.questLog), ...(helperItems?.all ?? []), ...onTheWay, ...Questing.sipsKept(step, inv)]), yielding: helperItems?.step ? new Map([...helperItems.step, ...onTheWay, ...Questing.sipsKept(step, inv)]) : null, made: helperItems?.made, price: n => { const id = inv.find(i => i.name === n)?.id; return id != null ? rememberedPrice(id) ?? null : null; },
        cooking: step.do === "cook", tools: step.tools ?? [], using: step.using ?? (step.do === "fight" ? (step.questNeeds?.length ? undefined : step.tools ?? []) : ["fish", "gather"].includes(step.do) && Array.isArray(step.tools) ? step.tools : undefined), count: n => inv.filter(i => i.name === n).reduce((a, i) => a + (i.amount ?? i.count ?? 1), 0) });
    if (gift?.do === "drop") session.roomTold = lastSerial(sdk);
    if (gift) step = gift;
    // A lamp or book of experience it carries (a quest's, a diary's, a random event's): used now, as a player does, the experience put
    // toward its plan's skill, else a slow one its build trains (Rewards; owner, 2026-12-20: "make sure bots use any lamps or quest
    // rewards too"). Not while attacked, fighting or on a course; a reward the game refused lately waits (Places "reward").
    if (!attacked && !lowHealth && typeof actions.chooseXpReward === "function" && !["fight", "flee", "lap", "home"].includes(step.do)) {
        const rub = (() => { try { return Rewards.next({ inventory: inv, levels: lvAll, goal: planned?.step?.skill ?? activity,
            trains: (s, l) => policy.trains?.(s, l) !== false, skip: n => Places.avoid(places, Places.key("reward", 0, 0, String(n).toLowerCase()), now) }); } catch { return null; } })();
        if (rub) step = rub;
    }
    // Coin pouches carried outside a pickpocketing trip are opened (the trip opens its own as they pile up).
    if (!attacked && !lowHealth && step.do !== "interact" && !["fight", "flee", "lap"].includes(step.do) && Rewards.openPouches({ inventory: inv, persona }))
        step = { do: "open-pouches", why: "opens its coin pouches" };
    // A shop price it could not pay last time (the open shop showed it): until it holds that much, earn first rather than walk back.
    let short = step.do === "buy" && step.via === "shop" ? life?.unaffordable?.[String(step.item).toLowerCase()] : null;
    // Nor does it set off for what all its coins together cannot pay for (Supplies.leastCost): it earns first.
    const least = step.do === "buy" && step.via === "shop" ? buyLeast(step) : 0;
    if (least && cannotPay({ carried: poss.coins.carried ?? 0, banked: poss.coins.banked, least, banks: policy.bank !== false }))
        step = { do: "idle", why: "no way found to obtain " + step.item + " (cannot afford " + least + " yet)", item: step.item }, short = { price: least, at: now };
    else if (short && now - short.at < 30 * 60000 && (poss.coins.carried ?? 0) + (poss.coins.banked ?? 0) < short.price)
        step = { do: "idle", why: "no way found to obtain " + step.item + " (cannot afford " + short.price + " yet)", item: step.item };
    if (!short && step.cost) short = { price: step.cost, at: now };
    // A tool it cannot get (no coins, no free spawn): earn the coins (sell surplus, fish, cut, mine or fight chickens), then come back to it. A fisherman without a net too.
    // Only when coins are what it lacks: a price it could not pay, or under 100 coins in all. Rich, the item is out of reach some other way
    // (seen live: Mid 4, 152,094 coins banked, could not reach a pickaxe seller and sold 83 onions on the Exchange 52 times "needing 1 coin").
    const broke = (poss.coins.carried ?? 0) + (poss.coins.banked ?? 0) < (short?.price ?? 100);
    if (step.do === "idle" && /no way found to (obtain|get)/.test(step.why ?? "") && !lowHealth && broke) {
        // The ways it may earn, in its own order (Choices.earnWays: account rules first, then taste). Surplus never includes what its own
        // activity needs now (ore for Smithing, logs with a tinderbox or knife); it is sold first to the shops that stock it.
        const unsellable = n => Places.avoid(places, Places.key("sell", 0, 0, n), now);
        let earn = null;
        const tried = [];
        // Its stock first (Selling): what it carries and banked that the Exchange buys, sold in one trip, before it works for coins.
        const shortBy = short?.price ? Math.max(1, short.price - (poss.coins.carried ?? 0) - (poss.coins.banked ?? 0)) : 1;
        const stockSale = sellingTrip({ needCoins: shortBy });
        if (stockSale) { earn = stockSale; tried.push("stock"); }
        for (const { way } of earn ? [] : Choices.earnWays({ rules: policy, persona })) {
            tried.push(way);
            if (way === "surplus") {
                earn = Fighting.earnFrom({ carried: inv.map(i => i.name), banked: [...(poss.banked?.entries?.() ?? [])].filter(([, c]) => c > 0).map(([n]) => n), activity, bank: policy.bank, unsellable: n => unsellable(n) || Boolean(keepFor(n)), surplus: forSale });
                if (earn?.do === "sell") earn = { ...earn, keepers: [...new Set(earn.items.flatMap(n => { const id = inv.find(i => i.name === n)?.id; const p = id != null ? economy?.acquire?.plan?.(id, n, { coins: 1e9, persona, owned: false }) : null;
                    return p ? [p.route, ...(p.alternatives ?? [])].filter(r => r?.via === "shop" && policy.routes(r)).flatMap(r => r.keepers ?? []) : []; }))] };
            } else if (way === "fishing") earn = activity === "fishing" ? null : lifeStep({ forCoins: true });
            else if (way === "produce") {
                // Where onions grow: the map read (sdk.objectSites) first; it throws on a dev server (SDK row 7), then the Wiki's fields.
                let sites = null;
                try { const s = sdk.data.cache.objectSites?.({ name: /^onion$/i, near: here, radius: 400, limit: 30 }); sites = s?.length ? { Onion: s } : null; } catch { sites = null; }
                earn = Gathering.produceStep({ here, places, now, sites });
            } else if (way === "chickens") earn = Fighting.next({ levels: lv, rules: policy, persona, carried: inv.map(i => i.name), wielded, full: inv.length >= 28, items: loot, area: name => monsterArea(name, undefined, true), farArea: name => monsterArea(name, Infinity, true), places, now, monsters: life?.monsters ?? {}, only: "Chicken" });
            else earn = Gathering.next({ world, combat: Fighting.combatLevel(lvAll), skill: way, forCoins: true, level: skillLevel(way), poss, persona, acquire, obtain: knowledge?.route.obtain, here, places, now,
                full: inv.length >= 28, items: products, policy, attacked, free: 28 - inv.length });
            if (earn && earn.do !== "idle") break;
        }
        // A full bag cannot take loot: put away what it carries first (raw fish too, it is not cooking now), or each fight step
        // kills one monster, leaves the drop and starts again (live: a bot, 28 slots of shrimps, 23 one-kill steps in a row).
        if (earn?.do === "fight") { const room = Fighting.makeRoom({ carried: inv.map(i => i.name), rules: policy, keepRaw: false, keep: Activity.justTaken(session?.transfers) }); if (room) earn = room; }
        if (earn && earn.do !== "idle") earn = { ...earn, earning: tried.at(-1) };
        if (earn && earn.do !== "idle") step = { ...earn, preparing: "coins for " + String(step.why).replace(/^no way found to (obtain|get) (an? )?/, "") };
    }
    // Selling (Selling): its stock builds up over activities, bag and bank together, and goes in one trip that fills the Exchange's
    // slots. A haul that would be sold alone joins the stock instead, until the stock is worth its batch; a new activity starts with a
    // selling trip when the stock is worth it (owner, 2026-12-20: "a normal player could do 2-3 activities, then sell").
    if (step.do === "ge-sell" && step.haul && life?.haul?.phase !== "selling" && !step.stockTrip) {
        const sale = sellingTrip({ between: true, first: step.items });
        step = sale ? { ...sale, haul: step.haul } : { do: "haul-done", outcome: "stock", haul: step.haul, why: String(step.why ?? "").replace(/: sells them on the Grand Exchange$/, "") + ": banked for a selling trip (" + Selling.style(persona).name + ")" };
    } else if (auto && !kept && !lowHealth && !attacked && !["flee", "home", "ge-sell", "leave"].includes(step.do) && !inDeathsOffice(sdk)) {
        const sale = sellingTrip({ between: true });
        if (sale) step = { ...sale, preparing: "a selling trip before " + (chose?.activity ?? "the next activity") };
        // What is not worth an Exchange slot goes to a shop (a general store buys anything), keeping one of each (owner, 2026-12-20: "under
        // sell minimum to general store, if we already have 1 of the item"; a bot carried 9 smithed bronze axes). Selling.junk.
        else if (policy.bank !== false || policy.exchange !== false) { try {
            const counts = new Map();
            for (const i of inv) counts.set(i.name, (counts.get(i.name) ?? 0) + (i.amount ?? i.count ?? 1));
            // A tool keeps one in the bag whatever the bank holds: the one it works with (seen live: a bot tried to sell its only carried
            // Bronze pickaxe because one was banked; the tool guard refused and it idled 70 times).
            const TOOL = /(axe|pickaxe|hammer|chisel|knife|tinderbox|net|rod|harpoon|pot|shears|needle|bucket|pestle and mortar)$/i;
            const junk = Selling.junk({ carried: [...counts].map(([name, carried]) => ({ name, carried, banked: TOOL.test(name) ? 0 : poss.holds?.(name)?.banked ?? 0 })), bagUsed: inv.length,
                // A smithed axe or pickaxe it keeps one of (Selling.junk keeps one), not all of: kept tools are spares past the first.
                keep: n => (Boolean(keepFor(n)) && !/ (axe|pickaxe)$/i.test(n)) || Fighting.FOOD.test(n) || Fighting.RAW_FOOD?.test?.(n) || Places.avoid(places, Places.key("sell", 0, 0, n), now)
                    || Inventory.unsellable(n, bagRules(step)), // refused below, the sale would take the place of whatever it was about to do
                worth: n => { const id = world.itemId(n); return guidePrice(id) ?? world.item(id)?.value ?? null; },
                min: Selling.minWorth({ coins: (poss.coins.carried ?? 0) + (poss.coins.banked ?? 0) }) });
            if (junk) step = { do: "sell", items: junk.items, amounts: junk.amounts, keepers: [], preparing: "a general store trip before " + (chose?.activity ?? "the next activity"), why: junk.why };
        } catch {} }
    }
    // After a death: leave the office first, then fetch what the gravestone holds where it died (graves last about 15 minutes).
    // Near the end of its time, put away what it carries rather than stop halfway (Agenda.wrapUp).
    // The inventory ruleset (Inventory.LivingPlayer.js): every item has a class; quest items, tools and worn gear are never thrown
    // away, valuables never dropped. A gathering trip starts with a bag cleared of what it does not need (a full load: 27 caught), as a
    // player looks at the bag before walking to the trees. Live 2026-12-17: bud started woodcutting with a fuller bag after a quest.
    // A diary task it was asked to do (the `diary` parameter: a DIARY_TASKS key), played by the same capabilities; the place counts.
    const diaryRow = diaryShort ? null : diaryPinned;
    if (diaryRow && !lowHealth) {
        const tools = [...inv, ...(sdk.client.read.getEquipment?.() ?? [])].map(i => String(i?.name ?? "").toLowerCase());
        step = Objectives.diaryStep(diaryRow, { world, here, nearby: (here?.z ?? 0) > 0 ? (sdk.client.read.getNearbyLocs?.({ radius: 20 }) ?? []) : [], levels: lv, has, hasTool: n => tools.includes(n.toLowerCase()), chopped: Boolean(life?.diaryChopped?.[diaryRow.key]), phase: life?.diaryPhase?.[diaryRow.key] ?? null,
            shopKeepers: name => [...new Set((world.shops({ name }) ?? []).flatMap(sh => (sh.keepers ?? []).map(k => typeof k === "string" ? k : k.name)).filter(Boolean))],
            getItem: name => Life.shopFirst(Life.toolStep({ tool: name, id: world.itemId?.(name), forMethod: "diary", poss, rules: Life.routesLeft(policy, name, buyFailed), acquire, persona, obtain: knowledge?.route.obtain, places, now, here }), () => (buyFailed(name) ? null : Gathering.shopFor({ world, poss, name, forMethod: "diary" })), acquire?.tooFar) });
    }
    // The final choice may be a Slayer task, a gear hunt, a quest click or a spell.
    const beats = attacked && Danger.respond({ attacker: attackers[0], level: Fighting.combatLevel(lvAll), hp: (me.hitpoints ?? maxHp) / maxHp, rules: policy, persona }) === "fight";
    step = Questing.huntStep(life?.questLog, Questing.turnOn(step, { attacker: attackers[0] ?? null, beats, here, log: life?.questLog }));
    step = Questing.onCue(step, { chat: World.gameSays(sdk, 40), inv, here, tick: sdk.client.read.tick?.() ?? 0 });
    if (step?.quest && /^Travel to your POH\b/i.test(step.why ?? "")) step = Construction.visitFor({ step, here, portal: Construction.portalFor(world, Construction.knownHouse(life?.house ?? {}, sdk.client.read.getVarbit?.(Construction.HOUSE_VARBIT)), here) });
    step = Questing.lostBoat(step, { entry: attacked ? null : life?.questLog?.[step.quest], ports: OWN_BOATS.filter(id => (sdk.client.read.getVarbit?.(id) ?? 0) > 0).map(id => sdk.client.read.getVarbit(id + BOAT_PORT)), here: onMap(sdk, here), wrights: () => World.clusters(sdk, "options", ["recover-boat"], here) });
    step = Questing.landNow(step, Questing.failsAt(life?.questLog, step));
    if (/^qh-(?:loc|npc)$/.test(step.do ?? "") && step.quest) {
        const tries = Questing.triesOf(life, step.quest);
        step = Questing.toMyBoat(step, { here, log: life?.questLog, first: sdk.data.server.sailingDock?.() ?? null, planks: at => world.sites("Gangplank", at) ?? [] });
        step = Questing.byBoat(step, { last: life?.questLog?.[step.quest]?.last ?? null, owns: OWN_BOATS.some(id => (sdk.client.read.getVarbit?.(id) ?? 0) > 0), here: onMap(sdk, here), moorings: at => ["Mooring point", "Gangplank"].flatMap(n => world.sites(n, at, 8) ?? []) });
        step = Questing.otherPlace(step, { tries, npcs: sdk.client.read.getNearbyNpcs?.({ radius: 20 }) ?? [] });
        step = Questing.askRound(Questing.toThem(step, { npcs: sdk.client.read.getNearbyNpcs?.({ radius: 20 }) ?? [], tries, last: life?.questLog?.[step.quest]?.last ?? null }), { tries, where: name => world.npcsNamed([name], step.at ?? here)?.[0] ?? null, asked: life?.questLog?.[step.quest]?.asked ?? [] });
    }
    if (step.do === "qh-take" && step.quest) step = Questing.toShelf(step, { chat: sdk.client.read.getChat?.({ limit: 100 }) ?? [], tries: Questing.triesOf(life, step.quest), where: name => (sdk.client.read.getNearbyNpcs?.({ radius: 20 }) ?? []).find(n => n.name === name) ?? world.npcsNamed([name], here)?.[0] ?? null,
        sites: near => world.sites("Bookshelf", near, 1000, { anyFloor: true }) ?? [] });
    step = Questing.guardsFirst(step, { npcs: sdk.client.read.getNearbyNpcs?.({ radius: 15 }) ?? [] });
    step = Questing.toDrop(step, { ground: sdk.client.read.getGroundItems?.({ radius: 15 }) ?? [] });
    step = Fighting.rearm(step, { log: life?.questLog?.[step.quest], now, wielded: noShot ? null : wielded, worn: sdk.client.read.getEquipment?.() ?? [], barred: attacked || Questing.ownBattle(step) || World.offSurface(here) || (here?.x ?? 0) >= Questing.INSTANCE_X || Life.strandedNow(life, now, here), gear: dressAgain });
    step = Fighting.armAhead(step, { wielded, arm: armingNow, barred: attacked || Questing.ownBattle(step) || World.offSurface(here) || (here?.x ?? 0) >= Questing.INSTANCE_X || Life.strandedNow(life, now, here), spent: noShot });
    step = Fighting.provision(step, { beats, here, below: World.offSurface(here), hurt: (me.hitpoints ?? maxHp) / maxHp < 0.5, copied: Questing.ownBattle(step) || (here?.x ?? 0) >= Questing.INSTANCE_X, owed: life?.foodOwed ?? null, inventory: inv, itemId: world.itemId, persona, rules: policy, attacked, stranded: Life.strandedNow(life, now, here),
        owing: Life.tripWant(life?.travelItems, step, inv, buyFailed) ? 1 : 0,
        easy: (step.level ?? Infinity) * 4 <= Fighting.combatLevel(lvAll),
        banked: n => poss.holds?.(n)?.banked ?? 0,
        acquire: want => {
            const buy = policy.bank !== false && policy.routes({ via: "ge" }) && Fighting.foodToBuy({
                coins: (poss.coins.carried ?? 0) + (poss.coins.banked ?? 0) - reserve({ persona }).coins,
                want: want * 2, guide: n => buyFailed(n) ? null : guidePrice(world.itemId(n)) });
            return buy ? { do: "buy", via: "ge", implemented: true, ...buy, forMethod: "combat", why: "buys food for combat" }
                : lifeStep({ forFood: true, foodWant: want });
        } });
    step = Questing.prayAhead(step, { here, points: me.prayerPoints ?? 0, level: lvAll.prayer ?? 1, fight: Food.plannedCombat(step) && (step.level ?? Infinity) * 4 > Fighting.combatLevel(lvAll), trail: life?.questLog?.[step.quest]?.trail ?? [],
        barred: attacked || Questing.ownBattle(step) || World.offSurface(here) || (here?.x ?? 0) >= Questing.INSTANCE_X || Life.strandedNow(life, now, here), sites: () => sdk.data.cache.objectSites?.({ id: Questing.ALTARS, near: here }) });
    step = Questing.sipsAhead(step, { level: lvAll.prayer ?? 1, inventory: inv, banked: n => poss.holds?.(n)?.banked ?? 0, coins: (poss.coins.carried ?? 0) + (poss.coins.banked ?? 0),
        price: policy.bank !== false && policy.routes({ via: "ge" }) && !buyFailed("Prayer potion(4)") ? guidePrice(world.itemId("Prayer potion(4)")) : null,
        barred: attacked || Questing.ownBattle(step) || World.offSurface(here) || (here?.x ?? 0) >= Questing.INSTANCE_X || Life.strandedNow(life, now, here) });
    const invRules = bagRules(step);
    // A fight for an item it needs (a quest's meat, a herb): room for that drop first, or the drop stays on the ground (seen live:
    // a bot, a bag of raw fish, killed cow after cow and left each Raw beef: "no room").
    if (step.do === "fight" && step.questNeeds?.length && inv.length >= 28) {
        const ready = Inventory.readyFor("loot", { carried: inv.map(i => i.name), room: step.questNeeds.length, bank: policy.bank !== false, ...invRules });
        if (ready) step = { ...ready, quest: step.quest, questName: step.questName, preparing: "room for " + step.questNeeds.join(", ") };
    }
    // A quest errand that collects (shear wool, pick grain): room for what it collects, or it never clicks once (seen live:
    // a bot, a full bag, "sheared 0 wool" in 0 ms, cycle after cycle).
    if (step.quest && step.do !== "fight" && step.products?.length && 28 - inv.length < Math.min(step.want ?? 1, 27)) {
        const ready = Inventory.readyFor("errand", { carried: inv.map(i => i.name), room: Math.min(step.want ?? 1, 27), bank: policy.bank !== false, ...invRules });
        if (ready) step = { ...ready, quest: step.quest, questName: step.questName, preparing: "room for " + step.products.join(", ") };
    }
    // Getting food (for a fight or a dangerous errand) with a full bag: what it banks is everything but the food, quest items and tools,
    // never the food it is getting (seen live: a bot, a bag of logs, withdrew 2 fish, banked those 2 as "a full load", again).
    // Only a step that needs room (a catch or a load to come) or that would bank the food: a cook or a withdraw goes on as it is (live
    // 2026-12-18: a bot, a bag of raw fish to cook, banked one Clue geode four times instead, and gave up on questing).
    step = Inventory.gettingFood(step, { carried: inv.map(i => i.name), bank: policy.bank !== false, ...invRules });
    // About what a purchase takes out of its coins (Supplies.purchaseCost), 0 when it needs none from the bank.
    const buyCost = s => { const id = world.itemId(s.item); return purchaseCost(s, { guide: buyGuide(id), value: world.shopValue(id), shown: life?.unaffordable?.[String(s.item).toLowerCase()]?.price, persona, banks: policy.bank !== false }); };
    // An item its trips need (life.travelItems: a Shantay pass, waterskins): bought before it goes back, as a player buys the pass
    // at Shantay's (seen live: bots walked to the gate with coins, were turned back, and gave the desert mines up).
    if (!attacked) {
        const want = here.x < Questing.INSTANCE_X ? Life.tripWant(life?.travelItems, step, inv, buyFailed) : null;
        const trip = Life.tripStep(want, { carried: inv.map(i => i.name), banked: n => (policy.bank !== false ? poss.holds?.(n)?.banked ?? 0 : 0), buy: () => Life.shopFirst(Life.toolStep({ tool: want.name, id: world.itemId?.(want.name), amount: want.amount, forMethod: "travel", poss, rules: policy, acquire, persona, obtain: knowledge?.route.obtain, places, now, here }), () => Gathering.shopFor({ world, poss, name: want.name, forMethod: "travel" }), acquire?.tooFar) });
        // Its quest's, like any errand on the way: with its coins banked before the drop it took them out again, and went round (seen live).
        if (trip) step = Questing.forQuest(trip, step);
    }
    // Stock teleport runes on the GE when Magic >= 25, allowed on the GE, and spare coins cover it without starving gear/food.
    if (["gather", "fish", "fight", "walk", "idle"].includes(step.do) && !step.preparing && !attacked && policy.exchange !== false && inv.length <= 24) {
        const tpBuy = teleportSupply({
            magic: skillLevel("magic"),
            poss,
            rules: policy,
            persona,
            spendable: poss.coins.spendable,
            worn: observation.equipment ?? [],
            guidePrice: name => guidePrice(world.itemId?.(name)),
            buyFailed,
        });
        if (tpBuy) step = tpBuy;
    }
    // A fight after another activity: the logs or ore it left in the bag go to the bank first, as a player banks before a trip
    // (owner, 2026-12-20: "goes back to combat with an inv full of logs"). Not when attacked: it fights back where it stands.
    if (step.do === "fight" && !step.preparing && !step.questNeeds?.length && !attacked && policy.bank !== false) {
        const ready = Inventory.readyFor("fight", { carried: inv.map(i => i.name), lootRoom: 6, bank: true, ...invRules, keep: kitNames });
        if (ready) step = Questing.forQuest(ready, step);
    }
    if (["fish", "gather"].includes(step.do) && !step.preparing) {
        const ready = Inventory.readyFor("gather", { carried: inv.map(i => i.name).filter(n => !(step.products ?? []).includes(n) && n !== step.item), bank: policy.bank !== false, ...invRules });
        if (ready) step = ready;
    }
    // A buy needs a free slot: with a full bag, put away what it may first (seen live: a bot, 28 logs and no tinderbox,
    // walked to four general stores in turn and each refused "Not enough space in your inventory").
    // And one for its coins when they are still in the bank (Supplies.buySlots). The coins it already took out stay in the bag while it makes
    // room (`cashKeep`): banked with the rest, it took them out again, had no room again, and went round.
    if (step.do === "buy" && !inv.some(i => i.name === step.item)) {
        const cost = buyCost(step), room = buySlots({ cost, carried: coinsHeld(sdk), banked: poss.coins.banked, persona });
        const ready = 28 - inv.length < room ? Inventory.readyFor("buy", { carried: inv.map(i => i.name), room, bank: policy.bank !== false, ...invRules }) : null;
        if (ready) step = { ...Questing.forQuest(ready, step), cashKeep: cost, why: ready.why + " to buy " + step.item };
    }
    if (step.do === "withdraw" && step.clear && kitNames.length) step = { ...step, keeps: kitNames };
    // The same before taking items out of the bank: a full bag takes nothing (seen live: a bot, "Could not withdraw Tinderbox
    // (inventory full?)" five times in a row). Coins stack onto coins it carries, so they need no room.
    const withdrawing = step.do === "withdraw" ? (step.items ?? []).filter(n => !/^coins$/i.test(n) || !inv.some(i => /^coins$/i.test(i.name))) : [];
    if (withdrawing.length && inv.length >= 28) {
        const ready = Inventory.roomToTake({ carried: inv.map(i => i.name), room: withdrawing.length, bank: policy.bank !== false, ...invRules, keep: Activity.justTaken(session?.transfers) });
        if (ready) step = { ...Questing.forQuest(ready, step), why: ready.why + " to take out " + withdrawing.join(", ") };
    }
    const wrap = ["fish", "gather", "fetch", "buy", "idle"].includes(step.do) ? Agenda.wrapUp({ left: session.left ?? 99, items: [...raw, ...cooked, ...products], policy }) : null;
    // Only what it may put away: an end-of-session bank of quest items alone (Doric's clay and copper) is no step, and the step it
    // would have replaced goes on (seen live: a bot idled every short session on "nothing it may bank (Clay, Copper ore)").
    const wrapSafe = wrap ? Inventory.guard(wrap, invRules) : null;
    if (wrapSafe) step = wrapSafe;
    const outOfHouse = Construction.outFirst({ here, step, locs: (here?.x ?? 0) >= Questing.INSTANCE_X ? sdk.client.read.getNearbyLocs?.({ radius: 64 }) ?? [] : [] });
    const own = Questing.playable([intended, questing]), template = (x, y, z) => sdk.client.read.getTemplateTile?.(x, y, z) ?? null;
    if (inDeathsOffice(sdk)) step = Danger.deathStep(life);
    else if (outOfHouse) step = outOfHouse;
    // Put in an instance copy (x 6400 and beyond) that is not Death's office: a cutscene (the crypt at the end of Romeo & Juliet) is
    // watched; a quest that plays there is played; one gone silent is left by its exit or Home Teleport (Questing.inInstance).
    // Its own house is an instance too: a construct step (Construction.next) builds there or leaves by its portal.
    else if ((here?.x ?? 0) >= Questing.INSTANCE_X && step.do !== "construct") step = Questing.inInstance({ here, step: Questing.inCopy(step, { here, template,
        locs: /^qh-(?:loc|use)$/.test(step.do) && step.ids?.length ? (sdk.client.read.getNearbyLocs?.({ radius: 20 }) ?? []).filter(l => Helper.showsAs(l, step.ids)) : [],
        seen: Boolean(step.ids?.length) && [...(sdk.client.read.getNearbyNpcs?.({ radius: 20 }) ?? []), ...(sdk.client.read.getNearbyLocs?.({ radius: 20 }) ?? [])].some(e => Helper.showsAs(e, step.ids)) }), dialog: sdk.client.read.getDialog?.() ?? null, screen: Questing.pipesOpen(sdk, step.why) || Questing.arrowLed(sdk, step.why) || Questing.tilesOpen(sdk) || Dream.dreaming(sdk, step) || Questing.golemOpen(sdk, step.why), quiet: Questing.sceneQuiet(life?.sceneQuiet, now), planned: own && Questing.inCopy(own, { here, template }), cooling: (life?.homeCooldown ?? 0) > now,
        npcs: sdk.client.read.getNearbyNpcs?.({ radius: 20 }) ?? [], locs: sdk.client.read.getNearbyLocs?.({ radius: 20 }) ?? [], ground: sdk.client.read.getGroundItems?.({ radius: 20 }) ?? [] });
    // A copy with nobody left in it (known for one only now): out, and in again.
    if (step.quest && step.copy && !attacked && !lowHealth && Questing.seeksOut(step, here, life?.questLog?.[step.quest])) step = Questing.wayOut(step, life?.questLog?.[step.quest], sdk.client.read.getNearbyLocs?.({ radius: 30 }) ?? []) ?? step;
    step = Life.homeOrWait(step, life?.homeCooldown, now, casts);
    // No step banks, drops or sells what its class forbids (a quest item mid-quest, a tool, a valuable on the floor).
    // Whatever planned it, a sale never takes its best gear (Gear.keepSet): those items leave the step, and a step left with none is not taken.
    if (["sell", "ge-sell"].includes(step.do) && (step.items ?? []).some(n => bestGear.has(String(n).toLowerCase()))) {
        const items = step.items.filter(n => !bestGear.has(String(n).toLowerCase()));
        step = items.length ? { ...step, items } : { do: "idle", why: "would not sell its best gear (" + step.items.join(", ").slice(0, 60) + ")" };
    }
    if (["bank", "drop", "sell"].includes(step.do)) { const safe = Inventory.guard(step, { ...invRules, questItems: Inventory.itemsFor(step, invRules) }); step = safe ?? Questing.orItself({ refused: step, planned: intended, carried: inv.map(i => i.name) }); }
    // Its grave first, whatever it had planned (Danger.graveFirst). Not back to one where something far stronger killed it: a player of combat 5 lets those items go rather than die again (live
    // 2026-12-18: a bot went back into Taverley Dungeon for its grave, a level-27 Suit of armour killed it again, the grave was lost).
    step = Questing.owedFirst(step, life?.owed);
    step = Danger.graveFirst(step, Danger.graveInView(sdk.client.read.getNearbyNpcs?.({ radius: 20 }) ?? [], life?.grave, now), { now, level: Fighting.combatLevel(lvAll), instance: (here?.x ?? 0) >= Questing.INSTANCE_X, free: 28 - inv.length });
    // A fight that closed in around it is left before anything else is done elsewhere.
    if (!inDeathsOffice(sdk)) step = await Questing.sealedExit(step, { here, locs: sdk.client.read.getNearbyLocs?.({ radius: 30 }) ?? [], plan, refused: l => Places.avoid(places, Places.key("exit", l.x, l.y), now) });
    // Resolve prerequisites and safety above first. Re-plan only before any click, excluding
    // each dead end once. Reconsider the priority from fresh observations on the next step.
    // The same in plain auto (simulator baseline: a missing combat target left 26 of 100 openings idle): a choice that cannot start
    // is set aside for this decision and the character reconsiders, before any walk or click. A planned step that cannot start is
    // deferred in the note, so the next decision tries another way toward the same ambitions.
    // A shop buy only where a keeper can be reached (byRoute: the travel planner, with what it carries, as the buy itself checks): an
    // item none of whose keepers it can reach is set aside for this decision (buyFailed) and it decides again, before any walk, rather
    // than walk off to fail "no keeper it can reach" (seen live: Mid 4 and 8, Mining 45-48, chose a rune pickaxe, sold in the
    // Dwarven Mine, Keldagrim and the Mining Guild; Fresh 4 a bronze longsword). Remembered for 30 minutes (unaffordable, unreachable).
    // Chosen again by a way that does not ask buyFailed (a fishing net, a quest item): it cannot start; the activity is set aside below.
    if (step.do === "buy" && step.via === "shop" && (session.unreachable ?? []).includes(step.item)) step = { do: "idle", why: "no keeper it can reach sells " + step.item };
    if (step.do === "buy" && step.via === "shop" && step.keepers?.length && (session.unreachable ?? []).length < 6) {
        const access = {};
        const shops = nearestKeepers(sdk, step.keepers, here, places, now, step.item, policy.wilderness, undefined, access);
        const reach = await byRoute(plan, shops.map(e => ({ ...e, x: e.at.x, y: e.at.y, z: e.at.z })), coinsHeld(sdk));
        if (!reach.length) {
            const unreachable = [...(session.unreachable ?? []), step.item];
            const next = await live(ctx, observation, persona, life, account, { ...session, unreachable });
            // `unreachableItems` (`unreachable` is a fight target's), and each step set aside as it was chosen: what TSPS called best, the order tried.
            next.unreachableItems = [...new Set([...(access.denied ? [] : unreachableToRemember([], step.item, reach)), ...(Array.isArray(next.unreachableItems) ? next.unreachableItems : [])])];
            next.setAside = [{ item: step.item, forMethod: step.forMethod ?? null, best: step.best, tried: step.tried }, ...(next.setAside ?? [])].slice(0, 6);
            return next;
        }
    }
    if (!attacked && policy.bank !== false) step = Life.withFare(step, life?.fares, { here, carried: coinsHeld(sdk), banked: poss.coins.banked, now });
    // Cash (the owner's rule, 2026-12-19: bank cash stacks; carry them only when it thinks it needs them): a buy takes its coins out of
    // the bank first (the price estimated from the item's value, or the Exchange quote, with its float on top); a stack it does not
    // mean to spend goes to the bank (Supplies.cashErrand), and is put away whenever it is at a bank anyway (bank and withdraw steps).
    if (step.do === "buy" && (step.via === "shop" || (step.via === "ge" && step.implemented)) && policy.bank !== false) {
        const take = cashFor({ carried: coinsHeld(sdk), banked: poss.coins.banked, need: buyCost(step), least: buyLeast(step), persona });
        if (take > 0) step = { do: "withdraw", from: "bank", items: ["Coins"], amounts: { Coins: take }, forMethod: step.forMethod ?? null, preparing: step.preparing ?? null, why: "takes " + take + " coins out to buy " + step.item };
    } else if ((here?.x ?? 0) >= Questing.INSTANCE_X) {
        // Inside a quest's own copy of a place there is no bank to go to (A Soul's Bane, seen live).
    // Before a fight too, unless something is attacking it now: a fighter that always chooses its next fight never banked (live
    // 2026-12-19: Mid 3 and Mid 7 carried 150k into combat for hours, the whole stack at risk on a death).
    } else if (!Life.strandedNow(life, now, here) && !["flee", "recover", "bank", "withdraw", "sell", "watch", "leave-scene"].includes(step.do) && !(step.do === "fight" && attacked) && policy.bank !== false && cashErrand({ carried: coinsHeld(sdk), need: Questing.purseFor(step), persona })) {
        step = { do: "bank", items: [], cash: true, why: "banks its cash (" + coinsHeld(sdk) + " coins)" };
    }
    // It knows its bank roughly, as a player does: one it has never looked in it looks in first (Banks.lookFirst).
    // The coins of a purchase it had planned stay out while it looks.
    const look = Banks.lookFirst({ step, bankSource: poss.bankSource, hasBank: policy.bank !== false, attacked, now: Date.now(), lastLook: life?.bankLookAt ?? null });
    if (look) step = { ...look, cashKeep: buyCost(step) };
    const reversed = !attacked && Activity.reversal(step, session.transfers);
    if (reversed) step = { do: "idle", why: reversed };
    if (auto && catalogue && (step.do === "idle" || step.implemented === false) && !skip.has(activity)) {
        skip.add(activity);
        const deferred = planned?.step && chose.goal ? [...(session.deferred ?? []), { key: planned.step.key, why: step.why ?? "could not start" }] : session.deferred;
        const next = await live(ctx, observation, persona, life, account, { ...session, skip, deferred });
        // A quest step it cannot play is named, so the quest is held (Questing.questLogAfter) and not chosen again for nothing.
        next.detours = [{ activity, why: step.why ?? "unsupported step", ...(step.quest ? { quest: step.quest, questName: step.questName ?? null, qh: step.qh ?? null } : {}) }, ...(next.detours ?? [])];
        return next;
    }
    const levels = Object.fromEntries(observation.skills.map(s => [s.name, s.baseLevel]));
    // On the plan: chosen for it, or the chooser landed on the planned entry for its own reasons (a favourite quest that is the step).
    const onPlan = planned?.step && (chose.goal || (chose.key && chose.key === planned.step.entry && planned.step.kind === "quest"));
    const goal = Goals.chain({ persona, levels, coins: (poss.coins.carried ?? 0) + (poss.coins.banked ?? 0), activity, step, saved: life?.goal ?? null,
        planned: onPlan ? { objective: planned.step.parents.map(k => knowledge?.lookup?.(k)?.name ?? k.replace(/^ambition\//, "")).join(", "), milestone: Progression.label(planned.step, knowledge?.lookup),
            resumed: life?.progress?.step?.key === planned.step.key } : null });
    // What the planner keeps: parents, the step and its stop rule, what it retired, what it deferred. A goal step that cannot be
    // played now (idle, unsupported) is deferred, so the next decision tries another way toward the same ambitions.
    let progress = planned && !planned.error ? Progression.remember(life?.progress, planned, now) : life?.progress ?? null;
    if (onPlan && (step.do === "idle" || step.implemented === false)) progress = Progression.defer(progress, planned.step.key, step.why ?? "could not start", now);
    for (const d of session.deferred ?? []) if (progress) progress = Progression.defer(progress, d.key, d.why, now);
    // How long it keeps at this step is its own (Agenda.stepLength): a grinder until the bag, its progress or the session stops it, anyone
    // else until it would be bored of the activity, longer for one it likes; a diary or lap-count step keeps its task size.
    step = { ...step, sessionMinutes: Agenda.stepLength({ agenda: session.agenda ?? {}, onActivity: session.onActivity?.[goal.session] ?? 0, liking: persona.likes?.[goal.session] ?? 0,
        task: step.diary || step.laps || step.errand ? step.sessionMinutes ?? null : null }) };
    const result = { step, goal, chatFrom, routes: plan.stats, ...(priority ? { priority } : {}),
        ...(planned ? { plan: { step: planned.step ? Progression.label(planned.step, knowledge?.lookup) : null, followed: Boolean(onPlan), parents: (planned.parents ?? []).map(p => p.key),
            retired: (planned.retired ?? []).map(r => r.key + (r.target ? " " + r.target : "")), blocked: (planned.blocked ?? []).slice(0, 3), missing: (planned.missing ?? []).slice(0, 3).map(m => m.why),
            deferred: (planned.deferred ?? []).map(d => d.key), ...(planned.error ? { error: planned.error } : {}) } } : {}),
        // For the panel: objective and errand, loadout, food against its targets, recovery and cooldowns (Activity.diagnostics).
        state: Activity.diagnostics({ step, chose, parents: (planned?.step?.parents ?? []).map(k => knowledge?.lookup?.(k)?.name ?? String(k).replace(/^ambition\//, "")), inventory: inv, wielded, foodWant: step.foodWant ?? Fighting.foodWanted(persona, step), life: life ?? {}, now }),
        ...(progress ? { progress } : {}), chosen: kept ?? { activity: chose.activity, key: chose.key ?? null, ...(chose.methodKey ? { method: chose.methodKey } : {}), at: now, minutes: commitMinutes },
        chose: { activity: chose.activity, why: chose.why, ...(chose.key ? { key: chose.key, alternatives: chose.alternatives, ambition: chose.ambition, left: chose.left } : {}), ...(chose.excluded?.length ? { excluded: chose.excluded } : {}) }, account: mode + "/" + build + (account.change ? " (" + account.change.why + ")" : "") + (account.modeConfirmed === false ? " (unconfirmed: " + account.modeWhy + ")" : ""), bank: poss.bankSource, coins: poss.coins.carried };
    if (!params.act) return { ...result, acted: false };
    Life.runOn(sdk);
    // How long it took to decide and to act, so pacing can be checked from the log (decide is planning and choosing, in-process).
    const decided = Date.now(); result.ms = { decide: decided - t0 };
    if (session.acting) session.acting.step = step;
    session.tell?.({ doing: goal?.session ?? activity, step: Window.inWords(step), why: step.why ?? null, goal: goal?.milestone ?? null });
    // Say what it decided before it acts, so an operator watching a long walk knows where it is going (audit finding 4).
    const goingTo = step.area ?? step.at ?? step.tile ?? null;
    ctx.log?.(JSON.stringify({ deciding: { do: step.do, what: step.target ?? step.questName ?? step.item ?? step.skill ?? null, to: goingTo ? goingTo.x + "," + goingTo.y + "," + (goingTo.z ?? 0) : null,
        why: String(step.why ?? "").slice(0, 80) || null, goal: goal?.milestone ?? null, chose: chose.activity, because: (chose.why ?? []).slice(0, 3),
        for: step.questName ?? (chose.key ? (knowledge?.lookup?.(chose.key)?.name ?? chose.key.replace(/^[^/]+\//, "")) : null), preparing: step.preparing ?? null, plan: planned?.step ? Progression.label(planned.step, knowledge?.lookup) : null } }));
    // Auto Retaliate on for a fight, the combat tab's button (sdk.client.write.setAutoRetaliate), as most players keep it (owner, 2026-12-20: "can
    // we just make the bots turn it on in combat?"). Off, a bite of food ends its attack and a monster that hits it is not hit back.
    const retaliateOn = () => { try { if (sdk.client.read.autoRetaliate?.(sdk.client.read.self()) === false) sdk.client.write.setAutoRetaliate(true); } catch { } };
    // Awareness (the owner's rule): while it does anything but fight, it watches what the client shows each tick: an NPC in view that
    // targets it and offers Attack. Clearly stronger and healthy, it fights back (auto-retaliate does the hitting); otherwise it stops
    // what it is doing (no new clicks: the step ends) and walks away, and the place is remembered (Places: avoided, longer each time).
    // Low after a fight or a flight, with nothing attacking it: eat what it carries before the next errand, as a player tops up between
    // trips (seen live: Hazel walked to the Taverley cauldron at 2 of 12 hitpoints with twelve shrimps in her bag). Under half,
    // up to three quarters. A fighter (about to fight, or banking, fleeing or preparing for one) eats until it is full before it goes
    // back in (the owner, 2026-12-20; Food.eatMore): a fight step eats in its own loop only once it is hurt again.
    const fighter = Food.plannedCombat(step) || activity === "combat" || activity === "slayer" || step.forMethod === "combat" || /^food for/.test(String(step.preparing ?? ""));
    const eatNow = () => Food.eatMore({ hp: sdk.client.read.getPlayer?.()?.hitpoints ?? maxHp, max: maxHp, carried: bagItems(sdk).filter(edible).map(it => it.name), fighter, attacked });
    if (fighter ? eatNow() : !attacked && step.do !== "fight" && (me.hitpoints ?? maxHp) < 0.5 * maxHp) {
        const ate = [];
        for (let i = 0; i < 14 && eatNow(); i++) {
            try { await actions.eatFood(Fighting.FOOD); } catch { break; }
            ate.push(sdk.client.read.getPlayer?.()?.hitpoints ?? null);
            await sdk.client.actions.waitForTicks(3);
        }
        if (ate.length) result.toppedUp = ate;
    }
    // Healing can consume the last required portion. Replan before leaving, never mid-defence.
    if (Food.plannedCombat(step) && !attacked) {
        const short = Food.shortAfterHealing(step, { here: sdk.client.read.location(sdk.client.read.self()), have: bagItems(sdk).filter(edible).length, free: 28 - bagItems(sdk).length, want: Fighting.foodWanted(persona, step), copied: Questing.ownBattle(step) || (sdk.client.read.location(sdk.client.read.self())?.x ?? 0) >= Questing.INSTANCE_X, stranded: Life.strandedNow(life, now, here), below: World.offSurface(here) });
        if (short) return { ...result, restock: short };
    }
    // Quest Helper, one quest a step at most and each every half hour (Questing.helperDue): what that quest needs goes in its notes.
    // A new session's first ask can be refused ("Select a quest before evaluating": the server closes the old session while the
    // select and the evaluate race), so it asks once more.
    try {
        const qhCache = life?.questHelper ?? {};
        const playing = activity === "questing" && Boolean(chose?.helperQuest);
        const catalog = sdk.client.read.getQuestHelper?.()?.catalog?.quests ?? [];
        // No quest list yet (a new session): any stale quest it follows, else Cook's Assistant; the first ask brings the list too.
        const stale = k => !qhCache[k] || Date.now() - (qhCache[k].at ?? 0) > Questing.HELPER_TTL;
        const key = catalog.length ? Questing.helperDue(catalog, qhCache, Date.now(), membersWorld(), playing) : playing ? null : Object.keys(qhCache).find(stale) ?? (stale("cooks_assistant") ? "cooks_assistant" : null);
        // Not every bot at once (seen live: fifty asked as the server came up and every one timed out): a step in four asks.
        if (key && typeof actions.questHelper === "function" && Math.random() < 0.25) {
            let r = await actions.questHelper(key, { timeoutTicks: 30 });
            if (!r?.success && /select a quest/i.test(String(r?.message ?? ""))) r = await actions.questHelper(key, { timeoutTicks: 30 });
            Town.noteGuide(r);
            result.questHelper = { ...qhCache, [key]: r?.success ? Questing.helperEntry(r.result, Date.now()) : { at: Date.now() - Questing.HELPER_TTL + (3 + Math.random() * 5) * 60000, done: false, items: [], failed: String(r?.message ?? "no reply").slice(0, 60) } }; // a failure is asked again in 3 to 8 minutes
        }
    } catch { }
    // Over when the step ends, or when it throws (the caller's `over`, set in its finally): the watchdog and the tracker below poll every
    // tick until then (seen live: steps that threw left both running to the session's end, piling up until ticks ran late).
    let stepDone = false;
    const stepOver = () => stepDone || session.over?.done === true;
    // The monster a cast step aims at: it fights back, as a cast-at monster does, and that is no reason to leave (the watchdog below).
    const casting = { target: null, dash: false };
    const sessionEnd0 = Date.now() + Math.max(0.5, (session?.left ?? Infinity) - 0.25) * 60000;
    const myLevel = Fighting.combatLevel(lvAll);
    // The wiki's word on whether a monster attacks on sight (sdk.data.db.monsters, by its id, else its name); unknown: not aggressive.
    let loomTicks = 0;
    const aggressiveNpc = n => { try { return world.monsters({ npc: n.id ?? n.name }).some(m => m.aggressive); } catch { return false; } };
    const atItsBank = () => { try { return Danger.atCounter(sdk.client.read.location(sdk.client.read.self()), result.bankAt); } catch { return false; } };
    // The most it hits for, at its level, by the same facts; null when unknown.
    const hitOf = n => { try { const rows = world.monsters({ npc: n.id ?? n.name }).filter(m => m.combatLevel === n.combatLevel && Number.isFinite(m.maxHit)); return rows.length ? Math.max(...rows.map(m => m.maxHit)) : null; } catch { return null; } };
    const withHit = n => n ? { ...n, maxHit: hitOf(n) } : n;
    const praying = {};
    danger.stand = Questing.standsFor(step, life?.questLog?.[step.quest]);
    const watchdog = (async () => {
        if (step.do === "fight" || step.do === "flee") return;
        while (!stepOver() && Date.now() < sessionEnd0) {
            await sdk.client.actions.waitForTicks(1);
            if (stepOver()) return;
            const me = sdk.client.read.getPlayer?.() ?? {}, atBank = atItsBank();
            const npcs = sdk.client.read.getNearbyNpcs?.({ radius: 10 }) ?? [];
            const attacker = withHit(Danger.threats({ npcs, me })[0]);
            // Outrun on a long walk: what it was leaving is far behind, so the clicks at the walk's end are made.
            if (danger.flee && Danger.leftBehind(danger.fleeAt, me.x == null ? null : me, attacker ? [attacker] : [])) danger.flee = null;
            if (/^qh-/.test(step.do ?? "")) { try { await Questing.prayThrough({ sdk, actions: ctx.actions, step, attacker, state: praying, shield: Fighting.formPrayer({ sdk, step }) ?? Questing.shieldFrom({ attackers: Fighting.nextToStrike({ sdk, step, attackers: Danger.threats({ npcs: sdk.client.read.getNearbyNpcs?.({ radius: 15 }) ?? [], me }) }), monsters: q => world.monsters(q), prayer: sdk.client.read.getSkill?.("prayer")?.baseLevel ?? 1 }) }); } catch { } }
            if (Sneaking.jailed(me)) { danger.flee = null; continue; }
            if (danger.flee) continue;
            if (danger.stand && (me.hitpoints ?? maxHp) / maxHp >= 0.5) continue; // Questing.standsFor
            if (Questing.midTalk({ sdk, step, hp: (me.hitpoints ?? maxHp) / maxHp }) || Questing.diesHere(step)) continue;
            // Nothing on it yet: an aggressive monster it sees coming that it would not fight is left before it attacks (Danger.looming;
            // owner 2026-12-21: "they can see their screens"), every other tick.
            if (!attacker && ++loomTicks % 2 === 0 && !casting.dash) {
                const food = bagItems(sdk).filter(i => Fighting.FOOD.test(i.name)).length;
                const seen = Danger.looming({ npcs, me, level: myLevel, hp: (me.hitpoints ?? maxHp) / maxHp, rules: policy, persona, doing: Questing.watchedAs(step), food, atBank, hitOf, own: n => Questing.ownFight(step, n), aggressive: aggressiveNpc });
                if (seen && seen.index !== casting.target) {
                    try { const l = sdk.client.read.location(sdk.client.read.self()); danger.fleeAt = { x: l.x, y: l.y, z: l.z ?? 0 }; } catch { }
                    danger.lastAttacker = { name: seen.name ?? null, level: seen.combatLevel ?? null, at: danger.fleeAt ?? null };
                    danger.flee = { ...seen, seen: true }; continue;
                }
            }
            if (!attacker || attacker.index === casting.target) continue;
            if (attacker.index === danger.truce) continue; // it talks to them (Questing.holdFire)
            danger.lastAttacker = { name: attacker.name ?? null, level: attacker.combatLevel ?? null, at: Number.isFinite(attacker.x) ? { x: attacker.x, y: attacker.y, z: attacker.z ?? 0 } : null };
            // Attacked while busy: below half its hitpoints it eats, as a player does between clicks (a fight eats in its own loop).
            const food = bagItems(sdk).filter(i => Fighting.FOOD.test(i.name)).length;
            if (food && (me.hitpoints ?? maxHp) / maxHp < 0.5) { try { await actions.eatFood(Fighting.FOOD); } catch { } }
            const r = Danger.respond({ attacker, level: myLevel, hitpoints: sdk.client.read.getPlayer?.()?.hitpoints ?? null, hp: (sdk.client.read.getPlayer?.()?.hitpoints ?? me.hitpoints ?? maxHp) / maxHp, rules: policy, persona, doing: Questing.watchedAs(step), food, atBank, own: danger.nextIsFight === attacker.name || Questing.ownFight(step, attacker), shut: Danger.inCopy(me) });
            // Where it was attacked, kept now: the step may walk on (to the Grand Exchange, say) before it leaves, and the danger is
            // remembered where it was met, not where the step ended (seen live: Mid 7 remembered a big wolf at the GE and refused it).
            if (r === "flee" && !casting.dash) { try { const l = sdk.client.read.location(sdk.client.read.self()); danger.fleeAt = { x: l.x, y: l.y, z: l.z ?? 0 }; } catch { } danger.flee = attacker; continue; }
            if (r === "fight" && !danger.fought.includes(attacker.index)) { danger.fought.push(attacker.index); retaliateOn(); }
        }
    })();
    watchdog.catch(() => {});
    // Where it last stood alive: TSPS respawns a dead player in Lumbridge at once, so the tile before the LAST jump of more than 30
    // tiles in a tick is where its gravestone lies. Not the first: a ladder down to a dungeon is a jump too (seen live: a bot
    // died in Taverley Dungeon and went back to the ground above the ladder). Only a death message makes it a grave. Best of all, the
    // tile where its hitpoints first read 0 (TSPS plays the death animation four ticks before the respawn): a death near Lumbridge is
    // no 30-tile jump (seen live: a bot died at the Lumbridge oaks, 20 tiles away, and looked for its grave at the respawn).
    let lastAlive = null, beforeJump = null, fell = null, fellOn = null, settled = false;
    const stepSince = lastSerial(sdk);
    const tracker = (async () => {
        while (!settled && session.over?.done !== true && Date.now() < sessionEnd0) {
            const me = sdk.client.read.getPlayer?.() ?? {};
            if (me.x != null) {
                if (me.hitpoints === 0 && !fell) fellOn = onMap(sdk, { x: me.x, y: me.y, z: me.z ?? 0 }); // while the copy still stands
                if (me.hitpoints === 0 && !fell) fell = { x: me.x, y: me.y, z: me.z ?? 0 };
                if (lastAlive && Math.max(Math.abs(me.x - lastAlive.x), Math.abs(me.y - lastAlive.y)) > 30) beforeJump = lastAlive;
                lastAlive = { x: me.x, y: me.y, z: me.z ?? 0 };
            }
            await sdk.client.actions.waitForTicks(1);
        }
    })();
    tracker.catch(() => {});
    // Long walks get long enough (Activity.walkMs), measured from where the step began.
    const walkMs = to => Activity.walkMs(here, to);
    const wornAgain = await Danger.wearAgain({ sdk, actions: ctx.actions, wear: life?.wear, text: step.why });
    if (wornAgain) result.wornAgain = wornAgain;
    // A step never outlasts the character's own session (session.left minutes, less a margin to judge and save it): the step then ends
    // on its own and is judged, rather than the whole run being cut off mid-step.
    const sessionEnd = Date.now() + Math.max(0.5, (session?.left ?? Infinity) - 0.25) * 60000;
    // A walk to another floor goes through the SDK's walk, whose route planner takes stairs and ladders: the walk_to child ignores
    // the floor (SDK row 9; seen live, bud on Falador castle floor 1 sent to an egg on the ground wandered along floor 1).
    const tileBlocked = t => { try { return sdk.client.queries.tileBlocked?.(sdk.client.read.self(), { x: t.x, y: t.y, z: t.z ?? 0 }) === true; } catch { return false; } };
    // Whether the client sees room for a fire on a tile (no fire, object or bank floor); unknown counts as clear, the game answers.
    const fireClear = t => { try { return sdk.client.queries.fireTileClear?.(sdk.client.read.self(), { x: t.x, y: t.y, z: t.z ?? 0 }) !== false; } catch { return true; } };
    // `rush`: a tile it goes to whatever is there (its gravestone, where it died): the danger round it is neither avoided nor refused.
    // A walk the game's route refused for requirements answers every further walk into that region this step (Places.gatedWalks).
    const refused = Places.gatedWalks();
    const walkTile = async (tile, tolerance, ms, depth = 0, rush = null) => {
        const before = refused.known(tile);
        if (before) return before;
        const origin = sdk.client.read.location(sdk.client.read.self());
        const checked = depth === 0 && !rush && !["flee", "recover", "leave-scene"].includes(step.do);
        if (checked && Places.unsafeApproach(places, origin, tile, Date.now())) return "failed: danger on the way (recently refused approach)";
        const broke = async () => { const out = await Sneaking.breakJail({ sdk, actions, edible }); if (out) result.jail = out; return out; };
        const outcome = depth === 0 ? await Sneaking.walkFromJail({ sdk, out: broke, walk: () => walkOnce(tile, tolerance, ms, depth, rush) }) : await walkOnce(tile, tolerance, ms, depth, rush);
        if (checked && /^failed: danger (there|on the way)/.test(outcome)) {
            places = Places.note(places, Places.crossing(origin, tile), false, Date.now());
        }
        return refused.note(tile, outcome);
    };
    const walkOnce = async (tile, tolerance, ms, depth = 0, rush = null) => {
        const z = tile.z ?? 0, from = (() => { try { return sdk.client.read.location(sdk.client.read.self()).z ?? 0; } catch { return here.z ?? 0; } })();
        // A target tile the planner cannot reach (a bank booth, a counter) is walked to by a reachable tile beside it: the nearest of the
        // tiles within 4 that the planner can route to (seen live: "No route" to the booth tile itself, planned beside it).
        // Already there (within the tolerance, same floor): no walk and no route search, as a player standing at the tree just clicks it.
        const at = (() => { try { return sdk.client.read.location(sdk.client.read.self()); } catch { return null; } })();
        if (at && (at.z ?? 0) === z && Math.max(Math.abs(at.x - tile.x), Math.abs(at.y - tile.y)) <= (tolerance === 0 ? 0 : Math.max(1, tolerance))) return "ok";
        tile = await reachableNear(plan, tile, tileBlocked, tile.beside === true);
        // Not the same tile every time: a player clicks somewhere near where it is going (within the tolerance it already allows). Moved
        // after the reachable tile is found, and only onto an open tile: moved first, a counter's target could land behind it (live
        // 2026-12-18: a bot at Varrock East bank).
        if (tolerance >= 2) { const d = () => Math.floor(Math.random() * 3) - 1, moved = { ...tile, x: tile.x + d(), y: tile.y + d() }; if (!tileBlocked(moved)) tile = moved; }
        // Around what attacked it or killed it on the way before (Danger.remember: the monster, where, how strong): a walk whose route
        // passes one goes by a tile off to the side; where it died, or a monster far stronger, it does not go through at all (the step
        // fails and is judged as an unreachable one). Only when a remembered danger lies near the way: other walks plan nothing more.
        if (depth < 2 && at && (at.z ?? 0) === z && typeof plan === "function" && Math.max(Math.abs(at.x - tile.x), Math.abs(at.y - tile.y)) > 10) {
            // Not one it stands in already (it fled only so far, or works beside it): walking out of it is always allowed.
            const mine = Fighting.combatLevel(lvAll), open = d => !Danger.onRoute([at], [d]) && !(rush && Danger.onRoute([rush], [d]));
            const met = Danger.toAvoid(life?.dangers, { level: mine, persona, now: Date.now() }).filter(open);
            // And packs far above its level that the map shows, before they ever attacked it (Danger.mapped).
            const packs = mine < DEADLY_BELOW ? Danger.mapped(world.packs?.(mine)).filter(d => open(d) && !Danger.onRoute([tile], [d]) && Danger.nearWay(at, tile, [d])) : [];
            const dangers = [...met, ...packs];
            if (dangers.length && Danger.nearWay(at, tile, dangers)) {
                const tilesOf = r => (r?.legs ?? []).filter(l => l.kind === "walk").flatMap(l => l.tiles ?? []);
                const routeOf = async t => { try { return await plan(t.x, t.y, z); } catch { return null; } };
                const refuse = d => Danger.refuses(d, { level: mine, step });
                const there = Danger.onRoute([tile], met), route = there ? [] : tilesOf(await routeOf(tile));
                const hit = Danger.onRoute(route, met) ?? Danger.onRoute(route, packs);
                if (there && refuse(there)) return "failed: danger there (" + there.name + (there.died ? " killed it" : "") + " near " + there.x + "," + there.y + ")";
                if (hit) {
                    let by = null;
                    for (const t of Danger.detours(at, tile, hit)) {
                        if (tileBlocked(t)) continue;
                        const r = await routeOf(t);
                        if (r?.result === "planned" && !Danger.onRoute(tilesOf(r), hit.mapped ? dangers : met)) { by = t; break; }
                    }
                    (result.dangerDetours ??= []).push(hit.name + " at " + hit.x + "," + hit.y + (by ? ": by " + by.x + "," + by.y : refuse(hit) ? ": refused" : ": went through"));
                    if (by) { const w = await walkTile(by, 3, ms, depth + 1, rush); return w.startsWith("failed") ? w : walkTile(tile, tolerance, ms, depth + 1, rush); }
                    if (refuse(hit)) return "failed: danger on the way (" + hit.name + (hit.died ? " killed it" : "") + " near " + hit.x + "," + hit.y + ")";
                }
            }
        }
        // Nor a long way past what would kill it, known from the map and the wiki before it was ever attacked there (Danger.deadlyWay).
        if (!rush && at && (at.z ?? 0) === z && typeof plan === "function" && step.do !== "recover" && Fighting.combatLevel(lvAll) < DEADLY_BELOW
            && Danger.checksWay(at, tile, { depth, level: Fighting.combatLevel(lvAll), hunted: world.hunted })) {
            const way = await (async () => { try { return await plan(tile.x, tile.y, z); } catch { return null; } })();
            const deadly = Danger.deadlyWay((way?.legs ?? []).filter(l => l.kind === "walk").flatMap(l => l.tiles ?? []), { level: Fighting.combatLevel(lvAll), hunted: world.hunted });
            if (deadly) return "failed: danger on the way (monsters far above its level near " + deadly.x + "," + deadly.y + ")";
        }
        // A walk on this floor takes the walk_to child while the step's budget fits its 500 ticks; a longer one (across the map) takes
        // the SDK's walk with the whole budget, or the child gives up halfway (seen live: Mid 4, Tamsin, a bot at 300 s).
        // Which walk, whether by teleport, and for how long: Activity.walkChoice.
        (result.walkTargets ??= []).push(tile.x + "," + tile.y + "," + z);
        const walkDist = at ? Math.max(Math.abs(tile.x - at.x), Math.abs(tile.y - at.y)) : 0;
        // Near a bank before a long trip, it takes out what gets it there faster first: the runes of a teleport that lands near where it
        // is going (Supplies.travelKit, from the bank it remembers); the walk below then casts it. Once a step, never on the way to a bank.
        if (depth === 0 && !rush && at && walkDist >= TRAVEL_MIN_TRIP && policy.bank !== false && !result.travelKit && !inDeathsOffice(sdk)) {
            const bankAt = Banks.banksToTry({ world, here: World.surface(at), places, now: Date.now(), wilderness: policy.wilderness, radius: 25 })[0] ?? null;
            const carriedOf = n => (bagItems(sdk) ?? []).filter(i => String(i?.name ?? "").toLowerCase() === String(n).toLowerCase()).reduce((t, i) => t + (i.amount ?? i.count ?? 1), 0);
            const spellbook = (() => { try { return sdk.client.read.spellbook?.(sdk.client.read.self()) ?? "normal"; } catch { return "normal"; } })();
            const kit = travelKit({ from: at, to: tile, magic: skillLevel("magic"), spellbook, members: membersWorld(), carried: carriedOf, banked: n => poss.holds?.(n)?.banked ?? null,
                worn: sdk.client.read.getEquipment?.() ?? [], bankAt, spells: world.methods("magic") ?? [], doing: step.do, free: 28 - (bagItems(sdk) ?? []).length });
            if (kit) {
                result.travelKit = kit.why;
                // The detour to the bank is not the step's own walk: what it wrote about banks and walks is put back.
                const kept = { bankAt: result.bankAt, bank: result.bank, walk: result.walk };
                const bank = await toBank({});
                if (bank.opened) {
                    const missed = [];
                    for (const n of kit.items) if (!(await Activity.received(sdk, n, () => actions.withdrawItem(Activity.exactly(n), kit.amounts[n]))).gained) missed.push(n);
                    if (missed.length) result.travelKit += " (did not get " + missed.join(", ") + ")";
                    await sdk.client.actions.waitForTicks(1);
                    result.bankSnapshot = remember(possessions({ bankOpen: true, bank: sdk.client.read.getBankItems() }), sdk.client.queries.worldCycle?.());
                    await actions.closeBank();
                } else result.travelKit += " (the bank did not open)";
                Object.assign(result, kept);
                return walkOnce(tile, tolerance, ms, depth + 1, rush);
            }
        }
        const how = Activity.walkChoice({ at: at ?? { ...here, z: from }, to: tile, ms, leftMs: sessionEnd - Date.now(), rush: Boolean(rush), office: inDeathsOffice(sdk), runes: hasTeleportRunes(bagItems(sdk) ?? [], skillLevel("magic")) && !Questing.runesOwed(bagItems(sdk) ?? [], helperItems?.all) });
        return sendWalk({ run, actions, through: throughQuestion, note: line => (result.ms.children ??= []).push(line) }, { tile, tolerance, ms, how, pays: /^qh-/.test(step.do) || step.fare > 0 });
    };
    // A walk to a work area (a gathering site, a fight's monsters) that failed because there is no way there (not a slow walk): its block
    // is noted cut off, so the next site is chosen elsewhere (Gathering.placeFor, monsterArea). The route is the one the walk just asked for, remembered, so this costs no new search.
    // The walk's own answer names the requirement ("The way to ... needs: Grapple Broken Raft (...)"): gated at once. Asking the planner
    // again could come back as the search budget spent (seen live: Mid 2 tried four desert blocks past the same raft, each
    // only "cut", never gated).
    // Only an item on the way (the Shantay pass): not gated; it buys the item and comes back (Places.itemNeeds, life.travelItems).
    const routeFailed = async (area, walk) => {
        const onlyItems = Places.itemNeeds(/needs: (.*)$/.exec(String(walk ?? ""))?.[1]);
        // A boat fare it can pay: the place stays, and the next step fetches the coins (life.fares).
        result.fareAsked = Life.fareAsked(walk, area, { carried: coinsHeld(sdk), banked: poss.coins.banked });
        if (result.fareAsked) { result.cutOff = "needs its fare: " + result.fareAsked.amount + " coins"; return; }
        const needsOnWay = onlyItems ? null : Places.walkNeeds(places, walk, area, now);
        // Its block is noted tried (out for a while, not gated): if it cannot buy the item it works elsewhere meanwhile.
        if (onlyItems) { result.travelItems = onlyItems; result.cutOff = "needs items: " + onlyItems.map(i => i.name).join(", "); places = Places.note(places, Places.cutKey(area.x, area.y), false, now); }
        else if (needsOnWay) { places = needsOnWay.places; result.cutOff = "needs-requirements"; result.gated = needsOnWay.needs; }
        else if (/^failed: (danger|leaving)/.test(String(walk ?? ""))) result.cutOff = "unsafe approach";
        else if (/^failed/.test(String(walk ?? "")) && typeof plan === "function") {
            const r = await plan(area.x, area.y, area.z ?? 0, REACH).catch(() => null);
            if (r && r.result !== "planned" && r.reason !== "search-limit") {
                places = Places.note(places, Places.cutKey(area.x, area.y), false, now); result.cutOff = r.result;
                // Past a requirement it does not meet: every site beyond it is out, not only this block (Places.gate).
                const gatedText = r.result === "needs-requirements" ? (r.needs ?? []).map(n => n.menu + " (" + (n.unmet ?? []).join(", ") + ")").join("; ") : "";
                const items = gatedText ? Places.itemNeeds(gatedText) : null;
                if (items) { result.travelItems = items; result.cutOff = "needs items: " + items.map(i => i.name).join(", "); places = Places.note(places, Places.cutKey(area.x, area.y), false, now); }
                else if (r.result === "needs-requirements") { places = Places.gate(places, area.x, area.y, now); result.gated = gatedText; }
            }
        }
    };
    // A door or gate that asks a question on the way (Femi at the Gnome Stronghold gate, seen live): walk_to's walk closes the
    // question and fails. Once more with the SDK's walk told to stop there (stopOnQuestion; an SDK without it ignores the option and
    // this ends as before): answer as a player does and watch the scene it starts, click the door it stopped at, and walk on.
    // Null when nothing asked, so the caller keeps its own failure.
    const throughQuestion = async (tile, tolerance, ms) => {
        const opts = { z: tile.z ?? 0, run: true, stopOnQuestion: true, timeoutTicks: Activity.walkBudget(ms, sessionEnd - Date.now()).ticks };
        return Questing.throughQuestion({ sdk, actions, tile, tolerance, opts, watch: watchScene, result, prefer: step?.prefer });
    };
    // Gathering as a player does, one click at a time (the SDK's gather returns when the rock or tree is spent), checking between clicks
    // whether it must leave (Danger); the GatherScript child could not be stopped mid-trip.
    // A members world gives 8 exchange slots, a free one 3 (Exchange.SLOTS): what the world list shows a player.
    // Bird's nests that fell while it chopped (Gathering.nests): picked up, a log dropped for one when the bag is full.
    const takeNests = async (products = []) => {
        const here2 = (() => { try { return sdk.client.read.location(sdk.client.read.self()); } catch { return null; } })();
        const { take, drop } = Gathering.nests(sdk.client.read.getGroundItems?.({ radius: 5 }) ?? [], bagItems(sdk), products, here2);
        if (!take.length) return 0;
        if (drop) { try { await actions.dropItem(Activity.exactly(drop), 1); await sdk.client.actions.waitForTicks(1); } catch { /* the pickup says */ } }
        let took = 0;
        for (const nest of take) {
            if (bagItems(sdk).length >= 28) break;
            try { const r = await actions.pickupItem(nest, { timeoutTicks: 15 }); if (r?.success) took += 1; } catch { /* gone, or another's */ }
        }
        result.nests = (result.nests ?? 0) + took;
        return took;
    };
    const gatherLoop = async ({ target, option, npc = false, tool = null, area = null, ms = 600000, watch = null, products = [] }) => {
        const end = Date.now() + Math.min(ms, sessionEnd - Date.now()), re = new RegExp("^" + target + "$", "i");
        const patience = Gathering.patience(step);
        let fails = 0, got = 0, seen = null, beside = false, missed = null; // missed: why the last click gave nothing, for the log
        // A stall's owner or a guard that can see it (Gathering.watcherOf, read.skillMethods at.watch): it waits beside the stall until
        // nobody looks, as a thief does, instead of stealing in view and being attacked (live probes 2026-12-19).
        // A guard two tiles past the game's radius may walk into it before the theft lands (Gathering.watcherOf's margin).
        const GUARD_MARGIN = 2;
        const watcher = (margin, spot = null) => {
            const at = spot ?? (() => { try { return sdk.client.read.location(sdk.client.read.self()); } catch { return null; } })();
            if (!at) return null;
            const clear = (from, to) => { try { return sdk.client.queries.projectileClear(sdk.client.read.self(), from, to) !== false; } catch { return true; } };
            return Gathering.watcherOf(watch, sdk.client.read.getNearbyNpcs?.({ radius: (watch.radius ?? 5) + GUARD_MARGIN + 1 }) ?? [], { ...at, index: sdk.client.read.getPlayer?.()?.index }, clear, margin);
        };
        while (Date.now() < end && bagItems(sdk).length < 28 && !danger.flee && fails < patience) {
            if (watch) {
                if (area && !beside) { await walkTile(area, 1, 60000); beside = true; }
                // Watched where it stands: round to a side of the stall nobody sees, looked for again at every wait.
                const round = async () => {
                    if (npc || !watcher(0)) return;
                    const side = Gathering.quietSide({ stall: Gathering.usableTarget(sdk, re, option, npc, tool), me: sdk.client.read.location(sdk.client.read.self()), watcherAt: t => watcher(0, t), blocked: tileBlocked });
                    if (side) await actions.walkTo(side.x, side.y, 0, { z: side.z, timeoutTicks: 8 }).catch(() => null);
                };
                const w = await Gathering.untilUnseen({ watcher, wait: async n => { await sdk.client.actions.waitForTicks(n); await round(); }, stop: () => Boolean(danger.flee), margin: GUARD_MARGIN });
                if (w) { seen = w.name; break; }
            }
            const selected = Gathering.usableTarget(sdk, re, option, npc, tool);
            const r = selected ? await actions.gather(selected, Gathering.labelOf(selected, option) ?? option, { npc })
                : { success: false, reason: "not_found" };
            if (!npc) await takeNests(products);
            if (r?.success) { fails = 0; got += 1; continue; }
            fails += 1; missed = r?.reason ?? r?.message ?? null;
            if (r?.reason === "fleeing") break;
            if (area && fails === 1 && (r?.reason === "not_found" || r?.reason === "cant_reach")) {
                const w = await walkTile(area, 2, 60000);
                if (w !== "ok") break;
            }
            // A stall, rock or tree it emptied comes back: wait for it as a player does (live probe 2026-12-19: Keldagrim's Bakery stall,
            // back in 16 ticks, missed 5 times within a few ticks of the theft and was then avoided). Five misses cover 20 ticks.
            await sdk.client.actions.waitForTicks(4);
        }
        // One that fell as the bag filled is still there: a log is dropped for it.
        if (!npc && !danger.flee) await takeNests(products);
        return danger.flee ? "left: " + (danger.flee.name ?? "attacked") : got ? "ok" : seen ? "watched: " + seen : "nothing: " + fails + " misses" + (missed ? " (" + String(missed).slice(0, 40) + ")" : "");
    };
    const run = async (id, args, ms) => { const t = Date.now(); try { await ctx.runScript(id, args, { forMs: Math.max(5000, Math.min(ms, sessionEnd - Date.now())) }); return "ok"; } catch (error) { return id === "walk_to" ? Places.walkFailure(error?.message ?? error) : "failed: " + String(error?.message ?? error).slice(0, 100); } finally { (result.ms.children ??= []).push(id + " " + (Date.now() - t)); } };
    // Reach a thing it could not use from where it stands (a fence, a wall, a closed door between): walk to it with the SDK's walk, whose
    // route planner opens the gates and doors on the way (Doors.PlayerSdk.js), as a player clicks the ground beside it; then the caller
    // clicks it again. Never a guessed "nearest gate". `target` is what the client shows (an NPC or loc entry, with its tile).
    // A cutscene or scripted scene (Romeo & Juliet: Juliet drinking the potion, then the crypt; seen 2026-12-18): the scene moves on only as
    // its lines are continued and pauses up to 16 ticks between them, NPC options hidden. A player watches: no walks or clicks, only
    // Continue, until no line has come for `quiet` ticks. Benvolio walked off in a pause and stood in the crypt with no line to continue.
    // `most` bounds the wait for a scene to begin; one that is talking is read to its end, as a player does (A Ruff Situation's
    // first cutscene is longer than 40 lines: cut off, the next click began it again, for good, seen live). 900 ticks is a guard.
    // The game said the bag is full: the scene is over, and watching on only replays it (seen live: A Ruff Situation stage 40,
    // "You don't have room to take the stray puppy right now", then 900 ticks of an empty statement). The next cycle makes room.
    // What Quest Helper would have seen of this step's talk (Questing.listener); set by a Quest Helper step, below.
    let ear = null;
    const watchScene = (most = 40, quiet = 18, prefer = [], heard = null, tries = 0) => {
        const since = lastSerial(sdk);
        if (Questing.tellsPortions(step.why)) result.recipe = step.why;
        return Questing.readScene({ sdk, actions, result, most, quiet, prefer, quiz: step.quiz ?? [], unless: step.unless ?? [], heard, tries, ear, full: () => noRoom(sdk, since), text: step.why ?? "",
            struck: () => { const me = sdk.client.read.getPlayer?.() ?? {}; return Danger.inCopy(me) && Danger.threats({ npcs: sdk.client.read.getNearbyNpcs?.({ radius: 10 }) ?? [], me }).length > 0; } });
    };
    const approach = async target => {
        if (!target) return false;
        const start = sdk.client.read.location(sdk.client.read.self());
        if ((start.z ?? 0) === (target.z ?? 0) && Math.max(Math.abs(start.x - target.x), Math.abs(start.y - target.y)) <= 1) return false;
        const up = () => Questing.walkUp(near => actions.walkTo(target.x, target.y, near, { z: target.z ?? here.z ?? 0, run: true, timeoutTicks: 40 }));
        let w = await up();
        if (w?.success === false && (await Questing.wornWay({ sdk, actions, walk: walkTile, message: w.message }) || await Questing.ownWay({ sdk, actions, questName: step.questName, message: w.message }))) { result.through = "its quest's own way"; w = await up(); }
        result.approach = (target.name ?? "it") + "@" + target.x + "," + target.y + ": " + String(w?.message ?? (w?.success ? "walked" : "not walked")).slice(0, 50);
        return Boolean(w?.success);
    };
    const triedDoors = new Set(), triedObstacles = new Set();
    // A door or an obstacle may ask something first: answered with the step's own words.
    const answer = async () => { result.lines = await watchScene(40, 4, step.prefer ?? []); };
    const across = (target, back = false) => pastObstacle({ sdk, actions, target, tried: triedObstacles, result, talkOn: answer, back, keep: step?.keep });
    const openBarrier = target => tryBarrier({ sdk, actions, target, triedDoors, places, result, talkOn: answer, maze: /No route/.test(result.approach ?? ""),
        failed: key => { places = Places.note(places, key, false, Date.now()); } });
    const { cantReach } = Questing;
    const throughDoors = async (click, redo, target, { timeoutToo = false } = {}) => {
        if (!target || !(cantReach(click) || (timeoutToo && click?.reason === "timeout"))) return click;
        const since = lastSerial(sdk);
        return Questing.wayTo({ click, redo, near: Places.closeBy(sdk.client.read.location(sdk.client.read.self()), target), otherSide: () => otherSide({ sdk, actions, plan, target, result }), approach: () => approach(target), overCounter: () => Questing.overCounter({ sdk, actions, plan, target, result }),
            openBarrier: () => openBarrier(target), across: async () => await overRocks({ sdk, actions, target, result }) || across(target), denied: () => Places.guildDenial(sdk.client.read.getChat?.({ limit: 10 }) ?? [], since) > 0 });
    };
    // Walk to the nearest usable bank and open it; the bank is remembered as working or not (Places), so a bank that fails is not
    // tried again straight away.
    // `deposit`: it only puts items away, so a deposit box serves too (the SDK's openBank opens the nearest thing offering Bank, then
    // a box). A box shows no bank, so what it opened says whether the bank was seen (`box`).
    const toBank = async ({ deposit = false, tries = 0 } = {}) => {
        let missed = [];
        const { found: bank, climbed } = await Questing.fromBelow({ sdk, actions, find: async at => { missed = []; return await nearestBank(world, plan, at, { places, now, wilderness: policy.wilderness, coins: poss.coins.carried, kinds: deposit ? ["bank", "deposit"] : ["bank"], missed }); } });
        if (climbed) result.climbed = climbed;
        for (const k of missed) places = Places.note(places, k, false, now);
        result.bankAt = bank;
        // None found among those searched, with more left to search: not stranded, the next step goes on down the list.
        if (!bank) { result.bank = missed.more ? "no bank found yet (" + missed.more + " more to look at)" : "no bank known nearby"; result.from = { x: here.x, y: here.y }; result.stranded = !missed.more || Life.bankMissed(Life.bankMissAfter(life?.bankMiss, result)); return { opened: false }; }
        result.walk = await walkTile({ x: bank.x, y: bank.y, z: bank.z, beside: bank.loc === true }, bank.loc ? 1 : 3, walkMs(bank));
        if (Questing.shutIn(sdk.client.read.location(sdk.client.read.self()), result.walk, step.questName)) { result.bank = "shut in: " + result.walk; result.stranded = true; return { opened: false }; }
        if (/^failed: No route from/.test(String(result.walk))) { result.from = { x: here.x, y: here.y }; if (Life.bankMissed(Life.bankMissAfter(life?.bankMiss, result))) { result.bank = "shut in: " + result.walk; result.stranded = true; return { opened: false }; } }
        // What it was leaving on the way here (a bank is where it would run to): the counter's own rule decides again.
        if (danger.flee && atItsBank()) {
            const hp = (sdk.client.read.getPlayer?.()?.hitpoints ?? maxHp) / maxHp;
            if (Danger.respond({ attacker: danger.flee, level: myLevel, hp, rules: policy, persona, doing: step.do, atBank: true }) === "ignore") danger.flee = null;
        }
        const opened = sdk.client.read.isBankOpen() ? { success: true } : result.walk !== "ok" ? { success: false, message: result.walk } : await actions.openBank(deposit ? { depositBox: true } : {});
        if (opened?.success) result.bankOpened = true;
        if (!opened?.success) result.bank = "could not open: " + (opened?.message ?? "no bank");
        // A bank behind something it lacks (the Cooks' Guild's booth from outside, "I can't reach that!"; the Crafting Guild's chest at
        // crafting 40; a members' bank) will not open next time either: out for long at once, not retried every half hour (live
        // 2026-12-20: a bot, Fresh 2, LpAlkh 5496 and a bot at the Cooks' Guild booth, 31 failed bank steps in one run).
        // Any other bank it can get to serves (owner, 2026-12-20): a hard requirement (a level, a quest, membership) puts this one out at
        // once; "I can't reach that!" may be only the wrong side of the counter, so out for long only the second time in a row.
        const why = opened?.success ? null : Refusal.classify(opened?.message).kind;
        places = Places.note(places, bank.k, Boolean(opened?.success), now);
        if (["skill", "quest", "members"].includes(why) || (why === "reach" && Places.streak(places, bank.k) >= 2)) places = Places.never(places, bank.k, now);
        if (!opened?.success && !danger.flee && Banks.tryAnother({ message: opened?.message, tries }) && !sdk.client.read.isBankOpen()) {
            result.firstBankFailure ??= result.bank;
            delete result.bank;
            return toBank({ deposit, tries: tries + 1 });
        }
        return { opened: Boolean(opened?.success), bank, box: opened?.kind === "deposit_box" };
    };
    // At a bank for any reason: the coins over its float go in (Supplies.cashToBank), but for those of a purchase it is making room for
    // (`cashKeep`), and unless the step takes coins out.
    const bankCash = async () => {
        const extra = cashToBank({ carried: coinsHeld(sdk), need: Math.max(step.cashKeep ?? 0, Questing.purseFor(step)), persona });
        if (extra <= 0) return;
        const put = await actions.depositItem(/^coins$/i, extra);
        if (put?.success !== false) result.cashBanked = extra;
    };
    // A diary task's phase: the diary tab's count before and after it says whether the game counted it.
    const diaryTask = step.diary ? Objectives.DIARY_TASKS.find(r => r.key === step.diary) : null;
    const diaryNow = () => { try { return Objectives.diaryCount(sdk.client.queries.diaryStates?.({ tier: diaryTask.tier }), diaryTask); } catch { return null; } };
    const diaryBefore = diaryTask ? diaryNow() : null;
    // What a Do module needs of this step; what changes while it plays is read and set through here.
    const during = {
        actions, sdk, result, policy, persona, life, membersWorld, step, world, buyGuide, danger, walkMs, walkTile, now, economy, poss, here,
        ctx, plan, bankCash, toBank, tileBlocked, lvAll, gatherLoop, routeFailed, inv, edible, maxHp, answer, chatFrom, stepSince, session,
        throughDoors, watchScene, helperItems, invRules, openBarrier, refused, triedDoors, across, triedObstacles, questDone, approach,
        helperNeeds, guidePrice, goal, chose, retaliateOn, attacked, sessionEnd0, casting, myLevel, sessionEnd, run, fireClear, rawBefore,
        get places() { return places; }, set places(v) { places = v; },
        get ear() { return ear; }, set ear(v) { ear = v; },
    };
    if (step.do === "fetch") {
        await fetchSpawn({ sdk, actions, step, result, walk: () => walkTile(step.tile, 1, walkMs(step.tile)), blocked: tileBlocked });
        // A spawn found empty is remembered for a while (it may respawn, or the world may change), so the next step tries elsewhere.
        places = Places.note(places, Places.key("spawn", step.tile.x, step.tile.y), result.got, now);
    } else if (step.do === "buy" && step.via === "ge" && step.implemented) await DoTrade.doExchangeBuy(during); else if (step.do === "ge-sell") await DoTrade.doExchangeSell(during); else if (step.do === "haul-done") {
        // The batch decided without a sale (kept for a skill or a quest, or stored): nothing to click; the life note ends the haul.
        result.haulDone = step.outcome;
    } else if (step.do === "buy" && step.via === "shop") await DoTrade.doShopBuy(during); else if (step.do === "sell") await DoTrade.doShopSell(during); else if (step.do === "bank") await DoTrade.doBank(during); else if (step.do === "flee") await DoSafety.doFlee(during); else if (step.do === "watch") {
        result.watched = await watchScene(60, 20, step.prefer);
        const l = (() => { try { return sdk.client.read.location(sdk.client.read.self()); } catch { return null; } })();
        result.sceneOver = Boolean(l && l.x < Questing.INSTANCE_X);
        if (step.questName) result.questDone = questDone(step.questName);
    } else if (step.do === "leave-scene") {
        // The way out a player clicks (Exit, Leave): out when it stands back in the world.
        const clicked = await Questing.takeExit({ sdk, actions, exit: step.exit });
        for (let t = 0; t < 10 && sdk.client.read.getDialog?.(); t++) { const d = sdk.client.read.getDialog(); if (d.options?.length) sdk.client.write.clickDialog(Math.max(0, Questing.chooseOption(d.options.map(o => o.text ?? o), ["yes", "leave", "exit"]))); else sdk.client.write.continueDialog(); await sdk.client.actions.waitForTicks(1); }
        await sdk.client.actions.waitForTicks(2);
        const l = (() => { try { return sdk.client.read.location(sdk.client.read.self()); } catch { return null; } })();
        result.sceneOver = Questing.leftScene(step, { here: l, locs: sdk.client.read.getNearbyLocs?.({ radius: 30 }) ?? [], clicked });
        if (!result.sceneOver) result.left = String(clicked?.message ?? "still in the instance").slice(0, 80);
        if (!result.sceneOver && step.sealed) places = Places.note(places, Places.key("exit", step.exit.x, step.exit.y), false, Date.now());
        if (step.over) places = Places.note(places, Places.key("exit", step.exit.x, step.exit.y), false, Date.now()); // once each, over or not
    } else if (step.do === "recover" && step.from === "death") {
        result.left = await leaveDeathsOffice(sdk, actions);
        result.grave = step.grave;
    } else if (step.do === "recover") await DoSafety.doRecover(during); else if (step.do === "leave") {
        // Out of a teleport-only mine by its portal, judged by where it then stands (Gathering.leaveFirst).
        const from = sdk.client.read.getPlayer(), portal = sdk.client.read.findNearbyLoc?.(/^portal$/i, { radius: 32 });
        if (portal) { await actions.interactLoc(portal, "Use", { timeoutTicks: 40 }); await sdk.client.actions.waitForTicks(4); }
        const p = sdk.client.read.getPlayer();
        result.left = !portal ? "no portal in view" : Math.max(Math.abs(p.x - from.x), Math.abs(p.y - from.y)) > 15 ? "out at " + p.x + "," + p.y : "still inside";
    } else if (step.do === "gather") await DoGather.doGather(during); else if (step.do === "qh-disarm") {
        const bank = await toBank();
        if (bank.opened) {
            const worn = () => (sdk.client.read.getEquipment?.() ?? []).filter(i => i?.id > 0).length;
            if (worn()) { sdk.client.write.bankDepositEquipment(); await sdk.client.actions.waitForTicks(2); }
            for (const name of step.items) await actions.depositItem(Activity.exactly(name), -1);
            await sdk.client.actions.waitForTicks(1);
            result.disarmed = worn() === 0 && !bagItems(sdk).some(i => step.items.includes(i.name));
            await actions.closeBank();
        }
    } else if (/^qh-/.test(step.do ?? "")) await DoQuest.doQuest(during); else if (["milk", "pick", "mill", "flour", "talk", "shear", "spin", "loc"].includes(step.do)) await DoGather.doChore(during); else if (step.do === "wait") {
        await sdk.client.actions.waitForTicks(Math.min(100, step.ticks ?? 50));
        result.waited = step.ticks ?? 50;
    } else if (step.do === "home") {
        // The spellbook's Home Teleport (a client click); the cast takes about 16 seconds and is interrupted by combat.
        const from = sdk.client.read.getPlayer?.() ?? here, since = lastSerial(sdk);
        try { sdk.client.write.spellOnTarget?.(step.spell ?? "Lumbridge Home Teleport"); } catch (error) { result.home = String(error?.message ?? error).slice(0, 80); }
        for (let t = 0; t < 40 && !result.home; t++) {
            await sdk.client.actions.waitForTicks(1);
            const p = sdk.client.read.getPlayer?.() ?? {};
            if (Math.max(Math.abs(p.x - from.x), Math.abs(p.y - from.y)) > 30) result.home = "teleported";
        }
        if (!result.home) result.home = World.gameSays(sdk, 5).filter(m => (m.serial ?? 0) > since).map(m => m.text).join(" / ").slice(0, 80) || "did not teleport";
    } else if (step.do === "open-pouches") {
        result.pouches = await openPouchesNow(sdk, true);
    } else if (step.do === "rub") await DoMake.doRub(during); else if (step.do === "slayer-assign") await DoFight.doSlayerAssign(during); else if (step.do === "equip") {
        const re = new RegExp("^" + String(step.item).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$", "i");
        const done = await actions.equipItem(re);
        // Worn in any slot (an amulet for a quest too), not only the weapon's (seen live: the Ghostspeak amulet).
        result.equipped = (() => { try { return (sdk.client.read.getEquipment?.() ?? []).some(i => re.test(i?.name ?? "")) || re.test(sdk.client.read.getEquipmentItem?.(3)?.name ?? ""); } catch { return false; } })();
        if (!result.equipped) result.equip = String(done?.message ?? "not wielded").slice(0, 80);
    } else if (step.do === "fight") {
        const over = await DoFight.doFight(during);
        if (over) return over;
    } else if (step.do === "produce") await DoMake.doProduce(during); else if (step.do === "smelt" || step.do === "smith") await DoMake.doSmith(during); else if (step.do === "book") {
        // Another spellbook, at the altar that gives it (Production: a method cast from it).
        const bookNow = () => { try { return sdk.client.read.spellbook?.(sdk.client.read.self()) ?? null; } catch { return null; } };
        result.walk = await walkTile(step.at, 2, walkMs(step.at));
        for (let n = 0; n < 3 && result.walk === "ok" && bookNow() !== step.book; n++) {
            const altar = (sdk.client.read.getNearbyLocs?.({ radius: 10 }) ?? []).find(l => step.ids.includes(l.id) || step.ids.includes(l.displayId)), pray = (altar?.options ?? []).find(o => /^(pray|pray-at|venerate)$/i.test(o ?? ""));
            if (!pray) break;
            await actions.interactLoc(altar, pray, { timeoutTicks: 20 });
            for (let t = 0; t < 8 && bookNow() !== step.book; t++) { const yes = (sdk.client.read.getDialog?.()?.options ?? []).find(o => /^yes\b/i.test(String(o))); if (yes) sdk.client.actions.clickDialogByText(yes); await sdk.client.actions.waitForTicks(1); }
        }
        result.bookNow = bookNow();
        places = Places.note(places, step.k, result.bookNow === step.book, now);
    } else if (step.do === "spell") await DoMake.doSpell(during); else if (step.do === "cast") await DoFight.doCast(during); else if (step.do === "make") await DoMake.doMake(during); else if (step.do === "use-on-loc") await DoMake.doUseOnLoc(during); else if (step.do === "lap") await DoGather.doLap(during); else if (step.do === "interact") await DoGather.doInteract(during); else if (step.do === "construct") await DoBuild.doConstruct(during); else if (step.do === "farm" && step.action === "raise") await DoBuild.doRaise(during); else if (step.do === "farm") await DoBuild.doFarm(during); else if (step.do === "trap") await DoGather.doTrap(during); else if (step.do === "fletch") await DoMake.doFletch(during); else if (step.do === "burn") await DoMake.doBurn(during); else if (step.do === "cook") await DoMake.doCook(during); else if (step.do === "withdraw" && step.from === "bank") await DoTrade.doWithdraw(during); else if (step.do === "withdraw") {
        // The group storage: nothing here plays it yet, so none is planned (Life.next `groupStorage`). The SDK has the clicks
        // (actions.openGroupStorage, withdrawFromGroupStorage, saveGroupStorage); the trip waits for a check on a real group.
        result.withdraw = "not implemented yet: the group storage trip";
    } else if (step.do === "drop") {
        for (const name of step.items) { try { await actions.dropItem?.(Activity.exactly(name), step.amounts?.[name] ?? "all"); } catch (error) { result.drop = String(error?.message ?? error).slice(0, 80); } }
    } else if (step.do === "browse") {
        // Open a shop (a diary's "browse"): the nearest keeper of it the map shows, its Trade option, then close it again.
        const keepers = await byRoute(plan, nearestKeepers(sdk, step.keepers, here, places, now, "browse", policy.wilderness, undefined, { shop: step.shop }).map(e => ({ ...e, x: e.at.x, y: e.at.y, z: e.at.z })), coinsHeld(sdk));
        result.keepers = keepers.map(k => k.keeper + "@" + k.at.x + "," + k.at.y);
        for (const { keeper, at } of keepers.slice(0, 2)) {
            result.walk = await walkTile({ x: at.x, y: at.y, z: at.z ?? 0 }, 2, walkMs({ x: at.x, y: at.y, z: at.z ?? 0 }));
            const opened = await actions.openShop(Activity.exactly(keeper));
            places = Places.keeperSeen(places, keeper, at, opened, now);
            result.shop = opened?.success ? "opened " + (sdk.client.read.getShop()?.name ?? step.shop) : String(opened?.message ?? "did not open").slice(0, 60);
            if (opened?.success) { await sdk.client.actions.waitForTicks(2); await actions.closeShop(); break; }
        }
    } else if (step.do === "fish") await DoGather.doFish(during);
    if (diaryTask) { await sdk.client.actions.waitForTicks(2); const after = diaryNow(); result.diary = { before: diaryBefore, after, counted: diaryBefore != null && after != null && after > diaryBefore }; }
    if (shared.length) Object.defineProperty(result, "sharedSnapshot", { value: rememberShared(poss, sdk.client.queries.worldCycle?.()), enumerable: false });
    stepDone = true;
    // Its protection prayer goes off with the fight; one still on goes to the next step with it.
    if (praying.prayer) { try { await Questing.prayThrough({ sdk, actions: ctx.actions, step, attacker: Danger.threats({ npcs: sdk.client.read.getNearbyNpcs?.({ radius: 10 }) ?? [], me: sdk.client.read.getPlayer?.() ?? {} })[0] ?? null, state: praying }); } catch { } }
    // It left because something attacked it: walk away (a bank near, else away from the attacker) with the plain SDK walk, and remember
    // the place, so the next step works somewhere else (Places.avoid; a streak keeps it away longer).
    if (danger.flee && !Danger.died(World.gameSays(sdk, 30).filter(m => (m.serial ?? 0) > stepSince))) {
        let at = here; try { const l = sdk.client.read.location(sdk.client.read.self()); at = { x: l.x, y: l.y, z: l.z ?? 0 }; } catch {}
        const seen = sdk.client.read.getNearbyNpc?.(danger.flee.index) ?? danger.flee;
        const bank = await nearestBank(world, plan, at, { places, now, radius: 40, coins: poss.coins.carried });
        const tile = bank ?? Danger.awayFrom(at, seen);
        const w = await ctx.actions.walkTo(tile.x, tile.y, 3, { z: tile.z ?? at.z ?? 0, run: true });
        const met = danger.fleeAt ?? at;
        result.fled = { name: seen?.name ?? danger.flee.name ?? null, level: seen?.combatLevel ?? danger.flee.combatLevel ?? null, at: met };
        places = Places.note(places, Danger.areaKey(met, Places), false, now);
        if (step.k) places = Places.note(places, step.k, false, now);
        result.threat = Danger.describe(danger.flee, at, "left for " + (bank ? bank.name ?? "a bank" : tile.x + "," + tile.y) + (w?.success === false ? " (" + String(w.message ?? "").slice(0, 40) + ")" : ""));
    } else if (danger.fought.length) result.threat = "fought back " + danger.fought.length + " attacker(s)";
    // Only now: it may be killed as it runs (Elvarg's lair, seen live).
    settled = true;
    // It died during the step: where it last stood is where the gravestone lies (the recover step goes back within its 15 minutes).
    // The gravestone's line comes some ticks after the death's: waited for, or its things are thought gone.
    await Danger.graveSaid(sdk, () => World.gameSays(sdk, 30).filter(m => (m.serial ?? 0) > stepSince));
    const death = Danger.died(World.gameSays(sdk, 30).filter(m => (m.serial ?? 0) > stepSince));
    if (death) { result.diedOn = fellOn ?? undefined; result.died = fell ? { ...fell } : beforeJump ? { ...beforeJump } : lastAlive ? { ...lastAlive } : null; result.graveKept = death.kept; if (death.merged) result.graveMerged = true; result.killer = Danger.killerOf(danger.lastAttacker, result.died, { hunted: world.hunted, level: Fighting.combatLevel(lvAll) }); if (Danger.diedOfThirst(World.gameSays(sdk, 30).filter(m => (m.serial ?? 0) > stepSince), result.killer)) result.thirst = true; }
    // Where it died is remembered as a dangerous area, as where it was driven off is (seen live: a bot died cutting trees in
    // Lumbridge and its note kept no trace of it: no death counted, no place marked).
    if (death && result.died && !result.thirst) places = Places.note(places, Danger.areaKey(result.died, Places), false, now);
    // A gear step that did not work (would not wear, not in the bank, not bought) is left for a while (Places), not tried every step.
    if (step.gear && step.do !== "fight" && (!result.supplierDenied || result.bought)) {
        const worked = step.do === "equip" ? result.equipped === true : step.do === "withdraw" ? (result.withdraw ?? []).some(w => /: ok$/.test(w)) : step.do === "buy" ? result.bought === true || result.got === true : true;
        places = Places.note(places, Places.key("gear", 0, 0, step.gear.to + (step.do === "buy" ? " " + (step.via === "ge" ? "ge" : "shop") : "")), worked, now);
        if (step.do === "buy") places = Places.note(places, GEAR_SHOPPING[step.via === "ge" ? "ge" : "shop"], worked, now);
    }
    result.ms = { ...result.ms, act: Date.now() - decided };
    // The game's own reasons for a refusal this step (a quest still to do, a level, membership): classified and kept for the note.
    const said = World.gameSays(sdk, 20).filter(m => (m.serial ?? 0) > chatFrom).map(m => m.text);
    const refusal = Refusal.firstRefusal(said);
    if (refusal) result.refusal = refusal;
    // Saved in the note, kept out of the log line: after the flee and the death above, whose notes were lost when this was set before them.
    Object.defineProperty(result, "places", { value: places, enumerable: false });
    result.acted = true;
    return result;
}

module.exports = { live };
