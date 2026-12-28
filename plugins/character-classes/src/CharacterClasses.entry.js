const { getClass } = require("./Catalog.CharacterClasses");
const attachOnboarding = require("./Onboarding.CharacterClasses");
const attachCombat = require("./Combat.CharacterClasses");
const attachSkilling = require("./Skilling.CharacterClasses");
const attachGathering = require("./Gathering.CharacterClasses");
const attachTrades = require("./Trades.CharacterClasses");

function showClass({ player }) {
  const characterClass = getClass(player);
  if (!characterClass) {
    player.sendMessage("You have no active class on this world.");
    return true;
  }
  player.sendMessage(`Your account class is ${characterClass.name}.`);
  if (characterClass.summary) player.sendMessage(characterClass.summary);
  for (const perk of characterClass.perks) player.sendMessage(perk);
  return true;
}

module.exports = {
  name: "CharacterClasses",
  description: "A permanent account class with combat or skilling perks.",
  enabled: false,
  register(api) {
    attachOnboarding(api);
    attachCombat(api);
    attachSkilling(api);
    attachGathering(api);
    attachTrades(api);
    api.registerCommand("class", showClass, api.core.PlayerRights.NONE, "Show your account class and perks");
  },
};
