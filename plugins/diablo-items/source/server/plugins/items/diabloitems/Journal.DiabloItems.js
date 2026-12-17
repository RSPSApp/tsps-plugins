"use strict";

const P = require("./Progress.DiabloItems");

function journalContent(player) {
  const stage = P.stage(player);
  if (stage === P.STAGE.UNSTARTED) return [
    "I can start this quest by speaking to the injured adventurer near Sani's anvils, south of Varrock west bank.",
    "", "Requirements: 19 Smithing.",
  ];
  if (stage === P.STAGE.TEST_SWORD) return [
    "I met an adventurer who claims that a sword made by Sani causes him pain whenever he uses it.",
    "Sani insists there is nothing wrong with the sword.",
    "The adventurer has lent me his sword so I can try it myself.",
  ];
  if (stage === P.STAGE.REPORT) return [
    "The adventurer was telling the truth. A sharp pain shot up my arm when I struck my opponent.",
    "I have no desire to use that sword again.",
    "I should return to Sani and tell him what happened.",
  ];
  if (stage === P.STAGE.VISIT_MERIEL) return [
    "Sani has reluctantly accepted that there may be something unusual about the sword.",
    "He suggested speaking to Meriel, a wizard at the Wizards' Tower who studies enchanted equipment.",
  ];
  if (stage === P.STAGE.INVESTIGATE || stage === P.STAGE.DELIVER) {
    const count = P.samples(player).length;
    const shield = P.hasItem(player, P.ID.SHIELD);
    if (count === 3 && shield) return [
      "I have made the three swords Meriel requested and recovered a strange bronze shield from a goblin.",
      "One of the swords seems unusually well-balanced, and the shield is surprisingly cumbersome.",
      "I should return to Meriel at the Wizards' Tower.",
    ];
    return [
      "Meriel found a beneficial enchantment and a rather unpleasant curse on the sword.",
      "She has asked me to gather some equipment for an investigation.",
      ...(!player.getAttribute(P.SUPPLIES_ATTRIBUTE) && count < 3
        ? ["Take Meriel's supply certificate to Sani for three iron bars and a hammer."] : []),
      "", `Smith three iron swords: ${count}/3.`,
      shield ? "<str>Recover a Strange bronze sq shield from a Lumbridge goblin.</str>"
        : "Recover a Strange bronze sq shield from a Lumbridge goblin.",
    ];
  }
  if (stage < P.STAGE.COMPLETE) return [
    "Meriel has taught me how to recognize enchanted equipment and given me a copy of her Fieldbook.",
    "She identified the shield's Burdensome enchantment and allowed me to keep it.",
    "I now understand the strange properties of Sani's sword.",
    stage === P.STAGE.RECOGNITION
      ? "I should collect the original sword from Meriel."
      : "I should return to Sani and explain what happened to him and the injured adventurer.",
  ];
  return [
    "I helped an injured adventurer discover why his new sword was causing him pain.",
    "Meriel taught me that unusual enchantments can occur on seemingly ordinary equipment and showed me how to recognize them.",
    "Sani agreed to replace the adventurer's sword, and the matter has been settled.",
    "I've unlocked the ability to find and craft affixed gear.",
    "", "<col=ff0000>QUEST COMPLETE!</col>",
  ];
}

function buildJournal(wrap, player) {
  return journalContent(player).flatMap(line => {
    if (!line) return [""];
    if (line.startsWith("<str>")) {
      return wrap(line.slice(5, -6)).map(part => `<str>${part}</str>`);
    }
    return wrap(line);
  });
}

module.exports = { buildJournal };
