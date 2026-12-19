"use strict";

const profiles = window.agendaProfiles ?? {};
const personalAgendaId = "mon-agenda";

const ui = Object.fromEntries(
  ["previous", "month", "next", "calendar", "today", "agenda-type", "category",
    "subcategory", "search", "period", "count", "events", "agenda-total", "period-header", "view-day", "view-month",
    "previous-page", "next-page", "show-dismissed", "choice-status", "suggestions", "suggestion-cards",
    "agenda-mode", "nav-calendar", "nav-search", "nav-favorites", "filter-nearby", "local-filter", "calendar-panel", "search-panel",
    "agenda-details"]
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
let agenda, events, defaultMonth, categories, searchText, dayOrder, dayTones, state;
let showDismissed = false, favoritesOnly = false, filterByLocation = false, searchOpen = false;
const generalEvents = window.agendaEvents ?? [];
const catalog = typeof eventKey === "function"
  ? [...new Map([...Object.values(profiles).flatMap(profile => profile.events), ...generalEvents]
    .map(event => [eventKey(event), event])).values()] : generalEvents;
// Compte le premier et le dernier jour dans les deux semaines.
const longEventSpan = 13 * 24 * 60 * 60 * 1000;
const exhibitionDates = new Map();
for (const event of catalog) {
  const link = openAgendaExhibitionLink(event);
  if (!link) continue;
  const end = event.date_fin || event.date;
  const dates = exhibitionDates.get(link);
  if (!dates) {
    exhibitionDates.set(link, {first: event.date, last: end});
  } else {
    if (event.date < dates.first) dates.first = event.date;
    if (end > dates.last) dates.last = end;
  }
}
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
  events = (isPersonal ? catalog : profiles[agenda]?.events ?? generalEvents)
    .filter(event => (event.date_fin || event.date) >= today).sort((a, b) =>
    a.date.localeCompare(b.date) || (a.heure || "99:99").localeCompare(b.heure || "99:99") ||
    a.nom.localeCompare(b.nom, "fr"));
  dayOrder = new Map();
  dayTones = new Map();
  for (const event of events) {
    const date = asDate(event.date < today ? today : event.date);
    for (let day = dateKey(date); day <= (event.date_fin || event.date); day = dateKey(date)) {
      dayOrder.set(day, (dayOrder.get(day) ?? 0) + 1);
      if (!dayTones.has(day)) dayTones.set(day, event.categorie);
      date.setDate(date.getDate() + 1);
    }
  }
  const months = [...new Set([...dayOrder.keys()].map(day => day.slice(0, 7)))].sort();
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
  selectAgenda(params.get("agenda") ?? (personal?.exists ? personalAgendaId : ""));
  const orderedDays = !location.hash && !dayOrder.has(today) ? [...dayOrder.keys()].sort() : [];
  const initialDay = location.hash ? "" : orderedDays.find(day => day >= today) ?? orderedDays.at(-1) ?? today;
  const month = params.get("mois") ?? initialDay.slice(0, 7);
  const day = params.get("jour") ?? initialDay;
  const category = params.get("categorie") ?? "";
  return {
    month: /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month >= currentMonth ? month : defaultMonth,
    day: /^\d{4}-\d{2}-(0[1-9]|[12]\d|3[01])$/.test(day) &&
      day >= today && day.startsWith(`${month}-`) && dateKey(asDate(day)) === day ? day : "",
    category: categories.includes(category) ? category : "",
    subcategory: params.get("sous-categorie") ?? "",
    query: params.get("q") ?? ""
  };
}

function update(changes, replace = false) {
  state = {...state, ...changes};
  ui["choice-status"].textContent = "";
  const params = new URLSearchParams({mois: state.month});
  if (personal?.exists) params.set("agenda", agenda);
  for (const [key, value] of Object.entries({
    agenda, jour: state.day, categorie: state.category, "sous-categorie": state.subcategory, q: state.query,
    favoris: favoritesOnly ? "1" : ""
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

function inSelectedAgenda(event, choice = personal?.choice(event)) {
  if (agenda !== personalAgendaId) return !choice?.dismissed;
  if (showDismissed) return choice.dismissed;
  if (choice.dismissed) return false;
  if (favoritesOnly) return choice.favorite;
  return choice.marked || choice.favorite || personal.matches(event);
}

function openAgendaExhibitionLink(event) {
  if (event.sous_categorie !== "Exposition") return;
  for (const link of event.liens ?? []) {
    const match = link.match(/^https:\/\/openagenda\.com\/[^/?#]+\/events\/[^/?#]+/);
    if (match) return match[0];
  }
}

function fitsGeographicFilter(event, origin) {
  if (!origin || event.retransmissions?.length) return true;
  if (eventDistance(origin, event.geolocalisation) <= personal.radius) return true;
  if (Date.parse(event.date_fin) - Date.parse(event.date) >= longEventSpan) return true;
  const dates = exhibitionDates.get(openAgendaExhibitionLink(event));
  return Boolean(dates && Date.parse(dates.last) - Date.parse(dates.first) >= longEventSpan);
}

function renderCalendar(localOrigin) {
  const monthDate = asDate(`${state.month}-01`);
  const dayCount = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0).getDate();
  const offset = (monthDate.getDay() + 6) % 7;
  let counts = dayOrder;
  let tones = dayTones;
  let visible = 0, total = 0;
  if (personal?.exists) {
    counts = new Map();
    tones = new Map();
    for (const event of events) {
      const start = event.date.slice(0, 7), end = (event.date_fin || event.date).slice(0, 7);
      if (start > state.month || end < state.month) continue;
      if (state.category && event.categorie !== state.category) continue;
      if (state.subcategory && event.sous_categorie !== state.subcategory) continue;
      if (!inSelectedAgenda(event)) continue;
      const inRadius = fitsGeographicFilter(event, localOrigin);
      if (localOrigin && (!state.day || (event.date <= state.day && (event.date_fin || event.date) >= state.day))) {
        total++;
        if (inRadius) visible++;
      }
      if (!inRadius) continue;
      const first = Math.max(start === state.month ? Number(event.date.slice(8)) : 1,
        state.month === currentMonth ? Number(today.slice(8)) : 1);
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
    if (key < today) {
      cells.push(node("span"));
      continue;
    }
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
      if (localOrigin) button.append(node("span", "day-count", numberFormat.format(count)));
    }
    cells.push(button);
  }
  ui.calendar.replaceChildren(...cells);
  return {visible, total};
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
  if (personal?.exists) {
    const distance = eventDistance(personal.location, event.geolocalisation);
    if (Number.isFinite(distance)) {
      card.append(node("p", "event-meta", `${numberFormat.format(Math.round(distance))} km à vol d’oiseau`));
    }
    const actions = node("div", "event-actions");
    actions.setAttribute("role", "group");
    actions.setAttribute("aria-label", `Actions pour ${event.nom}`);
    const choice = personal.choice(event);
    const action = (symbol, field, label, message) => {
      const button = node("button", field === "dismissed" && choice.dismissed ? "" : "event-icon-button", symbol);
      button.type = "button";
      button.title = label;
      button.setAttribute("aria-label", label);
      if (field !== "dismissed") button.setAttribute("aria-pressed", String(Boolean(choice[field])));
      button.addEventListener("click", () => {
        const saved = personal.setChoice(event, field, !choice[field]);
        render();
        ui["choice-status"].textContent = saved ? message : `${message} Choix conservé dans cet onglet.`;
        ui.period.focus({preventScroll: true});
      });
      actions.append(button);
      return button;
    };
    if (choice.dismissed) {
      action("Rétablir", "dismissed", "Rétablir l’événement", "Événement rétabli.");
    } else {
      const trash = action("", "dismissed", "Effacer l’événement",
        "Événement effacé de ton agenda. Tu peux le rétablir depuis « Événements effacés ».");
      trash.append(node("span", "trash-icon"));
      action("+", "marked", "Vote positif", choice.marked ? "Vote positif retiré." : "Vote positif enregistré.");
      action("−", "downvoted", "Vote négatif", choice.downvoted ? "Vote négatif retiré." : "Vote négatif enregistré.");
      action(choice.favorite ? "♥" : "♡", "favorite", "Coup de cœur",
        choice.favorite ? "Coup de cœur retiré." : "Coup de cœur ajouté.");
    }
    card.append(actions);
  }
  return card;
}

function render() {
  ui.month.textContent = monthFormat.format(asDate(`${state.month}-01`));
  replaceOptions(ui.category, categories.map(category => [category, category]), state.category, "Toutes les catégories");
  const subcategories = unique(events.filter(event => !state.category || event.categorie === state.category)
    .map(event => event.sous_categorie));
  if (!subcategories.includes(state.subcategory)) state.subcategory = "";
  replaceOptions(ui.subcategory, subcategories.map(value => [value, value]),
    state.subcategory, "Toutes les sous-catégories");
  if (ui.search.value !== state.query) ui.search.value = state.query;
  const query = fold(state.query);
  const searching = searchOpen || Boolean(state.query);
  const calendarView = !searching && !favoritesOnly;
  const showDetails = !calendarView || Boolean(state.day);
  ui["calendar-panel"].hidden = !calendarView;
  ui["search-panel"].hidden = !searching;
  ui["agenda-details"].hidden = !showDetails;
  const isPersonal = agenda === personalAgendaId;
  const origin = !favoritesOnly && !showDismissed ? personal?.location : null;
  const localOrigin = filterByLocation && (calendarView || isPersonal) ? origin : null;
  const {visible, total} = renderCalendar(localOrigin);
  ui["agenda-total"].textContent = calendarView && localOrigin
    ? `${origin.label} · ${numberFormat.format(personal.radius)} km · ${numberFormat.format(visible)} / ${countLabel(total)} ${state.day ? "ce jour" : "ce mois"}`
    : `${countLabel(events.length)} au programme`;
  ui["local-filter"].hidden = !origin;
  ui["filter-nearby"].checked = filterByLocation;
  ui["show-dismissed"].hidden = !isPersonal || !calendarView;
  ui["show-dismissed"].setAttribute("aria-pressed", String(showDismissed));
  ui["nav-search"].setAttribute("aria-pressed", String(searching));
  ui["nav-calendar"].setAttribute("aria-pressed", String(calendarView));
  ui["agenda-mode"].hidden = !isPersonal;
  ui["agenda-mode"].textContent = favoritesOnly ? "Coups de cœur" : showDismissed ? "Événements effacés" : "Mon agenda";
  ui["view-day"].setAttribute("aria-pressed", String(Boolean(state.day)));
  ui["view-month"].setAttribute("aria-pressed", String(!state.day));
  ui.previous.hidden = state.month === currentMonth;
  ui.events.replaceChildren();
  if (!showDetails) {
    ui.suggestions.hidden = true;
    ui["suggestion-cards"].replaceChildren();
    dayMap?.show("", new Map());
    return;
  }
  const firstDay = state.day || (state.month === currentMonth ? today : `${state.month}-01`);
  const lastDay = state.day || `${state.month}-31`;
  const groups = new Map();
  const suggestions = [];
  let count = 0;
  events.forEach((event, index) => {
    if (state.category && event.categorie !== state.category) return;
    if (state.subcategory && event.sous_categorie !== state.subcategory) return;
    if (query && !query.split(" ").every(part => searchText[index].includes(part))) return;
    if ((!query || isPersonal) && (event.date > lastDay || (event.date_fin || event.date) < firstDay)) return;
    if (!fitsGeographicFilter(event, localOrigin)) return;
    const choice = personal?.choice(event);
    if (!inSelectedAgenda(event, choice)) {
      if (isPersonal && calendarView && !showDismissed && !choice.dismissed) {
        const distance = eventDistance(personal.location, event.geolocalisation);
        suggestions.push({event, distance, downvoted: Boolean(choice.downvoted)});
      }
      return;
    }
    const day = (!query || isPersonal) && event.date < firstDay ? firstDay : (event.date < today ? today : event.date);
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day).push(event);
    count++;
  });
  ui.period.textContent = query ? "Résultats de recherche" : state.day ?
    dateFormat.format(asDate(state.day)) : monthFormat.format(asDate(`${state.month}-01`));
  ui.count.textContent = countLabel(count);
  ui.events.dataset.view = state.day ? "day" : "month";
  ui["previous-page"].hidden = state.day ? state.day === today : state.month === currentMonth;
  if (!count) {
    const message = favoritesOnly ? "Aucun coup de cœur pour cette période." :
      window.agendaEvents ? "Aucun événement pour cette sélection." : "Lancez ./run.sh pour générer les événements.";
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
  suggestions.sort((a, b) => Number(a.downvoted) - Number(b.downvoted) ||
    (a.distance === b.distance ? 0 : a.distance - b.distance));
  const picks = suggestions.slice(0, 3);
  ui.suggestions.hidden = !picks.length;
  ui["suggestion-cards"].replaceChildren(...picks.map(({event}) => {
    const card = renderEvent(event, true);
    if (state.day) dayCards.set(event, card);
    return card;
  }));
  dayMap?.show(calendarView ? state.day : "", dayCards, isPersonal ? origin : localOrigin, personal?.radius, Boolean(localOrigin));
}

function showMonth(month) {
  if (month < currentMonth) return;
  update({month, day: "", query: ""});
}

function showDay(day) {
  if (day < today) return;
  searchOpen = false;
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
  ui["period-header"].scrollIntoView({block: "start"});
}

for (const [button, step] of [[ui.previous, -1], [ui.next, 1]]) {
  button.addEventListener("click", () => {
    const date = asDate(`${state.month}-01`);
    date.setMonth(date.getMonth() + step);
    showMonth(dateKey(date).slice(0, 7));
  });
}
ui.today.addEventListener("click", () => showDay(today));
ui["view-month"].addEventListener("click", () => showMonth(state.month));
ui["view-day"].addEventListener("click", () => showDay(state.day || (state.month === currentMonth ? today :
  [...dayOrder.keys()].sort().find(day => day.startsWith(state.month)) || `${state.month}-01`)));
ui["previous-page"].addEventListener("click", () => turnPage(-1));
ui["next-page"].addEventListener("click", () => turnPage(1));
let swipeStart;
document.getElementById("events").addEventListener("touchstart", event => {
  swipeStart = event.touches.length === 1 ? event.touches[0] : null;
}, {passive: true});
document.getElementById("events").addEventListener("touchend", event => {
  if (!swipeStart) return;
  const {clientX, clientY} = event.changedTouches[0];
  const dx = clientX - swipeStart.clientX, dy = clientY - swipeStart.clientY;
  swipeStart = null;
  if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) turnPage(dx < 0 ? 1 : -1);
}, {passive: true});
ui.calendar.addEventListener("click", event => {
  const day = event.target.closest("button")?.dataset.day;
  if (!day || day < today) return;
  showDay(day);
  ui.period.focus({preventScroll: true});
  ui["period-header"].scrollIntoView({block: "start"});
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
  favoritesOnly = showDismissed = searchOpen = false;
  selectAgenda(ui["agenda-type"].value);
  update({month: defaultMonth, day: "", category: "", subcategory: "", query: ""});
});
ui["filter-nearby"].addEventListener("change", () => {
  filterByLocation = ui["filter-nearby"].checked;
  render();
});
ui["show-dismissed"].addEventListener("click", () => {
  favoritesOnly = false;
  showDismissed = !showDismissed;
  update({});
});
ui.subcategory.addEventListener("change", () => update({subcategory: ui.subcategory.value}));
ui.search.addEventListener("input", () => update({query: ui.search.value}, true));

function restore() {
  if (document.getElementById("agenda-app").hidden) return;
  searchOpen = false;
  state = readState();
  favoritesOnly = agenda === personalAgendaId && new URLSearchParams(location.hash.slice(1)).get("favoris") === "1";
  if (favoritesOnly) showDismissed = false;
  render();
}
window.addEventListener("popstate", restore);
window.addEventListener("hashchange", restore);

const app = document.getElementById("agenda-app");
const loginScreen = document.getElementById("login-screen");

function showSession(active) {
  app.hidden = !active;
  loginScreen.hidden = active;
  if (active) {
    renderAgendaOptions();
    restore();
    if (!ui["search-panel"].hidden) ui.search.focus();
    else if (!ui["calendar-panel"].hidden) ui.month.focus();
    else ui.period.focus();
  } else {
    showDismissed = favoritesOnly = filterByLocation = searchOpen = false;
  }
}

ui["nav-calendar"].addEventListener("click", () => {
  if (agenda !== personalAgendaId || favoritesOnly || showDismissed || searchOpen || state.query) {
    favoritesOnly = showDismissed = searchOpen = false;
    selectAgenda(personalAgendaId);
    update({category: "", subcategory: "", query: ""});
  }
  ui.month.focus();
});
ui["nav-favorites"].addEventListener("click", () => {
  favoritesOnly = true;
  showDismissed = searchOpen = false;
  selectAgenda(personalAgendaId);
  update({day: "", category: "", subcategory: "", query: ""});
  ui["period-header"].scrollIntoView({block: "start"});
});
ui["nav-search"].addEventListener("click", () => {
  favoritesOnly = showDismissed = false;
  searchOpen = true;
  update({day: ""});
  ui.search.focus();
});
showSession(false);
if (personal) initDemoLogin(personal, active => {
  if (!active) history.replaceState(null, "", location.pathname + location.search);
  showSession(active);
});
