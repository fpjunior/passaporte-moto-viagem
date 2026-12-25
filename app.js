const API_URL = 'https://script.google.com/macros/s/AKfycbyJFXe5M4597jNuwgYg7ZXpWo-PJ8fXxiGeY5wEf5IJBnKMDWeKV-KRhNuL4DcNcQAz/exec';
const STORAGE_KEY = 'passaporte_moto_grupo_cache_v3';
const PROFILE_KEY = 'passaporte_moto_grupo_profile_v1';

let trips = [];
let profile = {
  name: 'Seu Nome',
  bike: 'Não informada',
  blood: '--',
  photo: ''
};
let pendingProfilePhoto = null;
let profilePhotoRemoved = false;

let currentPresentationIndex = 0;
let currentBookIndex = 0;
let bookDrag = null;
let bookFlipTimer = null;
let suppressBookClickUntil = 0;
let pendingPhotoBase64 = null;
let existingPhotoUrl = '';
let photoRemoved = false;

const el = {
  appContainer: document.getElementById('appContainer'),
  syncBadge: document.getElementById('syncBadge'),
  syncText: document.getElementById('syncText'),
  // Perfil
  pilotAvatar: document.getElementById('pilotAvatar'),
  pilotAvatarImg: document.getElementById('pilotAvatarImg'),
  pilotAvatarPlaceholder: document.getElementById('pilotAvatarPlaceholder'),
  pilotName: document.getElementById('pilotName'),
  pilotBike: document.getElementById('pilotBike'),
  pilotBlood: document.getElementById('pilotBlood'),
  profileModal: document.getElementById('profileModal'),
  profileForm: document.getElementById('profileForm'),
  profileNameInput: document.getElementById('profileNameInput'),
  profileBikeInput: document.getElementById('profileBikeInput'),
  profileBloodInput: document.getElementById('profileBloodInput'),
  profilePhotoInput: document.getElementById('profilePhotoInput'),
  profilePreviewWrap: document.getElementById('profilePreviewWrap'),
  profilePreviewImg: document.getElementById('profilePreviewImg'),
  // Stats & Grid
  statTrips: document.getElementById('statTrips'),
  statKm: document.getElementById('statKm'),
  statStates: document.getElementById('statStates'),
  gridBook: document.getElementById('gridBook'),
  bookNav: document.getElementById('bookNav'),
  bookIndicator: document.getElementById('bookIndicator'),
  bookHint: document.getElementById('bookHint'),
  btnBookPrev: document.getElementById('btnBookPrev'),
  btnBookNext: document.getElementById('btnBookNext'),
  statsModal: document.getElementById('statsModal'),
  statsModalCard: document.getElementById('statsModalCard'),
  statsModalTitle: document.getElementById('statsModalTitle'),
  statsModalContent: document.getElementById('statsModalContent'),
  // Trip Modal
  tripModal: document.getElementById('tripModal'),
  modalTitle: document.getElementById('modalTitle'),
  tripForm: document.getElementById('tripForm'),
  editingId: document.getElementById('editingId'),
  destination: document.getElementById('destination'),
  state: document.getElementById('state'),
  date: document.getElementById('date'),
  km: document.getElementById('km'),
  notes: document.getElementById('notes'),
  tripPhoto: document.getElementById('tripPhoto'),
  photoPreviewWrap: document.getElementById('photoPreviewWrap'),
  photoPreviewImg: document.getElementById('photoPreviewImg'),
  photoSizeInfo: document.getElementById('photoSizeInfo'),
  formError: document.getElementById('formError'),
  btnSaveTrip: document.getElementById('btnSaveTrip'),
  // Menu & Presentation
  btnSettingsMenu: document.getElementById('btnSettingsMenu'),
  settingsMenu: document.getElementById('settingsMenu'),
  presentationView: document.getElementById('presentationView'),
  presentationWrap: document.getElementById('presentationWrap'),
  presentationPage: document.getElementById('presentationPage'),
  pageIndicator: document.getElementById('pageIndicator'),
  toast: document.getElementById('toast')
};

function setSyncStatus(mode, text) {
  el.syncBadge.className = `sync-badge ${mode}`;
  el.syncText.textContent = text;
  el.syncBadge.setAttribute('aria-label', text);
  el.syncBadge.title = text;
}

function showToast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.toast.classList.add('hidden'), 2800);
}

/* ---------- PERFIL ---------- */
function loadProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      profile = { ...profile, ...parsed };
    }
  } catch (e) {}
  renderProfile();
}

function saveProfileLocal() {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch (e) {
    showToast('Não foi possível salvar a foto no dispositivo (limite atingido).');
  }
}

function renderProfile() {
  el.pilotName.textContent = profile.name || 'Seu Nome';
  el.pilotBike.textContent = profile.bike || 'Não informada';
  el.pilotBlood.textContent = profile.blood || '--';
  if (profile.photo) {
    el.pilotAvatarImg.src = profile.photo;
    el.pilotAvatarImg.classList.remove('hidden');
    el.pilotAvatarPlaceholder.classList.add('hidden');
  } else {
    el.pilotAvatarImg.classList.add('hidden');
    el.pilotAvatarPlaceholder.classList.remove('hidden');
  }
}

function openProfileModal() {
  el.profileForm.reset();
  pendingProfilePhoto = null;
  profilePhotoRemoved = false;
  el.profileNameInput.value = profile.name === 'Seu Nome' ? '' : profile.name;
  el.profileBikeInput.value = profile.bike === 'Não informada' ? '' : profile.bike;
  el.profileBloodInput.value = profile.blood || '--';

  if (profile.photo) {
    el.profilePreviewImg.src = profile.photo;
    el.profilePreviewWrap.classList.remove('hidden');
  } else {
    el.profilePreviewWrap.classList.add('hidden');
  }
  el.profileModal.classList.remove('hidden');
}

function closeProfileModal() {
  el.profileModal.classList.add('hidden');
}

/* ---------- VIAGENS (CACHE + SHEETS) ---------- */
function loadCache() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        trips = parsed.map(trip => ({ ...trip, state: normalizeState(trip.state) }));
      }
    }
  } catch (e) {
    trips = [];
  }
  render();
}

function saveCache() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trips));
  } catch (e) {}
}

function formatDateBR(iso) {
  if (!iso) return '-';
  const clean = String(iso).slice(0, 10);
  const parts = clean.split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return clean;
}

function compressImage(file, maxWidth = 720, quality = 0.65) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler a imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Imagem inválida.'));
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > maxWidth) {
          h = Math.round((h * maxWidth) / w);
          w = maxWidth;
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function estimateBase64KB(dataUrl) {
  if (!dataUrl || !dataUrl.includes(',')) return 0;
  const b64 = dataUrl.split(',')[1];
  return Math.round((b64.length * 3) / 4 / 1024);
}

function fetchTripsFromSheets() {
  setSyncStatus('syncing', 'Sincronizando...');
  const cbName = 'passportCb_' + Date.now();
  const script = document.createElement('script');
  let finished = false;

  const timer = setTimeout(() => {
    if (!finished) {
      finished = true;
      delete window[cbName];
      script.remove();
      setSyncStatus('error', 'Modo local');
    }
  }, 12000);

  window[cbName] = function(res) {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    delete window[cbName];
    script.remove();

    if (res && res.ok && Array.isArray(res.trips)) {
      const currentTripId = trips[currentBookIndex]?.id;
      const previousBookIndex = currentBookIndex;
      trips = res.trips.map(t => ({
        id: String(t.id),
        destination: t.destination || '',
        state: normalizeState(t.state),
        date: t.date ? String(t.date).slice(0, 10) : '',
        km: Number(t.km || 0),
        photoUrl: t.photoUrl || '',
        notes: t.notes || '',
        updatedAt: t.updatedAt || ''
      }));
      const syncedIndex = trips.findIndex(t => String(t.id) === String(currentTripId));
      currentBookIndex = syncedIndex >= 0 ? syncedIndex : Math.min(previousBookIndex, Math.max(trips.length - 1, 0));
      saveCache();
      render();
      setSyncStatus('ok', 'Sincronizado');
    } else {
      setSyncStatus('error', 'Erro ao ler planilha');
    }
  };

  script.onerror = function() {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    delete window[cbName];
    script.remove();
    setSyncStatus('error', 'Sem conexão');
  };

  script.src = `${API_URL}?callback=${cbName}&t=${Date.now()}`;
  document.body.appendChild(script);
}

async function postToSheets(payload) {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || 'Erro no Apps Script');
  return data;
}

function render() {
  el.statTrips.textContent = trips.length;
  const totalKm = trips.reduce((sum, t) => sum + (Number(t.km) || 0), 0);
  el.statKm.textContent = `${totalKm.toLocaleString('pt-BR')} km`;
  const uniqueStates = new Set(
    trips
      .map(t => normalizeState(t.state))
      .filter(uf => BRAZIL_STATES.some(([stateUf]) => stateUf === uf))
  );
  el.statStates.textContent = uniqueStates.size;

  if (trips.length === 0) {
    currentBookIndex = 0;
    el.gridBook.innerHTML = `<div class="empty-state">Nenhuma viagem registrada ainda. Clique em <strong>+ Adicionar Viagem</strong> para criar o primeiro carimbo.</div>`;
    el.bookNav.classList.add('hidden');
    el.bookHint.classList.add('hidden');
    return;
  }

  currentBookIndex = Math.min(Math.max(currentBookIndex, 0), trips.length - 1);
  el.gridBook.innerHTML = trips.map((t, idx) => {
    const pageHtml = renderPageHTML(t, idx + 1, false)
      .replace('class="page"', 'class="page book-page-front"');
    return `
      <article class="book-leaf" data-book-index="${idx}" aria-label="Viagem ${idx + 1} de ${trips.length}: ${escapeHtml(t.destination)} - ${escapeHtml(t.state)}">
        ${pageHtml}
        <div class="book-page-back" aria-hidden="true">
          <span>ZÉS DO ASFALTO</span>
          <small>Página ${idx + 1}</small>
        </div>
      </article>
    `;
  }).join('');
  updateBookState();
}

function bookLeafState(index) {
  if (index < currentBookIndex) return 'is-before';
  if (index === currentBookIndex) return 'is-current';
  if (index === currentBookIndex + 1) return 'is-next';
  return 'is-after';
}

function updateBookState(keepLeafIndex = null) {
  const leaves = el.gridBook.querySelectorAll('.book-leaf');
  leaves.forEach((leaf, index) => {
    leaf.classList.remove('is-before', 'is-current', 'is-next', 'is-after', 'is-dragging');
    leaf.classList.add(bookLeafState(index));
    leaf.style.removeProperty('transform');
    leaf.style.removeProperty('--flip-shade');
    leaf.querySelector('.book-page-front')?.style.removeProperty('visibility');
    leaf.querySelector('.book-page-back')?.style.removeProperty('visibility');

    if (index === keepLeafIndex) {
      leaf.style.zIndex = '100';
    } else if (index < currentBookIndex) {
      leaf.style.zIndex = String(index + 1);
    } else if (index === currentBookIndex) {
      leaf.style.zIndex = String(trips.length + 2);
    } else if (index === currentBookIndex + 1) {
      leaf.style.zIndex = String(trips.length + 1);
    } else {
      leaf.style.zIndex = String(Math.max(1, trips.length - index));
    }

    const isCurrent = index === currentBookIndex;
    leaf.toggleAttribute('inert', !isCurrent);
    leaf.setAttribute('aria-hidden', String(!isCurrent));
  });

  const hasTrips = trips.length > 0;
  el.bookNav.classList.toggle('hidden', !hasTrips);
  el.bookHint.classList.toggle('hidden', trips.length <= 1);
  el.bookIndicator.textContent = hasTrips ? `Página ${currentBookIndex + 1} de ${trips.length}` : 'Página 0 de 0';
  el.btnBookPrev.disabled = currentBookIndex <= 0;
  el.btnBookNext.disabled = currentBookIndex >= trips.length - 1;
}

function goToBookPage(index) {
  if (trips.length === 0) return;
  const nextIndex = Math.min(Math.max(index, 0), trips.length - 1);
  if (nextIndex === currentBookIndex) {
    updateBookState();
    return;
  }

  const turningLeafIndex = nextIndex > currentBookIndex ? currentBookIndex : nextIndex;
  currentBookIndex = nextIndex;
  updateBookState(turningLeafIndex);

  clearTimeout(bookFlipTimer);
  bookFlipTimer = setTimeout(() => {
    if (!bookDrag) updateBookState();
  }, 620);
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, m => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[m]));
}

function renderPageHTML(trip, pageNum, isPresentation) {
  const photoHtml = trip.photoUrl
    ? `<img src="${escapeHtml(trip.photoUrl)}" alt="${escapeHtml(trip.destination)}" loading="lazy" />`
    : `<div class="photo-placeholder">
         <span>Sem foto registrada</span>
         ${!isPresentation ? `<small style="opacity:0.75;">Toque para adicionar</small>` : ''}
       </div>`;

  return `
    <div class="page">
      <div class="page-header">
        <span class="page-title">${escapeHtml(trip.destination)} - ${escapeHtml(trip.state)}</span>
        <span class="page-num">Pág. ${pageNum}</span>
      </div>
      <div class="photo-area ${!isPresentation && !trip.photoUrl ? 'clickable' : ''}" data-action="${!isPresentation && !trip.photoUrl ? 'edit' : ''}" data-id="${escapeHtml(trip.id)}">
        ${photoHtml}
        <div class="stamp-overlay">
          <span>CARIMBADO</span>
          <span class="stamp-uf">${escapeHtml(trip.state)}</span>
          <span>${escapeHtml(formatDateBR(trip.date))}</span>
        </div>
      </div>
      <div class="details-box">
        <p><strong>Data:</strong> ${escapeHtml(formatDateBR(trip.date))}</p>
        <p><strong>Distância:</strong> ${Number(trip.km || 0).toLocaleString('pt-BR')} km</p>
        ${trip.notes ? `<p><strong>Relato:</strong> ${escapeHtml(trip.notes)}</p>` : ''}
      </div>
      ${!isPresentation ? `
        <div class="page-actions">
          <button type="button" class="btn-edit" data-action="edit" data-id="${escapeHtml(trip.id)}">Editar</button>
          <button type="button" class="btn-del" data-action="delete" data-id="${escapeHtml(trip.id)}">Remover</button>
        </div>
      ` : ''}
    </div>
  `;
}

const BRAZIL_STATES = [
  ['AC', 'Acre'], ['AL', 'Alagoas'], ['AP', 'Amapá'], ['AM', 'Amazonas'],
  ['BA', 'Bahia'], ['CE', 'Ceará'], ['DF', 'Distrito Federal'], ['ES', 'Espírito Santo'],
  ['GO', 'Goiás'], ['MA', 'Maranhão'], ['MT', 'Mato Grosso'], ['MS', 'Mato Grosso do Sul'],
  ['MG', 'Minas Gerais'], ['PA', 'Pará'], ['PB', 'Paraíba'], ['PR', 'Paraná'],
  ['PE', 'Pernambuco'], ['PI', 'Piauí'], ['RJ', 'Rio de Janeiro'], ['RN', 'Rio Grande do Norte'],
  ['RS', 'Rio Grande do Sul'], ['RO', 'Rondônia'], ['RR', 'Roraima'], ['SC', 'Santa Catarina'],
  ['SP', 'São Paulo'], ['SE', 'Sergipe'], ['TO', 'Tocantins']
];

function normalizeState(value) {
  const raw = String(value || '').trim().toUpperCase();
  if (!raw) return '';
  if (BRAZIL_STATES.some(([uf]) => uf === raw)) return raw;

  const plainRaw = raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const found = BRAZIL_STATES.find(([, name]) => (
    name.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') === plainRaw
  ));
  return found ? found[0] : raw;
}

function populateStateSelect() {
  const statesByName = [...BRAZIL_STATES].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
  statesByName.forEach(([uf, name]) => {
    const option = document.createElement('option');
    option.value = uf;
    option.textContent = `${uf} — ${name}`;
    el.state.appendChild(option);
  });
}

function statsTripItemHTML(trip, index) {
  return `
    <button type="button" class="stats-trip-item" data-stats-trip-index="${index}">
      <span>
        ${escapeHtml(trip.destination)} - ${escapeHtml(trip.state)}
        <small>Página ${index + 1} · ${escapeHtml(formatDateBR(trip.date))}</small>
      </span>
      <span class="stats-trip-km">${Number(trip.km || 0).toLocaleString('pt-BR')} km</span>
    </button>
  `;
}

function openStatsModal(action) {
  el.statsModalCard.classList.toggle('states-modal-card', action === 'states');

  if (action === 'states') {
    const tripsByState = new Map();
    trips.forEach((trip, index) => {
      const uf = normalizeState(trip.state);
      if (!tripsByState.has(uf)) tripsByState.set(uf, []);
      tripsByState.get(uf).push({ trip, index });
    });
    const visitedCount = BRAZIL_STATES.filter(([uf]) => tripsByState.has(uf)).length;

    el.statsModalTitle.textContent = 'Estados carimbados';
    el.statsModalContent.innerHTML = `
      <div class="stats-summary">
        <strong>${visitedCount} de 27 estados</strong>
        <span>${27 - visitedCount} ainda esperando estrada</span>
      </div>
      <div class="states-progress" aria-hidden="true"><span style="width:${(visitedCount / 27) * 100}%"></span></div>
      <div class="states-grid">
        ${BRAZIL_STATES.map(([uf, name]) => {
          const stateTrips = tripsByState.get(uf) || [];
          const visited = stateTrips.length > 0;
          return `
            <button type="button" class="state-cell ${visited ? 'visited' : ''}" ${visited ? `data-state-uf="${uf}"` : 'disabled'} aria-label="${escapeHtml(name)}${visited ? ', carimbado' : ', ainda não visitado'}">
              <span class="state-uf">${uf}</span>
              <span class="state-name">${escapeHtml(name)}</span>
              ${visited ? `<span class="state-count">${stateTrips.length} ${stateTrips.length === 1 ? 'viagem' : 'viagens'}</span>` : ''}
            </button>
          `;
        }).join('')}
      </div>
      <div class="state-trips" id="stateTrips">
        <p class="stats-empty">Toque num estado carimbado para ver as viagens.</p>
      </div>
    `;
  } else if (action === 'km') {
    const totalKm = trips.reduce((sum, t) => sum + (Number(t.km) || 0), 0);
    const averageKm = trips.length ? Math.round(totalKm / trips.length) : 0;
    const longestTrip = trips.reduce((longest, trip) => (
      !longest || Number(trip.km || 0) > Number(longest.km || 0) ? trip : longest
    ), null);
    const ranking = trips
      .map((trip, index) => ({ trip, index }))
      .sort((a, b) => Number(b.trip.km || 0) - Number(a.trip.km || 0))
      .slice(0, 5);

    el.statsModalTitle.textContent = 'Quilômetros rodados';
    el.statsModalContent.innerHTML = trips.length ? `
      <div class="km-summary-grid">
        <div class="km-summary-item"><span>Total</span><strong>${totalKm.toLocaleString('pt-BR')} km</strong></div>
        <div class="km-summary-item"><span>Média por viagem</span><strong>${averageKm.toLocaleString('pt-BR')} km</strong></div>
        <div class="km-summary-item"><span>Maior viagem</span><strong>${Number(longestTrip.km || 0).toLocaleString('pt-BR')} km</strong></div>
      </div>
      <div class="km-ranking">
        <h3>Viagens mais longas</h3>
        <div class="stats-trip-list">
          ${ranking.map(({ trip, index }) => statsTripItemHTML(trip, index)).join('')}
        </div>
      </div>
    ` : '<p class="stats-empty">Nenhuma viagem registrada ainda.</p>';
  } else {
    el.statsModalTitle.textContent = 'Viagens';
    el.statsModalContent.innerHTML = trips.length ? `
      <div class="stats-summary">
        <strong>${trips.length} ${trips.length === 1 ? 'viagem' : 'viagens'}</strong>
        <span>Toque para abrir a página</span>
      </div>
      <div class="stats-trip-list">
        ${trips.map((trip, index) => statsTripItemHTML(trip, index)).join('')}
      </div>
    ` : '<p class="stats-empty">Nenhuma viagem registrada ainda.</p>';
  }

  el.statsModal.classList.remove('hidden');
}

function closeStatsModal() {
  el.statsModal.classList.add('hidden');
}

function showStateTrips(uf) {
  const stateName = BRAZIL_STATES.find(([stateUf]) => stateUf === uf)?.[1] || uf;
  const stateTrips = trips
    .map((trip, index) => ({ trip, index }))
    .filter(({ trip }) => normalizeState(trip.state) === uf);
  const container = document.getElementById('stateTrips');
  if (!container) return;

  container.innerHTML = `
    <h3>${escapeHtml(stateName)} (${escapeHtml(uf)})</h3>
    <div class="stats-trip-list">
      ${stateTrips.map(({ trip, index }) => statsTripItemHTML(trip, index)).join('')}
    </div>
  `;
  container.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function openModal(trip = null) {
  el.tripForm.reset();
  el.formError.classList.add('hidden');
  pendingPhotoBase64 = null;
  photoRemoved = false;

  if (trip) {
    el.modalTitle.textContent = 'Editar Viagem / Carimbo';
    el.editingId.value = trip.id;
    el.destination.value = trip.destination || '';
    const tripState = normalizeState(trip.state);
    if (tripState && ![...el.state.options].some(option => option.value === tripState)) {
      const legacyOption = document.createElement('option');
      legacyOption.value = tripState;
      legacyOption.textContent = `${tripState} — Estado informado`;
      el.state.appendChild(legacyOption);
    }
    el.state.value = tripState;
    el.date.value = trip.date || '';
    el.km.value = trip.km ?? '';
    el.notes.value = trip.notes || '';
    existingPhotoUrl = trip.photoUrl || '';

    if (existingPhotoUrl) {
      el.photoPreviewImg.src = existingPhotoUrl;
      el.photoSizeInfo.textContent = 'Foto atual salva no Drive';
      el.photoPreviewWrap.classList.remove('hidden');
    } else {
      el.photoPreviewWrap.classList.add('hidden');
    }
  } else {
    el.modalTitle.textContent = 'Nova Viagem / Carimbo';
    el.editingId.value = '';
    existingPhotoUrl = '';
    el.photoPreviewWrap.classList.add('hidden');
  }

  el.tripModal.classList.remove('hidden');
}

function closeModal() {
  el.tripModal.classList.add('hidden');
}

async function handleSaveTrip(e) {
  e.preventDefault();
  el.formError.classList.add('hidden');

  const destination = el.destination.value.trim();
  const state = normalizeState(el.state.value);
  const date = el.date.value;
  const km = Number(el.km.value);
  const notes = el.notes.value.trim();

  if (!destination || !state || !date || isNaN(km)) {
    el.formError.textContent = 'Preencha destino, estado, data e quilometragem.';
    el.formError.classList.remove('hidden');
    return;
  }

  const id = el.editingId.value || String(Date.now());
  const finalPhotoUrl = photoRemoved ? '' : existingPhotoUrl;

  const localTrip = {
    id,
    destination,
    state,
    date,
    km,
    photoUrl: pendingPhotoBase64 || finalPhotoUrl,
    notes,
    updatedAt: new Date().toISOString()
  };

  const idx = trips.findIndex(t => String(t.id) === String(id));
  if (idx >= 0) {
    trips[idx] = localTrip;
    currentBookIndex = idx;
  } else {
    trips.push(localTrip);
    currentBookIndex = trips.length - 1;
  }

  saveCache();
  render();
  closeModal();
  setSyncStatus('syncing', 'Salvando na planilha...');
  showToast('Carimbo salvo! Enviando para o Drive/Sheets...');

  try {
    const res = await postToSheets({
      action: 'save',
      trip: {
        id,
        destination,
        state,
        date,
        km,
        photoUrl: finalPhotoUrl,
        photoBase64: pendingPhotoBase64 || '',
        notes
      }
    });
    const savedIdx = trips.findIndex(t => String(t.id) === String(id));
    if (savedIdx >= 0) {
      trips[savedIdx].photoUrl = res.photoUrl || finalPhotoUrl;
      trips[savedIdx].updatedAt = res.updatedAt || trips[savedIdx].updatedAt;
      saveCache();
      render();
    }
    setSyncStatus('ok', 'Sincronizado');
    showToast('Sincronizado com Google Sheets e Drive!');
  } catch (err) {
    setSyncStatus('error', 'Erro ao sincronizar');
    showToast('Salvo localmente. Falha ao enviar ao Sheets.');
  }
}

async function handleDeleteTrip(id) {
  const target = trips.find(t => String(t.id) === String(id));
  if (!target) return;
  if (!confirm(`Remover a viagem "${target.destination} - ${target.state}"?`)) return;

  const deletedIndex = trips.findIndex(t => String(t.id) === String(id));
  trips = trips.filter(t => String(t.id) !== String(id));
  if (deletedIndex >= 0 && deletedIndex < currentBookIndex) currentBookIndex -= 1;
  currentBookIndex = Math.min(Math.max(currentBookIndex, 0), Math.max(trips.length - 1, 0));
  saveCache();
  render();
  setSyncStatus('syncing', 'Removendo...');

  try {
    await postToSheets({ action: 'delete', id: String(id) });
    setSyncStatus('ok', 'Sincronizado');
    showToast('Viagem removida da planilha.');
  } catch (err) {
    setSyncStatus('error', 'Erro ao remover online');
    showToast('Removida localmente.');
  }
}

// Modo Folhear Passaporte
function startPresentation() {
  if (trips.length === 0) {
    showToast('Adicione pelo menos uma viagem antes de folhear.');
    return;
  }
  currentPresentationIndex = 0;
  el.appContainer.classList.add('hidden');
  el.presentationView.classList.remove('hidden');
  updatePresentationPage();
}

function stopPresentation() {
  el.presentationView.classList.add('hidden');
  el.appContainer.classList.remove('hidden');
}

function updatePresentationPage() {
  const trip = trips[currentPresentationIndex];
  el.presentationPage.innerHTML = renderPageHTML(trip, currentPresentationIndex + 1, true);
  el.pageIndicator.textContent = `${currentPresentationIndex + 1} / ${trips.length}`;
}

function nextPage() {
  if (currentPresentationIndex < trips.length - 1) {
    currentPresentationIndex++;
    updatePresentationPage();
  }
}

function prevPage() {
  if (currentPresentationIndex > 0) {
    currentPresentationIndex--;
    updatePresentationPage();
  }
}

// Eventos do Perfil
el.pilotAvatar.addEventListener('click', openProfileModal);
el.pilotAvatar.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    openProfileModal();
  }
});
document.getElementById('btnEditProfile').addEventListener('click', openProfileModal);
document.getElementById('btnCloseProfileModal').addEventListener('click', closeProfileModal);
document.getElementById('btnCancelProfileModal').addEventListener('click', closeProfileModal);
el.profileModal.addEventListener('click', e => {
  if (e.target === el.profileModal) closeProfileModal();
});

el.profilePhotoInput.addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const compressed = await compressImage(file, 320, 0.72);
    pendingProfilePhoto = compressed;
    profilePhotoRemoved = false;
    el.profilePreviewImg.src = compressed;
    el.profilePreviewWrap.classList.remove('hidden');
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById('btnRemoveProfilePhoto').addEventListener('click', () => {
  pendingProfilePhoto = null;
  profilePhotoRemoved = true;
  el.profilePhotoInput.value = '';
  el.profilePreviewWrap.classList.add('hidden');
});

el.profileForm.addEventListener('submit', e => {
  e.preventDefault();
  profile.name = el.profileNameInput.value.trim() || 'Seu Nome';
  profile.bike = el.profileBikeInput.value.trim() || 'Não informada';
  profile.blood = el.profileBloodInput.value || '--';
  if (profilePhotoRemoved) profile.photo = '';
  else if (pendingProfilePhoto) profile.photo = pendingProfilePhoto;

  saveProfileLocal();
  renderProfile();
  closeProfileModal();
  showToast('Perfil atualizado!');
});

// Menu de Configurações
el.btnSettingsMenu.addEventListener('click', e => {
  e.stopPropagation();
  const isOpen = !el.settingsMenu.classList.contains('hidden');
  el.settingsMenu.classList.toggle('hidden', isOpen);
  el.btnSettingsMenu.setAttribute('aria-expanded', String(!isOpen));
});
el.settingsMenu.addEventListener('click', () => {
  el.settingsMenu.classList.add('hidden');
  el.btnSettingsMenu.setAttribute('aria-expanded', 'false');
});
document.addEventListener('click', () => {
  el.settingsMenu.classList.add('hidden');
  el.btnSettingsMenu.setAttribute('aria-expanded', 'false');
});

// Eventos principais
document.getElementById('btnAddTrip').addEventListener('click', () => openModal(null));
document.getElementById('btnCloseModal').addEventListener('click', closeModal);
document.getElementById('btnCancelModal').addEventListener('click', closeModal);
document.getElementById('btnRefresh').addEventListener('click', fetchTripsFromSheets);
document.getElementById('btnPresentation').addEventListener('click', startPresentation);
document.getElementById('btnExitPresentation').addEventListener('click', stopPresentation);
document.getElementById('btnPrevPage').addEventListener('click', prevPage);
document.getElementById('btnNextPage').addEventListener('click', nextPage);
document.getElementById('edgeLeft').addEventListener('click', prevPage);
document.getElementById('edgeRight').addEventListener('click', nextPage);
el.btnBookPrev.addEventListener('click', () => goToBookPage(currentBookIndex - 1));
el.btnBookNext.addEventListener('click', () => goToBookPage(currentBookIndex + 1));

// Cards de resumo: viagens, quilômetros e estados.
document.querySelectorAll('[data-stat-action]').forEach(card => {
  card.addEventListener('click', () => openStatsModal(card.dataset.statAction));
});
document.getElementById('btnCloseStatsModal').addEventListener('click', closeStatsModal);
el.statsModal.addEventListener('click', e => {
  if (e.target === el.statsModal) closeStatsModal();

  const stateButton = e.target.closest('[data-state-uf]');
  if (stateButton) {
    showStateTrips(stateButton.dataset.stateUf);
    return;
  }

  const tripButton = e.target.closest('[data-stats-trip-index]');
  if (tripButton) {
    const index = Number(tripButton.dataset.statsTripIndex);
    closeStatsModal();
    goToBookPage(index);
    el.gridBook.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
});

// Folhear o livro da tela principal arrastando a página.
el.gridBook.addEventListener('pointerdown', e => {
  if (trips.length <= 1 || e.button > 0) return;
  if (e.target.closest('button, a, input, textarea, select, [data-action]')) return;

  bookDrag = {
    pointerId: e.pointerId,
    startX: e.clientX,
    startY: e.clientY,
    lastX: e.clientX,
    startTime: performance.now(),
    direction: null,
    leaf: null,
    leafIndex: null,
    progress: 0,
    cancelled: false
  };
  el.gridBook.setPointerCapture?.(e.pointerId);
});

el.gridBook.addEventListener('pointermove', e => {
  if (!bookDrag || e.pointerId !== bookDrag.pointerId || bookDrag.cancelled) return;

  const dx = e.clientX - bookDrag.startX;
  const dy = e.clientY - bookDrag.startY;
  bookDrag.lastX = e.clientX;

  if (!bookDrag.direction) {
    if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx) * 1.15) {
      bookDrag.cancelled = true;
      return;
    }
    if (Math.abs(dx) < 9 || Math.abs(dx) < Math.abs(dy) * 1.15) return;

    bookDrag.direction = dx < 0 ? 'next' : 'prev';
    bookDrag.leafIndex = bookDrag.direction === 'next' ? currentBookIndex : currentBookIndex - 1;
    bookDrag.leaf = el.gridBook.querySelector(`[data-book-index="${bookDrag.leafIndex}"]`);

    if (!bookDrag.leaf) {
      // Sem página nessa direção: a atual só resiste um pouquinho.
      bookDrag.leafIndex = currentBookIndex;
      bookDrag.leaf = el.gridBook.querySelector(`[data-book-index="${currentBookIndex}"]`);
      bookDrag.blocked = true;
    }
    bookDrag.leaf?.classList.add('is-dragging');
    if (bookDrag.leaf) bookDrag.leaf.style.zIndex = '100';
  }

  if (!bookDrag.leaf) return;
  e.preventDefault();

  const width = Math.max(el.gridBook.clientWidth, 1);
  if (bookDrag.blocked) {
    const resistedAngle = Math.max(-9, Math.min(9, (dx / width) * 28));
    bookDrag.leaf.style.transform = `rotateY(${resistedAngle}deg)`;
    bookDrag.progress = 0;
    return;
  }

  if (bookDrag.direction === 'next') {
    bookDrag.progress = Math.min(1, Math.max(0, -dx / (width * 0.72)));
    bookDrag.leaf.style.transform = `rotateY(${-180 * bookDrag.progress}deg)`;
  } else {
    bookDrag.progress = Math.min(1, Math.max(0, dx / (width * 0.72)));
    bookDrag.leaf.style.transform = `rotateY(${-180 + (180 * bookDrag.progress)}deg)`;
  }
  const showPageBack = bookDrag.progress > 0.5;
  const pageFront = bookDrag.leaf.querySelector('.book-page-front');
  const pageBack = bookDrag.leaf.querySelector('.book-page-back');
  if (pageFront) pageFront.style.visibility = showPageBack ? 'hidden' : 'visible';
  if (pageBack) pageBack.style.visibility = showPageBack ? 'visible' : 'hidden';
  bookDrag.leaf.style.setProperty('--flip-shade', String(Math.sin(bookDrag.progress * Math.PI) * 0.34));
});

function finishBookDrag(e) {
  if (!bookDrag || e.pointerId !== bookDrag.pointerId) return;

  const drag = bookDrag;
  bookDrag = null;
  const dx = drag.lastX - drag.startX;
  const elapsed = Math.max(performance.now() - drag.startTime, 1);
  const velocity = Math.abs(dx) / elapsed;
  const shouldTurn = !drag.cancelled && !drag.blocked && drag.direction &&
    (drag.progress > 0.32 || (Math.abs(dx) > 38 && velocity > 0.45));

  if (Math.abs(dx) > 10) suppressBookClickUntil = Date.now() + 350;
  drag.leaf?.classList.remove('is-dragging');

  requestAnimationFrame(() => {
    if (shouldTurn) {
      const targetIndex = drag.direction === 'next' ? currentBookIndex + 1 : currentBookIndex - 1;
      currentBookIndex = Math.min(Math.max(targetIndex, 0), trips.length - 1);
      updateBookState(drag.leafIndex);
      clearTimeout(bookFlipTimer);
      bookFlipTimer = setTimeout(() => {
        if (!bookDrag) updateBookState();
      }, 620);
    } else {
      updateBookState(drag.leafIndex);
      clearTimeout(bookFlipTimer);
      bookFlipTimer = setTimeout(() => {
        if (!bookDrag) updateBookState();
      }, 620);
    }
  });
}

el.gridBook.addEventListener('pointerup', finishBookDrag);
el.gridBook.addEventListener('pointercancel', finishBookDrag);

document.getElementById('btnExport').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ profile, trips }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'passaporte_moto_grupo_backup.json';
  a.click();
  URL.revokeObjectURL(url);
});

el.tripModal.addEventListener('click', e => {
  if (e.target === el.tripModal) closeModal();
});

el.tripForm.addEventListener('submit', handleSaveTrip);

el.tripPhoto.addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const compressed = await compressImage(file, 720, 0.65);
    pendingPhotoBase64 = compressed;
    photoRemoved = false;
    el.photoPreviewImg.src = compressed;
    el.photoSizeInfo.textContent = `Pronta para envio (~${estimateBase64KB(compressed)} KB)`;
    el.photoPreviewWrap.classList.remove('hidden');
  } catch (err) {
    el.formError.textContent = err.message;
    el.formError.classList.remove('hidden');
  }
});

document.getElementById('btnRemovePhoto').addEventListener('click', () => {
  pendingPhotoBase64 = null;
  existingPhotoUrl = '';
  photoRemoved = true;
  el.tripPhoto.value = '';
  el.photoPreviewWrap.classList.add('hidden');
});

el.gridBook.addEventListener('click', e => {
  if (Date.now() < suppressBookClickUntil) return;
  const target = e.target.closest('[data-action]');
  if (!target) return;
  const action = target.dataset.action;
  const id = target.dataset.id;
  if (action === 'edit') {
    const trip = trips.find(t => String(t.id) === String(id));
    if (trip) openModal(trip);
  } else if (action === 'delete') {
    handleDeleteTrip(id);
  }
});

// Swipe travado no modo Folhear
let touchStartX = 0;
el.presentationView.addEventListener('touchstart', e => {
  touchStartX = e.changedTouches[0].screenX;
}, { passive: true });
el.presentationView.addEventListener('touchend', e => {
  const diff = touchStartX - e.changedTouches[0].screenX;
  if (diff > 45) nextPage();
  if (diff < -45) prevPage();
}, { passive: true });

// Teclado
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (!el.presentationView.classList.contains('hidden')) stopPresentation();
    if (!el.tripModal.classList.contains('hidden')) closeModal();
    if (!el.profileModal.classList.contains('hidden')) closeProfileModal();
    if (!el.statsModal.classList.contains('hidden')) closeStatsModal();
  } else if (!el.presentationView.classList.contains('hidden')) {
    if (e.key === 'ArrowRight') nextPage();
    if (e.key === 'ArrowLeft') prevPage();
  } else if (
    el.tripModal.classList.contains('hidden') &&
    el.profileModal.classList.contains('hidden') &&
    el.statsModal.classList.contains('hidden')
  ) {
    if (e.key === 'ArrowRight') goToBookPage(currentBookIndex + 1);
    if (e.key === 'ArrowLeft') goToBookPage(currentBookIndex - 1);
  }
});

// Inicialização
populateStateSelect();
loadProfile();
loadCache();
fetchTripsFromSheets();
