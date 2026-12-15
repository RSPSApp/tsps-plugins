"use strict";

const { createHash } = require("node:crypto");
const { RECIPE_SCOPES, TOGGLES, CHAOS_TOGGLES, validateSettings } = require("./Settings.Randomizer");

const CODE_PREFIX = "R1-";
const CHAOS_CODE_PREFIX = "R2-";
const MAX_CODE_LENGTH = 80; // The native chatbox text prompt accepts up to 80 characters.
const SEED_BYTES = 16;
const FINGERPRINT_BYTES = 8;
const FLAGS_OFFSET = SEED_BYTES;
const FINGERPRINT_OFFSET = FLAGS_OFFSET + 2;
const HEADER_BYTES = FINGERPRINT_OFFSET + FINGERPRINT_BYTES;
const SCOPE_OFFSET = TOGGLES.length;
const BANDS_FLAG = 1 << (SCOPE_OFFSET + 2);
const REPLACE_FLAG = BANDS_FLAG << 1;
const WIDER_LOOT_FLAG = REPLACE_FLAG << 1;
const FLAGS_LIMIT = WIDER_LOOT_FLAG << 1;

const MAPPING_KEYS = ["recipes", "recipeBonuses", "loot", "rewards"];
// These positions are part of R1. Sorted custom skill IDs use the remaining positions.
const BUILTIN_SKILLS = [
  "agility", "construction", "cooking", "crafting", "farming", "firemaking", "fishing",
  "fletching", "herblore", "hunter", "mining", "runecrafting", "sailing", "slayer", "smithing",
  "thieving", "woodcutting",
];

function codeSkillIds(getSkillIds) {
  return [...BUILTIN_SKILLS, ...getSkillIds().filter(skill => !BUILTIN_SKILLS.includes(skill))];
}

function isSeed(seed) {
  return typeof seed === "string" && /^[a-f0-9]{32}$/.test(seed);
}

/** Bind both the exact rules and the generated mappings so a catalog change cannot silently reroll a share. */
function runFingerprint({ seed, settings, ...mappings }) {
  const keys = CHAOS_TOGGLES.some(key => settings[key]) ? [...MAPPING_KEYS, "npcTables"] : MAPPING_KEYS;
  const orderedMappings = keys.map(key => {
    const mapping = mappings[key] ?? {};
    return Object.keys(mapping).sort().map(entry => [entry, mapping[entry]]);
  });
  return createHash("sha256").update(JSON.stringify([seed, settings, orderedMappings]))
    .digest().subarray(0, FINGERPRINT_BYTES).toString("hex");
}

function encodeDisabledSkills(disabledSkills, getSkillIds) {
  if (disabledSkills.length === 0) return Buffer.alloc(0);
  const skills = codeSkillIds(getSkillIds);
  const indices = disabledSkills.map(skill => skills.indexOf(skill));
  if (indices.includes(-1)) return null;
  const bytes = Buffer.alloc(Math.floor(Math.max(...indices) / 8) + 1);
  for (const index of indices) bytes[index >>> 3] |= 1 << (index & 7);
  return bytes;
}

function decodeDisabledSkills(bytes, getSkillIds) {
  if (bytes.length === 0) return [];
  if (bytes.at(-1) === 0) return null;
  const skills = codeSkillIds(getSkillIds);
  const disabledSkills = [];
  for (let index = 0; index < bytes.length * 8; index++) {
    if (!(bytes[index >>> 3] & (1 << (index & 7)))) continue;
    if (index >= skills.length) return null;
    disabledSkills.push(skills[index]);
  }
  return disabledSkills;
}

function encodeRunCode(run, getSkillIds) {
  const settings = validateSettings(run?.settings);
  if (!settings || !isSeed(run.seed)) return null;
  const disabled = encodeDisabledSkills(settings.disabledSkills, getSkillIds);
  if (!disabled) return null;
  let flags = RECIPE_SCOPES.indexOf(settings.recipeScope) << SCOPE_OFFSET;
  for (const [index, toggle] of TOGGLES.entries()) {
    if (settings[toggle]) flags |= 1 << index;
  }
  if (settings.recipeLevels === "bands") flags |= BANDS_FLAG;
  if (settings.gatheringMode === "replace") flags |= REPLACE_FLAG;
  if (settings.lootBalance === "class") flags |= WIDER_LOOT_FLAG;

  const chaosFlags = CHAOS_TOGGLES.reduce((flags, key, index) => flags | (Number(settings[key] === true) << index), 0);
  const headerSize = HEADER_BYTES + Number(chaosFlags !== 0);
  const bytes = Buffer.alloc(headerSize + disabled.length);
  bytes.write(run.seed, 0, "hex");
  bytes.writeUInt16BE(flags, FLAGS_OFFSET);
  bytes.write(runFingerprint({ ...run, settings }), FINGERPRINT_OFFSET, "hex");
  if (chaosFlags) bytes.writeUInt8(chaosFlags, HEADER_BYTES);
  disabled.copy(bytes, headerSize);
  const code = (chaosFlags ? CHAOS_CODE_PREFIX : CODE_PREFIX) + bytes.toString("base64url");
  return code.length <= MAX_CODE_LENGTH ? code : null;
}

function decodeRunCode(input, getSkillIds) {
  if (typeof input !== "string") return null;
  const code = input.trim();
  const chaosCode = code.startsWith(CHAOS_CODE_PREFIX);
  if (code.length > MAX_CODE_LENGTH || (!chaosCode && !code.startsWith(CODE_PREFIX))) return null;
  const payload = code.slice(CODE_PREFIX.length);
  const bytes = Buffer.from(payload, "base64url");
  const headerSize = HEADER_BYTES + Number(chaosCode);
  if (bytes.length < headerSize || bytes.toString("base64url") !== payload) return null;

  const flags = bytes.readUInt16BE(FLAGS_OFFSET);
  if (flags >= FLAGS_LIMIT) return null;
  const chaosFlags = chaosCode ? bytes.readUInt8(HEADER_BYTES) : 0;
  if (chaosCode && (chaosFlags === 0 || chaosFlags >= (1 << CHAOS_TOGGLES.length))) return null;
  const chaos = Object.fromEntries(CHAOS_TOGGLES.map((key, index) => [key, Boolean(chaosFlags & (1 << index))]));
  const disabledSkills = decodeDisabledSkills(bytes.subarray(headerSize), getSkillIds);
  const toggles = Object.fromEntries(TOGGLES.map((toggle, index) => [toggle, Boolean(flags & (1 << index))]));
  const settings = validateSettings({
    ...toggles,
    ...chaos,
    disabledSkills,
    recipeScope: RECIPE_SCOPES[(flags >>> SCOPE_OFFSET) & 3],
    recipeLevels: flags & BANDS_FLAG ? "bands" : "exact",
    gatheringMode: flags & REPLACE_FLAG ? "replace" : "bonus",
    lootBalance: flags & WIDER_LOOT_FLAG ? "class" : "tier",
  });
  if (!settings) return null;
  return {
    seed: bytes.subarray(0, SEED_BYTES).toString("hex"),
    fingerprint: bytes.subarray(FINGERPRINT_OFFSET, HEADER_BYTES).toString("hex"),
    settings,
  };
}

module.exports = { decodeRunCode, encodeRunCode, isSeed, runFingerprint };
