"use strict";

// 공략 게시판(#guides) 콘텐츠 로더.
// 패치노트·공략 카드는 content/guide-board.json 에 있고, 페이지를 열 때 불러와
// .gb-posts 안에 렌더한다.
//  - 콘텐츠 추가 = content/guide-board.json 만 수정. 사이트 코드·확장 버전 범프·확장 재빌드 없음.
//  - fetch 실패(오프라인·로컬 file:// 등)에서는 게시판에 안내와 '다시 불러오기' 버튼을 보여 준다.
//  - cache: "no-cache"로 매번 서버에 재검증(ETag)을 요청해 새 콘텐츠가 바로 보이게 한다.
//  - 렌더가 끝나면 window에 pokecatch-guide-content-ready 이벤트를 보내고,
//    guide-board.js · type-top5.js · type-stat-top5.js · type-rankings.js · navigation.js가
//    이 신호(또는 pokecatchGuideContent.ready)를 기다렸다가 초기화한다.
(() => {
  const DATA_URL = "content/guide-board.json";
  const READY_EVENT = "pokecatch-guide-content-ready";
  const CHILDREN_MARKER = "<!--guide-children-->";

  // cards[] 를 게시판 HTML로 합친다. parent가 있는 카드는 부모 html의
  // <!--guide-children--> 자리에 들어간다(예: #guide-update-notes 안의 패치 카드).
  function renderCards(data) {
    const cards = Array.isArray(data?.cards) ? data.cards : [];
    const children = new Map();
    for (const card of cards) {
      if (!card || !card.parent) continue;
      if (!children.has(card.parent)) children.set(card.parent, []);
      children.get(card.parent).push(card);
    }
    const html = [];
    for (const card of cards) {
      if (!card || card.parent) continue;
      const kids = children.get(card.id) || [];
      // 함수로 바꿔치기해 카드 HTML 안의 "$&" 같은 문자열이 치환 패턴으로 해석되지 않게 한다.
      html.push(kids.length
        ? String(card.html).replace(CHILDREN_MARKER, () => kids.map((kid) => kid.html).join("\n"))
        : String(card.html));
    }
    return html.join("\n");
  }

  function notifyReady() {
    let event = {type: READY_EVENT};
    try {
      if (typeof globalThis.Event === "function") event = new globalThis.Event(READY_EVENT);
    } catch {}
    globalThis.dispatchEvent?.(event);
  }

  const board = document.querySelector("[data-guide-board]");
  const posts = board?.querySelector(".gb-posts");

  let ready;
  if (!posts) {
    ready = Promise.resolve({ok: false, error: "guide board container missing"});
  } else {
    const showStatus = (text) => {
      posts.innerHTML = "";
      const line = document.createElement("p");
      line.className = "gb-content-status";
      line.setAttribute("data-guide-content-status", "");
      line.setAttribute("role", "status");
      line.textContent = text;
      posts.append(line);
    };

    const showError = () => {
      posts.innerHTML =
        '<div class="gb-content-error" role="alert">' +
        "<strong>공략을 불러오지 못했어요.</strong>" +
        "<p>인터넷 연결을 확인한 뒤 다시 시도해 주세요. 로컬 파일(file://)로 열었다면 " +
        '<a href="https://lppresident.github.io/pokecatch-extension/">공식 페이지</a>에서 확인할 수 있어요.</p>' +
        '<button type="button" class="gb-content-retry" data-guide-content-retry>다시 불러오기</button>' +
        "</div>";
      posts.querySelector("[data-guide-content-retry]")?.addEventListener("click", () => { void load(); });
      posts.dataset.guideContentState = "error";
    };

    const load = () => {
      posts.dataset.guideContentState = "loading";
      showStatus("공략을 불러오는 중…");
      const request = globalThis.fetch
        ? (async () => globalThis.fetch(DATA_URL, {cache: "no-cache"}))()
        : Promise.reject(new Error("fetch unavailable"));
      return Promise.resolve(request)
        .then((response) => {
          if (!response.ok) throw new Error("HTTP " + response.status);
          return response.json();
        })
        .then((data) => {
          if (data?.schemaVersion !== 1 || !Array.isArray(data.cards) || !data.cards.length ||
              data.cards.some(card => typeof card?.id !== "string" || typeof card.html !== "string")) {
            throw new Error("Invalid guide board content");
          }
          posts.innerHTML = renderCards(data);
          posts.dataset.guideContentState = "ready";
          posts.dataset.guideContentUpdatedAt = data?.updatedAt || "";
          notifyReady();
          const count = Array.isArray(data?.cards) ? data.cards.length : 0;
          return {ok: true, cards: count, updatedAt: data?.updatedAt || ""};
        })
        .catch((error) => {
          showError();
          return {ok: false, error: String(error && error.message ? error.message : error)};
        });
    };

    ready = load();
    globalThis.pokecatchGuideContent = {
      dataUrl: DATA_URL,
      renderCards,
      ready,
      reload: load,
    };
    return;
  }

  globalThis.pokecatchGuideContent = {
    dataUrl: DATA_URL,
    renderCards,
    ready,
    reload: () => ready,
  };
})();
