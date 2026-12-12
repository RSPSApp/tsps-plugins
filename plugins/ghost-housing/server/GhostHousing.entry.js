"use strict";
const SAVE_FILE_KEY="GhostHousing:saveFile";
const config={
  [SAVE_FILE_KEY]:{type:"string",default:"data/saves/ghosthousing/state.json",label:"Housing save file",help:"Persistent ownership, authored properties and furniture."},
};

module.exports={
  name:"GhostHousing",
  description:"Buy and furnish homes in existing buildings, visit shared interiors, and sell items from player-run market stalls.",
  members:true,
  dependsOn:["Construction","Ladders","Doors"],
  config,
  register(api){require("./ghosthousing/Runtime.GhostHousing").attach(api,SAVE_FILE_KEY,config[SAVE_FILE_KEY].default);},
};
