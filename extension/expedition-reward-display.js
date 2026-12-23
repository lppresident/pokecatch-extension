"use strict";

const expeditionGeodeNames = ["흔함 원석", "조금 드묾 원석", "드묾 원석", "전설의 원석", "지존의 원석"];
const expeditionGeodeIcons = ["geode-common", "geode-uncommon", "geode-rare", "geode-legendary", "geode-mega"];
const expeditionFossils = {138: "helix-fossil", 140: "dome-fossil", 142: "old-amber", 345: "root-fossil", 347: "claw-fossil",
  408: "skull-fossil", 410: "armor-fossil", 564: "cover-fossil", 566: "plume-fossil", 696: "jaw-fossil", 698: "sail-fossil"};
const expeditionPlateTypes = {normal: "노말", fire: "불꽃", water: "물", electric: "전기", grass: "풀", ice: "얼음",
  fighting: "격투", poison: "독", ground: "땅", flying: "비행", psychic: "에스퍼", bug: "벌레",
  rock: "바위", ghost: "고스트", dragon: "드래곤", dark: "악", steel: "강철", fairy: "페어리"};

function describeExpeditionReward({kind, key, count}) {
  const iconKey = kind === "geode" ? expeditionGeodeIcons[key] : kind === "shards" ? "event-shard"
    : kind === "plate" ? "plate-" + key : kind === "fossil" ? expeditionFossils[key] : kind === "item" ? key : null;
  const name = kind === "money" ? "골드" : kind === "shards" ? "조각" : kind === "geode" ? expeditionGeodeNames[key]
    : kind === "plate" ? (expeditionPlateTypes[key] ?? key) + " 플레이트"
      : farmMeterItemNames[iconKey] ?? (typeof farmItemNames !== "undefined" ? farmItemNames[iconKey] : null) ?? iconKey;
  return {kind, key, count, name: name ?? String(key), iconKey};
}
