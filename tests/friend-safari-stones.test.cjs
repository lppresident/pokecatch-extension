const {test} = require("node:test");
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname,"..");
const roster = readFileSync(path.join(root,"extension/roster.js"),"utf8");
const data = readFileSync(path.join(root,"extension/adventure-item-data.js"),"utf8");

function dropsAt(dayIndex, hour, chapter=101) {
  const timestamp = (dayIndex * 24 + hour) * 3600000;
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [timestamp])); }
    static now() { return timestamp; }
    getHours() { return this.getUTCHours(); }
  }
  const save = {
    mons: [], team: [], dex: {}, mega: {}, under: {slots:[]},
    adv: {chapter, unlocked:110, badges:[], node:0, nodes:[{type:"wild",name:"Safari des Amis"}]},
  };
  const scope = vm.createContext({
    Date:Clock, Intl, console, setTimeout, clearTimeout, URLSearchParams,
    location:{origin:"https://pokecatch-online.app"},
    localStorage:{getItem:key=>key==="gachamon-save-v1"?JSON.stringify(save):null},
    document:{querySelector: selector=>selector==="#screen-adventure.active"?{}:null,
      querySelectorAll:()=>[], getElementById:()=>null},
    window:{},
  });
  const drops = vm.runInContext(data+"\n"+roster+`
    readGameRoster({}, [], null, {}, null, false, null, {}, adventureItemData).adventureRewards.drops
  `,scope);
  return Array.from(drops).flatMap(row=>Array.from(row.keys));
}

test("Friend Safari stone hints require nighttime and a matching current rotation", () => {
  const rotationBlock=18*1160;
  assert.deepEqual(dropsAt(rotationBlock+6,20),["mawilite"]);
  assert.deepEqual(dropsAt(rotationBlock+16,20),["mawilite"]);
  assert.deepEqual(dropsAt(rotationBlock+6,12),[]);
  assert.deepEqual(dropsAt(rotationBlock+8,20),[]);
  assert.deepEqual(dropsAt(rotationBlock+7,20),["tyranitarite"]);
  assert.ok(dropsAt(rotationBlock+8,12,32).includes("mawilite"));
});
