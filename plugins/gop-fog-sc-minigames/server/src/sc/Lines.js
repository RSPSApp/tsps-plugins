"use strict";

// What the mystics of the camp say.
// Their lines are those of the original game as recorded by the Void project (docs/SOURCES.md, docs/licences).
// The methods give the steps of a talk; the steps after an answer are made when it is chosen.

module.exports = ({ npc, me, note, choose, run }, { carries, name, rewards, train, assign }) => {
const shared = {
  assignTeam(player) {
    return [...(carries(player) ? [npc("You can't take any items into the primordial realm. You can store your items in the bank deposit box.")] : [assign(player)])];
  },
  canHelpMenu(player) {
    return [choose(
      ["I have some questions about the primordial realm.", () => [...this.primordialRealmQuestions(player)], { echo: "neutral" }],
      ["Just put me on a team", () => [...this.assignTeam(player)], { echo: false }],
      ["Never mind.", () => [], { echo: "neutral" }])];
  },
  primordialRealmQuestions(player) {
    return [choose(
      ["What am I meant to do?", () => [npc("Your task in the primordial realm is to gather as much sacred clay as you can."),
      npc("You can transform the clay into items using the creation kilns. These items will help you gather clay more quickly and aid you in battle against the other team."),
      npc("The clay appears in five levels of quality, called classes. Clay with a higher class will make better equipment and is worth more points, but is more difficult to gather."),
      ...this.objectiveQuestion(player)], { echo: "quiz" }],
      ["How do I gather clay?", () => [npc("Fragments of class 1 can be found lying on the ground. Anyone can pick these up without any tools."),
      npc("Higher-class clay can be found in four different forms, which require different skills to gather them, and cannot be gathered quickly without tools."),
      ...this.gatherClayQuestion(player)], { echo: "quiz" }],
      ["How do I use the creation kilns?", () => [npc("You can use the creation kilns to make items out of sacred clay. If you have some clay in your inventory you can click on the kiln to open the creation menu."),
      npc("By default, the kiln will use the highest class of clay you are carrying. If you want to use a different class you can select one on the right side of the menu."),
      npc("There are four categories of objects you can make: weapons, armour, equipment and tools. Select a category on the left side of the menu."),
      npc("The objects you can make appear in the middle of the menu. Click on one to make it. You can make several items at a time by right-clicking on the item name."),
      npc("You will need a high enough level in whatever skill is associated with making that type of item: Smithing for metal armour, Cooking for food, and so forth."),
      ...this.simpleQuestionReturn(player)], { echo: "quiz" }],
      ["What skill level do I need?", () => [npc("There is no requirement associated with class 1 clay. To use class 2 clay you need level 20 in the relevant skill; class 3 requires level 40; class 4, level 60; and class 5, level 80."),
      npc("For example, mining level 3 clay requires level 40 Mining. Turning that clay into a helmet would require level 40 Smithing, and the helmet would require level 40 Defence to wear."),
      ...this.simpleQuestionReturn(player)], { echo: "quiz" }],
      ["(More...)", () => [...this.moreQuestions(player)], { echo: false }])];
  },
  objectiveQuestion(player) {
    return [choose(
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  simpleQuestionReturn(player) {
    return [choose(
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  moreQuestions(player) {
    return [choose(
      ["How is the score calculated?", () => [npc("Each team has a score, and everyone in the game has a personal score. You can be on the losing team and still score well, or be on the winning team and score badly."),
      ...this.scoreQuestion(player)], { echo: "quiz" }],
      ["How can I give items to my team mates?", () => [npc("If you use an item on another player who is on your team, you will give them that item, as long as they have space to take it."),
      npc("If you want to give them several items, you can right-click on them and use the Give-to option. This works like the trade menu, but the transfer is one-way."),
      npc("You can also leave items on the tables in your base, and your team mates will be able to pick them up."),
      ...this.giveItemsQuestion(player)], { echo: "quiz" }],
      ["How do the tables work?", () => [npc("Each table stores a different type of item. When you put an item on any table it will jump to the correct one."),
      npc("You can take items by picking them up as normal, but you can also click on a table to bring up a menu of the items available, which may be more convenient if there are many items on the table."),
      npc("The table in the middle of your base allows you to deposit all the items you are carrying very quickly. When you do this you will keep your highest-class tool of each type."),
      ...this.tablesQuestion(player)], { echo: "quiz" }],
      ["What happens if I die?", () => [npc("If you die in the primordial realm, you will instantly respawn in the the team start area or inside a barrier that your team controls, whichever is closest to the point where you died."),
      npc("You will drop all of the items you are carrying, unless you are using the Protect Item prayer, in which case you will keep one."),
      ...this.deathQuestion(player)], { echo: "quiz" }],
      ["(More...)", () => [...this.evenMoreQuestions(player)], { echo: false }])];
  },
  scoreQuestion(player) {
    return [choose(
      ["Tell me about the personal score.", () => [npc("Your personal score is the one shown on the top left of your window."),
      npc("You get points for gathering clay, processing it, and depositing it in the base. You also get a small number of points for damaging other players, and you get a bonus if your team wins overall."),
      ...this.personalScoreQuestion(player)], { echo: "neutral" }],
      ["Tell me about the team score.", () => [npc("Your team's score is based on the amount and quality of sacred clay in your base. You can find out the current scores by talking to me."),
      npc("If your team has the highest score at the end of the game, you will get a 10% bonus added to your personal score."),
      ...this.teamScoreQuestion(player)], { echo: "neutral" }],
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  personalScoreQuestion(player, last = null) {
    return [choose(
      last !== "gathering" && ["What do I score for gathering and processing?", () => [npc("Gathering clay gives you points according to the class of the clay: 15 for class 1, 30 for class 2, 45 for class 3, 60 for class 4, and 75 for class 5."),
      npc("You get the same number of points for processing the clay at a creation kiln."),
      ...this.personalScoreQuestion(player, "gathering")], { echo: "quiz" }],
      last !== "depositing" && ["What do I score for depositing clay?", () => [npc("Depositing raw clay gives you points according to the class of the clay: 30 for class 1, 60 for class 2, 90 for class 3, 120 for class 4, and 150 for class 5. Processed items are worth twice as many points."),
      npc("Bear in mind that you will lose points for taking items from the base as well as gaining points for depositing them. Do not take an item unless you intend to make good use of it!"),
      npc("In some cases a single piece of clay will be processed into multiple items. In this case the whole set of items is worth the normal number of points, and each individual item is worth proportionally less."),
      ...this.personalScoreQuestion(player, "depositing")], { echo: "quiz" }],
      last !== "fighting" && ["What do I score for fighting enemies?", () => [npc("You get five points for each hitpoint of damage you do to an enemy. You should add to this by picking up the items they drop and bringing them back to your base."),
      ...this.personalScoreQuestion(player, "fighting")], { echo: "quiz" }],
      last !== "winning_bonus" && ["What bonus do I get for being on the winning team?", () => [npc("If you are on the winning team you get a 10% bonus added to your score. The winning team is the one that has the most sacred clay in its base at the end of the game."),
      ...this.personalScoreQuestion(player, "winning_bonus")], { echo: "quiz" }],
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      last && ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  teamScoreQuestion(player) {
    return [choose(
      ["Tell me about the personal score.", () => [npc("Your personal score is the one shown on the top left of your window."),
      npc("You get points for gathering clay, processing it, and depositing it in the base. You also get a small number of points for damaging other players, and you get a bonus if your team wins overall."),
      ...this.personalScoreQuestion(player)], { echo: "neutral" }],
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  giveItemsQuestion(player) {
    return [choose(
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["How do the tables work?", () => [npc("Each table stores a different type of item. When you put an item on any table it will jump to the correct one."),
      npc("You can take items by picking them up as normal, but you can also click on a table to bring up a menu of the items available, which may be more convenient if there are many items on the table."),
      npc("The table in the middle of your base allows you to deposit all the items you are carrying very quickly. When you do this you will keep your highest-class tool of each type."),
      ...this.tablesQuestion(player)], { echo: "quiz" }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  tablesQuestion(player) {
    return [choose(
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  deathQuestion(player) {
    return [choose(
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  finalQuestions(player) {
    return [choose(
      ["How does the game end?", () => [npc("The game will normally last 20 minutes. You should see a timer in the top left corner of your window showing you how much time is remaining."),
      npc("The game will end prematurely if all the clay in the area is exhausted, or if all the players on one team quit."),
      ...this.gameEndQuestion(player)], { echo: "quiz" }],
      ["What happens if I leave the game early?", () => [npc("If you leave the game early you will not score any points for that game, and you will be unable to join a new game for five minutes."),
      npc("If you are the last player on your team and you quit, the game will end. Otherwise it will continue without you. Any items you are carrying when you quit will appear in your team's base."),
      ...this.leaveEarlyQuestion(player)], { echo: "quiz" }],
      ["What are the rewards?", () => [npc("You will earn points for your activities in the primordial realm, and you can exchange these for items we have made from the sacred clay."),
      npc("You can buy morphic tools that change into many different types of tool, and morphic armour and weapons that will change to suit different combat styles."),
      npc("For more information, talk to the rewards mystic in the hut east of the portal."),
      ...this.rewardsQuestion(player)], { echo: "quiz" }],
      ["(Back to start...)", () => [...this.primordialRealmQuestions(player)], { echo: false }])];
  },
  barriersQuestion(player) {
    return [choose(
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  summoningQuestion(player) {
    return [choose(
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  fogQuestion(player) {
    return [choose(
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  gameEndQuestion(player) {
    return [choose(
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  leaveEarlyQuestion(player) {
    return [choose(
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  rewardsQuestion(player) {
    return [choose(
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
};

return {
"head-mystic": {
  ...shared,
  mainMenu(player) {
    return [choose(
      ["What can I do here?", () => [...this.whatCanIDoHere(player)], { echo: "quiz" }],
      ["The Holy Ones?", () => [...this.holyOnes(player)], { echo: "quiz" }],
      ["Who are you?", () => [...this.whoAreYou(player)], { echo: "quiz" }],
      ["Where does that portal lead?", () => [...this.wherePortalLeads(player)], { echo: "quiz" }])];
  },
  whatCanIDoHere(player, showBriefSummary = true) {
    return [npc("You can help us gather sacred clay from the primordial realm, for the glory of the Holy Ones. Would you like me to teach you how?"),
      choose(
      ["Please give me a full tutorial.", () => [...this.fullTutorial(player)], { echo: "neutral" }],
      showBriefSummary && ["Just give me a brief summary.", () => [...this.explainObjective(player),
      ...this.objectiveQuestion(player)], { echo: "neutral" }],
      ["I have some questions about the primordial realm...", () => [...this.primordialRealmQuestions(player)], { echo: "neutral" }],
      ["Not right now.", () => [npc("Then leave me to my meditations.")], { echo: "neutral" }])];
  },
  fullTutorial(player) {
    return [...(carries(player) ? [npc("You must free yourself of all worldly attachments before you can walk the path between worlds."), choose(
      ["What?", () => [npc("He means you need to get rid of all the items in your inventory and all worn items. There's a bank deposit box in the camp, so you can do that easily.", "sad")], { echo: "confused" }],
      ["Oh, okay.", () => [], { echo: "neutral" }])] : [...this.explainObjective(player), ...this.explainTables(player), ...this.explainPersonalScoreIntro(player), npc("If you have any questions, ask me now."), ...this.primordialRealmQuestions(player)])];
  },
  holyOnes(player) {
    return [npc("The Holy Ones! They are the most blessed of all the gods' creatures."),
      npc("Long ago, they served their gods in the glorious wars. Even now, when their bodies are gone, they faithfully continue the fight."),
      npc("People today call them the revenants. They may be found in the Wilderness."),
      choose(
      ["Who are you?", () => [...this.whoAreYou(player)], { echo: "quiz" }],
      ["Where does that portal lead?", () => [...this.wherePortalLeads(player)], { echo: "quiz" }],
      ["What can I do here?", () => [...this.whatCanIDoHere(player)], { echo: "quiz" }])];
  },
  whoAreYou(player) {
    return [npc("A simple seeker after spiritual things. I see truths that others do not see.", "sad"),
      choose(
      ["What happened to your eyes?", () => [npc("Eyes let us see mundane things, but they are a distraction from true spiritual perception. In order to better see the truth, I wear this blindfold at all times."),
      ...this.whoAreYouMenu(player)], { echo: "quiz" }],
      ["What things do you see?", () => [npc("It cannot be explained to one who lacks the sight. I see the Holy Ones, and they speak to me. I see the spiderweb connections between the worlds. Sometimes, I see the gods themselves."),
      ...this.whoAreYouMenu(player)], { echo: "quiz" }],
      ["Who are you?", () => [...this.whoAreYou(player)], { echo: "quiz" }],
      ["Where does that portal lead?", () => [...this.wherePortalLeads(player)], { echo: "quiz" }],
      ["What can I do here?", () => [...this.whatCanIDoHere(player)], { echo: "quiz" }])];
  },
  whoAreYouMenu(player) {
    return [choose(
      ["The Holy Ones?", () => [...this.holyOnes(player)], { echo: "quiz" }],
      ["Who are you?", () => [...this.whoAreYou(player)], { echo: "quiz" }],
      ["Where does that portal lead?", () => [...this.wherePortalLeads(player)], { echo: "quiz" }],
      ["What can I do here?", () => [...this.whatCanIDoHere(player)], { echo: "quiz" }])];
  },
  wherePortalLeads(player, showClayQuestion = true) {
    return [npc("It leads to a world we call the primordial realm. The Holy Ones guided me to it and I had my followers set up camp around it."),
      npc("While this end of the portal is normally stable, the other end shifts dangerously around the primordial realm. This means you cannot enter the portal directly, but we will guide waiting adventurers through when the time is right."),
      npc("In the primordial realm we can gather the very stuff of creation; the sacred clay out of which the gods made all things. The Holy Ones guided me to it, so that we could use it to build new bodies for them."),
      train(player),
      ...this.wherePortalLeadsMenu(player, showClayQuestion)];
  },
  wherePortalLeadsMenu(player, showClayQuestion = true) {
    return [choose(
      showClayQuestion && ["Everything is made of clay?", () => [npc("It is not literal clay. It is a substance unlike any other, whose property is that it so easily takes on new properties. We call it clay because the gods used it like clay when making the worlds."),
      ...this.wherePortalLeadsMenu(player, false)], { echo: "confused" }],
      ["The Holy Ones?", () => [...this.holyOnes(player)], { echo: "quiz" }],
      ["Who are you?", () => [...this.whoAreYou(player)], { echo: "quiz" }],
      ["What can I do here?", () => [...this.whatCanIDoHere(player)], { echo: "quiz" }])];
  },
  primordialRealmQuestions(player) {
    return [choose(
      ["What am I meant to do?", () => [...this.explainObjective(player),
      ...this.objectiveQuestion(player)], { echo: "quiz" }],
      ["How do I gather clay?", () => [npc("Fragments of class 1 can be found lying on the ground. Anyone can pick these up without any tools."),
      npc("Higher-class clay can be found in four different forms, which require different skills to gather them, and cannot be gathered quickly without tools."),
      ...this.gatherClayQuestion(player)], { echo: "quiz" }],
      ["How do I use the creation kilns?", () => [npc("You can use the creation kilns to make items out of sacred clay. If you have some clay in your inventory you can click on the kiln to open the creation menu."),
      npc("By default, the kiln will use the highest class of clay you are carrying. If you want to use a different class you can select one on the right side of the menu."),
      npc("There are four categories of objects you can make: weapons, armour, equipment and tools. Select a category on the left side of the menu."),
      npc("The objects you can make appear in the middle of the menu. Click on one to make it. You can make several items at a time by right-clicking on the item name."),
      npc("You will need a high enough level in whatever skill is associated with making that type of item: Smithing for metal armour, Cooking for food, and so forth."),
      ...this.simpleQuestionReturn(player)], { echo: "quiz" }],
      ["What skill level do I need?", () => [npc("There is no requirement to gather class 1 clay fragments. To gather class 2 clay you need level 20 in the relevant skill; class 3 requires level 40; class 4, level 60; and class 5, level 80."),
      npc("For example, mining level 3 clay requires level 40 Mining. Turning that clay into a helmet would require level 40 Smithing, and the helmet would require level 40 Defence to wear."),
      ...this.simpleQuestionReturn(player)], { echo: "quiz" }],
      ["(More...)", () => [...this.moreQuestions(player)], { echo: false }])];
  },
  explainObjective(player) {
    return [npc("Very well. Your task in the primordial realm is to gather as much sacred clay as you can."),
      npc("You can transform the clay into items using the creation kilns. These items will help you gather clay more quickly and aid you in battle against the other team."),
      npc("The clay appears in five levels of quality, called classes. Clay with a higher class will make better equipment and is worth more points, but is more difficult to gather.")];
  },
  objectiveQuestion(player) {
    return [choose(
      ["Please give me a full tutorial.", () => [...this.fullTutorial(player)], { echo: "neutral" }],
      ["I have some questions about the primordial realm...", () => [...this.primordialRealmQuestions(player)], { echo: "neutral" }],
      ["Goodbye.", () => [], { echo: "neutral" }])];
  },
  gatherClayQuestion(player, last = null) {
    return [choose(
      last !== "tools" && ["Tell me what tools I need.", () => [npc("You will need a pickaxe to mine clay from a rock, a hatchet to cut down a tree, a harpoon to catch clay in a pool, and a butterfly net to gather from a swarm."),
      npc("You should try to use a tool that is one class below the location you are gathering from, or better. For example, to mine a class 3 rock you should try to use a class 2 pickaxe."),
      npc("You can gather clay without the appropriate tool, but it will be very slow."),
      ...this.gatherClayQuestion(player, "tools")], { echo: "quiz" }],
      last !== "level_requirements" && ["Tell me about the level requirements.", () => [npc("There is no requirement to gather class 1 clay fragments. To gather class 2 clay you need level 20 in the relevant skill; class 3 requires level 40; class 4, level 60; and class 5, level 80."),
      ...this.gatherClayQuestion(player, "level_requirements")], { echo: "quiz" }],
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  moreQuestions(player) {
    return [choose(
      ["How is the score calculated?", () => [npc("Each team has a score, and everyone in the game has a personal score. You can be on the losing team and still score well, or be on the winning team and score badly."),
      ...this.scoreQuestion(player)], { echo: "quiz" }],
      ["How can I give items to my team mates?", () => [npc("If you use an item on another player who is on your team, you will give them that item, as long as they have space to take it."),
      npc("If you want to give them several items, you can right-click on them and use the Give-to option. This works like the trade menu, but the transfer is one-way."),
      npc("You can also leave items on the tables in your base, and your team mates will be able to pick them up."),
      ...this.giveItemsQuestion(player)], { echo: "quiz" }],
      ["How do the tables work?", () => [...this.explainTables(player),
      ...this.tablesQuestion(player)], { echo: "quiz" }],
      ["What happens if I die?", () => [npc("If you die in the primordial realm, you will instantly respawn in the team start area or inside a barrier that your team controls, whichever is closest to the point where you died."),
      npc("You will drop all of the items you are carrying, unless you are using the Protect Item prayer, in which case you will keep one."),
      ...this.deathQuestion(player)], { echo: "quiz" }],
      ["(More...)", () => [...this.evenMoreQuestions(player)], { echo: false }])];
  },
  scoreQuestion(player) {
    return [choose(
      ["Tell me about the personal score.", () => [...this.explainPersonalScoreIntro(player),
      ...this.personalScoreQuestion(player)], { echo: "quiz" }],
      ["Tell me about the team score.", () => [npc("Your team's score is based on the amount and quality of sacred clay in your base. You can find out the current scores by talking to me."),
      npc("If your team has the highest score at the end of the game, you will get a 10% bonus added to your personal score."),
      ...this.teamScoreQuestion(player)], { echo: "quiz" }],
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  explainPersonalScoreIntro(player) {
    return [npc("Your personal score is the one shown on the top left of your window."),
      npc("You get points for gathering clay, processing it, and depositing it in the base. You also get a small number of points for damaging other players, and you get a bonus if your team wins overall.")];
  },
  teamScoreQuestion(player) {
    return [choose(
      ["Tell me about the personal score.", () => [...this.explainPersonalScoreIntro(player),
      ...this.personalScoreQuestion(player)], { echo: "quiz" }],
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  giveItemsQuestion(player) {
    return [choose(
      ["Back to my other question...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["How do the tables work?", () => [...this.explainTables(player),
      ...this.tablesQuestion(player)], { echo: "quiz" }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  explainTables(player) {
    return [npc("Each table stores a different type of item. When you put an item on any table it will jump to the correct one."),
      npc("You can take items by picking them up as normal, but you can also click on a table to bring up a menu of the items available, which may be more convenient if there are many items on the table."),
      npc("The table in the middle of your base allows you to deposit all the items you are carrying very quickly. When you do this you will keep your highest-class tool of each type.")];
  },
  evenMoreQuestions(player) {
    return [choose(
      ["Tell me about barriers.", () => [npc("You can make sacred clay into barriers using a creation kiln."),
      npc("You can then set these barriers up around certain locations by using them on a barrier hotspot. You need four barrier objects in order to set them up."),
      npc("Setting up a barrier around a location ensures that only members of your team can access the location. Skill-focused players can work in safety inside the barrier."),
      npc("If you die, you will respawn inside one of your team's barriers, if that is closer than the team start area."),
      npc("The other team can break down barriers by attacking them. Barriers also degrade over time. Barriers made of higher quality clay will last longer."),
      ...this.barriersQuestion(player)], { echo: "quiz" }],
      ["Tell me about Summoning creatures.", () => [npc("You can make Summoning pouches and scrolls out of sacred clay at a creation kiln."),
      npc("Once you have a pouch, you can summon the creature as normal. As with everything in the primordial realm, creatures made from higher classes of clay are more powerful in combat."),
      npc("The creatures can also carry items for you. Those made from higher classes of clay can carry more items at a time."),
      npc("The sacred clay Summoning scroll causes your familiar to teleport all the items it is carrying to your team's base."),
      npc("You can recharge your Prayer and Summoning points at the altars scattered around the realm."),
      ...this.summoningQuestion(player)], { echo: "quiz" }],
      ["Tell me about fog patches.", () => [npc("If you enter one of the fog patches you will be hidden. No one will be able to see you or attack you until you emerge. When you leave the fog patch you may find yourself momentarily disoriented."),
      ...this.fogQuestion(player)], { echo: "quiz" }],
      ["(More...)", () => [...this.finalQuestions(player)], { echo: false }])];
  },
},
"mystic-1": {
  ...shared,
  mainMenu(player, hideFinishedChoice = false) {
    return [choose(
      ["Just put me on a team", () => [...this.assignTeam(player)], { echo: false }],
      ["I have some questions about the primordial realm...", () => [...this.primordialRealmQuestions(player)], { echo: "neutral" }],
      !hideFinishedChoice && ["What is this place?", () => [npc("This is our humble encampment. It all started when our master received, in his dreams, a call from the sacred beings of the Wilderness."),
      me("The sacred beings of the Wilderness?", "confused"),
      npc("Yes. The ghostly remains of some of the greatest warriors of all time. I believe your people call them the revenants."),
      npc("These sacred beings dwell the Wilderness, continuing to fight even though their ancient wars are long finished. They showed our master how to open the portal to a new world."),
      npc("But not just any world! That world they led us to contains the very stuff of creation! A sacred clay that can be turned into anything we want, and it assumes the properties of the shape it adopts!", "happy"),
      me("That sounds awesome!", "shock"),
      npc("Indeed. It's with this very material that we intend on achieving our goal."),
      ...this.mainMenu(player, true)], { echo: "quiz" }],
      ["Can I help you?", () => [npc("Of course! If you're on your own, just join one of the two all-comers teams by entering one of the enclosures to the west of the camp.", "happy"),
      ...this.canHelpMenu(player)], { echo: "quiz" }],
      ["Never mind.", () => [], { echo: "neutral" }])];
  },
  gatherClayQuestion(player, last = null) {
    return [choose(
      last !== "tools" && ["Tell me about what tools I need.", () => [npc("You will need a pickaxe to mine clay from a rock, a hatchet to cut down a tree, a harpoon to catch clay in a pool, and a butterfly net to gather from a swarm."),
      npc("You should try to use a tool that is one class below the location you are gathering from, or better. For example, to mine a class 3 rock you should try to use a class 2 pickaxe."),
      npc("You can gather clay without the appropriate tool, but it will be very slow."),
      ...this.gatherClayQuestion(player, "tools")], { echo: "neutral" }],
      last !== "level_requirements" && ["Tell me about the level requirements.", () => [npc("There is no requirement to gather class 1 clay fragments. To gather class 2 clay you need level 20 in the relevant skill; class 3 requires level 40; class 4, level 60; and class 5 level 80."),
      ...this.gatherClayQuestion(player, "level_requirements")], { echo: "neutral" }],
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  evenMoreQuestions(player) {
    return [choose(
      ["Tell me about barriers.", () => [npc("You can make sacred clay into barriers using a creation kiln."),
      npc("You can then set these barriers up around certain locations by using them on a barrier hotspot. You need four barrier objects in order to set them up."),
      npc("Setting up a barrier around a location ensures that only members of your team can access the location. Skill-focused players can work in safety inside the barrier."),
      npc("If you die, you will respawn inside one of your team's barriers, if that is closer than the team start area."),
      npc("The other team can break down barriers by attacking them. Barriers also degrade over time. Barriers made of higher quality clay will last longer."),
      ...this.barriersQuestion(player)], { echo: "neutral" }],
      ["Tell me about Summoning creatures.", () => [npc("You can make Summoning pouches and scrolls out of sacred clay at a creation kiln."),
      npc("Once you have a pouch, you can summon the creature as normal. As with everything in the primordial realm, creatures made from higher classes of clay are more powerful in combat."),
      npc("The creatures can also carry items for you. Those made from higher classes of clay can carry more items at a time."),
      npc("The sacred clay Summoning scroll causes your familiar to teleport all the items it is carrying to your team's base."),
      npc("You can recharge your Prayer and Summoning points at the altars scattered around the realm."),
      ...this.summoningQuestion(player)], { echo: "neutral" }],
      ["Tell me about fog patches.", () => [npc("If you enter one of the fog patches you will be hidden. No one will be able to see you or attack you until you emerge. When you leave the fog patch you may find yourself momentarily disoriented."),
      ...this.fogQuestion(player)], { echo: "neutral" }],
      ["(More...)", () => [...this.finalQuestions(player)], { echo: false }])];
  },
},
"mystic-3": {
  ...shared,
  mainMenu(player, hideHolyChoice = false) {
    return [choose(
      ["Just put me on a team", () => [...this.assignTeam(player)], { echo: false }],
      ["I have some questions about the primordial realm...", () => [...this.primordialRealmQuestions(player)], { echo: "neutral" }],
      !hideHolyChoice && ["I'm not THAT holy...", () => [npc("I not talking about you! I talk about spirits of great warriors who make Big High War God proud in ancient battle, and who still fight under Wilderness."),
      me("Oh. Shame. Ah well.", "unimpressed"),
      npc("We on great mission to bring Holy Ones to life!"),
      me("Aren't the dead usually better left dead?", "shock"),
      npc("You not know what you say. Holy Ones holy. We must bring them back for glory of Big High War God!", "angry"),
      ...this.mainMenu(player, true)], { echo: "quiz" }],
      ["Can I help you?", () => [npc("You help us! If you alone, go into all comer start area on west side.", "happy")], { echo: "quiz" }],
      ["Never mind.", () => [], { echo: "neutral" }])];
  },
  assignTeam(player) {
    return [...(carries(player) ? [npc("You have to get rid of stuff first. You not allowed to take stuff. You put stuff in bank box.")] : [assign(player)])];
  },
  primordialRealmQuestions(player) {
    return [choose(
      ["What am I meant to do?", () => [npc("You gather as much sacred clay as you can."),
      npc("You can turn clay into things using creation kilns. These things help you gather clay more quick and help you fight other team."),
      npc("There clay in five levels. Called classes. Clay with higher class make better equipment and worth more points, but morer hard to gather."),
      ...this.objectiveQuestion(player)], { echo: "neutral" }],
      ["How do I gather clay?", () => [npc("You find class 1 clay lying on ground. You not need tools to pick it up."),
      npc("You find higher-class clay in four different forms. You need skill to get these, and you need tools to get them quick!"),
      ...this.gatherClayQuestion(player)], { echo: "neutral" }],
      ["How do I use the creation kilns?", () => [npc("You can use kiln thingy to make things out of sacred clay. If you have clay in your inventory, you can click on kiln to open creation menu."),
      npc("Kiln will normally use highest class of clay you carrying. If you want use different class you select one on right side of menu."),
      npc("There four groups of object you can make: weapons, armour, equipment and tools. Select a group on left side of the menu."),
      npc("Objects you can make appear in middle of menu. Click on thing to make it. You can make several things at once by right-clicking on name of thing."),
      npc("You will need high enough level in right skill: Smithing for metal armour, Cooking for food, and so on."),
      ...this.simpleQuestionReturn(player)], { echo: "neutral" }],
      ["What skill level do I need?", () => [npc("You not need skill for class 1 clay. To use class 2 clay you need level 20 in the right skill; class 3 requires level 40; class 4, level 60; and class 5, level 80."),
      npc("For example, to mine level 3 clay you need level 40 Mining. You turn that clay into helmet, you need level 40 Smithing. Then to wear helmet you need level 40 Defence to wear."),
      ...this.simpleQuestionReturn(player)], { echo: "neutral" }],
      ["(More...)", () => [...this.moreQuestions(player)], { echo: false }])];
  },
  gatherClayQuestion(player) {
    return [choose(
      ["Tell me about what tools I need.", () => [npc("You need a pickaxe to mine clay from rock, hatchet to cut down tree, harpoon to catch clay in pool and butterfly net to gather from swarm."),
      npc("You should try to use tool of one class below the place you gathering from, or better. Sot o mine class 3 rock you should have class 2 pickaxe."),
      npc("You can get clay without the right tool, but it very slow!", "laugh"),
      choose(
      ["Tell me about the level requirements.", () => [npc("You not need level to get class 1 clay fragments. To get class 2 clay you need level 20; class 3 you need level 40; class 4, level 60; and class 5, level 80."),
      ...this.gatherClayToolsReturnQuestion(player)], { echo: "neutral" }],
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])], { echo: "neutral" }],
      ["Tell me about the level requirements.", () => [npc("You not need level to get class 1 clay fragments. To get class 2 clay you need level 20; class 3 you need level 40; class 4, level 60; and class 5, level 80."),
      npc("To gather class 2 clay you need level 20 in the relevant skill; class 3 requires level 40; class 4, level 60; and class 5 level 80."),
      ...this.gatherClayQuestion(player)], { echo: "neutral" }],
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  gatherClayToolsReturnQuestion(player) {
    return [choose(
      ["Tell me about what tools I need.", () => [npc("You find class 1 clay lying on ground. You not need tools to pick it up."),
      npc("You find higher-class clay in four different forms. You need skill to get these, and you need tools to get them quick!"),
      choose(
      ["Tell me about the level requirements.", () => [npc("You not need level to get class 1 clay fragments. To get class 2 clay you need level 20; class 3 you need level 40; class 4, level 60; and class 5, level 80."),
      ...this.gatherClayToolsReturnQuestion(player)], { echo: "neutral" }],
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])], { echo: "neutral" }],
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  moreQuestions(player) {
    return [choose(
      ["How is the score calculated?", () => [npc("Each team has score, and everyone in game has own score. You can be on losing team and score good, or be on winning team and score bad!"),
      ...this.scoreQuestion(player)], { echo: "quiz" }],
      ["How can I give items to my team mates?", () => [npc("If you use thing on player who on your team, you will give them thing, as long as they have space."),
      npc("If you want to give them several things, you can right-click on them and use Give-to option. This work like the trade menu, but you only give and not take."),
      npc("You can also leave things on the tables in base, and team mates can pick them up."),
      ...this.giveItemsQuestion(player)], { echo: "quiz" }],
      ["How do the tables work?", () => [npc("Each table store different type of thing. When you put thing on any table it will jump to right table."),
      npc("You can take things by picking them up as normal. Or you can click on table to get a menu of things. That may be easier if there lots of things."),
      npc("Table in middle of base let you deposit all things you carrying very quick. When you do this you will keep best tool of each type."),
      ...this.tablesQuestion(player)], { echo: "quiz" }],
      ["What happens if I die?", () => [npc("If you die in the primordial realm you come back in team start area or insider barrier of your team, whichever closer."),
      npc("You drop all things you carrying, unless you pray to Big High War God and he let you keep one thing."),
      ...this.deathQuestion(player)], { echo: "quiz" }],
      ["(More...)", () => [...this.evenMoreQuestions(player)], { echo: false }])];
  },
  scoreQuestion(player) {
    return [choose(
      ["Tell me about the personal score.", () => [npc("You see own score in top left of window."),
      npc("You get points for getting clay, making things from clay, and putting clay or things in the base. You also get some points for hurting other players, and you get bonus if your team win in the end."),
      ...this.personalScoreQuestion(player)], { echo: "neutral" }],
      ["Tell me about the team score.", () => [npc("Your team's score based on the amount and quality of sacred clay in base. You can find out the current scores by talking to me."),
      npc("If your team has the highest score at the end of the game, you get a 10% bonus added to personal score."),
      ...this.teamScoreQuestion(player)], { echo: "neutral" }],
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  personalScoreQuestion(player, last = null) {
    return [choose(
      last !== "gathering" && ["What do I score for gathering and processing?", () => [npc("Gathering clay gives you points according to the class of the clay: 15 for class 1, 30 for class 2, 45 for class 3, 60 for class 4, and 75 for class 5."),
      npc("You get the same number of points for processing the clay at a creation kiln."),
      ...this.personalScoreQuestion(player, "gathering")], { echo: "quiz" }],
      last !== "depositing" && ["What do I score for depositing clay?", () => [npc("Putting raw clay in base give you points based on class of clay: 30 for class 1, 60 for class 2, 90 for class 3, 120 for class 4, and 150 for class 5. Things you make are worth twice as many points."),
      npc("You lose points for taking things from the base. Do not take thing unless you use it good!"),
      npc("Sometimes you make many things from one clay piece. Then whole set of things is worth normal number of points, so each thing worth less."),
      ...this.personalScoreQuestion(player, "depositing")], { echo: "quiz" }],
      last !== "fighting" && ["What do I score for fighting enemies?", () => [npc("You get five points for each hitpoint of damage you do to enemy. You should also pick up things they drop and bring them back to base."),
      ...this.personalScoreQuestion(player, "fighting")], { echo: "quiz" }],
      last !== "winning_bonus" && ["What bonus do I get for being on the winning team?", () => [npc("If you are on winning team you get 10% bonus added to your score. Winning team is the one that has the most sacred clay at end of the game."),
      ...this.personalScoreQuestion(player, "winning_bonus")], { echo: "quiz" }],
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      last && ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  teamScoreQuestion(player) {
    return [choose(
      ["Tell me about the personal score.", () => [npc("You see own score in top left of window."),
      npc("You get points for getting clay, making things from clay, and putting clay or things in the base. You also get some points for hurting other players, and you get bonus if your team win in the end."),
      ...this.personalScoreQuestion(player)], { echo: "neutral" }],
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  giveItemsQuestion(player) {
    return [choose(
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["How do the tables work?", () => [npc("Each table store different type of thing. When you put thing on any table it will jump to right table."),
      npc("You can take things by picking them up as normal. Or you can click on table to get a menu of things. That may be easier if there lots of things."),
      npc("The table in the middle of your base allows you to deposit all the items you are carrying very quickly. When you do this you will keep your highest-class tool of each type."),
      ...this.tablesQuestion(player)], { echo: "quiz" }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  evenMoreQuestions(player) {
    return [choose(
      ["Tell me about barriers.", () => [npc("You can make sacred clay into barriers using kiln."),
      npc("You set barriers up around some places by using them on barrier hotspot. You need four barrier objects to set them up."),
      npc("Setting up barrier around place means only your team can get to place. Skilly players can work safe inside barrier."),
      npc("If you die, you respawn in your team's barrier, if that closer than team start area."),
      npc("Other team can attack barriers and break barriers. Barriers also fall apart over time. Barriers made of better clay last longer."),
      ...this.barriersQuestion(player)], { echo: "neutral" }],
      ["Tell me about Summoning creatures.", () => [npc("You can make Summoning pouches and scrolls out of sacred clay at kiln."),
      npc("Once you have scroll, you can summon creature as normal. Creatures made from higher-class clay are better in combat."),
      npc("Creatures also carry things for you. Those made of higher-class clay can carry more things at one time."),
      npc("Sacred clay Summoning scroll make your familiar teleport all the things it carrying to base."),
      npc("You can get Summoning points back at altars."),
      ...this.summoningQuestion(player)], { echo: "neutral" }],
      ["Tell me about fog patches.", () => [npc("If you go into fog, you hidden. No one see you or attack you until you come out. When you leave fog patch you may be dizzy."),
      ...this.fogQuestion(player)], { echo: "neutral" }],
      ["(More...)", () => [...this.finalQuestions(player)], { echo: false }])];
  },
  finalQuestions(player) {
    return [choose(
      ["How does the game end?", () => [npc("Game normally last 20 minutes. You should see clock in the top left corner of your window showing you time left."),
      npc("The game will end if all clay in the area is gone, or if all players on one team quit."),
      ...this.gameEndQuestion(player)], { echo: "quiz" }],
      ["What happens if I leave the game early?", () => [npc("If you leave game early you not score any points, and you not join a new game for five minutes."),
      npc("If you last player on your team and you quit, the game end. Otherwise it will carry on without you. Any things you are carrying when you quit appear in your team's base."),
      ...this.leaveEarlyQuestion(player)], { echo: "quiz" }],
      ["What are the rewards?", () => [npc("You earn points in primordial realm, and you can swap these for things we have made from sacred clay."),
      npc("You can buy morphic tool that change into many different types of tool, and morphic armour and weapons that change for different combat styles."),
      npc("You want know more, talk to rewards mystic in north-east of camp."),
      ...this.rewardsQuestion(player)], { echo: "quiz" }],
      ["(Back to start...)", () => [...this.primordialRealmQuestions(player)], { echo: false }])];
  },
},
"mystic-5": {
  ...shared,
  mainMenu(player, hideFinishedChoice = false) {
    return [choose(
      ["Just put me on a team", () => [...this.assignTeam(player)], { echo: false }],
      ["I have some questions about the primordial realm...", () => [...this.primordialRealmQuestions(player)], { echo: "neutral" }],
      !hideFinishedChoice && ["What will be finished?", () => [npc("The new bodies! The new bodies for the Holy Ones!", "evillaugh"),
      npc("I used to make statues in Keldagrim. Boring dead statues, made from stone. My whole life was pointless.", "happy"),
      npc("But now I make statues from sacred clay, to be the new bodies of the Holy Ones!", "evillaugh"),
      ...this.mainMenu(player, true)], { echo: "quiz" }],
      ["Can I help you?", () => [npc("Of course! If you're on your own, just join one of the two all-comers teams by entering one of the enclosures to the west of the camp.", "happy"),
      ...this.canHelpMenu(player)], { echo: "quiz" }],
      ["Never mind.", () => [], { echo: "neutral" }])];
  },
  gatherClayQuestion(player) {
    return [choose(
      ["Tell me what tools I need.", () => [npc("You will need a pickaxe to mine clay from a rock, a hatchet to cut down a tree, a harpoon to catch clay in a pool, and a butterfly net to gather from a swarm."),
      npc("You should try to use a tool that is one class below the location you are gathering from, or better. For example, to mine a class 3 rock you should try to use a class 2 pickaxe."),
      npc("You can gather clay without the appropriate tool, but it will be very slow."),
      choose(
      ["Tell me about the level requirements.", () => [npc("There is no requirement to gather class 1 clay fragments. To gather class 2 clay you need level 20 in the relevant skill; class 3 requires level 40; class 4, level 60; and class 5 level 80."),
      ...this.gatherClayToolsReturnQuestion(player)], { echo: "neutral" }],
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])], { echo: "neutral" }],
      ["Tell me about the level requirements.", () => [npc("There is no requirement to gather class 1 clay fragments. To gather class 2 clay you need level 20 in the relevant skill; class 3 requires level 40; class 4, level 60; and class 5 level 80."),
      ...this.gatherClayToolsReturnQuestion(player)], { echo: "neutral" }],
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  gatherClayToolsReturnQuestion(player) {
    return [choose(
      ["Tell me about what tools I need.", () => [npc("You will need a pickaxe to mine clay from a rock, a hatchet to cut down a tree, a harpoon to catch clay in a pool, and a butterfly net to gather from a swarm."),
      npc("You should try to use a tool that is one class below the location you are gathering from, or better. For example, to mine a class 3 rock you should try to use a class 2 pickaxe."),
      npc("You can gather clay without the appropriate tool, but it will be very slow."),
      choose(
      ["Tell me about the level requirements.", () => [npc("There is no requirement to gather class 1 clay fragments. To gather class 2 clay you need level 20 in the relevant skill; class 3 requires level 40; class 4, level 60; and class 5 level 80."),
      ...this.gatherClayToolsReturnQuestion(player)], { echo: "neutral" }],
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])], { echo: "neutral" }],
      ["Back to my other questions...", () => [...this.primordialRealmQuestions(player)], { echo: false }],
      ["That's all I need to know.", () => [], { echo: "neutral" }])];
  },
  evenMoreQuestions(player) {
    return [choose(
      ["Tell me about barriers.", () => [npc("You can make sacred clay into barriers using a creation kiln."),
      npc("You can then set these barriers up around certain locations by using them on a barrier hotspot. You need four barrier objects in order to set them up."),
      npc("Setting up a barrier around a location ensures that only members of your team can access the location. Skill-focused players can work in safety inside the barrier."),
      npc("If you die, you will respawn inside one of your team's barriers, if that is closer than the team start area."),
      npc("The other team can break down barriers by attacking them. Barriers also degrade over time. Barriers made of higher quality clay will last longer."),
      ...this.barriersQuestion(player)], { echo: "neutral" }],
      ["Tell me about Summoning creatures.", () => [npc("You can make Summoning pouches and scrolls out of sacred clay at a creation kiln."),
      npc("Once you have a pouch, you can summon the creature as normal. As with everything in the primordial realm, creatures made from higher classes of clay are more powerful in combat."),
      npc("The creatures can also carry items for you. Those made from higher classes of clay can carry more items at a time."),
      npc("The sacred clay Summoning scroll causes your familiar to teleport all the items it is carrying to your team's base."),
      npc("You can recharge your Prayer and Summoning points at the altars scattered around the realm."),
      ...this.summoningQuestion(player)], { echo: "neutral" }],
      ["Tell me about fog patches.", () => [npc("If you enter one of the fog patches you will be hidden. No one will be able to see you or attack you until you emerge. When you leave the fog patch you may find yourself momentarily disoriented."),
      ...this.fogQuestion(player)], { echo: "neutral" }],
      ["(More...)", () => [...this.finalQuestions(player)], { echo: false }])];
  },
},
"mystic-2": {
  mainMenu(player) {
    return [choose(
      ["What do you do here?", () => [npc("I worship the spirits of the Wilderness, innit? Ya gotta love 'em, gliding silently through the night an' killing everything they see.", "shifty"),
      ...this.whatDoYouDoHereMenu(player)], { echo: "quiz" }],
      ["Um...I'll just leave you alone.", () => [], { echo: "scared" }])];
  },
  whatDoYouDoHereMenu(player) {
    return [choose(
      ["Isn't that a rather unhealthy attitude?", () => [npc("Yeah, well, whatever. Now, what ya want?", "bored"),
      ...this.leaveYouAlone(player)], { echo: "confused" }],
      ["Um...I'll just leave you alone.", () => [], { echo: "scared" }])];
  },
  leaveYouAlone(player) {
    return [me("Um... I'll just leave you alone.", "scared")];
  },
},
"rewards-mystic": {
  menu(player) {
    return [npc("If you've worked hard towards your cause, perhaps you'd be interested in some rewards?", "quiz"),
      choose(
      ["Show me the rewards, please.", () => [rewards(player)], { echo: "neutral" }],
      ["Tell me about the rewards.", () => [npc("By helping your team gather sacred clay, you earn points that you can spend on rewards here. There are two types of reward: tools and equipment.", "happy"),
      npc("All the rewards are made from the same sacred clay that your team works so hard to harvest, which gives them some rather special properties.", "happy"),
      ...this.information(player)], { echo: "quiz" }],
      ["Never mind.", () => [], { echo: "neutral" }])];
  },
  information(player) {
    return [choose(
      ["Tell me more about tool rewards.", () => [npc("These hallowed tools are made from sacred clay, and can be transformed into a pickaxe, woodcutting hatchet, harpoon, butterfly net, fletching knife, hammer or needle.", "happy"),
      npc("The morphic tool allows you to decide which tool it will transform into. As you use the tool, you'll get extra experience in that skill.", "happy"),
      npc("The volatile tool is made of more powerful clay, but is more unstable, so although you get more bonus experience, you have no control over which tool it becomes.", "happy"),
      npc("Eventually, either type of tool will run out of sacred power and stop working. You can always come back here and buy more charges for it with points from the primordial realm.", "happy"),
      ...this.information(player)], { echo: "quiz" }],
      ["Tell me more about equipment rewards.", () => [npc("Ah, now these rewards truly reveal the power of the sacred clay. The morphic armour and weapon can adapt to your fighting style.", "happy"),
      npc("When you operate a piece of the morphic armour and choose a new combat style, all currently equipped morphic armour and weapons will change to that style of combat.", "happy"),
      npc("While you are using the equipment, you will gain extra experience in whichever combat skills you are training.", "happy"),
      npc("Eventually, the armour will run out of sacred energy, but you can always come back and earn more charges for it.", "happy"),
      ...this.information(player)], { echo: "quiz" }],
      ["Show me the rewards, please.", () => [rewards(player)], { echo: "neutral" }],
      ["Thanks.", () => [], { echo: "neutral" }])];
  },
}
};
};
