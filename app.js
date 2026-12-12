"use strict";

const DATA_URL = "data/places.json";

const regionsEl = document.getElementById("regions");
const resultsEl = document.getElementById("results");

let data = null;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function selectedRegion() {
  const name = decodeURIComponent(location.hash.slice(1));
  return data && data.regions.includes(name) ? name : null;
}

function placesOf(region) {
  return data.places.filter((p) => p.region === region);
}

function safeUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

function renderRegions() {
  const current = selectedRegion();
  regionsEl.replaceChildren();

  for (const region of data.regions) {
    const count = placesOf(region).length;
    const button = el("button", "region");
    button.type = "button";
    button.setAttribute("aria-pressed", String(region === current));
    button.append(
      el("span", "region-name", region),
      el("span", "region-count", count > 0 ? count + "곳" : "준비 중")
    );
    button.addEventListener("click", () => {
      location.hash = encodeURIComponent(region);
    });
    regionsEl.append(button);
  }
}

function renderCard(place) {
  const card = el("li", "card");
  card.append(
    el("span", "kind", place.kind),
    el("h3", "card-name", place.name),
    el("p", "card-desc", place.desc)
  );

  const url = safeUrl(place.source);
  if (url) {
    const link = el("a", "source", url.hostname + "에서 보기");
    link.href = url.href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    card.append(link);
  }
  return card;
}

function renderResults() {
  const region = selectedRegion();
  resultsEl.replaceChildren();

  if (!region) {
    resultsEl.append(el("p", "hint", "위에서 지역을 하나 고르면 갈 만한 곳이 나와요."));
    return;
  }

  const places = placesOf(region);

  if (places.length === 0) {
    const box = el("p", "empty");
    box.append(
      el("strong", "", region + " 장소는 아직 준비 중이에요."),
      document.createTextNode("다른 지역을 먼저 골라 보세요.")
    );
    resultsEl.append(box);
    return;
  }

  const list = el("ul", "cards");
  for (const place of places) list.append(renderCard(place));

  resultsEl.append(el("h2", "results-title", region + "에서 갈 만한 곳 " + places.length + "곳"), list);
}

function render() {
  renderRegions();
  renderResults();
}

function showError() {
  const box = el("div", "notice");
  box.append(
    el("strong", "", "장소 목록을 불러오지 못했어요."),
    document.createElement("br"),
    document.createTextNode("브라우저가 파일을 바로 여는 방식으로는 data/places.json을 읽지 못해요. 이 폴더에서 "),
    el("code", "", "python -m http.server 5173"),
    document.createTextNode(" 를 실행한 뒤 http://localhost:5173 으로 열어 주세요.")
  );
  resultsEl.replaceChildren(box);
}

async function start() {
  try {
    const response = await fetch(DATA_URL);
    if (!response.ok) throw new Error("HTTP " + response.status);
    const json = await response.json();
    if (!Array.isArray(json.regions) || !Array.isArray(json.places)) {
      throw new Error("regions 또는 places가 없어요");
    }
    data = json;
  } catch (error) {
    console.error("places.json 로드 실패:", error);
    showError();
    return;
  }

  render();
  window.addEventListener("hashchange", render);
}

start();
