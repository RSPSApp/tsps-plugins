"use strict";

const transcript = require("../data/diablo-curious-edge-dialogue.json");
const P = require("./Progress.DiabloItems");

const EXPRESSION = { calm: 589, annoyed: 595, distressed: 596, tired: 603 };

function dialogue(api) {
  const { ActionDialogue, DialogueChainBuilder, NpcDialogue, NpcIdentifiers, PlayerDialogue } = api.core;
  const speakers = { sani: NpcIdentifiers.SANI, meriel: P.ID.MERIEL, adventurer: P.ID.ADVENTURER };

  function play(player, entries, actions = {}, done = close) {
    const chain = new DialogueChainBuilder();
    entries.forEach(([speaker, text, expression], index) => {
      if (text === undefined) {
        // A timed action owns the continuation and receives the part of the transcript still to play.
        const advance = () => play(player, entries.slice(index + 1), actions, done);
        chain.add(new ActionDialogue(index, { execute: () => actions[speaker](advance) }, true));
      } else if (speaker === "player") {
        chain.add(new PlayerDialogue(index, text, expression));
      } else {
        chain.add(new NpcDialogue(index, speakers[speaker], text, undefined,
          expression ?? (speaker === "adventurer" ? EXPRESSION.annoyed : EXPRESSION.calm)));
      }
    });
    chain.add(new ActionDialogue(entries.length, { execute: () => done(player) }));
    player.getDialogueManager().startDialogues(chain);
  }

  function close(player) {
    player.getDialogueManager().reset();
    player.getPacketSender().sendInterfaceRemoval();
  }

  function menu(player, title, ...choices) {
    player.getDialogueManager().reset();
    api.sendMultiChatboxPrompt(player, title, ...choices);
  }

  return { play, close, menu };
}

module.exports = { transcript, dialogue, EXPRESSION };
