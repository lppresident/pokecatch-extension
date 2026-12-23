"use strict";

function summarizeLegendHistory(captures, pending) {
  const bySpecies = new Map();
  const rows = (records) => records.filter(({id}) => gameData.dex[id]?.legendary);
  const entryFor = (id) => {
    if (!bySpecies.has(id)) {
      bySpecies.set(id, {id, caught: 0, caughtTries: 0, pendingTries: 0, missingTries: 0});
    }
    return bySpecies.get(id);
  };
  for (const {id, tries} of rows(captures)) {
    const entry = entryFor(id);
    entry.caught++;
    if (tries === null) entry.missingTries++;
    else entry.caughtTries += tries;
  }
  for (const {id, tries} of rows(pending)) entryFor(id).pendingTries += tries;

  const species = [...bySpecies.values()].sort((a, b) =>
    (b.caughtTries + b.pendingTries) - (a.caughtTries + a.pendingTries) || a.id - b.id);
  return {
    species,
    caught: species.reduce((sum, row) => sum + row.caught, 0),
    caughtTries: species.reduce((sum, row) => sum + row.caughtTries, 0),
    pendingTries: species.reduce((sum, row) => sum + row.pendingTries, 0),
    missingTries: species.reduce((sum, row) => sum + row.missingTries, 0),
  };
}
