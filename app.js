"use strict";

const DATA_URL = "data/places.json";
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_CREDIT = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const KOREA_CENTER = [36.5, 127.8];

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const regionsEl = document.getElementById("regions");
const resultsEl = document.getElementById("results");

let data = null;
let map = null;
let pins = [];   // 장소 번호(0부터)별 지도 핀. 좌표가 없으면 비어 있다.
let cards = [];  // 장소 번호별 카드
let indoorOnly = false; // 비 오는 날을 위해 실내 장소만 보기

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

function hasCoords(place) {
  return (
    Number.isFinite(place.lat) && Number.isFinite(place.lng) &&
    Math.abs(place.lat) <= 90 && Math.abs(place.lng) <= 180
  );
}

function safeUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

/* 지역 타일 */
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

/* 카드와 핀 중 하나를 고르면 둘이 같이 강조된다 */
function setActive(index, { pan = false, scroll = false } = {}) {
  cards.forEach((card, i) => card.classList.toggle("is-active", i === index));
  pins.forEach((pin, i) => {
    if (!pin) return;
    const node = pin.getElement();
    if (node) node.classList.toggle("is-active", i === index);
    pin.setZIndexOffset(i === index ? 1000 : 0);
  });
  if (pan && map && pins[index]) {
    map.panTo(pins[index].getLatLng(), { animate: !reduceMotion });
  }
  if (scroll && cards[index]) {
    cards[index].scrollIntoView({ block: "nearest", behavior: reduceMotion ? "auto" : "smooth" });
  }
}

/* 장소 사진. 주소가 없거나 불러오지 못하면 사진 칸을 없애서 카드는 그대로 보인다 */
function renderPhoto(place) {
  const photo = place.photo;
  const src = photo && safeUrl(photo.src);
  if (!src) return null;
  const frame = el("div", "card-photo");
  const img = document.createElement("img");
  img.src = src.href;
  img.alt = place.name + " 사진";
  img.loading = "lazy";
  img.decoding = "async";
  img.addEventListener("error", () => frame.remove());
  frame.append(img);
  return frame;
}

/* 사진 작성자와 이용 조건. 원본 페이지로 연결한다 */
function renderCredit(place) {
  const photo = place.photo;
  if (!photo || !safeUrl(photo.src) || !photo.author || !photo.license) return null;
  const text = "사진: " + photo.author + " · " + photo.license;
  const page = safeUrl(photo.page);
  if (!page) return el("p", "photo-credit", text);
  const wrap = el("p", "photo-credit");
  const link = el("a", "", text);
  link.href = page.href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  wrap.append(link);
  return wrap;
}

function renderCard(place, index, mapReady) {
  const card = el("li", "card");
  const photo = renderPhoto(place);
  if (photo) card.append(photo);
  const top = el("div", "card-top");
  if (mapReady && hasCoords(place)) top.append(el("span", "num", String(index + 1)));
  top.append(el("span", "kind", place.kind));

  card.append(top, el("h3", "card-name", place.name), el("p", "card-desc", place.desc));

  const actions = el("div", "card-actions");
  if (mapReady && hasCoords(place)) {
    const locate = el("button", "locate", "지도에서 보기");
    locate.type = "button";
    locate.addEventListener("click", () => setActive(index, { pan: true }));
    actions.append(locate);
  }

  const url = safeUrl(place.source);
  if (url) {
    const link = el("a", "source", url.hostname + "에서 보기");
    link.href = url.href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    actions.append(link);
  }
  if (actions.childElementCount > 0) card.append(actions);

  const credit = renderCredit(place);
  if (credit) card.append(credit);

  card.addEventListener("click", (event) => {
    if (event.target.closest("a, button")) return;
    setActive(index, { pan: true });
  });
  return card;
}

/* 지도. Leaflet을 못 불러오면 안내만 보여 주고 카드는 그대로 둔다 */
function buildMap(container, places) {
  if (typeof L === "undefined") {
    container.append(el("p", "map-note", "지도를 불러오지 못했어요. 인터넷에 연결돼 있는지 확인하고 새로고침해 주세요."));
    return false;
  }

  map = L.map(container, {
    scrollWheelZoom: false,
    dragging: !L.Browser.mobile, // 휴대폰에서는 지도 위에서 손가락으로 화면을 내릴 수 있게 한다
    zoomAnimation: !reduceMotion,
    markerZoomAnimation: !reduceMotion,
    fadeAnimation: !reduceMotion,
  });
  L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_CREDIT }).addTo(map);

  const points = [];
  places.forEach((place, index) => {
    if (!hasCoords(place)) return;
    const icon = L.divIcon({
      className: "pin",
      html: "<span>" + (index + 1) + "</span>",
      iconSize: [32, 32],
      iconAnchor: [16, 16],
    });
    const pin = L.marker([place.lat, place.lng], { icon, title: place.name, keyboard: true }).addTo(map);
    pin.on("click", () => setActive(index, { scroll: true }));
    pins[index] = pin;
    points.push([place.lat, place.lng]);
  });

  if (points.length > 0) map.fitBounds(points, { padding: [40, 40], maxZoom: 15 });
  else map.setView(KOREA_CENTER, 7);
  return true;
}

function clearMap() {
  if (map) map.remove();
  map = null;
  pins = [];
  cards = [];
}

function renderResults() {
  const region = selectedRegion();
  clearMap();
  resultsEl.replaceChildren();

  if (!region) {
    resultsEl.append(el("p", "hint", "위에서 지역을 하나 고르면 갈 만한 곳이 나와요."));
    return;
  }

  const all = placesOf(region);
  const places = indoorOnly ? all.filter((p) => p.indoor === true) : all;

  if (all.length === 0) {
    const box = el("p", "empty");
    box.append(
      el("strong", "", region + " 장소는 지금 모으는 중이라 비어 있어요."),
      document.createTextNode("정리되는 대로 채워질 예정이에요. 그동안 다른 지역을 먼저 둘러보세요.")
    );
    resultsEl.append(box);
    return;
  }

  const head = el("div", "results-head");
  const title = indoorOnly
    ? region + "에서 실내로 갈 만한 곳" + (places.length > 0 ? " " + places.length + "곳" : "")
    : region + "에서 갈 만한 곳 " + places.length + "곳";
  const toggle = el("button", "filter", "비 오는 날, 실내만 보기");
  toggle.type = "button";
  toggle.setAttribute("aria-pressed", String(indoorOnly));
  toggle.addEventListener("click", () => {
    indoorOnly = !indoorOnly;
    renderResults();
    resultsEl.querySelector(".filter")?.focus();
  });
  head.append(el("h2", "results-title", title), toggle);

  if (places.length === 0) {
    const box = el("p", "empty");
    box.append(
      el("strong", "", region + "에는 아직 실내 장소가 없어요."),
      document.createTextNode("버튼을 다시 누르면 " + region + "의 " + all.length + "곳이 모두 보여요.")
    );
    resultsEl.append(head, box);
    return;
  }

  const layout = el("div", "layout");
  const list = el("ul", "cards");
  const mapWrap = el("div", "map-wrap");
  const mapBox = el("div", "map");
  mapBox.setAttribute("role", "region");
  mapBox.setAttribute("aria-label", region + " 장소 지도");
  mapWrap.append(mapBox);

  layout.append(list, mapWrap);
  resultsEl.append(head, layout);

  // 지도는 화면에 붙은 뒤에 만들어야 크기를 정확히 잡는다
  const mapReady = buildMap(mapBox, places);
  places.forEach((place, index) => {
    const card = renderCard(place, index, mapReady);
    cards[index] = card;
    list.append(card);
  });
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
