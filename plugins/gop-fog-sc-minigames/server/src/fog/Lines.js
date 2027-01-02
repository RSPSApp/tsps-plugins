"use strict";

// What the people of the Fist of Guthix say.
// Their lines are those of the original game as recorded by the Void project (docs/SOURCES.md, docs/licences).
// The methods give the steps of a talk; the steps after an answer are made when it is chosen.

module.exports = ({ npc, me, note, choose, run }, { name, rewards, toldByDruid, know, knows, train, called, callMe }) => {
const druid = {
  postFiara(player) {
    return [npc("Welcome to this grand cave of Guthix, traveller."),
      ...this.postFiaraMenu(player)];
  },
  postFiaraMenu(player) {
    return [choose(
      ["So, what is this place?", () => [...this.explainPlace(player)], { echo: false }],
      ["Who's the weird looking giant earwig?", () => [...this.askAboutFiara(player)], { echo: false }],
      ["I'd better get going.", () => [], { echo: "neutral" }])];
  },
  explainPlace(player) {
    return [me("So, what is this place?", "quiz"),
      npc("This is a sacred site of Guthix."),
      me("Why is it sacred?", "quiz"),
      npc("Guthix places guardians in places of holy power. There is one such guardian here."),
      me("But what is special about this place?", "quiz"),
      npc("It exudes a dangerous magical power that we have been entrusted to protect."),
      me("Where did this power come from?", "quiz"),
      npc("It comes from the centre of the big cave."),
      me("What's special about the centre?", "quiz"),
      npc("It's very magical."),
      me("Yes, I get that. Why is it magical?", "quiz"),
      npc("Something to do with the Fist of Guthix."),
      me("And what is that, exactly?", "quiz"),
      npc("The truth is, none of us really know."),
      npc("This place is special to Guthix, because Fiara is here."),
      npc("And we know it has something to do with the 'Fist of Guthix' because Fiara occasionally mentions it."),
      npc("But other than that, we only have theories. Do you want to hear about them?"),
      choose(
      ["I suppose so...", () => [...this.theoryMenu(player)], { echo: false }],
      ["I'd better get going.", () => [], { echo: "neutral" }])];
  },
  askAboutFiara(player) {
    return [me("Who's the weird looking giant earwig?", "quiz"),
      npc("Shhh! Give Fiara some respect! She can hear you, you know.", "angry"),
      me("Fiara? It has a name?", "quiz"),
      npc("Of course, Guthix chooses names for all his guardians.", "angry"),
      me("If...err...Fiara is a Guardian, what is she guarding?"),
      npc("She guards this site. It is a holy site of Guthix."),
      choose(
      ["So, what is this place?", () => [...this.explainPlace(player)], { echo: "quiz" }],
      ["How long has Fiara been here?", () => [npc("Errr, ages. Since the end of the God Wars I think. She doesn't talk about that much."),
      choose(
      ["So what are you doing here?", () => [...this.explainPlace(player)], { echo: false }],
      ["I'd better get going.", () => [], { echo: "neutral" }])], { echo: "quiz" }],
      ["I'd better get going.", () => [], { echo: "neutral" }])];
  },
  greet(player) {
    return [...(knows(player) ? this.postFiara(player) : [npc("Welcome to this grand cave of Guthix, traveller."), me("So, what do I do here?", "quiz"), npc("Ah, you should probably talk to the organ grinder not the monkey."), me("What?", "quiz"), npc("Talk to Fiara, she's in charge here."), me("Which is she? None of you look female to me.", "quiz"), npc("No, no - Fiara is the Guardian of this place. Created by Guthix to keep a watchful eye over this holy site."), me("Guardian? You mean that weird looking giant earwig at the back of the cave?", "quiz"), npc("Don't refer to a holy Guardian of Guthix like that. You can call her Lady Fiara.", "angry"), me("But she's not a lady, she's a giant earwig.", "quiz"), npc("Don't argue, just go and talk to her. And be polite.", "angry")])];
  },
};

return {
fiara: {
  firstTimeDialogue(player) {
    return [note("As you approach the...big creature thing, it lets out a hiss that sounds partly like a threat and partly like a sigh."),
      ...(toldByDruid(player) ? [me("Erm, excuse me...Lady Fiara, but the druids told me to talk to you.", "confused"), npc("*Hiss* Yes...the druids. They say and do far more than they should.", "angry"), me("What's wrong with the druids? They seem to worship you.", "quiz"), npc("They worship everything that is green or sounds even slightly magical. Not just worship - they stalk. And when they have arrived, it is impossible to get them away. They are like insects.", "angry"), me("You want to get rid of them, eh? I might be able to-"), npc("No, no. *Hiss* Now you're just like them. \"What can we do for you today, oh great Guardian of Guthix, Lady Fiara?\"", "angry"), me("Erm, sorry, I guess."), npc("*Hiss* Do not worry your feeble mind with it. What was it you wanted? Let's just get it over with.")] : [me("Hmm. What was that about?", "quiz"), npc("*Hiss* Another human. Why do you all keep coming down here?", "angry")])];
  },
  beforeTutorialMenu(player) {
    return [choose(
      ["What is this place?", () => [...this.askWhatThisPlaceIs(player)], { echo: false }],
      ["What are you?", () => [...this.askWhatFiaraIs(player)], { echo: false }],
      ["Never mind.", () => [], { echo: "neutral" }])];
  },
  askWhatThisPlaceIs(player) {
    return [me("What is this place?", "quiz"),
      npc("It is the site of the Fist of Guthix."),
      me("Fist of Guthix? What is that?", "quiz"),
      npc("It is what it is. If you do not already know, it's probably best that you don't learn."),
      me("Umm, okay. What are you all doing down here then?", "quiz"),
      npc("*Hiss* Three druids are mainly just walking around NOT being quiet. Another one is setting up a fortress of crates and dragging all kinds of material junk into the cave. The fifth human, who isn't a druid, showed up when the following masses swarmed the cave.", "angry"),
      me("I see. But...what drew them here in the first place?", "quiz"),
      npc("The Fist of Guthix. And now they try to harness its power through this little business they've set up."),
      ...(toldByDruid(player) ? [me("Okay, but they told me to talk to you. Why did they want that?", "quiz"), npc("Because I am the guardian of this site and I need to make sure that their games do not get out of control."), me("Alright. Can you tell me about the games, then?", "quiz")] : [me("Ooh, that sounds interesting. I am a fan of power, myself."), npc("I figured you were. After all, you are human.", "angry"), me("I guess I should talk to the druids about that business, then."), npc("No, you should not. I am the guardian here. I need to make sure that the rules are obeyed and that their games do not go out of control."), me("Okay, you tell me about it, then.", "quiz")]),
      know(player),
      ...this.startTutorial(player),
      ...this.aboutFistOfGuthixMenu(player)];
  },
  askWhatFiaraIs(player) {
    return [me("What are you?", "quiz"),
      npc("I am Fiara, Guardian of Guthix. What are you?"),
      choose(
      [`I am ${name(player)}. What are you guarding?`, () => [callMe(player, "player"),
      me(`I am ${name(player)}. What are you guarding?`, "quiz"),
      npc(`Hello, ${name(player)}. I am guarding this very site.`),
      me("And what's so special about it?", "quiz"),
      npc("It is the site of the Fist of Guthix. If you do not already know that, you are probably not fit to learn."),
      npc("Is there anything else I can help you with?"),
      ...this.whatPlaceMenu(player)], { echo: false }],
      [`I am ${name(player)}, a Guardian of Saradomin.`, () => [callMe(player, "saradomin"),
      me(`I am ${name(player)}, a Guardian of Saradomin.`, "quiz"),
      npc(`Hello, ${name(player)}, blind follower of the evil good and keeper of lies. Was there anything else you wanted?`, "angry"),
      ...this.whatPlaceMenu(player)], { echo: false }],
      [`I am ${name(player)}, also a Guardian of Guthix.`, () => [callMe(player, "guthix"),
      me(`I am ${name(player)}, also a Guardian of Guthix.`, "quiz"),
      npc(`Hello, ${name(player)}, seer of light but bringer of lies. Was there anything else you wanted?`, "angry"),
      ...this.whatPlaceMenu(player)], { echo: false }],
      [`I am ${name(player)}, a Guardian of Zamorak.`, () => [callMe(player, "zamorak"),
      me(`I am ${name(player)}, a Guardian of Zamorak.`, "quiz"),
      npc(`Hello, ${name(player)}, follower of the usurper and bringer of your own demise. Was there anything else you wanted?`, "angry"),
      ...this.whatPlaceMenu(player)], { echo: false }])];
  },
  whatPlaceMenu(player) {
    return [choose(
      ["What is this place?", () => [...this.askWhatThisPlaceIs(player)], { echo: false }],
      ["No, thanks.", () => [], { echo: "neutral" }])];
  },
  afterTutorialDialogue(player) {
    return [({
            saradomin: npc("Hello, blind follower of evil good and keeper of lies. Can one such as I be of any help to you?", "angry"),
            guthix: npc(`Hello, ${name(player)}, what tales do you bring with you today? One would think you'd already know whatever I have to tell you.`),
            zamorak: npc("Hello, usurper. Should you not be raining destruction on those who want nothing to do with you?", "angry"),
            player: npc(`Greetings, ${name(player)}, can I be of assistance?`),
          })[called(player)] ?? npc("Can I help you?"),
      ...this.aboutFistOfGuthixMenu(player)];
  },
  aboutFistOfGuthixMenu(player) {
    return [choose(
      ["I have some questions about the Fist of Guthix game.", () => [...this.gameQuestionsMenu(player)], { echo: false }],
      ["What are you?", () => [...this.askWhatFiaraAfterTutorial(player)], { echo: false }],
      ["Never mind.", () => [], { echo: "neutral" }])];
  },
  gameQuestionsMenu(player) {
    return [choose(
      ["Could you tell me all about the game again?", () => [npc("Okay, I will tell you. Now, listen carefully, so that you do not forget."),
      ...this.startTutorial(player, true),
      npc("Now, do you have any questions?"),
      ...this.gameQuestionsMenu(player)], { echo: false }],
      ["How do I get charges?", () => [npc("You can only get charges while you are in the role of the hunted. When the game starts, look around you - there should be a stone dispenser nearby. Pick up a magical stone from there and wield it to gather charges. The closer to the centre you are, the more charges you will get."),
      ...this.moreQuestionsMenu(player)], { echo: true }],
      ["Why can't I get into the arena?", () => [me("Why can't I get into the game?", "quiz"),
      npc("There must be enough players in the waiting room for a game to start. Also, there can only be a certain amount of players in the game at any time."),
      ...this.moreQuestionsMenu(player)], { echo: false }],
      ["I keep losing all the time!", () => [npc("That was not a question, but I will give you some tips."),
      npc("Remember that the closer you are to the centre of the arena, the weaker you will become. If you find yourself getting defeated easily and that your armour does you no good, you may want to try to flee to the outer edges of the arena where you will be less weakened. This also applies to your opponent. If it is someone who appears to be a lot stronger than you, he or she will still be very weak closer to the centre - this is where you should strike. You should also know that while you are in the very centre, the energy from the Fist of Guthix will help you replenish your run energy much faster than usual."),
      npc("Also, use the ruins of the past to your advantage. Hide behind rubble and make a run for it when your opponent is out of reach. Use the buildings to hide or as a means of escape."),
      ...this.moreQuestionsMenu(player)], { echo: true }],
      ["Never mind.", () => [], { echo: "neutral" }])];
  },
  moreQuestionsMenu(player) {
    return [npc("Any more questions?"),
      choose(
      ["I have more questions about the Fist of Guthix game.", () => [...this.gameQuestionsMenu(player)], { echo: "quiz" }],
      ["What are you?", () => [...this.askWhatFiaraAfterTutorial(player)], { echo: false }],
      ["No, thanks.", () => [], { echo: "neutral" }])];
  },
  askWhatFiaraAfterTutorial(player) {
    return [me("What are you?", "quiz"),
      npc("I am Fiara, a Guardian of Guthix."),
      me("And you are guarding the Fist of Guthix, which, if I don't already know about, I am not fit to know about?"),
      npc("That is correct. Was there anything else?"),
      ...this.someQuestionsMenu(player)];
  },
  someQuestionsMenu(player) {
    return [choose(
      ["I have some questions about the Fist of Guthix game.", () => [...this.gameQuestionsMenu(player)], { echo: false }],
      ["No, thanks.", () => [], { echo: "neutral" }])];
  },
  startTutorial(player, skipIntro) {
    return [...(!skipIntro ? [npc("Okay, I will tell you. Now, listen carefully so that you do not forget.")] : []),
      npc("The passageway on my left leads into the waiting room. If you want to participate in the games, this is where you must go."),
      npc("Once enough adventurers have gathered, I will pair you up one-on-one against each other, and send you into the arena. The arena is the cave of the Fist of Guthix. Allow me to show you."),
      npc("Each game is divided into two rounds, and you and your opponent will take turns being the hunter and the hunted. I decide who starts as what."),
      npc("While you are the hunter, you will see the text 'Hunting' in the upper left corner of the screen."),
      npc("While you are the hunted, this text will say 'Hunted by'."),
      npc("The arena is large and circular, and ancient power emanates from its centre. You will start on opposite sides of this arena."),
      npc("The goal of the hunter is simple: chase down and defeat the hunted by any means necessary."),
      npc("The goal of the hunted is not quite as easy. When you appear in the arena, you will find yourself close to a small stone altar - a stone dispenser. On top of this, you should see a glowing stone."),
      npc("In the role of the hunted, you must pick up a stone from the dispenser. This is what you will use to gather the powerful energy from the centre of the arena."),
      npc("While you are wielding the stone - and only while you hold it in your hands, not when it's in your backpack - it will draw energy from the Fist of Guthix. Your objective is to get as many of these charges as possible."),
      npc("The amount of charges you have gathered is listed in the upper left corner."),
      npc("As the hunted, however, you must be careful. Your opponent, the hunter, is there to defeat you. While you are wielding the stone, you will be unable to fight."),
      npc("Also, you may feel very strong, but in the role of the hunted, you will find your abilities severely drained, more as you get closer to the centre - someone who otherwise may be an easy opponent to defeat in combat may instead prove most dangerous."),
      npc("You can of course try to fight back against your opponent, even though it may be difficult. Also, as the hunted, you will be limited in your magical abilities as well. Only a certain spellbook can aid you in this role."),
      npc("Speaking of magic, I should also mention that you will find that some spells are not as efficient in the cave as they may be in other areas."),
      npc("Finally, as the hunted, you will also take periodic damage from the powerful energies in the arena."),
      me("Okay, so the hunter only has to hunt down their target?", "quiz"),
      npc("That is correct."),
      me("And the hunted will be weaker than usual, has to pick up a stone from the stone dispenser at the edge of the arena, and wield this stone in order to charge it?", "quiz"),
      npc("Yes, and the closer to the centre of the arena you are, the more it will be charged."),
      me("Anything else?", "quiz"),
      npc("Yes. You will find four small buildings in the arena. Their doorways are blocked by magical barriers. Only the hunted can enter through these, and, while inside, will be completely invisible to everyone else."),
      npc("The barriers are dangerous, however, and will drain some of your health as you pass through them."),
      npc("Inside these houses, you will find portals. You can use them to teleport from house to house - still invisible to everyone else - but be aware that the magic is very old and the portals have not been actively used for thousands of years."),
      npc("They may act a bit strangely from time to time. Also, the portals require energy to work properly, and will drain some charges from your stone. If you don't have enough charges, you won't be able to use the portal."),
      me("Okay, I will keep that in mind. So, when does the round end?", "quiz"),
      npc("A round can end in four different ways."),
      npc("One: If the hunted is defeated."),
      npc("Two: If the hunted completely charges their stone - which is unlikely to happen."),
      npc("Three: If the time runs out - each round can take no longer than ten minutes. You can see how much time there is left in the upper left corner of the screen."),
      npc("Four: If either player leaves the arena, in which case the other one will be declared the winner. The forfeiter will also be flagged as such and receive fewer tokens in the next game they play."),
      npc("When the first round has ended, the second round starts immediately and the roles switch. The one who played the hunter in the first round will now have a chance to play the hunted and gather charges."),
      npc("When both rounds have been played, the one with the most charges wins."),
      me("Ooh, what are the rewards?", "quiz"),
      npc("The druids put a lot of value into the gathered energy, and you will be awarded Fist of Guthix tokens. How many tokens you get depends on your total skill level - a wide and balanced array of knowledge is something positive in the eyes of Guthix - and how many charges you've got."),
      npc("The Fist of Guthix tokens can then be spent on items in the shop the druids have decided to clutter my cave with."),
      npc("You will also be awarded a rating, which is completely separate from the tokens. This will simply keep track of how well you play the game. If you win, your rating improves. If you lose, your rating will suffer."),
      npc("Your rating will improve significantly if you gather a lot more charges than your opponent. Also, the rating will be further adjusted if the difference in combat levels is large."),
      npc("If you lose to someone much more capable than you in combat, your rating won't suffer as much as if you lost to someone around your own level."),
      me("Is that it?", "quiz"),
      npc("Almost. Patience is a great virtue."),
      npc("Finally, you cannot bring just anything you want into the game. Only items usable in combat, but no food and no potions."),
      npc("I will supply you with some means of healing and a large amount of generic runes, called elemental runes and catalytic runes, for your magic."),
      npc("These runes can be used in place of any other runes you can take with you, but do note that they can only be used in the Fist of Guthix cave."),
      npc("Also, any arrows or other forms of ammunition used in the arena will be handed back to you after the game. Assuming they are still intact, of course. And don't leave anything lying around! I don't want you to completely ruin this sacred site."),
      train(player)];
  },
},
reggie: {
  menu(player) {
    return [choose(
      ["Yes, I want to see what you're selling.", () => [rewards(player)], { echo: false }],
      ["No, I have some questions.", () => [...this.questions(player)], { echo: false }],
      ["No, I'm just passing by.", () => [], { echo: "neutral" }])];
  },
  questions(player) {
    return [choose(
      ["What currency are you trading in?", () => [npc("You are absolutely right, my friend. I exchange my goods for so called Fist of Guthix tokens."),
      ...this.tokenQuestions(player)], { echo: true }],
      ["Can you recharge my items?", () => [...this.rechargeItems(player)], { echo: false }],
      ["Can you uncharge my items?", () => [...this.unchargeItems(player)], { echo: false }],
      ["Why do all of your wares degrade?", () => [...this.degradingItems(player)], { echo: false }],
      ["I have to leave now.", () => [me("Sorry, I have to leave now. Goodbye.")], { echo: false }])];
  },
  tokenQuestions(player) {
    return [choose(
      ["How can I get hold of these tokens?", () => [...this.gettingTokens(player)], { echo: "quiz" }],
      ["What are Fist of Guthix tokens?", () => [...this.whatAreTokens(player)], { echo: false }],
      ["I have to go now.", () => [me("Sorry, but I have to leave now. Goodbye.")], { echo: false }])];
  },
  gettingTokens(player) {
    return [npc("We run a little business here, together with Fiara. You see, this is a holy site of Guthix and there is a great power emanating from that cave over there. We're not quite sure what it is yet, but it has to do with Guthix itself. We try to store as much as we can, so that we're ready to use it once we know what it's for."),
      me("And what does that have to do with the tokens?", "confused"),
      npc("Oh, yes, the tokens. Everyone is frere to enter the contest we're running here, and the winners are rewarded with tokens which you can then trade in for my goods. If you want to know more, you should speak to Fiara."),
      choose(
      ["I want to see what you're trading first.", () => [rewards(player)], { echo: "quiz" }],
      ["I have more questions that I want answered.", () => [...this.questions(player)], { echo: false }],
      ["Alright, I will do that.", () => [], { echo: "neutral" }])];
  },
  whatAreTokens(player) {
    return [me("What are Fist of Guthix tokens?", "quiz"),
      npc("Oh, they're nothing special in themselves. They are just tokens we use as currency."),
      choose(
      ["What are you selling?", () => [rewards(player)], { echo: "quiz" }],
      ["How can I get hold of these tokens?", () => [...this.gettingTokens(player)], { echo: "quiz" }],
      ["I have another question.", () => [...this.questions(player)], { echo: "quiz" }])];
  },
  rechargeItems(player) {
    return [me("Can you recharge my items?", "quiz"),
      npc("By items, I assume you mean items originally acquired from me. If so, the answer is yes, my friend. I gladly spread the power of Guthix, if I am able to.", "happy"),
      me("That's great.", "happy"),
      npc("It certainly is. The power of Guthix does not come cheaply, though. So, I'm afraid I will have to charge you some tokens for it. And I can only recharge items that have been completely depleted of their magical energy."),
      me("Sounds fair. So, how do I go about doing this?"),
      npc("Just hand me the item you want recharged and I'll see what I can do."),
      choose(
      ["I want to see what you're selling first.", () => [rewards(player)], { echo: false }],
      ["How can I get hold of these tokens?", () => [...this.gettingTokens(player)], { echo: "quiz" }],
      ["I still have more questions.", () => [...this.questions(player)], { echo: false }],
      ["Okay, I'll do that.", () => [me("Okay, I'll do that.")], { echo: "neutral" }])];
  },
  unchargeItems(player) {
    return [me("Can you uncharge my items for me?", "quiz"),
      npc("You don't want to keep the power of Guthix? That's strange. But yes, of course I can do this for you. Please be aware that you won't get anything in return, except the degraded item, and it will cost you tokens to have it charged again.", "confused"),
      me("Yes, I will keep that in mind."),
      npc("Good. In that case, just hand me the item from which you want the charge removed."),
      choose(
      ["I want to see what you're selling first.", () => [rewards(player)], { echo: false }],
      ["I still have more questions.", () => [...this.questions(player)], { echo: false }],
      ["Okay, I'll do that.", () => [], { echo: "neutral" }])];
  },
  degradingItems(player) {
    return [me("Why do all of your wares degrade? I have seen plenty of similar items in my days, but they all seem to last a lot longer than yours.", "quiz"),
      npc("A most accurate observation, my friend. But the other items you've come across in your travels most certainly have not been directly infused with the power emanating from the Fist of Guthix."),
      me("Umm... I suppose not. But wouldn't the power of Guthix have made the items stronger?", "confused"),
      npc("Why, yes, they have. Keeping a shop so close to the source of this power has resulted in the items being infused with energy. This makes them stronger than they normally would have been, but, unfortunately, they are hardly suitable vessels for such divine power. As they are being used, the power will be spent, and all that will remain is an empty, weakened shell. When this happens, just come back to me and I will gladly recharge them for you."),
      me("...For a small fee."),
      npc("Haha. Yes, my friend, for a small fee. The power of a god does not come cheaply, not even in small doses. If we were to give it out for free, we would run out of resources in an instant. Balance must be maintained.", "laugh"),
      me("Okay, I will keep that in mind. Thank you."),
      npc("Now, is there anything else I can help you with?"),
      choose(
      ["What are you selling?", () => [rewards(player)], { echo: "quiz" }],
      ["I have another question.", () => [...this.questions(player)], { echo: false }],
      ["I have to go now.", () => [me("Sorry, but I have to leave now. Goodbye.")], { echo: false }])];
  },
},
alran: {
  ...druid,
  theoryMenu(player) {
    return [choose(
      ["Getorix's theory.", () => [npc("Well, this is Getorix's silly theory. Listen to it, if you must."),
      npc("At the end of the God Wars, Guthix returned to Gielinor and was angered by the destruction caused by the other gods in their vanity and quest for power. So, maybe he punched the ground in anger, leaving an imprint of power on the ground that has lasted ever since."),
      npc("Because he was angry at the time, the power would have been tainted with aggression, which is why he left Fiara as a guardian, to make sure the power did not escape unfettered."),
      me("Do you believe this theory?", "quiz"),
      npc("No, I think it's rubbish; if it was true, that would mean Guthix's hand would be a very strange shape. The indentation in the centre of the cave doesn't look like a fist to me. Getorix has just let his imagination run away with him. My theory is better."),
      npc("Do you want to hear another theory?"),
      ...this.theoryMenu(player)], { echo: false }],
      ["Pontimer's theory.", () => [npc("This is Pontimer's personal delusion on the subject."),
      npc("After the God Wars, Guthix found something dangerous here and used his power to protect it."),
      me("What did he find?", "quiz"),
      npc("I don't know for certain, but it must be under that strange impression in the big cave. I think that mark is some sort of ward that Guthix has left to protect the site."),
      me("So where does the Fist of Guthix come into this, then?", "quiz"),
      npc("Exactly! That's what I told him. It just doesn't make sense. My theory makes much more sense."),
      npc("Do you want to hear another theory?"),
      ...this.theoryMenu(player)], { echo: false }],
      ["Alran's theory.", () => [npc("It seems I'm the only one around here who can see the truth."),
      npc("Guthix has left us a test. He deliberately created this site of power as a test of individual strength and balance."),
      npc("We do know that this place has existed from around the time of the God Wars, so maybe Guthix felt it was important to test one's strength against another in order to face the cruelties of war."),
      me("Does Guthix do that sort of thing? And you let anyone into the cave now.", "quiz"),
      npc("Of course, it wouldn't be balanced otherwise."),
      me("How do you know?", "quiz"),
      npc("I have interpreted the teachings of our Lord Guthix, and the cryptic words of Gaurdian Fiara."),
      me("'Interpreted' - you mean this is a guess?", "quiz"),
      npc("How dare you question my understanding of the ways of balance!", "angry"),
      npc("Do you want to hear another theory?"),
      ...this.theoryMenu(player)], { echo: false }],
      ["I'd better get going.", () => [], { echo: "neutral" }])];
  },
},
getorix: {
  ...druid,
  theoryMenu(player) {
    return [choose(
      ["Getorix's theory.", () => [npc("Well, this is definitely the truth. Don't believe what Alran and Pontimer tell you, they are just making it up."),
      npc("At the end of the God Wars, Guthix returned to Gielinor and was angered by the destruction caused by the other gods in their vanity and quest for power. So, maybe he punched the ground in anger, leaving an imprint of power on the ground that has lasted ever since."),
      npc("Because he was angry at the time, the power would have been tainted with aggression, which is why he left Fiara as a guardian, to make sure the power did not escape unfettered."),
      npc("Do you want to hear another theory?"),
      ...this.theoryMenu(player)], { echo: false }],
      ["Pontimer's theory.", () => [npc("This is Pontimer's personal delusion on the subject."),
      npc("After the God Wars, Guthix found something dangerous here and used his power to protect it."),
      me("What did he find?", "quiz"),
      npc("I don't know for certain, but it must be under that strange impression in the big cave. I think that mark is some sort of ward that Guthix has left to protect the site."),
      me("So where does the Fist of Guthix come into this, then?", "quiz"),
      npc("Exactly! That's what I told him. It doesn't make sense. My theory makes much more sense."),
      npc("Do you want to hear another theory?"),
      ...this.theoryMenu(player)], { echo: false }],
      ["Alran's theory.", () => [npc("This is what Alran thinks, for what it's worth...which isn't very much, if you ask me."),
      npc("Guthix has apparently left us a test. He deliberately created this site of power as a test of individual strength and balance."),
      me("Does Guthix do that sort of thing?", "quiz"),
      npc("Well, no! I agree with you entirely. This theory has so many holes that it makes no sense at all!"),
      npc("Do you want to hear another theory?"),
      ...this.theoryMenu(player)], { echo: false }],
      ["I'd better get going.", () => [], { echo: "neutral" }])];
  },
},
pontimer: {
  ...druid,
  theoryMenu(player) {
    return [choose(
      ["Getorix's theory.", () => [npc("Well, this is Getorix's silly theory. Listen to it, if you must."),
      npc("At the end of the God Wars, Guthix returned to Gielinor and was angered by the destruction caused by the other gods in their vanity and quest for power. So, maybe he punched the ground in anger, leaving an imprint of power on the ground that has lasted ever since."),
      npc("Because he was angry at the time, the power would have been tainted with aggression, which is why he left Fiara as a guardian, to make sure the power did not escape unfettered."),
      me("Do you believe this theory?", "quiz"),
      npc("No, I think it's rubbish; if it was true, that would mean Guthix's hand would be a very strange shape. The indentation in the centre of the cave doesn't look like a fist to me. Getorix has just let his imagination run away with him. My theory is better."),
      npc("Do you want to hear another theory?"),
      ...this.theoryMenu(player)], { echo: false }],
      ["Pontimer's theory.", () => [npc("If you want the true story, then this is it."),
      npc("After the God Wars, Guthix found something dangerous here and used his power to protect it."),
      me("What did he find?", "quiz"),
      npc("I don't know for certain, but it must be under that strange impression in the big cave. I think that mark is some sort of ward that Guthix has left to protect the site."),
      me("So where does the Fist of Guthix come into this, then?", "quiz"),
      npc("Hmmm. I'm not really sure. I think that when Fiara refers to the Fist of Guthix she is talking metaphorically about an abstract concept of fist-ness rather than the clenched right hand of Guthix itself."),
      me("That sounds a bit...made up to me."),
      npc("Why you impudent...bah. It's better than anything that Getorix and Alran can come up with, anyway.", "angry"),
      npc("Do you want to hear another theory?"),
      ...this.theoryMenu(player)], { echo: false }],
      ["Alran's theory.", () => [npc("This is what Alran thinks, for what it's worth...which isn't very much, if you ask me."),
      npc("Guthix has apparently left us a test. He deliberately created this site of power as a test of individual strength and balance."),
      me("Does Guthix do that sort of thing?", "quiz"),
      npc("Well, no! I agree with you entirely. This theory has so many holes that it makes no sense at all!"),
      npc("Do you want to hear another theory?"),
      ...this.theoryMenu(player)], { echo: false }],
      ["I'd better get going.", () => [], { echo: "neutral" }])];
  },
}
};
};
