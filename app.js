'use strict';

const STORAGE_KEY = 'cookingTimers.v1';

const $ = (id) => document.getElementById(id);

let timers = [];
let editingTimerId = null;
let tickInterval = null;
let toastTimer = null;

function uid() {
  return crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

function loadTimers() {
  try {
    timers = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  } catch {
    timers = [];
  }
  if (!Array.isArray(timers)) timers = [];
}

function saveTimers() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(timers));
}

function showToast(message) {
  const el = $('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function openDialog(id) {
  const d = $(id);
  if (!d) return;
  if (typeof d.showModal === 'function') d.showModal();
  else d.setAttribute('open', '');
}

function closeDialog(id) {
  const d = $(id);
  if (!d) return;
  if (typeof d.close === 'function') d.close();
  else d.removeAttribute('open');
}

function setText(id, v) { const el = $(id); if (el) el.textContent = v; }
function setValue(id, v) { const el = $(id); if (el) el.value = v ?? ''; }

function formatTime(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/* =========================================
   RENDER
========================================= */

function getRemaining(timer) {
  if (timer.status === 'running' && timer.endsAt) {
    return Math.max(0, timer.endsAt - Date.now());
  }
  return Math.max(0, Number(timer.remainingMs) || 0);
}

function getProgress(timer) {
  const total = Number(timer.durationMs) || 1;
  const remaining = getRemaining(timer);
  return Math.min(100, Math.max(0, (1 - remaining / total) * 100));
}

function renderTimers() {
  const list = $('timersList');
  const empty = $('timersEmpty');
  if (!list) return;

  empty?.classList.toggle('hidden', timers.length > 0);

  list.innerHTML = timers.map(timer => {
    const remaining = getRemaining(timer);
    const progress = getProgress(timer);
    const finished = timer.status === 'finished' || remaining <= 0 && timer.status !== 'running' && timer.status !== 'paused' ? timer.status === 'finished' : false;

    let controlLabel = 'Старт';
    let controlClass = 'start';
    let controlAction = 'start';

    if (timer.status === 'running') {
      controlLabel = 'Пауза';
      controlClass = 'pause';
      controlAction = 'pause';
    } else if (timer.status === 'paused') {
      controlLabel = 'Продолжить';
      controlClass = 'start';
      controlAction = 'resume';
    } else if (timer.status === 'finished') {
      controlLabel = 'Заново';
      controlClass = 'start';
      controlAction = 'restart';
    }

    return `
      <article class="timer-card ${timer.status === 'finished' ? 'finished' : ''}" data-timer-id="${timer.id}">
        <div class="timer-top">
          <div class="timer-name">${escapeHTML(timer.name)}</div>
          <div class="timer-actions">
            <button class="row-icon-button" data-edit-timer="${timer.id}" type="button" aria-label="Изменить">✎</button>
            <button class="row-icon-button" data-delete-timer="${timer.id}" type="button" aria-label="Удалить">×</button>
          </div>
        </div>

        <div class="timer-time">${formatTime(remaining)}</div>

        <div class="timer-progress">
          <div class="timer-progress-fill" style="width:${progress}%"></div>
        </div>

        <div class="timer-controls">
          <button class="timer-control ${controlClass}" data-action="${controlAction}" data-timer-action="${timer.id}" type="button">
            ${controlLabel}
          </button>
          <button class="timer-control reset" data-action="reset" data-timer-action="${timer.id}" type="button">
            Сброс
          </button>
        </div>
      </article>
    `;
  }).join('');
}

/* =========================================
   TIMER LOGIC
========================================= */

function startTick() {
  if (tickInterval) return;
  tickInterval = setInterval(() => {
    let changed = false;
    const now = Date.now();

    timers.forEach(timer => {
      if (timer.status === 'running' && timer.endsAt && now >= timer.endsAt) {
        timer.status = 'finished';
        timer.remainingMs = 0;
        changed = true;
        showToast(`⏰ ${timer.name} — готово!`);
        playNotificationSound();
      }
    });

    if (changed) saveTimers();
    renderTimers();
  }, 500);
}

function stopTickIfIdle() {
  const anyRunning = timers.some(t => t.status === 'running');
  if (!anyRunning && tickInterval) {
    clearInterval(tickInterval);
    tickInterval = null;
  }
}

function playNotificationSound() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.9);
    setTimeout(() => ctx.close(), 1200);
  } catch {}
}

function startTimer(id) {
  const timer = timers.find(t => t.id === id);
  if (!timer) return;

  const remaining = getRemaining(timer) || timer.durationMs;
  timer.remainingMs = remaining;
  timer.endsAt = Date.now() + remaining;
  timer.status = 'running';
  saveTimers();
  renderTimers();
  startTick();
}

function pauseTimer(id) {
  const timer = timers.find(t => t.id === id);
  if (!timer) return;

  timer.remainingMs = getRemaining(timer);
  timer.endsAt = null;
  timer.status = 'paused';
  saveTimers();
  renderTimers();
  stopTickIfIdle();
}

function resumeTimer(id) {
  const timer = timers.find(t => t.id === id);
  if (!timer) return;

  timer.endsAt = Date.now() + Math.max(0, Number(timer.remainingMs) || 0);
  timer.status = 'running';
  saveTimers();
  renderTimers();
  startTick();
}

function resetTimer(id) {
  const timer = timers.find(t => t.id === id);
  if (!timer) return;

  timer.remainingMs = timer.durationMs;
  timer.endsAt = null;
  timer.status = 'idle';
  saveTimers();
  renderTimers();
  stopTickIfIdle();
}

function restartTimer(id) {
  const timer = timers.find(t => t.id === id);
  if (!timer) return;

  timer.remainingMs = timer.durationMs;
  timer.endsAt = Date.now() + timer.durationMs;
  timer.status = 'running';
  saveTimers();
  renderTimers();
  startTick();
}

/* =========================================
   DIALOGS
========================================= */

function openTimerDialog(id = null) {
  editingTimerId = id;
  const timer = id ? timers.find(t => t.id === id) : null;

  setText('timerModalTitle', timer ? 'Изменить таймер' : 'Новый таймер');
  $('timerForm')?.reset();

  if (timer) {
    setValue('inputTimerName', timer.name);
    const totalSeconds = Math.round(timer.durationMs / 1000);
    setValue('inputTimerMinutes', Math.floor(totalSeconds / 60));
    setValue('inputTimerSeconds', totalSeconds % 60);
  } else {
    setValue('inputTimerMinutes', 5);
    setValue('inputTimerSeconds', 0);
  }

  openDialog('timerDialog');
}

function saveTimerFromForm(event) {
  event.preventDefault();

  const name = $('inputTimerName').value.trim();
  const minutes = Number($('inputTimerMinutes').value) || 0;
  const seconds = Number($('inputTimerSeconds').value) || 0;
  const durationMs = (minutes * 60 + seconds) * 1000;

  if (!name) {
    showToast('Введи название таймера');
    return;
  }
  if (durationMs <= 0) {
    showToast('Укажи время больше нуля');
    return;
  }

  if (editingTimerId) {
    const timer = timers.find(t => t.id === editingTimerId);
    if (timer) {
      timer.name = name;
      timer.durationMs = durationMs;
      if (timer.status !== 'running') {
        timer.remainingMs = durationMs;
        timer.status = 'idle';
      }
    }
  } else {
    timers.push({
      id: uid(),
      name,
      durationMs,
      remainingMs: durationMs,
      endsAt: null,
      status: 'idle',
      createdAt: new Date().toISOString()
    });
  }

  editingTimerId = null;
  saveTimers();
  closeDialog('timerDialog');
  renderTimers();
  showToast('Сохранено');
}

function deleteTimer(id) {
  if (!confirm('Удалить таймер?')) return;
  timers = timers.filter(t => t.id !== id);
  saveTimers();
  renderTimers();
  stopTickIfIdle();
  showToast('Таймер удалён');
}

/* =========================================
   EVENTS
========================================= */

function bindEvents() {
  $('addTimerBtn')?.addEventListener('click', () => openTimerDialog());
  $('timerForm')?.addEventListener('submit', saveTimerFromForm);

  document.querySelectorAll('[data-preset]').forEach(button => {
    button.addEventListener('click', () => {
      setValue('inputTimerMinutes', Number(button.dataset.preset));
      setValue('inputTimerSeconds', 0);
    });
  });

  document.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target) return;

    if (target.dataset.timerAction) {
      const id = target.dataset.timerAction;
      const action = target.dataset.action;
      if (action === 'start') startTimer(id);
      if (action === 'pause') pauseTimer(id);
      if (action === 'resume') resumeTimer(id);
      if (action === 'reset') resetTimer(id);
      if (action === 'restart') restartTimer(id);
      return;
    }

    if (target.dataset.editTimer) openTimerDialog(target.dataset.editTimer);
    if (target.dataset.deleteTimer) deleteTimer(target.dataset.deleteTimer);

    if (target.hasAttribute('data-close')) {
      const dialog = target.closest('dialog');
      if (dialog?.open) dialog.close();
    }
  });

  document.querySelectorAll('dialog').forEach(dialog => {
    dialog.addEventListener('click', event => {
      if (event.target === dialog) dialog.close();
    });
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) renderTimers();
  });
}

/* =========================================
   INIT
========================================= */

function startApp() {
  loadTimers();

  // При загрузке обновляем статус: если таймер должен был закончиться, пока приложение было закрыто
  let needSave = false;
  const now = Date.now();
  timers.forEach(timer => {
    if (timer.status === 'running' && timer.endsAt && now >= timer.endsAt) {
      timer.status = 'finished';
      timer.remainingMs = 0;
      timer.endsAt = null;
      needSave = true;
    }
  });
  if (needSave) saveTimers();

  bindEvents();
  renderTimers();

  if (timers.some(t => t.status === 'running')) {
    startTick();
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./service-worker.js')
      .catch(error => console.warn('Service worker:', error));
  }
}

document.addEventListener('DOMContentLoaded', startApp);