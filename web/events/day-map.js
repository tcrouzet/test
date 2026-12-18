"use strict";

function createDayMap() {
  const panel = document.getElementById("day-map");
  const heading = document.getElementById("day-map-title");
  const status = document.getElementById("day-map-count");
  const showButton = document.getElementById("show-day-map");
  const content = document.getElementById("map-content");
  const viewport = document.getElementById("map-viewport");
  const canvas = document.getElementById("map-canvas");
  const markers = document.getElementById("map-markers");
  const originMarker = document.getElementById("map-origin");
  const localButton = document.getElementById("map-local");
  const selection = document.getElementById("map-selection");
  const context = canvas.getContext("2d");
  const style = getComputedStyle(panel);
  const colors = {land: style.getPropertyValue("--paper"), boundary: style.getPropertyValue("--muted")};
  const world = window.agendaWorld ?? [];
  let points = [], longitude = 0, latitude = 0, zoom = 1, pointer, origin, radius;

  const worldScale = () => Math.min(viewport.clientWidth / 360, viewport.clientHeight / 180);

  function draw() {
    const width = viewport.clientWidth, height = viewport.clientHeight;
    if (!width || !height || (!points.length && !origin)) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const scale = worldScale() * zoom;
    const x = value => width / 2 + (value - longitude) * scale;
    const wrapX = value => width / 2 + (((value - longitude + 540) % 360) - 180) * scale;
    const y = value => height / 2 - (value - latitude) * scale;
    if (context) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.beginPath();
      const offsets = [0];
      if (x(-180) > 0) offsets.push(-360);
      if (x(180) < width) offsets.push(360);
      for (const offset of offsets) {
        for (const ring of world) {
          context.moveTo(x(ring[0][0] + offset), y(ring[0][1]));
          for (const [lon, lat] of ring.slice(1)) context.lineTo(x(lon + offset), y(lat));
          context.closePath();
        }
      }
      context.fillStyle = colors.land;
      context.fill("evenodd");
      context.strokeStyle = colors.boundary;
      context.lineWidth = 0.6;
      context.stroke();
    }

    originMarker.hidden = !origin;
    if (origin) {
      originMarker.style.left = `${wrapX(origin.longitude)}px`;
      originMarker.style.top = `${y(origin.latitude)}px`;
      originMarker.setAttribute("aria-label", `Position de référence · ${origin.label}`);
    }
    const groups = [];
    for (const point of points) {
      const left = wrapX(point.longitude), top = y(point.latitude);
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

  function zoomBy(factor) {
    zoom = Math.max(1, Math.min(16384, zoom * factor));
    draw();
  }

  function move(dx, dy) {
    longitude = ((longitude + dx / (worldScale() * zoom) + 540) % 360) - 180;
    latitude = Math.max(-90, Math.min(90, latitude + dy / (worldScale() * zoom)));
    draw();
  }

  function centerOnHome() {
    longitude = origin.longitude;
    latitude = origin.latitude;
    const latitudeSpan = Math.min(180, 2 * radius / 111.2);
    const longitudeSpan = Math.min(360, latitudeSpan / Math.max(0.001, Math.cos(latitude * Math.PI / 180)));
    zoom = 1;
    zoomBy(Math.min((viewport.clientWidth - 64) / longitudeSpan,
      (viewport.clientHeight - 64) / latitudeSpan) / worldScale());
  }

  function show(day, cards, location, distance) {
    panel.hidden = showButton.hidden = !day;
    selection.replaceChildren();
    markers.replaceChildren();
    points = [];
    origin = Number.isFinite(location?.latitude) && Number.isFinite(location?.longitude) && distance > 0 ? location : null;
    radius = distance;
    originMarker.hidden = !day || !origin;
    localButton.hidden = !origin;
    if (!day) return;
    for (const [event, card] of cards) {
      const geo = event.geolocalisation;
      if (geo && Number.isFinite(geo.latitude) && Math.abs(geo.latitude) <= 90 &&
          Number.isFinite(geo.longitude) && Math.abs(geo.longitude) <= 180) {
        points.push({event, card, latitude: geo.latitude, longitude: geo.longitude});
      }
    }
    content.hidden = !points.length && !origin;
    const summary = points.length
      ? `${countLabel(points.length)} sur la carte · ${countLabel(cards.size)} ce jour`
      : "Aucun événement géolocalisé pour cette journée.";
    status.textContent = origin ? `${origin.label} · ${numberFormat.format(radius)} km · ${summary}` : summary;
    if (origin) {
      centerOnHome();
      return;
    }
    if (!points.length) return;
    const longitudes = points.map(point => point.longitude), latitudes = points.map(point => point.latitude);
    const west = Math.min(...longitudes), east = Math.max(...longitudes);
    const south = Math.min(...latitudes), north = Math.max(...latitudes);
    longitude = (west + east) / 2;
    latitude = (south + north) / 2;
    zoom = 1;
    zoomBy(Math.min((viewport.clientWidth - 64) / Math.max(2, east - west),
      (viewport.clientHeight - 64) / Math.max(2, north - south)) / worldScale());
  }

  document.getElementById("map-zoom-out").addEventListener("click", () => zoomBy(0.5));
  document.getElementById("map-zoom-in").addEventListener("click", () => zoomBy(2));
  localButton.addEventListener("click", centerOnHome);
  document.getElementById("map-world").addEventListener("click", () => {
    longitude = latitude = 0;
    zoom = 1;
    draw();
  });
  showButton.addEventListener("click", () => {
    heading.focus({preventScroll: true});
    panel.scrollIntoView({block: "start"});
  });
  viewport.addEventListener("keydown", event => {
    const directions = {ArrowLeft: [-40, 0], ArrowRight: [40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40]};
    if (!Object.hasOwn(directions, event.key)) return;
    event.preventDefault();
    move(...directions[event.key]);
  });
  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !event.isPrimary) return;
    pointer = event;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", event => {
    if (pointer?.pointerId !== event.pointerId) return;
    move(pointer.clientX - event.clientX, event.clientY - pointer.clientY);
    pointer = event;
  });
  canvas.addEventListener("lostpointercapture", () => { pointer = null; });
  new ResizeObserver(draw).observe(viewport);
  return {show};
}
