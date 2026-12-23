"use strict";

const towerHorizon = 500;

function towerRandom(key) {
  let hash = 2166136261;
  for (const char of key) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  let seed = (hash >>> 0) % 2147483647 || 1;
  return () => (seed = seed * 16807 % 2147483647) / 2147483647;
}

function towerShuffle(list, random) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function towerFloor(floor, week) {
  const rules = towerData.rules;
  const group = Math.floor((floor - 1) / rules.THEME_FLOORS);
  const types = towerShuffle(towerData.types, towerRandom(week + "|" + Math.floor(group / 9)))
    .slice(2 * (group % 9), 2 * (group % 9) + 2);
  const boss = floor % rules.BOSS_EVERY === 0;
  const level = Math.min(rules.LEVEL_MAX, Math.floor(rules.LEVEL_START + (floor - 1) * rules.LEVEL_STEP));
  const pool = towerData.pool.filter(([, speciesTypes]) => speciesTypes.some(type => types.includes(type)));
  const eligible = boss ? pool.sort((a, b) => b[2] - a[2]).slice(0, rules.BOSS_TOP) : pool;
  const enemies = towerShuffle(eligible, towerRandom(week + "|floor|" + floor)).slice(0, rules.SIZE);
  const {CURVE, BOSS, OVER_PT} = rules.RANKS;
  const next = CURVE.findIndex(([end]) => end >= floor);
  let points = 0;
  if (next !== 0) {
    const index = next < 0 ? CURVE.length - 1 : next;
    const [fromFloor, fromRank] = CURVE[index - 1];
    const [toFloor, toRank] = CURVE[index];
    points = Math.floor(fromRank + (floor - fromFloor) * (toRank - fromRank) / (toFloor - fromFloor)) + (boss ? BOSS : 0);
  }
  const ranks = Math.min(points, enemies.length * 5);
  const enemyLevel = Math.min(rules.LEVEL_MAX, level + (boss ? rules.BOSS_LEVEL : 0));
  return {level, types, boss, statMult: 1 + OVER_PT * (points - ranks), team: enemies.map(([id], i) =>
    [id, enemyLevel, Math.floor(ranks / enemies.length) + Number(i < ranks % enemies.length)])};
}

function towerArmy(roster) {
  const ranked = roster.map(mon => {
    const unit = fighter(mon);
    const strength = Object.values(unit.stats).reduce((sum, stat) => sum + stat, 0);
    return {mon, unit, strength};
  }).sort((a, b) => b.strength - a.strength);
  const arceusForms = [...new Set(roster.filter(mon => towerData.single[mon.id] === 493 && gameData.dex[mon.id])
    .map(mon => mon.id))].sort((a, b) => a - b);
  const used = new Set();
  return ranked.filter(({mon}) => {
    const species = towerData.single[mon.id] ?? mon.id;
    if (used.has(species)) return false;
    used.add(species);
    return true;
  }).map(entry => {
    // The chosen Arceus keeps its original level, rank, shiny bonus and taste.
    // Only its form/profile changes; weaker owned forms unlock alternate types.
    if (towerData.single[entry.mon.id] === 493 && arceusForms.length > 1) {
      entry.forms = new Map(arceusForms.map(id => [id, id === entry.mon.id ? entry.unit :
        fighter({...entry.mon, id, profile: gameData.dex[id]})]));
    }
    return entry;
  });
}

// Native tower form selection runs independently of the auto-switch setting.
function towerChooseForm(forms, current, foes, score) {
  if (!forms || !foes.length) return current;
  const value = id => foes.reduce((sum, foe) => sum + score(id, foe), 0) / foes.length;
  let best = current, bestScore = value(current) + .05;
  for (const id of forms.keys()) {
    if (id === current) continue;
    const next = value(id);
    if (next > bestScore) { best = id; bestScore = next; }
  }
  return best;
}

function towerBenchmarks(roster, {week, autoSwitch}, count, report) {
  const army = towerArmy(roster);
  const finished = [];
  const floorCache = new Map();
  function getFloor(floor) {
    if (floorCache.has(floor)) return floorCache.get(floor);
    const definition = towerFloor(floor, week);
    const enemies = definition.team.map(([id, level, rank]) => {
      const unit = fighter({id, level, rank, profile: gameData.dex[id], statMult: definition.statMult});
      return {unit, pairs: new Map()};
    });
    const cached = {...definition, enemies};
    floorCache.set(floor, cached);
    return cached;
  }
  for (let trial = 0; trial < count && army.length; trial++) {
    if (trial % 5 === 0) report(0, trial, count);
    const random = dice((trial + 1) * 130363);
    const hp = army.map(({unit}) => unit.hp);
    const activeForms = army.map(({mon}) => mon.id);
    const playerUnit = i => army[i].forms?.get(activeForms[i]) ?? army[i].unit;
    let floor = 1;
    for (; floor <= towerHorizon; floor++) {
      const {level, enemies} = getFloor(floor);
      const foeHp = enemies.map(({unit}) => unit.hp);
      const slots = random() < .3 ? 2 : 1;
      function pair(enemy, ally, form = activeForms[ally]) {
        const {unit, pairs} = enemies[enemy];
        const key = ally + ":" + form;
        if (!pairs.has(key)) {
          const player = army[ally].forms?.get(form) ?? army[ally].unit;
          const outgoing = bestAttack(player, unit);
          const incoming = bestAttack(unit, player, .9);
          pairs.set(key, {outgoing, incoming, score: switchScore(player, unit, outgoing, bestAttack(unit, player))});
        }
        return pairs.get(key);
      }
      let calm = 0;
      for (let round = 0; round < 180 && calm < 8; round++) {
        const foes = enemies.flatMap((_, i) => foeHp[i] > 0 ? [i] : []).slice(0, slots);
        let allies = [];
        for (let i = 0; i < army.length && allies.length < 6; i++) {
          if (hp[i] > 0 && army[i].mon.level >= level - towerData.rules.MARGIN) allies.push(i);
        }
        if (!foes.length || !allies.length) break;
        for (const i of allies) {
          activeForms[i] = towerChooseForm(army[i].forms, activeForms[i], foes,
            (form, foe) => pair(foe, i, form).score);
          hp[i] = Math.min(hp[i], playerUnit(i).hp);
        }
        if (autoSwitch) {
          const score = i => foes.reduce((total, foe) => total + pair(foe, i).score, 0);
          allies.sort((a, b) => score(b) - score(a));
        }
        allies = allies.slice(0, slots);
        const turns = [...allies.map(i => ({i, ally: true, speed: playerUnit(i).stats.spe})),
          ...foes.map(i => ({i, ally: false, speed: enemies[i].unit.stats.spe}))].sort((a, b) => b.speed - a.speed);
        let hitAny = false;
        for (const {i, ally} of turns) {
          if (ally ? hp[i] <= 0 : foeHp[i] <= 0) continue;
          const targets = ally ? foes.filter(j => foeHp[j] > 0) : allies.filter(j => hp[j] > 0);
          if (!targets.length) continue;
          const target = ally ? targets.reduce((best, j) =>
            pair(j, i).outgoing.damage / foeHp[j] > pair(best, i).outgoing.damage / foeHp[best] ? j : best)
            : targets[Math.floor(random() * targets.length)];
          const hit = damage(ally ? pair(target, i).outgoing : pair(i, target).incoming, random, null);
          if (ally) foeHp[target] -= hit;
          else hp[target] -= hit;
          hitAny ||= hit > 0;
        }
        calm = hitAny ? 0 : calm + 1;
      }
      if (foeHp.some(value => value > 0)) break;
    }
    finished.push(floor - 1);
  }
  finished.sort((a, b) => a - b);
  const first = army.filter(({mon}) => mon.level >= towerData.rules.LEVEL_START - towerData.rules.MARGIN).slice(0, 6).map(({mon}) => mon.rosterIndex);
  const at = p => finished[Math.floor((finished.length - 1) * p)] ?? 0;
  const mean = finished.reduce((sum, floor) => sum + floor, 0) / (finished.length || 1);
  const next = Math.min(towerHorizon, at(.5) + 1);
  return {mean, low: at(.1), median: at(.5), high: at(.9), total: army.length, first,
    week, limit: towerHorizon, ceilingHits: finished.filter(floor => floor === towerHorizon).length,
    milestones: [80, 100, 150, 165, 200].map(floor => ({floor, clears: finished.filter(n => n >= floor).length})),
    next: {floor: next, team: towerFloor(next, week).team}, trials: finished.length};
}

