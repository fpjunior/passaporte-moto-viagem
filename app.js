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
      if (Array.isArray(parsed)) trips = parsed;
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
      trips = res.trips.map(t => ({
        id: String(t.id),
        destination: t.destination || '',
        state: String(t.state || '').toUpperCase(),
        date: t.date ? String(t.date).slice(0, 10) : '',
        km: Number(t.km || 0),
        photoUrl: t.photoUrl || '',
        notes: t.notes || '',
        updatedAt: t.updatedAt || ''
      }));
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
  const uniqueStates = new Set(trips.map(t => (t.state || '').toUpperCase()).filter(Boolean));
  el.statStates.textContent = uniqueStates.size;

  if (trips.length === 0) {
    el.gridBook.innerHTML = `<div class="empty-state">Nenhuma viagem registrada ainda. Clique em <strong>+ Adicionar Viagem</strong> para criar o primeiro carimbo.</div>`;
    return;
  }

  el.gridBook.innerHTML = trips.map((t, idx) => renderPageHTML(t, idx + 1, false)).join('');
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

function openModal(trip = null) {
  el.tripForm.reset();
  el.formError.classList.add('hidden');
  pendingPhotoBase64 = null;
  photoRemoved = false;

  if (trip) {
    el.modalTitle.textContent = 'Editar Viagem / Carimbo';
    el.editingId.value = trip.id;
    el.destination.value = trip.destination || '';
    el.state.value = trip.state || '';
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
  const state = el.state.value.trim().toUpperCase();
  const date = el.date.value;
  const km = Number(el.km.value);
  const notes = el.notes.value.trim();

  if (!destination || !state || !date || isNaN(km)) {
    el.formError.textContent = 'Preencha destino, UF, data e quilometragem.';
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
  if (idx >= 0) trips[idx] = localTrip;
  else trips.push(localTrip);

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

  trips = trips.filter(t => String(t.id) !== String(id));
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
  } else if (!el.presentationView.classList.contains('hidden')) {
    if (e.key === 'ArrowRight') nextPage();
    if (e.key === 'ArrowLeft') prevPage();
  }
});

// Inicialização
loadProfile();
loadCache();
fetchTripsFromSheets();
