# Real Weather

Regional weather, changing daylight, wet terrain, snow cover and interactive ground mist.

## Shared world weather

Install the Real Weather server package from the Plugin Hub to use shared weather.
The existing `RealWeather:shared` and `RealWeather:preset` settings still apply.

A world can share its weather (TSPS `docs/real-weather.md`, the server's Real Weather plugin and its
"Shared weather" setting). On such a world the plugin takes the settings that shape the forecast and
the clock from its defaults instead of yours: season, change interval, forecast mode, the pattern
toggles, regional logic, the time mode and the day/night cycle length. Everyone in a region then
sees the same weather.

- **One clock.** The day/night cycle is read from the wall clock (`sharedCycleHour`), so two players
  who logged in at different times, in different time zones, are at the same hour.
- **A world weather is the weather everywhere.** When the world sets one ("World weather", or an
  event), the pattern toggles and the regional filter are set aside: a blizzard shows in the desert.
  While the world follows the forecast, the regional filter stays on.
- **The panel shows what the world decides.** Those settings are disabled with "Set by this world.",
  and the status line reads "Following this world's forecast" or "Weather set by this world".
- **Nothing of yours is changed.** Your saved settings are not written to. When the world stops
  sharing, they are what you see again.

Quality, fog, sounds and reduced effects stay under your control. A host can require Real Weather
under **Client → Required plugins** for the visit. Otherwise you can turn it on or off yourself.

The server sends the forecast settings on the `real-weather` plugin channel. Enabling the plugin
while logged in sends a read-only `{ type: "get" }` request for the current settings. Hopping,
logging out or disabling the plugin clears the override.
