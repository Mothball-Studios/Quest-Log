/**
 * Quest Log — the hero: XP curve, level, coins, rewards.
 * Owns the `profile` slice of data.json via storage. Does not write quests/habits/skills.
 */

const { loadDomain, saveDomain } = require("./storage");
const { getXpMultiplier, makeCurve } = require("./curve");

const DOMAIN = "profile";

/** Hero track: cheap to level 15, then 1.2x a level up to five figures. */
const curve = makeCurve({
  name: "hero",
  triBase: 1000,
  expansionBase: 120000,
  growth: 16000,
  rate: 1.2,
  threshold: 15,
});

const getXpForLvl = curve.xpForLvl;
const getLevel = curve.levelFor;

const DEFAULT_PROFILE = Object.freeze({
  heroName: "Hero",
  currentXp: 0,
  questsCompleted: 0,
  coins: 0,
  rewards: [],
});

function generateXpCurveTable(difficulty = 10, maxLevel = 5) {
  const table = [];
  let prev = 0;
  for (let level = 1; level <= maxLevel; level++) {
    const totalXp = getXpForLvl(level, difficulty);
    table.push({ level, totalXp, deltaXp: totalXp - prev });
    prev = totalXp;
  }
  return table;
}

function normalizeProfile(raw) {
  const base = { ...DEFAULT_PROFILE, rewards: [] };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  if (raw.heroName !== undefined) {
    base.heroName = String(raw.heroName).trim() || DEFAULT_PROFILE.heroName;
  }
  for (const key of ["currentXp", "questsCompleted", "coins"]) {
    if (raw[key] !== undefined) base[key] = Math.max(0, Number(raw[key]) || 0);
  }
  if (Array.isArray(raw.rewards)) base.rewards = raw.rewards;
  return base;
}

async function loadProfile(plugin) {
  return normalizeProfile(await loadDomain(plugin, DOMAIN));
}

async function saveProfile(plugin, profile) {
  const normalized = normalizeProfile(profile);
  await saveDomain(plugin, DOMAIN, normalized);
  return normalized;
}

/**
 * Award hero XP (and optional coins). Returns { profile, leveledUp, levelBefore, levelAfter }.
 * Does not touch skills — the caller awards those separately.
 */
async function awardXp(plugin, xp, opts = {}) {
  const amount = Math.max(0, Number(xp) || 0);
  const difficulty = opts.difficulty != null ? Number(opts.difficulty) : 10;
  const profile = await loadProfile(plugin);
  const levelBefore = getLevel(profile.currentXp, difficulty);
  profile.currentXp += amount;
  if (opts.grantCoins && amount > 0) {
    profile.coins += Math.max(1, Math.min(50, Math.round(amount / 10000)));
  }
  const levelAfter = getLevel(profile.currentXp, difficulty);
  if (levelAfter > levelBefore) profile.coins += levelAfter * 10;
  await saveProfile(plugin, profile);
  return {
    profile,
    leveledUp: levelAfter > levelBefore,
    levelBefore,
    levelAfter,
  };
}

module.exports = {
  DOMAIN,
  DEFAULT_PROFILE,
  getXpMultiplier,
  getXpForLvl,
  getLevel,
  generateXpCurveTable,
  normalizeProfile,
  loadProfile,
  saveProfile,
  awardXp,
};
