const DATA_URL = './data/countries-2027.json';
const MAP_URL = './assets/world.svg';
const YEAR_START_UTC = Date.UTC(2027, 0, 1, 0, 0, 0);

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
  installButton: $('#installButton'),
  toast: $('#toast'),
};

let data;
let countryByIso = new Map();
let installPrompt = null;
let selectedIso = null;
let toastTimeout;
const formatInteger = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const formatDecimal = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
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

function timeUntilNewYearOffsetZero(now) {
  return (YEAR_START_UTC - now.getTime()) / 3_600_000;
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

function statusAt(country, nowMs) {
  const crossed = country.crossingsUtc.filter((epoch) => epoch * 1000 <= nowMs).length;
  return { crossed, total: country.crossingsUtc.length, fraction: crossed / country.crossingsUtc.length };
}

function positionFrontier(now) {
  const frontier = $('#frontier');
  const line = $('#frontier-line');
  const dot = $('#frontier-dot');
  if (!frontier || !line || !dot) return;
  const offsetHours = timeUntilNewYearOffsetZero(now);
  const inWindow = offsetHours <= 14 && offsetHours >= -12;
  frontier.classList.toggle('visible', inWindow);
  if (!inWindow) return;
  const longitude = ((((offsetHours * 15 + 180) % 360) + 360) % 360) - 180;
  const x = ((longitude + 180) / 360) * 1440;
  line.setAttribute('x1', x.toFixed(2));
  line.setAttribute('x2', x.toFixed(2));
  dot.setAttribute('cx', x.toFixed(2));
}

function updateStats(now) {
  const nowMs = now.getTime();
  let estimatedPopulation = 0;
  let countriesEntered = 0;
  for (const country of data.countries) {
    const progress = statusAt(country, nowMs);
    estimatedPopulation += country.population2027 * progress.fraction;
    if (progress.crossed > 0 && country.countAsState) countriesEntered += 1;
    const countryPaths = document.querySelectorAll(`.country[data-iso="${country.iso2}"]`);
    countryPaths.forEach((path) => {
      path.classList.toggle('is-2027', progress.crossed > 0);
      path.setAttribute('aria-label', `${country.nameFr} : ${progress.crossed > 0 ? 'déjà passé en 2027' : 'pas encore en 2027'}`);
    });
  }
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
    ui.statusMessage.textContent = 'Le premier passage approche.';
  } else {
    ui.statusMessage.textContent = `${countriesEntered} pays sur ${data.statesTracked} sont déjà en 2027.`;
  }
  positionFrontier(now);
  if (selectedIso) showCountryDetail(selectedIso, nowMs);
}

function getCountryName(path) {
  return path.dataset.name || 'Zone sans nom';
}

function countryTooltipText(country, nowMs) {
  if (!country) return 'Zone non incluse dans le compteur des 195 États.';
  const progress = statusAt(country, nowMs);
  if (progress.crossed === progress.total) return 'Déjà en 2027';
  if (progress.crossed > 0) return `${progress.crossed} / ${progress.total} horaires de passage déjà franchis`;
  return 'Pas encore en 2027';
}

function showTooltip(path, event) {
  const country = countryByIso.get(path.dataset.iso);
  const name = getCountryName(path);
  const detail = countryTooltipText(country, Date.now());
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

function showCountryDetail(iso, nowMs = Date.now()) {
  const country = countryByIso.get(iso);
  const path = document.querySelector(`.country[data-iso="${iso}"]`);
  if (!country || !path) {
    const name = path ? getCountryName(path) : 'Zone sélectionnée';
    ui.countryDetail.innerHTML = `<strong>${escapeHtml(name)}</strong> — zone non incluse dans le compteur des 195 États.`;
  } else {
    const progress = statusAt(country, nowMs);
    const estimated = Math.round(country.population2027 * progress.fraction);
    const stateText = progress.crossed === progress.total
      ? 'déjà passée en 2027'
      : progress.crossed > 0
        ? 'partiellement passée en 2027'
        : 'pas encore passée en 2027';
    const passage = progress.total > 1
      ? ` ${progress.crossed} sur ${progress.total} horaires de passage sont franchis.`
      : '';
    ui.countryDetail.innerHTML = `<strong>${escapeHtml(country.nameFr)}</strong> — ${stateText}.${passage} Population 2027 projetée : ${formatInteger.format(country.population2027)} ; part estimée déjà passée : ${formatInteger.format(estimated)}.`;
  }
  ui.countryDetail.hidden = false;
  selectedIso = iso;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function wireMap() {
  document.querySelectorAll('.country').forEach((path) => {
    path.setAttribute('tabindex', '0');
    path.setAttribute('role', 'button');
    path.addEventListener('pointerenter', (event) => showTooltip(path, event));
    path.addEventListener('pointermove', (event) => showTooltip(path, event));
    path.addEventListener('pointerleave', hideTooltip);
    path.addEventListener('focus', () => showTooltip(path));
    path.addEventListener('blur', hideTooltip);
    path.addEventListener('click', (event) => {
      showCountryDetail(path.dataset.iso);
      showTooltip(path, event);
    });
    path.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        showCountryDetail(path.dataset.iso);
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
    const [dataResponse, mapResponse] = await Promise.all([fetch(DATA_URL), fetch(MAP_URL)]);
    if (!dataResponse.ok || !mapResponse.ok) throw new Error('Les données de la carte ne sont pas accessibles.');
    data = await dataResponse.json();
    countryByIso = new Map(data.countries.map((country) => [country.iso2, country]));
    ui.mapArt.innerHTML = await mapResponse.text();
    ui.mapLoading.hidden = true;
    ui.mapWrap.setAttribute('aria-busy', 'false');
    wireMap();
    const update = () => {
      const now = new Date();
      updateClock(now);
      updateStats(now);
    };
    update();
    setInterval(update, 1000);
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
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
start();
