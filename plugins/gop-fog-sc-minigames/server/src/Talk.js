"use strict";

// Talks with NPCs, on the server's quest dialogues.

/** One set for each game: `game` is its Game.js, which knows the names of its things. */
module.exports = ({ main }) => {
  /** What fits in one dialogue box. */
  const BOX = 200;

  /** A long line as several boxes, cut after a sentence where that is possible, else after a comma, else between words. */
  function boxes(text) {
    const parts = [];
    let left = text;
    while (left.length > BOX) {
      const cut = left.slice(0, BOX), end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
      const at = end > BOX / 3 ? end + 1 : cut.lastIndexOf(", ") > BOX / 3 ? cut.lastIndexOf(", ") + 1 : cut.lastIndexOf(" ");
      parts.push(left.slice(0, at).trim());
      left = left.slice(at).trim();
    }
    return [...parts, left];
  }

  /** The faces of Old School by mood (chatang1, chatbored1, chatcon1, ...). */
  const FACES = { angry: 614, bored: 562, confused: 575, evillaugh: 609, frustrated: 615, happy: 567, laugh: 605, quiz: 554, sad: 610, scared: 596, shifty: 592, shock: 571, unimpressed: 577 };
  const face = (mood) => mood in FACES ? { expression: FACES[mood] } : {};
  const npc = (text, mood) => ({ npc: boxes(text), ...face(mood) });
  const me = (text, mood) => ({ player: boxes(text), ...face(mood) });
  /** What happens, in a box without a speaker. */
  const note = (text) => ({ note: text });
  /** The box of the last line goes first: what happens may open something else, or nothing at all. */
  const run = (work) => ({ exec: (player, ...rest) => {
    player.getDialogueManager().reset();
    player.getPacketSender().sendInterfaceRemoval();
    return work(player, ...rest);
  } });
  /**
   * Options as [text, steps after it, { echo }]. The steps may be a function, for a menu that leads back to itself.
   * The player says the option aloud, in the mood of `echo`; with `echo: false` the player says nothing.
   */
  const choose = (...options) => ({ options: options.filter(Boolean).map(([text, next = [], { echo } = {}]) => ({ text, next, ...echo === false && { echo }, ...face(echo) })) });

  /** The server's quest dialogues have no box without a speaker and no steps made later, so a talk is cut at each. */
  function play(api, player, npcId, steps) {
    const list = steps.filter(Boolean), at = list.findIndex((step) => step.note || step.options);
    if (at < 0) return list;
    const step = list[at], rest = list.slice(at + 1);
    if (step.note) return [...list.slice(0, at), run(() => {
      const { DialogueChainBuilder, StatementDialogue, ActionDialogue } = api.core;
      player.getDialogueManager().startDialogues(new DialogueChainBuilder().add(new StatementDialogue(0, step.note),
        new ActionDialogue(1, { execute: () => start(api, player, npcId, rest) })));
    })];
    const options = step.options.map(({ next, ...option }) => Object.defineProperty(option, "next", { get: () => play(api, player, npcId, [...typeof next === "function" ? next() : next, ...rest]) }));
    return [...list.slice(0, at), { ...step, options }];
  }
  const start = (api, player, npcId, steps) => main().quests.startDialogue(api, player, { npcId }, play(api, player, npcId, steps));

  return { boxes, npc, me, note, run, choose, start };
};
