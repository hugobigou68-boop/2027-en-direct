const DATA_URL = './data/countries-2027.json';
const TERRITORIES_URL = './data/timezone-territories.json';
const MAP_URL = './assets/world.svg';
const YEAR_START_UTC = Date.UTC(2027, 0, 1, 0, 0, 0);
const FRONTIER_START_UTC = YEAR_START_UTC - 14 * 3_600_000;
const FRONTIER_END_UTC = YEAR_START_UTC + 12 * 3_600_000;

const $ = (selector) => document.querySelector(selector);
const ui = {
  clock: $('#clock'),
  utcDate: $('#utcDate'),
  statusMessage: $('#statusMessage'),
  mapWrap: $('#mapWrap'),
  mapArt: $('#mapArt'),
  mapLoading: $('#mapLoading'),
  mapTooltip: $('#mapTooltip'),
  countryDetail: $('#countryDetail'),
  populationValue: $('#populationValue'),
  populationExact: $('#populationExact'),
  populationProgress: $('#populationProgress'),
  percentValue: $('#percentValue'),
  worldPopulationCaption: $('#worldPopulationCaption'),
  worldPopulationValue: $('#worldPopulationValue'),
  countriesValue: $('#countriesValue'),
  countriesTotal: $('#countriesTotal'),
  countryProgress: $('#countryProgress'),
  localCountdown: $('#localCountdown'),
  localTimezoneLabel: $('#localTimezoneLabel'),
  nextTerritoryLabel: $('#nextTerritoryLabel'),
  nextTerritoryCountdown: $('#nextTerritoryCountdown'),
  installButton: $('#installButton'),
  toast: $('#toast'),
};

let data;
let territoryData;
let countryByIso = new Map();
let countryCrossings = new Map();
let mapPaths = [];
let installPrompt = null;
let selectedIso = null;
let selectedPath = null;
let toastTimeout;
const formatInteger = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const formatDecimal = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'fuseau local';
const localNewYear = new Date(2027, 0, 1, 0, 0, 0, 0).getTime();

const compactFormat = (number) => {
  if (number >= 1_000_000_000) return `${formatDecimal.format(number / 1_000_000_000)} Md`;
  if (number >= 1_000_000) return `${formatDecimal.format(number / 1_000_000)} M`;
  if (number >= 1_000) return `${formatDecimal.format(number / 1_000)} k`;
  return formatInteger.format(number);
};

function toast(message) {
  ui.toast.textContent = message;
  ui.toast.classList.add('show');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => ui.toast.classList.remove('show'), 3600);
}

function formatCountdown(milliseconds) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  const dayPart = days ? `${days} j ` : '';
  return `${dayPart}${String(hours).padStart(2, '0')} h ${String(minutes).padStart(2, '0')} min ${String(seconds).padStart(2, '0')} s`;
}

function updateClock(now) {
  const time = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'UTC', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).format(now);
  ui.clock.textContent = `${time} UTC`;
  ui.utcDate.textContent = `${new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric',
  }).format(now).replace('.', '').toUpperCase()} · UTC`;
}

function crossingsFor(country) {
  return countryCrossings.get(country.iso2) || country.crossingsUtc;
}

function statusAt(country, nowMs) {
  const crossingsUtc = crossingsFor(country);
  const crossed = crossingsUtc.filter((epoch) => epoch * 1000 <= nowMs).length;
  return { crossed, total: crossingsUtc.length, fraction: crossingsUtc.length ? crossed / crossingsUtc.length : 0 };
}

function positionFrontier(nowMs) {
  const frontier = $('#frontier');
  const line = $('#frontier-line');
  const dot = $('#frontier-dot');
  if (!frontier || !line || !dot) return;
  const hoursUntilUtcNewYear = (YEAR_START_UTC - nowMs) / 3_600_000;
  const longitude = ((((hoursUntilUtcNewYear * 15 + 180) % 360) + 360) % 360) - 180;
  const x = ((longitude + 180) / 360) * 1440;
  line.setAttribute('x1', x.toFixed(4));
  line.setAttribute('x2', x.toFixed(4));
  dot.setAttribute('cx', x.toFixed(4));
}

function animateFrontier() {
  const nowMs = Date.now();
  const frontier = $('#frontier');
  if (!frontier) return;
  if (nowMs < FRONTIER_START_UTC) {
    frontier.classList.remove('visible');
    setTimeout(animateFrontier, Math.max(1000, FRONTIER_START_UTC - nowMs));
    return;
  }
  if (nowMs > FRONTIER_END_UTC) {
    frontier.classList.remove('visible');
    return;
  }
  frontier.classList.add('visible');
  positionFrontier(nowMs);
  requestAnimationFrame(animateFrontier);
}

function localTimezoneLabel() {
  return `Fuseau de l’appareil : ${localZone}. Aucune position GPS n’est demandée.`;
}

function updateCountdowns(nowMs) {
  if (nowMs >= localNewYear) {
    ui.localCountdown.textContent = '2027 est déjà arrivée chez vous';
  } else {
    ui.localCountdown.textContent = formatCountdown(localNewYear - nowMs);
  }
  ui.localTimezoneLabel.textContent = localTimezoneLabel();

  const next = territoryData.territories.find((territory) => territory.crossingUtc * 1000 > nowMs);
  if (!next) {
    ui.nextTerritoryLabel.textContent = 'Tous les fuseaux ont basculé';
    ui.nextTerritoryCountdown.textContent = '2027 partout';
    return;
  }
  const sameInstant = territoryData.territories
    .filter((territory) => territory.crossingUtc === next.crossingUtc)
    .map((territory) => territory.label);
  const labels = [...new Set(sameInstant)];
  ui.nextTerritoryLabel.textContent = labels.length === 1
    ? `Prochain territoire : ${labels[0]}`
    : `Prochain passage : ${labels[0]} + ${labels.length - 1} autre${labels.length > 2 ? 's' : ''}`;
  ui.nextTerritoryCountdown.textContent = formatCountdown(next.crossingUtc * 1000 - nowMs);
}

function updateMapPaths(nowMs) {
  for (const path of mapPaths) {
    const rawCrossing = path.dataset.crossingUtc;
    const crossing = rawCrossing ? Number(rawCrossing) * 1000 : NaN;
    const passed = Number.isFinite(crossing) && crossing <= nowMs;
    if (path._passed2027 === passed) continue;
    path._passed2027 = passed;
    path.classList.toggle('is-2027', passed);
    const territory = path.dataset.territory || getCountryName(path);
    const state = Number.isFinite(crossing)
      ? (passed ? 'déjà en 2027' : 'pas encore en 2027')
      : 'fuseau horaire non renseigné';
    path.setAttribute('aria-label', `${territory} : ${state}`);
  }
}

function updateStats(now) {
  const nowMs = now.getTime();
  let estimatedPopulation = 0;
  let countriesEntered = 0;
  for (const country of data.countries) {
    const progress = statusAt(country, nowMs);
    estimatedPopulation += country.population2027 * progress.fraction;
    if (progress.crossed > 0 && country.countAsState) countriesEntered += 1;
  }
  updateMapPaths(nowMs);
  const percentage = data.worldPopulation2027 ? (estimatedPopulation / data.worldPopulation2027) * 100 : 0;
  ui.populationValue.textContent = compactFormat(estimatedPopulation);
  ui.populationExact.textContent = `≈ ${formatInteger.format(Math.round(estimatedPopulation))} personnes estimées`;
  ui.populationProgress.style.width = `${Math.max(0, Math.min(100, percentage))}%`;
  ui.percentValue.textContent = `${formatDecimal.format(percentage)} %`;
  ui.worldPopulationCaption.textContent = 'Population mondiale estimée';
  ui.worldPopulationValue.textContent = compactFormat(data.worldPopulation2027);
  ui.countriesValue.textContent = formatInteger.format(countriesEntered);
  ui.countriesTotal.textContent = ` / ${data.statesTracked}`;
  ui.countryProgress.style.width = `${(countriesEntered / data.statesTracked) * 100}%`;

  if (countriesEntered === data.statesTracked) {
    ui.statusMessage.textContent = 'Les 195 États suivis sont passés en 2027.';
  } else if (countriesEntered === 0) {
    ui.statusMessage.textContent = 'Le premier territoire approche.';
  } else {
    ui.statusMessage.textContent = `${countriesEntered} États sur ${data.statesTracked} ont déjà commencé 2027.`;
  }
  if (selectedIso) showCountryDetail(selectedIso, selectedPath, nowMs);
}

function getCountryName(path) {
  return path.dataset.name || 'Zone sans nom';
}

function countryTooltipText(path, nowMs) {
  const rawCrossing = path.dataset.crossingUtc;
  if (!rawCrossing) return 'Fuseau horaire non renseigné dans la carte.';
  const crossing = Number(rawCrossing) * 1000;
  if (!Number.isFinite(crossing)) return 'Fuseau horaire non renseigné dans la carte.';
  if (crossing <= nowMs) return 'Déjà en 2027 dans ce fuseau';
  return `Passage dans ${formatCountdown(crossing - nowMs)}`;
}

function showTooltip(path, event) {
  const name = path.dataset.territory || getCountryName(path);
  const detail = countryTooltipText(path, Date.now());
  ui.mapTooltip.innerHTML = `<span class="tooltip-name">${escapeHtml(name)}</span><span class="tooltip-detail">${escapeHtml(detail)}</span>`;
  ui.mapTooltip.classList.add('show');
  if (event && Number.isFinite(event.clientX)) {
    const bounds = ui.mapWrap.getBoundingClientRect();
    const left = Math.min(bounds.width - ui.mapTooltip.offsetWidth - 9, Math.max(9, event.clientX - bounds.left + 13));
    const top = Math.min(bounds.height - ui.mapTooltip.offsetHeight - 8, Math.max(8, event.clientY - bounds.top + 13));
    ui.mapTooltip.style.left = `${left}px`;
    ui.mapTooltip.style.top = `${top}px`;
  }
}

function hideTooltip() {
  ui.mapTooltip.classList.remove('show');
}

function showCountryDetail(iso, path = null, nowMs = Date.now()) {
  const country = countryByIso.get(iso);
  const territory = path?.dataset.territory;
  const rawCrossing = path?.dataset.crossingUtc;
  const pathPassed = rawCrossing ? Number(rawCrossing) * 1000 <= nowMs : false;
  if (!country) {
    const name = path ? (territory || getCountryName(path)) : 'Zone sélectionnée';
    const zoneText = path && !rawCrossing ? 'Fuseau horaire non représenté.' : 'Zone hors du compteur des 195 États.';
    ui.countryDetail.innerHTML = `<strong>${escapeHtml(name)}</strong> — ${escapeHtml(zoneText)}`;
  } else {
    const progress = statusAt(country, nowMs);
    const estimated = Math.round(country.population2027 * progress.fraction);
    const stateText = progress.crossed === progress.total
      ? 'tous ses fuseaux suivis sont déjà en 2027'
      : progress.crossed > 0
        ? 'certains de ses fuseaux sont déjà en 2027'
        : 'aucun de ses fuseaux suivis n’est encore en 2027';
    const zoneText = territory
      ? `${escapeHtml(territory)} : ${pathPassed ? 'déjà en 2027' : rawCrossing ? 'pas encore en 2027' : 'fuseau non renseigné'}. `
      : '';
    const passage = progress.total > 1 ? ` ${progress.crossed} sur ${progress.total} horaires de passage distincts sont franchis.` : '';
    ui.countryDetail.innerHTML = `<strong>${escapeHtml(country.nameFr)}</strong> — ${stateText}.${passage} ${zoneText}Population 2027 projetée : ${formatInteger.format(country.population2027)} ; part estimée déjà passée : ${formatInteger.format(estimated)}.`;
  }
  ui.countryDetail.hidden = false;
  selectedIso = iso;
  selectedPath = path;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function wireMap() {
  mapPaths = [...document.querySelectorAll('.country')];
  mapPaths.forEach((path) => {
    path.setAttribute('tabindex', '0');
    path.setAttribute('role', 'button');
    path._passed2027 = null;
    path.addEventListener('pointerenter', (event) => showTooltip(path, event));
    path.addEventListener('pointermove', (event) => showTooltip(path, event));
    path.addEventListener('pointerleave', hideTooltip);
    path.addEventListener('focus', () => showTooltip(path));
    path.addEventListener('blur', hideTooltip);
    path.addEventListener('click', (event) => {
      showCountryDetail(path.dataset.iso, path);
      showTooltip(path, event);
    });
    path.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        showCountryDetail(path.dataset.iso, path);
      }
    });
  });
}

function handleInstall() {
  if (installPrompt) {
    installPrompt.prompt();
    installPrompt.userChoice.then((choice) => {
      if (choice.outcome === 'accepted') toast('2027 en direct a été ajouté à Chrome.');
      installPrompt = null;
    });
    return;
  }
  toast('Dans Chrome, ouvre le menu ⋮ puis choisis « Installer l’application » ou « Ajouter à l’écran d’accueil ».');
}

async function start() {
  try {
    const [dataResponse, territoryResponse, mapResponse] = await Promise.all([
      fetch(DATA_URL), fetch(TERRITORIES_URL), fetch(MAP_URL),
    ]);
    if (!dataResponse.ok || !territoryResponse.ok || !mapResponse.ok) {
      throw new Error('Les données de la carte ne sont pas accessibles.');
    }
    data = await dataResponse.json();
    territoryData = await territoryResponse.json();
    countryByIso = new Map(data.countries.map((country) => [country.iso2, country]));
    // Keep documented national transitions even when a tiny area has no
    // corresponding polygon in the geographic source.
    const crossingsByCountry = new Map(data.countries.map((country) => [
      country.iso2, new Set(country.crossingsUtc),
    ]));
    for (const territory of territoryData.territories) {
      if (!countryByIso.has(territory.iso2)) continue;
      crossingsByCountry.get(territory.iso2).add(territory.crossingUtc);
    }
    countryCrossings = new Map([...crossingsByCountry.entries()]
      .map(([iso, crossings]) => [iso, [...crossings].sort((a, b) => a - b)]));
    ui.mapArt.innerHTML = await mapResponse.text();
    ui.mapLoading.hidden = true;
    ui.mapWrap.setAttribute('aria-busy', 'false');
    wireMap();
    const update = () => {
      const now = new Date();
      updateClock(now);
      updateStats(now);
      updateCountdowns(now.getTime());
    };
    update();
    setInterval(update, 1000);
    animateFrontier();
  } catch (error) {
    ui.mapLoading.innerHTML = '<span class="map-error">La carte n’a pas pu se charger. Actualise la page pour réessayer.</span>';
    ui.statusMessage.textContent = 'Les données de la carte sont indisponibles.';
    console.error(error);
  }
}

ui.installButton.addEventListener('click', handleInstall);
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
});
window.addEventListener('appinstalled', () => toast('L’application est installée.'));
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
      .then((registration) => registration.update())
      .catch(() => {});
  });
}
start();
