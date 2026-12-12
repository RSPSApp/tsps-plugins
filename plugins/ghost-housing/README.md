# Ghost Housing

Ghost Housing adds purchasable homes to existing buildings. An administrator reviews a building's footprint and places its sale plaque. A player can buy the home, build and move Construction furniture, and run a six-listing market stall for guests. The furnished and public interiors share map coordinates. Visitors choose their view at the entrance, so vanilla shops, NPCs, and quests remain accessible.

## Install

Build the TSPS server and web client with the plugin support changes. Enable Construction, Doors, and Ladders on a members world. Upload the release ZIP from the server's Plugins panel and restart the server. [TSPS support PR](https://github.com/RSPSApp/tsps/pull/7778)

The ZIP installs the server plugin. Get the companion patch and shared transform from the matching Hub source tag. Apply them to the compatible TSPS source checkout and rebuild the web client for the property cutaway, view menus, and furniture placement controls. [Ghost Housing 1.0.0 source](https://github.com/RSPSApp/tsps-plugins/tree/ghost-housing-v1.0.0/plugins/ghost-housing)

Run these commands from the TSPS checkout root.

```sh
housing_package=/absolute/path/to/tsps-plugins/plugins/ghost-housing
git apply --check "$housing_package/ghost-housing-1.0.0-client.patch"
git apply "$housing_package/ghost-housing-1.0.0-client.patch"
cp "$housing_package/server/ghosthousing/Transform.GhostHousing.js" \
  client/game/plugins/ghosthousing/Transform.GhostHousing.js
```

The patched client enables the housing controls when the server advertises housing state. Ghost Housing requires the TSPS web client. The official RuneLite gateway omits its custom interfaces and furnished scenery.

## Register a home

1. Stand inside the building as Admin+ and enter `::homecreate`, or use **Register ownable building** on an exterior door.
2. Review each storey in the cutaway. Select a tile and use **Include** or **Exclude** to adjust the footprint. Doors, floor changes, balconies, and nearby excluded scenery are marked. Test unusual stairs, ladders, and rooftop access before listing a property. **Edit in world** shows the same footprint in the world, and `::housing review` reopens the cutaway.
3. Review the valuation and use **Add price modifier** if needed. Enter a signed percentage with a reason, such as `+50% Fairy ring outside`.
4. Choose **Use footprint**, position and rotate the plaque within 64 tiles of an entrance, then select **Create home**. Cancelling the draft leaves the property list untouched.

Admin+ can remove a registered property with `::homeclear` or the viewer's **Remove housing** action, and can force-disown or transfer ownership. These actions return the original owner's furniture. Creative mode bypasses Construction requirements and awards no Construction or Farming XP.

The package includes a sample above and around Thessalia's clothes shop in Varrock. Its public shop and rooftop agility course keep their normal routes. The sample's authored footprint is in `server/ghosthousing/data/properties.json`. In-game creations and removals use the housing save file.

## Buy, visit, and furnish

Read the sale plaque to inspect the property, owner, and price. Purchases draw coins from inventory. Valuation accounts for floor area, city access, nearby shops, and a bank. Base prices run from 50,000 to 10,000,000 coins.

Use an exterior entrance to enter the vanilla building or the existing furnished home. The right-click menu switches the exterior view. Inside a world home, select **Leave home** in House Options to return to an entrance. A guest can use the placed furniture and the market stall. Exterior scenery and street activity remain visible through the home view.

Select **Build furniture** in your home or open World homes with `::housing options`. Search the catalogue, change its sort order, preview a recipe, and use **Place furniture** to see where it will fit. Drag the placement handles to move or rotate it. Fine mode uses eighth-tile movement and five-degree turns. A red preview explains blocked placements. **Build** checks Construction requirements and consumes materials. You can reposition existing pieces without building them again.

Use **Remove** on an empty piece of furniture to pack it into a nontradeable item. Place the item again without paying construction costs. Doors, internal navigation, and solid footprints limit where furniture fits. One home supports up to 150 pieces and 384 scenery objects. Furnishings that depend on POH room layouts, including rooms for servants or combat arenas, require a traditional POH.

## Sell items from a market stall

Build **Market stall** in the Workshop catalogue at level 30 Construction with six oak planks, a saw, and a hammer. It has six display positions. Each shows the item model for one listing.

Use an item on your stall. Choose the quantity from the selected stack and enter the total lot price. Unstackable items use one position each. To revise a price, withdraw the existing listing and list it again. Guests browse the listings, read the quantity and total price, and confirm a purchase. Only eligible tradeable items can be listed. Iron accounts cannot trade through stalls.

A purchase moves the listed lot to the buyer's inventory and sends payment to the seller's bank. If the bank is full, make room and collect the pending proceeds from the stall or House Options. Withdraw all stock and collect pending proceeds before packing the stall. Outstanding stock and proceeds are returned when the property changes hands.

## Sell or disown a home

Use **Put up for sale**, **Cancel sale**, or **Disown home** in the property viewer. A completed resale pays the seller half the property's current valuation and returns furniture and storage contents. The buyer gets an empty interior. Disowning returns the contents without a house-price refund.

Use **Collect furniture returns** in House Options once there is room in the bank. Offline owners get the same deliveries when they return. Pending purchases and deliveries are stored with the housing registry for recovery.

Back up the registry with player save data. By default it lives in `data/saves/ghosthousing/state.json` relative to the TSPS server. If you already ran the prototype, set `GhostHousing:saveFile` to the existing registry, usually `data/ghosthousing/state.json`, before starting the Hub plugin. Disable the prototype plugin before installing the Hub release. Keep save files out of source control.

## Build and test

The package contains the CommonJS server source, authoring defaults, valuation data, and native plaque models. The build bundles the source and data into one Hub entry that imports Node built-ins. It uses esbuild from an installed TSPS source checkout. Run from the Hub repository root.

```sh
npm ci
node scripts/bundle-plugin.mjs /path/to/tsps ghost-housing server/GhostHousing.entry.js --local-source
python3 scripts/package-plugin.py ghost-housing
```

Regenerate plaque models with the TSPS model codec when the two sign designs change, then rebuild the bundle.

```sh
node plugins/ghost-housing/server/ghosthousing/data/signs.mjs /path/to/tsps
```

The stall UI unit tests run directly in the Hub checkout. The larger integration suite uses a built, compatible TSPS server and its game cache. Run it from that server's directory so the tests can load the native Construction plugins and cache data.

```sh
node --test plugins/ghost-housing/tests/ghost-housing-stall-interface.test.cjs
(cd /path/to/tsps/server && node --test /path/to/tsps-plugins/plugins/ghost-housing/tests/ghost-housing.test.cjs)
```
