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
  let preferences, saveToAccount, submitEnrollment, checkboxes = [], draftLocation, cities, saveError = false;
  let dialogVersion = 0;
  let themes = new Set();

  function activate(value, save) {
    preferences = value;
    saveToAccount = save;
    themes = new Set(value?.themes);
  }

  function persist(value) {
    preferences = value;
    themes = new Set(value.themes);
    saveError = false;
    try {
      saveToAccount(value);
    } catch {
      saveError = true;
    }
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

  function open(enroll = null) {
    dialogVersion++;
    locate.disabled = false;
    submitEnrollment = enroll;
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

  edit.addEventListener("click", () => open());
  get("close-profile").addEventListener("click", () => dialog.close());
  locate.addEventListener("click", () => {
    const geolocation = window.navigator?.geolocation;
    if (!geolocation) {
      note.textContent = "Ton navigateur ne fournit pas ta position. Tu peux choisir une ville.";
      return;
    }
    locate.disabled = true;
    note.textContent = "Recherche de ta position…";
    const requestVersion = dialogVersion;
    geolocation.getCurrentPosition(({coords}) => {
      if (!dialog.open || requestVersion !== dialogVersion) return;
      locate.disabled = false;
      draftLocation = {
        label: "Ma position", latitude: Math.round(coords.latitude * 100) / 100,
        longitude: Math.round(coords.longitude * 100) / 100,
      };
      city.value = draftLocation.label;
      note.textContent = "";
    }, () => {
      if (!dialog.open || requestVersion !== dialogVersion) return;
      locate.disabled = false;
      note.textContent = "Position indisponible. Choisis une ville dans la liste.";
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
    if (!location) {
      note.textContent = "Sélectionne une ville dans la liste ou utilise ta position.";
      city.focus();
      return;
    }
    const kilometers = Number(radius.value);
    if (!Number.isInteger(kilometers) || kilometers < 1 || kilometers > 20000) {
      note.textContent = "Indique un rayon entre 1 et 20 000 km.";
      radius.focus();
      return;
    }
    const value = {themes: selected, location, radius: kilometers, choices: preferences?.choices ?? {}};
    if (submitEnrollment) {
      try {
        submitEnrollment(value);
      } catch (error) {
        note.textContent = error.message;
      }
      return;
    }
    persist(value);
    dialog.close();
    onSave(saveError);
  });

  return {
    get exists() { return Boolean(preferences); },
    get location() { return preferences?.location; },
    get radius() { return preferences?.radius; },
    activate,
    enroll: open,
    close() { if (dialog.open) dialog.close(); },
    matches(event) {
      return themes.has(preferenceKey(event.categorie)) || themes.has(preferenceKey(event.categorie, topicName(event)));
    },
    choice(event) { return preferences?.choices?.[eventKey(event)] ?? {}; },
    setChoice(event, field, value) {
      const choices = {...preferences.choices};
      const key = eventKey(event);
      const choice = {...choices[key]};
      if (value) choice[field] = true;
      else delete choice[field];
      if (Object.keys(choice).length) choices[key] = choice;
      else delete choices[key];
      persist({...preferences, choices});
      return !saveError;
    },
  };
}

async function demoCodeVerifier(code, salt) {
  const key = await window.crypto.subtle.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, ["deriveBits"]);
  const bits = await window.crypto.subtle.deriveBits({
    name: "PBKDF2", salt: new Uint8Array(salt), hash: "SHA-256", iterations: 600000,
  }, key, 256);
  return Array.from(new Uint8Array(bits), byte => byte.toString(16).padStart(2, "0")).join("");
}

function initDemoLogin(personal, onSession) {
  const get = id => document.getElementById(id);
  const form = get("login-form"), name = get("login-name"), code = get("login-code");
  const login = get("login-sign-in"), create = get("login-create"), error = get("login-error");
  const accountKey = id => `agenda.account.${id}`;
  const sessionKey = "agenda.session";
  const load = id => JSON.parse(window.localStorage.getItem(accountKey(id)));
  const save = (id, account) => window.localStorage.setItem(accountKey(id), JSON.stringify(account));

  function connect(id, account) {
    personal.activate(account.preferences, preferences => save(id, {...account, preferences}));
    try { window.sessionStorage.setItem(sessionKey, id); } catch {}
    name.value = id;
    onSession(true);
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const id = name.value.trim().normalize("NFC").toLocaleLowerCase("fr");
    const pin = code.value;
    error.textContent = "";
    if (id.length < 2 || id.length > 32 || !/^\d{4,8}$/.test(pin)) {
      error.textContent = "Saisis un pseudo et un code de 4 à 8 chiffres.";
      return;
    }
    code.value = "";
    login.disabled = create.disabled = true;
    try {
      const account = load(id);
      if (event.submitter === create) {
        if (account) {
          error.textContent = "Ce pseudo existe déjà dans ce navigateur.";
          return;
        }
        const salt = Array.from(window.crypto.getRandomValues(new Uint8Array(16)));
        const verifier = await demoCodeVerifier(pin, salt);
        personal.enroll(preferences => {
          if (load(id)) throw new Error("Ce pseudo existe déjà dans ce navigateur.");
          const newAccount = {salt, verifier, preferences};
          try { save(id, newAccount); } catch {
            throw new Error("Le navigateur a refusé l’enregistrement du profil.");
          }
          personal.close();
          connect(id, newAccount);
        });
      } else if (account && await demoCodeVerifier(pin, account.salt) === account.verifier) {
        connect(id, account);
      } else {
        error.textContent = "Pseudo ou code incorrect.";
      }
    } catch {
      error.textContent = "Connexion locale indisponible dans ce navigateur.";
    } finally {
      login.disabled = create.disabled = false;
    }
  });
  get("profile-logout").addEventListener("click", () => {
    try { window.sessionStorage.removeItem(sessionKey); } catch {}
    personal.activate(null);
    onSession(false);
    error.textContent = "";
    code.focus();
  });
  try {
    const id = window.sessionStorage.getItem(sessionKey);
    const account = id && load(id);
    if (account?.preferences) connect(id, account);
  } catch {}
}
