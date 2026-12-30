"use strict";

// 키우미집 경험치·가족 배치·파트너(버디) 효율 계산기 — 순수 계산 모듈.
// Poke'Catch Online v0.6.354 (app.a1d85fb417.js / BUILD 94ea9c5723) 정적 분석 기준.
// 게임 번들의 Mi(키우미집 틱)·rn(가족 사탕 배분)·da(XP 가산)·Gt(레벨업 요구량)·
// ls(가족 사탕 기준값)·Qa(경험사탕)·Ls/Ks(파트너 KO 마일스톤)·io(전투 KO XP)를 1:1로 재현한다.
// 읽기 전용: 저장소·DOM·게임 상태를 바꾸지 않는다.
const DAYCARE_XP = Object.freeze({
  chapterTimeRatio: (400 / 10) ** (1 / 13),          // CONFIG.PACE → CHAPTER_TIME_RATIO
  levelGrowth: ((400 / 10) ** (1 / 13)) ** (1 / 8),  // CONFIG.XP_LEVEL_GROWTH = CHAPTER_TIME_RATIO^(1/8)
  regionXp: Object.freeze({kanto: 1, johto: 1.25, hoenn: 1.25, sinnoh: 1.35, unova: 1.35, kalos: 1.35}),
  // team-xp-progress.js와 같은 "현재 진행 지역" 표 (해금 챕터 start 이상인 가장 높은 지역).
  regionOrder: Object.freeze([
    {start: 84, key: "kalos", multiplier: 1.35},
    {start: 66, key: "unova", multiplier: 1.35},
    {start: 48, key: "sinnoh", multiplier: 1.35},
    {start: 31, key: "hoenn", multiplier: 1.25},
    {start: 14, key: "johto", multiplier: 1.25},
    {start: 0, key: "kanto", multiplier: 1},
  ]),
  // team-xp-progress.js teamXpCaps와 동일한 스토리/링크 레벨 상한 표.
  caps: Object.freeze({
    kanto: [[0, 20], [1, 24], [2, 30], [3, 38], [4, 46], [5, 54], [6, 62], [7, 70], [8, 75], [9, 83], [10, 88], [11, 93], [12, 95], [13, 100]],
    johto: [[14, 18], [15, 24], [16, 30], [17, 38], [18, 46], [19, 54], [21, 62], [22, 66], [23, 70], [24, 75], [25, 83], [26, 88], [27, 93], [28, 95], [29, 100], [30, 100]],
    hoenn: [[31, 18], [32, 22], [33, 27], [34, 32], [35, 37], [36, 42], [37, 47], [38, 52], [39, 57], [40, 62], [41, 67], [42, 72], [43, 83], [44, 88], [45, 93], [46, 95], [47, 100]],
    sinnoh: [[48, 18], [49, 22], [50, 27], [51, 32], [52, 37], [53, 42], [54, 47], [55, 52], [56, 57], [57, 62], [58, 67], [59, 72], [60, 83], [61, 88], [62, 93], [63, 95], [64, 100], [65, 100]],
    unova: [[66, 18], [67, 22], [68, 27], [69, 32], [70, 38], [71, 43], [72, 48], [73, 55], [74, 58], [75, 63], [76, 70], [77, 83], [78, 88], [79, 93], [80, 95], [81, 100], [82, 100], [83, 100]],
    kalos: [[84, 18], [85, 22], [86, 27], [87, 32], [88, 37], [89, 42], [90, 47], [91, 52], [92, 57], [93, 62], [94, 67], [95, 72], [96, 83], [97, 88], [98, 93], [99, 95], [100, 100], [101, 100]],
  }),
  rankXp: 1.5, rankMax: 5, maxLevel: 100,
  xpScale: 3, candyLevelShare: 3, expCandyMult: 0.6, ace: Object.freeze([14, 8]),
  candyMin: 5, candyMs: 5 * 60000, offlineMs: 8 * 3600 * 1000,
  shinyCandyMult: 10, pensionSlots: 4,
  expCandies: Object.freeze({
    "exp-candy-s": Object.freeze({xp: 1000, price: 1200, badges: 0}),
    "exp-candy-m": Object.freeze({xp: 15000, price: 7200, badges: 3}),
    "exp-candy-xl": Object.freeze({xp: 250000, price: 48000, badges: 6}),
    "exp-candy-big": Object.freeze({xp: 1000000, price: 96000, badges: 8}),
  }),
  buddyXpMult: 1.3, buddyKos: Object.freeze([5, 10, 20, 50, 50, 50]), buddyRampLevel: 20,
  xpWinsPerLevel: 15, xpActiveBonus: 1.1, xpBaseRef: 60, xpLowBelow: 10, xpLowMax: 3,
  tierNames: Object.freeze(["common", "uncommon", "rare", "legendary", "unique", "mega"]),
});

const daycareBaseCache = (() => {
  const table = [0];
  for (let level = 1; level <= 100; level++) table[level] = Math.floor(0.8 * Math.pow(level, 2.4) + 10);
  return table;
})();
const daycareShareCache = (() => {
  const table = [0];
  for (let level = 1; level <= 100; level++) table[level] = Math.round(daycareBaseCache[level] * DAYCARE_XP.candyLevelShare);
  return table;
})();
const daycareNextCache = new Map();

function daycareBaseXp(level) {           // $s (62111)
  const value = Math.trunc(Number(level) || 0);
  if (value >= 1 && value <= 100) return daycareBaseCache[value];
  return Math.floor(0.8 * Math.pow(value, 2.4) + 10);
}
function daycareGrowth(level) {           // ea(o).g (62118) — 단일 성장 구간 [{from:10, step:8}]
  return DAYCARE_XP.levelGrowth ** Math.max(0, (Number(level) || 0) - 10);
}
function daycareRegionMult(region) {
  if (typeof region === "number") return region;
  return DAYCARE_XP.regionXp[region] ?? 1;
}
function daycareXpToNext(level, region = "kanto", rank = 0) {   // Gt (62146)
  const lvl = Math.trunc(Number(level) || 0);
  const r = Math.min(DAYCARE_XP.rankMax, Math.max(0, Math.trunc(Number(rank) || 0)));
  const mult = daycareRegionMult(region);
  const key = lvl + "|" + mult + "|" + r;
  let value = daycareNextCache.get(key);
  if (value === undefined) {
    value = Math.floor(daycareBaseCache[lvl] !== undefined ? daycareBaseCache[lvl] * daycareGrowth(lvl) * DAYCARE_XP.xpScale * mult * Math.pow(DAYCARE_XP.rankXp, r)
      : Math.floor(0.8 * Math.pow(lvl, 2.4) + 10) * daycareGrowth(lvl) * DAYCARE_XP.xpScale * mult * Math.pow(DAYCARE_XP.rankXp, r));
    daycareNextCache.set(key, value);
  }
  return value;
}
function daycareFamilyCandyXp(level) {     // ls (62674) — 3·B(받는 개체의 현재 레벨)
  const lvl = Math.trunc(Number(level) || 0);
  return lvl >= 1 && lvl <= 100 ? daycareShareCache[lvl] : Math.round(daycareBaseXp(lvl) * DAYCARE_XP.candyLevelShare);
}
// 5분 정산 1회 지급량 (z=1 일반 / 10 이로치 입소) — 이벤트는 5분에 한 번 (rn 62808).
function daycareFamilyShare(recipientLevel, z = 1, n = 1) {
  return Math.round(daycareFamilyCandyXp(recipientLevel) * z / Math.max(1, n));
}
// 고정 L·N 기준 시간당 XP = 12 × round(3·B(L)·z/N) — z를 두 번 곱하지 않는다.
function daycarePensionXpH(recipientLevel, z = 1, n = 1) {
  return 12 * daycareFamilyShare(recipientLevel, z, n);
}
// 경험사탕 Qa (63872). 모든 지역 ace=[14,8] + 단일 성장 구간이라 B·g가 약분되어
// round(xp·0.6·REGION_XP[현재])와 같지만, 일반식 그대로 계산한다.
function daycareExpCandyXp(candyId, region = "kanto", badges = 0) {
  const candy = DAYCARE_XP.expCandies[candyId];
  if (!candy) return 0;
  const count = Math.max(0, Math.trunc(Number(badges) || 0));
  const levelCurrent = DAYCARE_XP.ace[0] + DAYCARE_XP.ace[1] * count;
  const levelKanto = DAYCARE_XP.ace[0] + DAYCARE_XP.ace[1] * count;
  const numerator = daycareBaseXp(levelCurrent) * daycareGrowth(levelCurrent) * daycareRegionMult(region);
  const denominator = daycareBaseXp(levelKanto) * daycareGrowth(levelKanto) * DAYCARE_XP.regionXp.kanto;
  return Math.round(candy.xp * DAYCARE_XP.expCandyMult * numerator / denominator);
}
function daycareRareCandyValue(level, xp, region = "kanto", rank = 0) {   // ma (62662) = Gt - xp
  return daycareXpToNext(level, region, rank) - Math.max(0, Number(xp) || 0);
}

// da (62642) 1:1: 상한(ot)이면 무시, 초과분 이월, level>=ia → xp=0, level>=ot(<ia) → xp=min(xp, Gt-1).
function daycareGainXp(mon, add, {region = "kanto", rank = mon?.rank ?? 0, ia = 100, ot = ia, lent = false} = {}) {
  if (!mon || lent || mon.level >= ot) return 0;
  let xp = mon.xp + Math.round(add);
  let level = mon.level, gained = 0;
  while (level < ot && xp >= daycareXpToNext(level, region, rank)) {
    xp -= daycareXpToNext(level, region, rank);
    level++;
    gained++;
  }
  if (level >= ia) xp = 0;
  else if (level >= ot) xp = Math.min(xp, daycareXpToNext(level, region, rank) - 1);
  mon.level = level;
  mon.xp = xp;
  return gained;
}

// 확장 도감 데이터(extension/dex-species-data.js · shiny-trade-data.js)에서 추출한 가족 뿌리·등급 표.
// (Safari 유저스크립트의 게임 페이지 범위처럼 dexSpeciesData·shinyTradeData가 없는 곳에서도 쓴다.)
const DAYCARE_FORM_BASE = {"17201":172,"35101":351,"35102":351,"35103":351,"38601":386,"38602":386,"38603":386,"41201":412,"41202":412,"41301":413,"41302":413,"42101":421,"42201":422,"42301":423,"48701":487,"49201":492,"52101":521,"55001":550,"55501":555,"59201":592,"59301":593,"64101":641,"64201":642,"64501":645,"64601":646,"64602":646,"64801":648,"66601":666,"66602":666,"66603":666,"66604":666,"66605":666,"66606":666,"66607":666,"66608":666,"66609":666,"66610":666,"66611":666,"66612":666,"66613":666,"66614":666,"66615":666,"66616":666,"66617":666,"66618":666,"66619":666,"66801":668,"66901":669,"66902":669,"66903":669,"66904":669,"67001":670,"67002":670,"67003":670,"67004":670,"67101":671,"67102":671,"67103":671,"67104":671,"67601":676,"67602":676,"67603":676,"67604":676,"67605":676,"67606":676,"67607":676,"67608":676,"67609":676,"67801":678,"68101":681,"70031":3,"70061":6,"70062":6,"70091":9,"70151":15,"70181":18,"70651":65,"70801":80,"70941":94,"71001":710,"71002":710,"71003":710,"71101":711,"71102":711,"71103":711,"71151":115,"71271":127,"71301":130,"71421":142,"71501":150,"71502":150,"71811":181,"72001":720,"72081":208,"72121":212,"72141":214,"72291":229,"72481":248,"72541":254,"72571":257,"72601":260,"72821":282,"73021":302,"73031":303,"73061":306,"73081":308,"73101":310,"73191":319,"73231":323,"73341":334,"73541":354,"73591":359,"73621":362,"73731":373,"73761":376,"73801":380,"73811":381,"73821":382,"73831":383,"73841":384,"74281":428,"74451":445,"74481":448,"74601":460,"74751":475,"75311":531,"77191":719};
const DAYCARE_FAMILY = {"2":1,"3":1,"5":4,"6":4,"8":7,"9":7,"11":10,"12":10,"14":13,"15":13,"17":16,"18":16,"20":19,"22":21,"24":23,"25":172,"26":172,"28":27,"30":29,"31":29,"33":32,"34":32,"35":173,"36":173,"38":37,"39":174,"40":174,"42":41,"44":43,"45":43,"47":46,"49":48,"51":50,"53":52,"55":54,"57":56,"59":58,"61":60,"62":60,"64":63,"65":63,"67":66,"68":66,"70":69,"71":69,"73":72,"75":74,"76":74,"78":77,"80":79,"82":81,"85":84,"87":86,"89":88,"91":90,"93":92,"94":92,"97":96,"99":98,"101":100,"103":102,"105":104,"106":236,"107":236,"110":109,"112":111,"113":440,"117":116,"119":118,"121":120,"122":439,"124":238,"125":239,"126":240,"130":129,"134":133,"135":133,"136":133,"139":138,"141":140,"143":446,"148":147,"149":147,"153":152,"154":152,"156":155,"157":155,"159":158,"160":158,"162":161,"164":163,"166":165,"168":167,"169":41,"171":170,"176":175,"178":177,"180":179,"181":179,"182":43,"183":298,"184":298,"185":438,"186":60,"188":187,"189":187,"192":191,"195":194,"196":133,"197":133,"199":79,"202":360,"205":204,"208":95,"210":209,"212":123,"217":216,"219":218,"221":220,"224":223,"226":458,"229":228,"230":116,"232":231,"233":137,"237":236,"242":440,"247":246,"248":246,"253":252,"254":252,"256":255,"257":255,"259":258,"260":258,"262":261,"264":263,"266":265,"267":265,"268":265,"269":265,"271":270,"272":270,"274":273,"275":273,"277":276,"279":278,"281":280,"282":280,"284":283,"286":285,"288":287,"289":287,"291":290,"292":290,"294":293,"295":293,"297":296,"301":300,"305":304,"306":304,"308":307,"310":309,"315":406,"317":316,"319":318,"321":320,"323":322,"326":325,"329":328,"330":328,"332":331,"334":333,"340":339,"342":341,"344":343,"346":345,"348":347,"350":349,"354":353,"356":355,"358":433,"362":361,"364":363,"365":363,"367":366,"368":366,"372":371,"373":371,"375":374,"376":374,"388":387,"389":387,"391":390,"392":390,"394":393,"395":393,"397":396,"398":396,"400":399,"402":401,"404":403,"405":403,"407":406,"409":408,"411":410,"413":412,"414":412,"416":415,"419":418,"421":420,"423":422,"424":190,"426":425,"428":427,"429":200,"430":198,"432":431,"435":434,"437":436,"444":443,"445":443,"448":447,"450":449,"452":451,"454":453,"457":456,"460":459,"461":215,"462":81,"463":108,"464":111,"465":114,"466":239,"467":240,"468":175,"469":193,"470":133,"471":133,"472":207,"473":220,"475":280,"476":299,"477":355,"478":361,"496":495,"497":495,"499":498,"500":498,"502":501,"503":501,"505":504,"507":506,"508":506,"510":509,"512":511,"514":513,"516":515,"518":517,"520":519,"521":519,"523":522,"525":524,"526":524,"528":527,"530":529,"533":532,"534":532,"536":535,"537":535,"541":540,"542":540,"544":543,"545":543,"547":546,"549":548,"552":551,"553":551,"555":554,"558":557,"560":559,"563":562,"565":564,"567":566,"569":568,"571":570,"573":572,"575":574,"576":574,"578":577,"579":577,"581":580,"583":582,"584":582,"586":585,"589":588,"591":590,"593":592,"596":595,"598":597,"600":599,"601":599,"603":602,"604":602,"606":605,"608":607,"609":607,"611":610,"612":610,"614":613,"617":616,"620":619,"623":622,"625":624,"628":627,"630":629,"634":633,"635":633,"637":636,"651":650,"652":650,"654":653,"655":653,"657":656,"658":656,"660":659,"662":661,"663":661,"665":664,"666":664,"668":667,"670":669,"671":669,"673":672,"675":674,"678":677,"680":679,"681":679,"683":682,"685":684,"687":686,"689":688,"691":690,"693":692,"695":694,"697":696,"699":698,"700":133,"705":704,"706":704,"709":708,"711":710,"713":712,"715":714};
const DAYCARE_TIERS = {"1":2,"2":2,"3":2,"4":2,"5":2,"6":2,"7":2,"8":2,"9":2,"10":0,"11":1,"12":1,"13":0,"14":1,"15":1,"16":0,"17":1,"18":1,"19":0,"20":1,"21":0,"22":1,"23":0,"24":1,"25":0,"26":1,"27":0,"28":1,"29":0,"30":1,"31":1,"32":0,"33":1,"34":1,"35":0,"36":1,"37":0,"38":1,"39":0,"40":1,"41":0,"42":1,"43":0,"44":1,"45":1,"46":0,"47":1,"48":0,"49":1,"50":0,"51":1,"52":0,"53":1,"54":0,"55":1,"56":0,"57":1,"58":0,"59":1,"60":0,"61":1,"62":1,"63":0,"64":1,"65":2,"66":0,"67":1,"68":1,"69":0,"70":1,"71":1,"72":0,"73":1,"74":0,"75":1,"76":1,"77":0,"78":1,"79":0,"80":1,"81":0,"82":1,"83":0,"84":0,"85":1,"86":0,"87":1,"88":0,"89":1,"90":1,"91":2,"92":0,"93":1,"94":2,"95":0,"96":0,"97":1,"98":0,"99":1,"100":0,"101":1,"102":0,"103":1,"104":0,"105":1,"106":2,"107":2,"108":1,"109":0,"110":1,"111":1,"112":1,"113":2,"114":0,"115":1,"116":0,"117":1,"118":0,"119":1,"120":0,"121":1,"122":1,"123":2,"124":2,"125":2,"126":2,"127":2,"128":1,"129":0,"130":2,"131":2,"132":2,"133":1,"134":2,"135":2,"136":2,"137":2,"138":2,"139":2,"140":2,"141":2,"142":2,"143":2,"144":3,"145":3,"146":3,"147":2,"148":2,"149":2,"150":3,"151":3,"152":2,"153":2,"154":2,"155":2,"156":2,"157":2,"158":2,"159":2,"160":2,"161":0,"162":1,"163":0,"164":1,"165":0,"166":1,"167":0,"168":1,"169":1,"170":0,"171":1,"172":0,"173":0,"174":0,"175":0,"176":2,"177":0,"178":1,"179":0,"180":1,"181":2,"182":1,"183":0,"184":1,"185":1,"186":1,"187":0,"188":1,"189":1,"190":0,"191":0,"192":1,"193":0,"194":0,"195":1,"196":2,"197":2,"198":0,"199":1,"200":0,"201":0,"202":1,"203":0,"204":0,"205":1,"206":2,"207":0,"208":2,"209":0,"210":1,"211":1,"212":2,"213":2,"214":2,"215":0,"216":0,"217":1,"218":0,"219":1,"220":0,"221":1,"222":1,"223":0,"224":1,"225":0,"226":2,"227":1,"228":0,"229":2,"230":1,"231":0,"232":1,"233":2,"234":0,"235":0,"236":1,"237":2,"238":2,"239":2,"240":2,"241":0,"242":2,"243":3,"244":3,"245":3,"246":2,"247":2,"248":2,"249":3,"250":3,"251":3,"252":2,"253":2,"254":2,"255":2,"256":2,"257":2,"258":2,"259":2,"260":2,"261":0,"262":1,"263":0,"264":1,"265":0,"266":1,"267":1,"268":1,"269":1,"270":0,"271":1,"272":1,"273":0,"274":1,"275":1,"276":0,"277":1,"278":0,"279":1,"280":1,"281":1,"282":2,"283":1,"284":1,"285":0,"286":1,"287":2,"288":2,"289":2,"290":0,"291":1,"292":1,"293":0,"294":1,"295":1,"296":0,"297":1,"298":0,"299":0,"300":0,"301":1,"302":1,"303":1,"304":0,"305":1,"306":2,"307":0,"308":1,"309":0,"310":1,"311":1,"312":1,"313":1,"314":1,"315":0,"316":0,"317":1,"318":0,"319":1,"320":0,"321":1,"322":0,"323":1,"324":0,"325":0,"326":1,"327":0,"328":0,"329":1,"330":1,"331":0,"332":1,"333":0,"334":1,"335":0,"336":0,"337":1,"338":1,"339":0,"340":1,"341":0,"342":1,"343":0,"344":1,"345":2,"346":2,"347":2,"348":2,"349":2,"350":2,"351":2,"352":1,"353":0,"354":1,"355":0,"356":1,"357":1,"358":1,"359":1,"360":0,"361":0,"362":1,"363":0,"364":1,"365":1,"366":0,"367":1,"368":1,"369":1,"370":0,"371":2,"372":2,"373":2,"374":2,"375":2,"376":2,"377":3,"378":3,"379":3,"380":3,"381":3,"382":3,"383":3,"384":3,"385":3,"386":3,"387":2,"388":2,"389":2,"390":2,"391":2,"392":2,"393":2,"394":2,"395":2,"396":0,"397":1,"398":1,"399":0,"400":1,"401":0,"402":1,"403":0,"404":1,"405":1,"406":0,"407":1,"408":2,"409":2,"410":2,"411":2,"412":0,"413":1,"414":1,"415":0,"416":1,"417":0,"418":0,"419":1,"420":1,"421":1,"422":0,"423":1,"424":1,"425":0,"426":1,"427":0,"428":1,"429":1,"430":1,"431":0,"432":1,"433":1,"434":0,"435":1,"436":0,"437":1,"438":0,"439":0,"440":0,"441":1,"442":2,"443":2,"444":2,"445":2,"446":1,"447":1,"448":2,"449":0,"450":1,"451":0,"452":1,"453":0,"454":1,"455":1,"456":0,"457":1,"458":2,"459":0,"460":1,"461":1,"462":1,"463":2,"464":1,"465":1,"466":2,"467":2,"468":2,"469":1,"470":2,"471":2,"472":1,"473":1,"474":2,"475":2,"476":1,"477":1,"478":1,"479":2,"480":3,"481":3,"482":3,"483":3,"484":3,"485":3,"486":3,"487":3,"488":3,"489":3,"490":3,"491":3,"492":3,"493":3,"494":3,"495":2,"496":2,"497":2,"498":2,"499":2,"500":2,"501":2,"502":2,"503":2,"504":0,"505":1,"506":0,"507":1,"508":1,"509":0,"510":1,"511":1,"512":2,"513":1,"514":2,"515":1,"516":2,"517":0,"518":1,"519":0,"520":1,"521":1,"522":0,"523":1,"524":0,"525":1,"526":1,"527":0,"528":1,"529":2,"530":2,"531":2,"532":0,"533":1,"534":1,"535":1,"536":1,"537":1,"538":1,"539":1,"540":1,"541":1,"542":1,"543":0,"544":1,"545":1,"546":0,"547":1,"548":0,"549":1,"550":0,"551":0,"552":1,"553":1,"554":0,"555":1,"556":2,"557":0,"558":1,"559":0,"560":1,"561":0,"562":0,"563":1,"564":2,"565":2,"566":2,"567":2,"568":0,"569":1,"570":2,"571":2,"572":0,"573":1,"574":0,"575":1,"576":1,"577":0,"578":1,"579":1,"580":2,"581":2,"582":0,"583":1,"584":1,"585":0,"586":1,"587":2,"588":0,"589":1,"590":0,"591":1,"592":0,"593":1,"594":2,"595":0,"596":1,"597":0,"598":1,"599":0,"600":1,"601":1,"602":1,"603":1,"604":2,"605":0,"606":1,"607":0,"608":1,"609":1,"610":2,"611":2,"612":2,"613":0,"614":1,"615":2,"616":0,"617":1,"618":0,"619":1,"620":2,"621":1,"622":0,"623":1,"624":0,"625":1,"626":2,"627":1,"628":2,"629":1,"630":2,"631":1,"632":0,"633":2,"634":2,"635":2,"636":2,"637":2,"638":3,"639":3,"640":3,"641":3,"642":3,"643":3,"644":3,"645":3,"646":3,"647":3,"648":3,"649":3,"650":2,"651":2,"652":2,"653":2,"654":2,"655":2,"656":2,"657":2,"658":2,"659":0,"660":1,"661":0,"662":1,"663":1,"664":0,"665":1,"666":1,"667":1,"668":2,"669":1,"670":1,"671":2,"672":1,"673":2,"674":0,"675":1,"676":1,"677":0,"678":1,"679":1,"680":1,"681":2,"682":2,"683":2,"684":2,"685":2,"686":1,"687":2,"688":1,"689":2,"690":0,"691":1,"692":1,"693":2,"694":0,"695":1,"696":2,"697":2,"698":2,"699":2,"700":2,"701":2,"702":2,"703":2,"704":2,"705":2,"706":2,"707":2,"708":0,"709":1,"710":1,"711":2,"712":1,"713":2,"714":1,"715":2,"716":3,"717":3,"718":3,"719":3,"720":3,"721":3,"17201":0,"20101":1,"20102":1,"20103":1,"20104":1,"20105":1,"20106":1,"20107":1,"20108":1,"20109":1,"20110":1,"20111":1,"20112":1,"20113":1,"20114":1,"20115":1,"20116":1,"20117":1,"20118":1,"20119":1,"20120":1,"20121":1,"20122":1,"20123":1,"20124":1,"20125":1,"20126":1,"20127":1,"35101":2,"35102":2,"35103":2,"38601":3,"38602":3,"38603":3,"41201":0,"41202":0,"41301":1,"41302":1,"42101":1,"42201":0,"42301":1,"47901":2,"47902":2,"47903":2,"47904":2,"47905":2,"48701":3,"49201":3,"49301":3,"49302":3,"49303":3,"49304":3,"49305":3,"49306":3,"49307":3,"49308":3,"49309":3,"49310":3,"49311":3,"49312":3,"49313":3,"49314":3,"49315":3,"49316":3,"49317":3,"52101":1,"55001":0,"55501":1,"58501":0,"58502":0,"58503":0,"58601":1,"58602":1,"58603":1,"59201":0,"59301":1,"64101":3,"64201":3,"64501":3,"64601":3,"64602":3,"64801":3,"64901":3,"64902":3,"64903":3,"64904":3,"66601":1,"66602":1,"66603":1,"66604":1,"66605":1,"66606":1,"66607":1,"66608":1,"66609":1,"66610":1,"66611":1,"66612":1,"66613":1,"66614":1,"66615":1,"66616":1,"66617":1,"66618":1,"66619":1,"66801":2,"66901":1,"66902":1,"66903":1,"66904":1,"67001":1,"67002":1,"67003":1,"67004":1,"67101":2,"67102":2,"67103":2,"67104":2,"67601":1,"67602":1,"67603":1,"67604":1,"67605":1,"67606":1,"67607":1,"67608":1,"67609":1,"67801":1,"68101":2,"70031":2,"70061":2,"70062":2,"70091":2,"70151":1,"70181":1,"70651":2,"70801":1,"70941":2,"71001":1,"71002":1,"71003":1,"71101":2,"71102":2,"71103":2,"71151":1,"71271":2,"71301":2,"71421":2,"71501":5,"71502":5,"71811":2,"72001":3,"72081":2,"72121":2,"72141":2,"72291":2,"72481":2,"72541":2,"72571":2,"72601":2,"72821":2,"73021":1,"73031":1,"73061":2,"73081":1,"73101":1,"73191":1,"73231":1,"73341":1,"73541":1,"73591":1,"73621":1,"73731":2,"73761":2,"73801":5,"73811":5,"73821":5,"73831":5,"73841":5,"74281":1,"74451":2,"74481":2,"74601":1,"74751":2,"75311":2,"77191":5,"90025":4,"90225":4};

// 가족 뿌리 Ua(id): 메가/폼 → 기본형(base) → 진화 계열 뿌리. 확장 도감 데이터(dexSpeciesData) 사용.
function daycareBaseId(id) {
  const value = Number(id);
  if (typeof dexSpeciesData !== "undefined" && dexSpeciesData?.formBase) return dexSpeciesData.formBase[value] ?? value;
  return DAYCARE_FORM_BASE[value] ?? value;
}
function daycareFamilyRoot(id) {
  const base = daycareBaseId(id);
  if (typeof dexSpeciesData !== "undefined" && dexSpeciesData?.family) return dexSpeciesData.family[base] ?? base;
  return DAYCARE_FAMILY[base] ?? base;
}
// 등급(Ta(Ua(id))): 확장 등급 테이블(shinyTradeData.rarity)을 가족 뿌리 기준으로 읽는다.
function daycareTier(id) {
  const base = daycareBaseId(id);
  const root = daycareFamilyRoot(base);
  const rarity = typeof shinyTradeData !== "undefined" && shinyTradeData?.rarity ? shinyTradeData.rarity : DAYCARE_TIERS;
  return Math.max(0, Math.min(5, Math.trunc(Number(rarity[root] ?? rarity[base] ?? 0) || 0)));
}
function daycareBuddyGoal(tier, level) {   // Ls (62677)
  const goals = DAYCARE_XP.buddyKos;
  const z = goals[Math.max(0, Math.min(goals.length - 1, Math.trunc(Number(tier) || 0)))] ?? goals[0];
  const ramp = DAYCARE_XP.buddyRampLevel;
  const lvl = Math.max(1, Number(level) || 1);
  return ramp > 0 && lvl < ramp ? Math.max(Math.min(5, z), Math.round((z * lvl) / ramp)) : z;
}
function daycareBuddyMilestoneXp(level, capped = false) {   // ls(o) — 상한이면 0
  return capped ? 0 : daycareFamilyCandyXp(level);
}
// 전투 1KO XP (io 70989~71022, 같은 레벨 야생·기본경험치 60 기준). gainXp가 Math.round로 가산한다.
function daycareKoXp(enemyLevel, {trainer = false, active = false, buddy = false, baseExp = 60, kindMult = 1, leagueMult = 1} = {}) {
  const level = Math.max(1, Math.trunc(Number(enemyLevel) || 1));
  const low = level < DAYCARE_XP.xpLowBelow
    ? 1 + (DAYCARE_XP.xpLowMax - 1) * Math.min(1, (DAYCARE_XP.xpLowBelow - level) / (DAYCARE_XP.xpLowBelow - 2))
    : 1;
  return (daycareBaseXp(level) * low / DAYCARE_XP.xpWinsPerLevel) * Math.sqrt(baseExp / DAYCARE_XP.xpBaseRef) *
    (trainer ? 1.5 : 1) * kindMult * leagueMult *
    (active ? DAYCARE_XP.xpActiveBonus : 1) * (buddy ? DAYCARE_XP.buddyXpMult : 1);
}

/* ---------------- 저장 데이터 해석 (읽기 전용) ---------------- */

function daycareCurrentRegion(unlocked, link) {
  const regions = DAYCARE_XP.regionOrder;
  if (link?.side === "from") {
    const linked = regions.find(({key}) => key === link.from);
    if (linked) return {key: linked.key, multiplier: linked.multiplier};
  }
  return regions.find(({start}) => start <= unlocked) ?? {key: "kanto", multiplier: 1};
}
function daycareCapFor(monRegion, unlocked, link, regionKey) {
  const capRegion = link?.to ? monRegion : regionKey;
  const table = DAYCARE_XP.caps[capRegion] ?? DAYCARE_XP.caps.kanto;
  return table.find(([chapter]) => chapter >= unlocked)?.[1] ?? 100;
}
function daycareSideFor(reg, link) {    // sr (63342): 링크 모드에서 생산자 reg 기준 to / from 분리
  if (!link?.to) return "all";
  return reg === link.to ? "to" : "from";
}

// save(로컬 저장 gachamon-save-v1, fmt:2 패킹 포함) → 계산용 스냅샷.
// 수신 풀 Sn() (64004) = mons(PC+모험팀) + key미집 mons + 지하통로 파견(대여 lent 제외).
function daycareSnapshotFromSave(save, now = Date.now()) {
  if (!save || typeof save !== "object") return null;
  const packed = save.fmt === 2;
  const roster = packed ? save.mz?.m : save.mons;
  if (!Array.isArray(roster)) return null;
  const linkRaw = save.link && typeof save.link === "object" ? save.link : null;
  const link = linkRaw?.to ? {side: linkRaw.side === "to" ? "to" : "from", from: linkRaw.from ?? null, to: linkRaw.to} : null;

  function readRow(row) {
    if (!row || typeof row !== "object") return null;
    const compact = Array.isArray(row);
    const extras = compact ? (row[7] ?? {}) : row;
    const uid = compact ? row[0] : row.uid;
    const id = Number(compact ? row[1] : row.id);
    const level = Number(compact ? row[2] : row.level);
    if (typeof uid !== "string" || !uid || !Number.isInteger(id) || !Number.isInteger(level) || level < 1 || level > 100) return null;
    const xpRaw = Number(compact ? row[3] : row.xp);
    const regRaw = compact ? save.mz?.r?.[row[4]] : row.reg;
    const reg = regRaw === "kanto2" ? "johto" : (typeof regRaw === "string" && regRaw ? regRaw : "kanto");
    return {
      uid, id, level, xp: Number.isFinite(xpRaw) && xpRaw > 0 ? xpRaw : 0,
      shiny: Boolean(extras?.shiny),
      rank: Math.max(0, Math.min(5, Math.floor(Number(extras?.rank) || 0))),
      fav: Boolean(extras?.fav),
      reg, lent: Boolean(extras?.lent ?? row.lent),
    };
  }

  const team = new Set((Array.isArray(save.team) ? save.team : []).map(String));
  const mons = new Map();
  const monsList = [];
  const addMon = (entry) => {
    if (mons.has(entry.uid)) return;
    mons.set(entry.uid, entry);
    monsList.push(entry);
  };
  for (const row of roster) {
    const mon = readRow(row);
    if (!mon || mon.lent) continue;
    addMon({...mon, place: team.has(mon.uid) ? "team" : "pc"});
  }
  const pension = [];
  for (const slot of Array.isArray(save.pension?.mons) ? save.pension.mons : []) {
    const mon = readRow(slot?.mon);
    if (!mon) continue;
    const candyRaw = Number(slot?.candy);
    const candy = Number.isFinite(candyRaw) ? Math.min(DAYCARE_XP.candyMs - 1, Math.max(0, Math.floor(candyRaw))) : 0;
    const entry = {...mon, place: "pension", candy};
    pension.push(entry);
    const existing = mons.get(entry.uid);
    if (existing) Object.assign(existing, entry);   // 입소한 개체는 mons(PC·팀) 목록에서도 pension으로 표시
    else addMon(entry);
  }
  for (const slot of Array.isArray(save.under?.slots) ? save.under.slots : []) {
    for (const row of Array.isArray(slot?.mons) ? slot.mons : []) {
      const mon = readRow(row);
      if (!mon || mon.lent) continue;
      addMon({...mon, place: "under"});
    }
  }
  const itemsRaw = save.items && typeof save.items === "object" ? save.items : {};
  const count = (id) => Math.max(0, Math.floor(Number(itemsRaw[id]) || 0));
  const openRaw = Number(save.pension?.open?.slots);
  const openSlots = Math.min(DAYCARE_XP.pensionSlots, Math.max(1, Number.isFinite(openRaw) ? Math.floor(openRaw) : 1, pension.length));
  return {
    takenAt: now, packed,
    unlocked: Math.max(0, Math.floor(Number(save.adv?.unlocked) || 0)),
    badges: Array.isArray(save.adv?.badges) ? save.adv.badges.length : 0,
    link, openSlots,
    trainingLocation: save.adv && !save.adv.zone && !save.adv.tower && !save.adv.event && Number.isInteger(save.adv.chapter)
      ? JSON.stringify([save.adv.chapter, save.adv.league?.reg ?? null, link?.side ?? null, link?.to ?? null]) : null,
    mons: monsList,
    pension,
    team: [...team].filter((uid) => mons.has(uid)),
    buddy: {
      uid: typeof save.buddy?.uid === "string" && save.buddy.uid ? save.buddy.uid : null,
      ko: Math.max(0, Math.floor(Number(save.buddy?.ko) || 0)),
    },
    items: {
      s: count("exp-candy-s"), m: count("exp-candy-m"), xl: count("exp-candy-xl"),
      big: count("exp-candy-big"), rare: count("rare-candy"),
    },
    money: Math.max(0, Math.floor(Number(save.money) || 0)),
    tick: Number(save.pension?.tick) || 0,
  };
}

/* ---------------- 5분 이산 정산 시뮬레이터 (Mi → rn → da) ---------------- */

function daycareNextTable(regionKey, rank) {
  const key = regionKey + "|" + rank;
  let table = daycareNextCache.get("table:" + key);
  if (!table) {
    table = new Int32Array(102);
    for (let level = 1; level <= 100; level++) table[level] = daycareXpToNext(level, regionKey, rank);
    daycareNextCache.set("table:" + key, table);
  }
  return table;
}

// 같은 가족·같은 링크 side 그룹 하나를 5분 틱으로 시뮬레이션한다.
// recipients: [{uid, level, xp, rank, ia, ot?, target}] — 상한 미달 수신자 전원 (N 분모 근거)
// producers:  [{uid, z}] — 입소 슬롯 순서. z = 1(일반) / 10(이로치 입소). 생산자 레벨은 무관.
// 반환: {tickByUid: {uid: 상한 도달 틱 번호 | null}, ticks: 사용한 틱 수}
function daycareSimulateGroup(recipients, producers, regionKey, maxTicks = 40000, battleXp = null) {
  const rec = recipients.map((r) => ({
    uid: r.uid, id: r.id, level: r.level, xp: Math.max(0, r.xp || 0), ia: r.ia, ot: r.ot ?? r.ia,
    target: Boolean(r.target), next: daycareNextTable(regionKey, r.rank),
  }));
  const tickByUid = {};
  let pending = 0;
  for (const r of rec) {
    if (r.level >= r.ot) tickByUid[r.uid] = 0;
    else if (r.target) pending++;
  }
  const active = (producers ?? []).filter((p) => p && p.z > 0);
  if ((!active.length && !battleXp) || pending === 0) {
    for (const r of rec) if (!(r.uid in tickByUid)) tickByUid[r.uid] = null;
    return {tickByUid, ticks: 0};
  }
  let tick = 0;
  const give = (r, amount, atTick = tick) => {
    let xp = r.xp + amount;
    let level = r.level;
    while (level < r.ot && xp >= r.next[level]) { xp -= r.next[level]; level++; }
    r.level = level;
    r.xp = level >= r.ia ? 0 : level >= r.ot ? Math.min(xp, r.next[level] - 1) : xp;
    if (r.target && level >= r.ot) {
      tickByUid[r.uid] = atTick;
      pending--;
    }
  };
  while (pending > 0 && tick < maxTicks) {
    tick++;
    if (battleXp) for (const r of rec) {
      let remaining = 1;
      while (r.level < r.ot && remaining > 0) {
        const rate = battleXp(r);
        if (!(rate > 0)) break;
        const missing = Math.max(0, r.next[r.level] - r.xp);
        const time = missing / rate;
        if (time > remaining) {
          give(r, remaining * rate);
          break;
        }
        remaining -= time;
        give(r, missing, tick - remaining);
      }
    }
    for (const {z} of active) {
      if (pending <= 0) break;
      const n = rec.reduce((count, r) => count + Number(r.level < r.ot), 0);
      if (!n) break;
      for (const r of rec) {
        if (r.level < r.ot) give(r, daycareFamilyShare(r.level, z, n));
      }
    }
  }
  for (const r of rec) if (!(r.uid in tickByUid)) tickByUid[r.uid] = null;
  return {tickByUid, ticks: tick};
}

/* ---------------- Mi(64305) → rn(62808) → da(62642) 1회 정산 (오프라인 포함) ---------------- */
// state: {pool: [개체…], slots: [{uid, candy}], link?} — pool·slots는 복사해서 넘긴다(함수는 직접 수정).
// elapsedMs는 8시간(OFFLINE_MS)으로 잘리고, 슬롯마다 candy ms 잔량을 유지한다.
// 틱 인덱스마다 슬롯별 rn(family, z, side)을 한 번씩 호출한다 (z=10은 횟수가 아니라 지급량에만).
function daycarePensionTick(state, elapsedMs, {region = "kanto"} = {}) {
  const pool = state.pool ?? [];
  const slots = state.slots ?? [];
  const byUid = new Map(pool.map((mon) => [mon.uid, mon]));
  const elapsed = Math.max(0, Number(elapsedMs) || 0);
  const qt = Math.min(elapsed, DAYCARE_XP.offlineMs);
  const events = [];
  if (!qt) return {events: [], ticks: 0};
  for (const slot of slots) {
    const mon = byUid.get(slot.uid);
    if (!mon || mon.id === 132) continue;             // 메타몽(132)은 가족 사탕 생산 제외 (Mi의 !nr)
    slot.candy = Math.max(0, Number(slot.candy) || 0) + qt;
    const k = Math.floor(slot.candy / DAYCARE_XP.candyMs);
    if (k) {
      slot.candy -= k * DAYCARE_XP.candyMs;
      events.push({mon, k, z: mon.shiny ? DAYCARE_XP.shinyCandyMult : 1});
    }
  }
  const maxK = events.reduce((max, event) => Math.max(max, event.k), 0);
  const settled = [];
  for (let index = 0; index < maxK; index++) {
    for (const event of events) {
      if (index >= event.k) continue;
      const family = daycareFamilyRoot(event.mon.id);
      const side = daycareSideFor(event.mon.reg, state.link ?? null);
      // rn: 이벤트마다 수신 자격(같은 가족·상한 미달·같은 side)을 다시 필터하고 N을 고정한다.
      const recipients = pool.filter((mon) => !mon.lent && daycareFamilyRoot(mon.id) === family &&
        mon.level < (mon.ot ?? mon.ia) && daycareSideFor(mon.reg, state.link ?? null) === side);
      const n = recipients.length;
      if (!n) continue;
      const fed = [];
      for (const recipient of recipients) {
        const go = Math.round(daycareFamilyCandyXp(recipient.level) * event.z / n);
        const levels = daycareGainXp(recipient, go, {region, rank: recipient.rank, ia: recipient.ia, ot: recipient.ot ?? recipient.ia});
        fed.push({uid: recipient.uid, amount: go, levels, level: recipient.level, xp: recipient.xp});
      }
      settled.push({tick: index, producer: event.mon.uid, family, z: event.z, n, fed});
    }
  }
  return {events: settled, ticks: maxK};
}

/* ---------------- 가족 단위 배치 최적화 ---------------- */

// game-data.js의 특수 폼 이름. 게임 데이터 전체를 로드하지 않는 오버레이에서도 사용한다.
const DAYCARE_FORM_NAMES = Object.freeze({
  17201: "피츄 (Troizépi)",
  20101: "안농 B",
  20102: "안농 C",
  20103: "안농 D",
  20104: "안농 E",
  20105: "안농 F",
  20106: "안농 G",
  20107: "안농 H",
  20108: "안농 I",
  20109: "안농 J",
  20110: "안농 K",
  20111: "안농 L",
  20112: "안농 M",
  20113: "안농 N",
  20114: "안농 O",
  20115: "안농 P",
  20116: "안농 Q",
  20117: "안농 R",
  20118: "안농 S",
  20119: "안농 T",
  20120: "안농 U",
  20121: "안농 V",
  20122: "안농 W",
  20123: "안농 X",
  20124: "안농 Y",
  20125: "안농 Z",
  20126: "안농 !",
  20127: "안농 ?",
  35101: "캐스퐁 (태양의 모습)",
  35102: "캐스퐁 (빗방울의 모습)",
  35103: "캐스퐁 (설운의 모습)",
  38601: "테오키스 (어택폼)",
  38602: "테오키스 (디펜스폼)",
  38603: "테오키스 (스피드폼)",
  41201: "도롱충이 (모래땅도롱)",
  41202: "도롱충이 (슈레도롱)",
  41301: "도롱마담 (모래땅도롱)",
  41302: "도롱마담 (슈레도롱)",
  42101: "체리꼬 (포지폼)",
  42201: "깝질무 (동쪽바다의 모습)",
  42301: "트리토돈 (동쪽바다의 모습)",
  47901: "로토무 (히트폼)",
  47902: "로토무 (워시폼)",
  47903: "로토무 (프로스트폼)",
  47904: "로토무 (스핀폼)",
  47905: "로토무 (커트폼)",
  48701: "기라티나 (오리진폼)",
  49201: "쉐이미 (스카이폼)",
  49301: "아르세우스 (불꽃)",
  49302: "아르세우스 (물)",
  49303: "아르세우스 (풀)",
  49304: "아르세우스 (전기)",
  49305: "아르세우스 (얼음)",
  49306: "아르세우스 (격투)",
  49307: "아르세우스 (독)",
  49308: "아르세우스 (땅)",
  49309: "아르세우스 (비행)",
  49310: "아르세우스 (에스퍼)",
  49311: "아르세우스 (벌레)",
  49312: "아르세우스 (바위)",
  49313: "아르세우스 (고스트)",
  49314: "아르세우스 (드래곤)",
  49315: "아르세우스 (악)",
  49316: "아르세우스 (강철)",
  49317: "아르세우스 (페어리)",
  52101: "켄호로우 (암컷의 모습)",
  55001: "배쓰나이 (청색근의 모습)",
  55501: "불비달마 (달마모드)",
  58501: "사철록 (여름의 모습)",
  58502: "사철록 (가을의 모습)",
  58503: "사철록 (겨울의 모습)",
  58601: "바라철록 (여름의 모습)",
  58602: "바라철록 (가을의 모습)",
  58603: "바라철록 (겨울의 모습)",
  59201: "탱그릴 (암컷의 모습)",
  59301: "탱탱겔 (암컷의 모습)",
  64101: "토네로스 (영물폼)",
  64201: "볼트로스 (영물폼)",
  64501: "랜드로스 (영물폼)",
  64601: "블랙큐레무",
  64602: "화이트큐레무",
  64801: "메로엣타 (스텝폼)",
  64901: "게노세크트 (아쿠아카세트)",
  64902: "게노세크트 (번개카세트)",
  64903: "게노세크트 (블레이즈카세트)",
  64904: "게노세크트 (프리즈카세트)",
  66601: "비비용 (군도의 모양)",
  66602: "비비용 (대륙의 모양)",
  66603: "비비용 (우아한 모양)",
  66604: "비비용 (팬시한 모양)",
  66605: "비비용 (정원의 모양)",
  66606: "비비용 (황야의 모양)",
  66607: "비비용 (빙설의 모양)",
  66608: "비비용 (정글의 모양)",
  66609: "비비용 (마린의 모양)",
  66610: "비비용 (모던한 모양)",
  66611: "비비용 (스콜의 모양)",
  66612: "비비용 (오션의 모양)",
  66613: "비비용 (볼의 모양)",
  66614: "비비용 (설국의 모양)",
  66615: "비비용 (대하의 모양)",
  66616: "비비용 (사진의 모양)",
  66617: "비비용 (사바나의 모양)",
  66618: "비비용 (태양의 모양)",
  66619: "비비용 (설원의 모양)",
  66801: "화염레오 (암컷의 모습)",
  66901: "플라베베 (노란 꽃)",
  66902: "플라베베 (오렌지색 꽃)",
  66903: "플라베베 (파란 꽃)",
  66904: "플라베베 (하얀 꽃)",
  67001: "플라엣테 (노란 꽃)",
  67002: "플라엣테 (오렌지색 꽃)",
  67003: "플라엣테 (파란 꽃)",
  67004: "플라엣테 (하얀 꽃)",
  67101: "플라제스 (노란 꽃)",
  67102: "플라제스 (오렌지색 꽃)",
  67103: "플라제스 (파란 꽃)",
  67104: "플라제스 (하얀 꽃)",
  67601: "트리미앙 (하트컷)",
  67602: "트리미앙 (스타컷)",
  67603: "트리미앙 (다이아컷)",
  67604: "트리미앙 (레이디컷)",
  67605: "트리미앙 (마담컷)",
  67606: "트리미앙 (젠틀컷)",
  67607: "트리미앙 (퀸컷)",
  67608: "트리미앙 (가부키컷)",
  67609: "트리미앙 (킹덤컷)",
  67801: "냐오닉스 (암컷의 모습)",
  68101: "킬가르도 (블레이드폼)",
  70031: "메가이상해꽃",
  70061: "메가리자몽X",
  70062: "메가리자몽Y",
  70091: "메가거북왕",
  70151: "메가독침붕",
  70181: "메가피죤투",
  70651: "메가후딘",
  70801: "메가야도란",
  70941: "메가팬텀",
  71001: "호바귀 (작은 사이즈)",
  71002: "호바귀 (큰 사이즈)",
  71003: "호바귀 (특대 사이즈)",
  71101: "펌킨인 (작은 사이즈)",
  71102: "펌킨인 (큰 사이즈)",
  71103: "펌킨인 (특대 사이즈)",
  71151: "메가캥카",
  71271: "메가쁘사이저",
  71301: "메가갸라도스",
  71421: "메가프테라",
  71501: "메가뮤츠X",
  71502: "메가뮤츠Y",
  71811: "메가전룡",
  72001: "굴레를 벗어난 후파",
  72081: "메가강철톤",
  72121: "메가핫삼",
  72141: "메가헤라크로스",
  72291: "메가헬가",
  72481: "메가마기라스",
  72541: "메가나무킹",
  72571: "메가번치코",
  72601: "메가대짱이",
  72821: "메가가디안",
  73021: "메가깜까미",
  73031: "메가입치트",
  73061: "메가보스로라",
  73081: "메가요가램",
  73101: "메가썬더볼트",
  73191: "메가샤크니아",
  73231: "메가폭타",
  73341: "메가파비코리",
  73541: "메가다크펫",
  73591: "메가앱솔",
  73621: "메가얼음귀신",
  73731: "메가보만다",
  73761: "메가메타그로스",
  73801: "메가라티아스",
  73811: "메가라티오스",
  73821: "원시가이오가",
  73831: "원시그란돈",
  73841: "메가레쿠쟈",
  74281: "메가이어롭",
  74451: "메가한카리아스",
  74481: "메가루카리오",
  74601: "메가눈설왕",
  74751: "메가엘레이드",
  75311: "메가다부니",
  77191: "메가디안시",
  90025: "피카츄",
  90225: "일러스트레이터 피카츄",
});

let daycareNameCache = null;
function daycareNameTable() {
  if (daycareNameCache) return daycareNameCache;
  const named = typeof globalThis !== "undefined" && globalThis.pokemonIconData?.named
    ? globalThis.pokemonIconData.named
    : typeof pokemonIconData !== "undefined" ? pokemonIconData?.named : null;
  const table = {};
  if (named) {
    for (const [name, id] of Object.entries(named)) {
      if (Number.isInteger(id) && id >= 1 && id <= 1025 && !(id in table)) table[id] = name;
    }
  }
  if (Object.keys(table).length) daycareNameCache = table;
  return table;
}
function daycareDisplayName(id) {
  if (typeof gameData !== "undefined" && gameData?.dex?.[id]?.name) return gameData.dex[id].name;
  const names = daycareNameTable();
  return DAYCARE_FORM_NAMES[id] ?? names[id] ?? names[daycareBaseId(id)] ?? ("도감 #" + id);
}

// snapshot → 가족별 배치 최적화·파트너 효율 결과.
// options: {koPerHour = 300, candyRatio = 5, maxTicks = 40000, candySimTickLimit = 6000}
const daycareEntryCandyRule = {minSavedH: 0.5, maxLevel: 40, candyId: "exp-candy-big"};

function daycareEntryCandyForPension(snapshot, analysis, pension) {
  const {regionKey, unlocked, link, maxTicks, candy} = analysis;
  if (!(candy.stock.big > 0 && candy.bigXp > 0)) return [];
  const alreadyIn = new Set(analysis.pension.map(mon => mon.uid));
  const byUid = new Map(snapshot.mons.map(mon => [mon.uid, mon]));
  const group = mon => daycareFamilyRoot(mon.id) + "|" + daycareSideFor(mon.reg, link);
  const toHours = tick => tick * DAYCARE_XP.candyMin / 60;
  const hints = [];
  for (const entrant of pension) {
    const base = byUid.get(entrant.uid);
    if (!base || alreadyIn.has(base.uid) || base.id === 132 || base.level >= daycareEntryCandyRule.maxLevel) continue;
    const key = group(base);
    const recipients = snapshot.mons.filter(mon => group(mon) === key).map(mon => ({
      ...mon, ia: daycareCapFor(mon.reg, unlocked, link, regionKey), target: mon.uid === base.uid,
    })).filter(mon => mon.level < mon.ia);
    const target = recipients.find(mon => mon.target);
    if (!target) continue;
    const fed = {...target};
    daycareGainXp(fed, candy.bigXp, {region: regionKey, rank: target.rank, ia: target.ia});
    if (fed.level <= target.level) continue;
    const producers = pension.filter(mon => mon.id !== 132 && group(byUid.get(mon.uid) ?? mon) === key)
      .map(mon => ({uid: mon.uid, z: mon.shiny ? DAYCARE_XP.shinyCandyMult : 1}));
    const baseTick = daycareSimulateGroup(recipients, producers, regionKey, maxTicks).tickByUid[base.uid];
    const fedTick = daycareSimulateGroup(recipients.map(mon => mon.target ? fed : mon),
      producers, regionKey, maxTicks).tickByUid[base.uid];
    if (baseTick == null || fedTick == null) continue;
    const savedH = toHours(baseTick - fedTick);
    if (savedH < daycareEntryCandyRule.minSavedH) continue;
    hints.push({...target, name: daycareDisplayName(base.id), candyId: daycareEntryCandyRule.candyId,
      candyName: "특대 경험치사탕", count: 1, xpEach: candy.bigXp, afterLevel: fed.level, afterXp: fed.xp,
      baseEtaH: toHours(baseTick), etaH: toHours(fedTick), savedH});
  }
  return hints.sort((a,b) => b.savedH - a.savedH).slice(0, candy.stock.big);
}

function daycareAnalyze(snapshot, options = {}) {
  if (!snapshot || !Array.isArray(snapshot.mons)) return null;
  const unlocked = Math.max(0, Math.floor(Number(snapshot.unlocked) || 0));
  const link = snapshot.link?.to ? snapshot.link : null;
  const region = daycareCurrentRegion(unlocked, link);
  const regionKey = region.key;
  const multiplier = region.multiplier;
  const badges = Math.max(0, Math.floor(Number(snapshot.badges) || 0));
  const maxTicks = Math.max(100, Math.floor(Number(options.maxTicks) || 40000));
  const koPerHour = Math.max(1, Number(options.koPerHour) || 300);
  const candyRatio = Math.min(30, Math.max(1, Number(options.candyRatio) || 5));
  const candySimTickLimit = Math.max(0, Math.floor(Number(options.candySimTickLimit ?? 6000)));
  const maxH = maxTicks * DAYCARE_XP.candyMin / 60;
  const openSlots = Math.min(DAYCARE_XP.pensionSlots, Math.max(1, Math.floor(Number(snapshot.openSlots) || 1)));

  const pool = snapshot.mons.map((mon) => {
    const family = daycareFamilyRoot(mon.id);
    const side = daycareSideFor(mon.reg, link);
    const ia = daycareCapFor(mon.reg, unlocked, link, regionKey);
    const capped = mon.level >= ia;
    return {...mon, family, side, ia, capped, groupKey: family + "|" + side, ditto: mon.id === 132};
  });
  const byUid = new Map(pool.map((mon) => [mon.uid, mon]));

  const pension = (Array.isArray(snapshot.pension) ? snapshot.pension : [])
    .map((slot) => {
      const base = byUid.get(slot.uid);
      if (!base) return null;
      return {...base, place: "pension", candy: Math.max(0, Number(slot.candy) || 0)};
    })
    .filter(Boolean);
  const pensionSet = new Set(pension.map((mon) => mon.uid));

  // 수신 그룹: 같은 가족 뿌리 · 같은 링크 side · 상한 미달 (N = 이 수신자 수).
  const groups = new Map();
  for (const mon of pool) {
    if (!groups.has(mon.groupKey)) {
      groups.set(mon.groupKey, {key: mon.groupKey, family: mon.family, side: mon.side, recipients: []});
    }
    if (!mon.capped) groups.get(mon.groupKey).recipients.push(mon);
  }

  // 파트너 데이터 (1마리)
  const buddyMon = snapshot.buddy?.uid ? byUid.get(snapshot.buddy.uid) ?? null : null;
  const buddyInfo = (() => {
    const kos = snapshot.buddy?.ko ?? 0;
    if (!buddyMon) {
      return {uid: snapshot.buddy?.uid ?? null, active: false, tier: 0, goal: 0, ko: kos, milestoneXp: 0,
        inTeam: false, inPension: false, inUnder: false, rawBattleXp: 0, battleXp: 0, battlePerHour: 0,
        milestonePerHour: 0, familyXpH: 0, totalXpH: 0, remaining: 0, pcWaiting: false, notes: []};
    }
    const active = buddyMon.place === "pc" || buddyMon.place === "team"; // _a() = Go(uid): l.mons(PC·팀)만
    const inTeam = snapshot.team?.includes(buddyMon.uid) || buddyMon.place === "team";
    const tier = daycareTier(buddyMon.id);
    const goal = daycareBuddyGoal(tier, buddyMon.level);
    const milestoneXp = daycareBuddyMilestoneXp(buddyMon.level, buddyMon.capped);
    const raw = daycareKoXp(buddyMon.level, {active: inTeam, buddy: inTeam});
    const battleXp = Math.round(raw);            // gainXp → da의 Math.round
    const battlePerHour = inTeam && active ? koPerHour * battleXp : 0;
    const milestonePerHour = active ? (koPerHour / goal) * milestoneXp : 0;
    // 모험팀 개체도 같은 가족 생산자가 입소해 있으면 가족사탕 XP를 함께 받는다.
    let familyXpH = 0;
    const group = groups.get(buddyMon.groupKey);
    if (group && !buddyMon.capped) {
      const n = group.recipients.length;
      let perTick = 0;
      for (const producer of pension) {
        if (producer.ditto || producer.groupKey !== buddyMon.groupKey) continue;
        perTick += Math.round(daycareFamilyCandyXp(buddyMon.level) * (producer.shiny ? DAYCARE_XP.shinyCandyMult : 1) / Math.max(1, n));
      }
      familyXpH = 12 * perTick;
    }
    return {
      uid: buddyMon.uid, id: buddyMon.id, name: daycareDisplayName(buddyMon.id), shiny: buddyMon.shiny,
      level: buddyMon.level, rank: buddyMon.rank, place: buddyMon.place,
      active, inTeam, inPension: buddyMon.place === "pension", inUnder: buddyMon.place === "under",
      pcWaiting: active && buddyMon.place === "pc",
      tier, tierName: DAYCARE_XP.tierNames[tier], goal, ko: Math.min(kos, Math.max(0, goal - 1)),
      remaining: Math.max(0, goal - Math.max(0, kos)), milestoneXp,
      rawBattleXp: raw, battleXp, battlePerHour, milestonePerHour, familyXpH,
      totalXpH: familyXpH + battlePerHour + milestonePerHour,
      koPerHour, notes: active ? [] : [buddyMon.place === "pension" ? "키우미집 입소 중 · 파트너 효과 꺼짐(카운터 유지, 꺼내면 복귀)" : "지하통로 파견 중 · 파트너 효과 꺼짐"],
    };
  })();

  const bigXp = daycareExpCandyXp("exp-candy-big", regionKey, badges);
  const xlXp = daycareExpCandyXp("exp-candy-xl", regionKey, badges);
  const stock = snapshot.items ?? {s: 0, m: 0, xl: 0, big: 0, rare: 0};

  const candidatesOf = (groupKey) => pool
    .filter((mon) => mon.place === "pc" && mon.shiny && !mon.ditto && mon.groupKey === groupKey)
    .sort((a, b) => Number(b.level === 100) - Number(a.level === 100) || Number(a.fav) - Number(b.fav) || b.level - a.level || a.uid.localeCompare(b.uid));

  const etaHours = (tick) => (tick == null ? null : tick * DAYCARE_XP.candyMin / 60);
  const etaValue = (tick) => (tick == null ? maxH * 2 : tick * DAYCARE_XP.candyMin / 60);

  // Keep all favorite targets in the plan, and score selected individuals first.
  const targets = pool.filter((mon) => mon.fav && !mon.capped);
  const selected = new Set(options.priorityUids ?? []);
  const priorities = new Set(targets.filter(mon => selected.has(mon.uid)).map(mon => mon.uid));
  const targetGroups = [];
  for (const group of groups.values()) {
    const groupTargets = group.recipients.filter((mon) => mon.fav);
    if (!groupTargets.length) continue;
    targetGroups.push({...group, targets: groupTargets});
  }

  // 현재 입소 생산자(메타몽 132 제외)의 그룹별 목록 — 입소 순서 유지.
  const currentProducersByGroup = new Map();
  for (const mon of pension) {
    if (mon.ditto) continue;
    if (!currentProducersByGroup.has(mon.groupKey)) currentProducersByGroup.set(mon.groupKey, []);
    currentProducersByGroup.get(mon.groupKey).push(mon);
  }

  const simulateFor = (group, recipients, producers) =>
    daycareSimulateGroup(recipients, producers.map((p) => ({uid: p.uid, z: p.shiny ? DAYCARE_XP.shinyCandyMult : 1})), regionKey, maxTicks);

  const sumEtaValue = (sim, targetsInGroup) => targetsInGroup.reduce((sum, t) => sum + etaValue(sim.tickByUid[t.uid]), 0);
  const scoreEta = (sim, targetsInGroup) => targetsInGroup.reduce((sum, t) =>
    sum + (priorities.size && !priorities.has(t.uid) ? 0 : etaValue(sim.tickByUid[t.uid])), 0);

  const familyResults = [];
  for (const group of targetGroups) {
    const recipients = group.recipients.map((r) => ({uid: r.uid, level: r.level, xp: r.xp, rank: r.rank, ia: r.ia, target: r.fav}));
    const currentProducers = currentProducersByGroup.get(group.key) ?? [];
    const baseSim = simulateFor(group, recipients, currentProducers);
    const baseValue = sumEtaValue(baseSim, group.targets);
    const baseScore = scoreEta(baseSim, group.targets);
    const candidates = candidatesOf(group.key);
    const limit = Math.min(openSlots, candidates.length);
    const optionsList = [{k: 0, added: [], sim: baseSim, value: baseValue, score: baseScore}];
    for (let k = 1; k <= limit; k++) {
      const added = candidates.slice(0, k);
      const sim = simulateFor(group, recipients, [...currentProducers, ...added]);
      optionsList.push({k, added, sim, value: sumEtaValue(sim, group.targets), score: scoreEta(sim, group.targets)});
    }
    familyResults.push({
      key: group.key, family: group.family, side: group.side,
      name: daycareDisplayName(group.family),
      recipients, targets: group.targets,
      N: group.recipients.length,
      currentProducers, candidates,
      candidatesShiny: candidates.filter((mon) => mon.shiny),
      baseSim, baseValue, baseScore, optionsList,
      baseSumEtaH: baseSim.tickByUid ? group.targets.reduce((sum, t) => {
        const h = etaHours(baseSim.tickByUid[t.uid]); return sum + (h == null ? maxH : h);
      }, 0) : 0,
      baseUncapped: group.targets.filter((t) => baseSim.tickByUid[t.uid] == null).length,
    });
  }
  familyResults.sort((a, b) => b.baseValue - a.baseValue || a.family - b.family);

  // ---- 빈 자리 조합(다중 선택 배낭): Σ k_f ≤ freeSlots ----
  const freeSlots = Math.max(0, openSlots - pension.length);
  const addPlanByGroup = new Map();     // key -> k
  if (freeSlots > 0 && familyResults.length) {
    // 다중 선택 배낭: choice[i][used] = i번째 가족까지 보고 used칸을 쓸 때 i번째 가족이 고른 수
    let dp = new Array(freeSlots + 1).fill(0);
    const choice = [];
    for (const fam of familyResults) {
      const next = dp.slice();
      const pick = new Array(freeSlots + 1).fill(0);
      for (let used = 0; used <= freeSlots; used++) {
        for (let k = 1; k <= freeSlots - used && k < fam.optionsList.length; k++) {
          const gain = fam.baseScore - fam.optionsList[k].score;
          if (dp[used] + gain > next[used + k] + 1e-9) {
            next[used + k] = dp[used] + gain;
            pick[used + k] = k;
          }
        }
      }
      choice.push(pick);
      dp = next;
    }
    let bestUsed = 0;
    for (let used = 1; used <= freeSlots; used++) if (dp[used] > dp[bestUsed] + 1e-9) bestUsed = used;
    let rem = bestUsed;
    for (let i = familyResults.length - 1; i >= 0 && rem > 0; i--) {
      const k = choice[i][rem];
      if (k > 0) { addPlanByGroup.set(familyResults[i].key, k); rem -= k; }
    }
  }

  // ---- 교체 조합: 현재 입소자 1명을 PC 후보로 바꿀 때의 순이득 ----
  const occupantLoss = new Map();   // occupant uid -> {loss, metamon}
  for (const occupant of pension) {
    if (occupant.ditto) { occupantLoss.set(occupant.uid, {loss: 0, metamon: true}); continue; }
    const fam = familyResults.find((f) => f.key === occupant.groupKey);
    if (!fam) { occupantLoss.set(occupant.uid, {loss: 0, metamon: false}); continue; }
    const current = currentProducersByGroup.get(fam.key) ?? [];
    const remaining = current.filter((p) => p.uid !== occupant.uid);
    const sim = simulateFor(fam, fam.recipients, remaining);
    const value = sumEtaValue(sim, fam.targets);
    occupantLoss.set(occupant.uid, {loss: Math.max(0, value - fam.baseValue), scoreLoss: scoreEta(sim, fam.targets) - fam.baseScore, valueWithout: value, simWithout: sim, metamon: false});
  }
  const replacements = [];
  for (const occupant of pension) {
    const lossInfo = occupantLoss.get(occupant.uid);
    for (const fam of familyResults) {
      if (fam.optionsList.length < 2) continue;
      const option1 = fam.optionsList[1];
      const candidate = option1.added[0];
      if (!candidate || candidate.uid === occupant.uid) continue;
      if (occupant.groupKey === fam.key) {
        // 같은 가족끼리 교체: 그룹 상태를 직접 다시 계산
        const current = currentProducersByGroup.get(fam.key) ?? [];
        const remaining = current.filter((p) => p.uid !== occupant.uid);
        const sim = simulateFor(fam, fam.recipients, [...remaining, candidate]);
        const value = sumEtaValue(sim, fam.targets);
        const gain = fam.baseValue - value;
        const score = fam.baseScore - scoreEta(sim, fam.targets);
        if (score > 1e-9) replacements.push({occupant, fam, candidate, gain, score, sim, value, metamon: lossInfo.metamon, sameFamily: true});
      } else {
        const addGainFam = fam.baseValue - option1.value;
        const gain = addGainFam - lossInfo.loss;
        const lossFam = familyResults.find((f) => f.key === occupant.groupKey);
        const score = fam.baseScore - option1.score - (lossInfo.scoreLoss ?? 0);
        if (score > 1e-9) replacements.push({occupant, fam, candidate, gain, score, sim: option1.sim, value: option1.value, metamon: lossInfo.metamon, sameFamily: false,
          lossFam: lossFam ?? null});
      }
    }
  }
  replacements.sort((a, b) => b.score - a.score || b.gain - a.gain);

  // ---- 계획 확정 ----
  // 가족의 "생산자 없음(∞)" 기준인지, 이 옵션 뒤 완료 예상 시간(h) — UI 문구용
  const optionEtaH = (fam, option) => {
    let total = 0;
    for (const target of fam.targets) {
      const h = etaHours(option.sim.tickByUid[target.uid]);
      if (h == null) return null;
      total += h;
    }
    return total;
  };
  const planLabel = (fam, option, gain) => {
    const planH = optionEtaH(fam, option);
    if (fam.baseUncapped > 0) return planH == null ? `Lv.${fam.targets[0]?.ia ?? 100}까지 ${maxH.toFixed(0)}h 안에 미도달` : `Lv.${fam.targets[0]?.ia ?? 100}까지 ${planH.toFixed(1)}h 예상`;
    return `−${(planH != null && fam.baseSumEtaH != null ? Math.max(0, fam.baseSumEtaH - planH) : gain).toFixed(1)}h`;
  };

  const additions = [];
  for (const fam of familyResults) {
    const k = addPlanByGroup.get(fam.key) ?? 0;
    if (k > 0) additions.push({fam, k, added: fam.optionsList[k].added, gain: fam.baseValue - fam.optionsList[k].value});
  }
  additions.sort((a, b) => (b.fam.baseScore - b.fam.optionsList[b.k].score) - (a.fam.baseScore - a.fam.optionsList[a.k].score));
  const bestReplacement = replacements[0] ?? null;
  if (bestReplacement) bestReplacement.label = planLabel(bestReplacement.fam,
    {sim: bestReplacement.sim, value: bestReplacement.value}, bestReplacement.gain);
  const keepCurrent = !additions.length && !(freeSlots === 0 && bestReplacement);
  let summary = "";
  if (additions.length) {
    summary = additions.map(({fam, added, gain, k}) =>
      `${added.map((mon) => (mon.shiny ? "✦ " : "") + daycareDisplayName(mon.id) + " Lv." + mon.level).join(", ")} → ${fam.name} 가족 (${planLabel(fam, fam.optionsList[k], gain)})`).join(" · ");
  } else if (freeSlots === 0 && bestReplacement) {
    summary = `교체 추천: ${(bestReplacement.occupant.shiny ? "✦ " : "") + daycareDisplayName(bestReplacement.occupant.id)} 자리 → ` +
      `${(bestReplacement.candidate.shiny ? "✦ " : "") + daycareDisplayName(bestReplacement.candidate.id)} (${bestReplacement.fam.name} 가족 · ${bestReplacement.label})` +
      (bestReplacement.metamon ? " · 메타몽 교체 시 알 생산 중단" : "");
  } else if (!targets.length) {
    summary = "즐겨찾기(★)한 상한 미달 개체가 없어 배치 최적화를 건너뛰었어요.";
  } else {
    summary = "현재 배치가 최선 — 바꿀 필요 없어요.";
  }

  // ---- 가족별 결과 정리 (계획 반영 ETA·시간당 XP·사탕) ----
  const families = familyResults.map((fam) => {
    const k = addPlanByGroup.get(fam.key) ?? 0;
    const planOption = fam.optionsList[k];
    let planProducers = [...fam.currentProducers, ...planOption.added];
    let planSim = planOption.sim;
    let planValue = planOption.value;
    let planAdded = planOption.added.slice();
    let removed = [];
    if (freeSlots === 0 && bestReplacement && !additions.length) {
      if (bestReplacement.fam.key === fam.key && !bestReplacement.sameFamily) {
        planProducers = [...fam.currentProducers, bestReplacement.candidate];
        planAdded = [bestReplacement.candidate];
        planSim = bestReplacement.sim;
        planValue = bestReplacement.value;
      } else if (bestReplacement.sameFamily && bestReplacement.fam.key === fam.key) {
        planProducers = [...fam.currentProducers.filter((p) => p.uid !== bestReplacement.occupant.uid), bestReplacement.candidate];
        planAdded = [bestReplacement.candidate];
        planSim = bestReplacement.sim;
        planValue = bestReplacement.value;
        removed = [bestReplacement.occupant];
      } else if (!bestReplacement.sameFamily && fam.key === bestReplacement.lossFam?.key) {
        planProducers = fam.currentProducers.filter((p) => p.uid !== bestReplacement.occupant.uid);
        const info = occupantLoss.get(bestReplacement.occupant.uid);
        planSim = info.simWithout;
        planValue = info.valueWithout;
        removed = [bestReplacement.occupant];
      }
    }

    const n = fam.recipients.length;
    const xpHFor = (producers, level, capped) => {
      if (capped) return 0;
      let perTick = 0;
      for (const producer of producers) perTick += Math.round(daycareFamilyCandyXp(level) * (producer.shiny ? DAYCARE_XP.shinyCandyMult : 1) / Math.max(1, n));
      return 12 * perTick;
    };
    const xpBefore = (level, capped) => xpHFor(fam.currentProducers, level, capped);
    const xpAfter = (level, capped) => xpHFor(planProducers, level, capped);

    const targetRows = fam.targets.map((target) => {
      const baseTick = fam.baseSim.tickByUid[target.uid];
      const planTick = planSim.tickByUid[target.uid];
      const beforeH = etaHours(baseTick);
      const afterH = etaHours(planTick);
      const savedH = beforeH != null && afterH != null ? beforeH - afterH : null;
      const xpBeforeH = xpBefore(target.level, target.capped);
      const xpAfterH = xpAfter(target.level, target.capped);
      // 사탕 사용 시 추가 단축 (보유 수량 전량을 이 대상 1마리에 쓴다고 가정한 개별 미리보기)
      const candy = {big: null, rare: null, hint: null};
      const tickCost = planTick ?? maxTicks;
      if (candySimTickLimit > 0 && tickCost <= candySimTickLimit && n <= 12) {
        const preview = (applyState) => {
          const recipientsCopy = fam.recipients.map((r) => ({uid: r.uid, level: r.level, xp: r.xp, rank: r.rank, ia: r.ia, target: true}));
          const me = recipientsCopy.find((r) => r.uid === target.uid);
          applyState(me);
          const sim = daycareSimulateGroup(recipientsCopy, planProducers.map((p) => ({uid: p.uid, z: p.shiny ? DAYCARE_XP.shinyCandyMult : 1})), regionKey, maxTicks);
          return etaHours(sim.tickByUid[target.uid]);
        };
        const baselineAfter = afterH;
        if (stock.big > 0 && bigXp > 0 && baselineAfter != null) {
          const afterBig = preview((me) => daycareGainXp(me, stock.big * bigXp, {region: regionKey, rank: target.rank, ia: target.ia}));
          candy.big = {count: stock.big, xpEach: bigXp, savedH: afterBig != null ? baselineAfter - afterBig : null, etaH: afterBig};
        }
        if (stock.rare > 0 && baselineAfter != null) {
          const afterRare = preview((me) => {
            for (let i = 0; i < stock.rare; i++) {
              const value = daycareXpToNext(me.level, regionKey, target.rank) - me.xp;
              daycareGainXp(me, value, {region: regionKey, rank: target.rank, ia: target.ia});
            }
          });
          candy.rare = {count: stock.rare, savedH: afterRare != null ? baselineAfter - afterRare : null, etaH: afterRare};
        }
      }
      if (typeof candyHint === "function") {
        let capRemaining = 0;
        for (let level = target.level; level < target.ia; level++) capRemaining += daycareXpToNext(level, regionKey, target.rank);
        capRemaining -= target.xp;
        const nextRemaining = Math.max(0, daycareXpToNext(target.level, regionKey, target.rank) - target.xp);
        candy.hint = candyHint(Math.max(0, capRemaining), nextRemaining, {xl: stock.xl, big: stock.big, rare: stock.rare}, {xl: xlXp, big: bigXp}, candyRatio);
      }
      return {
        uid: target.uid, id: target.id, name: daycareDisplayName(target.id), shiny: target.shiny,
        level: target.level, xp: target.xp, rank: target.rank, ia: target.ia, place: target.place,
        baseTick, planTick, beforeH, afterH, savedH, xpBeforeH, xpAfterH, candy,
      };
    });

    const baseHSum = targetRows.every((t) => t.beforeH != null) ? targetRows.reduce((s, t) => s + t.beforeH, 0) : null;
    const planHSum = targetRows.every((t) => t.afterH != null) ? targetRows.reduce((s, t) => s + t.afterH, 0) : null;
    const xpBeforeTotal = targetRows.reduce((s, t) => s + t.xpBeforeH, 0);
    const xpAfterTotal = targetRows.reduce((s, t) => s + t.xpAfterH, 0);
    const named = (mon) => ({...mon, name: daycareDisplayName(mon.id)});
    return {
      key: fam.key, family: fam.family, name: fam.name, side: fam.side,
      N: fam.N, targetCount: fam.targets.length,
      targets: targetRows,
      currentProducers: fam.currentProducers.map(named),
      planProducers: planProducers.map(named), added: planAdded.map(named), removed: removed.map(named),
      candidatesShiny: fam.candidatesShiny.map(named),
      baseSumEtaH: baseHSum, planSumEtaH: planHSum,
      savedH: baseHSum != null && planHSum != null ? baseHSum - planHSum : null,
      xpBeforeTotal, xpAfterTotal,
      bigCandyPerHour: bigXp > 0 ? xpAfterTotal / bigXp : 0,
      goldPerHour: bigXp > 0 ? xpAfterTotal / bigXp * DAYCARE_XP.expCandies["exp-candy-big"].price : 0,
      baseValue: fam.baseValue, planValue,
      slotGain: fam.baseValue - (fam.optionsList[1]?.value ?? fam.baseValue),
    };
  });

  const result = {
    regionKey, multiplier, unlocked, badges, link, safe: true,
    maxTicks, maxH, koPerHour, candyRatio,
    openSlots, usedSlots: pension.length, freeSlots,
    pension: pension.map((mon) => ({...mon, name: daycareDisplayName(mon.id), z: mon.shiny ? DAYCARE_XP.shinyCandyMult : 1, ditto: mon.ditto})),
    targetsCount: targets.length,
    families: familyResults.map((fam) => {
      const result = families.find((f) => f.key === fam.key);
      return result ?? null;
    }).filter(Boolean),
    additionPlan: additions.map(({fam, k, added, gain}) => ({
      key: fam.key, familyName: fam.name, k, gain,
      baseUncapped: fam.baseUncapped > 0, planEtaH: optionEtaH(fam, fam.optionsList[k]),
      label: planLabel(fam, fam.optionsList[k], gain),
      added: added.map((mon) => ({uid: mon.uid, id: mon.id, name: daycareDisplayName(mon.id), shiny: mon.shiny, level: mon.level, fav: mon.fav, place: mon.place})),
    })),
    replacementPlan: bestReplacement ? {
      gain: bestReplacement.gain, metamon: bestReplacement.metamon, sameFamily: bestReplacement.sameFamily,
      baseUncapped: bestReplacement.fam.baseUncapped > 0, label: bestReplacement.label,
      occupant: {uid: bestReplacement.occupant.uid, id: bestReplacement.occupant.id, name: daycareDisplayName(bestReplacement.occupant.id),
        shiny: bestReplacement.occupant.shiny, level: bestReplacement.occupant.level, ditto: bestReplacement.occupant.ditto},
      candidate: {uid: bestReplacement.candidate.uid, id: bestReplacement.candidate.id, name: daycareDisplayName(bestReplacement.candidate.id),
        shiny: bestReplacement.candidate.shiny, level: bestReplacement.candidate.level, place: bestReplacement.candidate.place},
      family: bestReplacement.fam.family, familyName: bestReplacement.fam.name,
      lossFamilyName: bestReplacement.lossFam?.name ?? null,
    } : null,
    replacements: replacements.slice(0, 4).map(({gain, metamon, sameFamily, occupant, candidate, fam, sim, value}) => ({
      gain, metamon, sameFamily, label: planLabel(fam, {sim, value}, gain),
      occupant: {uid: occupant.uid, id: occupant.id, name: daycareDisplayName(occupant.id), shiny: occupant.shiny, level: occupant.level, ditto: occupant.ditto},
      candidate: {uid: candidate.uid, id: candidate.id, name: daycareDisplayName(candidate.id), shiny: candidate.shiny, level: candidate.level},
      familyName: fam.name,
    })),
    keepCurrent, summary,
    entryCandyRule: daycareEntryCandyRule,
    buddy: buddyInfo,
    candy: {bigXp, xlXp, sXp: daycareExpCandyXp("exp-candy-s", regionKey, badges), mXp: daycareExpCandyXp("exp-candy-m", regionKey, badges),
      stock, bigPrice: DAYCARE_XP.expCandies["exp-candy-big"].price, xlPrice: DAYCARE_XP.expCandies["exp-candy-xl"].price},
    notes: [
      "코드상 기준 · 실측 미확인: PC 대기 파트너의 KO 마일스톤 지급(코드상 지급), 지하통로 파견 개체의 가족사탕 수신, 링크 모드 from/to 분리.",
      "모험 KO/h는 시간당 KO 수 입력값 기준(가정) · 야생 기본경험치 60·같은 레벨·참전 가정.",
      "Lv.100(상한) 생산자: 코드상 생산·수신 풀에서 빠져 N을 줄임 + 사용자 실전 관찰(정성, 이로치 ×10 수치까지 독립 실측은 아님). 자동 퇴소 권고 없음.",
      "가족 뿌리·등급: 확장 진화/등급 데이터 기준(지역폼·특수폼 일부 미검증). 레벨 상한: 확장 teamXpCaps 기준.",
    ],
  };
  if (!options.skipEntryCandy) {
    const next = result.pension.filter(mon => result.replacementPlan?.occupant.uid !== mon.uid || additions.length);
    if (additions.length) next.push(...additions.flatMap(row => row.added));
    else if (result.replacementPlan) next.push(result.replacementPlan.candidate);
    result.entryCandy = daycareEntryCandyForPension(snapshot, result, next);
  }
  return result;
}


// Keep the same 5×BIG (configurable) criterion as the existing candy advisor.
// Within that set, prefer the individual that would wait longest for the next
// level at the current farming rate. A target with no passive source is valid.
function daycareRareCandyTarget(analysis, hourly = null, priorityUids = null, visibleUids = null) {
  if (!analysis?.candy?.stock?.rare) return null;
  const threshold = analysis.candyRatio * analysis.candy.bigXp;
  let best = null;
  for (const family of analysis.families) for (const mon of family.targets) {
    if (mon.place === "under" || (priorityUids?.size && !priorityUids.has(mon.uid)) ||
        (visibleUids && !visibleUids.has(mon.uid))) continue;
    const remaining = daycareRareCandyValue(mon.level, mon.xp, analysis.regionKey, mon.rank);
    if (!(remaining >= threshold && remaining > 0)) continue;
    const plan = hourly?.get(mon.uid);
    const rate = plan ? plan.familyXp + plan.directXp + plan.partnerXp : mon.xpBeforeH;
    const wait = rate > 0 ? remaining / rate : Infinity;
    if (!best || wait > best.wait || (wait === best.wait && remaining > best.remaining)) best = {mon, wait, remaining};
  }
  return best;
}

function parseDaycareAdventureXp(value) {
  const amount = Math.round(Number(value) * 10000);
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

const daycareDefaultAdventureXpMan = 800;
const daycareTrainingPreference = "pokecatch-guide.daycare-training.v1";

function daycareAdventureRemaining(target, regionKey) {
  let remaining = -target.xp;
  for (let level = target.level; level < target.ia; level++) remaining += daycareXpToNext(level, regionKey, target.rank);
  return Math.max(0, remaining);
}

function daycareAdventurePlan(snapshot, analysis, priorityUids, adventureXp, koPerHour = null, pending = null) {
  const byUid = new Map(snapshot.mons.map(mon => [mon.uid, {...mon, name: daycareDisplayName(mon.id)}]));
  const current = (snapshot.team ?? []).map(uid => byUid.get(uid)).filter(mon => mon?.place === "team");
  const selected = analysis.families.flatMap(family => family.targets)
    .filter(mon => !priorityUids.size || priorityUids.has(mon.uid));
  const targetUids = new Set(selected.map(mon => mon.uid));
  const familyKeys = new Map([...byUid].map(([uid, mon]) =>
    [uid, daycareFamilyRoot(mon.id) + "|" + daycareSideFor(mon.reg, analysis.link)]));
  const familyOf = mon => familyKeys.get(mon.uid);
  const namedPension = analysis.pension;
  const layouts = new Map();
  function addLayout(layout) {
    const key = JSON.stringify(layout.map(mon => mon.uid).sort());
    if (!layouts.has(key)) layouts.set(key, layout);
  }
  addLayout(namedPension);
  const removals = analysis.freeSlots === 0 && analysis.replacementPlan ? [analysis.replacementPlan.occupant.uid] : [];
  const additions = removals.length ? [analysis.replacementPlan.candidate] : analysis.additionPlan.flatMap(plan => plan.added);
  const proposed = [...namedPension.filter(mon => !removals.includes(mon.uid)), ...additions.map(mon => byUid.get(mon.uid) ?? mon)];
  addLayout(proposed);
  if (analysis.replacementPlan && !removals.length) {
    const {occupant, candidate} = analysis.replacementPlan;
    const replacement = proposed.filter(mon => mon.uid !== occupant.uid);
    if (!replacement.some(mon => mon.uid === candidate.uid)) replacement.push(byUid.get(candidate.uid) ?? candidate);
    addLayout(replacement);
  }
  const targetFamilies = new Set(selected.map(mon => familyOf(byUid.get(mon.uid))));
  const teamProducers = current.filter(mon => mon.shiny && mon.id !== 132 && targetFamilies.has(familyOf(mon)));
  if (adventureXp) for (const layout of [namedPension, proposed]) {
    const releasable = layout.filter(mon => targetUids.has(mon.uid));
    // A resident that moves to adventure may be better served by a shiny
    // family producer currently in the adventure team.
    for (const resident of releasable) for (const producer of teamProducers) {
      if (!layout.some(mon => mon.uid === producer.uid)) {
        addLayout(layout.map(mon => mon.uid === resident.uid ? producer : mon));
      }
    }
    const alternatives = releasable.map(mon => [mon.uid]);
    if (releasable.length > 1) alternatives.push(releasable.map(mon => mon.uid));
    for (const uids of alternatives) {
      const kept = layout.filter(mon => !uids.includes(mon.uid));
      addLayout(kept.slice());
      const assigned = new Set([...kept.map(mon => mon.uid), ...uids]);
      for (const uid of uids) {
        const family = analysis.families.find(group => group.key === familyOf(byUid.get(uid)));
        const replacement = family?.candidatesShiny.find(mon => !assigned.has(mon.uid));
        if (replacement) { kept.push(byUid.get(replacement.uid)); assigned.add(replacement.uid); }
      }
      addLayout(kept.slice());
    }
  }

  const groups = new Map();
  for (const mon of byUid.values()) {
    const key = familyOf(mon);
    const ia = daycareCapFor(mon.reg, analysis.unlocked, analysis.link, analysis.regionKey);
    if (mon.level >= ia) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({...mon, ia, target: targetUids.has(mon.uid)});
  }
  const rates = (mon, team, buddy) => {
    const inTeam = team.has(mon.uid);
    const partner = buddy === mon.uid;
    return (inTeam ? adventureXp * (partner ? DAYCARE_XP.buddyXpMult : 1) : 0) +
      (partner && koPerHour > 0 ? koPerHour * daycareBuddyMilestoneXp(mon.level) / daycareBuddyGoal(daycareTier(mon.id), mon.level) : 0);
  };
  const tracked = [...groups.keys()].filter(key => groups.get(key).some(mon => mon.target));
  const trackedSet = new Set(tracked);
  const cache = new Map();
  function predict(pension, trainees, partner = null, affected = tracked, fed = null) {
    const team = new Set(trainees.map(mon => mon.uid));
    const result = new Map();
    for (const key of affected) {
      if (!trackedSet.has(key)) continue;
      const group = fed ? groups.get(key).map(mon => mon.uid === fed.uid ? fed : mon) : groups.get(key);
      const producers = pension.filter(mon => mon.id !== 132 && familyOf(mon) === key)
        .map(mon => ({z: mon.shiny ? DAYCARE_XP.shinyCandyMult : 1}));
      const receivesBattleXp = mon => team.has(mon.uid) || (partner === mon.uid && koPerHour > 0);
      const external = group.some(receivesBattleXp);
      const signature = JSON.stringify([key, producers, group.filter(mon => team.has(mon.uid)).map(mon => mon.uid), group.some(mon => mon.uid === partner) ? partner : null, fed && [fed.uid, fed.level, fed.xp]]);
      let forecast = cache.get(signature);
      if (!forecast) {
        // Without family producers, off-team members cannot change anyone's
        // share or reach their target. Do not simulate empty ticks for them.
        const recipients = producers.length ? group : group.filter(receivesBattleXp);
        forecast = daycareSimulateGroup(recipients, producers, analysis.regionKey, analysis.maxTicks,
          external ? mon => rates(mon, team, partner) / 12 : null).tickByUid;
        cache.set(signature, forecast);
      }
      for (const mon of group) if (mon.target) {
        const tick = forecast[mon.uid];
        result.set(mon.uid, tick == null ? null : tick / 12);
      }
    }
    return result;
  }
  const time = hours => hours ?? analysis.maxH * 2;
  const score = etas => [...etas.values()].reduce((sum, hours) => sum + time(hours), 0);
  const delta = (part, baseline) => [...part].reduce((sum, [uid, hours]) => sum + time(hours) - time(baseline.get(uid)), 0);
  const activeSide = analysis.link?.side ?? "all";
  const available = adventureXp ? selected.filter(mon => byUid.get(mon.uid)?.place !== "under" &&
    daycareSideFor(byUid.get(mon.uid)?.reg, analysis.link) === activeSide) : [];
  const buddyXpPerKo = mon => daycareBuddyMilestoneXp(mon.level) / daycareBuddyGoal(daycareTier(mon.id), mon.level);
  const currentBuddy = groups.get(familyOf(byUid.get(analysis.buddy.uid) ?? {}))
    ?.find(mon => mon.uid === analysis.buddy.uid && mon.place !== "under") ?? null;
  const currentTrainees = selected.filter(mon => current.some(member => member.uid === mon.uid));
  const baseline = predict(namedPension, adventureXp ? current : [], currentBuddy?.uid);
  let best = {team: current, trainees: currentTrainees, changes: [], buddy: currentBuddy,
    pension: namedPension, eta: baseline, withoutBuddy: predict(namedPension, adventureXp ? current : [])};
  const placements = {team: current.map(mon => mon.uid), pension: namedPension.map(mon => mon.uid), buddy: analysis.buddy.uid};
  const resumed = daycareResumePlacement(placements, pending, byUid);
  if (resumed) {
    const {after} = resumed;
    const team = after.team.map(uid => byUid.get(uid));
    const pension = after.pension.map(uid => byUid.get(uid));
    const buddy = groups.get(familyOf(byUid.get(after.buddy) ?? {}))?.find(mon => mon.uid === after.buddy) ?? null;
    best = {team, trainees: selected.filter(mon => after.team.includes(mon.uid)), pension, buddy,
      changes: daycareAdventureChanges(current, team), eta: predict(pension, team, buddy?.uid), withoutBuddy: predict(pension, team)};
  }
  for (const pension of resumed ? [] : layouts.values()) {
    const assigned = new Set(pension.map(mon => mon.uid));
    let slots = current.map(mon => assigned.has(mon.uid) ? null : mon);
    const eligible = available.filter(mon => !assigned.has(mon.uid));
    const passive = predict(pension, []);
    const teamFor = lineup => adventureXp ? lineup.filter(Boolean) : [];
    const withoutBuddy = predict(pension, teamFor(slots));
    for (const mon of eligible.slice().sort((a, b) => {
      const benefit = target => (passive.get(target.uid) ?? analysis.maxH * 2) -
        (daycareAdventureRemaining(target, analysis.regionKey) / adventureXp);
      return benefit(b) - benefit(a);
    })) {
      if (slots.some(member => member?.uid === mon.uid)) continue;
      const compatible = member => daycareAdventureCompatible(mon, member);
      const empty = slots.indexOf(null);
      const options = empty >= 0 ? [empty] : slots.length < 6 ? [slots.length] : [];
      for (let index = 1; index < slots.length; index++) if (slots[index]) options.push(index);
      let bestTry = null;
      let bestDelta = 0;
      for (const index of options) {
        if (!slots.every((member, i) => !member || i === index || compatible(member))) continue;
        const next = slots.slice();
        next[index] = mon;
        const affected = new Set([familyOf(mon), slots[index] ? familyOf(slots[index]) : null]);
        const forecast = predict(pension, teamFor(next), null, affected);
        const change = delta(forecast, withoutBuddy);
        if (change + 1e-9 < bestDelta) { bestTry = {slots: next, forecast}; bestDelta = change; }
      }
      if (bestTry) {
        slots = bestTry.slots;
        for (const [uid, hours] of bestTry.forecast) withoutBuddy.set(uid, hours);
      }
    }
    const team = slots.filter(Boolean);
    const trainees = eligible.filter(mon => team.some(member => member.uid === mon.uid));
    const changes = daycareAdventureChanges(current, team);
    const activeTeam = teamFor(slots);
    let buddy = currentBuddy && !assigned.has(currentBuddy.uid) && currentBuddy.place !== "pension" ? currentBuddy : null;
    let buddyForecast = buddy ? predict(pension, activeTeam, buddy.uid, [familyOf(buddy)]) : null;
    let buddyDelta = buddyForecast ? delta(buddyForecast, withoutBuddy) : 0;
    const keepBuddy = currentBuddy && !assigned.has(currentBuddy.uid) && currentBuddy.place !== "pension";
    const buddyOptions = keepBuddy && !trainees.some(mon => mon.uid === currentBuddy.uid) ? [...trainees, currentBuddy] : trainees;
    for (const mon of buddyOptions) {
      const forecast = predict(pension, activeTeam, mon.uid, [familyOf(mon)]);
      const change = delta(forecast, withoutBuddy);
      const tied = buddy && Math.abs(change - buddyDelta) < 1e-9;
      const preferredTie = koPerHour == null && buddy ? buddyXpPerKo(mon) - buddyXpPerKo(buddy) : 0;
      if (change < buddyDelta - 1e-9 || (tied && (preferredTie > 0 ||
        (preferredTie === 0 && mon.uid === analysis.buddy.uid)))) {
        buddy = mon;
        buddyForecast = forecast;
        buddyDelta = change;
      }
    }
    const eta = buddyForecast ? new Map([...withoutBuddy, ...buddyForecast]) : withoutBuddy;
    const improvement = score(best.eta) - score(eta);
    const betterBuddy = koPerHour == null && buddy && best.buddy && changes.length === 0 && !best.changes.length &&
      pension === best.pension && buddyXpPerKo(buddy) > buddyXpPerKo(best.buddy);
    if (improvement >= 1 / 12 - 1e-9 || (Math.abs(improvement) < 1e-9 && betterBuddy)) {
      best = {team, trainees, changes, buddy, pension, eta, withoutBuddy};
    }
  }
  const passive = predict(proposed, []);
  const teamUids = new Set(adventureXp ? best.team.map(mon => mon.uid) : []);
  const hourly = new Map(selected.map(mon => {
    const key = familyOf(byUid.get(mon.uid));
    const n = groups.get(key)?.length ?? 1;
    const familyXp = best.pension.filter(producer => producer.id !== 132 && familyOf(producer) === key)
      .reduce((sum, producer) => sum + daycarePensionXpH(mon.level, producer.shiny ? DAYCARE_XP.shinyCandyMult : 1, n), 0);
    const directXp = teamUids.has(mon.uid) ? adventureXp : 0;
    return [mon.uid, {familyXp, directXp, partnerXp: rates({uid:mon.uid,id:mon.id,level:mon.level}, teamUids, best.buddy?.uid) - directXp}];
  }));
  let buddyCandy = null;
  if (best.buddy && targetUids.has(best.buddy.uid) && analysis.candy.stock.big > 0 && analysis.candy.bigXp > 0) {
    const key = familyOf(best.buddy);
    const base = groups.get(key).find(mon => mon.uid === best.buddy.uid);
    const baseEtaH = best.eta.get(base.uid);
    if (base.level < daycareEntryCandyRule.maxLevel && baseEtaH != null) {
      const fed = {...base};
      daycareGainXp(fed, analysis.candy.bigXp, {region: analysis.regionKey, rank: base.rank, ia: base.ia});
      const etaH = fed.level > base.level ? predict(best.pension, best.team, base.uid, [key], fed).get(base.uid) : null;
      const savedH = baseEtaH - etaH;
      if (etaH != null && savedH + 1e-9 >= daycareEntryCandyRule.minSavedH) {
        buddyCandy = {...best.buddy, afterLevel: fed.level, afterXp: fed.xp, baseEtaH, etaH, savedH};
      }
    }
  }
  const after = {team: best.team.map(mon => mon.uid), pension: best.pension.map(mon => mon.uid), buddy: best.buddy?.uid ?? placements.buddy};
  const hasMoves = best.changes.length || after.pension.some(uid => !placements.pension.includes(uid)) ||
    placements.pension.some(uid => !after.pension.includes(uid));
  return {...best, passive, hourly, buddyCandy, placement: resumed ?? (hasMoves ? {before: placements, after} : null)};
}


function daycareAdventureChanges(current, team) {
  const added = team.filter(mon => !current.some(member => member.uid === mon.uid));
  const removed = current.filter(mon => !team.some(member => member.uid === mon.uid));
  return Array.from({length: Math.max(added.length, removed.length)}, (_, index) =>
    ({mon: added[index] ?? null, out: removed[index] ?? null}));
}

function daycareResumePlacement(current, pending, byUid) {
  if (!pending) return null;
  const {before, after} = pending;
  const uids = new Set([...before.team, ...before.pension, ...after.team, ...after.pension, ...current.team, ...current.pension]);
  const place = (layout, uid) => layout.team.includes(uid) ? "team" : layout.pension.includes(uid) ? "pension" : "pc";
  let started = current.buddy !== before.buddy;
  let finished = current.buddy === after.buddy;
  if (!finished && current.buddy !== before.buddy) return null;
  for (const uid of uids) {
    const start = place(before, uid);
    const end = place(after, uid);
    const now = place(current, uid);
    const mon = byUid.get(uid);
    if (!mon || mon.place === "under") return null;
    if (now !== start && now !== end && (now !== "pc" || start === end)) return null;
    started ||= now !== start;
    finished &&= now === end;
  }
  return started && !finished ? pending : null;
}

function daycareTrainingPlan(snapshot, {candyRatio = 5, priorities = [], adventureXp = parseDaycareAdventureXp(daycareDefaultAdventureXpMan), koPerHour = null, pending = null} = {}) {
  const favorites = new Set(snapshot?.mons.filter(mon => mon.fav && mon.level < 100).map(mon => mon.uid));
  const priorityUids = new Set(priorities.filter(uid => favorites.has(uid)));
  const analysis = daycareAnalyze(snapshot, {candyRatio, priorityUids, skipEntryCandy: Boolean(adventureXp)});
  if (!analysis) return null;
  const scope = JSON.stringify([adventureXp, koPerHour, snapshot.trainingLocation, snapshot.link, snapshot.openSlots,
    snapshot.unlocked, [...priorityUids].sort(), snapshot.mons.filter(mon => mon.fav && mon.level < 100).map(mon => mon.uid).sort()]);
  const adventure = daycareAdventurePlan(snapshot, analysis, priorityUids, adventureXp, koPerHour,
    pending?.scope === scope ? pending.placement : null);
  let added, removed;
  if (adventureXp) {
    const hints = daycareEntryCandyForPension(snapshot, analysis, adventure.pension);
    if (adventure.buddyCandy) hints.push(adventure.buddyCandy);
    const selected = hints.sort((a,b) => b.savedH - a.savedH).slice(0, analysis.candy.stock.big);
    analysis.buddyCandy = selected.find(hint => hint === adventure.buddyCandy) ?? null;
    analysis.entryCandy = selected.filter(hint => hint !== adventure.buddyCandy);
    added = adventure.pension.filter(mon => !analysis.pension.some(now => mon.uid === now.uid));
    removed = analysis.pension.filter(mon => !adventure.pension.some(next => mon.uid === next.uid));
  } else {
    const candidates = analysis.additionPlan.flatMap(plan => plan.added);
    added = analysis.replacementPlan ? [...candidates, analysis.replacementPlan.candidate] : candidates;
    removed = analysis.replacementPlan ? [analysis.replacementPlan.occupant] : [];
  }
  const rareCandy = daycareRareCandyTarget(analysis, adventureXp ? adventure.hourly : null, priorityUids);
  return {analysis, adventure, added, removed, rareCandy, pending: adventure.placement ? {scope, placement: adventure.placement} : null};
}

// Same special forms and exclusions as the adventure team's beingOf rules.
const daycareAdventureSharedSlots = {"386":386,"479":479,"487":487,"492":492,"493":493,"641":641,"642":642,"645":645,"646":646,"648":648,"649":649,"720":720,"38601":386,"38602":386,"38603":386,"47901":479,"47902":479,"47903":479,"47904":479,"47905":479,"48701":487,"49201":492,"49301":493,"49302":493,"49303":493,"49304":493,"49305":493,"49306":493,"49307":493,"49308":493,"49309":493,"49310":493,"49311":493,"49312":493,"49313":493,"49314":493,"49315":493,"49316":493,"49317":493,"64101":641,"64201":642,"64501":645,"64601":646,"64602":646,"64801":648,"64901":649,"64902":649,"64903":649,"64904":649,"70031":0,"70061":0,"70062":0,"70091":0,"70151":0,"70181":0,"70651":0,"70801":0,"70941":0,"71151":0,"71271":0,"71301":0,"71421":0,"71501":0,"71502":0,"71811":0,"72001":720,"72081":0,"72121":0,"72141":0,"72291":0,"72481":0,"72541":0,"72571":0,"72601":0,"72821":0,"73021":0,"73031":0,"73061":0,"73081":0,"73101":0,"73191":0,"73231":0,"73341":0,"73541":0,"73591":0,"73621":0,"73731":0,"73761":0,"73801":0,"73811":0,"73821":0,"73831":0,"73841":0,"74281":0,"74451":0,"74481":0,"74601":0,"74751":0,"75311":0,"77191":0};
const daycareAdventureApart = [[643,[64602]],[644,[64601]]];
function daycareAdventureCompatible(a, b) {
  const slot = mon => daycareAdventureSharedSlots[mon.id] ?? (mon.shiny ? "shiny:" : "mon:") + mon.id;
  return slot(a) !== slot(b) && !daycareAdventureApart.some(([id, others]) =>
    (a.id === id && others.includes(b.id)) || (b.id === id && others.includes(a.id)));
}
