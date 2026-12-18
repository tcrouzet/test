"use strict";

const preferenceKey = (category, topic = "") => JSON.stringify([category, topic]);
const topicName = event => /^(cyclisme|vélo)(\b|$)/i.test(event.sous_categorie) ? "Vélo" : event.sous_categorie;
const eventKey = event => JSON.stringify([event.date, event.heure || "", fold(event.nom), fold(event.lieu || "")]);

function eventDistance(origin, geo) {
  if (!Number.isFinite(origin?.latitude) || !Number.isFinite(origin?.longitude) ||
      !Number.isFinite(geo?.latitude) || !Number.isFinite(geo?.longitude)) return Infinity;
  const rad = degrees => degrees * Math.PI / 180;
  const a = Math.sin(rad(geo.latitude - origin.latitude) / 2) ** 2 +
    Math.cos(rad(origin.latitude)) * Math.cos(rad(geo.latitude)) *
    Math.sin(rad(geo.longitude - origin.longitude) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

function createAgendaProfile(catalog, onSave) {
  const get = id => document.getElementById(id);
  const dialog = get("profile-dialog"), form = get("profile-form"), edit = get("edit-profile");
  const note = get("profile-error"), city = get("profile-city"), radius = get("profile-radius");
  const locate = get("locate-profile");
  let preferences, checkboxes = [], draftLocation, cities, saveError = false;
  try {
    preferences = JSON.parse(window.localStorage.getItem("agenda.profile"));
  } catch {
    preferences = null;
  }
  if (!Array.isArray(preferences?.themes)) preferences = null;
  let themes = new Set(preferences?.themes);

  function persist(value) {
    preferences = value;
    themes = new Set(value.themes);
    saveError = false;
    try {
      window.localStorage.setItem("agenda.profile", JSON.stringify(value));
    } catch {
      saveError = true;
    }
    edit.setAttribute("aria-label", "Mon profil");
  }

  function checkbox(label, key) {
    const entry = node("label", "theme-choice");
    const input = node("input");
    input.type = "checkbox";
    input.value = key;
    input.checked = themes.has(key);
    entry.append(input, node("span", "", label));
    checkboxes.push(input);
    return entry;
  }

  function open() {
    if (!cities) {
      cities = new Map();
      for (const {lieu, geolocalisation: geo} of catalog) {
        if (!lieu || !Number.isFinite(geo?.latitude) || !Number.isFinite(geo?.longitude)) continue;
        const postal = geo.adresse?.match(/\b\d{5}\b/)?.[0];
        const label = postal ? `${lieu} · ${postal}` : lieu;
        if (!cities.has(label)) cities.set(label, {label, latitude: geo.latitude, longitude: geo.longitude});
      }
      get("profile-cities").replaceChildren(...unique(cities.keys()).map(label => new Option(label, label)));
    }
    checkboxes = [];
    const groups = node("div", "theme-groups");
    for (const category of unique(catalog.map(event => event.categorie))) {
      const group = node("fieldset", "theme-group");
      group.append(node("legend", "", category), checkbox("Tout le thème", preferenceKey(category)));
      const topics = node("div", "theme-topics");
      const items = catalog.filter(event => event.categorie === category).map(topicName);
      for (const topic of unique(items)) topics.append(checkbox(topic, preferenceKey(category, topic)));
      group.append(topics);
      groups.append(group);
    }
    get("profile-themes").replaceChildren(groups);
    draftLocation = preferences?.location ?? null;
    city.value = draftLocation?.label ?? "";
    radius.value = preferences?.radius ?? 50;
    note.textContent = "";
    dialog.showModal();
  }

  edit.setAttribute("aria-label", preferences ? "Mon profil" : "Créer mon profil");
  edit.addEventListener("click", open);
  get("close-profile").addEventListener("click", () => dialog.close());
  locate.addEventListener("click", () => {
    const geolocation = window.navigator?.geolocation;
    if (!geolocation) {
      note.textContent = "Ton navigateur ne fournit pas ta position. Tu peux choisir une ville.";
      return;
    }
    locate.disabled = true;
    note.textContent = "Recherche de ta position…";
    geolocation.getCurrentPosition(({coords}) => {
      locate.disabled = false;
      if (!dialog.open) return;
      draftLocation = {
        label: "Ma position", latitude: Math.round(coords.latitude * 100) / 100,
        longitude: Math.round(coords.longitude * 100) / 100,
      };
      city.value = draftLocation.label;
      note.textContent = "";
    }, () => {
      locate.disabled = false;
      if (dialog.open) note.textContent = "Position indisponible. Choisis une ville dans la liste.";
    }, {timeout: 10000});
  });

  form.addEventListener("submit", event => {
    event.preventDefault();
    const selected = checkboxes.filter(input => input.checked).map(input => input.value);
    if (!selected.length) {
      note.textContent = "Choisis au moins un thème ou sous-thème.";
      checkboxes[0]?.focus();
      return;
    }
    const address = city.value.trim();
    const location = address === draftLocation?.label ? draftLocation : cities.get(address);
    if (address && !location) {
      note.textContent = "Sélectionne une ville dans la liste ou utilise ta position.";
      city.focus();
      return;
    }
    persist({themes: selected, location: location ?? null, radius: Number(radius.value),
      choices: preferences?.choices ?? {}});
    dialog.close();
    onSave(saveError);
  });

  return {
    get exists() { return Boolean(preferences); },
    get location() { return preferences?.location; },
    get radius() { return preferences?.radius; },
    open,
    close() { if (dialog.open) dialog.close(); },
    matches(event) {
      return themes.has(preferenceKey(event.categorie)) || themes.has(preferenceKey(event.categorie, topicName(event)));
    },
    choice(event) { return preferences?.choices?.[eventKey(event)]; },
    setChoice(event, value) {
      const choices = {...preferences.choices};
      if (value) choices[eventKey(event)] = value;
      else delete choices[eventKey(event)];
      persist({...preferences, choices});
      return !saveError;
    },
  };
}
