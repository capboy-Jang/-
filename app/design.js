"use strict";

const byId = id => document.getElementById(id);
const set = (id, text) => { byId(id).textContent = text; };
const coordinates = ({lat, lon}) => lat.toFixed(6) + "°, " + lon.toFixed(6) + "°";

function reportPage() {
  let selected, gps, map, marker, circle, records, version = 0;
  let tree = "1그루";
  let photos = [];
  const token = [...crypto.getRandomValues(new Uint8Array(32))]
    .map(value => value.toString(16).padStart(2, "0")).join("");
  const submit = byId("submit-report-btn");
  const locationBox = byId("gps-map-container");
  const recenter = byId("recenter-map-btn");
  const sample = byId("outbreak-pins");
  const originalMap = locationBox.querySelector("img");
  byId("map-pin-wrapper").hidden = true;
  const scale = locationBox.querySelector(':scope > span[data-design-text-token="label-sm"]');
  scale.textContent = "반경 2km";
  byId("csv-file-input").closest("label").hidden = true;
  document.querySelector('[aria-label="테스트 위치 전환"]').hidden = true;
  set("csv-filename", "산림청 감염목 이력");
  set("csv-row-count", "");
  byId("nearby-list").replaceChildren();
  sample?.replaceChildren();
  set("gps-address", "신고 위치를 지정해 주세요");
  set("gps-subaddress", "현재 위치를 찾거나 지도를 누르세요.");
  set("gps-coords", "좌표 미지정");
  set("verdict-eyebrow", "산림청 · 반경 2km");
  set("verdict-heading", "발견 위치를 먼저 지정해 주세요");
  set("verdict-desc", "지도를 눌러 신고 핀을 옮길 수 있습니다.");
  const badge = byId("location-heading").parentElement.querySelector('[role="status"]');
  if (badge) badge.lastElementChild.textContent = "위치 대기";

  if (window.L) {
    const mapElement = document.createElement("div");
    mapElement.className = "absolute inset-0";
    if (originalMap) originalMap.hidden = true;
    locationBox.append(mapElement, scale, recenter);
    locationBox.style.isolation = "isolate";
    scale.style.zIndex = "1000";
    recenter.style.zIndex = "1000";
    map = L.map(mapElement).setView([36.6, 127.8], 7);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: "© OpenStreetMap contributors"
    }).addTo(map);
    records = L.layerGroup().addTo(map);
    map.on("click", ({latlng}) => choose({lat: latlng.lat, lon: latlng.lng}));
  }

  const manual = document.createElement("details");
  manual.className = "text-label-sm";
  manual.innerHTML = '<summary class="cursor-pointer">좌표 직접 입력</summary><div class="flex flex-wrap gap-2 pt-2"><input aria-label="위도" placeholder="위도" type="number" step="any" class="w-24 rounded"><input aria-label="경도" placeholder="경도" type="number" step="any" class="w-24 rounded"><button type="button" class="rounded border px-2">적용</button></div>';
  locationBox.parentElement.after(manual);
  manual.querySelector("button").onclick = () => {
    const [lat, lon] = [...manual.querySelectorAll("input")].map(input => input.valueAsNumber);
    if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) {
      set("gps-subaddress", "위도와 경도를 확인해 주세요.");
      return;
    }
    map?.setView([lat, lon], 15);
    choose({lat, lon});
  };

  async function choose(point) {
    selected = point;
    const request = ++version;
    set("gps-address", "신고 위치");
    set("gps-subaddress", point.accuracy ? "GPS 정확도 ±" + Math.round(point.accuracy) + "m" : "지도 또는 좌표에서 지정됨");
    set("gps-coords", coordinates(point));
    scale.textContent = point.accuracy ? "반경 2km · ±" + Math.round(point.accuracy) + "m" : "반경 2km";
    if (badge) badge.lastElementChild.textContent = point.accuracy ? "GPS 입력됨" : "위치 지정됨";
    if (map) {
      marker?.remove();
      circle?.remove();
      records.clearLayers();
      marker = L.marker([point.lat, point.lon]).addTo(map);
      circle = L.circle([point.lat, point.lon], {radius: 2000, color: "#216449", interactive: false}).addTo(map);
    }
    byId("nearby-list").replaceChildren();
    set("verdict-heading", "주변 감염목 이력 조회 중");
    set("verdict-desc", "");
    try {
      const response = await fetch("/api/history?" + new URLSearchParams(point));
      const info = await response.json();
      if (request !== version) return;
      if (info.state !== "ok") {
        set("verdict-heading", info.state === "failed" ? "이력 조회에 실패했습니다" : "감염목 이력 데이터 미제공");
        set("verdict-desc", "발견 위치를 확인한 뒤 신고를 계속할 수 있습니다.");
        return;
      }
      set("csv-row-count", info.period.filter(Boolean).join(" ~ "));
      set("verdict-heading", info.total ? "반경 2km 내 " + info.total + "건 발생 이력" : "반경 2km 내 등록 이력 없음");
      set("verdict-desc", info.total ? "가장 가까운 등록 위치까지 " + Math.round(info.rows[0].meters) + "m" : "증상이 보이면 현장 신고를 계속해 주세요.");
      for (const row of info.rows.slice(0, 20)) {
        const item = document.createElement("p");
        item.className = "font-label text-label-sm";
        item.textContent = [row.survey || "조사일 미확인", Math.round(row.meters) + "m", row.treatment].join(" · ");
        byId("nearby-list").append(item);
      }
      if (records) for (const row of info.rows) L.circleMarker([row.lat, row.lon], {radius: 4, color: "#a5591e"}).addTo(records);
    } catch {
      if (request === version) {
        set("verdict-heading", "이력 조회에 실패했습니다");
        set("verdict-desc", "신고는 계속할 수 있습니다.");
      }
    }
  }

  function locate() {
    if (!navigator.geolocation) {
      set("gps-subaddress", "기기 위치를 사용할 수 없습니다. 지도 또는 좌표를 이용하세요.");
      return;
    }
    navigator.geolocation.getCurrentPosition(({coords}) => {
      gps = {lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy};
      map?.setView([gps.lat, gps.lon], 15);
      choose(gps);
    }, () => set("gps-subaddress", "현재 위치를 가져오지 못했습니다. 지도 또는 좌표를 이용하세요."), {timeout: 10000});
  }
  byId("refresh-gps-btn").onclick = locate;
  recenter.onclick = () => {
    if (!gps) return locate();
    map?.setView([gps.lat, gps.lon], 15);
    choose(gps);
  };
  document.querySelectorAll("[data-tree-count]").forEach(button => {
    button.onclick = () => {
      tree = button.dataset.treeCount;
      document.querySelectorAll("[data-tree-count]").forEach(choice => {
        const active = choice === button;
        choice.setAttribute("aria-checked", active);
        choice.classList.toggle("bg-light-primary", active);
        choice.classList.toggle("text-light-on-primary", active);
        choice.classList.toggle("bg-light-surface-container-lowest", !active);
        choice.classList.toggle("text-light-on-surface", !active);
      });
    };
  });

  const input = byId("photo-input");
  const grid = byId("photo-grid");
  const add = input.parentElement;
  const preview = grid.querySelector("[data-photo-slot]").cloneNode(true);
  const empty = grid.lastElementChild.cloneNode(true);
  function renderPhotos() {
    grid.replaceChildren();
    photos.forEach(({url}, index) => {
      const slot = preview.cloneNode(true);
      slot.querySelector("img").src = url;
      slot.querySelector("button").setAttribute("aria-label", "첨부 사진 " + (index + 1) + " 삭제");
      slot.querySelector("button").onclick = () => {
        URL.revokeObjectURL(photos[index].url);
        photos.splice(index, 1);
        renderPhotos();
      };
      grid.append(slot);
    });
    if (photos.length < 3) grid.append(add);
    for (let index = grid.children.length; index < 3; index++) {
      const placeholder = empty.cloneNode(true);
      placeholder.lastElementChild.textContent = "선택 " + (index + 1);
      grid.append(placeholder);
    }
    set("photo-count-badge", photos.length + " / 3장");
  }
  input.onchange = () => {
    const files = Array.from(input.files);
    const valid = files.filter(file => file.type.startsWith("image/") && file.size <= 3 * 1024 * 1024);
    const accepted = valid.slice(0, 3 - photos.length);
    photos.push(...accepted.map(file => ({file, url: URL.createObjectURL(file)})));
    set("photo-status", files.length !== accepted.length ? "사진은 최대 3장, 각 3MB까지 첨부할 수 있습니다." : "");
    byId("photo-status").classList.toggle("hidden", files.length === accepted.length);
    input.value = "";
    renderPhotos();
  };
  renderPhotos();
  const message = document.createElement("p");
  message.setAttribute("role", "status");
  message.className = "font-label text-label-sm text-light-secondary";
  byId("reporter-phone").closest("article").after(message);
  function encode(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }
  submit.onclick = async () => {
    const symptoms = [...document.querySelectorAll('input[name="symptom"]:checked')].map(input => Number(input.value));
    if (!symptoms.length) return;
    if (!selected) {
      set("gps-subaddress", "먼저 신고 위치를 지정해 주세요.");
      byId("location-heading").scrollIntoView({behavior: "smooth"});
      return;
    }
    submit.disabled = true;
    message.textContent = "";
    try {
      const response = await fetch("/api/report", {
        method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({...selected, token, symptoms, count: tree,
          photos: await Promise.all(photos.map(({file}) => encode(file))),
          memo: byId("location-memo").value, notes: byId("field-notes").value, phone: byId("reporter-phone").value})
      });
      const report = await response.json();
      if (!response.ok) throw Error(report.error);
      const modal = byId("confirm-modal");
      modal.querySelector("p").textContent = "접수번호 " + report.number;
      modal.querySelectorAll("p")[1].textContent = "GPS 좌표와 선택한 증상 " + symptoms.length + "개의 신고가 저장되었습니다.";
      const button = byId("reset-report-btn");
      button.lastElementChild.textContent = "신고 처리 현황 보기";
      button.onclick = () => { location.href = "/status?id=" + encodeURIComponent(report.id); };
      modal.classList.remove("hidden");
      button.focus();
    } catch (error) {
      message.textContent = error.message || "신고를 저장하지 못했습니다.";
      submit.disabled = !document.querySelector('input[name="symptom"]:checked');
    }
  };
  const nav = document.createElement("div");
  nav.className = "flex gap-4 text-label-sm font-label text-light-primary";
  nav.innerHTML = '<a href="/qr">현장 신고 QR</a><a href="/admin">담당자</a>';
  document.querySelector("main").prepend(nav);
}

function statusPage() {
  const id = new URLSearchParams(location.search).get("id") || "";
  const query = "?id=" + encodeURIComponent(id);
  const main = document.querySelector("main");
  const summary = byId("summary-heading").parentElement;
  const list = summary.querySelector("ul");
  const template = list.firstElementChild.cloneNode(true);
  const stages = ["신고 접수 완료", "담당 직원 배정 및 출동", "현장 확인 및 정밀 진단", "방제 조치 완료 및 알림"];
  const names = ["솔잎이 붉게 변해 처짐", "아래 잎부터 급격히 고사", "마른 잎이 가지에 붙어있음", "껍질에 송진이 나오지 않음", "줄기에 둥근 벌레 구멍"];
  const number = document.querySelector("header [data-design-text-token='mono-sm']");
  const statusButton = byId("simulate-status-btn");
  const notice = document.createElement("p");
  notice.setAttribute("role", "status");
  main.before(notice);
  main.hidden = true;
  number.textContent = "";
  async function refresh() {
    try {
      const response = await fetch("/api/report" + query);
      const data = await response.json();
      if (!response.ok) throw Error(data.error);
      number.textContent = data.number;
      byId("dispatch-badge").nextElementSibling.textContent = data.created.slice(0, 16).replace("T", " ");
      set("dispatch-badge-text", stages[data.stage - 1]);
      set("dispatch-desc", data.result || "접수된 신고의 처리 상황을 확인할 수 있습니다.");
      byId("ranger-eta").previousElementSibling.textContent = data.department || "관할 부서 배정 대기";
      set("ranger-eta", [data.assignee, data.dispatch].filter(Boolean).join(" · ") || "등록된 담당자 정보가 없습니다.");
      set("step-progress-text", data.stage + " / 4단계");
      const first = byId("step2-title").parentElement.parentElement.parentElement.previousElementSibling;
      if (first) {
        const labels = first.querySelectorAll("[data-design-text-token]");
        labels[1].textContent = data.created.slice(11, 16) + " 완료";
        labels[2].textContent = "신고 위치와 선택한 증상 " + data.symptoms.length + "개를 등록했습니다.";
      }
      for (let step = 2; step <= 4; step++) {
        const label = byId("step" + step + "-status");
        label.className = "font-label text-label-sm " + (step < data.stage || data.stage === 4 ? "text-light-primary" : step === data.stage ? "text-on-warning-container bg-warning-container px-2 py-0.5 rounded" : "text-light-outline");
        label.textContent = step < data.stage || data.stage === 4 ? "완료" : step === data.stage ? "진행 중" : "대기";
        const dot = byId("step" + step + "-dot");
        dot.classList.remove("bg-warning-container", "text-on-warning-container", "border-warning");
        if (step === data.stage && data.stage < 4) dot.classList.add("bg-warning-container", "text-on-warning-container", "border-warning");
      }
      set("step2-desc", data.stage >= 2 ? "담당자 배정과 출동 정보를 확인할 수 있습니다." : "담당자 배정을 기다리고 있습니다.");
      const image = summary.querySelector("img");
      if (data.photos) image.src = "/api/photo" + query;
      image.hidden = !data.photos;
      const labels = summary.querySelectorAll("article div.flex-1 > span");
      labels[0].textContent = data.address || "신고 위치";
      labels[1].textContent = coordinates(data);
      labels[2].textContent = "피해 의심 나무: " + data.count + " · 현장 사진 " + data.photos + "장";
      list.previousElementSibling.textContent = "선택한 의심 증상 (" + data.symptoms.length + " / 5개)";
      list.replaceChildren(...data.symptoms.map(symptom => {
        const item = template.cloneNode(true);
        item.lastElementChild.textContent = symptom + ". " + names[symptom - 1];
        return item;
      }));
      main.hidden = false;
      notice.textContent = "";
    } catch (error) { notice.textContent = error.message || "처리 현황을 불러오지 못했습니다."; }
  }
  statusButton.onclick = refresh;
  refresh();
}

if (location.pathname === "/qr") {
  const placeholder = document.querySelector('svg[role="img"]');
  const picture = document.createElement("img");
  const url = new URL("/", location.origin).href;
  picture.src = "/qr.png?url=" + encodeURIComponent(url);
  picture.alt = "소나무 지킴이 신고 바로가기 QR";
  picture.width = 196;
  picture.height = 196;
  placeholder.replaceWith(picture);
  document.querySelector(".font-mono").textContent = url;
} else if (byId("submit-report-btn")) {
  reportPage();
} else if (byId("simulate-status-btn")) {
  statusPage();
}
