"use strict";

function createDayMap() {
  const panel = document.getElementById("day-map");
  const heading = document.getElementById("day-map-title");
  const status = document.getElementById("day-map-count");
  const showButton = document.getElementById("show-day-map");
  const content = document.getElementById("map-content");
  const viewport = document.getElementById("map-viewport");
  const tileLayer = document.getElementById("map-tiles");
  const tileWarning = document.getElementById("map-tile-warning");
  const markers = document.getElementById("map-markers");
  const originMarker = document.getElementById("map-origin");
  const localButton = document.getElementById("map-local");
  const selection = document.getElementById("map-selection");
  const tileURL = "https://tile.openstreetmap.org";
  const tileSize = 256;
  const maximumZoom = 19;
  const pointers = new Map();
  let tiles = new Map();
  let points = [], center = {x: 0.5, y: 0.5}, zoom = 0, origin, radius;

  const worldSize = () => tileSize * 2 ** zoom;
  const wrap = (value, period = 1) => ((value % period) + period) % period;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  function project(longitude, latitude) {
    const radians = clamp(latitude, -85.05112878, 85.05112878) * Math.PI / 180;
    return {x: (longitude + 180) / 360, y: clamp((1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2, 0, 1)};
  }

  function showTileWarning() {
    tileWarning.hidden = ![...tiles.values()].some(tile => tile.hidden);
  }

  function drawTiles(width, height, size) {
    const level = Math.floor(zoom);
    const tileCount = 2 ** level;
    const side = size / tileCount;
    const left = center.x * size - width / 2;
    const top = center.y * size - height / 2;
    const visible = new Map();
    for (let row = Math.max(0, Math.floor(top / side)); row < Math.min(tileCount, Math.ceil((top + height) / side)); row++) {
      for (let col = Math.floor(left / side); col < Math.ceil((left + width) / side); col++) {
        const key = `${level}/${col}/${row}`;
        let tile = tiles.get(key);
        if (!tile) {
          tile = node("img");
          tile.alt = "";
          tile.loading = "lazy";
          tile.decoding = "async";
          tile.addEventListener("error", () => {
            tile.hidden = true;
            showTileWarning();
          });
          tile.src = `${tileURL}/${level}/${wrap(col, tileCount)}/${row}.png`;
        }
        tile.style.width = tile.style.height = `${side}px`;
        tile.style.left = `${col * side - left}px`;
        tile.style.top = `${row * side - top}px`;
        visible.set(key, tile);
      }
    }
    if (tiles.size !== visible.size || [...tiles.keys()].some(key => !visible.has(key))) {
      tileLayer.replaceChildren(...visible.values());
    }
    tiles = visible;
    showTileWarning();
  }

  function draw() {
    const width = viewport.clientWidth, height = viewport.clientHeight;
    if (!width || !height || (!points.length && !origin)) return;
    const size = worldSize();
    drawTiles(width, height, size);
    const screenX = x => width / 2 + (wrap(x - center.x + 0.5) - 0.5) * size;
    const screenY = y => height / 2 + (y - center.y) * size;
    originMarker.hidden = !origin;
    if (origin) {
      originMarker.style.left = `${screenX(origin.x)}px`;
      originMarker.style.top = `${screenY(origin.y)}px`;
      originMarker.setAttribute("aria-label", `Position de référence · ${origin.label}`);
    }
    const groups = [];
    for (const point of points) {
      const left = screenX(point.x), top = screenY(point.y);
      if (left < 0 || left > width || top < 0 || top > height) continue;
      const group = groups.find(entry => Math.abs(entry.left - left) < 44 && Math.abs(entry.top - top) < 44);
      if (group) group.entries.push(point);
      else groups.push({left, top, entries: [point]});
    }
    markers.replaceChildren(...groups.map(marker));
  }

  function marker({left, top, entries}) {
    const button = node("button", "map-marker");
    const label = entries.length === 1 ? entries[0].event.nom : `${countLabel(entries.length)} à proximité`;
    button.type = "button";
    button.style.left = `${left}px`;
    button.style.top = `${top}px`;
    button.title = label;
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-controls", "map-selection");
    button.setAttribute("aria-expanded", "false");
    button.append(node("span", "", entries.length === 1 ? "" : numberFormat.format(entries.length)));
    button.addEventListener("click", () => {
      const expanded = button.getAttribute("aria-expanded") === "true";
      markers.querySelector("[aria-expanded='true']")?.setAttribute("aria-expanded", "false");
      selection.replaceChildren();
      if (expanded) return;
      button.setAttribute("aria-expanded", "true");
      const list = node("div", "map-events");
      for (const {event, card} of entries) {
        const label = [event.heure, event.nom, event.lieu].filter(Boolean).join(" · ");
        const result = node("button", "map-event", label);
        result.type = "button";
        result.addEventListener("click", () => {
          card.tabIndex = -1;
          card.focus({preventScroll: true});
          card.scrollIntoView({block: "center"});
        });
        list.append(result);
      }
      selection.append(list);
      list.firstElementChild?.focus();
    });
    return button;
  }

  function navigate(dx, dy, level = zoom, anchorX = 0, anchorY = 0) {
    const previousSize = worldSize();
    zoom = clamp(level, 0, maximumZoom);
    const shift = 1 / previousSize - 1 / worldSize();
    center.x = wrap(center.x + dx / previousSize + anchorX * shift);
    center.y = clamp(center.y + dy / previousSize + anchorY * shift, 0, 1);
    draw();
  }

  function fitZoom(width, height) {
    const scale = Math.min(Math.max(1, viewport.clientWidth - 64) / width,
      Math.max(1, viewport.clientHeight - 64) / height);
    return clamp(Math.floor(Math.log2(scale / tileSize)), 0, 14);
  }

  function centerOnHome() {
    if (!origin) return;
    center = {x: origin.x, y: origin.y};
    const latitudeSpan = radius / 111.2;
    const longitudeSpan = latitudeSpan / Math.max(0.001, Math.cos(origin.latitude * Math.PI / 180));
    const north = project(0, origin.latitude + latitudeSpan).y;
    const south = project(0, origin.latitude - latitudeSpan).y;
    zoom = fitZoom(Math.min(1, longitudeSpan / 180), Math.min(1, 2 * Math.max(south - origin.y, origin.y - north)));
    draw();
  }

  function show(day, cards, location, distance, focusLocal) {
    panel.hidden = showButton.disabled = !day;
    selection.replaceChildren();
    markers.replaceChildren();
    points = [];
    origin = Number.isFinite(location?.latitude) && Number.isFinite(location?.longitude) && distance > 0
      ? {...location, ...project(location.longitude, location.latitude)} : null;
    radius = distance;
    originMarker.hidden = !day || !origin;
    localButton.hidden = !origin;
    if (!day) return;
    for (const [event, card] of cards) {
      const geo = event.geolocalisation;
      if (geo && Number.isFinite(geo.latitude) && Math.abs(geo.latitude) <= 90 &&
          Number.isFinite(geo.longitude) && Math.abs(geo.longitude) <= 180) {
        points.push({event, card, ...project(geo.longitude, geo.latitude)});
      }
    }
    content.hidden = !points.length && !origin;
    const summary = points.length
      ? `${countLabel(points.length)} sur la carte · ${countLabel(cards.size)} ce jour`
      : "Aucun événement géolocalisé pour cette journée.";
    status.textContent = origin && focusLocal ? `${origin.label} · ${numberFormat.format(radius)} km · ${summary}` : summary;
    if (origin && (focusLocal || !points.length)) {
      centerOnHome();
      return;
    }
    if (!points.length) return;
    const xs = points.map(point => point.x).sort((a, b) => a - b);
    const ys = points.map(point => point.y);
    let west = xs[0], east = xs.at(-1), gap = west + 1 - east;
    // Écarte le plus grand intervalle vide, y compris au niveau de l’antiméridien.
    for (let index = 1; index < xs.length; index++) {
      const span = xs[index] - xs[index - 1];
      if (span <= gap) continue;
      gap = span;
      west = xs[index];
      east = xs[index - 1] + 1;
    }
    const north = Math.min(...ys), south = Math.max(...ys);
    center = {x: wrap((west + east) / 2), y: (north + south) / 2};
    zoom = fitZoom(east - west, south - north);
    draw();
  }

  document.getElementById("map-zoom-out").addEventListener("click", () => navigate(0, 0, zoom - 1));
  document.getElementById("map-zoom-in").addEventListener("click", () => navigate(0, 0, zoom + 1));
  localButton.addEventListener("click", centerOnHome);
  document.getElementById("map-world").addEventListener("click", () => {
    center = {x: 0.5, y: 0.5};
    zoom = 0;
    draw();
  });
  showButton.addEventListener("click", () => {
    heading.focus({preventScroll: true});
    panel.scrollIntoView({block: "start"});
  });
  viewport.addEventListener("keydown", event => {
    const directions = {
      ArrowLeft: [-40, 0], ArrowRight: [40, 0], ArrowUp: [0, -40], ArrowDown: [0, 40],
      "+": [0, 0, zoom + 1], "-": [0, 0, zoom - 1],
    };
    if (!Object.hasOwn(directions, event.key)) return;
    event.preventDefault();
    navigate(...directions[event.key]);
  });
  viewport.addEventListener("wheel", event => {
    if (document.activeElement !== viewport || !event.deltaY) return;
    event.preventDefault();
    const rect = viewport.getBoundingClientRect();
    navigate(0, 0, zoom - Math.sign(event.deltaY),
      event.clientX - rect.left - viewport.clientWidth / 2, event.clientY - rect.top - viewport.clientHeight / 2);
  }, {passive: false});
  tileLayer.addEventListener("pointerdown", event => {
    if (event.button !== 0 || pointers.size >= 2) return;
    viewport.focus({preventScroll: true});
    pointers.set(event.pointerId, event);
    tileLayer.setPointerCapture(event.pointerId);
  });
  tileLayer.addEventListener("pointermove", event => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    pointers.set(event.pointerId, event);
    const other = [...pointers.values()].find(pointer => pointer.pointerId !== event.pointerId);
    const dx = previous.clientX - event.clientX, dy = previous.clientY - event.clientY;
    if (!other) {
      navigate(dx, dy);
      return;
    }
    const before = Math.hypot(previous.clientX - other.clientX, previous.clientY - other.clientY);
    const after = Math.hypot(event.clientX - other.clientX, event.clientY - other.clientY);
    const rect = viewport.getBoundingClientRect();
    navigate(dx / 2, dy / 2, zoom + Math.log2(Math.max(1, after) / Math.max(1, before)),
      (event.clientX + other.clientX - viewport.clientWidth) / 2 - rect.left,
      (event.clientY + other.clientY - viewport.clientHeight) / 2 - rect.top);
  });
  tileLayer.addEventListener("lostpointercapture", event => pointers.delete(event.pointerId));
  new ResizeObserver(draw).observe(viewport);
  return {show};
}
