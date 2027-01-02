"use strict";

// This function runs in the isolated world of the active game tab.
function readGameRoster(zoneRegions = {}, regionProgress = [], shinyDex = null, megaRaids = {}, knownContext = null,
  revealExpeditions = false, preferredDailyRegion = null, leagueStarts = {}, adventureItems = {}, showMegaRotation = false, rotationOnly = false, pinnedSimulation = null, contextOnly = false, watchTrade = false) {
  const gameOrigins = ["https://pokecatch-online.app", "https://pokecatch-online.netlify.app"];
  if (!gameOrigins.includes(location.origin)) return { error: "포케캐치 게임 탭을 열어 주세요." };

  const raw = localStorage.getItem("gachamon-save-v1");
  if (!raw) return { error: "저장된 게임을 찾지 못했어요." };

  const state = JSON.parse(raw);
  const packed = state?.fmt === 2;
  const roster = packed ? state?.mz?.m : state?.mons;
  if (!Array.isArray(roster)) return { error: "이 저장 형식은 아직 지원하지 않아요." };
  // In the Pokémon roster, egg is hatch-origin metadata, not an unhatched
  // egg. Unhatched eggs are managed separately by the game. Do not exclude
  // roster members on this flag when counting ownership or checking eligibility.
  if (rotationOnly) return {megaRotation: readMegaRotation(readMapStoneContext())};

  // Game panels stay mounted when another tab opens; only use the active view.
  const picker = document.querySelector("#evt-pick.open");
  const eliteHeader = picker?.querySelector("#evt-pick-head:has(.evt-legends)");
  const teamHeader = picker?.querySelector("#evt-pick-head");
  const underground = document.querySelector("#screen-underground.active");
  const eliteDetail = document.querySelector("#screen-map.active .mp-det.lz-elite");
  const zoneDetail = document.querySelector("#screen-map.active .mp-det:has([data-lz-moves])");
  const raidView = document.querySelector("#screen-raid.active");
  const drawer = document.querySelector(".mvd-root .mvd.boss");
  const adventure = (document.querySelector("#screen-adventure.active") || document.querySelector("#screen-team.active")) ? state.adv : null;
  const normalAdventure = adventure && !adventure.zone && !adventure.event && !adventure.league && !adventure.tower;
  const battle = adventure?.zone?.elite ? adventure.zone : null;
  const readTier = (detail) => Number(detail?.querySelector("button[data-zone][data-tier]")?.dataset.tier) || null;
  const eliteViewTier = readTier(eliteDetail);
  const readLevel = (element) => {
    const level = Number(element?.textContent.match(/\d+/)?.[0]);
    return level >= 1 && level <= 100 ? level : 100;
  };
  const gameDayFormat = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
  });
  const gameDay = date => Object.fromEntries(gameDayFormat.formatToParts(date).map(({type, value}) => [type, value]));
  // Native Clock stores a corrected absolute timestamp, not an offset.
  let gameClock = Date.now();
  try {
    const nativeClock = Number(localStorage.getItem("pokecatch.clock"));
    if (Number.isFinite(nativeClock) && nativeClock >= 946684800000 && nativeClock < 4102444800000) gameClock = nativeClock;
  } catch {}
  const parts = gameDay(gameClock);
  const today = `${parts.year}-${parts.month}-${parts.day}`;
  const friendLendClock = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(gameClock).split(":").map(Number);
  const friendLendResetMinutes = Math.max(0, 24 * 60 - (friendLendClock[0] * 60 + friendLendClock[1]));

  // Friend & friend-lend state (game: a.FriendLend / a.FriendGifts, save key S.fl).
  // The friends list itself only lives in the game's cloud session; the save keeps
  // copies (kept loot), used/under/raid day locks and local friendship points.
  const friendLendRules = {
    LEVELS: [1, 15, 40, 80], BONUS: [1.03, 1.06, 1.1, 1.15], LOOT: [0.03, 0.06, 0.1, 0.15],
    SHINY_EGG: 0.01, MAX_LENT: 4, RAID_OWN: 2, RAID_LENT: 4,
  };
  // v0.6.331 night bonus (ghost/dark +10%): only legendary zones that open at night or on
  // the moon (484 펄기아 · 644 제크로무 · 64801 메로엣타 스텝폼 · 717 이벨타르 · 488 크레세리아 · 491 다크라이 · 492 쉐이미).
  const nightLegendZones = new Set([484, 644, 64801, 717, 488, 491, 492]);
  // formBase fallback for Mega ids when shinyDex isn't passed (inline readers).
  const friendLendMegaBase = {70031:3,70061:6,70062:6,70091:9,70151:15,70181:18,70651:65,70801:80,70941:94,71001:710,71002:710,71003:710,71101:711,71102:711,71103:711,71151:115,71271:127,71301:130,71421:142,71501:150,71502:150,71811:181,72001:720,72081:208,72121:212,72141:214,72291:229,72481:248,72541:254,72571:257,72601:260,72821:282,73021:302,73031:303,73061:306,73081:308,73101:310,73191:319,73231:323,73341:334,73541:354,73591:359,73621:362,73731:373,73761:376,73801:380,73811:381,73821:382,73831:383,73841:384,74281:428,74451:445,74481:448,74601:460,74751:475,75311:531,77191:719};
  const friendLendDefaultProgress = [[151, 13, "Maître", "Blue"], [251, 29, "Maître Johto", "Peter"],
    [386, 47, "Maître Hoenn", "Pierre Rochard"], [493, 64, "Maître Sinnoh", "Cynthia"],
    [649, 82, "Maître Unys", "Ghetis"], [721, 100, "Maître Kalos", "Dianthéa"]];
  const friendLendProgress = Array.isArray(regionProgress) && regionProgress.length ? regionProgress : friendLendDefaultProgress;
  const friendLendRegionKeys = ["kanto", "johto", "hoenn", "sinnoh", "unova", "kalos"];
  function friendLendLevel(points) {
    const value = Math.max(0, Math.floor(Number(points) || 0));
    let level = 0;
    for (const need of friendLendRules.LEVELS) if (value >= need) level++;
    return level;
  }
  // a.Game.regionDone: chapter unlocked, champion badge owned, or paid leader (last region).
  function friendLendRegionDone(region) {
    const index = friendLendRegionKeys.indexOf(region);
    const row = index >= 0 ? friendLendProgress[index] : null;
    if (!row) return false;
    const [, chapter, badge, leader] = row;
    const adv = state.adv ?? {};
    const lastChapter = friendLendProgress[friendLendProgress.length - 1][1];
    return Number(adv.unlocked) > chapter || Boolean(badge && adv.badges?.includes(badge)) ||
      Boolean(chapter === lastChapter && leader && adv.paidLeaders?.[`${chapter}:${leader}`]);
  }
  // a.Game.isLegend: legendary or mythical species (forms resolve to their base species).
  const friendLendLegendary = new Set([144,145,146,150,151,243,244,245,249,250,251,377,378,379,380,381,382,383,384,385,386,480,481,482,483,484,485,486,487,488,489,490,491,492,493,494,638,639,640,641,642,643,644,645,646,647,648,649,716,717,718,719,720,721]);
  function friendLendBaseOf(id) {
    return shinyDex?.formBase?.[id] ?? friendLendMegaBase[id] ?? (id >= 10000 ? Math.floor(id / 100) : id);
  }
  function friendLendRegionOf(id) {
    const base = friendLendBaseOf(id);
    const index = friendLendProgress.findIndex(([end]) => base <= end);
    return index >= 0 ? friendLendRegionKeys[index] ?? null : null;
  }
  const rawFriendLend = state.fl && typeof state.fl === "object" ? state.fl : null;
  const friendLendDayFresh = Boolean(rawFriendLend) && rawFriendLend.day === today;
  // a.FriendLend.st() resets used/under/raid when S.fl.day is not today (Europe/Paris).
  const friendLendUsed = friendLendDayFresh && rawFriendLend.used && typeof rawFriendLend.used === "object" ? {...rawFriendLend.used} : {};
  const friendLendUnder = friendLendDayFresh && rawFriendLend.under && typeof rawFriendLend.under === "object" ? rawFriendLend.under : {};
  const friendLendSteps = rawFriendLend?.steps && typeof rawFriendLend.steps === "object" ? rawFriendLend.steps : {};
  const friendLendFp = rawFriendLend?.fp && typeof rawFriendLend.fp === "object" ? rawFriendLend.fp : {};
  const friendLendRaidDone = friendLendDayFresh && Number(rawFriendLend.raid) > 0;
  // ---- Live friend-lend roster collection (v0.4.58) ---------------------------------
  // S.fl.copies only keeps copies already placed into a team. The full list of
  // friends' lent Pokémon (levels, ranks, friendship level, cooldown state) lives
  // in the cloud friends list and in the "친구가 빌려준 포켓몬" picker DOM. Collect it
  // read-only whenever that picker (or the friends tab) is visible, persist it in
  // localStorage and merge it with the saved copies.
  const FRIEND_LEND_CACHE_KEY = "pkcg-friend-lend-v1";
  const FRIEND_LEND_GAME_FRIENDS_KEY = "pokecatch-cloud-friends";
  const friendLendRankNames = ["", "I", "II", "III", "IV", "V"];
  function friendLendReadCache() {
    try {
      const raw = localStorage.getItem(FRIEND_LEND_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || parsed.v !== 1) return null;
      return {
        v: 1, updatedAt: Number(parsed.updatedAt) || 0, source: String(parsed.source ?? ""),
        offers: Array.isArray(parsed.offers) ? parsed.offers.filter((entry) => entry && typeof entry === "object" && typeof entry.uid === "string") : [],
        friends: parsed.friends && typeof parsed.friends === "object" ? parsed.friends : {},
        snapshot: parsed.snapshot && Array.isArray(parsed.snapshot.offers) && Number.isFinite(parsed.snapshot.at) ? parsed.snapshot : null,
      };
    } catch { return null; }
  }
  function friendLendWriteCache(cache) {
    try { localStorage.setItem(FRIEND_LEND_CACHE_KEY, JSON.stringify(cache)); } catch {}
  }
  // Game (SOLO): Cloud writes localStorage["pokecatch-cloud-friends"] = {user, at, friends:[...]}
  // after cloud_load / friends_list. Each accepted friend's lend[] carries {u,id,level,shiny?,sb?,rank?,taste?}
  // with the owner's shiny-dex bonus (sb 0..20), even for Pokémon never placed in a team.
  function friendLendReadGameFriends() {
    try {
      const raw = localStorage.getItem(FRIEND_LEND_GAME_FRIENDS_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
      if (!Array.isArray(parsed.friends) || typeof parsed.user !== "string" || !parsed.user) return null;
      // Reject a cache left behind by another signed-in account (game _r() checks user too).
      try {
        const cloudUser = JSON.parse(localStorage.getItem("pokecatch-cloud-user") || "null");
        if (cloudUser && typeof cloudUser === "object" && typeof cloudUser.user === "string" && cloudUser.user &&
          cloudUser.user !== parsed.user) return null;
      } catch {}
      const at = Number(parsed.at);
      return {at: Number.isFinite(at) ? at : 0, user: parsed.user, friends: parsed.friends};
    } catch { return null; }
  }
  // Same freshness rule as the game's _r(): under 60 minutes and the same Europe/Paris day.
  function friendLendGameCacheFresh(at) {
    if (!Number.isFinite(at) || at <= 0) return false;
    if (Math.abs(Date.now() - at) >= 60 * 60 * 1000) return false;
    try {
      const format = new Intl.DateTimeFormat("en-CA", {timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit"});
      return format.format(at + gameClock - Date.now()) === format.format(gameClock);
    } catch { return false; }
  }
  function friendLendLevelFromName(name) {
    const text = String(name ?? "").trim().toLowerCase();
    if (!text || text === "amis") return 0;
    const names = [
      ["좋은 친구", "good friend", "bon ami"],
      ["단짝 친구", "great friend", "super ami"],
      ["울트라 친구", "ultra friend", "très bon ami", "tres bon ami"],
      ["베스트 친구", "베스트 프렌드", "best friend", "meilleur ami"],
    ];
    const index = names.findIndex((list) => list.some((entry) => text === entry || text.startsWith(entry)));
    return index >= 0 ? Math.min(friendLendRules.LEVELS.length, index + 1) : 0;
  }
  function friendLendLevelFromLoot(lootHint) {
    if (lootHint == null || !Number.isFinite(Number(lootHint))) return 0;
    const percent = Math.round(Number(lootHint) * 100);
    const index = friendLendRules.LOOT.findIndex((value) => Math.abs(value * 100 - percent) < 0.5);
    return index >= 0 ? index + 1 : 0;
  }
  // Game v0.6.331 friend gauge markup: `.fg-g` (or `fg-g max` / `fg-g l0`) with
  // `.fg-hb > span` printing FriendGifts.level(); no numeric fg-gN classes exist.
  function friendLendGroupLevel(element, levelName = "", lootHint = null) {
    const className = String(element?.className ?? "");
    const badge = String(element?.querySelector?.(".fg-hb > span")?.textContent ?? "").trim();
    if (/^\d+$/.test(badge)) return Math.min(friendLendRules.LEVELS.length, Math.max(0, Number(badge)));
    if (/(?:^|\s)fg-g(?:\s|$)/.test(className) && /(?:^|\s)l0(?:\s|$)/.test(className)) return 0;
    if (/(?:^|\s)fg-g(?:\s|$)/.test(className) && /(?:^|\s)max(?:\s|$)/.test(className)) return friendLendRules.LEVELS.length;
    const match = className.match(/fg-g(\d)/);
    if (match) return Math.min(friendLendRules.LEVELS.length, Number(match[1]));
    const named = friendLendLevelFromName(levelName || element?.querySelector?.("b, .fg-nm")?.textContent || "");
    if (named) return named;
    const fromLoot = friendLendLevelFromLoot(lootHint);
    if (fromLoot) return fromLoot;
    return 0;
  }
  function friendLendScrapeDom() {
    const offers = [], friends = {}, used = [];
    let pickerFound = false;
    const spriteOf = (image) => {
      const source = image?.getAttribute?.("src") ?? "";
      const match = source.match(/(?:^|\/)pokemon\/(?:art\/|anim\/)?(shiny\/)?(?:still\/)?(\d+)\.(?:png|gif|webp)(?:[?#].*)?$/);
      return {id: Number(image?.dataset?.id) || (match ? Number(match[2]) : 0), shiny: Boolean(match && match[1])};
    };
    const lend = document.querySelector?.("#evt-lend");
    const pickerOpen = Boolean(document.querySelector?.("#evt-pick.open"));
    if (lend && !lend.hidden) {
      for (const head of lend.querySelectorAll?.(".evt-lend-lv") ?? []) {
        const next = head.nextElementSibling;
        const grid = next && /(?:^|\s)evt-lend-grid(?:\s|$)/.test(String(next.className ?? "")) ? next : null;
        if (!grid) continue;
        const levelName = head.querySelector("b")?.textContent?.trim() ?? "";
        const percentMatch = (head.querySelector("em")?.textContent ?? "").match(/(\d+(?:[.,]\d+)?)\s*%/);
        const lootHint = percentMatch ? Number(percentMatch[1].replace(",", ".")) / 100 : null;
        const groupLevel = friendLendGroupLevel(head.querySelector(".fg-g"), levelName, lootHint);
        for (const cell of grid.querySelectorAll?.(".pc-cell[data-uid]") ?? []) {
          const uid = String(cell.dataset?.uid ?? "");
          const parts = uid.split(":");
          if (parts.length < 3 || parts[0] !== "f") continue;
          const friendUid = parts[1], monUid = parts.slice(2).join(":");
          if (!friendUid || !monUid || monUid === "undefined") continue;
          const title = cell.getAttribute?.("title") ?? "";
          const tail = title.includes(" · ") ? title.slice(title.indexOf(" · ") + 3).trim() : "";
          // Only the native daily borrow lock, not region or mode-specific locks.
          if (pickerOpen && /déjà emprunté aujourd.hui|already borrowed today|오늘.*(?:이미.*빌|대여.*완료|사용.*완료)|(?:이미.*빌|대여.*완료|사용.*완료).*오늘/i.test(tail)) used.push(uid);
          const levelMatch = title.match(/(?:Lv\.?|Nv\.?)\s*(\d+)/i);
          const levelValue = Number(levelMatch?.[1]) || Number(cell.querySelector(".lvl:not(.evt-cd)")?.textContent?.match(/\d+/)?.[0]) || 0;
          if (!Number.isSafeInteger(levelValue) || levelValue < 1 || levelValue > 100) continue;
          let nameMatch = tail.match(/^(.+?)\s*의\s*대여$/);
          if (!nameMatch) nameMatch = tail.match(/^(?:Lent by|Prêté par|Prestado por|Geliehen von|Verliehen von)\s+(.+)$/i);
          const friendName = nameMatch ? nameMatch[1].trim() : "";
          const img = cell.querySelector(".sprbox img") ?? cell.querySelector("img[data-id]");
          const sprite = spriteOf(img);
          const id = sprite.id;
          if (!Number.isSafeInteger(id) || id < 1) continue;
          const shiny = sprite.shiny || Boolean(cell.querySelector(".mon-sh, .shiny-ico"));
          const rank = Math.max(0, friendLendRankNames.indexOf(cell.querySelector(".rk-n")?.textContent?.trim() ?? ""));
          const entry = friends[friendUid] ?? (friends[friendUid] = {name: "", level: 0, levelName: "", lootHint: null, points: null});
          if (friendName && !entry.name) entry.name = friendName;
          if (groupLevel > entry.level) entry.level = groupLevel;
          if (levelName) entry.levelName = levelName;
          if (lootHint != null) entry.lootHint = lootHint;
          offers.push({uid, monUid, id, level: levelValue, shiny, rank, taste: null, friendUid,
            friendName: friendName || entry.name || "", source: "picker"});
          pickerFound = true;
        }
      }
    }
    for (const tile of document.querySelectorAll?.("#screen-friends.active .fr-tile[data-fr-open], #friends-root .fr-tile[data-fr-open]") ?? []) {
      const friendUid = String(tile.dataset?.frOpen ?? "");
      if (!friendUid) continue;
      const name = tile.querySelector(".fr-nm")?.textContent?.trim() ?? "";
      const gauge = tile.querySelector(".fr-fl .fg-g") ?? tile.querySelector(".fg-g");
      const levelName = gauge?.querySelector?.(".fg-nm")?.textContent?.trim() ?? "";
      const level = friendLendGroupLevel(gauge, levelName);
      const entry = friends[friendUid] ?? (friends[friendUid] = {name: "", level: 0, levelName: "", lootHint: null, points: null});
      if (name) entry.name = name;
      if (level > entry.level) entry.level = level;
      if (levelName) entry.levelName = levelName;
    }
    return {offers, friends, pickerFound, used};
  }
  const friendLendScraped = friendLendScrapeDom();
  // Parse the game-written cloud friends cache with the collector's validation rules.
  const friendLendGameCache = friendLendReadGameFriends();
  const friendLendGameOffers = [];
  const friendLendGameFriends = {};
  if (friendLendGameCache) {
    for (const friend of friendLendGameCache.friends) {
      if (!friend || friend.status !== "accepted" || typeof friend.uid !== "string" || !friend.uid) continue;
      const localRow = Array.isArray(friendLendFp[friend.uid]) && friendLendFp[friend.uid][1] === friend.since ? Math.max(0, Math.floor(Number(friendLendFp[friend.uid][0]) || 0)) : 0;
      const incoming = Array.isArray(friend.fpIn) && friend.fpIn[1] === friend.since ? Math.max(0, Math.floor(Number(friend.fpIn[0]) || 0)) : 0;
      const points = Math.max(0, Math.floor((Number(friend.pts) || 0) + (friend.since ? localRow + incoming : 0)));
      const name = String(friend.name || "").split("#")[0];
      friendLendGameFriends[friend.uid] = {name, level: friendLendLevel(points), levelName: "", lootHint: null, points, since: friend.since ?? null};
      for (const mon of Array.isArray(friend.lend) ? friend.lend : []) {
        // v0.6.401 lentNow(): e(종료일) <= 오늘 이거나 f(시작일) > 오늘이면 숨기고, i는 id로 읽는다.
        if (!mon) continue;
        const id = Number(mon.id ?? mon.i), level = Number(mon.level);
        if (mon.u == null || !Number.isSafeInteger(id) || id < 1 || !Number.isInteger(level) || level < 1 || level > 100) continue;
        if (friendLendLegendary.has(friendLendBaseOf(id))) continue;
        const rawSb = mon.sb;
        // An explicit null is unknown, not zero; the roster uses the +10% shiny fallback.
        const sb = rawSb != null && rawSb !== "" && typeof rawSb !== "boolean" && Number.isFinite(Number(rawSb)) ? Math.min(20, Math.max(0, Math.floor(Number(rawSb)))) : null;
        const rawRank = Math.floor(Number(mon.rank));
        const rank = Number.isFinite(rawRank) ? Math.max(0, Math.min(5, rawRank)) : 0;
        friendLendGameOffers.push({
          uid: `f:${friend.uid}:${mon.u}`, monUid: String(mon.u), id, level, shiny: Boolean(mon.shiny), rank,
          taste: mon.taste && typeof mon.taste === "object" ? mon.taste : null,
          sb, sbPresent: Object.hasOwn(mon, "sb"),
          friendUid: friend.uid, friendName: name, source: "bridge", points,
          ...(typeof mon.e === "string" ? {e: mon.e} : {}), ...(typeof mon.f === "string" ? {f: mon.f} : {}),
        });
      }
    }
  }
  const friendLendDomLevel = new Map();
  let friendLendCached = friendLendReadCache() ?? {v: 1, updatedAt: 0, source: "", offers: [], friends: {}, snapshot: null};
  let account = null;
  try { account = JSON.parse(localStorage.getItem("pokecatch-cloud-user") || "null")?.user ?? null; } catch {}
  // The picker can be newer than the persisted save. Daily locks are monotonic
  // until Paris midnight; retain positive observations for this account/day only.
  const lockAccount = account || friendLendGameCache?.user || null;
  const lockKey = "pkcg-friend-lend-used-v1";
  let observed = [];
  if (lockAccount) {
    try {
      const old = JSON.parse(localStorage.getItem(lockKey) || "null");
      if (old?.account === lockAccount && old.day === today && Array.isArray(old.used)) observed = old.used.filter(uid => typeof uid === "string" && uid.startsWith("f:"));
    } catch {}
  }
  const usedNow = [...new Set([...observed, ...friendLendScraped.used])];
  for (const uid of usedNow) friendLendUsed[uid] = 1;
  if (lockAccount && usedNow.length !== observed.length) {
    try { localStorage.setItem(lockKey, JSON.stringify({account: lockAccount, day: today, used: usedNow})); } catch {}
  }
  if (account && friendLendCached.snapshot?.user && account !== friendLendCached.snapshot.user) {
    friendLendCached = {v: 1, updatedAt: 0, source: "", offers: [], friends: {}, snapshot: null};
  }
  // Snapshot time tracks the actual server/game list, not a subsequent DOM rewrite.
  const cachedSnapshot = friendLendCached.snapshot ?? (friendLendCached.source === "bridge-rpc" ?
    {at: friendLendCached.updatedAt, user: account, source: "bridge-rpc", offers: friendLendCached.offers, friends: friendLendCached.friends} : null);
  const friendLendDateActive = offer => offer && !(offer.e <= today || offer.f > today);
  const gameSnapshot = friendLendGameCache ? {at: friendLendGameCache.at, user: friendLendGameCache.user,
    source: "cloud-friends", offers: friendLendGameOffers.filter(friendLendDateActive), scheduledOffers: friendLendGameOffers, friends: friendLendGameFriends} : null;
  const gameWins = Boolean(gameSnapshot && (!cachedSnapshot || gameSnapshot.at >= cachedSnapshot.at));
  const snapshot = gameWins ? gameSnapshot : cachedSnapshot;
  const snapshotFresh = Boolean(snapshot && friendLendGameCacheFresh(snapshot.at));
  // Re-evaluate the last complete list on every Paris day, even without an RPC.
  const snapshotOffers = (Array.isArray(snapshot?.scheduledOffers) ? snapshot.scheduledOffers : snapshot?.offers ?? []).filter(friendLendDateActive);
  const snapshotByUid = new Map(snapshotOffers.map(offer => [offer.uid, offer]));
  const friendLendCacheFriends = {};
  const baseFriends = snapshotFresh ? snapshot.friends ?? {} : friendLendCached.friends;
  for (const [friendUid, info] of Object.entries(baseFriends)) {
    if (!friendUid || !info || typeof info !== "object") continue;
    friendLendCacheFriends[friendUid] = {
      name: String(info.name ?? ""), level: Math.max(0, Math.floor(Number(info.level) || 0)),
      levelName: String(info.levelName ?? ""),
      lootHint: info.lootHint != null && Number.isFinite(Number(info.lootHint)) ? Number(info.lootHint) : null,
      points: info.points != null && Number.isFinite(Number(info.points)) ? Math.max(0, Math.floor(Number(info.points))) : null,
      since: info.since ?? null,
    };
  }
  for (const [friendUid, info] of Object.entries(friendLendScraped.friends)) {
    if (snapshotFresh && !Object.hasOwn(baseFriends, friendUid)) continue;
    const prev = friendLendCacheFriends[friendUid] ?? {name: "", level: 0, levelName: "", lootHint: null, points: null, since: null};
    friendLendCacheFriends[friendUid] = {
      name: info.name || prev.name || "", level: Math.max(Number(info.level) || 0, Number(prev.level) || 0),
      levelName: info.levelName || prev.levelName || "", lootHint: info.lootHint ?? prev.lootHint ?? null, points: prev.points ?? null,
      since: prev.since ?? info.since ?? null,
    };
  }
  if (!snapshotFresh && snapshot) for (const [friendUid, info] of Object.entries(snapshot.friends ?? {})) {
    if (!Object.hasOwn(friendLendCacheFriends, friendUid)) friendLendCacheFriends[friendUid] = info;
  }
  for (const [friendUid, info] of Object.entries(friendLendCacheFriends)) {
    if (info.level > 0) friendLendDomLevel.set(friendUid, info.level);
  }
  const friendLendCachedByUid = new Map(friendLendCached.offers.map(offer => [offer.uid, offer]));
  const friendLendSearch = String(document.querySelector?.("#evt-search")?.value ?? "").trim();
  const friendLendDomMode = friendLendScraped.pickerFound && !friendLendSearch;
  const sameIdentity = (a, b) => a && Number(a.id) === Number(b.id) && Boolean(a.shiny) === Boolean(b.shiny);
  let friendLendCachedOffers;
  if (snapshotFresh) {
    // A complete, current list is authoritative even when empty. Never union it
    // with old offers or an out-of-date picker; that would resurrect withdrawals.
    friendLendCachedOffers = snapshotOffers.map(offer => ({...offer}));
  } else if (friendLendDomMode) {
    // A visible unfiltered picker is the membership source when the snapshot is stale.
    // Hidden values can only transfer for the same species/form and shiny state.
    friendLendCachedOffers = friendLendScraped.offers.map(offer => {
      const fromSnapshot = snapshotByUid.get(offer.uid);
      const cached = friendLendCachedByUid.get(offer.uid);
      const hidden = sameIdentity(fromSnapshot, offer) ? fromSnapshot : sameIdentity(cached, offer) ? cached : null;
      return {...offer, taste: hidden?.taste ?? null, source: hidden?.source === "bridge" ? "bridge" : "picker",
        points: hidden?.points ?? friendLendCacheFriends[offer.friendUid]?.points ?? null,
        sb: hidden?.sb ?? null, sbPresent: hidden?.sbPresent,
        friendName: offer.friendName || hidden?.friendName || friendLendCacheFriends[offer.friendUid]?.name || ""};
    });
  } else if (snapshot && (snapshot.at >= friendLendCached.updatedAt || friendLendCached.source !== "picker-dom")) {
    // Outside the picker, fall back to the last complete list, not a union with
    // stale copies. It may be old, but an even older list cannot overwrite it.
    friendLendCachedOffers = snapshotOffers.map(offer => ({...offer}));
  } else {
    friendLendCachedOffers = friendLendCached.offers.map(offer => {
      const old = snapshotByUid.get(offer.uid);
      if (!sameIdentity(old, offer) || offer.sb != null) return {...offer};
      return {...offer, sb: old.sb, sbPresent: old.sbPresent, taste: offer.taste ?? old.taste,
        source: old.source === "bridge" ? "bridge" : offer.source};
    });
  }
  friendLendCachedOffers = friendLendCachedOffers.filter(friendLendDateActive);
  for (const offer of friendLendCachedOffers) {
    if (!offer.friendName && friendLendCacheFriends[offer.friendUid]?.name) offer.friendName = friendLendCacheFriends[offer.friendUid].name;
  }
  const friendLendCachePrevious = JSON.stringify([friendLendCached.offers, friendLendCached.friends]);
  const friendLendCacheNext = JSON.stringify([friendLendCachedOffers, friendLendCacheFriends]);
  let friendLendCacheUpdatedAt = friendLendCached.updatedAt;
  let friendLendCacheSource = friendLendCached.source;
  const dataChanged = friendLendCacheNext !== friendLendCachePrevious;
  if (dataChanged) {
    friendLendCacheUpdatedAt = Date.now();
    friendLendCacheSource = snapshotFresh ? snapshot.source : friendLendDomMode ? "picker-dom"
      : snapshot?.source ?? (Object.keys(friendLendScraped.friends).length ? "friends-dom" : friendLendCached.source);
  }
  // Metadata-only timestamp updates do not change simulation keys or updatedAt.
  if (dataChanged || JSON.stringify(snapshot) !== JSON.stringify(friendLendCached.snapshot ?? null)) {
    friendLendWriteCache({v: 1, updatedAt: friendLendCacheUpdatedAt, source: friendLendCacheSource,
      offers: friendLendCachedOffers, friends: friendLendCacheFriends, snapshot});
  }
  const friendLendCopies = [];
  const friendLendSeen = new Set();
  const friendLendTasteKeys = ["atk", "def", "spa", "spd", "spe"];
  const friendLendPointRow = (friendUid) => {
    const row = Array.isArray(friendLendFp[friendUid]) ? friendLendFp[friendUid] : null;
    if (!row) return 0;
    const since = friendLendCacheFriends[friendUid]?.since ?? null;
    if (since != null && row[1] != null && row[1] !== since) return 0;
    return Math.max(0, Math.floor(Number(row[0]) || 0));
  };
  const friendLendShinyBonus = (shiny, sb) => {
    if (!shiny) return undefined;
    const value = sb == null ? NaN : Number(sb);
    return Number.isFinite(value) ? Math.min(20, Math.max(0, Math.floor(value))) / 100 : 0.1;
  };
  const friendLendMakeCopy = ({uid, id, level, shiny, rank, taste, friendUid, friendName, points, sb, live, source}) => {
    const exactPoints = points != null && Number.isFinite(Number(points)) ? Math.max(0, Math.floor(Number(points))) : null;
    const knownPoints = exactPoints != null ? exactPoints : friendLendPointRow(friendUid);
    const savedLevel = friendLendLevel(knownPoints);
    // Live DOM level (badge number / level name / loot %) wins; cached points are the fallback.
    const domLevel = friendLendDomLevel.get(friendUid) ?? 0;
    const levelIndex = Math.min(friendLendRules.LEVELS.length, domLevel > 0 ? domLevel : savedLevel);
    const shinySb = sb == null || !Number.isFinite(Number(sb)) ? null : Math.min(20, Math.max(0, Math.floor(Number(sb))));
    const lentRegion = friendLendRegionOf(id);
    const tasteKey = taste && friendLendTasteKeys.includes(taste.h) ? taste.h : null;
    return {
      uid, id, level, shiny: Boolean(shiny), sb: shinySb,
      shinyBonus: friendLendShinyBonus(Boolean(shiny), shinySb),
      shinyBonusEstimated: Boolean(shiny) && shinySb == null,
      rank: Math.max(0, Math.min(5, Math.floor(Number(rank) || 0))),
      taste: tasteKey ? {h: tasteKey, up: Object.fromEntries(friendLendTasteKeys.map((key) => [key, Number(taste.up?.[key]) || 0]))} : null,
      friendUid, friendName: friendName || friendLendCacheFriends[friendUid]?.name || "",
      points: knownPoints, levelIndex,
      levelName: friendLendCacheFriends[friendUid]?.levelName ?? "",
      bonus: levelIndex ? friendLendRules.BONUS[levelIndex - 1] : 1,
      loot: levelIndex ? friendLendRules.LOOT[levelIndex - 1] : 0,
      region: lentRegion,
      regionOk: Boolean(lentRegion && friendLendRegionDone(lentRegion)),
      legendary: friendLendLegendary.has(friendLendBaseOf(id)),
      usedToday: Boolean(friendLendUsed[uid]),
      live: Boolean(live), source: source ?? "copy", collectedAt: live ? (friendLendCacheUpdatedAt || null) : null,
    };
  };
  // Live game I(): every friends_list lend entry is rebuilt as a copy (Z) and merged
  // over the saved S.fl.copies entry with Object.assign(copy,
  // {id, level, shiny, sb, rank, taste, lent}). The latest offer therefore wins over a
  // stale saved copy (e.g. a shiny copy without sb -> +10% when the live offer carries
  // sb: 20 -> +20%). DOM-only picker offers cannot see sb/taste, so their nulls keep
  // the saved copy's values instead of erasing them.
  const friendLendOffersByUid = new Map();
  for (const offer of friendLendCachedOffers) {
    const uid = String(offer?.uid ?? "");
    if (uid && !friendLendOffersByUid.has(uid)) friendLendOffersByUid.set(uid, offer);
  }
  const friendLendReadOffer = (offer) => {
    if (!offer) return null;
    const uid = String(offer.uid ?? "");
    const parts = uid.split(":");
    if (parts.length < 3 || parts[0] !== "f") return null;
    const id = Number(offer.id), level = Number(offer.level);
    if (!Number.isSafeInteger(id) || id < 1 || !Number.isInteger(level) || level < 1 || level > 100) return null;
    const friendUid = String(offer.friendUid ?? parts[1] ?? "");
    if (!friendUid) return null;
    if (friendLendLegendary.has(friendLendBaseOf(id))) return null;
    const shiny = Boolean(offer.shiny);
    const sb = shiny && offer.sb != null && Number.isFinite(Number(offer.sb)) ? Number(offer.sb) : null;
    const taste = offer.taste && typeof offer.taste === "object" && friendLendTasteKeys.includes(offer.taste.h) ? offer.taste : null;
    return {uid, id, level, shiny, rank: offer.rank, taste, sb, bridge: offer.source === "bridge", sbPresent: offer.sbPresent,
      friendUid, friendName: String(offer.friendName ?? "").split("#")[0], points: offer.points ?? null};
  };
  if (rawFriendLend?.copies && typeof rawFriendLend.copies === "object") {
    for (const copy of Object.values(rawFriendLend.copies)) {
      const uid = copy?.uid;
      if (typeof uid !== "string" || !uid.startsWith("f:") || friendLendSeen.has(uid)) continue;
      const id = Number(copy.id), level = Number(copy.level);
      if (!Number.isSafeInteger(id) || id < 1 || !Number.isInteger(level) || level < 1 || level > 100) continue;
      const friendUid = String(copy.lent?.from ?? uid.split(":")[1] ?? "");
      if (!friendUid) continue;
      if ((snapshotFresh || friendLendDomMode || snapshot || friendLendCacheSource === "picker-dom") && !friendLendOffersByUid.has(uid)) continue;
      friendLendSeen.add(uid);
      const offer = friendLendReadOffer(friendLendOffersByUid.get(uid));
      if (!offer) {
        friendLendCopies.push(friendLendMakeCopy({
          uid, id, level, shiny: copy.shiny, rank: copy.rank, taste: copy.taste, sb: copy.sb,
          friendUid, friendName: String(copy.lent?.name ?? "").split("#")[0], points: null,
          live: false, source: "copy",
        }));
        continue;
      }
      friendLendCopies.push(friendLendMakeCopy({
        uid, id: offer.id, level: offer.level, shiny: offer.shiny, rank: offer.rank,
        taste: offer.taste ?? (offer.bridge || offer.id !== id || offer.shiny !== Boolean(copy.shiny) ? null : copy.taste),
        // Missing field is not an authoritative null. A matching native saved
        // copy can supply the value even when the network adapter omits sb.
        sb: offer.sb ?? ((!offer.bridge || offer.sbPresent === false) && offer.id === id && offer.shiny === Boolean(copy.shiny) ? copy.sb : null),
        friendUid: offer.friendUid || friendUid,
        friendName: offer.friendName || String(copy.lent?.name ?? "").split("#")[0],
        points: offer.points, live: true, source: offer.bridge ? "bridge" : "live",
      }));
    }
  }
  for (const offer of friendLendCachedOffers) {
    const fresh = friendLendReadOffer(offer);
    if (!fresh || friendLendSeen.has(fresh.uid)) continue;
    friendLendSeen.add(fresh.uid);
    friendLendCopies.push(friendLendMakeCopy({
      uid: fresh.uid, id: fresh.id, level: fresh.level, shiny: fresh.shiny, rank: fresh.rank,
      taste: fresh.taste, sb: fresh.sb, friendUid: fresh.friendUid, friendName: fresh.friendName,
      points: fresh.points, live: true, source: fresh.bridge ? "bridge" : "live",
    }));
  }
  const friendLendCacheOffersCount = friendLendCachedOffers.length;
  // Volatile bookkeeping such as friendLendCacheUpdatedAt is deliberately left out: the
  // cache timestamp is rewritten whenever the roster re-scrapes the page, even when no
  // lending candidate, level or bonus changed, so it must not look like a new screen.
  const friendLendKey = JSON.stringify([rawFriendLend?.day ?? null, friendLendRaidDone,
    Object.keys(friendLendUsed).sort(), Object.keys(friendLendUnder).sort(), Object.keys(friendLendSteps).sort(),
    friendLendCopies.map((copy) => [copy.uid, copy.id, copy.level, copy.shiny ? 1 : 0, copy.rank, copy.points, copy.levelIndex, copy.sb ?? null, copy.shinyBonusEstimated, copy.taste, copy.usedToday ? 1 : 0, copy.legendary ? 1 : 0, copy.live ? 1 : 0]),
    Object.entries(friendLendFp).map(([uid, row]) => [uid, Array.isArray(row) ? Number(row[0]) || 0 : 0]).sort(),
    [...friendLendDomLevel.entries()].sort(),
    friendLendCachedOffers.map((offer) => [offer.uid, offer.id, offer.level, offer.shiny ? 1 : 0, offer.rank, offer.friendName, offer.points ?? null, offer.sb ?? null]),
    Object.entries(friendLendCacheFriends).map(([uid, info]) => [uid, info.name, info.level, info.levelName]).sort()]);
  function readBattleSprite(image) {
    const source = image?.getAttribute("src") ?? "";
    const match = source.match(/(?:^|\/)pokemon\/(?:art\/|anim\/)?(shiny\/)?(?:still\/)?(\d+)\.(?:png|gif|webp)(?:[?#].*)?$/);
    return match ? {id: Number(match[2]), shiny: Boolean(match[1])} : null;
  }
  function readRaidHelper(group, name, key, slot, savedBots) {
    const saved = savedBots?.find((entry) => entry.key === key);
    const bot = Boolean(key?.startsWith("bot"));
    // Friend raid helpers show their Friendship bonus (+N %) in the ally card.
    const bonusText = group.querySelector(".raid-ally .fr-lv small")?.textContent ?? "";
    const bonusPercent = Number(bonusText.match(/(\d+(?:[.,]\d+)?)\s*%/)?.[1]?.replace(",", ".")) || 0;
    const helperStatMult = bonusPercent > 0 ? 1 + bonusPercent / 100 : 1;
    const tiles = [...group.querySelectorAll(".rt-mon:not(.free)")];
    const mons = tiles.flatMap((tile) => {
      const sprite = readBattleSprite(tile.querySelector(".sprbox img"));
      const native = sprite && saved?.mons?.find((mon) => mon.id === sprite.id && Boolean(mon.shiny) === sprite.shiny);
      const level = Number([...((tile.querySelector(".rt-lv")?.textContent ?? tile.title ?? "").matchAll(/\d+/g))].at(-1)?.[0]);
      const rank = ["", "I", "II", "III", "IV", "V"].indexOf(tile.querySelector(".rk-n")?.textContent.trim() ?? "");
      if (!sprite || level < 1 || level > 100 || !Number.isFinite(level)) return [];
      return [{...sprite, level, rank: rank > 0 ? rank : Number(native?.rank) || 0, statMult: helperStatMult}];
    });
    if (!name || !mons.length || mons.length !== tiles.length) return null;
    return {name, key, bot, slot, mons};
  }
  const dailyCards = Array.from(raidView?.querySelectorAll('.rh-pn[data-pn="chroma"] .rc-det[data-rc]:not(.done)') ?? []);
  const offerModal = document.querySelector("#modal-root.open .raid-dlg");
  const offers = Array.from(offerModal?.querySelectorAll(".raid-pick[data-pick]") ?? []);
  const botKeys = new Set(offers.map(({dataset}) => dataset.pick).filter((key) => key?.startsWith("bot")));
  const pickerSprite = readBattleSprite(teamHeader?.querySelector(".evt-leg img"));
  const dailyCard = dailyCards.find(card => offerModal && card.dataset.rc === preferredDailyRegion) ??
    dailyCards.find((card) => botKeys.size && state.raids?.bots?.[card.dataset.rc]
    ?.some((bot) => botKeys.has(bot.key))) ??
    dailyCards.find((card) => pickerSprite?.id && readBattleSprite(card.querySelector(".rc-hero .faces img"))?.id === pickerSprite.id) ??
    dailyCards.find((card) => card.dataset.rc === preferredDailyRegion) ??
    dailyCards.find((card) => card.classList.contains("run")) ??
    dailyCards.find((card) => card.querySelector("[data-raid-go]:not(.rc-alt)")) ??
    (dailyCards.length === 1 ? dailyCards[0] : null);
  const candyRoot = raidView?.querySelector('.rh-pn[data-pn="candy"]');
  const candyRun = state.candy?.run;
  const blocRoot = raidView?.querySelector('.rh-pn[data-pn="bloc"]');
  const raidCards = Array.from(raidView?.querySelectorAll(".rc-card[data-rc]:not(.done)") ?? []);
  const raidCardName = (card) => card?.querySelector("h3")?.textContent.trim() ?? "";
  const pickerTitle = teamHeader?.querySelector("h2")?.textContent.trim() ?? "";
  const pickerLevel = teamHeader?.querySelector(".evt-meta .evt-lv");
  const pickerTarget = Number(teamHeader?.querySelector(".evt-leg img[data-id]")?.dataset.id) || pickerSprite?.id || null;
  const pickerTypes = Array.from(teamHeader?.querySelectorAll(".evt-meta .type[data-type]") ?? [], (badge) => badge.dataset.type);
  const focusTitle = pickerTitle || drawer?.querySelector(".mvd-head h3")?.textContent.trim() || "";
  const raidCard = focusTitle ? raidCards.find((card) => raidCardName(card) && focusTitle.includes(raidCardName(card))) :
    raidCards.find((card) => card.classList.contains("run")) ?? (raidCards.length === 1 ? raidCards[0] : null);
  const timedButton = document.querySelector("#screen-map.active button[data-lz-team^='90']");
  const timedZone = Number(timedButton?.dataset.lzTeam ?? adventure?.zone?.id);
  const activeMegaKey = adventure?.battle?.megaRaid ?? adventure?.zone?.mch;
  const activeMega = Object.entries(megaRaids).find(([id, raid]) =>
    Number(id) + 9000000 === timedZone || raid.key === activeMegaKey);
  const maxEventRuns = 1 + Number(state.adv?.badges?.includes("Maître Kalos") ?? false);
  function eventRuns(record, day = today) {
    return {used: record?.played === day ? Number(record.runs) || 1 : 0, limit: maxEventRuns};
  }
  function eliteChromaStage(target, zone) {
    if (battle?.id === zone && battle.chroma) return battle.chroma;
    if (eliteViewTier !== 6 && !eliteDetail?.querySelector("[data-lz-chroma]")) return null;
    const history = state.elite?.[zone];
    return (target >= 64901 && target <= 64904) || (history?.cxf?.[target] ?? history?.cx)?.won ? 2 : 1;
  }
  function timedStoneRates(stone) {
    const {key, p, shiny} = stone;
    const attempts = Math.max(0, Math.floor(Number(state.mega?.r?.[key]) || 0));
    const pity = adventureItems.timedStonePity;
    const owned = (color) => state.mega?.[color ? "s" : "g"]?.[key]?.some?.((count) => Number(count) > 0) ?? false;
    return (shiny ? [true] : [false, true]).map(color => {
      const missed = state.mega?.dry?.[key]?.[color ? "s" : "n"];
      const dry = Math.max(0, Math.floor(Number(missed ?? (color ? attempts * (pity?.shinyRate ?? .1) : attempts)) || 0));
      const rule = pity?.[color ? "shiny" : "normal"];
      const chance = p < 1 && rule ? Math.min(1, p + Math.max(0, dry + 2 - rule.from) * rule.step) : p;
      const step = Number(rule?.step) || 0;
      const guaranteedAt = p < 1 && rule && step > 0 ? rule.from - 1 + Math.ceil((1 - p) / step) : null;
      return {shiny: color, p: chance, baseP: p, owned: owned(color), dry, boosted: chance > p,
        pityFrom: guaranteedAt === null ? null : rule.from, guaranteedAt};
    });
  }
  function worldTradeStatus() {
    const now = Date.now();
    // The live bundle does not expose window.Game, so the MAIN-world bridge never answers.
    // Use the offers stored in the local save instead of waiting for a live response.
    const offers = (Array.isArray(state.worldOuts) ? state.worldOuts : [])
      .filter(offer => Number(offer?.expires) > now);
    const shiny = offers.filter(offer => offer.mon?.shiny);
    const pendingTargets = [...new Set(shiny.map(offer => Number(offer.want))
      .filter(id => Number.isSafeInteger(id) && id > 0))].sort((a, b) => a - b);
    return {today, badges: state.adv?.badges ?? [], used: state.worldDay?.d === today ? state.worldDay.ns ?? [] : [],
      pending: shiny.map(offer => Number(offer.mon.id)), pendingTargets,
      pendingUids: shiny.map(offer => offer.mon.uid).filter(uid => typeof uid === "string"),
      offers: offers.length + Number(Number(state.tradeOut?.expires) > now)};
  }
  let selectedTeam = [];
  let screen = null;

  const leagueButton = document.querySelector("#screen-map.active .lg-elite [data-league][data-tier]");
  const leagueRegion = adventure?.league?.reg ?? leagueButton?.dataset.league;
  const leagueTier = Number(adventure?.league?.tier ?? leagueButton?.dataset.tier);
  const megaLegendIds = [71501, 71502, 73801, 73811, 73821, 73831, 73841, 77191];
  const megaLegendCard = raidView?.querySelector(".mr-card");
  const megaLegendButton = megaLegendCard?.querySelector("[data-mr-team], [data-mr-go]");
  const megaLegendCardId = Number(megaLegendButton?.dataset.mrTeam ?? megaLegendButton?.dataset.mrGo);
  const megaLegendPickerId = pickerTarget ?? pickerSprite?.id;
  const megaLegendZone = adventure?.zone;
  const megaLegendId = picker ? megaLegendPickerId : megaLegendZone?.id ?? megaLegendCardId;
  const megaLegendRecord = state.elite?.[megaLegendId];
  const megaLegendRank = Number(megaLegendRecord?.r?.t ?? megaLegendRecord?.t) || 0;
  const megaLegendStage = megaLegendIds.includes(megaLegendId) && (megaLegendId === megaLegendZone?.id
    ? megaLegendZone.mcap ? 7 : megaLegendZone.chroma ? 6 : Number(megaLegendZone.elite)
    : megaLegendId === megaLegendCardId ? Number(megaLegendButton.dataset.mrTier)
    : megaLegendRecord?.mc?.caught || megaLegendRecord?.got?.[1] === "capture" ? Math.min(6, megaLegendRank + 1) : 7);
  // Tower can now live outside the raid tab. Ignore mounted but hidden panels.
  const towerPage = document.querySelector("#screen-tower.active") ?? document.querySelector("#screen-battle-tower.active");
  const visibleTower = node => Boolean(node?.getClientRects?.().length && !node.closest?.("[hidden]"));
  const towerPanel = document.querySelector("#tower-root .map-region.tw") ?? raidView?.querySelector("#tower-root .map-region.tw");
  const towerRoot = document.querySelector("#tower-root");
  const towerOpen = Boolean(towerPage) || visibleTower(towerPanel) ||
    (visibleTower(towerRoot) && towerRoot.childElementCount !== 0) ||
    (adventure?.tower && adventure.tower.kind !== "candy");
  // The capture detail also exists when its fight button is disabled (caught,
  // locked or loading). Scope to the active raid page, not a mounted old drawer.
  const arceusCaptureView = raidView?.querySelector(".wb-capv");
  const arceusPicker = picker && (pickerTarget === 493 || pickerSprite?.id === 493) &&
    !teamHeader?.querySelector(".wb-leg");
  const arceusOpen = adventure?.zone?.id === 493 || (!picker && arceusCaptureView) || arceusPicker;
  // ---- v0.6.40 Arceus (world boss) helpers. readGameRoster is serialized by
  // chrome.scripting.executeScript, so everything it uses lives inside this function. ----
  const arceusTypeKeys = new Set(["normal", "fire", "water", "grass", "electric", "ice", "fighting",
    "poison", "ground", "flying", "psychic", "bug", "rock", "ghost", "dragon", "dark", "steel", "fairy"]);
  const isArceusId = (id) => id === 493 || (id >= 49301 && id <= 49317);
  // WorldBoss.trio(): the 3 second-shield types once all are revealed. Prefer the live view
  // (.wb-capv .mp-chips type badges; unknown ones carry .wb-unk and no data-type), then the
  // save's wb.fight snapshot (only while it belongs to the current edition window).
  function readArceusTrio(view, world) {
    const badges = [...(view?.querySelectorAll(".mp-chips .type") ?? [])];
    const dom = badges.filter((badge) => !badge.classList.contains("wb-unk") && arceusTypeKeys.has(badge.dataset.type))
      .map((badge) => badge.dataset.type);
    const fight = world?.fight;
    const current = Number(fight?.fallAt) > 0 && Date.now() < Number(fight.fallAt) + 7 * 86400000;
    const saved = fight?.types;
    const validSaved = current && Array.isArray(saved) && saved.length === 3 && new Set(saved).size === 3 && saved.every((type) => arceusTypeKeys.has(type));
    const rawHpx = validSaved && Array.isArray(fight.hpx) && fight.hpx.length === 4 ? fight.hpx.map(Number) : null;
    const hpx = rawHpx?.every((value) => Number.isFinite(value) && value > 0) ? rawHpx : null;
    if (validSaved && badges.length === 3 && dom.length === 3 && new Set(dom).size === 3 && dom.every(type => saved.includes(type))) {
      // Same three types in the live badges: keep the saved order/hpx so the screen (and
      // battleKey) does not depend on whether the raid panel or its fallback was read.
      return {types: saved.slice(), hpx};
    }
    if (badges.length === 3 && dom.length === 3 && new Set(dom).size === 3) return {types: dom, hpx: null};
    if (validSaved) return {types: saved.slice(), hpx};
    return null;
  }
  if (towerOpen) {
    const now = new Date();
    const monday = now.getUTCDate() - (now.getUTCDay() + 6) % 7;
    const week = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), monday)).toISOString().slice(0, 10);
    screen = {mode: "tower", week};
  } else if (arceusOpen) {
    const world = state.wb;
    const recentFight = world?.fight && world.fight.n === world.tryEd && Date.now() < world.fight.fallAt + 86400000;
    const throws = recentFight && world.tryEd !== world.caught ? Number(state.legTries?.[493]) || 0 : 0;
    // v0.6.40: .wb-capv now renders the capture fight, the second shield, Arceus elite I~V and the
    // chroma capture alike. [data-wbz-elite="1".."5"] is the elite stage, "6" the chroma capture;
    // inside the adventure zone adv.zone carries elite/chroma (id 493).
    const wbEliteButton = arceusCaptureView?.querySelector("[data-wbz-elite]");
    const wbEliteValue = wbEliteButton ? Number(wbEliteButton.dataset.wbzElite) : 0;
    const zoneState = adventure?.zone?.id === 493 ? adventure.zone : null;
    const zoneElite = Number(zoneState?.elite) || 0;
    const zoneChroma = Boolean(zoneState?.chroma);
    const arceusChroma = wbEliteValue === 6 || zoneChroma;
    const arceusTier = zoneElite >= 1 && zoneElite <= 5 ? zoneElite
      : wbEliteValue >= 1 && wbEliteValue <= 5 ? wbEliteValue : 0;
    const arceusEliteMode = arceusTier >= 1 && arceusTier <= 5 || arceusChroma;
    screen = arceusEliteMode
      ? {mode: "elite", worldBoss: true, encounter: "zone", zone: 493, target: 493, level: 100, size: 6,
        tier: arceusTier >= 1 && arceusTier <= 5 ? arceusTier : 5, chroma: arceusChroma ? 2 : null, throws,
        worldBossPicker: Boolean(arceusPicker), title:"아르세우스"}
      : {mode: "capture", worldBoss: true, encounter: "zone", zone: 493, target: 493, level: 100, size: 6, throws,
        worldBossPicker: Boolean(arceusPicker), title:"아르세우스"};
    const trio = readArceusTrio(arceusCaptureView, world);
    if (trio) { screen.trio = trio.types; if (trio.hpx) screen.trioHpx = trio.hpx; }
    const road = adventure?.zone?.id === 493 && !picker ? state.road : null;
    const saved = road?.length ? road : state.eventTeams?.["zone:493"];
    screen.usesAdventureTeam = !saved?.length;
    selectedTeam = screen.usesAdventureTeam ? state.team ?? [] : saved;
  } else if (megaLegendStage >= 1 && megaLegendStage <= 7) {
    const capture = megaLegendStage >= 6;
    screen = {mode: capture ? "capture" : "elite", encounter: "zone", legendaryMega: true,
      target: megaLegendId, zone: megaLegendId, level: 100, size: 6,
      tier: megaLegendStage === 7 ? 1 : Math.min(5, megaLegendStage), chroma: megaLegendStage === 6 ? 2 : null,
      title: pickerTitle || megaLegendCard?.querySelector("h3")?.textContent.trim() || ""};
    const road = megaLegendId === megaLegendZone?.id ? state.road : null;
    const saved = road?.length ? road : state.eventTeams?.[`zone:${megaLegendId}`];
    screen.usesAdventureTeam = !saved?.length;
    selectedTeam = screen.usesAdventureTeam ? state.team ?? [] : saved;
  } else if (blocRoot) {
    const tasteByColor = {"#ff5a4e": "atk", "#ffd23f": "def", "#4ea3ff": "spa", "#4fd16b": "spd", "#ff8ad1": "spe", "#d9a8ff": "all"};
    screen = {mode: "bloc", size: 10, day: today, runs: eventRuns(state.bloc), target: readBattleSprite(blocRoot.querySelector(".bb-boss img"))?.id,
      taste: tasteByColor[blocRoot.querySelector(".bb-view")?.style.getPropertyValue("--tc").trim().toLowerCase()]};
    selectedTeam = state.eventTeams?.bloc ?? [];
  } else if (candyRoot || adventure?.tower?.kind === "candy") {
    screen = {mode: "candy", size: 6, day: candyRun?.day ?? today,
      type: candyRun?.type ?? candyRoot?.querySelector(".cr-type [data-type]")?.dataset.type,
      from: candyRun?.from ?? (Number(candyRoot?.querySelector("[data-cr-from].on")?.dataset.crFrom) || 1),
      running: Boolean(candyRun), floor: candyRun?.floor ?? null, runs: eventRuns(state.candy, candyRun?.day ?? today)};
    selectedTeam = candyRun ? (candyRun.mons ?? []).map((mon) => mon.src) : state.eventTeams?.candy ?? [];
  } else if (dailyCard || (adventure?.event?.raid && !adventure.event.fete)) {
    const event = adventure?.event;
    const region = dailyCard?.dataset.rc ?? event?.reg;
    const matchingEvent = event?.raid && !event.fete && event.reg === region ? event : null;
    const picks = state.raids?.pick?.[region] ?? [];
    const savedBots = state.raids?.bots?.[region];
    const selectedHelpers = Array.from(dailyCard?.querySelectorAll(".rc-grp[data-raid-slot]:not(.free)") ?? [])
      .flatMap((group) => {
        const slot = Number(group.dataset.raidSlot.split("|")[1]);
        const helper = readRaidHelper(group, group.title.split(" · ")[0], picks[slot], slot, savedBots);
        return helper ? [helper] : [];
      });
    screen = {mode: "daily-raid", size: 2, level: 100, region, day: matchingEvent?.date ?? today,
      title: raidCardName(dailyCard), target: readBattleSprite(dailyCard?.querySelector(".rc-hero .faces img"))?.id ?? matchingEvent?.id,
      selectedHelpers, offersOpen: Boolean(offerModal && (!botKeys.size ||
        state.raids?.bots?.[region]?.some((bot) => botKeys.has(bot.key)))),
      availableHelpers: offers.flatMap((offer, index) => {
        const helper = readRaidHelper(offer, offer.querySelector(".nm b")?.textContent.trim(), offer.dataset.pick, index, savedBots);
        return helper ? [helper] : [];
      })};
    if (dailyCard) screen.raidWeatherKey = dailyCard.querySelector(".mp-chips [data-cond]")?.dataset.cond ?? "";
    if (!screen.offersOpen) screen.availableHelpers = [];
    if (matchingEvent && !dailyCard) {
      const allies = state.raids?.allies ?? [];
      screen.selectedHelpers = (state.raids?.allyFrom ?? []).map(({name, mons, key}, slot) => ({
        name, slot, key, bot: key?.startsWith("bot"), mons: mons.map((uid) => allies.find((mon) => mon.uid === uid))
          .filter(Boolean).map(({id, level, shiny, rank, statMult, taste, ban}) => ({
            id, level, shiny, rank: rank ?? 0, statMult, taste, bannedMoves: ban,
          })),
      })).filter((helper) => helper.mons.length);
      const raidNode = adventure.nodes?.find((node) => node.raid && node.id === matchingEvent.id);
      if (raidNode) {
        screen.raidWeather = raidNode.weatherDamage ?? {};
        screen.raidPower = raidNode.power;
        screen.raidHpPower = raidNode.hpPower;
      }
    }
    // Friend-lent raid slots (RAID_OWN 2 + RAID_LENT 4): unlocked copies only.
    // Pass every unlocked candidate (deduped by uid) so the simulator can pick
    // the 4 that fit the boss instead of taking the roster's bonus/level order.
    const raidLentTeam = Array.isArray(state.eventTeams?.[`raid:${region}`]) ? state.eventTeams[`raid:${region}`] : [];
    const raidLentSeen = new Set();
    const raidLentAvailable = friendLendCopies.filter((copy) => copy.regionOk && !copy.usedToday && !copy.legendary &&
      (!region || friendLendRegionDone(region)) && !raidLentSeen.has(copy.uid) && Boolean(raidLentSeen.add(copy.uid)));
    screen.lentMons = raidLentAvailable.slice().sort((a, b) =>
      Number(raidLentTeam.includes(b.uid)) - Number(raidLentTeam.includes(a.uid)) || b.bonus - a.bonus || b.level - a.level)
      .map((copy) => ({id: copy.id, level: Math.min(100, copy.level), shiny: copy.shiny, rank: copy.rank,
        shinyBonus: copy.shinyBonus, shinyBonusEstimated: copy.shinyBonusEstimated,
        taste: copy.taste, statMult: copy.bonus, bannedMoves: [], uid: copy.uid, guideUid: copy.uid, friendUid: copy.friendUid,
        friendName: copy.friendName, friendLevel: copy.levelIndex, friendLevelName: copy.levelName || "",
        liveLent: Boolean(copy.live), selected: raidLentTeam.includes(copy.uid), lent: true}));
    screen.lentSlots = {own: friendLendRules.RAID_OWN, lent: friendLendRules.RAID_LENT};
    screen.lentCount = raidLentAvailable.length;
    selectedTeam = state.eventTeams?.[`raid:${region}`] ?? [];
  } else if (leagueRegion && leagueTier >= 1 && leagueTier <= 5) {
    screen = {mode: "elite-league", region: leagueRegion, tier: leagueTier};
    selectedTeam = adventure?.league?.team ?? state.eventTeams?.[`league:${leagueRegion}`] ?? state.team ?? [];
  } else if (eliteHeader) {
    const moveButton = eliteDetail?.querySelector("[data-lz-elite]");
    const target = pickerTarget ?? (Number(moveButton?.dataset.lzElite ?? battle?.foe) || null);
    const zone = Number(moveButton?.dataset.lzMoves ?? battle?.id) || target;
    const chroma = eliteChromaStage(target, zone);
    screen = {
      mode: "elite", target, zone, chroma, again: Boolean(adventure?.zone?.again),
      tier: chroma ? 5 : eliteViewTier ?? (Number(battle?.elite) || null),
      types: Array.from(eliteHeader.querySelectorAll(".type[data-type]"), (badge) => badge.dataset.type),
      title: eliteHeader.querySelector("h2")?.textContent?.trim() ?? "",
    };
  } else if (underground) {
    // The header identifies the picker independently of the overview's active bay.
    const title = pickerTitle || teamHeader?.textContent || "";
    const number = title.match(/(?:팀|Team|Équipe|Equipe|Squadra|Equipo|Mannschaft)\s*#?\s*(\d+)/i)?.[1];
    const pickerBay = picker && number && Number(number) > 0 ? Number(number) - 1 : null;
    screen = {mode: "expedition", pickerBay,
      pickerTheme: Number.isInteger(pickerBay) ? state.under?.next?.[pickerBay] ?? null : null};
  } else if (eliteDetail) {
    const moveButton = eliteDetail.querySelector("[data-lz-elite]");
    const target = Number(moveButton?.dataset.lzElite) || null;
    const zone = Number(moveButton?.dataset.lzMoves) || target;
    const chroma = eliteChromaStage(target, zone);
    screen = {
      mode: "elite", target, zone, chroma, again: Boolean(adventure?.zone?.again),
      tier: chroma ? 5 : eliteViewTier,
      types: Array.from(eliteDetail.querySelectorAll(".ty[data-type]"), (badge) => badge.dataset.type),
      title: eliteDetail.querySelector("h3")?.textContent?.trim() ?? "",
    };
  } else if (!picker && battle) {
    screen = {mode: "elite", target: Number(battle.foe ?? battle.id) || null, zone: Number(battle.id) || null,
      tier: Number(battle.elite) || null, chroma: battle.chroma ?? null, again: Boolean(battle.again)};
  } else if (activeMega) {
    const [id, raid] = activeMega;
    const target = Number(id);
    const boss = adventure?.battle?.enemies?.find((foe) => foe.id === target);
    const detail = timedButton?.closest(".mp-det");
    const zone = 9000000 + target;
    const stone = adventureItems.timedRewards?.[target];
    const rates = stone ? timedStoneRates(stone) : [];
    const shown = readBattleSprite(detail?.querySelector(".mp-hero .faces img"));
    const shiny = boss?.shiny ?? (raid.shiny || rates[0]?.owned ? true : shown?.shiny === true ? true : undefined);
    screen = {
      mode: "capture", encounter: "zone", timedMega: true, target, zone, size: 6,
      megaInChapter: Boolean(adventure?.battle?.megaRaid && !adventure?.zone),
      title: pickerTitle, level: boss?.level ?? adventure?.zone?.level ??
        readLevel(pickerLevel ?? detail?.querySelector(".mp-chips span b")),
      megaShiny: shiny, megaStone: stone ? {key: stone.key, rates} : null,
    };
    selectedTeam = state.eventTeams?.[`zone:${zone}`] ?? [];
  } else if (pickerLevel && picker?.querySelector("#evt-opt")) {
    const event = adventure?.event;
    const regionalRaid = Boolean(event?.raid || raidView);
    const zone = regionalRaid ? null : Number(zoneDetail?.querySelector("[data-lz-moves]")?.dataset.lzMoves ?? adventure?.zone?.id) || null;
    const region = regionalRaid ? event?.reg ?? raidCard?.dataset.rc ?? null : null;
    screen = {
      mode: "capture", encounter: regionalRaid ? "raid" : "zone", zone, region,
      target: pickerTarget ?? (regionalRaid ? event?.id : adventure?.zone?.foe) ?? null,
      title: pickerTitle, types: pickerTypes, level: readLevel(pickerLevel), size: regionalRaid ? 2 : 6,
    };
  } else if (zoneDetail || (adventure?.zone && !adventure.zone.riddle)) {
    const zone = Number(zoneDetail?.querySelector("[data-lz-moves]")?.dataset.lzMoves ?? adventure?.zone?.id) || null;
    screen = {
      mode: "capture", encounter: "zone", zone,
      target: adventure?.zone?.foe ?? (Number(zoneDetail?.querySelector(".lz-hero img[data-id]")?.dataset.id) || readBattleSprite(zoneDetail?.querySelector(".mp-hero .faces img, .lz-hero img"))?.id || null),
      title: zoneDetail?.querySelector("h3")?.textContent.trim() ?? "",
      types: Array.from(zoneDetail?.querySelectorAll(".ty[data-type]") ?? [], (badge) => badge.dataset.type),
      level: adventure?.zone?.level ?? readLevel(zoneDetail?.querySelector(".mp-chips span b")),
      size: 6,
    };
    selectedTeam = state.eventTeams?.[`zone:${zone}`] ?? [];
  } else if (adventure?.event?.raid || raidCard) {
    const event = adventure?.event;
    const region = event?.reg ?? raidCard?.dataset.rc ?? null;
    screen = {
      mode: "capture", encounter: "raid", target: event?.id ?? readBattleSprite(raidCard?.querySelector(".rc-hero .faces img"))?.id ?? null, region,
      title: focusTitle || raidCardName(raidCard), level: readLevel(raidCard?.querySelector(".evt-lv")), size: 2,
    };
    selectedTeam = state.eventTeams?.[`${event?.fete ? "fete15" : "raid"}:${region}`] ?? [];
  } else if (raidView) {
    screen = {mode: "raid-lobby"};
  } else if (normalAdventure && Number.isInteger(adventure.chapter)) {
    const speed = Number(adventure.speed) === 4 ? 4 : 1;
    const speedLabel = document.querySelector(`#speed-btns button[data-speed="${speed}"]`)?.textContent.trim();
    const now = Date.now();
    const remainingBuff = (family, key) => {
      const buff = state.buffs?.[family];
      return buff?.key === key && !(buff.side === "from" && state.link?.side === "to")
        ? Math.max(0, (Number(buff.until) - now) / 1000) || 0 : 0;
    };
    screen = {mode: "farm", chapter: adventure.chapter, leagueStart: leagueStarts[adventure.chapter], unlocked: Number(adventure.unlocked) || 0,
      speed, speedLabel: speedLabel || (speed === 4 ? "×3" : "×1"), badges: adventure.badges ?? [],
      completedLeagueRegions: friendLendRegionKeys.filter(friendLendRegionDone),
      activeRegion: state.link?.side === "from" ? state.link.from : state.link?.to ?? null,
      buffs: {xp: remainingBuff("xp", "pinap-berry"), money: remainingBuff("money", "lansat-berry")}};
  }

  // v0.6.331 WEATHER.damageOf: node override wins over the ambient weather.
  // Never borrow weather from a different encounter, a map preview or a pinned boss.
  if (["elite", "capture"].includes(screen?.mode) && screen.encounter !== "raid" &&
      !screen.legendaryMega && !screen.timedMega && !screen.worldBoss &&
      adventure?.zone && Number(adventure.zone.id) === Number(screen.zone) &&
      Number(adventure.zone.foe ?? adventure.zone.id) === Number(screen.target)) {
    const node = adventure.nodes?.[adventure.node];
    if (node?.weatherDamage && typeof node.weatherDamage === "object" && !Array.isArray(node.weatherDamage)) {
      screen.battleWeather = node.weatherDamage;
    } else if (node && Object.prototype.hasOwnProperty.call(node, "weather")) {
      screen.battleWeatherKey = node.weather;
    } else if (node && document.querySelector("#screen-adventure.active")) {
      // The game's scene renderer sets #arena.dataset.weather to WEATHER.current(node).
      // Absence of the attribute on the rendered arena means clear/indoor.
      const arena = document.querySelector("#screen-adventure.active #arena");
      const key = arena?.dataset.weather;
      if (arena && (!key || ["rain","storm","sun","fog","blizzard","gale","psyche","sand","snow","ash","breeze"].includes(key))) {
        screen.battleWeatherKey = key || null;
      }
    }
  }

  if (contextOnly === true) return screen;

  if (screen?.mode === "elite" && !screen.legendaryMega) {
    const saved = state.eventTeams?.[`zone:${screen.zone}`];
    screen.usesAdventureTeam = !Array.isArray(saved) || !saved.length;
    selectedTeam = screen.usesAdventureTeam ? state.team ?? [] : saved;
  }
  const nativePicker = !["bloc", "candy", "daily-raid"].includes(screen?.mode) ||
    (screen.mode === "bloc" && slotsMatch(10)) ||
    (screen.mode === "candy" && !screen.running && slotsMatch(6)) ||
    (screen.mode === "daily-raid" && (slotsMatch(2) || slotsMatch(6)) && pickerSprite?.id === screen.target);
  function slotsMatch(count) {
    return picker?.querySelectorAll("#evt-team .slot").length === count;
  }
  if (picker && nativePicker && ["capture", "elite", "elite-league", "bloc", "candy", "daily-raid"].includes(screen?.mode)) {
    const slots = Array.from(picker.querySelectorAll("#evt-team .slot"));
    if (slots.length) {
      // Daily raid picker has RAID.MINE + RAID.LENT = 6 slots; screen.size stays 2
      // (the own-team slots the simulator searches) while slots carry own + f: lent uids.
      if (screen.mode !== "daily-raid") screen.size = slots.length;
      if (screen.mode === "elite" || screen.legendaryMega) screen.usesAdventureTeam = false;
      selectedTeam = slots.map((slot) => slot.dataset.uid).filter(Boolean);
      if (screen.mode === "daily-raid" && Array.isArray(screen.lentMons)) {
        for (const mon of screen.lentMons) mon.selected = selectedTeam.includes(mon.uid);
      }
    }
  }

  if (["elite","capture","daily-raid"].includes(screen?.mode) || screen?.timedMega || screen?.legendaryMega) {
    // v0.6.331: the ghost/dark night bonus applies only in the night/moon legendary zones —
    // never in daily raids, timed/legendary mega raids, the world boss or other captures.
    screen.night = ["elite", "capture"].includes(screen?.mode) && screen.encounter !== "raid" &&
      !screen.worldBoss && !screen.timedMega && !screen.legendaryMega && nightLegendZones.has(Number(screen.zone));
  }

  if (drawer && ["elite", "capture"].includes(screen?.mode)) {
    screen.moveTitle = drawer.querySelector(".mvd-head h3")?.textContent?.trim() ?? "";
    screen.moves = Array.from(drawer.querySelectorAll(".mvd-row[data-k]"), (row) => ({
      key: row.dataset.k,
      role: row.classList.contains("rage") ? "rage" : row.classList.contains("riposte") ? "counter" : "normal",
      type: row.querySelector("[data-type]")?.dataset.type,
    }));
  }

  const road = Array.isArray(state.road) ? state.road : [];
  if (!picker && screen?.mode === "capture" && screen.encounter === "zone") {
    if (adventure?.zone?.id === screen.zone && road.length) {
      selectedTeam = road;
    } else if (!selectedTeam.length && !screen.timedMega) {
      selectedTeam = state.team ?? [];
      screen.usesAdventureTeam = true;
    }
  }
  if (screen?.mode === "capture" && screen.encounter === "raid" && adventure?.event?.raid &&
      (!screen.target || adventure.event.id === screen.target)) {
    const node = adventure.nodes?.find?.((entry) => entry.raid && entry.id === adventure.event.id);
    if (node) screen.raidWeather = node.weatherDamage ?? {};
    const allies = Array.isArray(state.raids?.allies) ? state.raids.allies : [];
    const selectedAllies = new Set(allies.map((mon) => mon.uid));
    const roadHasAllies = road.some((uid) => selectedAllies.has(uid));
    if (!picker && roadHasAllies) selectedTeam = road.filter((uid) => !selectedAllies.has(uid));
    screen.raidAllies = allies.filter((mon) => Number.isInteger(mon?.id) && mon.level > 0 &&
      (!roadHasAllies || road.includes(mon.uid)))
      .map(({id, level, shiny, rank, statMult, taste, ban}) => ({
        id, level, shiny: Boolean(shiny), rank: Math.max(0, Math.min(5, Number(rank) || 0)),
        statMult: Number.isFinite(statMult) && statMult > 0 ? statMult : 1,
        taste, bannedMoves: Array.isArray(ban) ? ban : [],
      }));
  }

  // Fixed simulator uses the selected boss's rules and saved zone team, not
  // the Pokémon drawer or raid currently open in the game.
  const liveScreen = screen;
  if (pinnedSimulation && Number.isSafeInteger(pinnedSimulation.target) &&
      ["elite", "capture"].includes(pinnedSimulation.mode)) {
    const fixed = pinnedSimulation;
    screen = {mode:fixed.mode, target:fixed.target, zone:fixed.zone ?? fixed.target,
      tier:fixed.tier, chroma:fixed.chroma ?? null, legendaryMega:Boolean(fixed.legendaryMega),
      worldBoss:Boolean(fixed.worldBoss), level:100, size:6, encounter:"zone", region:fixed.region, fixed:true, title:fixed.title,
      night: nightLegendZones.has(Number(fixed.zone ?? fixed.target)), again: Boolean(fixed.again)};
    // v0.6.40: a pinned world-boss elite also needs the week's 3 types when the save knows them.
    if (fixed.worldBoss) {
      const trio = readArceusTrio(raidView?.querySelector(".wb-capv") ?? null, state.wb);
      if (trio) { screen.trio = trio.types; if (trio.hpx) screen.trioHpx = trio.hpx; }
    }
    const saved = state.eventTeams?.[`zone:${screen.zone}`];
    screen.usesAdventureTeam = !Array.isArray(saved) || !saved.length;
    selectedTeam = screen.usesAdventureTeam ? state.team ?? [] : saved;
  }

  const under = state.under ?? {};
  const slots = Array.isArray(under.slots) ? under.slots.filter(Boolean) : [];
  const extra = Math.max(0, Math.min(3, Math.floor(Number(under.extra) || 0)));
  const bayCount = 1 + extra;
  const occupiedBays = new Map();
  const unplaced = [];
  for (const slot of slots) {
    if (Number.isInteger(slot.bay) && slot.bay >= 0 && slot.bay < bayCount && !occupiedBays.has(slot.bay)) {
      occupiedBays.set(slot.bay, slot);
    } else {
      unplaced.push(slot);
    }
  }
  for (let bay = 0; bay < bayCount && unplaced.length; bay++) {
    if (!occupiedBays.has(bay)) occupiedBays.set(bay, unplaced.shift());
  }
  const expeditionNow = Date.now();
  const expeditionPreview = screen?.mode === "expedition" && slots.length ? {
    count: occupiedBays.size,
    // Display-only destination floors, independent of reward preview and simulation inputs.
    currentFloors: [...occupiedBays].flatMap(([bay, slot]) =>
      !Number.isFinite(slot?.recalled) && Number.isSafeInteger(slot?.res?.floors) && slot.res.floors >= 0
        ? [{bay, theme: slot.theme, floor: slot.res.floors, endAt: Number.isFinite(slot.end) ? slot.end : null}] : []),
    runs: revealExpeditions ? [...occupiedBays].flatMap(([bay, slot]) => {
      const result = slot?.res;
      if (!Number.isSafeInteger(result?.floors) || result.floors < 0 || !Number.isFinite(slot.end)) return [];
      const from = Number.isSafeInteger(slot.from) && slot.from > 0 ? slot.from : 1;
      const recalled = Number.isFinite(slot.recalled);
      if (recalled && (!Number.isFinite(slot.start) || !Array.isArray(result.at))) return [];
      const time = recalled ? slot.recalled : expeditionNow;
      let cleared = null;
      if (!recalled && time >= slot.end) {
        cleared = result.floors;
      } else if (Number.isFinite(slot.start) && Array.isArray(result.at)) {
        const step = (time - slot.start) / 2800;
        cleared = 0;
        while (cleared < result.at.length && result.at[cleared] <= step) cleared++;
        cleared = Math.min(result.floors, cleared);
      }
      const floor = recalled ? cleared : result.floors;
      const remaining = cleared === null ? null : new Map();
      const rewards = new Map();
      const loot = Array.isArray(result.loot) ? result.loot : [];
      for (let index = from - 1; index < Math.min(floor, loot.length); index++) {
        const entries = loot[index];
        for (const entry of Array.isArray(entries) ? entries : []) {
          const {k: kind, id, t: tier, type, n: amount} = entry ?? {};
          const key = kind === "money" || kind === "shards" ? ""
            : kind === "item" && typeof id === "string" ? id
              : kind === "geode" && Number.isInteger(tier) && tier >= 0 && tier < 5 ? tier
                : kind === "plate" && typeof type === "string" ? type
                  : kind === "fossil" && Number.isInteger(id) && id > 0 ? id : null;
          const count = kind === "money" || kind === "shards" ? amount : 1;
          if (key === null || !Number.isSafeInteger(count) || count <= 0) continue;
          const rewardKey = JSON.stringify([kind, key]);
          for (const totals of index >= cleared && remaining ? [rewards, remaining] : [rewards]) {
            const reward = totals.get(rewardKey) ?? {kind, key, count: 0};
            reward.count += count;
            totals.set(rewardKey, reward);
          }
        }
      }
      const team = (Array.isArray(slot.mons) ? slot.mons : []).flatMap((mon) => {
        if (!Number.isInteger(mon?.id) || mon.id < 1) return [];
        const xp = result.xp?.[mon.uid]?.[floor - 1];
        const totalXp = Number.isSafeInteger(xp) && xp > 0 ? xp : 0;
        const earnedXp = cleared < from ? 0 : result.xp?.[mon.uid]?.[cleared - 1] ?? 0;
        return [{id: mon.id, shiny: Boolean(mon.shiny), xp: totalXp,
          remainingXp: Math.max(0, totalXp - earnedXp)}];
      });
      return [{bay, theme: slot.theme, start: slot.start,
        from, floor, end: slot.end, recalled, rewards: [...rewards.values()],
        remainingRewards: remaining ? [...remaining.values()] : null, team}];
    }).sort((a, b) => a.bay - b.bay) : null,
  } : null;
  if (contextOnly === "expedition-preview") return expeditionPreview;
  const adventureRewardView = (screen?.mode === "farm" || screen?.megaInChapter) && Array.isArray(adventure?.nodes) &&
    Number.isSafeInteger(adventure.node) && adventure.node >= 0;
  const mapStoneContext = showMegaRotation || (adventureRewardView && adventureItems.chapters?.[adventure.chapter]?.spots?.length)
    ? readMapStoneContext() : null;
  const adventureRewards = adventureRewardView ? readAdventureRewards() : null;

  function hasMapStone(key, shiny) {
    const amounts = state.mega?.[shiny ? "s" : "g"]?.[key];
    return Array.isArray(amounts) && amounts.some(count => Number(count) > 0);
  }

  function mapStoneProgress(key, onRoute) {
    const mega = state.mega ?? {};
    const shiny = Object.hasOwn(mega.wait ?? {}, key) ? Boolean(mega.wait[key])
      : mega.spot?.key === key ? Boolean(mega.spot.shiny) : null;
    const battleCount = Math.max(0, Math.floor(Number(state.stats?.battles) || 0));
    const last = Number(mega.qb?.[key]);
    const gap = adventureItems.spotGap ?? 15;
    const attempts = Math.max(0, Math.floor(Number(mega.q?.[key]) || 0));
    const storedDry = mega.qd?.[key];
    const dry = Math.max(0, Math.floor(Number(storedDry !== undefined ? storedDry
      : (hasMapStone(key, false) || hasMapStone(key, true) ? 0 : attempts)) || 0));
    const baseRate = adventureItems.spotRate ?? .01;
    const pity = adventureItems.spotPity;
    const p = pity ? Math.min(1, baseRate + Math.max(0, dry + 2 - pity.from) * pity.step) : baseRate;
    const step = Number(pity?.step) || 0;
    const guaranteedAt = pity && step > 0 && baseRate < 1 ? pity.from - 1 + Math.ceil((1 - baseRate) / step) : null;
    return {pending: onRoute && shiny !== null, waiting: !onRoute && shiny !== null, shiny, gap,
      attempts, dry, baseRate, boosted: pity ? p > baseRate : false, p, baseP: baseRate,
      pityFrom: guaranteedAt === null ? null : pity.from, guaranteedAt,
      normalFound: hasMapStone(key, false), shinyFound: hasMapStone(key, true),
      remainingBattles: Number.isFinite(last) && battleCount >= last ? Math.max(0, gap - (battleCount - last)) : 0,
    };
  }

  function kalosLeagueCleared(adv) {
    const kalos = adventureItems.champions?.kalos;
    return kalos ? (adv?.badges ?? []).includes(kalos.badge) || adv?.unlocked > kalos.index : null;
  }

  function mapRotationWeather(chapter, row, route, now, night) {
    const rules = adventureItems.mapStoneWeather;
    if (!rules || !route?.climate) return {key: undefined};
    const slot = Math.floor(now / rules.slotMs);
    const until = (slot + 1) * rules.slotMs;
    const fixed = Array.isArray(row.fixedWeather) ? row.fixedWeather[slot % row.fixedWeather.length] : row.fixedWeather;
    if (fixed) return {key: fixed, until};

    function roll(key) {
      let hash = 2166136261;
      for (const letter of key) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619);
      hash = Math.imul(hash ^ hash >>> 16, 2246822507);
      hash = Math.imul(hash ^ hash >>> 13, 3266489909);
      return ((hash ^ hash >>> 16) >>> 0) / 4294967296;
    }

    const raid = kalosLeagueCleared(state.adv) && row.timed?.find(event => event.when && event.raw.includes(route.raw));
    if (raid) {
      let streak = 0;
      while (streak < 16 && roll("mraid:" + raid.key + "|" + (slot - streak)) < rules.raidChance) streak++;
      if (streak % 2) return {key: raid.when, until};
    }
    const calm = key => raid?.when === key ? ({storm: "rain", blizzard: "snow"}[key] ?? key) : key;

    const roamers = (rules.roaming?.GROUPS ?? []).filter(({regions, unlock}) =>
      regions.includes(row.region) && (typeof unlock === "number" ? state.dex?.[unlock] : state.adv?.badges?.includes(unlock)))
      .flatMap(({ids}) => ids.filter(id => !state.roam?.caught?.includes(id)));
    const positions = roamers.map(id => ({id, ...state.roam?.at?.[id]}));
    const nearby = positions.find(position => position.ch === chapter && position.until > now);
    if (nearby) {
      const key = rules.roaming.WEATHER[nearby.id];
      if (key) return {key: calm(key), until: Math.min(until, nearby.until)};
    }
    // A roaming Pokémon chooses its next chapter randomly. Wait for the game's new position.
    if (positions.some(position => !(position.until > now))) return {key: undefined};
    const nextChange = Math.min(until, ...positions.map(({until}) => until));

    const salt = "ch" + chapter;
    let streak = 0;
    while (streak < 64 && roll(salt + "|" + (slot - streak)) < rules.chance) streak++;
    if (streak % 2 === 0) return {key: null, until: nextChange};
    const inTime = key => !night || !rules.daylight.includes(key);
    const entries = Object.entries(row.weatherWeights ?? route.climate).filter(([key]) => inTime(key));
    let draw = roll(slot + "|" + salt) * entries.reduce((total, [, weight]) => total + weight, 0);
    const selected = entries.find(([, weight]) => (draw -= weight) <= 0)?.[0];
    const key = [selected, ...(rules.translate[selected] ?? [])].find(key => route.climate[key] && inTime(key));
    return {key: calm(key) ?? null, until: nextChange};
  }

  function readMapStoneContext() {
    const adv = state.adv;
    const kalosDone = kalosLeagueCleared(adv);
    const now = Math.max(Date.now(), Number(localStorage.getItem("pokecatch.clock")) || 0);
    const time = new Date(now);
    const hour = time.getHours();
    const night = hour >= 20 || hour < 8;
    const clock = [hour, time.getMinutes()].map(value => String(value).padStart(2, "0")).join(":");
    const sunrise = new Date(now);
    if (hour >= 20) sunrise.setDate(sunrise.getDate() + 1);
    sunrise.setHours(8, 0, 0, 0);
    const pc = roster.flatMap(row => {
      const id = Number(packed ? row?.[1] : row?.id);
      if (!id) return [];
      const region = packed ? state.mz?.r?.[row[4]] : row.reg;
      return [{id: shinyDex?.formBase?.[id] ?? shinyDex?.megaBase?.[id] ?? id, level: packed ? row[2] : row.level,
        uid: packed ? row[0] : row.uid, region: region === "kanto2" ? "johto" : region || "kanto"}];
    });
    const currentChapter = Number.isInteger(adv?.chapter) && !adv.zone && !adv.event && !adv.league && !adv.tower ? adv.chapter : null;
    const activeNodes = currentChapter !== null && Array.isArray(adv.nodes) ? adv.nodes.slice(adv.node ?? 0) : [];
    const onMap = new Set(activeNodes.flatMap(node => node?.type === "item" && node.find?.gem ? [node.find.gem] : []));
    return {kalosDone, now, clock, night, sunrise: +sunrise, pc, currentChapter, onMap};
  }

  function mapStoneChapter(chapter, row, context = mapStoneContext) {
    if (!row.spots?.length) return [];
    const {kalosDone, now, night, sunrise, pc, currentChapter, onMap} = context;
    const link = state.link;
    const local = link?.to ? pc.filter(mon => (mon.region === link.to) === (row.region === link.to)) : pc;
    const localIds = new Set(local.map(({id}) => id));
    const side = link?.to && (row.region === link.to ? "to" : "from");
    const switchingSide = side && side !== link.side;
    const idsFor = uids => {
      const selected = new Set(uids ?? []);
      return new Set(local.filter(({uid}) => selected.has(uid)).map(({id}) => id));
    };
    const planned = idsFor(switchingSide ? link.stash?.team : state.team);
    if (switchingSide && !planned.size && local.length) {
      const starter = local.reduce((best, mon) => mon.level > best.level ? mon : best);
      planned.add(starter.id);
    }
    // The chapter is built before healTeam copies the saved party to the road party.
    const road = !switchingSide && currentChapter !== null ? idsFor(state.road) : null;
    const team = road?.size ? road : planned;
    const current = currentChapter === chapter;
    const progress = row.spots.map(rule => mapStoneProgress(rule.key, current && onMap.has(rule.key)));
    const weatherByRoute = new Map(row.spots.filter(rule => rule.climate)
      .map(rule => [rule.raw, mapRotationWeather(chapter, row, rule, now, night)]));

    return row.spots.map((rule, order) => {
      const weather = weatherByRoute.get(rule.raw) ?? {};
      // `inside` drops use the clock night (indoor nodes have no weather slot), like the game's
      // M(rule, weatherSet) = weatherSet.has("night") || (rule.inside && night).
      const nightMatches = rule.inside ? night : night || weather.key === "night";
      const whenMatches = !rule.when || (rule.when === "night" ? nightMatches : weather.key === rule.when);
      const missingTeam = rule.team.filter(id => !team.has(id));
      // The first matching stone owns the draw, even while that stone is on cooldown.
      const prior = row.spots.slice(0, order).find((other, index) =>
        other.raw === rule.raw && progress[index].shiny === null &&
        !(progress[index].normalFound && progress[index].shinyFound) && other.team.every(id => team.has(id)) &&
        (!other.when || (other.when === "night" ? night : weather.key === undefined || weather.key === other.when)));
      const avoid = prior?.team.find(id => !rule.team.includes(id)) ?? null;
      return {...progress[order], key: rule.key, place: rule.place, team: rule.team, when: rule.when, kalosDone,
        region: row.regionName ?? row.region, regionKey: row.region, chapter: row.chapter ?? String(chapter), chapterIndex: chapter,
        current, whenMatches, locked: Number.isFinite(state.adv?.unlocked) && chapter > state.adv.unlocked,
        missingPc: rule.team.filter(id => !localIds.has(id)), missingTeam,
        needsTeamSync: missingTeam.length > 0 && missingTeam.every(id => planned.has(id)),
        avoid, avoidInWeather: prior?.when !== "night" && weather.key === undefined ? prior?.when : null,
        weatherKnown: rule.climate ? weather.key !== undefined : null, weather: rule.climate ? weather.key ?? null : null,
        deadline: rule.when === "night" && night ? sunrise : rule.climate && whenMatches ? weather.until : null,
      };
    });
  }

  function mapStoneCollected(stone) {
    return !stone.pending && !stone.waiting && stone.normalFound && stone.shinyFound;
  }

  function readMegaRotation(context = mapStoneContext) {
    const {kalosDone, clock, night} = context;
    const unlocked = kalosDone === true;
    if (!unlocked) return {unlocked, clock, night, stops: [], completed: 0};
    const rows = Object.entries(adventureItems.chapters ?? {}).flatMap(([index, row]) => mapStoneChapter(Number(index), row, context));
    const stops = rows.filter(stone => !mapStoneCollected(stone));
    return {unlocked, clock, night, stops, completed: rows.length - stops.length};
  }

  const megaRotation = showMegaRotation ? readMegaRotation() : null;

  function readAdventureRewards() {
    const chapter = adventureItems.chapters?.[adventure.chapter] ?? {};
    const gifts = adventure.gifts ?? {};
    const badges = new Set(adventure.badges ?? []);
    const kalosDone = kalosLeagueCleared(adventure);
    const remaining = adventure.nodes.slice(adventure.node);
    const currentWild = remaining.filter(node => node?.type === "wild");
    // Rotom static encounters (v0.4.72, condition filter v0.4.73). The ids, Korean names,
    // places, chapter climates and weather fields mirror live app.js v0.6.311
    // (CHAPTERS/HABITATS/WEATHER/MegaChapters). Kept local to this injected function:
    // dailyFieldData is a content-script global and is not visible to scripting.executeScript.
    const rotomStatic = {
      479: {name: "로토무", place: "숲의 양옥집 TV", raw: "Télé du Vieux Château", ch: 49,
        time: ["night"], weather: [], once: "rotom-tv", requires: [], chance: 1},
      47901: {name: "히트로토무", place: "227번도로", raw: "Route 227", ch: 65,
        time: [], weather: ["ash", "sun"], once: "rotom-heat", requires: [479], chance: 0.25},
      47902: {name: "워시로토무", place: "213번도로", raw: "Route 213", ch: 52,
        time: [], weather: ["rain", "storm"], once: "rotom-wash", requires: [479], chance: 0.25},
      47903: {name: "프로스트로토무", place: "217번도로", raw: "Route 217", ch: 55,
        time: ["night"], weather: ["blizzard"], once: "rotom-frost", requires: [479], chance: 0.25},
      47904: {name: "스핀로토무", place: "골짜기 발전소", raw: "Les Éoliennes", ch: 49,
        time: [], weather: ["storm"], once: "rotom-fan", requires: [479], chance: 0.25},
      47905: {name: "커트로토무", place: "자랑의 뒷마당", raw: "Jardin Trophée", ch: 52,
        time: ["day"], weather: [], once: "rotom-mow", requires: [479], chance: 0.25},
    };
    const rotomChapters = {
      49: {climate: {rain: 16, sun: 4.75, storm: 5}},
      52: {climate: {rain: 20, sun: 5.5, storm: 3, fog: 2}},
      55: {climate: {snow: 16, blizzard: 17},
        megaCalm: {key: "abomasite", when: "blizzard", calm: "snow", places: ["Route 216", "Route 217"]}},
      65: {climate: {rain: 5, sun: 2.5, snow: 2, storm: 1.5, ash: 3, sand: 4}},
    };
    const rotomNodes = {
      "Vieux Château": {ch: 49, climate: null},
      "Route 227": {ch: 65, climate: {ash: 3, sun: 0.5}},
      "Route 213": {ch: 52, climate: {sun: 1.5, rain: 1, storm: 0.5}},
      "Route 217": {ch: 55, climate: {blizzard: 6, snow: 2}},
      "Les Éoliennes": {ch: 49, climate: {storm: 2, rain: 2, sun: 0.25}},
      "Jardin Trophée": {ch: 52, climate: {rain: 2, sun: 1, storm: 0.5}},
    };
    const rotomRules = adventureItems.mapStoneWeather ?? {slotMs: 3600000, chance: 0.54, raidChance: 0.075,
      daylight: ["sun"],
      translate: {rain: ["snow"], storm: ["rain", "snow"], snow: ["rain", "blizzard"], sun: [], sand: [], ash: [],
        fog: [], blizzard: ["snow", "rain"], breeze: [], gale: [], psyche: []}};
    const gameNow = Math.max(Date.now(), Number(localStorage.getItem("pokecatch.clock")) || 0);
    const gameHour = new Date(gameNow).getHours();
    const night = gameHour >= 20 || gameHour < 8;
    const rotomRoll = key => {
      let hash = 2166136261;
      for (const letter of key) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619);
      hash = Math.imul(hash ^ hash >>> 16, 2246822507);
      hash = Math.imul(hash ^ hash >>> 13, 3266489909);
      return ((hash ^ hash >>> 16) >>> 0) / 4294967296;
    };
    const rotomSlot = Math.floor(gameNow / rotomRules.slotMs);
    const rotomUnlocked = Number.isFinite(adventure.unlocked) ? adventure.unlocked : -1;
    const rotomMegaOpen = kalosLeagueCleared(adventure) === true;
    const rotomRaidActive = key => {
      const rolled = index => rotomRoll("mraid:" + key + "|" + index) < rotomRules.raidChance;
      let streak = 0;
      while (streak < 16 && rolled(rotomSlot - streak)) streak++;
      return streak % 2 === 1;
    };
    // Game WEATHER.current(node) for the rotom habitats: chapter-wide climate draw (salt "ch"+chapter)
    // validated against the node climate, with MegaChapters abomasite blizzard→snow calming on 216/217.
    const rotomWeather = raw => {
      const node = rotomNodes[raw];
      const chapterClimate = node && rotomChapters[node.ch];
      if (!node?.climate || !chapterClimate) return null;
      const calm = chapterClimate.megaCalm;
      const calmOn = Boolean(calm && rotomMegaOpen && rotomUnlocked >= node.ch);
      if (calmOn && rotomRaidActive(calm.key)) return calm.when;
      const salt = "ch" + node.ch;
      let streak = 0;
      while (streak < 64 && rotomRoll(salt + "|" + (rotomSlot - streak)) < rotomRules.chance) streak++;
      if (streak % 2 === 0) return null;
      const entries = Object.entries(chapterClimate.climate).filter(([key]) => !(night && rotomRules.daylight.includes(key)));
      if (!entries.length) return null;
      const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
      let draw = rotomRoll(rotomSlot + "|" + salt) * total;
      let selected = entries[0][0];
      for (const [key, weight] of entries) if ((draw -= weight) <= 0) { selected = key; break; }
      const valid = key => node.climate[key] > 0 && !(night && rotomRules.daylight.includes(key));
      const result = valid(selected) ? selected : (rotomRules.translate?.[selected] || []).find(valid) || null;
      if (result && calmOn && result === calm.when && calm.places.includes(raw)) return calm.calm;
      return result;
    };
    const rotomFound = normalAdventure ? (adventure.nodes ?? []).flatMap((node, index) => {
      const id = node?.type === "static" ? Number(node.id) : null;
      if (!id || !Object.hasOwn(rotomStatic, id)) return [];
      const meta = rotomStatic[id];
      return [{id, name: meta.name, place: chapter.places?.[node.name] ?? meta.place, remaining: index >= adventure.node}];
    }) : [];
    // Without a static node in adv.nodes, the game would only spawn one on the next chapter start
    // when the chapter matches, the once-gift is unset, prerequisites are caught and the current
    // in-game time/weather satisfy the form. Otherwise no row is emitted and the panel hides it.
    const rotomMissing = normalAdventure && !rotomFound.length
      ? Object.entries(rotomStatic).flatMap(([id, meta]) => {
        if (Number(adventure.chapter) !== meta.ch) return [];
        if (gifts[meta.once]) return [];
        if (!(meta.requires ?? []).every(required => Boolean(state.dex?.[required]))) return [];
        const phase = night ? "night" : "day";
        if (meta.time.length && !meta.time.includes(phase)) return [];
        if (meta.weather.length && !meta.weather.includes(rotomWeather(meta.raw))) return [];
        return [{id: Number(id), name: meta.name, place: chapter.places?.[meta.raw] ?? meta.place, chance: meta.chance}];
      }) : [];
    const rotom = normalAdventure && (rotomFound.length || rotomMissing.length)
      ? {present: rotomFound.some(node => node.remaining),
        passed: rotomFound.some(node => !node.remaining), nodes: rotomFound, missing: rotomMissing} : null;
    const completedStone = key => hasMapStone(key, false) && hasMapStone(key, true);
    const nameAt = node => chapter.places?.[node.name] ?? node.name;
    const itemCount = key => Math.max(0, Number(state.items?.[key]) || 0);
    const fixed = new Map();
    const story = [];
    const spots = new Map(mapStoneChapter(adventure.chapter, chapter).filter(stone => !mapStoneCollected(stone))
      .map(stone => [stone.key, stone]));

    for (const node of remaining) {
      if (!node) continue;
      const find = node.type === "item" ? node.find : null;
      if (find?.gem) {
        const progress = mapStoneProgress(find.gem, true);
        if (!spots.has(find.gem) && progress.pending) {
          spots.set(find.gem, {...progress, key: find.gem, place: nameAt(node), team: [], whenMatches: true, kalosDone});
        }
      } else if (find?.upTo > 0 && typeof find.item === "string" && !gifts[find.until]) {
        const have = itemCount(find.item);
        const row = fixed.get(find.item) ?? {key: find.item, count: 0, have, need: find.upTo, place: nameAt(node)};
        if (have + row.count < row.need) {
          row.count++;
          fixed.set(find.item, row);
        }
      } else if (find?.once && !gifts[find.once] &&
          (find.egg || (typeof find.item === "string" && find.item !== "rare-candy"))) {
        story.push({keys: [find.egg ? "egg:" + find.egg : find.item], place: nameAt(node)});
      }
      if (node.type === "unlock" && ["silph-scope", "devon-scope"].includes(node.once) && !gifts[node.once]) {
        story.push({keys: [node.once], place: nameAt(node)});
      }
      const reward = node.gift ?? node.reward;
      if (!reward?.items?.length || gifts[reward.key]) continue;
      const starter = gifts["starter-kanto-kalos"];
      const starterItems = {
        1: ["venusaurite"], 4: ["charizardite-x", "charizardite-y"], 7: ["blastoisinite"],
      }[starter];
      let keys = reward.items;
      if (reward.key === "gem-kanto-kalos") keys = starterItems ?? keys;
      story.push({keys, place: nameAt(node), battle: node.type === "static"});
    }

    const routeQuestKeys = new Set((chapter.quests ?? []).map(row => row.key));
    const legacyQuestKeys = new Set(["gracidea", "adamant-orb", "lustrous-orb", "light-stone", "dark-stone",
      "reveal-glass", "egg:490", "egg:636"]);
    const predicted = new Map((chapter.quests ?? []).map(rule => [rule.key + "|" + rule.raw, {...rule, itemNodes: 0}]));
    for (const node of remaining) {
      if (node?.type !== "item" || node.find) continue;
      for (const [key, rule] of Object.entries(node.loot ?? {})) {
        if (!rule || !routeQuestKeys.has(key) && !legacyQuestKeys.has(key) && !rule.upTo) continue;
        const index = key + "|" + node.name;
        const row = predicted.get(index) ?? {key, place: nameAt(node),
          ...(typeof rule === "number" ? {p: rule} : rule), itemNodes: 0};
        row.itemNodes++;
        predicted.set(index, row);
      }
    }
    const conditional = [...predicted.values()].filter(rule => !fixed.has(rule.key) && !gifts[rule.key] &&
      !gifts[rule.until] && !(rule.upTo && itemCount(rule.key) >= rule.upTo));

    const safariTypes = ["grass", "fire", "water", "bug", "electric", "rock", "fairy", "ground",
      "ghost", "flying", "ice", "fighting", "psychic", "poison", "dragon", "normal", "steel", "dark"];
    const safariDay = gameDay(gameNow);
    const safariDayIndex = Date.UTC(+safariDay.year, +safariDay.month - 1, +safariDay.day) / 86400000;
    const safariType = safariTypes[(safariDayIndex % safariTypes.length + safariTypes.length) % safariTypes.length];
    const safariDropTypes = {mawilite: ["steel", "fairy"], tyranitarite: ["rock", "ground"]};
    const drops = (chapter.drops ?? []).flatMap(rule => {
      if (rule.raw === "Safari des Amis") {
        const requiredTypes = rule.keys.flatMap(key => safariDropTypes[key] ?? []);
        if (requiredTypes.length && (!night || !requiredTypes.includes(safariType))) return [];
      }
      const keys = rule.keys.filter(key => !completedStone(key));
      if (!keys.length) return [];
      const dropPity = adventureItems.dropPity;
      const tag = rule.keys.includes("charizardite-x") || rule.keys.includes("charizardite-y") ? "charizardite" : keys[0];
      const storedDry = state.mega?.nd?.[tag];
      const attempts = Math.max(0, Math.floor(Number(state.mega?.n?.[tag]) || 0));
      const anyFound = rule.keys.some(key => hasMapStone(key, false) || hasMapStone(key, true));
      const dry = Math.max(0, Math.floor(Number(storedDry !== undefined ? storedDry : (anyFound ? 0 : attempts)) || 0));
      const from = dropPity?.from?.[String(rule.p)] ?? Math.round(1.5 / rule.p);
      const step = Number(dropPity?.step) || 0;
      const p = rule.p < 1 && step > 0 ? Math.min(1, rule.p + Math.max(0, dry + 2 - from) * step) : rule.p;
      const guaranteedAt = rule.p < 1 && step > 0 ? from - 1 + Math.ceil((1 - rule.p) / step) : null;
      return [{...rule, keys, p, baseP: rule.p, dry, boosted: p > rule.p, kalosDone,
        pityFrom: guaranteedAt === null ? null : from, guaranteedAt}];
    });
    const collections = [];
    const souls = adventureItems.souls;
    // Souls drop only from Ghost-type wild Pokémon. Most Sinnoh chapters have ghosts
    // at night only (HABITATS base/night layers), so hide the quest in daytime there.
    const ghostHours = souls?.ghostChapters?.[adventure.chapter];
    const ghostsNow = Boolean(ghostHours && ghostHours[night ? "night" : "day"]);
    if (souls?.region === chapter.region && currentWild.length && ghostsNow && !gifts[souls.once] && itemCount(souls.item) < souls.need) {
      collections.push({...souls, key: souls.item, have: itemCount(souls.item),
        missing: (souls.caught ?? []).filter(id => !state.dex?.[id]).length});
    }
    const cells = adventureItems.cells;
    if (cells?.region === chapter.region && currentWild.length && itemCount(cells.item) < cells.need) {
      collections.push({...cells, key: cells.item, have: itemCount(cells.item)});
    }
    const timed = (chapter.timed ?? []).flatMap(raid => {
      const rates = timedStoneRates(raid);
      return rates.every(rate => rate.owned) ? [] : [{...raid, rates, kalosDone, active: activeMegaKey === raid.key}];
    });
    return {fixed: [...fixed.values()], conditional, mapStones: [...spots.values()], story, drops, collections, timed, rotom};
  }

  const storedUid = mon => Array.isArray(mon) ? mon[0] : mon?.uid;
  const pensionUids = new Set((state.pension?.mons ?? []).map(entry => storedUid(entry?.mon)).filter(Boolean));
  const active = new Set(slots.flatMap((slot) => Array.isArray(slot.team)
    ? slot.team : Array.isArray(slot.mons) ? slot.mons.map(storedUid).filter(Boolean) : []));
  const candy = new Set((state.candy?.run?.mons ?? []).map((mon) => mon.src));
  const tradeMons = [state.tradeOut?.mon, state.tradeIn?.mon,
    ...(state.worldOuts ?? []).map(entry => entry?.mon), ...(state.mktOut ?? []).map(entry => entry?.mon)].filter(Boolean);
  const tradeUids = new Set(tradeMons.map(storedUid).filter(Boolean));
  const adventureTeam = Array.isArray(state.team) ? state.team : [];
  // Read the running battle independently of the visible tab. The road party
  // is the actual deployed party, unlike the saved editor's event teams.
  const runningRaid = Boolean(state.adv?.zone?.id || state.adv?.event?.raid || state.adv?.battle?.megaRaid);
  const raidRoad = Array.isArray(state.road) ? state.road : [];
  const raidEvent = state.adv?.event;
  const raidKey = state.adv?.zone?.id ? `zone:${state.adv.zone.id}` :
    raidEvent?.raid && raidEvent.reg ? `${raidEvent.fete ? "fete15" : "raid"}:${raidEvent.reg}` : null;
  const raidSaved = raidKey && state.eventTeams?.[raidKey];
  const raidActive = new Set(runningRaid ? (raidRoad.length ? raidRoad :
    Array.isArray(raidSaved) && raidSaved.length ? raidSaved : adventureTeam) : []);

  const used = under.day === today ? under.used ?? {} : {};
  const usedCount = Object.values(used).filter(Boolean).length;
  const limit = 8 + [1, 1, 0].slice(0, extra).reduce((sum, count) => sum + count, 0);
  const remaining = Math.max(0, limit - (under.day === today ? Number(under.sent) || 0 : 0));
  const expeditionHistory = {};
  if (screen?.mode === "expedition") {
    for (const [theme, log] of Object.entries(under.log ?? {})) {
      if (!/^[a-z]+$/.test(theme) || !Array.isArray(log?.t)) continue;
      const records = [];
      for (const row of log.t.slice(0, 4)) {
        if (!Array.isArray(row)) continue;
        const [floor, from, at, team] = row;
        if (!Number.isSafeInteger(floor) || floor < 0 || !Number.isSafeInteger(from) || from < 1 ||
            !Number.isFinite(at) || at <= 0 || !Array.isArray(team) || team.length !== 3) continue;
        const members = team.flatMap(member => {
          if (!Array.isArray(member)) return [];
          const [uid, id, shiny] = member;
          return typeof uid === "string" && uid && Number.isSafeInteger(id) && id > 0
            ? [{uid, id, shiny: Boolean(shiny)}] : [];
        });
        if (members.length !== 3 || new Set(members.map(member => member.uid)).size !== 3) continue;
        records.push({floor, from, at, members});
      }
      if (records.length) expeditionHistory[theme] = records;
    }
  }
  const expeditionUsed = [];
  if (screen?.mode === "expedition" && usedCount) {
    const members = [
      ...roster,
      ...slots.flatMap(slot => slot.mons ?? []),
      ...(state.pension?.mons ?? []).map(entry => entry?.mon),
      ...tradeMons,
    ];
    const seen = new Set();
    for (const row of members) {
      if (!row) continue;
      const compressed = Array.isArray(row);
      const uid = compressed ? row[0] : row.uid;
      if (!Object.hasOwn(used, uid) || !used[uid] || seen.has(uid)) continue;
      const id = Number(compressed ? row[1] : row.id);
      if (!Number.isSafeInteger(id) || id < 1) continue;
      const extras = compressed ? row[7] ?? {} : row;
      expeditionUsed.push({id, level: Number(compressed ? row[2] : row.level) || null,
        shiny: Boolean(extras.shiny), rank: Math.max(0, Math.min(5, Math.floor(Number(extras.rank) || 0)))});
      seen.add(uid);
    }
  }
  function combatRosterFingerprint() {
    let hash = 2166136261;
    const feed = value => {
      const str = JSON.stringify(value);
      for (let i = 0; i < str.length; i++) hash = Math.imul(hash ^ str.charCodeAt(i), 16777619);
    };
    for (const row of roster) {
      if (!row || typeof row !== "object") continue;
      const packed = Array.isArray(row);
      const extra = packed ? row[7] ?? {} : row;
      const uid = packed ? row[0] : row.uid;
      feed([uid, packed ? row[1] : row.id, packed ? row[2] : row.level,
        packed ? state.mz?.r?.[row[4]] : row.reg, extra.rank, extra.shiny,
        extra.statMult, extra.taste, extra.ban, extra.ivs,
        Boolean(used[uid]), active.has(uid), candy.has(uid), tradeUids.has(uid), raidActive.has(uid)]);
    }
    feed([selectedTeam, state.team, state.link?.to, state.mega?.g, state.mega?.s,
      state.adv?.badges, state.adv?.unlocked, state.adv?.paidLeaders,
      Object.entries(state.dex ?? {}).filter(([, entry]) => Array.isArray(entry) ? entry[3] : entry?.shiny).map(([id]) => id)]);
    return hash >>> 0;
  }
  function expeditionRosterFingerprint() {
    // Watch recommendation inputs, not XP or timers. Avoid returning a full
    // roster on every poll and keep its key small even with hundreds of mons.
    let hash = 2166136261;
    function feed(value) {
      const str = JSON.stringify(value);
      for (let i = 0; i < str.length; i++) hash = Math.imul(hash ^ str.charCodeAt(i), 16777619);
    }
    for (const row of roster) {
      if (!row || typeof row !== "object") continue;
      const compressed = Array.isArray(row);
      const extras = compressed ? row[7] ?? {} : row;
      const uid = compressed ? row[0] : row.uid;
      feed([uid, compressed ? row[1] : row.id, compressed ? row[2] : row.level,
        compressed ? state.mz?.r?.[row[4]] : row.reg, extras.rank, extras.shiny,
        extras.statMult, extras.taste, extras.ban, extras.ivs,
        Boolean(used[uid]), active.has(uid), candy.has(uid), tradeUids.has(uid), raidActive.has(uid)]);
    }
    // v0.4.118: an exploring team leaves the PC roster, so its ordered team,
    // theme and combat fields must enter the expedition battle key separately.
    for (const slot of slots) {
      const mons = Array.isArray(slot?.mons) ? slot.mons : [];
      feed([slot?.bay ?? null, slot?.theme ?? null, Array.isArray(slot?.team) ? slot.team : null,
        mons.map((mon) => {
          const packed = Array.isArray(mon);
          const extras = packed ? mon[7] ?? {} : mon ?? {};
          return [packed ? mon[0] : mon?.uid, packed ? mon[1] : mon?.id, packed ? mon[2] : mon?.level,
            extras.rank, extras.shiny, extras.statMult, extras.taste, extras.ban, extras.ivs, extras.sb, mon?.lent ?? extras.lent ?? null];
        })]);
    }
    feed([under.next ?? null,
      Object.entries(state.eventTeams ?? {}).filter(([key]) => key.startsWith("under:")),
      roster.length, state.link?.to, state.autoSwitch, under.best,
      state.adv?.badges, state.adv?.unlocked,
      Object.entries(state.dex ?? {}).filter(([, entry]) => Array.isArray(entry) ? entry[3] : entry?.shiny).map(([id]) => id),
      Boolean(state.wb?.live || state.seen?.[493] || state.dex?.[493])]);
    return hash >>> 0;
  }
  const dexEntries = state.dex && typeof state.dex === "object" ? Object.entries(state.dex) : null;
  const tradeStatus = worldTradeStatus();
  const tradeView = document.querySelector("#screen-trade.active") ? "trade" :
    document.querySelector("#screen-pokedex.active") ? "pokedex" : watchTrade ? "guide" : null;
  const tradeGuide = tradeView || knownContext === null ? readTradeGuide() : null;
  function averageIvs(extras, fallback = .5) {
    const ivs = Object.values(extras.ivs ?? {});
    return ivs.length && ivs.every(value => Number.isFinite(value) && value >= 0 && value <= 31)
      ? ivs.reduce((sum, value) => sum + value, 0) / (31 * ivs.length) : fallback;
  }
  function readTradeGuide() {
    // The live bundle does not expose window.Game, so the MAIN-world bridge never answers.
    // Build the guide from the saved roster plus the native PC cards that are mounted now.
    const stored = [
      ...(state.pension?.mons ?? []).map((entry) => entry?.mon),
      ...slots.flatMap((slot) => slot.mons ?? []),
    ];
    const pc = roster;
    const pending = new Set(tradeUids);
    const protectedUids = new Set([
      ...adventureTeam, ...(state.road ?? []), ...Object.values(state.eventTeams ?? {}).flat(),
      ...(state.adv?.league?.team ?? []), state.buddy?.uid, ...active, ...candy,
      ...pending,
      ...stored.map((mon) => Array.isArray(mon) ? mon[0] : mon?.uid),
    ]);
    // The native PC is virtualized and may stay mounted. Only use its actual
    // level for a matching saved UID, species, color and rank. Never infer that
    // an unmounted or an old, removed card is a currently owned Pokémon.
    const pcLevels = new Map();
    for (const card of document.querySelectorAll?.("#pc-grid .pc-cell[data-uid]:not(.ug-out)") ?? []) {
      if (!card.querySelector(".pc-xp")) continue;
      const image = card.querySelector(".sprbox img[data-id]");
      const id = Number(image?.dataset.id);
      const level = Number(card.querySelector(".lvl")?.textContent.match(/\d+/)?.[0]);
      const rank = ["", "I", "II", "III", "IV", "V"].indexOf(card.querySelector(".rk-n")?.textContent.trim() ?? "");
      const shiny = Boolean(card.querySelector(".shiny-ico") || image?.getAttribute("src")?.includes("/shiny/"));
      if (Number.isSafeInteger(id) && id > 0 && level >= 1 && level <= 100 && rank >= 0)
        pcLevels.set(card.dataset.uid, {id, level, rank, shiny});
    }
    const groups = new Map();
    const copyCounts = {};
    const seen = new Set();
    for (const row of [...pc, ...stored]) {
      if (!row || typeof row !== "object") continue;
      const compressed = Array.isArray(row);
      const extras = compressed ? row[7] ?? {} : row;
      const uid = compressed ? row[0] : row.uid;
      const id = Number(compressed ? row[1] : row.id);
      let level = Number(compressed ? row[2] : row.level);
      const observed = pcLevels.get(uid);
      if (observed?.id === id && observed.shiny === Boolean(extras.shiny) && observed.rank === (Number(extras.rank) || 0)) {
        level = Math.max(level, observed.level);
      }
      // A duplicate pending reference must not hide an actual PC copy. With a
      // saved roster only, require a native PC card as corroboration.
      const actuallyInPc = Boolean(observed?.id === id);
      if (typeof uid !== "string" || !uid || seen.has(uid) || pending.has(uid) && !actuallyInPc ||
          !Number.isSafeInteger(id) || id < 1 || !Number.isInteger(level) || level < 1 || level > 100) continue;
      seen.add(uid);
      const shiny = Boolean(extras.shiny);
      const copyKey = `${id}:${level}:${Number(shiny)}`;
      copyCounts[copyKey] = (copyCounts[copyKey] ?? 0) + 1;
      const region = (compressed ? state.mz?.r?.[row[4]] : row.reg) || "kanto";
      const currentSide = !state.link?.to || eligibleRegion(region, state.link.side === "to" ? state.link.to : null);
      const eligible = currentSide && !protectedUids.has(uid) && !shiny && !extras.fav && !extras.rank;
      const group = groups.get(id) ?? [];
      group.push({uid, id, level, shiny, currentSide, eligible, iv: averageIvs(extras)});
      groups.set(id, group);
    }
    const send = [];
    const rows = [];
    for (const [id, group] of groups) {
      const ordinary = group.filter(mon => !mon.shiny);
      const shiny = group.filter(mon => mon.shiny);
      const count100 = mons => mons.filter(mon => mon.level === 100).length;
      const maxLevel = mons => Math.max(0, ...mons.map(mon => mon.level));
      const normals = group.filter((mon) => !mon.shiny && mon.currentSide && !pending.has(mon.uid));
      // Keep the highest level normal. Prefer retaining a protected copy at a tie.
      normals.sort((a, b) => b.level - a.level || Number(a.eligible) - Number(b.eligible) || b.iv - a.iv);
      const spares = normals.slice(1).filter((mon) => mon.eligible);
      send.push(...spares.filter(mon => mon.level === 100).map(({uid, id, level, shiny, iv}) => ({uid, id, level, shiny, iv})));
      rows.push({id, count: group.length, maxLevel: Math.max(...group.map((mon) => mon.level)),
        spare: spares.length, normalCount: ordinary.length, normalMaxLevel: maxLevel(ordinary),
        normalLevel100Count: count100(ordinary),
        normalReplaceableCount: ordinary.filter(mon => mon.eligible && mon.level < 100).length, shinyCount: shiny.length, shinyMaxLevel: maxLevel(shiny),
        shinyLevel100Count: count100(shiny), level100Count: count100(group), level100Spare: count100(spares)});
    }
    const keepDup = Object.entries(state.keepDup ?? {}).flatMap(([key, enabled]) =>
      enabled && Number.isSafeInteger(Number(key)) && Number(key) > 0 ? [Number(key)] : []);
    return {rows, send, keepDup, copyCounts, chapter: Number.isInteger(state.adv?.chapter) ? state.adv.chapter : null};
  }
  function tradeGuideFingerprint() {
    const inputs = [tradeGuide, tradeStatus, state.link?.to, state.link?.side, state.items,
      state.adv?.unlocked, state.adv?.paidLeaders, state.adv?.gifts,
      (dexEntries ?? []).map(([id, entry]) => [id, Array.isArray(entry) ? entry[3] : entry?.shiny,
        Array.isArray(entry) ? entry[4] : entry?.n])];
    let hash = 2166136261;
    const serialized = JSON.stringify(inputs);
    for (let i = 0; i < serialized.length; i++) hash = Math.imul(hash ^ serialized.charCodeAt(i), 16777619);
    return hash >>> 0;
  }
  // battleKey is what the simulation itself depends on (fight target, stage, tier, night,
  // level/size, weather, allies and the other screen values the worker reads). contextKey adds
  // everything the screen may display (throws counter, trade view, friend-lend cache).
  // An in-flight calculation must survive a contextKey change whose battleKey is equal.
  const adv = state.adv ?? {};
  const lastRegion = regionProgress.at(-1)?.[1];
  const dexEnd = Math.max(151, ...regionProgress.filter(([, chapter, badge, leader]) =>
    Number(adv.unlocked) > chapter || (badge && adv.badges?.includes(badge)) ||
    (chapter === lastRegion && leader && adv.paidLeaders?.[`${chapter}:${leader}`])
  ).map(([end]) => end));
  const battleContext = [screen?.mode, screen?.target ?? screen?.zone ?? screen?.title ?? screen?.moveTitle,
    screen?.title, screen?.moveTitle,
    screen?.tier, screen?.chroma, screen?.night, screen?.leagueStart ?? screen?.chapter, screen?.region, screen?.timedMega,
    screen?.megaShiny, screen?.legendaryMega, screen?.worldBoss, screen?.fixed, screen?.day, screen?.type, screen?.taste, screen?.running, screen?.week,
    screen?.from, screen?.level, screen?.size, screen?.encounter, screen?.megaInChapter, screen?.types, screen?.moves,
    screen?.trio, screen?.trioHpx,
    screen?.battleWeather, screen?.battleWeatherKey, screen?.raidWeather, screen?.raidWeatherKey,
    screen?.raidPower, screen?.raidHpPower, screen?.raidAllies,
    state.autoSwitch !== false, dexEnd, [...pensionUids].sort(),
    screen && screen.mode !== "expedition" ? combatRosterFingerprint() : null,
    screen?.mode === "expedition" ? [today, remaining, bayCount, [...occupiedBays].map(([bay, slot]) =>
      [bay, slot.theme, slot.id ?? slot.start ?? null, slot.end ?? null]), under.next ?? null, expeditionRosterFingerprint()] : null,
    screen?.mode === "farm" ? [screen.speed, screen.completedLeagueRegions, screen.unlocked, screen.badges, screen.activeRegion] : null];
  const battleKey = JSON.stringify(battleContext);
  const daycareContext = document.querySelector("#screen-pension.active") ? "pension"
    : document.querySelector("#screen-team.active") ? "team" : null;
  const displayContextKey = JSON.stringify([...battleContext, screen?.throws, daycareContext,
    tradeView ? [tradeView, tradeGuideFingerprint()] : null,
    friendLendKey]);
  const contextKey = Object.keys(expeditionHistory).length
    ? JSON.stringify([displayContextKey, expeditionHistory]) : displayContextKey;
  // v0.5.x: 키우미집 경험치·가족 배치·파트너 효율 계산기용 스냅샷 (읽기 전용 · daycare-xp.js가 계산).
  // 수신 풀 Sn() = mons(PC+모험팀) + pension.mons + under.slots(대여 lent 제외).
  function readDaycareSnapshot() {
    const packedRows = state?.fmt === 2;
    const rows = packedRows ? state?.mz?.m : state?.mons;
    if (!Array.isArray(rows)) return null;
    const linkRaw = state.link && typeof state.link === "object" ? state.link : null;
    const link = linkRaw?.to ? {side: linkRaw.side === "to" ? "to" : "from", from: linkRaw.from ?? null, to: linkRaw.to} : null;
    const readRow = (row) => {
      if (!row || typeof row !== "object") return null;
      const compact = Array.isArray(row);
      const extras = compact ? (row[7] ?? {}) : row;
      const uid = compact ? row[0] : row.uid;
      const id = Number(compact ? row[1] : row.id);
      const level = Number(compact ? row[2] : row.level);
      if (typeof uid !== "string" || !uid || !Number.isInteger(id) || !Number.isInteger(level) || level < 1 || level > 100) return null;
      const xpRaw = Number(compact ? row[3] : row.xp);
      const regRaw = compact ? state.mz?.r?.[row[4]] : row.reg;
      const reg = regRaw === "kanto2" ? "johto" : (typeof regRaw === "string" && regRaw ? regRaw : "kanto");
      return {uid, id, level, xp: Number.isFinite(xpRaw) && xpRaw > 0 ? xpRaw : 0,
        shiny: Boolean(extras?.shiny),
        rank: Math.max(0, Math.min(5, Math.floor(Number(extras?.rank) || 0))),
        fav: Boolean(extras?.fav), reg, lent: Boolean(extras?.lent ?? row.lent)};
    };
    const teamSet = new Set((Array.isArray(state.team) ? state.team : []).map(String));
    const mons = new Map();
    const monsList = [];
    const add = (entry) => { if (!mons.has(entry.uid)) { mons.set(entry.uid, entry); monsList.push(entry); } };
    for (const row of rows) {
      const mon = readRow(row);
      if (!mon || mon.lent) continue;
      add({...mon, place: teamSet.has(mon.uid) ? "team" : "pc"});
    }
    const pension = [];
    for (const slot of Array.isArray(state.pension?.mons) ? state.pension.mons : []) {
      const mon = readRow(slot?.mon);
      if (!mon) continue;
      const candyRaw = Number(slot?.candy);
      const candy = Number.isFinite(candyRaw) ? Math.min(299999, Math.max(0, Math.floor(candyRaw))) : 0;
      // v0.6.40: pension.mons[] 에 sup:1 도우미가 섞여 저장된다(도우미 자리 · 경험치를 받지 않음).
      // v0.6.41: 메타몽 전용 자리는 같은 목록의 sup:1·lay:1 항목이다(도우미 자리를 쓰지 않음).
      const entry = {...mon, place: "pension", candy, sup: Boolean(slot?.sup), lay: Boolean(slot?.lay)};
      if (entry.sup) { entry.at = Number(slot?.at) || 0; entry.hold = Number(slot?.hold) || 0; }
      pension.push(entry);
      const existing = mons.get(entry.uid);
      if (existing) Object.assign(existing, entry);
      else add(entry);
    }
    // v0.6.41 nl(): normal helpers migrate even after supIn; old producers migrate only once.
    const updatePensionEntry = (entry, fields, clearAt = false) => {
      for (const row of new Set([entry, mons.get(entry.uid)])) {
        if (!row) continue;
        Object.assign(row, fields);
        if (clearAt) { delete row.at; delete row.hold; }
      }
    };
    for (const entry of pension.filter(m => m.sup && !m.lay && m.id === 132 && !m.shiny)) {
      if (pension.some(m => m.lay)) {
        pension.splice(pension.indexOf(entry), 1);
        updatePensionEntry(entry, {place: "pc", sup: false, lay: false, candy: 0}, true);
      } else updatePensionEntry(entry, {lay: true}, true);
    }
    if (!state.pension?.supIn) {
      const dittos = pension.filter(m => !m.sup && m.id === 132);
      const shiny = !pension.some(m => m.sup && !m.lay) && dittos.find(m => m.shiny);
      const normal = !pension.some(m => m.lay) && dittos.find(m => !m.shiny);
      if (shiny) updatePensionEntry(shiny, {sup: true, lay: false, candy: 0}, true);
      if (normal) updatePensionEntry(normal, {sup: true, lay: true, candy: 0}, true);
    }
    const eggs = (Array.isArray(state.pension?.eggs) ? state.pension.eggs : []).map((egg, index) => {
      if (!egg || typeof egg !== "object") return null;
      const id = Number(egg.id);
      return {uid: typeof egg.uid === "string" && egg.uid ? egg.uid : "egg" + index, id: Number.isInteger(id) ? id : null,
        laidAt: Number(egg.laidAt) || 0, hatchAt: Number(egg.hatchAt) || 0};
    }).filter(Boolean);
    for (const slot of Array.isArray(state.under?.slots) ? state.under.slots : []) {
      for (const row of Array.isArray(slot?.mons) ? slot.mons : []) {
        const mon = readRow(row);
        if (!mon || mon.lent) continue;
        add({...mon, place: "under"});
      }
    }
    const itemsRaw = state.items && typeof state.items === "object" ? state.items : {};
    const count = (id) => Math.max(0, Math.floor(Number(itemsRaw[id]) || 0));
    // v0.6.40 CONFIG.PENSION: 자리는 키우미집 레벨 포인트(pts) 문턱으로 열린다. 자리 구매(open) 기록은 문턱 포인트로 환산.
    const PENSION_LEVELS = [[60, "slots"], [800, "eggs"], [2500, "support"], [6000, "slots"], [13000, "eggs"], [25000, "slots"], [44000, "eggs"]];
    const legacyPts = (open) => {
      let best = 0;
      for (const cat of ["slots", "eggs", "support"]) {
        const wanted = Math.floor(Number(open?.[cat]) || 1);
        if (wanted < 2) continue;
        let seen = 1;
        for (const [need, kind] of PENSION_LEVELS) {
          if (kind !== cat) continue;
          seen++;
          if (seen === wanted) { best = Math.max(best, need); break; }
        }
      }
      return best;
    };
    const ptsRaw = Number(state.pension?.pts);
    const hatched = Math.max(0, Math.floor(Number(state.stats?.hatched) || 0));
    const pts = Math.max(0, Math.floor(Math.max(Number.isFinite(ptsRaw) ? ptsRaw : hatched * 500, legacyPts(state.pension?.open))));
    const unlockedByLevel = (cat) => 1 + PENSION_LEVELS.filter(([need, kind]) => kind === cat && pts >= need).length;
    const capOf = (cat) => (cat === "slots" ? 4 : cat === "support" ? 2 : 4);
    const openOf = (cat, used) => Math.min(capOf(cat), Math.max(1, Math.floor(Number(state.pension?.open?.[cat]) || 1), unlockedByLevel(cat), used));
    const openSlots = openOf("slots", pension.filter(entry => !entry.sup).length);
    const openSupport = openOf("support", pension.filter(entry => entry.sup && !entry.lay).length);
    const openEggs = openOf("eggs", eggs.length);
    const levelValue = 1 + PENSION_LEVELS.filter(([need]) => pts >= need).length;
    const level = {lv: levelValue, pts, from: levelValue >= 2 ? PENSION_LEVELS[levelValue - 2][0] : 0, next: PENSION_LEVELS[levelValue - 1]?.[0] ?? null};
    const badgeList = Array.isArray(state.adv?.badges) ? state.adv.badges.filter(badge => typeof badge === "string") : [];
    const roaming = badgeList.some(badge => badge === "Maître Johto" || badge === "Maître Hoenn" || badge === "Maître Sinnoh" || badge === "Maître Unys");
    const unlocked = Math.max(0, Math.floor(Number(state.adv?.unlocked) || 0));
    return {
      takenAt: Date.now(), packed: packedRows,
      unlocked, badgeList, roaming,
      trainingLocation: state.adv && !state.adv.zone && !state.adv.tower && !state.adv.event && Number.isInteger(state.adv.chapter)
        ? JSON.stringify([state.adv.chapter, state.adv.league?.reg ?? null, link?.side ?? null, link?.to ?? null]) : null,
      badges: badgeList.length,
      link, openSlots, openEggs, openSupport, pts, level, eggs, hatched,
      mons: monsList, pension,
      team: [...teamSet].filter((uid) => mons.has(uid)),
      buddy: {uid: typeof state.buddy?.uid === "string" && state.buddy.uid ? state.buddy.uid : null,
        ko: Math.max(0, Math.floor(Number(state.buddy?.ko) || 0))},
      items: {s: count("exp-candy-s"), m: count("exp-candy-m"), xl: count("exp-candy-xl"), big: count("exp-candy-big"), rare: count("rare-candy")},
      money: Math.max(0, Math.floor(Number(state.money) || 0)),
      tick: Number(state.pension?.tick) || 0,
    };
  }
  if (knownContext === contextKey) return {contextKey, unchanged: true, expeditionPreview, expeditionUsed, usedCount, remaining, adventureRewards, megaRotation,
    dailyOffers: screen?.offersOpen ? screen.availableHelpers : null, megaStone: screen?.megaStone, runs: screen?.runs,
    tradeStatus: tradeView ? {...tradeStatus, market: readLiveTradeMarket()} : tradeStatus, daycareContext, daycare: readDaycareSnapshot()};
  const reserved = new Map();
  for (let bay = 0; bay < bayCount; bay++) {
    const team = state.eventTeams?.[`under:${bay}`];
    if (!Array.isArray(team) || occupiedBays.has(bay)) continue;
    for (const uid of team) {
      if (!reserved.has(uid)) reserved.set(uid, []);
      reserved.get(uid).push(bay);
    }
  }
  const captured = [];
  const comparison = new Map();
  const expeditionMembers = new Map();
  const farmMembers = new Map();
  const farmTeam = screen?.mode === "farm" ? adventureTeam : [];
  const captureHistory = [];
  const countedCaptures = new Set();
  const owned = new Map();
  const countedOwned = new Set();
  function countOwned(uid, id, extras) {
    if (typeof uid !== "string" || uid.startsWith("f:") || extras?.lent || !Number.isSafeInteger(id) || id < 1 || countedOwned.has(uid)) return;
    countedOwned.add(uid);
    const count = owned.get(id) ?? {id, quantity: 0, shiny: 0};
    count.quantity++;
    if (extras.shiny) count.shiny++;
    owned.set(id, count);
  }

  // Zone/roaming attempts move from legTries to the captured Pokémon on success.
  // Keep excluding hatch-origin Pokémon here only: they are owned, but were
  // not directly caught by the player.
  function recordCapture(uid, id, mon, where) {
    if (typeof uid !== "string" || !Number.isSafeInteger(id) || id < 1 ||
        countedCaptures.has(uid) || mon.ot || mon.orig?.ot || mon.egg) return;
    const tries = Number.isSafeInteger(mon.tries) && mon.tries > 0 ? mon.tries : null;
    const nonCaptureLocations = ["Tour de Combat", "Souterrains", "Fête des 10 000"];
    const knownCatch = ["wild", "raid"].includes(mon.how) || (!mon.how && typeof where === "string" &&
      where.trim() && !nonCaptureLocations.includes(where) && !where.startsWith("Casino "));
    if (!tries && !knownCatch) return;
    countedCaptures.add(uid);
    captureHistory.push({id, tries});
  }

  function eligibleRegion(region, target) {
    const normalize = (key) => key === "kanto2" ? "johto" : key || "kanto";
    return !state.link?.to || (normalize(target) === state.link.to) === (normalize(region) === state.link.to);
  }
  const captureRegion = screen?.worldBoss ? "sinnoh" : screen?.legendaryMega ? "kalos" : screen?.timedMega ? megaRaids[screen.target].region
    : screen?.encounter === "zone" ? zoneRegions[screen.zone] ?? zoneRegions[screen.target] : null;

  const shinyBonuses = new Map();
  if (shinyDex) {
    const registered = new Set();
    for (const [id, entry] of Object.entries(state.dex ?? {})) {
      const shiny = Array.isArray(entry) ? entry[3] : entry?.shiny;
      if (shiny) registered.add(shinyDex.formBase[id] ?? Number(id));
    }
    for (const [region, members] of Object.entries(shinyDex.members)) {
      const caught = members.filter((id) => registered.has(id)).length;
      const step = Math.floor(caught * 10 / members.length);
      shinyBonuses.set(region, step * .02);
    }
  }

  const towerMons = screen?.mode === "tower" ? slots.flatMap(slot => slot.mons ?? []) : [];
  const projectionMons = screen?.mode === "elite" || screen?.legendaryMega
    ? [...(state.pension?.mons ?? []).map(entry => entry?.mon), ...slots.flatMap(slot => slot.mons ?? [])] : [];
  const projectionUids = new Set(projectionMons.map(storedUid).filter(Boolean));
  const eliteRegion = screen?.legendaryMega ? "kalos" : screen?.worldBoss ? "sinnoh" : screen?.fixed ? screen.region :
    state.adv?.zone?.region ?? (state.link?.side === "to" ? state.link?.to : state.link?.from);
  // ---- v0.6.40 Arceus: godStat (“신들의 신” +1%/rank V form, 18 → 20%) and the
  // same-colour world-boss locks (a form that went on an expedition or used today's
  // expedition locks every Arceus form of the same shiny state — game ne() / godOut()). ----
  const arceusRankFive = new Set();
  const arceusUsedShiny = new Set();
  const arceusAwayShiny = new Set();
  for (const row of [...roster, ...slots.flatMap((slot) => slot.mons ?? []), ...tradeMons,
      ...(state.pension?.mons ?? []).map((entry) => entry?.mon)]) {
    if (!row || typeof row !== "object") continue;
    const compressed = Array.isArray(row);
    const extras = compressed ? row[7] ?? {} : row;
    const uid = compressed ? row[0] : row.uid;
    const id = Number(compressed ? row[1] : row.id);
    if (!isArceusId(id)) continue;
    const shiny = Boolean(extras.shiny);
    if (!String(uid).startsWith("f:") && !row.lent && !extras.lent && (Number(extras.rank) || 0) >= 5) arceusRankFive.add(id);
    if (active.has(uid)) arceusAwayShiny.add(shiny);
    if (Object.hasOwn(used, uid) && used[uid]) arceusUsedShiny.add(shiny);
  }
  const arceusGodStat = arceusRankFive.size >= 18 ? 0.2 : arceusRankFive.size * 0.01;
  const towerRead = new Set();
  for (const row of [...roster, ...towerMons, ...projectionMons]) {
    if (!row || typeof row !== "object") continue;
    const compressed = Array.isArray(row);
    const extras = compressed ? row[7] ?? {} : row;
    const uid = compressed ? row[0] : row.uid;
    const id = Number(compressed ? row[1] : row.id);
    const level = Number(compressed ? row[2] : row.level);
    const region = compressed ? state.mz?.r?.[row[4]] : row.reg;
    recordCapture(uid, id, extras, compressed ? state.mz?.w?.[row[5]] : row.where);
    countOwned(uid, id, extras);
    if (typeof uid !== "string" || !Number.isInteger(id) || !Number.isInteger(level) || level < 1 || level > 100) continue;
    if (towerRead.has(uid)) continue;
    towerRead.add(uid);
    const usedToday = (Object.hasOwn(used, uid) && Boolean(used[uid])) ||
      (isArceusId(id) && arceusUsedShiny.has(Boolean(extras.shiny)));
    const away = active.has(uid) || candy.has(uid) || tradeUids.has(uid) || pensionUids.has(uid) || projectionUids.has(uid) ||
      (isArceusId(id) && arceusAwayShiny.has(Boolean(extras.shiny)));
    if (Array.isArray(selectedTeam)) comparison.set(uid, captured.length);
    if (reserved.has(uid)) expeditionMembers.set(uid, captured.length);
    const tasteStats = ["atk", "def", "spa", "spd", "spe"];
    const taste = extras.taste && tasteStats.includes(extras.taste.h) ? {
      h: extras.taste.h,
      up: Object.fromEntries(tasteStats.map((key) => [key, Number(extras.taste.up?.[key]) || 0])),
    } : null;
    if (farmTeam.includes(uid)) farmMembers.set(uid, captured.length);
    const shinySpecies = shinyDex?.megaBase?.[id] ?? id;
    captured.push({
      id, level, guideUid: uid,
      region: region === "kanto2" ? "johto" : region || "kanto",
      ...(screen?.mode === "farm" ? {xp: Math.max(0, Number(compressed ? row[3] : row.xp) || 0)} : {}),
      rank: Math.max(0, Math.min(5, Math.floor(Number(extras.rank) || 0))),
      ivPercent: averageIvs(extras, NaN) * 100,
      // v0.5.0: distinguish a confirmed rank 0 from an unknown/absent rank.
      rankKnown: extras.rank !== undefined && extras.rank !== null && extras.rank !== "" && Number.isFinite(Number(extras.rank)),
      shiny: Boolean(extras.shiny),
      shinyBonus: extras.shiny && shinyDex ? shinyBonuses.get(shinyDex.regionOf[shinySpecies]) ?? 0 : undefined,
      statMult: Number.isFinite(extras.statMult) && extras.statMult > 0 ? extras.statMult : 1,
      taste,
      reservedBays: reserved.get(uid) ?? [],
      bannedMoves: Array.isArray(extras.ban) ? extras.ban.filter((key) => typeof key === "string") : [],
      usedToday, away, raidActive: raidActive.has(uid),
      tower: screen?.mode === "tower" && !tradeUids.has(uid) && (!state.link?.to || region !== state.link.to),
      farmEligible: !away && eligibleRegion(region, screen?.activeRegion),
      expedition: !usedToday && !away && eligibleRegion(region, "sinnoh"),
      eliteLeague: !away && eligibleRegion(region, screen?.region),
      elite: !away && eligibleRegion(region, eliteRegion),
      eliteProjection: !tradeUids.has(uid) && eligibleRegion(region, eliteRegion),
      eventEligible: (!away || screen?.mode === "candy" && selectedTeam.includes(uid) && !active.has(uid) && !tradeUids.has(uid)) &&
        (screen?.mode === "daily-raid" || eligibleRegion(region, state.link?.from)),
      captureEligible: !away && (!captureRegion || eligibleRegion(region, captureRegion)),
      // v0.6.40: 아르세우스는 아르세우스와 싸울 수 없어요 (Game.can zone 493) — world boss 전 모드 제외.
      ...(screen?.worldBoss && isArceusId(id) ? {elite: false, eliteProjection: false, captureEligible: false} : {}),
      // 신들의 신: 랭크 V 아르세우스 폼 수 ×1% (18폼이면 20%) — 색·랭크와 곱연산.
      ...(isArceusId(id) && !String(uid).startsWith("f:") && !row.lent && !extras.lent ? {godStat: arceusGodStat} : {}),
    });
  }

  // Friend-lent copies (S.fl.copies): borrowed mons follow a.FriendLend rules.
  // a.FriendLend.lock: the mon's region Ligue cleared and not used today;
  // a.FriendLend.hereLock: the region where it is used must be cleared too.
  // One lent per normal team; raid lend slots (RAID.LENT = 4) use FriendGifts.bonus
  // as statMult, while stepBorrow (elite / zone / league) gives no stat bonus.
  for (const copy of friendLendCopies) {
    // a.FriendLend never offers legendary copies (Ne rejects isLegend); keep that guard.
    const available = copy.regionOk && !copy.usedToday && !copy.legendary;
    const raidMode = screen?.mode === "daily-raid";
    const eliteRegionOk = !eliteRegion || friendLendRegionDone(eliteRegion);
    const captureRegionOk = !captureRegion || friendLendRegionDone(captureRegion);
    const expeditionRegionOk = friendLendRegionDone("sinnoh");
    const leagueRegionOk = !screen?.region || friendLendRegionDone(screen.region);
    const replayOwnTeam = screen?.again === true; // elite V replay (adv.zone.again) = ownTeam, no friend lend
    // a.FriendLend.stepBorrow is offered by the live game for every zone/elite/mega-raid
    // team (only the Arceus world boss `Et.wb` has no borrow) and for the elite league;
    // the daily shiny raid keeps its own 4 lent slots (screen.lentMons, `raidMode`).
    const captureBorrow = !raidMode && !screen?.worldBoss && !replayOwnTeam && available && captureRegionOk;
    if (Array.isArray(selectedTeam)) comparison.set(copy.uid, captured.length);
    if (reserved.has(copy.uid)) expeditionMembers.set(copy.uid, captured.length);
    captured.push({
      id: copy.id, level: copy.level, guideUid: copy.uid, region: copy.region ?? "kanto",
      rank: copy.rank, rankKnown: copy.rank != null && Number.isFinite(Number(copy.rank)),
      shiny: copy.shiny, statMult: 1, taste: copy.taste,
      reservedBays: reserved.get(copy.uid) ?? [], bannedMoves: [],
      usedToday: copy.usedToday, away: false, raidActive: false,
      tower: false, farmEligible: false,
      expedition: available && expeditionRegionOk && !replayOwnTeam,
      eliteLeague: available && leagueRegionOk && !replayOwnTeam,
      elite: available && eliteRegionOk && !replayOwnTeam && !screen?.worldBoss,
      eliteProjection: false,
      eventEligible: false,
      captureEligible: captureBorrow,
      shinyBonus: copy.shinyBonus, // owner shiny-dex bonus (sb%) or SHINY_STAT_BONUS .1 fallback
      shinyBonusEstimated: copy.shinyBonusEstimated,
      lent: true, lentFrom: copy.friendUid, friendName: copy.friendName, friendLevelName: copy.levelName || "",
      friendPoints: copy.points, friendLevel: copy.levelIndex, friendBonus: copy.bonus, raidStatMult: copy.bonus, lootBonus: copy.loot,
      lentRegion: copy.region, lentRegionOk: copy.regionOk,
      liveLent: Boolean(copy.live), lentSource: copy.source, collectedAt: copy.collectedAt,
    });
  }

  // v0.4.118: current underground lineup snapshot for the "현재 편성" tab.
  // Exploring teams come only from occupied slots (theme + ordered team/mons);
  // saved teams from eventTeams['under:<bay>'] and under.next[bay]. slot.res,
  // reached floors and expeditionPreview.runs are never read here.
  function readCurrentExpedition() {
    const knownByUid = new Map(captured.map((mon) => [mon.guideUid, mon]));
    const slotMons = new Map();
    for (const slot of slots) for (const mon of Array.isArray(slot?.mons) ? slot.mons : []) {
      if (!mon || typeof mon !== "object") continue;
      const uid = Array.isArray(mon) ? mon[0] : mon.uid;
      if (typeof uid === "string" && uid && !slotMons.has(uid)) slotMons.set(uid, mon);
    }
    function normalizeMember(uid) {
      const known = knownByUid.get(uid);
      if (known) return {...known, key: uid};
      const row = slotMons.get(uid);
      if (!row) return null;
      const packed = Array.isArray(row);
      const extras = packed ? row[7] ?? {} : row;
      const id = Number(packed ? row[1] : row.id);
      const level = Number(packed ? row[2] : row.level);
      if (!Number.isSafeInteger(id) || id < 1 || !Number.isInteger(level) || level < 1 || level > 100) return null;
      const rank = Math.max(0, Math.min(5, Math.floor(Number(extras.rank) || 0)));
      const shiny = Boolean(extras.shiny);
      const statMult = Number.isFinite(extras.statMult) && extras.statMult > 0 ? extras.statMult : 1;
      const tasteStats = ["atk", "def", "spa", "spd", "spe"];
      const taste = extras.taste && tasteStats.includes(extras.taste.h) ? {
        h: extras.taste.h,
        up: Object.fromEntries(tasteStats.map((key) => [key, Number(extras.taste.up?.[key]) || 0])),
      } : null;
      const borrowed = typeof uid === "string" && uid.startsWith("f:") || Boolean(row.lent);
      const shinySpecies = shinyDex?.megaBase?.[id] ?? id;
      let shinyBonus, shinyBonusEstimated;
      if (shiny) {
        if (borrowed) {
          const rawSb = extras.sb ?? row.sb;
          const sb = rawSb != null && rawSb !== "" && typeof rawSb !== "boolean" && Number.isFinite(Number(rawSb))
            ? Math.min(20, Math.max(0, Math.floor(Number(rawSb)))) : null;
          shinyBonus = sb == null ? 0.1 : sb / 100;
          shinyBonusEstimated = sb == null;
        } else {
          shinyBonus = shinyDex ? shinyBonuses.get(shinyDex.regionOf[shinySpecies]) ?? 0 : undefined;
        }
      }
      const friendName = borrowed ? String((row.lent?.name ?? extras.lent?.name ?? "")).split("#")[0] : undefined;
      return {id, level, guideUid: uid, key: uid, region: row.reg ?? "kanto", rank,
        rankKnown: extras.rank !== undefined && extras.rank !== null && extras.rank !== "" && Number.isFinite(Number(extras.rank)),
        shiny, shinyBonus,
        ...(borrowed ? {shinyBonusEstimated} : {}), statMult, taste,
        ...(!borrowed && isArceusId(id) ? {godStat: arceusGodStat} : {}),
        reservedBays: [], bannedMoves: Array.isArray(extras.ban) ? extras.ban.filter((key) => typeof key === "string") : [],
        usedToday: false, away: false, raidActive: false, tower: false, farmEligible: false,
        expedition: false, eliteLeague: false, elite: false, eliteProjection: false, eventEligible: false, captureEligible: false,
        ...(borrowed ? {lent: true, friendName, lootBonus: 0} : {})};
    }
    function orderFromSlot(slot) {
      const mons = Array.isArray(slot?.mons) ? slot.mons : [];
      const monUids = mons.map((mon) => Array.isArray(mon) ? mon[0] : mon?.uid);
      const hasTeam = Array.isArray(slot?.team);
      if (hasTeam) {
        const team = slot.team;
        if (team.some((uid) => typeof uid !== "string" || !uid)) return {error: "unreadable"};
        if (team.length > 3) return {error: "excess"};
        if (new Set(team).size !== team.length) return {error: "duplicate"};
        const monUidSet = new Set(monUids.filter((uid) => typeof uid === "string" && uid));
        // slot.mons may only corroborate the same UIDs; an extra or replaced
        // UID is a data conflict for this row.
        if (monUidSet.size && [...monUidSet].some((uid) => !team.includes(uid))) return {error: "conflict"};
        return {uids: team};
      }
      if (!mons.length) {
        const monsMissing = slot?.team == null;
        return monsMissing ? {error: "order-unknown"} : {uids: []};
      }
      if (monUids.some((uid) => typeof uid !== "string" || !uid)) return {error: "order-unknown"};
      if (monUids.length > 3) return {error: "excess"};
      if (new Set(monUids).size !== monUids.length) return {error: "duplicate"};
      return {uids: monUids};
    }
    const rows = [];
    for (let bay = 0; bay < bayCount; bay++) {
      const occupied = occupiedBays.get(bay);
      const busy = Boolean(occupied);
      const theme = busy ? (typeof occupied.theme === "string" && occupied.theme ? occupied.theme : null) : (under.next?.[bay] ?? null);
      let reason = null, uids = [];
      if (busy) {
        const order = orderFromSlot(occupied);
        if (order.error) reason = order.error;
        else uids = order.uids;
      } else {
        const saved = state.eventTeams?.[`under:${bay}`];
        if (Array.isArray(saved)) {
          if (saved.some((uid) => typeof uid !== "string" || !uid)) reason = "unreadable";
          else if (saved.length > 3) reason = "excess";
          else if (new Set(saved).size !== saved.length) reason = "duplicate";
          else uids = saved;
        } else if (saved != null) reason = "unreadable";
      }
      let members = [];
      if (!reason) {
        if (!theme) reason = "no-theme";
        else {
          const missing = [];
          members = uids.flatMap((uid) => {
            const member = normalizeMember(uid);
            if (!member) missing.push(uid);
            return member ? [member] : [];
          });
          if (missing.length) { reason = "missing"; members = []; }
          else if (members.length === 0) reason = busy ? "empty" : "empty";
          else if (members.length < 3) reason = "incomplete";
        }
      }
      rows.push({bay, busy, theme: theme ?? null, count: members.length, members, reason,
        complete: !reason && members.length === 3});
    }
    const key = JSON.stringify(["expedition-current-v1", dexEnd, state.autoSwitch !== false,
      rows.map((row) => [row.bay, row.busy, row.theme, row.reason,
        row.members.map((mon) => [mon.guideUid, mon.id, mon.level, mon.rank, Boolean(mon.shiny),
          mon.shinyBonus ?? null, Boolean(mon.shinyBonusEstimated), mon.statMult ?? 1, mon.godStat ?? 0, mon.taste ?? null,
          mon.bannedMoves ?? [], Boolean(mon.lent), mon.lootBonus ?? 0])])]);
    return {key, bays: rows, bayCount, autoSwitch: state.autoSwitch !== false, dexEnd};
  }
  const currentExpedition = readCurrentExpedition();

  const storedMons = [
    ...(state.pension?.mons ?? []).map((entry) => entry?.mon),
    ...slots.flatMap((slot) => slot.mons ?? []),
    ...tradeMons.filter(mon => mon !== state.tradeIn?.mon),
  ];
  for (const mon of storedMons) {
    if (!mon || typeof mon !== "object") continue;
    recordCapture(mon.uid, Number(mon.id), mon, mon.where);
    countOwned(mon.uid, Number(mon.id), mon);
  }
  const pendingLegendTries = Object.entries(state.legTries ?? {}).flatMap(([key, tries]) => {
    const id = Number(key);
    return Number.isSafeInteger(id) && id > 0 && Number.isSafeInteger(tries) && tries > 0 ? [{id, tries}] : [];
  });

  const bays = Array.from({length: bayCount}, (_, bay) => {
    const occupied = occupiedBays.get(bay);
    const saved = state.eventTeams?.[`under:${bay}`];
    const team = !occupied && Array.isArray(saved) ? saved : [];
    const readyAt = Number.isFinite(occupied?.end) ? occupied.end : null;
    const endDay = readyAt != null && readyAt > Date.now() ? gameDay(readyAt) : null;
    return { bay, theme: occupied?.theme ?? under.next?.[bay] ?? null, busy: Boolean(occupied),
      nextTheme: occupied ? under.next?.[bay] ?? null : null,
      ...(occupied ? {readyAt, nextToday: !endDay || (endDay.year === parts.year &&
        endDay.month === parts.month && endDay.day === parts.day)} : {}),
      team: team.map((uid) => expeditionMembers.get(uid) ?? null) };
  });
  if (["capture", "elite", "elite-league", "bloc", "candy", "daily-raid"].includes(screen?.mode)) {
    screen.selectedCount = selectedTeam.length;
    screen.selected = Array.isArray(selectedTeam) ? selectedTeam.flatMap((uid) => comparison.has(uid) ? [comparison.get(uid)] : []) : [];
  }
  if (screen?.mode === "farm") {
    screen.team = farmTeam.map((uid) => farmMembers.get(uid)).filter(Number.isInteger);
    screen.teamSize = farmTeam.length;
    screen.buddy = farmMembers.get(state.buddy?.uid) ?? null;
  }
  const registeredCompletion = dexEntries?.flatMap(([id, entry]) => entry ? [Number(id)] : []) ?? null;
  const registeredDex = dexEntries?.flatMap(([id, entry]) =>
    Number(Array.isArray(entry) ? entry[0] : entry?.caught) > 0 ? [Number(id)] : []) ?? null;
  const registeredShinyDex = dexEntries?.flatMap(([id, entry]) =>
    (Array.isArray(entry) ? entry[3] : entry?.shiny) ? [Number(id)] : []) ?? null;
  const tradeNormalDex = dexEntries?.flatMap(([id, entry]) =>
    (Array.isArray(entry) ? entry[4] : entry?.n) === 1 ? [Number(id)] : []) ?? [];
  // Real online offers: use only the game's own current-account/side detail
  // cache. Species and wants summaries do not establish an individual offer.
  function readLiveTradeMarket() {
    const now = Date.now();
    const empty = {asOf: now, offers: [], loaded: 0, available: null, quota: null, suggestions: []};
    const user = typeof account === "string" ? account : account?.id;
    if (!user) return empty;
    const side = state.link ? state.link.side : null;
    if (state.link && side !== "from" && side !== "to") return empty;
    const suffix = user + (side ? "-" + side : "");
    const read = key => {
      try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; }
    };
    const index = read("pokecatch-trades-sp-" + suffix);
    const fresh = (at, ttl) => Number.isFinite(at) && at <= now && now - at < ttl;
    const indexFresh = fresh(index?.at, 15 * 60e3);
    const species = indexFresh && Array.isArray(index.species) ? index.species : null;
    const shinySpecies = (species ?? []).filter(row => Array.isArray(row) && Number(row[0]) > 0 && Number(row[1]) === 1 && Number(row[2]) > 0);
    const available = species ? shinySpecies.length : null;
    const known = new Set((dexEntries ?? []).filter(([,entry])=>Array.isArray(entry) ? entry[3] : entry?.shiny).map(([id])=>Number(id)));
    const suggestions = shinySpecies.filter(row=>!known.has(Number(row[0])))
      .sort((a,b)=>Number(b[3]>0)-Number(a[3]>0) || Number(b[2])-Number(a[2])).slice(0,12).map(row=>Number(row[0]));
    const cache = read("pokecatch-trades-sh-" + suffix);
    const own = new Set([state.tradeOut, ...(state.worldOuts ?? [])].map(row => row?.id).filter(Boolean));
    const offers = new Map();
    let loaded = 0;
    for (const [key, entry] of Object.entries(cache ?? {})) {
      if (!/^\d+:1$/.test(key) || !fresh(entry?.at, 5 * 60e3) ||
          indexFresh && entry.at <= index.at || !Array.isArray(entry.offers)) continue;
      loaded++;
      for (const row of entry.offers) {
        const give = Number(row?.give_id), want = Number(row?.want_id);
        const expires = Date.parse(row?.expires_at);
        if (typeof row?.id !== "string" || !row.id || own.has(row.id) || row.owner === user ||
            row.status && row.status !== "open" && row.status !== "active" ||
            ![true, 1, "1"].includes(row.give_shiny) || !Number.isSafeInteger(give) || give <= 0 ||
            Number(key.split(":")[0]) !== give || !Number.isSafeInteger(want) || want < 0 ||
            !Number.isFinite(expires) || expires <= Math.max(now, gameClock) ||
            row.friend || want === 0 && !Array.isArray(row.have)) continue;
        const level = Number(row.give_mon?.level);
        if (!Number.isInteger(level) || level < 5 || level > 100) continue;
        const validUntil = Math.min(expires, entry.at + 5 * 60e3);
        const offer = {id: row.id, give, want, have: want === 0 ? row.have.map(Number).filter(Number.isSafeInteger) : [],
          level, rank: Math.max(0, Number(row.give_mon?.rank) || 0), expires, validUntil};
        if (!offers.has(row.id) || offers.get(row.id).validUntil < validUntil) offers.set(row.id, offer);
      }
    }
    // Online day-cap differs from the saved offline world-trade counter.
    // Only trust the active native screen's actual used/cap values.
    const quotaRows = [...(document.querySelectorAll?.("#screen-trade.active .ot-dt b") ?? [])];
    const counts = quotaRows.map(node => /^\s*(\d+)\s*\/\s*(\d+)\s*$/.exec(node.textContent ?? ""));
    const quota = counts.length === 3 && counts.every(Boolean) ? counts.map(match => ({
      used: Number(match[1]), cap: Number(match[2]), left: Math.max(0, Number(match[2]) - Number(match[1])),
    })) : null;
    return {asOf: now, loaded, available, quota, suggestions, offers: [...offers.values()]};
  }
  const shinyTrade = {
    ...tradeStatus, normalDex: tradeNormalDex, shinyDex: registeredShinyDex ?? [], market: readLiveTradeMarket(),
    items: state.items ?? {}, link: state.link?.to ? {region: state.link.to, side: state.link.side} : null,
    unlocked: Number(adv.unlocked) || 0, dexEnd, gifts: Object.keys(adv.gifts ?? {}).filter(key => adv.gifts[key]),
    pool: [],
  };
  const tradeTeam = Array.isArray(state.team) ? state.team : [];
  const liveQueuedUids = new Set(tradeStatus.pendingUids);
  const marketProtected = new Set([...adventureTeam, ...raidRoad, ...Object.values(state.eventTeams ?? {}).flat(), ...(state.adv?.league?.team ?? []), state.buddy?.uid, ...active, ...candy, ...tradeUids]);
  for (const [rows, inCare] of [[roster, false], [(state.pension?.mons ?? []).map(entry => entry?.mon), true]]) {
    for (const row of rows) {
      if (!row) continue;
      const compressed = Array.isArray(row);
      const extras = compressed ? row[7] ?? {} : row;
      const uid = compressed ? row[0] : row.uid;
      if (!extras.shiny || extras.fav || typeof uid !== "string" ||
          active.has(uid) || candy.has(uid) || tradeUids.has(uid) || liveQueuedUids.has(uid) ||
          tradeTeam.length === 1 && tradeTeam[0] === uid) continue;
      const id = Number(compressed ? row[1] : row.id);
      const level = Number(compressed ? row[2] : row.level);
      if (!Number.isSafeInteger(id) || level < 1 || level > 100 || !Number.isFinite(level)) continue;
      const region = (compressed ? state.mz?.r?.[row[4]] : row.reg) || "kanto";
      if (shinyTrade.link && ((region === shinyTrade.link.region) !== (shinyTrade.link.side === "to"))) continue;
      const iv = averageIvs(extras);
      shinyTrade.pool.push({uid, marketEligible: !inCare && !marketProtected.has(uid), id, level, rank: Math.max(0, Math.min(5, Number(extras.rank) || 0)), inCare, iv});
    }
  }
  function quantities(entries, readCount, keyPattern) {
    return Object.fromEntries(Object.entries(entries ?? {}).flatMap(([key, value]) => {
      const count = readCount(value);
      return keyPattern.test(key) && Number.isSafeInteger(count) && count > 0 ? [[key, count]] : [];
    }));
  }
  const growthInventory = ["elite", "capture", "elite-league", "expedition", "farm"].includes(screen?.mode) ? {
    jewels: quantities(under.gems, Number, /^[a-z]+:[0-4]$/),
    normalStones: quantities(state.mega?.g, (stone) => Number(stone?.[0]), /^[a-z-]+$/),
    shinyStones: quantities(state.mega?.s, (stone) => Number(stone?.[0]), /^[a-z-]+$/),
    linkedRegion: state.link?.to ?? null,
  } : null;
  return {
    contextKey, battleKey, expeditionPreview, expeditionHistory, adventureRewards, megaRotation, growthInventory, captured, bays, currentExpedition, captureHistory, pendingLegendTries, dexEnd, registeredDex, registeredShinyDex, registeredCompletion,
    ownedDex: [...owned.values()], tradeGuide: tradeGuide ?? readTradeGuide(), shinyTrade, autoSwitch: state.autoSwitch !== false,
    undergroundBest: Number(under.best) || 0,
    undergroundPlates: Boolean(adv.badges?.includes("Maître Sinnoh") &&
      (state.wb?.live || state.seen?.[493] || state.dex?.[493])),
    expeditionUsed, usedCount, remaining,
    unlocked: Array.isArray(state.adv?.badges) && state.adv.badges.includes("Forêt"),
    friendLend: {
      available: Boolean(rawFriendLend) || friendLendCacheOffersCount > 0, day: rawFriendLend?.day ?? null, today,
      stale: Boolean(rawFriendLend) && rawFriendLend.day !== today, raidDone: friendLendRaidDone,
      used: {...friendLendUsed}, under: {...friendLendUnder}, steps: {...friendLendSteps},
      fp: Object.fromEntries(Object.entries(friendLendFp).flatMap(([uid, row]) =>
        Array.isArray(row) ? [[uid, [Number(row[0]) || 0, row[1] ?? null]]] : [])),
      copies: friendLendCopies,
      liveCount: friendLendCopies.filter((copy) => copy.live).length,
      cacheCount: friendLendCacheOffersCount, cacheUpdatedAt: friendLendCacheUpdatedAt, cacheSource: friendLendCacheSource,
      resetMinutes: friendLendResetMinutes,
    },
    screen, liveScreen, daycareContext, daycare: readDaycareSnapshot(),
  };
}
