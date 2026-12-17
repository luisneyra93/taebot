const botsPanel = document.getElementById('bots-panel');
const saldosPanel = document.getElementById('saldos-panel');
const switcherPanel = document.getElementById('switcher-panel');
const txBody = document.getElementById('tx-body');
const txError = document.getElementById('tx-error');
const txMeta = document.getElementById('tx-meta');
const btnRefresh = document.getElementById('btn-refresh');
const btnSaldoStart = document.getElementById('btn-saldo-start');
const btnSaldoStop = document.getElementById('btn-saldo-stop');
const btnSwitcherStart = document.getElementById('btn-switcher-start');
const btnSwitcherStop = document.getElementById('btn-switcher-stop');
const fechaInicio = document.getElementById('fecha-inicio');
const fechaFin = document.getElementById('fecha-fin');
const pageInput = document.getElementById('page');
const limitInput = document.getElementById('limit');
const statsMode = document.getElementById('stats-mode');
const statsTx = document.getElementById('stats-tx');
const statsMonto = document.getElementById('stats-monto');
const statsBot1 = document.getElementById('stats-bot1');
const statsBot2 = document.getElementById('stats-bot2');
const statsBotOp = document.getElementById('stats-botop');
const statsMeta = document.getElementById('stats-meta');
const statsHistory = document.getElementById('stats-history');
const apiTx = document.getElementById('api-tx');
const apiUnidades = document.getElementById('api-unidades');
const apiCajas = document.getElementById('api-cajas');
const apiRango = document.getElementById('api-rango');
const diffTx = document.getElementById('diff-tx');
const diffMonto = document.getElementById('diff-monto');
const diffCoverage = document.getElementById('diff-coverage');
const diffNote = document.getElementById('diff-note');
const compareGrid = document.getElementById('compare-grid');
const gapCard = document.getElementById('gap-card');
const gapBadge = document.getElementById('gap-badge');
const gapSummary = document.getElementById('gap-summary');
const gapStats = document.getElementById('gap-stats');
const gapExplain = document.getElementById('gap-explain');
const gapRejectGroups = document.getElementById('gap-reject-groups');
const gapRejectBody = document.getElementById('gap-reject-body');
const httpErrorsCard = document.getElementById('http-errors-card');
const httpErrorsBadge = document.getElementById('http-errors-badge');
const httpErrorsSummary = document.getElementById('http-errors-summary');
const httpErrorsStats = document.getElementById('http-errors-stats');
const httpErrorsGroupBody = document.getElementById('http-errors-group-body');
const httpErrorsBody = document.getElementById('http-errors-body');
const schedStart = document.getElementById('sched-start');
const schedEnd = document.getElementById('sched-end');
const schedRateBot1 = document.getElementById('sched-rate-bot1');
const schedRateBot2 = document.getElementById('sched-rate-bot2');
const schedRateOp = document.getElementById('sched-rate-op');
const schedSwitcher = document.getElementById('sched-switcher');
const schedSaldos = document.getElementById('sched-saldos');
const schedOperational = document.getElementById('sched-operational');
const txProfileSelect = document.getElementById('tx-profile-select');
const txProfileDesc = document.getElementById('tx-profile-desc');
const scheduleBadge = document.getElementById('schedule-badge');
const scheduleMessage = document.getElementById('schedule-message');
const schedInWindow = document.getElementById('sched-in-window');
const schedWindowActive = document.getElementById('sched-window-active');
const schedLastStart = document.getElementById('sched-last-start');
const schedLastStop = document.getElementById('sched-last-stop');
const btnSchedSave = document.getElementById('btn-sched-save');
const btnSchedEnable = document.getElementById('btn-sched-enable');
const btnSchedDisable = document.getElementById('btn-sched-disable');
const cajasTxBody = document.getElementById('cajas-tx-body');
const cajasTxMeta = document.getElementById('cajas-tx-meta');
const cajasTxError = document.getElementById('cajas-tx-error');
const cajasTxHint = document.getElementById('cajas-tx-hint');
const countdownCard = document.getElementById('countdown-card');
const schedCountdown = document.getElementById('sched-countdown');
const schedCountdownSub = document.getElementById('sched-countdown-sub');
const scheduleAlert = document.getElementById('schedule-alert');

let lastWindowActive = false;
let countdownEndsAt = null;
let countdownTickTimer = null;

fechaFin.value = new Date().toISOString().slice(0, 10);

function formatCountdown(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hh = String(Math.floor(s / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function renderCountdownDisplay(remainingSeconds, { active, sub }) {
  if (schedCountdown) schedCountdown.textContent = formatCountdown(remainingSeconds);
  if (schedCountdownSub) schedCountdownSub.textContent = sub;
  if (countdownCard) {
    countdownCard.classList.toggle('active', !!active);
    countdownCard.classList.toggle('done', !active && remainingSeconds === 0 && sub.includes('termin'));
  }
}

function tickCountdownLocal() {
  if (!countdownEndsAt) return;
  const remaining = Math.max(
    0,
    Math.ceil((countdownEndsAt.getTime() - Date.now()) / 1000),
  );
  renderCountdownDisplay(remaining, {
    active: remaining > 0,
    sub:
      remaining > 0
        ? `Enviando hasta ${countdownEndsAt.toLocaleTimeString('es-MX')}`
        : 'Ventana terminada',
  });
}

function startLocalCountdown(isoEndsAt) {
  countdownEndsAt = isoEndsAt ? new Date(isoEndsAt) : null;
  if (countdownTickTimer) {
    clearInterval(countdownTickTimer);
    countdownTickTimer = null;
  }
  if (!countdownEndsAt || Number.isNaN(countdownEndsAt.getTime())) {
    renderCountdownDisplay(0, { active: false, sub: 'Sin envío activo' });
    return;
  }
  tickCountdownLocal();
  countdownTickTimer = setInterval(tickCountdownLocal, 250);
}

function notifyRunFinished(status) {
  const ended = status?.lastStoppedAt
    ? formatDate(status.lastStoppedAt)
    : new Date().toLocaleString('es-MX');
  const msg = `Corrida terminada. Ya no se envían peticiones. Fin: ${ended}`;
  if (scheduleAlert) {
    scheduleAlert.hidden = false;
    scheduleAlert.textContent = msg;
  }
  renderCountdownDisplay(0, { active: false, sub: 'Envío terminado' });
  try {
    alert('TAEBot: terminó el envío de transacciones.');
  } catch {
    /* ignore */
  }
}

function openNativeTimePicker(input) {
  if (!input) return;
  try {
    if (typeof input.showPicker === 'function') {
      input.showPicker();
      return;
    }
  } catch {
    // Algunos navegadores solo permiten showPicker tras gesto directo.
  }
  input.focus();
  input.click();
}

[schedStart, schedEnd].forEach((input) => {
  if (!input) return;
  input.addEventListener('click', () => openNativeTimePicker(input));
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openNativeTimePicker(input);
    }
  });
});

function activateTab(name) {
  document.querySelectorAll('.tab').forEach((t) => {
    t.classList.toggle('active', t.dataset.tab === name);
  });
  document.querySelectorAll('.tab-panel').forEach((p) => {
    p.classList.toggle('active', p.id === `tab-${name}`);
  });
  // «Actualizar» solo aplica a la vista programada.
  btnRefresh.hidden = name !== 'scheduled';
}

document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => activateTab(tab.dataset.tab));
});

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const msg =
      (data && (data.message || data.error)) ||
      (typeof data === 'string' ? data : res.statusText);
    throw new Error(Array.isArray(msg) ? msg.join(', ') : String(msg));
  }
  return data;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('es-MX');
}

/** Formato API: YYYY-MM-DD HH:mm en hora México. */
function formatApiDateTime(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const get = (type) => parts.find((p) => p.type === type)?.value || '00';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

function renderBots(bots) {
  botsPanel.innerHTML = bots
    .map((bot) => {
      const badgeClass = !bot.enabled
        ? 'off'
        : bot.running
          ? 'on'
          : 'off';
      const badgeText = !bot.enabled
        ? 'EN PAUSA'
        : bot.running
          ? 'ACTIVO'
          : 'DETENIDO';
      const disabledAttr = bot.enabled ? '' : 'disabled';
      return `
    <article class="bot" data-id="${escapeHtml(bot.id)}">
      <div class="bot-head">
        <p class="bot-name">${escapeHtml(bot.name)}</p>
        <span class="badge ${badgeClass}">${badgeText}</span>
      </div>
      <div class="bot-meta">
        <div>Enviadas: <strong data-field="sentCount">${bot.sentCount}</strong></div>
        <div>Última: <strong data-field="lastSentAt">${escapeHtml(
          bot.lastSentAt || '—',
        )}</strong></div>
        <div>Error: <strong data-field="lastError">${escapeHtml(
          bot.lastError || '—',
        )}</strong></div>
        <div class="payload">Payload: <pre data-field="lastPayload">${escapeHtml(
          bot.lastPayload ? JSON.stringify(bot.lastPayload, null, 2) : '—',
        )}</pre></div>
      </div>
      <div class="bot-actions">
        <label>
          Tx / min
          <input type="number" min="1" class="rate-input" value="${bot.ratePerMinute}" ${disabledAttr} />
        </label>
        <button type="button" class="btn" data-action="rate" ${disabledAttr}>Aplicar rate</button>
        <button type="button" class="btn ok" data-action="start" ${disabledAttr}>Iniciar</button>
        <button type="button" class="btn stop" data-action="stop" ${disabledAttr}>Detener</button>
      </div>
    </article>`;
    })
    .join('');
}

function patchBots(bots) {
  for (const bot of bots) {
    const article = botsPanel.querySelector(`.bot[data-id="${bot.id}"]`);
    if (!article) {
      renderBots(bots);
      return;
    }

    const badge = article.querySelector('.badge');
    badge.className = `badge ${!bot.enabled ? 'off' : bot.running ? 'on' : 'off'}`;
    badge.textContent = !bot.enabled
      ? 'EN PAUSA'
      : bot.running
        ? 'ACTIVO'
        : 'DETENIDO';

    article.querySelectorAll('button, input').forEach((el) => {
      el.disabled = !bot.enabled;
    });

    article.querySelector('[data-field="sentCount"]').textContent = String(
      bot.sentCount,
    );
    article.querySelector('[data-field="lastSentAt"]').textContent =
      bot.lastSentAt || '—';
    article.querySelector('[data-field="lastError"]').textContent =
      bot.lastError || '—';
    article.querySelector('[data-field="lastPayload"]').textContent =
      bot.lastPayload ? JSON.stringify(bot.lastPayload, null, 2) : '—';
  }
}

function renderSwitcher(items) {
  const list = Array.isArray(items) ? items : [items];
  switcherPanel.innerHTML = list
    .map((item) => {
      const executed = !!item.lastExecutedAt;
      const pulseClass =
        executed && !item.lastError
          ? 'pulse-ok'
          : item.lastError
            ? 'pulse-err'
            : '';
      const badgeClass = item.enabled === false ? 'off' : item.running ? 'on' : 'off';
      const badgeText =
        item.enabled === false
          ? 'EN PAUSA'
          : item.running
            ? 'ACTIVO'
            : 'DETENIDO';
      return `
    <article class="bot saldo-card ${pulseClass}" data-id="${escapeHtml(item.id)}">
      <div class="bot-head">
        <p class="bot-name">${escapeHtml(item.label)}</p>
        <span class="badge ${badgeClass}">${badgeText}</span>
      </div>
      <div class="saldo-indicator ${executed ? (item.lastError ? 'err' : 'ok') : ''}">
        ${
          executed
            ? item.lastError
              ? 'Último switch con error'
              : 'Se ejecutó switch de proveedores'
            : 'Esperando primer switch'
        }
      </div>
      <div class="bot-meta">
        <div>Activo: <strong data-field="activeId">${escapeHtml(
          item.activeId,
        )}</strong></div>
        <div>Inactivo: <strong data-field="inactiveId">${escapeHtml(
          item.inactiveId,
        )}</strong></div>
        <div>Switches: <strong data-field="switchCount">${item.switchCount}</strong></div>
        <div>Ejecutado: <strong data-field="lastExecutedAt">${escapeHtml(
          formatDate(item.lastExecutedAt),
        )}</strong></div>
        <div>Próximo: <strong data-field="nextRunAt">${escapeHtml(
          formatDate(item.nextRunAt),
        )}</strong></div>
        <div>Error: <strong data-field="lastError">${escapeHtml(
          item.lastError || '—',
        )}</strong></div>
        <div class="payload">Últimos PUT: <pre data-field="lastPayloads">${escapeHtml(
          item.lastPayloads?.length
            ? JSON.stringify(item.lastPayloads, null, 2)
            : '—',
        )}</pre></div>
      </div>
    </article>`;
    })
    .join('');
}

function patchSwitcher(items) {
  const list = Array.isArray(items) ? items : [items];
  for (const item of list) {
    const article = switcherPanel.querySelector(`.bot[data-id="${item.id}"]`);
    if (!article) {
      renderSwitcher(list);
      return;
    }

    article.querySelector('.bot-name').textContent = item.label;
    const badge = article.querySelector('.badge');
    badge.className = `badge ${
      item.enabled === false ? 'off' : item.running ? 'on' : 'off'
    }`;
    badge.textContent =
      item.enabled === false
        ? 'EN PAUSA'
        : item.running
          ? 'ACTIVO'
          : 'DETENIDO';

    const executed = !!item.lastExecutedAt;
    const indicator = article.querySelector('.saldo-indicator');
    indicator.className = `saldo-indicator ${
      executed ? (item.lastError ? 'err' : 'ok') : ''
    }`;
    indicator.textContent = executed
      ? item.lastError
        ? 'Último switch con error'
        : 'Se ejecutó switch de proveedores'
      : 'Esperando primer switch';

    article.classList.remove('pulse-ok', 'pulse-err');
    if (executed && !item.lastError) article.classList.add('pulse-ok');
    if (item.lastError) article.classList.add('pulse-err');

    article.querySelector('[data-field="activeId"]').textContent = String(
      item.activeId,
    );
    article.querySelector('[data-field="inactiveId"]').textContent = String(
      item.inactiveId,
    );
    article.querySelector('[data-field="switchCount"]').textContent = String(
      item.switchCount,
    );
    article.querySelector('[data-field="lastExecutedAt"]').textContent =
      formatDate(item.lastExecutedAt);
    article.querySelector('[data-field="nextRunAt"]').textContent = formatDate(
      item.nextRunAt,
    );
    article.querySelector('[data-field="lastError"]').textContent =
      item.lastError || '—';
    article.querySelector('[data-field="lastPayloads"]').textContent =
      item.lastPayloads?.length
        ? JSON.stringify(item.lastPayloads, null, 2)
        : '—';
  }
}

function renderSaldos(items) {
  saldosPanel.innerHTML = items
    .map((item) => {
      const executed = !!item.lastExecutedAt;
      const ok = executed && !item.lastError;
      const pulseClass = ok ? 'pulse-ok' : item.lastError ? 'pulse-err' : '';
      return `
    <article class="bot saldo-card ${pulseClass}" data-id="${escapeHtml(item.id)}">
      <div class="bot-head">
        <p class="bot-name">${escapeHtml(item.name)} (idCliente ${item.idCliente})</p>
        <span class="badge ${
          item.enabled === false ? 'off' : item.running ? 'on' : 'off'
        }">${
          item.enabled === false
            ? 'EN PAUSA'
            : item.running
              ? 'ACTIVO'
              : 'DETENIDO'
        }</span>
      </div>
      <div class="saldo-indicator ${executed ? (item.lastError ? 'err' : 'ok') : ''}">
        ${
          executed
            ? item.lastError
              ? 'Última ejecución con error'
              : 'Se ejecutó asignación'
            : 'Aún sin ejecuciones'
        }
      </div>
      <div class="bot-meta">
        <div>Ejecuciones: <strong data-field="sentCount">${item.sentCount}</strong></div>
        <div>Último monto: <strong data-field="lastMonto">${escapeHtml(
          item.lastMonto != null ? item.lastMonto : '—',
        )}</strong></div>
        <div>Ejecutado: <strong data-field="lastExecutedAt">${escapeHtml(
          formatDate(item.lastExecutedAt),
        )}</strong></div>
        <div>Próxima: <strong data-field="nextRunAt">${escapeHtml(
          formatDate(item.nextRunAt),
        )}</strong></div>
        <div>Error: <strong data-field="lastError">${escapeHtml(
          item.lastError || '—',
        )}</strong></div>
        <div class="payload">Payload: <pre data-field="lastPayload">${escapeHtml(
          item.lastPayload ? JSON.stringify(item.lastPayload, null, 2) : '—',
        )}</pre></div>
      </div>
    </article>`;
    })
    .join('');
}

function patchSaldos(items) {
  for (const item of items) {
    const article = saldosPanel.querySelector(`.bot[data-id="${item.id}"]`);
    if (!article) {
      renderSaldos(items);
      return;
    }

    const badge = article.querySelector('.badge');
    badge.className = `badge ${
      item.enabled === false ? 'off' : item.running ? 'on' : 'off'
    }`;
    badge.textContent =
      item.enabled === false
        ? 'EN PAUSA'
        : item.running
          ? 'ACTIVO'
          : 'DETENIDO';

    const executed = !!item.lastExecutedAt;
    const indicator = article.querySelector('.saldo-indicator');
    indicator.className = `saldo-indicator ${
      executed ? (item.lastError ? 'err' : 'ok') : ''
    }`;
    indicator.textContent = executed
      ? item.lastError
        ? 'Última ejecución con error'
        : 'Se ejecutó asignación'
      : 'Aún sin ejecuciones';

    article.classList.remove('pulse-ok', 'pulse-err');
    if (executed && !item.lastError) article.classList.add('pulse-ok');
    if (item.lastError) article.classList.add('pulse-err');

    article.querySelector('[data-field="sentCount"]').textContent = String(
      item.sentCount,
    );
    article.querySelector('[data-field="lastMonto"]').textContent =
      item.lastMonto != null ? String(item.lastMonto) : '—';
    article.querySelector('[data-field="lastExecutedAt"]').textContent =
      formatDate(item.lastExecutedAt);
    article.querySelector('[data-field="nextRunAt"]').textContent = formatDate(
      item.nextRunAt,
    );
    article.querySelector('[data-field="lastError"]').textContent =
      item.lastError || '—';
    article.querySelector('[data-field="lastPayload"]').textContent =
      item.lastPayload ? JSON.stringify(item.lastPayload, null, 2) : '—';
  }
}

function normalizeRows(data) {
  if (Array.isArray(data)) return { rows: data, total: data.length };
  if (!data || typeof data !== 'object') return { rows: [], total: 0 };
  if (Array.isArray(data.data)) {
    return { rows: data.data, total: data.total ?? data.data.length };
  }
  if (Array.isArray(data.transacciones)) {
    return {
      rows: data.transacciones,
      total: data.total ?? data.transacciones.length,
    };
  }
  return { rows: [], total: 0 };
}

function resolveSku(row) {
  if (typeof row.sku === 'string' && row.sku) return row.sku;
  if (row.sku && typeof row.sku === 'object' && row.sku.sku) return row.sku.sku;
  if (row.payload && row.payload.sku) return row.payload.sku;
  if (row.respuestaSaleRequest && row.respuestaSaleRequest.sku) {
    return row.respuestaSaleRequest.sku;
  }
  return '—';
}

function resolveMonto(row) {
  if (row.unidadesTAE != null && row.unidadesTAE !== '') return row.unidadesTAE;
  if (row.sku && typeof row.sku === 'object' && row.sku.monto != null) {
    return row.sku.monto;
  }
  if (row.payload && row.payload.monto != null) return row.payload.monto;
  if (row.respuestaSaleRequest && row.respuestaSaleRequest.monto != null) {
    return row.respuestaSaleRequest.monto;
  }
  return '—';
}

function resolveMarca(row) {
  return (
    (row.sku &&
      row.sku.categoria &&
      row.sku.categoria.marca &&
      row.sku.categoria.marca.descripcion) ||
    '—'
  );
}

function renderTransactions(data) {
  const { rows, total } = normalizeRows(data);
  txMeta.hidden = false;
  txMeta.textContent = `Mostrando ${rows.length} de ${total} transacciones`;

  if (!rows.length) {
    txBody.innerHTML =
      '<tr><td colspan="10" class="muted">Sin transacciones en el rango.</td></tr>';
    return;
  }

  txBody.innerHTML = rows
    .map((row) => {
      const fecha = formatDate(row.fhRegistro);
      const caja = (row.caja && row.caja.nombre) || '—';
      const referencia = row.referencia || '—';
      const skuCode = resolveSku(row);
      const marca = resolveMarca(row);
      const monto = resolveMonto(row);
      const externalId =
        row.externalId || (row.payload && row.payload.idExterna) || '—';
      const trn =
        row.trn ||
        (row.respuestaSaleRequest && row.respuestaSaleRequest.trn) ||
        '—';
      const estatus = row.codigo || '—';
      const error = row.mensajeError || '—';
      const estatusClass =
        row.estatus === 1 || row.estatus === '1' ? 'ok-text' : 'err-text';

      return `<tr>
        <td>${escapeHtml(fecha)}</td>
        <td>${escapeHtml(caja)}</td>
        <td>${escapeHtml(referencia)}</td>
        <td>${escapeHtml(skuCode)}</td>
        <td>${escapeHtml(marca)}</td>
        <td>${escapeHtml(monto)}</td>
        <td>${escapeHtml(externalId)}</td>
        <td>${escapeHtml(trn)}</td>
        <td class="${estatusClass}">${escapeHtml(estatus)}</td>
        <td>${escapeHtml(error)}</td>
      </tr>`;
    })
    .join('');
}

async function loadBots({ patch = false } = {}) {
  const bots = await api('/api/bots');
  if (patch && botsPanel.children.length) {
    patchBots(bots);
  } else {
    renderBots(bots);
  }
}

async function loadSwitcher({ patch = false } = {}) {
  const item = await api('/api/switcher');
  if (patch && switcherPanel.children.length) {
    patchSwitcher(item);
  } else {
    renderSwitcher(item);
  }
}

async function loadSaldos({ patch = false } = {}) {
  const items = await api('/api/saldos');
  if (patch && saldosPanel.children.length) {
    patchSaldos(items);
  } else {
    renderSaldos(items);
  }
}

async function loadTransactions() {
  txError.hidden = true;
  try {
    const data = await api('/api/transacciones', {
      method: 'POST',
      body: JSON.stringify({
        fechaInicio: fechaInicio.value,
        fechaFin: fechaFin.value,
        page: Number(pageInput.value) || 1,
        limit: Number(limitInput.value) || 20,
      }),
    });
    renderTransactions(data);
  } catch (error) {
    txError.hidden = false;
    txError.textContent = error.message || String(error);
    txBody.innerHTML =
      '<tr><td colspan="10" class="muted">No se pudo cargar el listado.</td></tr>';
  }
}

botsPanel.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const article = button.closest('.bot');
  const id = article?.dataset.id;
  if (!id) return;

  const action = button.dataset.action;
  button.disabled = true;
  try {
    if (action === 'start') {
      await api(`/api/bots/${id}/start`, { method: 'POST' });
    } else if (action === 'stop') {
      await api(`/api/bots/${id}/stop`, { method: 'POST' });
    } else if (action === 'rate') {
      const rate = Number(article.querySelector('.rate-input').value);
      await api(`/api/bots/${id}/rate`, {
        method: 'PUT',
        body: JSON.stringify({ ratePerMinute: rate }),
      });
    }
    await loadBots({ patch: true });
    await loadRuns();
  } catch (error) {
    alert(error.message || String(error));
  } finally {
    button.disabled = false;
  }
});

btnSwitcherStart.addEventListener('click', async () => {
  btnSwitcherStart.disabled = true;
  try {
    await api('/api/switcher/start', { method: 'POST' });
    await loadSwitcher({ patch: true });
  } catch (error) {
    alert(error.message || String(error));
  } finally {
    btnSwitcherStart.disabled = false;
  }
});

btnSwitcherStop.addEventListener('click', async () => {
  btnSwitcherStop.disabled = true;
  try {
    await api('/api/switcher/stop', { method: 'POST' });
    await loadSwitcher({ patch: true });
  } catch (error) {
    alert(error.message || String(error));
  } finally {
    btnSwitcherStop.disabled = false;
  }
});

btnSaldoStart.addEventListener('click', async () => {
  btnSaldoStart.disabled = true;
  try {
    await api('/api/saldos/start', { method: 'POST' });
    await loadSaldos({ patch: true });
  } catch (error) {
    alert(error.message || String(error));
  } finally {
    btnSaldoStart.disabled = false;
  }
});

btnSaldoStop.addEventListener('click', async () => {
  btnSaldoStop.disabled = true;
  try {
    await api('/api/saldos/stop', { method: 'POST' });
    await loadSaldos({ patch: true });
  } catch (error) {
    alert(error.message || String(error));
  } finally {
    btnSaldoStop.disabled = false;
  }
});

function money(n) {
  return `$${Number(n || 0).toLocaleString('es-MX')}`;
}

let runsCache = { current: null, history: [] };
let selectedRunId = null;
/** Totales del API por-cajas para la corrida seleccionada (si ya se consultó). */
let selectedRunApiTotals = null;

function findRunById(runId) {
  if (!runId) return null;
  if (runsCache.current?.id === runId) return runsCache.current;
  return (runsCache.history || []).find((r) => r.id === runId) || null;
}

function clearCompareApi() {
  if (apiTx) apiTx.textContent = '—';
  if (apiUnidades) apiUnidades.textContent = '—';
  if (apiCajas) apiCajas.textContent = '—';
  if (apiRango) apiRango.textContent = 'Pulsa Ver en una corrida';
  if (diffTx) {
    diffTx.textContent = '—';
    diffTx.classList.remove('ok-text', 'err-text');
  }
  if (diffMonto) {
    diffMonto.textContent = '—';
    diffMonto.classList.remove('ok-text', 'err-text');
  }
  if (diffCoverage) diffCoverage.textContent = '—';
  if (diffNote) diffNote.textContent = 'Sin comparación aún';
  if (compareGrid) compareGrid.classList.remove('has-api');
  if (gapCard) gapCard.hidden = true;
  renderHttpErrors(null);
}

function normalizeErrorKey(message) {
  const raw = String(message || 'error desconocido').trim();
  // Agrupa timeouts/socket muy parecidos
  return raw
    .replace(/\d{10,}/g, '#')
    .replace(/BOT\d+/gi, 'BOT…')
    .slice(0, 220);
}

function renderHttpErrors(run) {
  if (!httpErrorsCard) return;
  const outcomes = Array.isArray(run?.outcomes) ? run.outcomes : [];
  const errors = outcomes.filter((o) => o.codigo === 'HTTP_ERROR');
  const count = Number(run?.errorCount) || errors.length;

  if (!run || count <= 0) {
    httpErrorsCard.hidden = true;
    return;
  }

  httpErrorsCard.hidden = false;
  if (httpErrorsBadge) {
    httpErrorsBadge.className = 'badge off';
    httpErrorsBadge.textContent = String(count);
  }
  if (httpErrorsSummary) {
    httpErrorsSummary.textContent = `${count} fallos de red/HTTP (no entraron al conteo de tx enviadas). Agrupados por mensaje:`;
  }

  const groups = new Map();
  for (const err of errors) {
    const key = normalizeErrorKey(err.message);
    const prev = groups.get(key) || { count: 0, sample: err.message, lastAt: err.at };
    prev.count += 1;
    if (err.at > prev.lastAt) {
      prev.lastAt = err.at;
      prev.sample = err.message;
    }
    groups.set(key, prev);
  }

  const ranked = Array.from(groups.values()).sort((a, b) => b.count - a.count);
  if (httpErrorsStats) {
    httpErrorsStats.innerHTML = ranked
      .slice(0, 6)
      .map(
        (g) =>
          `<div class="chip"><strong>${g.count}</strong><span>${escapeHtml(
            g.sample.slice(0, 48),
          )}${g.sample.length > 48 ? '…' : ''}</span></div>`,
      )
      .join('');
  }
  if (httpErrorsGroupBody) {
    httpErrorsGroupBody.innerHTML = ranked
      .map(
        (g) => `<tr>
        <td><strong class="err-text">${g.count}</strong></td>
        <td class="err-text">${escapeHtml(g.sample)}</td>
      </tr>`,
      )
      .join('');
  }
  if (httpErrorsBody) {
    const latest = errors.slice(-40).reverse();
    httpErrorsBody.innerHTML = latest
      .map(
        (o) => `<tr>
        <td>${escapeHtml(o.botId)}</td>
        <td class="err-text">${escapeHtml(o.message || '—')}</td>
        <td>${escapeHtml(formatDate(o.at))}</td>
      </tr>`,
      )
      .join('');
  }
}

function groupByCodigoMessage(rows) {
  const map = new Map();
  for (const o of rows) {
    const key = `${o.codigo}||${normalizeErrorKey(o.message || '(sin mensaje)')}`;
    const prev = map.get(key) || {
      count: 0,
      codigo: o.codigo,
      message: o.message || '(sin mensaje)',
    };
    prev.count += 1;
    if ((o.message || '').length > (prev.message || '').length) {
      prev.message = o.message;
    }
    map.set(key, prev);
  }
  return Array.from(map.values()).sort((a, b) => b.count - a.count);
}

function renderGapAnalysis(run, apiTotals, apiRows) {
  if (!gapCard || !run || !apiTotals) {
    if (gapCard) gapCard.hidden = true;
    return;
  }

  const outcomes = Array.isArray(run.outcomes) ? run.outcomes : [];
  const apiIds = new Set(
    (apiRows || [])
      .map((r) => r.externalId)
      .filter((id) => id != null && String(id).trim() !== ''),
  );

  const httpOk = outcomes.filter((o) => o.codigo !== 'HTTP_ERROR');
  // Todas las respuestas de negocio cuentan; la diferencia es solo “no están en por-cajas”.
  const missing = httpOk.filter(
    (o) => o.externalId && o.externalId !== '—' && !apiIds.has(o.externalId),
  );
  const byCodigo = {};
  for (const o of missing) {
    byCodigo[o.codigo] = (byCodigo[o.codigo] || 0) + 1;
  }

  const botTx = Number(run.txCount) || 0;
  const apiCount = Number(apiTotals.totalTransacciones) || 0;
  const diff = botTx - apiCount;

  gapCard.hidden = false;
  if (gapBadge) {
    gapBadge.className = `badge ${missing.length ? 'off' : 'on'}`;
    gapBadge.textContent = missing.length
      ? `${missing.length} NO EN POR-CAJAS`
      : 'CUADRA';
  }
  if (gapSummary) {
    gapSummary.textContent = `Diferencia Bot−API = ${diff} (bot ${botTx} − API ${apiCount}). Códigos 00/NA/01/02/… todos cuentan como enviadas. Faltan ${missing.length} externalId en por-cajas.`;
  }
  if (gapExplain) {
    gapExplain.innerHTML = `
      <div class="gap-explain-box">
        <p><strong>Cómo se cuenta ahora</strong></p>
        <ol>
          <li><strong>00, NA, 01, 02 u otro código:</strong> cuentan como tx enviada del bot (ya no se tratan como “rechazo”).</li>
          <li><strong>Diferencia / no en por-cajas (${missing.length}):</strong> el bot tiene el externalId con su código, pero <code>por-cajas</code> no lo devolvió en ese rango/cajas.</li>
          <li><strong>Errores HTTP (${run.errorCount ?? 0}):</strong> timeout/red — no cuentan como enviadas; van en la card Errores HTTP.</li>
        </ol>
      </div>
    `;
  }
  if (gapStats) {
    const codigoChips = Object.entries(byCodigo)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(
        ([code, n]) =>
          `<div class="chip"><strong>${n}</strong><span>código ${escapeHtml(
            code,
          )}</span></div>`,
      )
      .join('');
    gapStats.innerHTML = `
      <div class="chip"><strong>${diff}</strong><span>Diff Bot − API</span></div>
      <div class="chip"><strong>${missing.length}</strong><span>No en por-cajas</span></div>
      <div class="chip"><strong>${run.okCount ?? botTx}</strong><span>Con código (cuentan)</span></div>
      <div class="chip"><strong>${run.errorCount ?? 0}</strong><span>Errores HTTP</span></div>
      ${codigoChips}
    `;
  }

  const missingGroups = groupByCodigoMessage(missing);
  if (gapRejectGroups) {
    if (!outcomes.length) {
      gapRejectGroups.innerHTML =
        '<tr><td colspan="3" class="muted">Esta corrida no tiene outcomes guardados.</td></tr>';
    } else if (!missingGroups.length) {
      gapRejectGroups.innerHTML =
        '<tr><td colspan="3" class="muted">Nada faltante en por-cajas.</td></tr>';
    } else {
      gapRejectGroups.innerHTML = missingGroups
        .map(
          (g) => `<tr>
          <td><strong>${g.count}</strong></td>
          <td>${escapeHtml(g.codigo)}</td>
          <td>${escapeHtml(g.message)}</td>
        </tr>`,
        )
        .join('');
    }
  }
  if (gapRejectBody) {
    const sample = missing.slice(0, 120);
    gapRejectBody.innerHTML = sample.length
      ? sample
          .map(
            (o) => `<tr>
            <td>${escapeHtml(o.externalId)}</td>
            <td>${escapeHtml(o.botId)}</td>
            <td>${escapeHtml(o.codigo)}</td>
            <td>${escapeHtml(o.monto)}</td>
            <td>${escapeHtml(o.message || '—')}</td>
            <td>${escapeHtml(formatDate(o.at))}</td>
          </tr>`,
          )
          .join('')
      : '<tr><td colspan="6" class="muted">Sin faltantes.</td></tr>';
  }
}

function signed(n) {
  const v = Number(n) || 0;
  if (v > 0) return `+${v.toLocaleString('es-MX')}`;
  return v.toLocaleString('es-MX');
}

function renderCompareApi(run, apiTotals) {
  if (!apiTotals) {
    clearCompareApi();
    return;
  }

  const botTx = Number(run?.txCount) || 0;
  const botMonto = Number(run?.totalMonto) || 0;
  const apiCount = Number(apiTotals.totalTransacciones) || 0;
  const apiUnits = Number(apiTotals.totalUnidadesTAE) || 0;
  const dTx = botTx - apiCount;
  const dMonto = botMonto - apiUnits;
  const coverage =
    botTx > 0 ? `${((apiCount / botTx) * 100).toFixed(1)}%` : '—';

  if (apiTx) apiTx.textContent = String(apiCount);
  if (apiUnidades) apiUnidades.textContent = apiUnits.toLocaleString('es-MX');
  if (apiCajas) {
    apiCajas.textContent = Array.isArray(apiTotals.idCajas)
      ? apiTotals.idCajas.join(', ')
      : '—';
  }
  if (apiRango) {
    apiRango.textContent = apiTotals.rangoLabel || '—';
  }
  if (diffTx) {
    diffTx.textContent = signed(dTx);
    diffTx.classList.toggle('ok-text', dTx === 0);
    diffTx.classList.toggle('err-text', dTx !== 0);
  }
  if (diffMonto) {
    diffMonto.textContent = signed(dMonto);
    diffMonto.classList.toggle('ok-text', dMonto === 0);
    diffMonto.classList.toggle('err-text', dMonto !== 0);
  }
  if (diffCoverage) diffCoverage.textContent = `API / Bot = ${coverage}`;
  if (diffNote) {
    if (dTx === 0 && dMonto === 0) {
      diffNote.textContent = 'Bot y API cuadran';
    } else if (dTx > 0) {
      diffNote.textContent = `${dTx} tx enviadas por el bot no aparecen en API`;
    } else if (dTx < 0) {
      diffNote.textContent = `API tiene ${Math.abs(dTx)} tx de más vs el bot`;
    } else {
      diffNote.textContent = 'Tx iguales; difiere monto / u.TAE';
    }
  }
  if (compareGrid) compareGrid.classList.add('has-api');
}

function displayRunStats(run, { apiTotals = null, selected = false } = {}) {
  if (!run) {
    statsMode.className = 'badge off';
    statsMode.textContent = 'SIN CORRIDA';
    statsTx.textContent = '0';
    statsMonto.textContent = '$0';
    statsBot1.textContent = '0 tx · $0';
    statsBot2.textContent = '0 tx · $0';
    if (statsBotOp) statsBotOp.textContent = '0 tx · $0';
    statsMeta.textContent =
      'Inicia un bot o activa el modo programado para abrir una corrida.';
    clearCompareApi();
    return;
  }

  const byBot = run.byBot || {};

  statsMode.className = `badge ${run.active ? 'on' : 'off'}`;
  statsMode.textContent = `${String(run.mode || '').toUpperCase()}${
    run.active ? ' · ACTIVA' : selected ? ' · SELECCIONADA' : ' · CERRADA'
  }`;
  // Panel Bot: siempre lo que envió el bot (no mezclar con API).
  statsTx.textContent = String(run.txCount ?? 0);
  statsMonto.textContent = money(run.totalMonto ?? 0);
  statsBot1.textContent = `${byBot.bot1?.txCount ?? 0} tx · ${money(
    byBot.bot1?.totalMonto,
  )}`;
  statsBot2.textContent = `${byBot.bot2?.txCount ?? 0} tx · ${money(
    byBot.bot2?.totalMonto,
  )}`;
  if (statsBotOp) {
    let opTx = 0;
    let opMonto = 0;
    for (const [id, totals] of Object.entries(byBot)) {
      if (!String(id).startsWith('op')) continue;
      opTx += totals?.txCount || 0;
      opMonto += totals?.totalMonto || 0;
    }
    statsBotOp.textContent = `${opTx} tx · ${money(opMonto)}`;
  }
  const codigos = run.byCodigo
    ? Object.entries(run.byCodigo)
        .map(([c, n]) => `${c}:${n}`)
        .join(' · ')
    : '—';
  statsMeta.textContent = `Corrida ${run.id} · Inicio: ${formatDate(
    run.startedAt,
  )}${run.endedAt ? ` · Fin: ${formatDate(run.endedAt)}` : ''} · códigos ${
    codigos || '—'
  } · errores HTTP: ${run.errorCount ?? '—'}`;

  renderHttpErrors(run);
  renderCompareApi(run, apiTotals);
}

function runRowHtml(run) {
  const endIso = run.endedAt || new Date().toISOString();
  const selected = selectedRunId === run.id;
  return `<tr class="${selected ? 'run-selected' : ''}">
      <td>${escapeHtml(run.mode)}${run.active ? ' · activa' : ''}</td>
      <td>${escapeHtml(formatDate(run.startedAt))}</td>
      <td>${escapeHtml(formatDate(run.endedAt))}</td>
      <td>${run.txCount}</td>
      <td>${escapeHtml(money(run.totalMonto))}</td>
      <td>
        <button
          type="button"
          class="btn btn-sm${selected ? ' primary' : ''}"
          data-action="ver-corrida"
          data-run-id="${escapeHtml(run.id)}"
          data-start="${escapeHtml(run.startedAt)}"
          data-end="${escapeHtml(endIso)}"
        >Ver</button>
      </td>
    </tr>`;
}

function renderRuns(overview) {
  runsCache = {
    current: overview?.current || null,
    history: overview?.history || [],
  };

  const current = runsCache.current;
  const history = runsCache.history;
  const rows = [];
  if (current?.active) rows.push(current);
  for (const run of history) {
    if (current?.active && run.id === current.id) continue;
    rows.push(run);
  }

  if (!rows.length) {
    statsHistory.innerHTML =
      '<tr><td colspan="6" class="muted">Sin corridas aún.</td></tr>';
  } else {
    statsHistory.innerHTML = rows.map(runRowHtml).join('');
  }

  // Preferir corrida seleccionada; si no hay, la activa; si no, la última del historial.
  let runToShow = selectedRunId ? findRunById(selectedRunId) : null;
  if (selectedRunId && !runToShow) {
    // La selección ya no está en cache; limpiar API totals huérfanos.
    selectedRunId = null;
    selectedRunApiTotals = null;
  }
  if (!runToShow && current?.active) {
    runToShow = current;
  }
  if (!runToShow && history[0]) {
    runToShow = history[0];
  }

  const apiTotals =
    runToShow && selectedRunId === runToShow.id ? selectedRunApiTotals : null;
  displayRunStats(runToShow, {
    apiTotals,
    selected: !!(runToShow && selectedRunId === runToShow.id),
  });
}

function selectRun(runId) {
  selectedRunId = runId || null;
  selectedRunApiTotals = null;
  renderRuns(runsCache);
}

function renderCajasTransactions(data, rangeLabel) {
  const rows = Array.isArray(data?.data) ? data.data : [];
  const totalTx = data?.totalTransacciones ?? rows.length;
  const totalU = data?.totalUnidadesTAE ?? '—';
  const cajas = Array.isArray(data?.idCajas) ? data.idCajas.join(', ') : '—';

  cajasTxMeta.hidden = false;
  cajasTxMeta.textContent = `${rangeLabel} · ${totalTx} tx · ${totalU} u. TAE · cajas: ${cajas}`;
  cajasTxHint.hidden = true;

  if (!rows.length) {
    cajasTxBody.innerHTML =
      '<tr><td colspan="8" class="muted">Sin transacciones en esa corrida.</td></tr>';
    return;
  }

  cajasTxBody.innerHTML = rows
    .map((row) => {
      const fecha = formatDate(row.fhRegistro);
      const caja =
        (row.caja && (row.caja.nombre || row.caja.id)) || row.idCaja || '—';
      const skuCode = resolveSku(row);
      const codigo = row.codigo || '—';
      const codigoClass = codigo === '00' ? 'ok-text' : 'err-text';
      return `<tr>
        <td>${escapeHtml(fecha)}</td>
        <td>${escapeHtml(caja)}</td>
        <td>${escapeHtml(row.externalId || '—')}</td>
        <td>${escapeHtml(skuCode)}</td>
        <td>${escapeHtml(row.unidadesTAE ?? '—')}</td>
        <td>${escapeHtml(row.montoCliente ?? '—')}</td>
        <td>${escapeHtml(row.referencia || '—')}</td>
        <td class="${codigoClass}">${escapeHtml(codigo)}</td>
      </tr>`;
    })
    .join('');
}

async function loadPorCajasForRun({ startedAt, endedAt, runId }) {
  // por-cajas ya no se consulta: la respuesta llena la memoria del proceso.
  if (runId) {
    selectRun(runId);
  }
  activateTab('scheduled');
  selectedRunApiTotals = null;
  if (cajasTxError) cajasTxError.hidden = true;
  if (cajasTxMeta) {
    cajasTxMeta.hidden = false;
    cajasTxMeta.textContent =
      'Consulta por-cajas desactivada. Se muestran solo los totales de la corrida.';
  }
  if (cajasTxBody) {
    cajasTxBody.innerHTML =
      '<tr><td colspan="8" class="muted">El listado por-cajas ya no se pide.</td></tr>';
  }
  if (cajasTxHint) cajasTxHint.hidden = true;
  const run = runId ? findRunById(runId) : null;
  if (run) {
    displayRunStats(run, { selected: true });
  }
  if (gapCard) gapCard.hidden = true;
  void startedAt;
  void endedAt;
}

async function loadRuns() {
  const overview = await api('/api/runs');
  renderRuns(overview);
}

function applyScheduleStatus(status) {
  scheduleBadge.className = `badge ${status.enabled ? 'on' : 'off'}`;
  scheduleBadge.textContent = status.enabled ? 'PROGRAMADO ON' : 'OFF';
  scheduleMessage.textContent = status.message || '';
  schedInWindow.textContent = status.inWindow ? 'Sí' : 'No';
  schedWindowActive.textContent = status.windowActive ? 'Sí' : 'No';
  schedLastStart.textContent = formatDate(status.lastStartedAt);
  schedLastStop.textContent = formatDate(status.lastStoppedAt);

  const wasActive = lastWindowActive;
  const isActive = !!status.windowActive;
  lastWindowActive = isActive;

  if (isActive) {
    if (scheduleAlert) {
      scheduleAlert.hidden = true;
      scheduleAlert.textContent = '';
    }
    startLocalCountdown(status.windowEndsAt);
    const rem = Number(status.remainingSeconds) || 0;
    renderCountdownDisplay(rem, {
      active: true,
      sub: `Enviando hasta ${status.endTime || '—'}`,
    });
  } else {
    if (countdownTickTimer) {
      clearInterval(countdownTickTimer);
      countdownTickTimer = null;
    }
    countdownEndsAt = null;
    if (wasActive && !isActive) {
      notifyRunFinished(status);
    } else if (!status.enabled) {
      renderCountdownDisplay(0, { active: false, sub: 'Programación desactivada' });
    } else {
      renderCountdownDisplay(0, {
        active: false,
        sub: status.message || 'Esperando ventana',
      });
    }
  }
}

function fillScheduleForm(status) {
  schedStart.value = status.startTime || '09:00';
  schedEnd.value = status.endTime || '18:00';
  schedRateBot1.value = status.rates?.bot1 ?? 6;
  schedRateBot2.value = status.rates?.bot2 ?? 6;
  if (schedRateOp) {
    schedRateOp.value = status.rates?.operational ?? status.rates?.bot1 ?? 6;
  }
  schedSwitcher.checked = status.includeSwitcher !== false;
  schedSaldos.checked = status.includeSaldos !== false;
  if (schedOperational) {
    schedOperational.checked = status.includeOperational !== false;
  }
  applyScheduleStatus(status);
}

async function loadSchedule({ syncForm = false } = {}) {
  const status = await api('/api/schedule');
  if (syncForm) fillScheduleForm(status);
  else applyScheduleStatus(status);
  return status;
}

function schedulePayload(extra = {}) {
  return {
    startTime: schedStart.value,
    endTime: schedEnd.value,
    rates: {
      bot1: Number(schedRateBot1.value) || 6,
      bot2: Number(schedRateBot2.value) || 6,
      operational: Number(schedRateOp?.value) || Number(schedRateBot1.value) || 6,
    },
    includeSwitcher: schedSwitcher.checked,
    includeSaldos: schedSaldos.checked,
    includeOperational: schedOperational ? schedOperational.checked : true,
    ...extra,
  };
}

async function loadTxProfiles() {
  if (!txProfileSelect) return null;
  const data = await api('/api/bots/tx-profiles');
  const profiles = data?.profiles || [];
  const activeId = data?.activeId;
  txProfileSelect.innerHTML = profiles
    .map(
      (p) =>
        `<option value="${p.id}" ${p.id === activeId ? 'selected' : ''}>${p.name}</option>`,
    )
    .join('');
  const active = profiles.find((p) => p.id === activeId) || profiles[0];
  if (txProfileDesc) {
    txProfileDesc.textContent = active?.description || '';
  }
  return data;
}

if (txProfileSelect) {
  txProfileSelect.addEventListener('change', async () => {
    const id = txProfileSelect.value;
    txProfileSelect.disabled = true;
    try {
      const data = await api('/api/bots/tx-profiles', {
        method: 'PUT',
        body: JSON.stringify({ id }),
      });
      const active =
        data?.profiles?.find((p) => p.id === data.activeId) || null;
      if (txProfileDesc) {
        txProfileDesc.textContent = active?.description || '';
      }
      await loadBots({ patch: true });
    } catch (error) {
      alert(error.message || String(error));
      await loadTxProfiles();
    } finally {
      txProfileSelect.disabled = false;
    }
  });
}

btnSchedSave.addEventListener('click', async () => {
  btnSchedSave.disabled = true;
  try {
    const status = await api('/api/schedule', {
      method: 'PUT',
      body: JSON.stringify(schedulePayload()),
    });
    fillScheduleForm(status);
    if (txProfileSelect?.value) {
      await api('/api/bots/tx-profiles', {
        method: 'PUT',
        body: JSON.stringify({ id: txProfileSelect.value }),
      });
      await loadTxProfiles();
    }
  } catch (error) {
    alert(error.message || String(error));
  } finally {
    btnSchedSave.disabled = false;
  }
});

btnSchedEnable.addEventListener('click', async () => {
  btnSchedEnable.disabled = true;
  try {
    const status = await api('/api/schedule', {
      method: 'PUT',
      body: JSON.stringify(schedulePayload({ enabled: true })),
    });
    fillScheduleForm(status);
    await loadRuns();
    await loadBots({ patch: true });
  } catch (error) {
    alert(error.message || String(error));
  } finally {
    btnSchedEnable.disabled = false;
  }
});

btnSchedDisable.addEventListener('click', async () => {
  btnSchedDisable.disabled = true;
  try {
    const status = await api('/api/schedule', {
      method: 'PUT',
      body: JSON.stringify(schedulePayload({ enabled: false })),
    });
    fillScheduleForm(status);
    await loadRuns();
    await loadBots({ patch: true });
  } catch (error) {
    alert(error.message || String(error));
  } finally {
    btnSchedDisable.disabled = false;
  }
});

statsHistory.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action="ver-corrida"]');
  if (!button) return;
  button.disabled = true;
  try {
    await loadPorCajasForRun({
      runId: button.dataset.runId,
      startedAt: button.dataset.start,
      endedAt: button.dataset.end,
    });
  } catch (error) {
    cajasTxError.hidden = false;
    cajasTxError.textContent = error.message || String(error);
    cajasTxBody.innerHTML =
      '<tr><td colspan="8" class="muted">No se pudo cargar el listado por cajas.</td></tr>';
    activateTab('scheduled');
  } finally {
    button.disabled = false;
  }
});

btnRefresh.addEventListener('click', async () => {
  btnRefresh.disabled = true;
  try {
    await Promise.all([
      loadRuns(),
      loadSchedule({ syncForm: false }),
      loadSwitcher({ patch: true }),
      loadSaldos({ patch: true }),
    ]);
  } finally {
    btnRefresh.disabled = false;
  }
});

void (async () => {
  activateTab('scheduled');
  await loadTxProfiles();
  await loadSwitcher();
  await loadSaldos();
  await loadRuns();
  await loadSchedule({ syncForm: true });
  setInterval(() => {
    void loadRuns();
    void loadSchedule({ syncForm: false });
    void loadSwitcher({ patch: true });
    void loadSaldos({ patch: true });
  }, 5000);
})();
