# Skilling Contracts

**Author: Luka.** The server plugin was supplied by Luka from his TSPS fork (commit `abe8043af`).

Adds daily, weekly, and monthly skilling contracts, with contract pass XP and satchel rewards. Install the server ZIP from the Plugins panel and restart the server. Player-local reset times require Luka's compatible fork client.

Contracts, the monthly satchel and the pass season only move on to a later day, week or month. After a change of time zone the current contracts can last up to 28 hours longer, but no set is paid twice.

Set the `TSPS_ADDON_DATA` environment variable to a folder to have the server write the list of possible contracts there as `contracts-catalogue.json` at startup. Without it, nothing is written.
