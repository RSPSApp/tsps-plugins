# Chunk Shade

Grays out the ground, scenery and NPCs of map squares you have not unlocked, on worlds that run the **Chunk Locker** server plugin. Other worlds look as usual.

- **Gray strength:** how much colour locked chunks lose. 0 turns the effect off.
- **Darkness:** how much darker they are.

It works on the WebGL and WebGPU renderers by adding a few lines to the scene shaders. With WebGPU, reload the page after turning it on for the first time. With WebGPU and 117 HD both on, HD takes the only scene shader slot and locked chunks keep their colour; use WebGL for both.

The plugin asks the game world `GET /api/chunk-locker/<your name>` every three seconds while you are logged in, and sends nothing else. Dungeons and instances never turn gray.

The idea comes from the RuneLite plugin Region Locker by slaytostay. No code is shared with it.

## Testing

`yarn plugin:test chunk-shade` checks the mask and the shader edits. In game: start a world with Chunk Locker, choose a start, and walk to a border.
