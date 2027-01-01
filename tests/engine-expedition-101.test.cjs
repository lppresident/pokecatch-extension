const assert = require("node:assert/strict");
const {test} = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "../extension");
const worker = fs.readFileSync(path.join(root, "simulation-worker.js"), "utf8");
const context = vm.createContext({console, self:{postMessage(){}}});
context.importScripts = (...files) => {
  for (const file of files) vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context, {filename:file});
};
const api = vm.runInContext(worker + `
  trials = 3;
  ({themes, expeditionBaselineMon, expeditionCachedSampleTask, estimateTask, undergroundRoute, fighter,
    expeditionThemeAudit, expeditionLootForecast, expeditionLootTotals, raidCloseTeamComparison, pkcDrainTask})
`, context, {filename:"simulation-worker.js"});
const plain = value => JSON.parse(JSON.stringify(value));

test("same seeds reuse only the exact ordered prefix up to the requested trial count", () => {
  const cache = new Map(), calls = [];
  const route = (seed, team) => { calls.push([seed, team.join(",")]); return seed + team[0]; };
  const run = (team, n, seed = 40, auto = false) => api.pkcDrainTask(
    api.expeditionCachedSampleTask(cache, ["dark", 721, 1, auto], route, team, team, n, seed));
  assert.deepEqual(plain(run([3, 6, 9], 2).clearedFloors), [43, 44]);
  assert.deepEqual(plain(run([3, 6, 9], 4).clearedFloors), [43, 44, 45, 46]);
  assert.deepEqual(plain(run([3, 6, 9], 1).clearedFloors), [43]);
  assert.deepEqual(calls, [[40, "3,6,9"], [41, "3,6,9"], [42, "3,6,9"], [43, "3,6,9"]]);
  assert.equal(run([9, 6, 3], 1).mean, 49);
  assert.equal(run([3, 6, 9], 1, 10).mean, 13);
  run([3, 6, 9], 1, 40, true);
  assert.equal(calls.length, 7);
});

test("mining projection applies the start-floor and alive modifiers at the floor 250 boundary", () => {
  const route = (_, _team, cleared) => {
    cleared(249, 3);
    cleared(250, 2);
    cleared(251, 1);
    return 251;
  };
  const {clearedFloors, miningMs} = api.pkcDrainTask(api.estimateTask(route, [], 2, 0, true, [1, 150, 250]));
  assert.deepEqual(plain(clearedFloors), [251, 251]);
  assert.deepEqual(plain(miningMs), [45000, 25000, 15000]);
  const loot = api.expeditionLootForecast(clearedFloors, [1, 150, 250], api.expeditionLootTotals(false), 0, miningMs);
  assert.deepEqual(plain(loot.map(row => row.miningMs)), [45000, 25000, 15000]);
  const actual = api.undergroundRoute("dark", 721, 1, true);
  const team = [3, 6, 9].map(id => api.fighter(api.expeditionBaselineMon(id)));
  const baseline = api.pkcDrainTask(api.estimateTask(actual, team, 3, 0, true));
  const traced = api.pkcDrainTask(api.estimateTask(actual, team, 3, 0, true, [1, 150]));
  assert.deepEqual(plain(traced.clearedFloors), plain(baseline.clearedFloors));
  assert.ok(traced.miningMs[0] > 0);
});

test("daily exclusion audit retains the real departure count and flags a lost departure", () => {
  const candidates = [3, 6, 9, 25, 65, 94].map(id => ({...api.expeditionBaselineMon(id), rosterIndex:id, expedition:true}));
  const keys = Object.keys(api.themes);
  const result = api.expeditionThemeAudit({candidates, remaining:1, bays:[{bay:0, busy:false, theme:"flooded"}],
    excludedThemes:keys.filter(key => !["flooded", "dark"].includes(key)), undergroundBest:50,
    undergroundPlates:false, dexEnd:151, autoSwitch:true}, false);
  assert.equal(result.scope, "daily");
  assert.equal(result.baseline.targetCount, 1);
  assert.equal(result.baseline.expectedRuns, 1);
  assert.equal(result.baseline.currentCount, 1);
  assert.ok(result.alternatives.every(row => row.targetCount === 1));
  const removed = result.alternatives.find(row => row.theme === "flooded");
  assert.equal(removed.expectedRuns, 0);
  assert.equal(removed.runDelta, -1);
  assert.equal(result.recommendation, null);
});

test("raid recheck is limited to close trial results", () => {
  const result = (wins, seconds) => ({wins, trials:100, clearSeconds:seconds});
  assert.equal(api.raidCloseTeamComparison(result(98, 35), result(100, 34)), true);
  assert.equal(api.raidCloseTeamComparison(result(100, 30), result(100, 60)), false);
  assert.equal(api.raidCloseTeamComparison(result(40, 35), result(95, 34)), false);
  assert.equal(api.raidCloseTeamComparison(result(0, null), result(0, null)), false);
});

test("team order is suggested only when both independent 24-trial blocks improve by at least one floor", () => {
  const run = (firstDelta, secondDelta) => vm.runInContext(`(() => {
    const originalEstimate = estimateTask;
    const candidates = [3,6,9].map(id => ({...expeditionBaselineMon(id), rosterIndex:id, expedition:true}));
    try {
      estimateTask = function* (_route, lineup, count, seed) {
        const alternate = lineup.map(unit=>unit.id).join(",") === "6,3,9";
        const delta = alternate ? (seed === 45000 ? ${firstDelta} : ${secondDelta}) : 0;
        return {mean:100+delta, clearedFloors:Array(count).fill(100+delta)};
      };
      return pkcDrainTask(expeditionOrderComparisonTask("dark",[3,6,9],candidates,151,false));
    } finally { estimateTask = originalEstimate; }
  })()`, context);
  assert.equal(run(0, 2), undefined);
  assert.equal(run(2, 0), undefined);
  const accepted = run(1, 1);
  assert.equal(accepted.trials, 48);
  assert.deepEqual(plain(accepted.rows[0].team), [3,6,9]);
  assert.deepEqual(plain(accepted.rows[1].team), [6,3,9]);
  assert.equal(accepted.rows[1].mean - accepted.rows[0].mean, 1);
});

test("interrupted expedition samples resume from their saved prefix without rerunning battles, including mining", () => {
  const result = vm.runInContext(`(() => {
    const messages = [], previousPost = self.postMessage;
    self.postMessage = m => messages.push(m);
    try {
      function setup() {
        const real = undergroundRoute("dark", 151, 1, true);
        let calls = 0;
        const route = (...args) => { calls++; return real(...args); };
        expeditionCheckpointRoutes.set(route, ["dark",151,1,true]);
        const team = [3,6,9].map(id => fighter(expeditionBaselineMon(id)));
        return {route, team, calls: () => calls};
      }
      // Complete an uninterrupted baseline.
      const baseline = setup();
      const expected = pkcDrainTask(estimateTask(baseline.route, baseline.team, 5, 17, true, [1,150]));
      expeditionCheckpointBegin({kind:"expedition-daily",requestId:1,expeditionResume:{groups:[]}});
      const first = setup();
      const task = estimateTask(first.route, first.team, 5, 17, true, [1,150]);
      task.next(); task.next(); task.next(); // two finished trials, third not started
      expeditionCheckpointFlush();
      const groups = messages.at(-1).expeditionCheckpoint;
      const firstCalls = first.calls();
      // New request and fresh fighter/route caches simulate tab reload or OS worker loss.
      expeditionCheckpointBegin({kind:"expedition-daily",requestId:2,expeditionResume:{groups}});
      const second = setup();
      const actual = pkcDrainTask(expeditionCachedSampleTask(new Map(), ["dark",151,1,true],
        second.route,[3,6,9],second.team,5,17,[1,150]));
      const secondCalls = second.calls();
      // Different fighter stats must not reuse the old sample prefix.
      expeditionCheckpointBegin({kind:"expedition-daily",requestId:3,expeditionResume:{groups}});
      const changed = setup();
      changed.team[0].stats.atk += 1;
      pkcDrainTask(estimateTask(changed.route,changed.team,5,17,true,[1,150]));
      return {expected, actual, firstCalls, secondCalls, changedCalls: changed.calls()};
    } finally { self.postMessage = previousPost; expeditionCheckpoint = null; }
  })()`, context);
  assert.equal(result.firstCalls, 2);
  assert.equal(result.secondCalls, 3, "only unfinished trials are run");
  assert.equal(result.changedCalls, 5, "different stats do not reuse samples");
  assert.deepEqual(plain(result.actual), plain(result.expected));
});

test("status-only conditional attack memoization matches exact selection at every relevant HP and status", () => {
  const result = vm.runInContext(`(() => {
    const attacker = fighter(expeditionBaselineMon(6)), defender = fighter(expeditionBaselineMon(9));
    // Synthetic learned move sets isolate discrete/status and continuous HP rules.
    const states = [null,"burn","poison","paralysis","sleep","freeze"];
    const actor = {unit:attacker,hp:attacker.hp,state:{effect:null}};
    const target = {unit:defender,hp:defender.hp,state:{effect:null}};
    let checked = 0;
    for (const moves of [
      [["normal","atk",70,1,"facade"],["water","spa",65,1,"brine"],["fire","spa",90,1,"flamethrower"]],
      [["fire","spa",150,1,"eruption"],["fire","spa",90,1,"flamethrower"]],
    ]) {
      const unit = {...attacker,moves};
      actor.unit = unit;
      for (const a of states) for (const b of states) for (const fraction of [1,.8,.5,.49,.1]) {
        actor.state.effect = a; target.state.effect = b;
        actor.hp = Math.max(1,Math.floor(attacker.hp*fraction));
        target.hp = Math.max(1,Math.floor(defender.hp*fraction));
        const actual = undergroundConditionalAttack(actor,target);
        const expected = bestAttack(actor.unit,target.unit,1,currentCombatEffects(actor,target));
        if (JSON.stringify(actual)!==JSON.stringify(expected)) return {error:[a,b,fraction,actual,expected]};
        checked++;
      }
    }
    return {checked};
  })()`,context);
  assert.equal(result.error,undefined);
  assert.equal(result.checked,360);
});
test("final verification reports individual completed samples rather than only completed teams", () => {
  const result = vm.runInContext(`(() => {
    const progress=[];
    const output=pkcDrainTask(expeditionCachedSampleTask(new Map(), ["dark",151,1,true],
      (seed)=>seed, [1,2,3], [], 25, 0, undefined, done=>progress.push(done)));
    return {progress,mean:output.mean};
  })()`,context);
  assert.deepEqual(plain(result.progress),[0,0,10,20,25]);
  assert.equal(result.mean,12);
});
