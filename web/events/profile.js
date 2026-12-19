"use strict";

const preferenceKey = (category, topic = "") => JSON.stringify([category, topic]);
const interestCatalog = {
  Culture: {
    Peinture: /\b(peintures?|peintres?|impressionnisme|impressionnistes?|aquarelles?|toiles de maitres?)\b/,
    "Littérature et livres": /\b(livres?|litterature|lectures?|romans?|dedicaces?|litteraire|poesie|bd|bande dessinee)\b/,
    "Musique et concerts": /\b(concerts?|musiques?|recital|jazz|chorale|symphonique)\b/,
    "Théâtre et humour": /\b(theatre|humour|stand up|improvisation theatrale)\b/,
    "Danse et opéra": /\b(danse|ballet|opera|operette)\b/,
    Cinéma: /\b(cinema|cine debat|projection|cinematheque)\b/,
    "Photographie et arts visuels": /\b(photographie|sculpture|arts? visuels?|gravure|art contemporain)\b/,
    "Musées et expositions": /\b(musees?|expositions?|impressionnisme|vernissages?|galerie d art)\b/,
    "Histoire et patrimoine": /\b(histoire|patrimoine|archeologie|monument historique)\b/,
  },
  Sport: {
    Football: /\bfootball\b(?! americain)/,
    Tennis: /\btennis\b(?! de table)/,
    Vélo: /\b(velo|cyclisme|cyclistes?|vtt|cyclocross|cyclotourisme)\b/,
    Rugby: /\brugby\b/,
    "Basket et sports collectifs": /\b(basket(?: ball)?|volley(?: ball)?|handball|hockey|football americain)\b/,
    "Athlétisme et course": /\b(athletisme|course sur route|course en montagne|course a pied|cross country|trail|marche athletique|marathon)\b/,
    "Sports de raquette": /\b(tennis de table|squash|badminton|padel)\b/,
    "Natation et sports nautiques": /\b(natation|voile|aviron|canoe|kayak|surf|water polo)\b/,
    "Sports de combat": /\b(judo|boxe|karate|escrime|lutte|taekwondo|mma)\b/,
    "Sports d’hiver": /\b(ski|patinage|snowboard|biathlon)\b/,
    "Sports mécaniques": /\b(moto|sports? automobiles?|rallye automobile|formule 1)\b/,
  },
  Loisirs: {
    "Sorties en famille": /\b(en famille|jeune public|sortie familiale|spectacle enfants)\b/,
    "Jeux et jeux vidéo": /\b(jeux de societe|jeux video|ludotheque|echecs|esport|flechettes)\b/,
    "Nature et randonnée": /\b(randonnees?|balade nature|marche nordique|observation des oiseaux)\b/,
    "Ateliers créatifs et bricolage": /\b(atelier creatif|bricolage|diy|origami|creation manuelle|atelier de dessin)\b/,
    "Fêtes et festivals": /\b(festivals?|carnaval|fete de village|fete foraine|fete de quartier)\b/,
    "Voyages et découvertes": /\b(voyages?|tourisme|visites? guidees?|decouverte de la ville)\b/,
    "Brocantes et collections": /\b(brocantes?|vide greniers?|collectionneurs?|marche aux puces)\b/,
  },
  "Art de vivre": {
    "Gastronomie et cuisine": /\b(gastronomie|cuisine|patisserie|food festival|cours de cuisine)\b/,
    "Vin et dégustations": /\b(oenologie|degustations?|salon du vin|foire aux vins|vignerons?)\b/,
    "Marchés et terroir": /\b(marches? de producteurs|marche gourmand|terroir|produits locaux|marche artisanal)\b/,
    "Maison, décoration et design": /\b(decorations?|design|salon de l habitat|architecture interieure|mobilier)\b/,
    "Jardinage et plantes": /\b(jardinage|botanique|foire aux plantes|jardins? ouverts?|permaculture)\b/,
    "Mode et artisanat": /\b(mode|artisanat|artisans?|couture|ceramique|metiers d art)\b/,
    "Bien-être": /\b(bien etre|yoga|meditation|relaxation|sophrologie)\b/,
  },
  Société: {
    "Éducation et formation": /\b(education|formations?|ecoles?|universites?|orientation)\b/,
    "Santé et prévention": /\b(sante|prevention|don du sang|vaccination|depistage)\b/,
    "Solidarité et engagement": /\b(solidarite|benevolat|inclusion|engagement associatif|collecte solidaire)\b/,
    "Emploi et économie": /\b(emploi|recrutement|economie|salon professionnel|entrepreneuriat)\b/,
    "Justice et droits": /\b(justice|tribunal|droits humains|droits de l homme|libertes publiques)\b/,
    "Environnement et climat": /\b(environnement|climat|ecologie|biodiversite|transition ecologique)\b/,
  },
  Politique: {
    "Élections et campagnes": /\b(elections?|campagne electorale|visite de campagne|scrutin)\b/,
    "Débats et réunions publiques": /\b(debats? publics?|reunions? publiques?|reunions? politiques?|meeting politique)\b/,
    "Parlement et institutions": /\b(parlement(?:aires?)?|assemblee nationale|senat|reunion institutionnelle)\b/,
    "Europe et diplomatie": /\b(europeenne|sommet europeen|diplomatie|diplomatique|relations internationales)\b/,
    "Vie politique locale": /\b(conseil municipal|conseil communautaire|conseil regional|budget participatif)\b/,
  },
  "Sciences et technologies": {
    "Espace et astronomie": /\b(astronomie|espace et astronomie|planetarium|exploration spatiale)\b/,
    "Recherche et sciences": /\b(recherche scientifique|vulgarisation scientifique|fete de la science|sciences?)\b/,
    "Numérique et intelligence artificielle": /\b(numerique|intelligence artificielle|programmation informatique|robotique|hackathon)\b/,
    "Innovation et ingénierie": /\b(innovation|ingenierie|sciences de l ingenieur)\b/,
  },
};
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
  const locate = get("locate-profile"), saveProfile = get("save-profile");
  const credentials = get("profile-credentials"), name = get("profile-name"), code = get("profile-code");
  let preferences, saveToAccount, submitEnrollment, checkboxes = [], draftLocation, cities, cityNames, saveError = false;
  let dialogVersion = 0;
  let themes = new Set(), selectedCategories = new Set(), selectedTopics = [];

  function updateThemes(values = []) {
    themes = new Set();
    selectedCategories = new Set();
    selectedTopics = [];
    for (const key of Array.isArray(values) ? values : []) {
      let pair;
      try { pair = JSON.parse(key); } catch { continue; }
      if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[1] !== "string") continue;
      const [category, topic] = pair;
      if (!Object.hasOwn(interestCatalog, category) || fold(topic) === "a classer") continue;
      const topics = interestCatalog[category];
      if (!topic) {
        themes.add(key);
        selectedCategories.add(category);
        selectedTopics.push(...Object.values(topics));
        continue;
      }
      const current = Object.hasOwn(topics, topic) ? topic :
        Object.keys(topics).find(label => topics[label].test(fold(topic)));
      themes.add(current ? preferenceKey(category, current) : key);
      if (current) selectedTopics.push(topics[current]);
    }
  }

  function activate(value, save) {
    preferences = value;
    saveToAccount = save;
    updateThemes(value?.themes);
  }

  function persist(value) {
    preferences = value;
    updateThemes(value.themes);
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

  function open(enroll = null, suggestedName = "") {
    dialogVersion++;
    locate.disabled = false;
    saveProfile.disabled = false;
    saveProfile.textContent = enroll ? "Créer le profil" : "Enregistrer";
    submitEnrollment = enroll;
    credentials.hidden = !enroll;
    get("profile-logout").hidden = Boolean(enroll);
    name.value = suggestedName;
    code.value = "";
    if (!cities) {
      cities = new Map();
      cityNames = new Map();
      const samples = new Map();
      for (const {lieu, geolocalisation: geo} of catalog) {
        if (!lieu || !Number.isFinite(geo?.latitude) || !Number.isFinite(geo?.longitude)) continue;
        const postal = geo.adresse?.match(/\b\d{5}\b/)?.[0];
        const label = postal ? `${lieu} · ${postal}` : lieu;
        const key = fold(label);
        if (!cities.has(key)) cities.set(key, {label, latitude: geo.latitude, longitude: geo.longitude});
        const count = (samples.get(key) ?? 0) + 1;
        samples.set(key, count);
        const cityKey = fold(lieu);
        if (count > (cityNames.get(cityKey)?.count ?? 0)) cityNames.set(cityKey, {key, count});
      }
      const labels = unique([...cities.values()].map(location => location.label));
      get("profile-cities").replaceChildren(...labels.map(label => new Option(label, label)));
    }
    checkboxes = [];
    const groups = node("div", "theme-groups");
    for (const [category, items] of Object.entries(interestCatalog)) {
      const group = node("fieldset", "theme-group");
      group.append(node("legend", "", category), checkbox("Tout le thème", preferenceKey(category)));
      const topics = node("div", "theme-topics");
      for (const topic of Object.keys(items)) topics.append(checkbox(topic, preferenceKey(category, topic)));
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
  dialog.addEventListener("close", () => { code.value = ""; });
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
      note.textContent = "Position indisponible. Saisis une ville.";
    }, {timeout: 10000});
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (saveProfile.disabled) return;
    let login;
    if (submitEnrollment) {
      login = demoCredentials(name.value, code.value);
      if (!login) {
        note.textContent = "Choisis un pseudo de 2 à 32 caractères et un code de 4 à 8 chiffres.";
        (name.value.trim().length < 2 ? name : code).focus();
        return;
      }
    }
    const selected = checkboxes.filter(input => input.checked).map(input => input.value);
    if (!selected.length) {
      note.textContent = "Choisis au moins un thème ou sous-thème.";
      checkboxes[0]?.focus();
      return;
    }
    const address = city.value.trim();
    const key = fold(address);
    const location = address === draftLocation?.label ? draftLocation : cities.get(key) ?? cities.get(cityNames.get(key)?.key);
    if (!location) {
      note.textContent = "Saisis une ville connue de l’agenda ou utilise ta position.";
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
      saveProfile.disabled = true;
      note.textContent = "Enregistrement du profil…";
      const version = dialogVersion;
      const isCurrent = () => dialog.open && version === dialogVersion;
      try {
        await submitEnrollment(value, login, isCurrent);
      } catch (error) {
        if (isCurrent()) note.textContent = error.message;
      } finally {
        if (isCurrent()) saveProfile.disabled = false;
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
      if (selectedCategories.has(event.categorie) || themes.has(preferenceKey(event.categorie, event.sous_categorie))) return true;
      const clues = fold(`${event.sous_categorie || ""} ${event.nom}`);
      return selectedTopics.some(pattern => pattern.test(clues));
    },
    choice(event) { return preferences?.choices?.[eventKey(event)] ?? {}; },
    setChoice(event, field, value) {
      const choices = {...preferences.choices};
      const key = eventKey(event);
      const choice = {...choices[key]};
      if (value) choice[field] = true;
      else delete choice[field];
      if (value && field === "marked") delete choice.downvoted;
      if (value && field === "downvoted") delete choice.marked;
      if (Object.keys(choice).length) choices[key] = choice;
      else delete choices[key];
      persist({...preferences, choices});
      return !saveError;
    },
  };
}

function demoCredentials(name, pin) {
  const id = name.trim().normalize("NFC").toLocaleLowerCase("fr");
  return id.length >= 2 && id.length <= 32 && /^\d{4,8}$/.test(pin) ? {id, pin} : null;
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
  const load = id => {
    try {
      return JSON.parse(window.localStorage.getItem(accountKey(id)));
    } catch {
      throw new Error("Le navigateur ne permet pas d’accéder aux profils enregistrés.");
    }
  };
  const save = (id, account) => window.localStorage.setItem(accountKey(id), JSON.stringify(account));

  function connect(id, account) {
    personal.activate(account.preferences, preferences => save(id, {...account, preferences}));
    try { window.sessionStorage.setItem(sessionKey, id); } catch {}
    name.value = id;
    onSession(true);
  }

  create.addEventListener("click", () => {
    error.textContent = "";
    personal.enroll(async (preferences, {id, pin}, isCurrent) => {
      if (!window.crypto?.subtle) throw new Error("Ouvre la version HTTPS du site pour enregistrer ton code de démo.");
      if (load(id)) throw new Error("Ce pseudo existe déjà dans ce navigateur. Connecte-toi avec ton code.");
      const salt = Array.from(window.crypto.getRandomValues(new Uint8Array(16)));
      const verifier = await demoCodeVerifier(pin, salt);
      if (!isCurrent()) return;
      if (load(id)) throw new Error("Ce pseudo existe déjà dans ce navigateur. Connecte-toi avec ton code.");
      const newAccount = {salt, verifier, preferences};
      try { save(id, newAccount); } catch {
        throw new Error("Le navigateur a refusé l’enregistrement du profil.");
      }
      personal.close();
      code.value = "";
      connect(id, newAccount);
    }, name.value);
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const credentials = demoCredentials(name.value, code.value);
    error.textContent = "";
    if (!credentials) {
      error.textContent = "Saisis un pseudo et un code de 4 à 8 chiffres.";
      return;
    }
    const {id, pin} = credentials;
    code.value = "";
    login.disabled = create.disabled = true;
    try {
      const account = load(id);
      if (account && await demoCodeVerifier(pin, account.salt) === account.verifier) {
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
    personal.close();
    personal.activate(null);
    onSession(false);
    error.textContent = "";
    code.focus();
  });
  error.textContent = "";
  login.disabled = create.disabled = false;
  try {
    const id = window.sessionStorage.getItem(sessionKey);
    const account = id && load(id);
    if (account?.preferences) connect(id, account);
  } catch {}
}
