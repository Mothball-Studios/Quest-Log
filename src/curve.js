/**
 * Quest Log — the one XP curve, used by both the hero and skills.
 *
 * Triangular while levels are cheap, then geometric so a 100-level track stays
 * reachable. Difficulty only scales the price; the shape is the same track.
 */

/** Difficulty multiplier: 1..10 eases in from 0.5x, 11..20 grows 0.1 per step. */
function getXpMultiplier(difficulty) {
  const diff = difficulty || 10;
  if (diff <= 10) return 0.5 + (diff - 1) / 18;
  return 1 + (diff - 10) * 0.1;
}

/**
 * @param {{name:string, triBase:number, expansionBase:number, growth:number,
 *          rate:number, threshold:number, maxLevel?:number}} cfg
 */
function makeCurve(cfg) {
  const { triBase, expansionBase, growth, rate, threshold } = cfg;
  const maxLevel = cfg.maxLevel || Infinity;

  function xpForLvl(lvl, difficulty = 10) {
    if (lvl <= 0) return 0;
    const mult = getXpMultiplier(difficulty);
    if (lvl <= threshold) {
      return Math.floor(((lvl * (lvl + 1)) / 2) * triBase * mult);
    }
    const ratio = Math.pow(rate, lvl - threshold);
    return Math.floor(expansionBase * mult + (growth * mult * (ratio - 1)) / (rate - 1));
  }

  /** Inverse of xpForLvl: the level a total XP amount has reached (1-based). */
  function levelFor(xp, difficulty = 10) {
    const value = xp || 0;
    let lo = 0;
    let hi = 1;
    while (hi < maxLevel && xpForLvl(hi, difficulty) <= value) {
      lo = hi;
      hi = Math.min(maxLevel, hi * 2);
      if (hi > 10000) break;
    }
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (xpForLvl(mid, difficulty) <= value) lo = mid;
      else hi = mid - 1;
    }
    return Math.min(maxLevel, lo + 1);
  }

  return { name: cfg.name, xpForLvl, levelFor };
}

module.exports = { getXpMultiplier, makeCurve };
