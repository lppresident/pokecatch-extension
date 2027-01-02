"use strict";

// 키우미집 경험치·가족 배치·파트너(버디) 효율 계산기 — 순수 계산 모듈.
// Poke'Catch Online v0.6.42 (app.5af94fde34.js / BUILD 25df107092) 정적 분석 기준 — 도우미 수치·고정·메타몽 전용 자리·지라치 소원.
// v0.6.42: 색다른 메타몽은 도우미 자리에 둔다 — 전용 자리(lay:1)에 있던 색다른 메타몽은 빈 도우미 자리로 옮겨지고, 자리가 없으면 PC로 돌아온다.
// 게임 번들의 Gl(키우미집 틱·레벨 포인트)·Lr(가족 사탕 배분)·hn(XP 가산)·rn(레벨업 요구량)·
// cn·go(가족 사탕 기준값)·Or(경험사탕)·Ls/Ks(파트너 KO 마일스톤)·io(전투 KO XP)·SUPPORTS(도우미 17종)를 1:1로 재현한다.
// v0.6.40: 알 낳기·부화는 메타몽·럭키 등을 도우미(sup:1) 자리에 두어야 동작하고, 맡긴 자리(slots)·
// 알 자리(eggs)·도우미 자리(support)는 키우미집 레벨 포인트(pts)로 열린다(자리 구매 폐지).
// 읽기 전용: 저장소·DOM·게임 상태를 바꾸지 않는다.
const DAYCARE_SUPPORTS = Object.freeze({
  // v0.6.41 CONFIG.PENSION.SUPPORTS — 소원(wish)은 도우미에서 빠지고 CONFIG.WISH(지라치 하루 1회 소원)로 옮겨졌다.
  eggs: {hold: 4, mons: [132], v: [1.05, 1.08, 1.1, 1.15, 1.2, 1.25, 1.3]},
  hatch: {hold: 4, mons: [113, 440, 242], v: [260, 250, 240, 230, 220, 210, 210], two: [10, 12, 14, 16, 18, 20, 25]},
  level: {hold: 4, mons: [241, 115, 517, 765], v: [10, 20, 30, 40, 50, 60, 70]},
  juice: {mons: [357, 420, 669, 213], v: [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5], every: 20, max: 48},
  find: {each: 1, mons: [263, 446], v: [60, 50, 40, 30, 20, 15, 12], odds: [[62, 28, 10], [58, 30, 12], [54, 31, 15], [50, 32, 18], [45, 33, 22], [38, 34, 28], [30, 35, 35]], shiny: [0, 0, 0, 1, 1.5, 2, 2.5]},
  seek: {each: 1, mons: [399, 163, 417, 504, 216, 43, 19, 272, 167, 276, 190, 177, 161, 120, 278, 396],
    of: {399: "berry-oran", 163: "berry-oran", 417: "berry-pecha", 504: "berry-sitrus", 216: "berry-sitrus", 43: "belue-berry", 19: "cheri-berry", 272: "pinap-berry", 167: "golden-razz-berry", 276: "bluk-berry", 190: "nanab-berry", 177: "enigma-berry", 161: "lansat-berry", 120: "starf-berry", 278: "rowap-berry", 396: "pomeg-berry"},
    v: {"berry-oran": [30, 25, 20, 15, 10, 5, 4], "berry-pecha": [90, 75, 60, 45, 30, 15, 12], "berry-sitrus": [180, 150, 120, 90, 60, 30, 24], "belue-berry": [2880, 2160, 1440, 1080, 720, 480, 360], "cheri-berry": [360, 300, 240, 180, 150, 120, 90], "pinap-berry": [360, 300, 240, 180, 150, 120, 90], "golden-razz-berry": [480, 420, 360, 300, 240, 180, 135], "bluk-berry": [480, 420, 360, 300, 240, 180, 135], "nanab-berry": [480, 420, 360, 300, 240, 180, 135], "enigma-berry": [480, 420, 360, 300, 240, 180, 135], "lansat-berry": [480, 420, 360, 300, 240, 180, 135], "rowap-berry": [720, 600, 480, 360, 240, 180, 135], "pomeg-berry": [720, 600, 480, 360, 240, 180, 135], "starf-berry": [4320, 2880, 2160, 1440, 1080, 720, 540]}},
  xp: {add: 1, mons: [531], v: [0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.65]},
  typexp: {add: 1, mons: [682, 307, 36, 226, 322, 200], v: [0.15, 0.25, 0.35, 0.45, 0.6, 0.8, 1],
    of: {682: ["grass", "bug", "poison"], 307: ["fighting", "psychic", "steel"], 36: ["fairy", "normal", "dragon"], 226: ["water", "ice", "flying"], 322: ["fire", "rock", "ground"], 200: ["ghost", "dark", "electric"]}},
  money: {each: 1, mons: [325, 366, 52, 198, 509, 707], v: [6000, 12000, 25000, 40000, 60000, 80000, 100000], every: 15},
  sweet: {each: 1, mons: [108, 316], v: [12, 8, 6, 4, 2, 1, 0.75]},
  candy: {each: 1, mons: [684, 582, 415], v: [120, 60, 30, 20, 40, 18, 14], size: ["xl", "xl", "xl", "xl", "big", "big", "big"]},
  geode: {each: 1, mons: [50, 74, 299, 659, 95, 524, 302], v: [12, 10, 8, 6, 5, 3.5, 3], up: [0.05, 0.1, 0.15, 0.2, 0.3, 0.45, 0.5], top: [0.2, 0.35], badge: "Forêt"},
  copy: {myth: 1, mons: [151], v: 1},
  away: {myth: 1, mons: [251], v: 8, fill: 12},
  spare: {myth: 1, mons: [492], v: [10, 9, 8, 7, 6, 5, 4], gives: [1, 1, 2, 3, 3, 4, 4]},
  lift: {myth: 1, hold: 4, mons: [494], v: 1},
  polish: {myth: 1, hold: 4, mons: [719], v: 1, badge: "Forêt"},
});
// v0.6.41 CONFIG.WISH — 지라치는 더 이상 도우미가 아니다. 하루 1회 화면을 날아다니며 터치하면 소원 1회(랭크 0~V, 랭크 IV+는 색다른 포켓몬 가능).
const DAYCARE_WISH = Object.freeze({
  mon: 385, daily: 1, rare: Object.freeze(["egg", "geode"]),
  gifts: Object.freeze({"berry-sitrus": {n: [20, 25, 35, 50, 75, 120], w: [20, 19, 17, 16, 15, 13]}, "golden-razz-berry": {n: [8, 9, 10, 12, 15, 20], w: [17, 16, 14, 12, 13, 12]}, "exp-candy-big": {n: [6, 10, 15, 28, 40, 80], w: [21, 20, 18, 17, 16, 16]}, money: {n: [150000, 250000, 400000, 700000, 1000000, 2000000], w: [19, 18, 16, 15, 15, 15]}, "rare-candy": {n: [2, 3, 5, 8, 12, 20], w: [0, 0, 11, 10, 10, 11]}, geode: {n: [0, 0, 1, 2, 3, 4], w: [0, 5, 5, 5, 5, 5]}, hatch: {n: [1, 1, 1, 1, 1, 1], w: [0, 0, 0, 8, 7, 6]}, "belue-berry": {n: [1, 2, 3, 4, 5, 8], w: [9, 9, 7, 6, 6, 7]}, "starf-berry": {n: [1, 2, 2, 3, 4, 5], w: [6, 6, 5, 5, 5, 6]}, levels: {n: [20, 30, 40, 50, 70, 100], w: [8, 7, 7, 6, 5, 4]}, egg: {n: [1, 1, 1, 1, 1, 1], w: [0, 0, 0, 0, 3, 5]}}),
});
// 도우미 효과 한국어 이름(패널 표시용)과 각 효과의 한 줄 설명 양식.
const DAYCARE_SUPPORT_NAMES = Object.freeze({
  eggs: "색다른 알 배율", hatch: "부화 시간·두 알", level: "아기 레벨", juice: "나무열매 효과",
  find: "나무열매 찾기", seek: "정해진 열매", xp: "경험치 증가", typexp: "타입 경험치",
  money: "돈", sweet: "이상한사탕", candy: "경험사탕", geode: "원석",
  copy: "다른 도우미 복제", away: "오프라인 8h→16h", spare: "가방 나무열매 자동",
  lift: "다른 도우미 랭크 +1", polish: "원석 희귀도 +1단계",
});
const DAYCARE_SUPPORT_SPECIES = (() => {
  const map = new Map();
  for (const [key, def] of Object.entries(DAYCARE_SUPPORTS)) for (const id of def.mons) map.set(id, key);
  return map;
})();
// 도우미 타입 경험치(typexp) 판정용 — 확장 game-data.js 종별 타입을 1글자 코드로 압축한 표.
const DAYCARE_TYPE_NAMES = Object.freeze(["grass", "poison", "fire", "flying", "water", "bug", "normal", "electric", "ground", "fairy", "fighting", "psychic", "rock", "steel", "ice", "ghost", "dragon", "dark"]);
const DAYCARE_TYPE_TABLE = (() => {
  const table = {};
  for (const part of "1:01,2:01,3:01,4:2,5:2,6:23,7:4,8:4,9:4,10:5,11:5,12:53,13:51,14:51,15:51,16:63,17:63,18:63,19:6,20:6,21:63,22:63,23:1,24:1,25:7,26:7,27:8,28:8,29:1,30:1,31:18,32:1,33:1,34:18,35:9,36:9,37:2,38:2,39:69,40:69,41:13,42:13,43:01,44:01,45:01,46:50,47:50,48:51,49:51,50:8,51:8,52:6,53:6,54:4,55:4,56:a,57:a,58:2,59:2,60:4,61:4,62:4a,63:b,64:b,65:b,66:a,67:a,68:a,69:01,70:01,71:01,72:41,73:41,74:c8,75:c8,76:c8,77:2,78:2,79:4b,80:4b,81:7d,82:7d,83:63,84:63,85:63,86:4,87:4e,88:1,89:1,90:4,91:4e,92:f1,93:f1,94:f1,95:c8,96:b,97:b,98:4,99:4,100:7,101:7,102:0b,103:0b,104:8,105:8,106:a,107:a,108:6,109:1,110:1,111:8c,112:8c,113:6,114:0,115:6,116:4,117:4,118:4,119:4,120:4,121:4b,122:b9,123:53,124:eb,125:7,126:2,127:5,128:6,129:4,130:43,131:4e,132:6,133:6,134:4,135:7,136:2,137:6,138:c4,139:c4,140:c4,141:c4,142:c3,143:6,144:e3,145:73,146:23,147:g,148:g,149:g3,150:b,151:b,152:0,153:0,154:0,155:2,156:2,157:2,158:4,159:4,160:4,161:6,162:6,163:63,164:63,165:53,166:53,167:51,168:51,169:13,170:47,171:47,172:7,173:9,174:69,175:9,176:93,177:b3,178:b3,179:7,180:7,181:7,182:0,183:49,184:49,185:c,186:4,187:03,188:03,189:03,190:6,191:0,192:0,193:53,194:48,195:48,196:b,197:h,198:h3,199:4b,200:f,201:b,202:b,203:6b,204:5,205:5d,206:6,207:83,208:d8,209:9,210:9,211:41,212:5d,213:5c,214:5a,215:he,216:6,217:6,218:2,219:2c,220:e8,221:e8,222:4c,223:4,224:4,225:e3,226:43,227:d3,228:h2,229:h2,230:4g,231:8,232:8,233:6,234:6,235:6,236:a,237:a,238:eb,239:7,240:2,241:6,242:6,243:7,244:2,245:4,246:c8,247:c8,248:ch,249:b3,250:23,251:b0,252:0,253:0,254:0,255:2,256:2a,257:2a,258:4,259:48,260:48,261:h,262:h,263:6,264:6,265:5,266:5,267:53,268:5,269:51,270:40,271:40,272:40,273:0,274:0h,275:0h,276:63,277:63,278:43,279:43,280:b9,281:b9,282:b9,283:54,284:53,285:0,286:0a,287:6,288:6,289:6,290:58,291:53,292:5f,293:6,294:6,295:6,296:a,297:a,298:69,299:c,300:6,301:6,302:hf,303:d9,304:dc,305:dc,306:dc,307:ab,308:ab,309:7,310:7,311:7,312:7,313:5,314:5,315:01,316:1,317:1,318:4h,319:4h,320:4,321:4,322:28,323:28,324:2,325:b,326:b,327:6,328:8,329:8g,330:8g,331:0,332:0h,333:63,334:g3,335:6,336:1,337:cb,338:cb,339:48,340:48,341:4,342:4h,343:8b,344:8b,345:c0,346:c0,347:c5,348:c5,349:4,350:4,351:6,352:6,353:f,354:f,355:f,356:f,357:03,358:b,359:h,360:b,361:e,362:e,363:e4,364:e4,365:e4,366:4,367:4,368:4,369:4c,370:4,371:g,372:g,373:g3,374:db,375:db,376:db,377:c,378:e,379:d,380:gb,381:gb,382:4,383:8,384:g3,385:db,386:b,387:0,388:0,389:08,390:2,391:2a,392:2a,393:4,394:4,395:4d,396:63,397:63,398:63,399:6,400:64,401:5,402:5,403:7,404:7,405:7,406:01,407:01,408:c,409:c,410:cd,411:cd,412:5,413:50,414:53,415:53,416:53,417:7,418:4,419:4,420:0,421:0,422:4,423:48,424:6,425:f3,426:f3,427:6,428:6,429:f,430:h3,431:6,432:6,433:b,434:1h,435:1h,436:db,437:db,438:c,439:b9,440:6,441:63,442:fh,443:g8,444:g8,445:g8,446:6,447:a,448:ad,449:8,450:8,451:15,452:1h,453:1a,454:1a,455:0,456:4,457:4,458:43,459:0e,460:0e,461:he,462:7d,463:6,464:8c,465:0,466:7,467:2,468:93,469:53,470:0,471:e,472:83,473:e8,474:6,475:ba,476:cd,477:f,478:ef,479:7f,480:b,481:b,482:b,483:dg,484:4g,485:2d,486:6,487:fg,488:b,489:4,490:4,491:h,492:0,493:6,494:b2,495:0,496:0,497:0,498:2,499:2a,500:2a,501:4,502:4,503:4,504:6,505:6,506:6,507:6,508:6,509:h,510:h,511:0,512:0,513:2,514:2,515:4,516:4,517:b,518:b,519:63,520:63,521:63,522:7,523:7,524:c,525:c,526:c,527:b3,528:b3,529:8,530:8d,531:6,532:a,533:a,534:a,535:4,536:48,537:48,538:a,539:a,540:50,541:50,542:50,543:51,544:51,545:51,546:09,547:09,548:0,549:0,550:4,551:8h,552:8h,553:8h,554:2,555:2,556:0,557:5c,558:5c,559:ha,560:ha,561:b3,562:f,563:f,564:4c,565:4c,566:c3,567:c3,568:1,569:1,570:h,571:h,572:6,573:6,574:b,575:b,576:b,577:b,578:b,579:b,580:43,581:43,582:e,583:e,584:e,585:60,586:60,587:73,588:5,589:5d,590:01,591:01,592:4f,593:4f,594:4,595:57,596:57,597:0d,598:0d,599:d,600:d,601:d,602:7,603:7,604:7,605:b,606:b,607:f2,608:f2,609:f2,610:g,611:g,612:g,613:e,614:e,615:e,616:5,617:5,618:87,619:a,620:a,621:g,622:8f,623:8f,624:hd,625:hd,626:6,627:63,628:63,629:h3,630:h3,631:2,632:5d,633:hg,634:hg,635:hg,636:52,637:52,638:da,639:ca,640:0a,641:3,642:73,643:g2,644:g7,645:83,646:ge,647:4a,648:6b,649:5d,650:0,651:0,652:0a,653:2,654:2,655:2b,656:4,657:4,658:4h,659:6,660:68,661:63,662:23,663:23,664:5,665:5,666:53,667:26,668:26,669:9,670:9,671:9,672:0,673:0,674:a,675:ah,676:6,677:b,678:b,679:df,680:df,681:df,682:9,683:9,684:9,685:9,686:hb,687:hb,688:c4,689:c4,690:14,691:1g,692:4,693:4,694:76,695:76,696:cg,697:cg,698:ce,699:ce,700:9,701:a3,702:79,703:c9,704:g,705:g,706:g,707:d9,708:f0,709:f0,710:f0,711:f0,712:e,713:e,714:3g,715:3g,716:9,717:h3,718:g8,719:c9,720:bf,721:24,17201:7,20101:b,20102:b,20103:b,20104:b,20105:b,20106:b,20107:b,20108:b,20109:b,20110:b,20111:b,20112:b,20113:b,20114:b,20115:b,20116:b,20117:b,20118:b,20119:b,20120:b,20121:b,20122:b,20123:b,20124:b,20125:b,20126:b,20127:b,35101:2,35102:4,35103:e,38601:b,38602:b,38603:b,41201:5,41202:5,41301:58,41302:5d,42101:0,42201:4,42301:48,47901:72,47902:74,47903:7e,47904:73,47905:70,48701:fg,49201:03,49301:2,49302:4,49303:0,49304:7,49305:e,49306:a,49307:1,49308:8,49309:3,49310:b,49311:5,49312:c,49313:f,49314:g,49315:h,49316:d,49317:9,52101:63,55001:4,55501:2b,58501:60,58502:60,58503:60,58601:60,58602:60,58603:60,59201:4f,59301:4f,64101:3,64201:73,64501:83,64601:ge,64602:ge,64801:6a,64901:5d,64902:5d,64903:5d,64904:5d,66601:53,66602:53,66603:53,66604:53,66605:53,66606:53,66607:53,66608:53,66609:53,66610:53,66611:53,66612:53,66613:53,66614:53,66615:53,66616:53,66617:53,66618:53,66619:53,66801:26,66901:9,66902:9,66903:9,66904:9,67001:9,67002:9,67003:9,67004:9,67101:9,67102:9,67103:9,67104:9,67601:6,67602:6,67603:6,67604:6,67605:6,67606:6,67607:6,67608:6,67609:6,67801:b,68101:df,70031:01,70061:2g,70062:23,70091:4,70151:51,70181:63,70651:b,70801:4b,70941:f1,71001:f0,71002:f0,71003:f0,71101:f0,71102:f0,71103:f0,71151:6,71271:53,71301:4h,71421:c3,71501:ba,71502:b,71811:7g,72001:bh,72081:d8,72121:5d,72141:5a,72291:h2,72481:ch,72541:0g,72571:2a,72601:48,72821:b9,73021:hf,73031:d9,73061:d,73081:ab,73101:7,73191:4h,73231:28,73341:g9,73541:f,73591:h,73621:e,73731:g3,73761:db,73801:gb,73811:gb,73821:4,73831:82,73841:g3,74281:6a,74451:g8,74481:ad,74601:0e,74751:ba,75311:69,77191:c9,90025:7,90225:7".split(",")) {
    const at = part.indexOf(":");
    const id = Number(part.slice(0, at));
    table[id] = Array.from(part.slice(at + 1), (ch) => DAYCARE_TYPE_NAMES[parseInt(ch, 18)]);
  }
  return table;
})();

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
  shinyCandyMult: 5, pensionSlots: 4,
  // v0.6.40 CONFIG.PENSION — 레벨 문턱(누적 pts)·자리 상한·알/부화·색다른 알·중복 사탕.
  pension: Object.freeze({
    points: Object.freeze({xp: 1, berry: 4, egg: 250, past: 500}),
    levels: Object.freeze([[60, "slots"], [800, "eggs"], [2500, "support"], [6000, "slots"], [13000, "eggs"], [25000, "slots"], [44000, "eggs"]]),
    slots: 4, incubator: 4, support: 2,
    supportHoldHours: 4,
    hatchMin: 270, eggMin: 240, eggLevel: 5,
    shinyRate: 1 / 512, shinyParentRate: 1 / 16, shinyBerryMult: 2, shinyBerryMax: 4,
    fun: 50, duplicateCandies: 30,
    berries: Object.freeze({"berry-oran": 5, "berry-pecha": 15, "berry-sitrus": 30}),
  }),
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
// 5분 정산 1회 지급량 (Lr) — 이벤트는 5분에 한 번.
// z = 일반 입소 1 / 색다른 입소 5 (SHINY_CANDY_MULT · v0.6.40에서 10→5), bonus = 도우미 경험치 배율 합(예 0.5 = +50%).
function daycareFamilyShare(recipientLevel, z = 1, n = 1, bonus = 0) {
  return Math.round(daycareFamilyCandyXp(recipientLevel) * z * (1 + Math.max(-1, Number(bonus) || 0)) / Math.max(1, n));
}
// 고정 L·N 기준 시간당 XP = 12 × round(3·B(L)·z·(1+bonus)/N) — z를 두 번 곱하지 않는다.
function daycarePensionXpH(recipientLevel, z = 1, n = 1, bonus = 0) {
  return 12 * daycareFamilyShare(recipientLevel, z, n, bonus);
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

/* ---------------- 키우미집 레벨·자리·도우미 (v0.6.40 CONFIG.PENSION) ---------------- */

function daycarePensionLevel(pts) {           // Dl(pts) = 1 + LEVELS.filter(threshold <= pts).length
  const value = Math.max(0, Number(pts) || 0);
  let level = 1;
  for (const [need] of DAYCARE_XP.pension.levels) if (value >= need) level++;
  return level;
}
function daycarePensionLevelInfo(pts) {       // sc() = {lv, pts, from, next}
  const levels = DAYCARE_XP.pension.levels;
  const value = Math.max(0, Math.floor(Number(pts) || 0));
  const lv = daycarePensionLevel(value);
  return {lv, pts: value, from: lv >= 2 ? levels[lv - 2][0] : 0, next: levels[lv - 1]?.[0] ?? null};
}
function daycarePensionUnlocked(cat, pts) {   // nl(cat, pts) — 레벨 문턱으로 열린 자리 수(시작 1)
  const value = Math.max(0, Number(pts) || 0);
  let count = 1;
  for (const [need, kind] of DAYCARE_XP.pension.levels) if (kind === cat && value >= need) count++;
  return count;
}
function daycarePensionCap(cat) {             // xi = {slots: SLOTS, support: SUPPORT, eggs: INCUBATOR}
  const P = DAYCARE_XP.pension;
  return cat === "slots" ? P.slots : cat === "support" ? P.support : P.incubator;
}
function daycarePensionOpen(cat, {pts = 0, open = {}, used = 0} = {}) {   // Wl(cat)
  const own = Math.floor(Number(open?.[cat]) || 1);
  return Math.min(daycarePensionCap(cat), Math.max(1, own, daycarePensionUnlocked(cat, pts), Math.max(0, Math.floor(Number(used) || 0))));
}
// il(): 예전 자리 구매(open) 기록을 같은 자리를 열어 주는 레벨 문턱 포인트로 환산한다(Sc).
function daycarePensionLegacyPts(open) {
  const levels = DAYCARE_XP.pension.levels;
  let pts = 0;
  for (const cat of ["slots", "eggs", "support"]) {
    const wanted = Math.floor(Number(open?.[cat]) || 1);
    if (wanted < 2) continue;
    let seen = 1;
    for (const [need, kind] of levels) {
      if (kind !== cat) continue;
      seen++;
      if (seen === wanted) { pts = Math.max(pts, need); break; }
    }
  }
  return pts;
}
function daycarePensionPts(save) {
  const P = DAYCARE_XP.pension;
  const raw = Number(save?.pension?.pts);
  const hatched = Math.max(0, Math.floor(Number(save?.stats?.hatched) || 0));
  const base = Number.isFinite(raw) ? raw : hatched * P.points.past;
  return Math.max(0, Math.floor(Math.max(base, daycarePensionLegacyPts(save?.pension?.open))));
}

function daycareTypes(id) {                   // x[id].types (확장 game-data.js에서 압축한 표)
  const value = Number(id);
  return DAYCARE_TYPE_TABLE[value] ?? DAYCARE_TYPE_TABLE[daycareBaseId(value)] ?? [];
}
// v0.6.401: 메가진화 포켓몬은 도우미가 될 수 없다 — 게임 supportKey() br()이 dex[id].mega를 먼저 걸러 null을 돌려준다.
// 게임 번들 KALOS.megas 50종(DEX mega:true)과 같은 표. 확장 테스트 문맥에는 gameData가 없어 내장한다.
const DAYCARE_MEGA_IDS = Object.freeze(new Set([70031, 70061, 70062, 70091, 70151, 70181, 70651, 70801, 70941, 71151, 71271,
  71301, 71421, 71501, 71502, 71811, 72081, 72121, 72141, 72291, 72481, 72541, 72571, 72601, 72821, 73021, 73031, 73061, 73081,
  73101, 73191, 73231, 73341, 73541, 73591, 73621, 73731, 73761, 73801, 73811, 73821, 73831, 73841, 74281, 74451, 74481, 74601,
  74751, 75311, 77191]));
function daycareIsMega(id) {
  const value = Number(id);
  if (typeof gameData !== "undefined" && gameData?.dex?.[value]?.mega) return true;
  if (typeof shinyDexData !== "undefined" && shinyDexData?.megaBase?.[value]) return true;
  return DAYCARE_MEGA_IDS.has(value);
}
function daycareSupportKey(id) {              // br(id) — 도우미 효과 키 (메가진화는 null)
  if (daycareIsMega(id)) return null;
  return DAYCARE_SUPPORT_SPECIES.get(daycareBaseId(id)) ?? null;
}
function daycareSupportUnlocked(key, id, ctx = {}) {   // Sl(badge) · Vl(berry)
  const def = DAYCARE_SUPPORTS[key];
  if (!def) return false;
  if (def.badge && !(ctx.badges ?? []).includes(def.badge)) return false;
  if (key === "seek") {
    const berry = def.of?.[daycareBaseId(id)];
    if (berry === "rowap-berry" && !ctx.roaming) return false;
    if (berry === "pomeg-berry" && !(Number(ctx.unlocked) >= 84)) return false;
  }
  return true;
}
function daycareSupportValue(key, rank = 0, monId = null) {   // hi → Ur(key, rank, id)
  const def = DAYCARE_SUPPORTS[key];
  if (!def) return null;
  let v = def.v;
  if (def.of && !Array.isArray(v)) v = v[def.of[daycareBaseId(monId)]];
  if (Array.isArray(v)) return v[Math.max(0, Math.min(v.length - 1, Math.floor(Number(rank) || 0)))] ?? 0;
  return v ?? 1;
}
function daycareSupportBaseRank(mon) {       // Fn(mon) — 0~V 랭크
  if (!mon || mon.rank == null) return 0;
  return Math.max(0, Math.min(5, Math.floor(Number(mon.rank) || 0)));
}
// v0.6.41 Lc(): 비크티니(lift)가 강화할 수 있는 효과 — 메타몽(eggs)은 색다른 메타몽만(지라치 소원은 도우미에서 빠짐),
// 나머지는 랭크 배열(v가 object)이 있는 효과만. 뮤(copy)·세레비(away)·비크티니(lift)·디안시(polish)는 불가.
function daycareSupportLiftCompatible(key, shiny) {
  if (!key) return false;
  if (key === "eggs") return Boolean(shiny);
  const def = DAYCARE_SUPPORTS[key];
  return Boolean(def) && typeof def.v === "object";
}
// v0.6.401 Fl(mon, excluded) — 배치된 비크티니가 다른 도우미의 랭크를 +1.
// 게임처럼 excluded(교체·미리보기로 뺄 도우미)를 주면 아직 배치되지 않은 후보도 계산한다.
// 게임과 같이 undefined일 때만 '배치된 개체만' 규칙을 쓰고, null은 '빼는 개체 없이 미리보기'다.
function daycareSupportLift(mon, helpers = [], excluded = undefined) {   // Fl(mon, excluded)
  if (!mon) return 0;
  const list = (Array.isArray(helpers) ? helpers : []).filter(Boolean);
  const hasExcluded = excluded !== undefined;
  const excludedUid = hasExcluded && excluded ? (typeof excluded === "object" ? excluded.uid : excluded) : null;
  const inSlots = list.some(other => other.uid === mon.uid);
  if (!hasExcluded && !inSlots) return 0;
  const liftSlot = list.find(other => {
    if (hasExcluded && excluded && (other === excluded || (excludedUid != null && other.uid === excludedUid))) return false;
    if (other.uid === mon.uid) return false;
    return daycareSupportKey(other.id) === "lift";
  });
  if (!liftSlot) return 0;
  const key = daycareSupportKey(mon.id);
  if (!key || !daycareSupportLiftCompatible(key, mon.shiny)) return 0;
  return Number(daycareSupportValue("lift", 0, liftSlot.id)) || 0;
}
function daycareSupportGrade(mon, helpers = [], excluded = undefined) {   // Vl(mon, excluded) — 개체 랭크 + 비크티니(lift) 1
  return daycareSupportBaseRank(mon) + daycareSupportLift(mon, helpers, excluded);
}
const DAYCARE_BERRY_NAMES = Object.freeze({"berry-oran": "오랭열매", "berry-pecha": "복슝열매", "berry-sitrus": "자뭉열매", "belue-berry": "루베열매", "cheri-berry": "버치열매", "pinap-berry": "파인열매", "golden-razz-berry": "금색라즈열매", "bluk-berry": "블리열매", "nanab-berry": "나나열매", "enigma-berry": "의문열매", "lansat-berry": "랑사열매", "starf-berry": "스타열매", "rowap-berry": "애터열매", "pomeg-berry": "유석열매"});
const DAYCARE_TYPE_KO = Object.freeze({grass: "풀", poison: "독", fire: "불꽃", flying: "비행", water: "물", bug: "벌레", normal: "노말", electric: "전기", ground: "땅", fairy: "페어리", fighting: "격투", psychic: "에스퍼", rock: "바위", steel: "강철", ice: "얼음", ghost: "고스트", dragon: "드래곤", dark: "악"});
const DAYCARE_CANDY_SIZE_NAMES = Object.freeze({m: "경험사탕M", xl: "경험사탕XL", big: "경험사탕특대"});
const DAYCARE_RANK_LABELS = Object.freeze(["0", "I", "II", "III", "IV", "V", "VI"]);
function daycareFormatMinutes(minutes) {
  const value = Math.max(0, Number(minutes) || 0);
  if (value >= 60) {
    const h = Math.floor(value / 60), m = Math.round(value - h * 60);
    return m ? `${h}시간 ${m}분` : `${h}시간`;
  }
  return `${Math.round(value)}분`;
}
function daycareSupportEffectText(entry) {    // 패널용 한 줄 효과 설명
  const def = DAYCARE_SUPPORTS[entry.key];
  const grade = Math.max(0, Math.min(6, Number(entry.grade) || 0));
  const value = Number(entry.value) || 0;
  switch (entry.key) {
    case "eggs": return entry.shiny ? `색다른 알 확률 ×${value}` : "메타몽은 전용 자리에서 알을 낳아요 (색다른 알 배율은 색다른 메타몽만)";
    case "hatch": return `부화 ${daycareFormatMinutes(value)} · 두 알 ${def.two[grade] ?? 0}%`;
    case "level": return `아기 부화 레벨 Lv.${value}`;
    case "juice": return `나무열매 효과 +${Math.round(value * 100)}% (${def.every}분마다 1칸·최대 ${def.max})`;
    case "find": return `${value}분마다 열매 찾기 (오랭 ${def.odds[grade][0]}% · 복슝 ${def.odds[grade][1]}% · 자뭉 ${def.odds[grade][2]}%${def.shiny[grade] ? ` · 루베 ${def.shiny[grade]}%` : ""})`;
    case "seek": return `${DAYCARE_BERRY_NAMES[def.of[daycareBaseId(entry.id)]] ?? def.of[daycareBaseId(entry.id)]} ${daycareFormatMinutes(value)}마다 1개`;
    case "xp": return `맡긴 포켓몬 경험치 +${Math.round(value * 100)}%`;
    case "typexp": return `${(def.of[daycareBaseId(entry.id)] ?? []).map(type => DAYCARE_TYPE_KO[type] ?? type).join("·")} 경험치 +${Math.round(value * 100)}%`;
    case "money": return `돈 ${value.toLocaleString("ko-KR")}₽/h`;
    case "sweet": return `이상한사탕 ${daycareFormatMinutes(value * 60)}마다 1개`;
    case "candy": return `${DAYCARE_CANDY_SIZE_NAMES[def.size[grade]] ?? "경험사탕"} ${daycareFormatMinutes(value)}마다 1개`;
    case "geode": return `원석 ${daycareFormatMinutes(value * 60)}마다 1개`;
    case "copy": return "다른 도우미 효과 복제";
    case "away": return "오프라인 경험치 상한 8h → 16h";
    case "spare": return `${value}분마다 가방 열매 자동 ${def.gives[grade] ?? 1}개`;
    case "lift": return "다른 도우미 효과 랭크 +1 (최대 VI)";
    case "polish": return "가져온 원석 희귀도 +1단계";
    default: return "";
  }
}
// sl() — 실제로 작동하는 도우미 효과 목록. 뮤(copy)는 다른 자리의 도우미 효과를 복제한다.
// v0.6.41: 도우미 고정 시간 — eggs·hatch·level(알에 영향)·lift(비크티니)·polish(디안시)만 4시간, 나머지는 0.
function daycareSupportHoldMs(key) {
  const hours = Number(DAYCARE_SUPPORTS[key]?.hold) || 0;
  return hours * 3600 * 1000;
}
function daycareSupportEffects(helpers, ctx = {}) {
  // v0.6.41: lay:1 은 메타몽 전용 자리(도우미 자리를 쓰지 않음)라 효과 목록에서 빠진다.
  const list = (Array.isArray(helpers) ? helpers : []).filter(mon => mon && mon.sup && !mon.lay);
  const keyOf = mon => {
    if (!mon) return null;
    const key = daycareSupportKey(mon.id);
    return key && daycareSupportUnlocked(key, mon.id, ctx) ? key : null;
  };
  const aggregated = key => Boolean(DAYCARE_SUPPORTS[key]?.each || DAYCARE_SUPPORTS[key]?.add);
  const entries = [];
  for (const helper of list) {
    let source = helper;
    if (keyOf(helper) === "copy") {
      source = list.find(other => other !== helper) ?? null;
      if (!source) continue;
      const copied = keyOf(source);
      if (!copied || !aggregated(copied)) continue;
    }
    const key = keyOf(source);
    if (!key) continue;
    const lift = daycareSupportLift(source, list);
    const grade = daycareSupportBaseRank(source) + lift;
    entries.push({uid: helper.uid, sourceUid: source.uid, id: source.id, shiny: Boolean(source.shiny), key, copied: source !== helper,
      grade, lift, value: daycareSupportValue(key, grade, source.id)});
  }
  return entries;
}
function daycareSupportSummary(helpers, ctx = {}) {
  const P = DAYCARE_XP.pension;
  const entries = daycareSupportEffects(helpers, ctx);
  const byKey = key => entries.filter(entry => entry.key === key);
  const first = key => byKey(key)[0] ?? null;
  const xpEntries = byKey("xp");
  const typexpEntries = byKey("typexp").map(entry => ({uid: entry.uid, sourceUid: entry.sourceUid, id: entry.id, shiny: entry.shiny,
    copied: entry.copied, grade: entry.grade, value: Number(entry.value) || 0, types: DAYCARE_SUPPORTS.typexp.of[daycareBaseId(entry.id)] ?? []}));
  const xpBase = xpEntries.reduce((total, entry) => total + (Number(entry.value) || 0), 0);
  const hatch = first("hatch");
  const level = first("level");
  const juice = first("juice");
  const away = first("away");
  const ditto = first("eggs");
  const dittoSlot = (Array.isArray(helpers) ? helpers : []).find(mon => mon && mon.lay) ?? null;
  const find = first("find");
  const spare = first("spare");
  const money = byKey("money");
  const sweet = byKey("sweet");
  const candy = byKey("candy");
  const geode = byKey("geode");
  return {
    entries: entries.map(entry => ({uid: entry.uid, sourceUid: entry.sourceUid, id: entry.id, shiny: entry.shiny,
      name: daycareDisplayName(entry.id), key: entry.key, keyName: DAYCARE_SUPPORT_NAMES[entry.key], grade: entry.grade,
      lift: entry.lift ?? 0, copied: entry.copied, value: entry.value, text: daycareSupportEffectText(entry)})),
    xpBase, xpCount: xpEntries.length, typexp: typexpEntries,
    bonusFor(id) {
      const types = daycareTypes(id);
      return xpBase + typexpEntries.reduce((total, entry) => total + (types.some(type => entry.types.includes(type)) ? entry.value : 0), 0);
    },
    bonusForAll: xpBase,
    hatchMinutes: hatch ? Math.min(Number(hatch.value) || P.hatchMin, P.hatchMin) : P.hatchMin,
    twoPercent: hatch ? (DAYCARE_SUPPORTS.hatch.two[hatch.grade] ?? 0) : 0,
    hatchUid: hatch?.uid ?? null,
    babyLevel: level ? Number(level.value) || 0 : 0,
    babyUid: level?.uid ?? null,
    juiceBonus: juice ? Number(juice.value) || 0 : 0,
    juiceEvery: DAYCARE_SUPPORTS.juice.every, juiceMax: DAYCARE_SUPPORTS.juice.max,
    awayHours: away ? Number(away.value) || 0 : 0, awayUid: away?.uid ?? null,
    hasDitto: Boolean(dittoSlot) || Boolean(ditto), dittoUid: dittoSlot?.uid ?? ditto?.uid ?? null,
    dittoSlotUid: dittoSlot?.uid ?? null, dittoFromSlot: Boolean(dittoSlot),
    dittoShiny: Boolean(ditto?.shiny), shinyDittoMult: ditto?.shiny ? Number(ditto.value) || 1 : 1,
    find: find ? {uid: find.uid, minutes: Number(find.value) || 0, odds: DAYCARE_SUPPORTS.find.odds[find.grade], shiny: DAYCARE_SUPPORTS.find.shiny[find.grade]} : null,
    seek: byKey("seek").map(entry => ({uid: entry.uid, id: entry.id, name: daycareDisplayName(entry.id), berry: DAYCARE_SUPPORTS.seek.of[daycareBaseId(entry.id)],
      minutes: Number(entry.value) || 0})),
    money: money.map(entry => ({uid: entry.uid, id: entry.id, name: daycareDisplayName(entry.id), perHour: Number(entry.value) || 0})),
    moneyPerHour: money.reduce((total, entry) => total + (Number(entry.value) || 0), 0),
    sweet: sweet.map(entry => ({uid: entry.uid, id: entry.id, name: daycareDisplayName(entry.id), hours: Number(entry.value) || 0})),
    candy: candy.map(entry => ({uid: entry.uid, id: entry.id, name: daycareDisplayName(entry.id), minutes: Number(entry.value) || 0, size: DAYCARE_SUPPORTS.candy.size[entry.grade]})),
    geode: geode.map(entry => ({uid: entry.uid, id: entry.id, name: daycareDisplayName(entry.id), hours: Number(entry.value) || 0, grade: entry.grade})),
    spare: spare ? {uid: spare.uid, minutes: Number(spare.value) || 0, gives: DAYCARE_SUPPORTS.spare.gives[spare.grade] ?? 1} : null,
    lift: first("lift") ? {uid: first("lift").uid} : null,
    polish: first("polish") ? {uid: first("polish").uid} : null,
    has: key => entries.some(entry => entry.key === key),
  };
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
  const pts = daycarePensionPts(save);
  const level = daycarePensionLevelInfo(pts);
  const openSource = save.pension?.open && typeof save.pension.open === "object" ? save.pension.open : {};
  const pension = [];
  for (const slot of Array.isArray(save.pension?.mons) ? save.pension.mons : []) {
    const mon = readRow(slot?.mon);
    if (!mon) continue;
    const candyRaw = Number(slot?.candy);
    const candy = Number.isFinite(candyRaw) ? Math.min(DAYCARE_XP.candyMs - 1, Math.max(0, Math.floor(candyRaw))) : 0;
    const entry = {...mon, place: "pension", candy, sup: Boolean(slot?.sup), lay: Boolean(slot?.lay)};
    if (entry.sup) {
      entry.at = Number(slot?.at) || 0;
      entry.hold = Number(slot?.hold) || 0;
    }
    pension.push(entry);
    const existing = mons.get(entry.uid);
    if (existing) Object.assign(existing, entry);   // 입소·도우미 개체는 mons(PC·팀) 목록에서도 pension으로 표시
    else addMon(entry);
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
  // v0.6.42 ul(): 전용 자리(lay:1)에 있던 색다른 메타몽은 빈 도우미 자리가 있으면 도우미로 옮기고(효과 유지),
  // 자리가 없거나 같은 효과를 이미 다른 도우미가 쓰고 있으면 PC로 돌아온다. supIn 여부와 무관하게 매번 실행된다.
  {
    const layDitto = pension.find(m => m.lay && m.id === 132 && m.shiny);
    if (layDitto) {
      const supportUsed = pension.filter(m => m.sup && !m.lay).length;
      const supportCap = daycarePensionOpen("support", {pts, open: openSource, used: supportUsed});
      // sc(): eggs cannot coexist with another eggs, copy (Mew), or polish (Diancie) effect.
      const supportContext = {badges: Array.isArray(save.adv?.badges) ? save.adv.badges : []};
      const incompatible = pension.some(m => {
        if (!m.sup || m.lay) return false;
        const key = daycareSupportKey(m.id);
        return daycareSupportUnlocked(key, m.id, supportContext) &&
          (key === "eggs" || key === "copy" || key === "polish");
      });
      if (supportUsed < supportCap && !incompatible) updatePensionEntry(layDitto, {lay: false});
      else {
        pension.splice(pension.indexOf(layDitto), 1);
        updatePensionEntry(layDitto, {place: "pc", sup: false, lay: false, candy: 0}, true);
      }
    }
  }
  if (!save.pension?.supIn) {
    const dittos = pension.filter(m => !m.sup && m.id === 132);
    const shiny = !pension.some(m => m.sup && !m.lay) && dittos.find(m => m.shiny);
    const normal = !pension.some(m => m.lay) && dittos.find(m => !m.shiny);
    if (shiny) updatePensionEntry(shiny, {sup: true, lay: false, candy: 0}, true);
    if (normal) updatePensionEntry(normal, {sup: true, lay: true, candy: 0}, true);
  }
  const eggs = (Array.isArray(save.pension?.eggs) ? save.pension.eggs : []).map((egg, index) => {
    if (!egg || typeof egg !== "object") return null;
    const id = Number(egg.id);
    return {uid: typeof egg.uid === "string" && egg.uid ? egg.uid : "egg" + index, id: Number.isInteger(id) ? id : null,
      laidAt: Number(egg.laidAt) || 0, hatchAt: Number(egg.hatchAt) || 0};
  }).filter(Boolean);
  for (const slot of Array.isArray(save.under?.slots) ? save.under.slots : []) {
    for (const row of Array.isArray(slot?.mons) ? slot.mons : []) {
      const mon = readRow(row);
      if (!mon || mon.lent) continue;
      addMon({...mon, place: "under"});
    }
  }
  const itemsRaw = save.items && typeof save.items === "object" ? save.items : {};
  const count = (id) => Math.max(0, Math.floor(Number(itemsRaw[id]) || 0));
  const producers = pension.filter(entry => !entry.sup);
  const helpers = pension.filter(entry => entry.sup && !entry.lay);
  const openSlots = daycarePensionOpen("slots", {pts, open: openSource, used: producers.length});
  const openEggs = daycarePensionOpen("eggs", {pts, open: openSource, used: eggs.length});
  const openSupport = daycarePensionOpen("support", {pts, open: openSource, used: helpers.length});
  const badgeList = Array.isArray(save.adv?.badges) ? save.adv.badges.filter(badge => typeof badge === "string") : [];
  const roaming = badgeList.some(badge => badge === "Maître Johto" || badge === "Maître Hoenn" || badge === "Maître Sinnoh" || badge === "Maître Unys");
  const unlocked = Math.max(0, Math.floor(Number(save.adv?.unlocked) || 0));
  return {
    takenAt: now, packed,
    unlocked,
    badges: badgeList.length, badgeList, roaming,
    link, openSlots, openEggs, openSupport,
    pts, level,
    eggs,
    hatched: Math.max(0, Math.floor(Number(save.stats?.hatched) || 0)),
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
    for (const {z, bonus = 0} of active) {
      if (pending <= 0) break;
      const n = rec.reduce((count, r) => count + Number(r.level < r.ot), 0);
      if (!n) break;
      for (const r of rec) {
        if (r.level < r.ot) give(r, daycareFamilyShare(r.level, z, n, bonus));
      }
    }
  }
  for (const r of rec) if (!(r.uid in tickByUid)) tickByUid[r.uid] = null;
  return {tickByUid, ticks: tick};
}

/* ---------------- Mi(64305) → rn(62808) → da(62642) 1회 정산 (오프라인 포함) ---------------- */
// state: {pool: [개체…], slots: [{uid, candy}], link?, bonusByUid?, awayMs?} — pool·slots는 복사해서 넘긴다(함수는 직접 수정).
// elapsedMs는 오프라인 상한(8시간 OFFLINE_MS + 세레비 도우미 8시간)으로 잘리고, 슬롯마다 candy ms 잔량을 유지한다.
// 틱 인덱스마다 슬롯별 Lr(family, z·(1+bonus), side)을 한 번씩 호출한다 (z=5는 횟수가 아니라 지급량에만).
function daycarePensionTick(state, elapsedMs, {region = "kanto"} = {}) {
  const pool = state.pool ?? [];
  const slots = state.slots ?? [];
  const byUid = new Map(pool.map((mon) => [mon.uid, mon]));
  const elapsed = Math.max(0, Number(elapsedMs) || 0);
  const awayMs = Math.max(0, Number(state.awayMs) || 0);
  const qt = Math.min(elapsed, DAYCARE_XP.offlineMs + awayMs);
  const bonusByUid = state.bonusByUid ?? {};
  const events = [];
  if (!qt) return {events: [], ticks: 0};
  for (const slot of slots) {
    const mon = byUid.get(slot.uid);
    if (!mon || mon.id === 132 || mon.sup) continue;   // 메타몽(132)·도우미(sup)는 가족 사탕 생산 제외
    slot.candy = Math.max(0, Number(slot.candy) || 0) + qt;
    const k = Math.floor(slot.candy / DAYCARE_XP.candyMs);
    if (k) {
      slot.candy -= k * DAYCARE_XP.candyMs;
      events.push({mon, k, z: mon.shiny ? DAYCARE_XP.shinyCandyMult : 1, bonus: Number(bonusByUid[mon.uid]) || 0});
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
        const go = Math.round(daycareFamilyCandyXp(recipient.level) * event.z * (1 + (event.bonus || 0)) / n);
        const levels = daycareGainXp(recipient, go, {region, rank: recipient.rank, ia: recipient.ia, ot: recipient.ot ?? recipient.ia});
        fed.push({uid: recipient.uid, amount: go, levels, level: recipient.level, xp: recipient.xp});
      }
      settled.push({tick: index, producer: event.mon.uid, family, z: event.z, bonus: event.bonus || 0, n, fed});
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
      .map(mon => ({uid: mon.uid, z: mon.shiny ? DAYCARE_XP.shinyCandyMult : 1, bonus: analysis.support?.bonusFor?.(mon.id) ?? 0}));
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

  const pool = snapshot.mons.map((mon) => {
    const family = daycareFamilyRoot(mon.id);
    const side = daycareSideFor(mon.reg, link);
    const ia = daycareCapFor(mon.reg, unlocked, link, regionKey);
    const capped = mon.level >= ia;
    return {...mon, family, side, ia, capped, groupKey: family + "|" + side, ditto: mon.id === 132};
  });
  const byUid = new Map(pool.map((mon) => [mon.uid, mon]));

  // v0.6.40: pension.mons[]에 sup:1 도우미가 섞여 있다 — 맡긴(생산자)과 도우미를 나눈다.
  const pensionAll = (Array.isArray(snapshot.pension) ? snapshot.pension : [])
    .map((slot) => {
      const base = byUid.get(slot.uid);
      if (!base) return null;
      return {...base, place: "pension", candy: Math.max(0, Number(slot.candy) || 0),
        sup: Boolean(slot.sup ?? base.sup), lay: Boolean(slot.lay ?? base.lay), at: Number(slot.at) || 0, hold: Number(slot.hold) || 0};
    })
    .filter(Boolean);
  // v0.6.401 ol(): 도우미 효과가 없는 개체(메가진화 등)는 도우미 자리에서 빠진다.
  // v0.6.41: lay:1(메타몽 전용 자리)은 도우미 자리 수에 포함하지 않고 support 요약에만 넘긴다.
  const helpers = pensionAll.filter((mon) => mon.sup && !mon.lay && daycareSupportKey(mon.id));
  const dittoSlot = pensionAll.find((mon) => mon.sup && mon.lay) ?? null;
  const supportContext = {badges: Array.isArray(snapshot.badgeList) ? snapshot.badgeList : [], unlocked, roaming: Boolean(snapshot.roaming)};
  const support = daycareSupportSummary(dittoSlot ? [...helpers, dittoSlot] : helpers, supportContext);
  const pension = pensionAll.filter((mon) => !mon.sup).map((mon) => ({...mon, bonus: support.bonusFor(mon.id)}));
  const pensionSet = new Set(pension.map((mon) => mon.uid));
  const pts = Math.max(0, Math.floor(Number(snapshot.pts) || 0));
  const levelInfo = snapshot.level && Number.isFinite(Number(snapshot.level.lv)) ? snapshot.level : daycarePensionLevelInfo(pts);
  const openSlots = Math.min(DAYCARE_XP.pension.slots, Math.max(1, Math.floor(Number(snapshot.openSlots) || daycarePensionOpen("slots", {pts, open: snapshot.open, used: pension.length}))));
  const openSupport = Math.min(DAYCARE_XP.pension.support, Math.max(1, Math.floor(Number(snapshot.openSupport) || daycarePensionOpen("support", {pts, open: snapshot.open, used: helpers.length}))));
  const openEggs = Math.min(DAYCARE_XP.pension.incubator, Math.max(1, Math.floor(Number(snapshot.openEggs) || daycarePensionOpen("eggs", {pts, open: snapshot.open, used: Array.isArray(snapshot.eggs) ? snapshot.eggs.length : 0}))));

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
        perTick += Math.round(daycareFamilyCandyXp(buddyMon.level) * (producer.shiny ? DAYCARE_XP.shinyCandyMult : 1) * (1 + (producer.bonus || 0)) / Math.max(1, n));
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

  const producerSpec = (mon) => ({uid: mon.uid, z: mon.shiny ? DAYCARE_XP.shinyCandyMult : 1, bonus: mon.bonus ?? support.bonusFor(mon.id)});
  const simulateFor = (group, recipients, producers) =>
    daycareSimulateGroup(recipients, producers.map(producerSpec), regionKey, maxTicks);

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
    // v0.6.40: 알 낳기는 도우미 자리의 메타몽이 하므로 맡긴 자리의 메타몽 교체는 알 생산을 멈추지 않는다.
    if (occupant.ditto) { occupantLoss.set(occupant.uid, {loss: 0, metamon: false}); continue; }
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
      `${(bestReplacement.candidate.shiny ? "✦ " : "") + daycareDisplayName(bestReplacement.candidate.id)} (${bestReplacement.fam.name} 가족 · ${bestReplacement.label})`;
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
      for (const producer of producers) perTick += Math.round(daycareFamilyCandyXp(level) * (producer.shiny ? DAYCARE_XP.shinyCandyMult : 1) * (1 + (producer.bonus ?? support.bonusFor(producer.id))) / Math.max(1, n));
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
          const sim = daycareSimulateGroup(recipientsCopy, planProducers.map(producerSpec), regionKey, maxTicks);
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

  const eggsNow = Array.isArray(snapshot.eggs) ? snapshot.eggs : [];
  const eggPlan = {
    count: eggsNow.length, capacity: openEggs, layMinutes: DAYCARE_XP.pension.eggMin,
    ditto: support.hasDitto, dittoUid: support.dittoUid, dittoShiny: support.dittoShiny,
    hatchMinutes: support.hatchMinutes, twoPercent: support.twoPercent,
    babyLevel: support.babyLevel, juiceBonus: support.juiceBonus,
    shinyDittoMult: support.shinyDittoMult,
    layPerDay: support.hasDitto ? (24 * 60) / DAYCARE_XP.pension.eggMin : 0,
    eggs: eggsNow.map((egg) => ({...egg, name: egg.id != null ? daycareDisplayName(egg.id) : null,
      remainMin: egg.hatchAt > 0 ? Math.max(0, (egg.hatchAt - snapshot.takenAt) / 60000) : null,
      ready: egg.hatchAt > 0 && egg.hatchAt <= snapshot.takenAt})),
  };
  const helperRows = helpers.map((mon) => {
    const entry = support.entries.find((row) => row.uid === mon.uid) ?? null;
    const holdMs = daycareSupportHoldMs(daycareSupportKey(mon.id));   // v0.6.41: 효과별 hold(4시간)만 — 나머지는 0
    return {...mon, name: daycareDisplayName(mon.id), key: entry?.key ?? daycareSupportKey(mon.id),
      keyName: entry?.keyName ?? DAYCARE_SUPPORT_NAMES[daycareSupportKey(mon.id)] ?? null,
      grade: entry?.grade ?? null, lift: entry?.lift ?? 0, copied: Boolean(entry?.copied), effect: entry?.text ?? null,
      holdRemainMs: mon.at ? Math.max(0, Math.min(holdMs, mon.at + holdMs - snapshot.takenAt)) : 0};
  });
  const helperCandidates = pool
    .filter((mon) => mon.place === "pc" && !mon.sup && (mon.id !== 132 || mon.shiny) && daycareSupportKey(mon.id) &&
      daycareSupportUnlocked(daycareSupportKey(mon.id), mon.id, supportContext))
    .map((mon) => {
      const key = daycareSupportKey(mon.id);
      const grade = Math.max(0, Math.min(5, Math.floor(Number(mon.rank) || 0)));
      return {uid: mon.uid, id: mon.id, name: daycareDisplayName(mon.id), shiny: mon.shiny, level: mon.level, rank: mon.rank,
        key, keyName: DAYCARE_SUPPORT_NAMES[key], grade,
        effect: daycareSupportEffectText({key, id: mon.id, shiny: mon.shiny, grade, value: daycareSupportValue(key, grade, mon.id)})};
    })
    .sort((a, b) => b.grade - a.grade || Number(b.shiny) - Number(a.shiny) || b.level - a.level || a.uid.localeCompare(b.uid));

  const result = {
    regionKey, multiplier, unlocked, badges, link, safe: true,
    maxTicks, maxH, koPerHour, candyRatio,
    level: levelInfo, pts, pointsPerHour: 12 * pension.length,
    openSlots, usedSlots: pension.length, freeSlots,
    openSupport, usedSupport: helpers.length, freeSupport: Math.max(0, openSupport - helpers.length),
    openEggs, eggPlan, helpers: helperRows, helperCandidates, support,
    offlineHours: 8 + support.awayHours,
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
      "v0.6.40 모델: 5분 정산 1회에 같은 가족·상한 미달 수신자 N명에게 round(3·B(수신자 L)·z·(1+도우미 경험치 배율)/N) XP. z는 색다른 입소 5, 일반 1 (v0.6.40에서 10→5).",
      "도우미(sup:1)는 경험치를 받지 않고 맡긴 자리와 별개인 도우미 자리(최대 2)를 쓴다. 경험치 도우미(다부니·타입 도우미)는 색다른 입소 지급량에 곱해지고, 타입 도우미는 입소 개체의 타입이 겹칠 때만 적용된다. 한번 놓은 도우미는 6시간 고정.",
      "키우미집 레벨 포인트: 맡긴 포켓몬 5분 사탕 1회당 +1(시간당 12) · 나무열매 주기(오랭 20·복슝 60·자뭉 120) · 알 부화 +250. 첫 실행 때 지금까지 부화한 알 ×500과 예전에 산 자리(open)가 일괄 반영된다.",
      "알 낳기는 도우미 자리의 메타몽이 있을 때 240분(4시간)마다 1개, 알 자리가 남아 있을 때만. 부화는 270분(4h30m), 럭키·핑복·해피너스(hatch) 도우미면 210~265분. 같은 도우미로 두 알 확률 5~25%.",
      "오프라인 상한 8시간(경험치·도구·나무열매 도우미), 세레비(away) 도우미가 있으면 16시간. 알 낳기·주스 충전은 실제 경과 시간 기준.",
      "색다른 알 확률 = 기본 1/512 → 색다른 부모 1/16 → ×루베열매(알당 ×2, 최대 4) → ×색다른 메타몽(1.03~1.30). 루베열매는 메타몽 도우미가 있어야 먹인다.",
      "중복 알 가족 사탕 30 · 공원 상호작용 50(아바타 테두리) · 알 자리 최대 4 · 도우미 자리 최대 2 · 맡긴 자리 최대 4 — 모두 v0.6.40 CONFIG.PENSION 값.",
      "코드상 기준 · 실측 미확인: PC 대기 파트너의 KO 마일스톤 지급(코드상 지급), 지하통로 파견 개체의 가족사탕 수신, 링크 모드 from/to 분리.",
      "모험 KO/h는 시간당 KO 수 입력값 기준(가정) · 야생 기본경험치 60·같은 레벨·참전 가정.",
      "Lv.100(상한) 생산자: 상한 개체는 수신자에서 빠져 N을 줄이고, 생산자는 계속 사탕 1개분(색다른 입소 ×5)을 낸다. 자동 퇴소 권고 없음.",
      "가족 뿌리·등급: 확장 진화/등급 데이터 기준(지역폼·특수폼 일부 미검증). 레벨 상한: 확장 teamXpCaps 기준. 도우미 해금 조건(포리스트 배지·로밍·칼로스 개방)은 저장 데이터로 판정.",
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
        .map(mon => ({z: mon.shiny ? DAYCARE_XP.shinyCandyMult : 1, bonus: analysis.support?.bonusFor?.(mon.id) ?? 0}));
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
  const currentBuddy = byUid.get(analysis.buddy.uid);
  const activeBuddy = currentBuddy && currentBuddy.place !== "under" &&
    daycareSideFor(currentBuddy.reg, analysis.link) === activeSide
    ? groups.get(familyOf(currentBuddy))?.find(mon => mon.uid === currentBuddy.uid) ?? null : null;
  const buddyXpPerKo = mon => daycareBuddyMilestoneXp(mon.level) / daycareBuddyGoal(daycareTier(mon.id), mon.level);

  function forecastPlacement(pension, team, withoutBuddy = predict(pension, team)) {
    const assigned = new Set(pension.map(mon => mon.uid));
    const deployed = new Set(adventureXp ? team.map(mon => mon.uid) : []);
    const eligible = available.filter(mon => !assigned.has(mon.uid));
    const lowestTier = Math.min(...eligible.map(mon => daycareTier(mon.id)));
    const candidates = eligible.filter(mon => daycareTier(mon.id) === lowestTier);
    if (!candidates.length && activeBuddy && !assigned.has(activeBuddy.uid)) candidates.push(activeBuddy);

    let buddy = null, bonusForecast = null, buddyDelta = Infinity;
    for (const mon of candidates) {
      const forecast = predict(pension, adventureXp ? team : [], mon.uid, [familyOf(mon)]);
      const change = delta(forecast, withoutBuddy);
      const tied = buddy && Math.abs(change - buddyDelta) < 1e-9;
      const sameTierTie = tied && (mon.uid === analysis.buddy.uid ||
        (buddy.uid !== analysis.buddy.uid && buddyXpPerKo(mon) > buddyXpPerKo(buddy)));
      if (change < buddyDelta - 1e-9 || sameTierTie) {
        buddy = mon;
        bonusForecast = forecast;
        buddyDelta = change;
      }
    }
    const eta = bonusForecast ? new Map([...withoutBuddy, ...bonusForecast]) : withoutBuddy;
    return {team, trainees: available.filter(mon => deployed.has(mon.uid)), buddy, pension,
      changes: daycareAdventureChanges(current, team), eta, withoutBuddy};
  }

  let best = forecastPlacement(namedPension, current, predict(namedPension, adventureXp ? current : []));
  const placements = {team: current.map(mon => mon.uid), pension: namedPension.map(mon => mon.uid), buddy: analysis.buddy.uid};
  const resumed = daycareResumePlacement(placements, pending, byUid);
  if (resumed) {
    const {after} = resumed;
    best = forecastPlacement(after.pension.map(uid => byUid.get(uid)), after.team.map(uid => byUid.get(uid)));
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
    const candidate = forecastPlacement(pension, slots.filter(Boolean), withoutBuddy);
    if (score(best.eta) - score(candidate.eta) >= 1 / 12 - 1e-9) best = candidate;
  }
  const passive = predict(proposed, []);
  const teamUids = new Set(adventureXp ? best.team.map(mon => mon.uid) : []);
  const hourly = new Map(selected.map(mon => {
    const key = familyOf(byUid.get(mon.uid));
    const n = groups.get(key)?.length ?? 1;
    const familyXp = best.pension.filter(producer => producer.id !== 132 && familyOf(producer) === key)
      .reduce((sum, producer) => sum + daycarePensionXpH(mon.level, producer.shiny ? DAYCARE_XP.shinyCandyMult : 1, n, analysis.support?.bonusFor?.(producer.id) ?? 0), 0);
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
  return {...best, passive, hourly, buddyCandy, placement: resumed ? {before: resumed.before, after} : hasMoves ? {before: placements, after} : null};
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
