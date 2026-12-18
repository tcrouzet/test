"use strict";

const profiles = window.agendaProfiles ?? {};
const personalAgendaId = "mon-agenda";

const ui = Object.fromEntries(
  ["previous", "month", "next", "calendar", "today", "agenda-type", "category",
    "subcategory", "search", "period", "count", "events", "agenda-total", "period-header", "view-day", "view-month",
    "previous-page", "next-page", "show-dismissed", "nearby-only", "choice-status", "suggestions", "suggestion-cards"]
    .map(id => [id, document.getElementById(id)])
);
const monthFormat = new Intl.DateTimeFormat("fr-FR", {month: "long", year: "numeric"});
const dateFormat = new Intl.DateTimeFormat("fr-FR", {dateStyle: "full"});
const weekdayFormat = new Intl.DateTimeFormat("fr-FR", {weekday: "short"});
const compactMonth = new Intl.DateTimeFormat("fr-FR", {month: "short", year: "numeric"});
const numberFormat = new Intl.NumberFormat("fr-FR");
const pad = number => String(number).padStart(2, "0");
const dateKey = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const asDate = key => new Date(`${key}T12:00:00`);
const today = dateKey(new Date());
const currentMonth = today.slice(0, 7);
const unique = values => [...new Set(values)].sort((a, b) => a.localeCompare(b, "fr"));
const fold = text => text.toLocaleLowerCase("fr").normalize("NFD").replace(/\p{M}/gu, "")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
let agenda, events, months, defaultMonth, categories, searchText, dayOrder, dayTones, state;
let showDismissed = false, nearbyOnly = false;
const generalEvents = window.agendaEvents ?? [];
const catalog = typeof eventKey === "function"
  ? [...new Map([...Object.values(profiles).flatMap(profile => profile.events), ...generalEvents]
    .map(event => [eventKey(event), event])).values()] : generalEvents;
const personal = typeof createAgendaProfile === "function" ? createAgendaProfile(catalog, saveError => {
  renderAgendaOptions();
  selectAgenda(personalAgendaId);
  update({category: "", subcategory: "", query: ""});
  ui["choice-status"].textContent = saveError
    ? "Ton profil est disponible dans cet onglet. Le navigateur a refusé l’enregistrement." : "Ton profil est enregistré.";
}) : null;
const dayMap = typeof createDayMap === "function" && document.getElementById("day-map") ? createDayMap() : null;

function selectAgenda(id) {
  const isPersonal = id === personalAgendaId && personal?.exists;
  const next = (id === personalAgendaId ? isPersonal : Object.hasOwn(profiles, id)) ? id : "";
  if (next === agenda) return;
  agenda = next;
  events = [...(isPersonal ? catalog : profiles[agenda]?.events ?? generalEvents)].sort((a, b) =>
    a.date.localeCompare(b.date) || (a.heure || "99:99").localeCompare(b.heure || "99:99") ||
    a.nom.localeCompare(b.nom, "fr"));
  dayOrder = new Map();
  dayTones = new Map();
  for (const event of events) {
    dayOrder.set(event.date, (dayOrder.get(event.date) ?? 0) + 1);
    if (!dayTones.has(event.date)) dayTones.set(event.date, event.categorie);
    if (!event.date_fin) continue;
    const date = asDate(event.date);
    date.setDate(date.getDate() + 1);
    for (let day = dateKey(date); day <= event.date_fin; day = dateKey(date)) {
      dayOrder.set(day, (dayOrder.get(day) ?? 0) + 1);
      if (!dayTones.has(day)) dayTones.set(day, event.categorie);
      date.setDate(date.getDate() + 1);
    }
  }
  months = [...new Set([...dayOrder.keys()].map(day => day.slice(0, 7)))].sort();
  defaultMonth = months.find(month => month >= currentMonth) ?? months.at(-1) ?? currentMonth;
  categories = unique(events.map(event => event.categorie));
  searchText = events.map(event => fold([event.nom, event.categorie, event.sous_categorie, event.lieu].join(" ")));
  ui["agenda-type"].value = agenda;
  ui["agenda-total"].textContent = `${countLabel(events.length)} au programme`;
  ui["agenda-total"].hidden = !window.agendaEvents && !agenda;
}

function node(tag, className = "", text = "") {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = text;
  return element;
}

function readState() {
  const params = new URLSearchParams(location.hash.slice(1));
  selectAgenda(params.get("agenda") ?? "");
  const orderedDays = !location.hash && !dayOrder.has(today) ? [...dayOrder.keys()].sort() : [];
  const initialDay = location.hash ? "" : orderedDays.find(day => day >= today) ?? orderedDays.at(-1) ?? today;
  const month = params.get("mois") ?? initialDay.slice(0, 7);
  const day = params.get("jour") ?? initialDay;
  const category = params.get("categorie") ?? "";
  return {
    month: /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : defaultMonth,
    day: /^\d{4}-\d{2}-(0[1-9]|[12]\d|3[01])$/.test(day) &&
      day.startsWith(`${month}-`) && dateKey(asDate(day)) === day ? day : "",
    category: categories.includes(category) ? category : "",
    subcategory: params.get("sous-categorie") ?? "",
    query: params.get("q") ?? ""
  };
}

function update(changes, replace = false) {
  state = {...state, ...changes};
  ui["choice-status"].textContent = "";
  const params = new URLSearchParams({mois: state.month});
  for (const [key, value] of Object.entries({
    agenda, jour: state.day, categorie: state.category, "sous-categorie": state.subcategory, q: state.query
  })) {
    if (value) params.set(key, value);
  }
  history[replace ? "replaceState" : "pushState"](null, "", `#${params}`);
  render();
}

function replaceOptions(select, values, selected, title) {
  const options = title ? [new Option(title, "")] : [];
  select.replaceChildren(...options, ...values.map(([value, label]) => new Option(label, value)));
  select.value = selected;
}

function inPersonalAgenda(event) {
  const choice = personal.choice(event);
  const dismissed = choice === "dismissed" || choice === "dismissed-saved";
  if (showDismissed) return dismissed;
  return !dismissed && (choice === "saved" || personal.matches(event)) &&
    (!nearbyOnly || !personal.location || eventDistance(personal.location, event.geolocalisation) <= personal.radius);
}

function renderCalendar() {
  const monthDate = asDate(`${state.month}-01`);
  const dayCount = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0).getDate();
  const offset = (monthDate.getDay() + 6) % 7;
  let counts = dayOrder;
  let tones = dayTones;
  if (agenda === personalAgendaId) {
    counts = new Map();
    tones = new Map();
    for (const event of events) {
      const start = event.date.slice(0, 7), end = (event.date_fin || event.date).slice(0, 7);
      if (start > state.month || end < state.month || !inPersonalAgenda(event)) continue;
      const first = start === state.month ? Number(event.date.slice(8)) : 1;
      const last = end === state.month ? Number((event.date_fin || event.date).slice(8)) : dayCount;
      for (let day = first; day <= last; day++) {
        const key = `${state.month}-${pad(day)}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
        if (!tones.has(key)) tones.set(key, event.categorie);
      }
    }
  }
  const cells = Array.from({length: offset}, () => node("span"));
  for (let day = 1; day <= dayCount; day++) {
    const key = `${state.month}-${pad(day)}`;
    const count = counts.get(key) ?? 0;
    const button = node("button", "day", numberFormat.format(day));
    button.id = `day-${key}`;
    button.type = "button";
    button.dataset.day = key;
    button.setAttribute("aria-label", `${dateFormat.format(asDate(key))}, ${countLabel(count)}`);
    button.setAttribute("aria-pressed", String(key === state.day));
    if (key === today) button.setAttribute("aria-current", "date");
    if (count) {
      button.dataset.hasEvents = "";
      button.dataset.category = tones.get(key);
    }
    cells.push(button);
  }
  ui.calendar.replaceChildren(...cells);
}

function countLabel(count) {
  return `${numberFormat.format(count)} ${count > 1 ? "événements" : "événement"}`;
}

function externalLink(href, text = "") {
  const url = URL.canParse(href) ? new URL(href) : null;
  if (!url || !["http:", "https:"].includes(url.protocol)) return null;
  const anchor = node("a", "", text || url.hostname.replace(/^www\./, ""));
  anchor.href = url.href;
  anchor.title = url.href;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  return anchor;
}

function renderEvent(event, suggestion = false) {
  const card = node("article", "event-card");
  card.dataset.category = event.categorie;
  card.dataset.topic = event.sous_categorie;
  const label = node("span", "label", `${event.categorie} · ${event.sous_categorie}`);
  label.dataset.category = event.categorie;
  card.append(label, node("h4", "", event.nom));
  const meta = [event.heure, event.lieu].filter(Boolean).join(" · ");
  if (meta) card.append(node("p", "event-meta", meta));
  if (suggestion && !state.day) card.append(node("p", "event-meta", dateFormat.format(asDate(event.date))));
  if (event.date_fin && event.date_fin !== event.date) {
    const dates = dateFormat.formatRange(asDate(event.date), asDate(event.date_fin));
    card.append(node("p", "event-meta", dates));
  }
  const geo = event.geolocalisation;
  if (geo && Number.isFinite(geo.latitude) && Number.isFinite(geo.longitude)) {
    const zoom = geo.precision === "ville" ? 12 : 17;
    const map = externalLink(
      `https://www.openstreetmap.org/?mlat=${geo.latitude}&mlon=${geo.longitude}#map=${zoom}/${geo.latitude}/${geo.longitude}`,
      geo.precision === "ville" ? "Carte de la ville" : "Carte du lieu"
    );
    const place = node("p", "event-meta", geo.adresse ? `${geo.adresse} · ` : "");
    place.append(map);
    card.append(place);
  }
  for (const broadcast of event.retransmissions ?? []) {
    const title = [broadcast.type, broadcast.diffuseur, broadcast.territoire].filter(Boolean).join(" · ");
    const link = externalLink(broadcast.url, title);
    const line = node("p", "event-meta", link ? "" : title);
    if (link) line.append(link);
    const source = externalLink(broadcast.source, "Voir l’annonce");
    if (source && broadcast.source !== broadcast.url) line.append(" · ", source);
    card.append(line);
  }

  const details = node("details");
  const links = node("ul");
  for (const link of event.liens) {
    const anchor = externalLink(link);
    if (!anchor) continue;
    const item = node("li");
    item.append(anchor);
    links.append(item);
  }
  details.append(node("summary", "", links.children.length ? "Liens et sources" : "Sources"));
  if (links.children.length) details.append(links);
  const sources = node("ul");
  for (const source of event.source) sources.append(node("li", "", source));
  const geoSource = geo && externalLink(geo.source, "Source des coordonnées");
  if (geoSource) {
    const item = node("li");
    item.append(geoSource);
    sources.append(item);
  }
  details.append(sources);
  card.append(details);
  if (agenda === personalAgendaId) {
    const distance = eventDistance(personal.location, event.geolocalisation);
    if (Number.isFinite(distance)) {
      card.append(node("p", "event-meta", `${numberFormat.format(Math.round(distance))} km à vol d’oiseau`));
    }
    const actions = node("div", "event-actions");
    const choice = personal.choice(event);
    const action = (label, value, message) => {
      const button = node("button", "", label);
      button.type = "button";
      button.addEventListener("click", () => {
        const saved = personal.setChoice(event, value);
        render();
        ui["choice-status"].textContent = saved ? message : `${message} Choix conservé dans cet onglet.`;
        ui.period.focus({preventScroll: true});
      });
      actions.append(button);
    };
    if (choice === "dismissed" || choice === "dismissed-saved") {
      action("Rétablir", choice === "dismissed-saved" ? "saved" : "", "Événement rétabli.");
    }
    else {
      if (choice === "saved") actions.append(node("span", "saved-label", "À suivre"));
      else action("Garder", "saved", "Événement ajouté à ton agenda.");
      action("Écarter", choice === "saved" ? "dismissed-saved" : "dismissed",
        "Événement écarté. Tu peux le rétablir depuis « Événements écartés ».");
    }
    card.append(actions);
  }
  return card;
}

function render() {
  const monthOptions = unique([...months, currentMonth, state.month]).sort()
    .map(month => [month, monthFormat.format(asDate(`${month}-01`))]);
  replaceOptions(ui.month, monthOptions, state.month);
  replaceOptions(ui.category, categories.map(category => [category, category]), state.category, "Toutes les catégories");
  const subcategories = unique(events.filter(event => !state.category || event.categorie === state.category)
    .map(event => event.sous_categorie));
  if (!subcategories.includes(state.subcategory)) state.subcategory = "";
  replaceOptions(ui.subcategory, subcategories.map(value => [value, value]),
    state.subcategory, "Toutes les sous-catégories");
  if (ui.search.value !== state.query) ui.search.value = state.query;
  if (state.query) ui.search.hidden = false;
  renderCalendar();

  const query = fold(state.query);
  const isPersonal = agenda === personalAgendaId;
  ui["show-dismissed"].hidden = !isPersonal;
  ui["show-dismissed"].setAttribute("aria-pressed", String(showDismissed));
  ui["nearby-only"].hidden = !isPersonal || !personal.location;
  ui["nearby-only"].setAttribute("aria-pressed", String(nearbyOnly));
  const firstDay = state.day || `${state.month}-01`;
  const lastDay = state.day || `${state.month}-31`;
  const groups = new Map();
  const suggestions = [];
  let count = 0;
  events.forEach((event, index) => {
    if (state.category && event.categorie !== state.category) return;
    if (state.subcategory && event.sous_categorie !== state.subcategory) return;
    if (query && !query.split(" ").every(part => searchText[index].includes(part))) return;
    if ((!query || isPersonal) && (event.date > lastDay || (event.date_fin || event.date) < firstDay)) return;
    if (isPersonal && !inPersonalAgenda(event)) {
      const choice = personal.choice(event);
      const distance = eventDistance(personal.location, event.geolocalisation);
      if (!showDismissed && !choice && !personal.matches(event) && (!personal.location || distance <= personal.radius)) {
        suggestions.push({event, distance});
      }
      return;
    }
    const day = (!query || isPersonal) && event.date < firstDay ? firstDay : event.date;
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day).push(event);
    count++;
  });
  ui.period.textContent = query ? "Résultats de recherche" : state.day ?
    dateFormat.format(asDate(state.day)) : monthFormat.format(asDate(`${state.month}-01`));
  ui.count.textContent = countLabel(count);
  ui.events.dataset.view = state.day ? "day" : "month";
  ui["view-day"].setAttribute("aria-pressed", String(Boolean(state.day)));
  ui["view-month"].setAttribute("aria-pressed", String(!state.day));
  ui.events.replaceChildren();
  if (!count) {
    const message = window.agendaEvents ?
      "Aucun événement pour cette sélection." : "Lancez ./run.sh pour générer les événements.";
    ui.events.append(node("p", "empty", message));
  }

  const dayCards = new Map();
  for (const [day, list] of groups) {
    const date = asDate(day);
    const heading = node("h3", "day-heading");
    const time = node("time");
    time.dateTime = day;
    time.setAttribute("aria-label", dateFormat.format(date));
    time.append(node("span", "number", numberFormat.format(date.getDate())),
      node("span", "weekday", weekdayFormat.format(date)),
      node("span", "month-label", compactMonth.format(date)));
    heading.append(time);
    const cards = node("div", "day-cards");
    const monthlyPreview = !state.day && !query && list.length > 4;
    for (const event of monthlyPreview ? list.slice(0, 4) : list) {
      const card = renderEvent(event);
      cards.append(card);
      if (state.day && event.date <= state.day && (event.date_fin || event.date) >= state.day) {
        dayCards.set(event, card);
      }
    }
    if (monthlyPreview) {
      const button = node("button", "open-day", `Voir les ${numberFormat.format(list.length)} événements`);
      button.type = "button";
      button.addEventListener("click", () => {
        showDay(day);
        ui.period.focus();
      });
      cards.append(button);
    }
    const section = node("section", "day-group");
    section.append(heading, cards);
    ui.events.append(section);
  }
  dayMap?.show(state.day, dayCards);
  suggestions.sort((a, b) => (a.distance === b.distance ? 0 : a.distance - b.distance));
  const diverse = [];
  for (const item of suggestions) {
    if (!diverse.some(other => other.event.categorie === item.event.categorie)) diverse.push(item);
    if (diverse.length === 3) break;
  }
  const picks = [...new Set([...diverse, ...suggestions.slice(0, 3)])].slice(0, 3);
  ui.suggestions.hidden = !picks.length;
  ui["suggestion-cards"].replaceChildren(...picks.map(({event}) => renderEvent(event, true)));
}

function showMonth(month) {
  update({month, day: "", query: ""});
}

function showDay(day) {
  update({month: day.slice(0, 7), day, query: ""});
}

function turnPage(step) {
  const date = asDate(state.day || `${state.month}-01`);
  if (state.day) {
    date.setDate(date.getDate() + step);
    showDay(dateKey(date));
  } else {
    date.setMonth(date.getMonth() + step);
    showMonth(dateKey(date).slice(0, 7));
  }
}

for (const [button, step] of [[ui.previous, -1], [ui.next, 1]]) {
  button.addEventListener("click", () => {
    const date = asDate(`${state.month}-01`);
    date.setMonth(date.getMonth() + step);
    showMonth(dateKey(date).slice(0, 7));
  });
}
ui.month.addEventListener("change", () => showMonth(ui.month.value));
ui.today.addEventListener("click", () => showDay(today));
ui["view-month"].addEventListener("click", () => showMonth(state.month));
ui["view-day"].addEventListener("click", () => showDay(state.day || (state.month === currentMonth ? today :
  [...dayOrder.keys()].sort().find(day => day.startsWith(state.month)) || `${state.month}-01`)));
ui["previous-page"].addEventListener("click", () => turnPage(-1));
ui["next-page"].addEventListener("click", () => turnPage(1));
let swipeStart;
ui["period-header"].addEventListener("touchstart", event => {
  swipeStart = event.touches.length === 1 ? event.touches[0] : null;
}, {passive: true});
ui["period-header"].addEventListener("touchend", event => {
  if (!swipeStart) return;
  const {clientX, clientY} = event.changedTouches[0];
  const dx = clientX - swipeStart.clientX, dy = clientY - swipeStart.clientY;
  swipeStart = null;
  if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) turnPage(dx < 0 ? 1 : -1);
}, {passive: true});
ui.calendar.addEventListener("click", event => {
  const day = event.target.closest("button")?.dataset.day;
  if (!day) return;
  update({day: state.day === day ? "" : day, query: ""});
  document.getElementById(`day-${day}`).focus();
});
ui.category.addEventListener("change", () => update({category: ui.category.value, subcategory: ""}));
function renderAgendaOptions() {
  const options = Object.entries(profiles).filter(([id]) => id !== personalAgendaId)
    .map(([id, profile]) => [id, profile.titre]);
  if (personal?.exists) options.unshift([personalAgendaId, "Mon agenda"]);
  replaceOptions(ui["agenda-type"], options, agenda ?? "", "Tous les événements");
}
renderAgendaOptions();
ui["agenda-type"].addEventListener("change", () => {
  selectAgenda(ui["agenda-type"].value);
  update({month: defaultMonth, day: "", category: "", subcategory: "", query: ""});
});
ui["show-dismissed"].addEventListener("click", () => {
  showDismissed = !showDismissed;
  render();
});
ui["nearby-only"].addEventListener("click", () => {
  nearbyOnly = !nearbyOnly;
  showDismissed = false;
  render();
});
ui.subcategory.addEventListener("change", () => update({subcategory: ui.subcategory.value}));
ui.search.addEventListener("input", () => update({query: ui.search.value}, true));

function restore() {
  if (document.getElementById("agenda-app").hidden) return;
  state = readState();
  render();
}
window.addEventListener("popstate", restore);
window.addEventListener("hashchange", restore);

const app = document.getElementById("agenda-app");
const loginScreen = document.getElementById("login-screen");
const previewLogin = document.getElementById("preview-login");

function showPreview(active) {
  app.hidden = !active;
  loginScreen.hidden = active;
  if (active) restore();
}

previewLogin.addEventListener("click", () => {
  try { window.sessionStorage.setItem("agenda.preview", "active"); } catch {}
  showPreview(true);
  document.getElementById("month").focus();
});
document.getElementById("preview-logout").addEventListener("click", () => {
  try { window.sessionStorage.removeItem("agenda.preview"); } catch {}
  personal?.close();
  showPreview(false);
  previewLogin.focus();
});
document.getElementById("nav-calendar").addEventListener("click", () => {
  if (!state.query) ui.search.hidden = true;
  ui.month.focus();
});
document.getElementById("nav-search").addEventListener("click", () => {
  ui.search.hidden = false;
  ui.search.focus();
});
let previewActive = false;
try { previewActive = window.sessionStorage.getItem("agenda.preview") === "active"; } catch {}
showPreview(previewActive);
