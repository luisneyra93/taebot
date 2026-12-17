/* Simulador: login + sale/saleCheck + transacciones + matriz de pruebas. */
(() => {
  const SESSION_KEY = 'sim.session';
  const $ = (id) => document.getElementById(id);

  const loginCard = $('sim-login-card');
  const loginForm = $('sim-login-form');
  const loginError = $('sim-login-error');
  const btnLogin = $('btn-sim-login');
  const baseUrlEl = $('sim-base-url');
  const sessionBadge = $('sim-session-badge');
  const appEl = $('sim-app');
  const sessionInfo = $('sim-session-info');
  const btnLogout = $('btn-sim-logout');

  const saleForm = $('sim-sale-form');
  const matrizSelect = $('sim-matriz-select');
  const skuInput = $('sim-sku');
  const montoInput = $('sim-monto');
  const refInput = $('sim-referencia');
  const idExternaInput = $('sim-idexterna');
  const btnNewId = $('btn-sim-newid');
  const btnSale = $('btn-sim-sale');
  const flowBadge = $('sim-flow-badge');
  const outSale = $('sim-out-sale');
  const outCheck = $('sim-out-check');
  const checkTimer = $('sim-check-timer');
  const saleError = $('sim-sale-error');

  const matrizBody = $('sim-matriz-body');
  const serviciosBody = $('sim-servicios-body');

  const fechaInput = $('sim-fecha');
  const btnTx = $('btn-sim-tx');
  const txMeta = $('sim-tx-meta');
  const txError = $('sim-tx-error');
  const txChips = $('sim-tx-chips');
  const txBody = $('sim-tx-body');

  let session = null;
  let baseUrl = '';
  let lastRows = [];
  let lastFecha = '';
  let matriz = { semilla: [], servicios: [] };
  let matrizLoaded = false;
  let timerHandle = null;

  const esc = (v) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  /** Fecha de hoy en America/Mexico_City (YYYY-MM-DD). */
  function todayMx() {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Mexico_City',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    return parts; // en-CA => YYYY-MM-DD
  }

  function newExternalId() {
    // Mismo criterio que el bot: único global, no consecutivo local.
    const unique = crypto.randomUUID().replace(/-/g, '').toUpperCase();
    return `SIM${unique}`;
  }

  function prettyJson(value) {
    if (typeof value === 'string') return value;
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return String(value);
    }
  }

  async function simApi(path, { method = 'GET', body, auth = true } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (auth && session?.token) headers['x-sim-token'] = session.token;
    const res = await fetch(`/api/simulador/${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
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
        (typeof data === 'string' && data) ||
        res.statusText;
      const err = new Error(Array.isArray(msg) ? msg.join(', ') : String(msg));
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function showError(el, msg) {
    el.hidden = !msg;
    el.textContent = msg || '';
  }

  function setFlow(text, cls) {
    flowBadge.textContent = text;
    flowBadge.className = `badge ${cls}`;
  }

  // ── sesión ────────────────────────────────────────────────────────

  function loadStoredSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      return s?.token ? s : null;
    } catch {
      return null;
    }
  }

  function applySession() {
    const logged = !!session?.token;
    loginCard.hidden = logged;
    appEl.hidden = !logged;
    sessionBadge.textContent = logged ? 'SESIÓN ACTIVA' : 'SIN SESIÓN';
    sessionBadge.className = `badge ${logged ? 'on' : 'off'}`;
    if (logged) {
      const name = [session.nombre, session.apellidoPaterno, session.apellidoMaterno]
        .filter(Boolean)
        .join(' ');
      sessionInfo.textContent = `${name || session.username || 'Usuario'} · ${
        session.username || ''
      } · caja ${session.idCaja ?? '—'} · sucursal ${session.idSucursal ?? '—'} · cadena ${
        session.idCadena ?? '—'
      }`;
      void ensureMatriz();
      if (!idExternaInput.value) idExternaInput.value = newExternalId();
      if (!fechaInput.value) fechaInput.value = todayMx();
    }
  }

  function endSession(message) {
    session = null;
    sessionStorage.removeItem(SESSION_KEY);
    applySession();
    if (message) showError(loginError, message);
  }

  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    showError(loginError, '');
    btnLogin.disabled = true;
    try {
      const usuario = $('sim-username').value.trim();
      const contrasena = $('sim-password').value;
      const data = await simApi('login', {
        method: 'POST',
        auth: false,
        body: { usuario, contrasena },
      });
      if (!data?.token) throw new Error('La respuesta no trae token');
      session = { ...data, username: usuario };
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
      $('sim-password').value = '';
      applySession();
    } catch (error) {
      showError(loginError, error.message || String(error));
    } finally {
      btnLogin.disabled = false;
    }
  });

  btnLogout.addEventListener('click', () => endSession(''));

  // ── matriz ────────────────────────────────────────────────────────

  function fillCase(item) {
    skuInput.value = item.sku;
    montoInput.value = item.monto;
    refInput.value = item.referencia;
    idExternaInput.value = newExternalId();
  }

  function renderMatriz() {
    matrizSelect.innerHTML =
      '<option value="">— Manual —</option>' +
      `<optgroup label="Semilla de plataforma">${matriz.semilla
        .map(
          (r, i) =>
            `<option value="s:${i}">#${r.id} · ${esc(r.sku)} · ${esc(r.referencia)} · $${r.monto}</option>`,
        )
        .join('')}</optgroup>` +
      `<optgroup label="Servicios">${matriz.servicios
        .map(
          (r, i) =>
            `<option value="v:${i}">#${r.id} · ${esc(r.sku)} · ${esc(r.referencia)} · $${r.monto}</option>`,
        )
        .join('')}</optgroup>`;

    matrizBody.innerHTML = matriz.semilla
      .map(
        (r, i) => `<tr>
          <td>${r.id}</td><td>${r.region ?? ''}</td><td>${esc(r.referencia)}</td>
          <td>${esc(r.sku)}</td><td>$${r.monto}</td><td>${esc(r.tipo ?? '')}</td>
          <td>${esc(r.tiempo)}</td><td>${esc(r.resultado)}</td>
          <td><button type="button" class="btn btn-sm" data-use="s:${i}">Usar</button></td>
        </tr>`,
      )
      .join('');

    serviciosBody.innerHTML = matriz.servicios
      .map(
        (r, i) => `<tr>
          <td>${r.id}</td><td>${esc(r.referencia)}</td><td>${esc(r.sku)}</td>
          <td>$${r.monto}</td><td>${esc(r.tiempo)}</td><td>${esc(r.resultado)}</td>
          <td>${esc(r.saldo ?? '')}</td>
          <td><button type="button" class="btn btn-sm" data-use="v:${i}">Usar</button></td>
        </tr>`,
      )
      .join('');
  }

  function useCase(key) {
    if (!key) return;
    const [kind, idx] = key.split(':');
    const item = (kind === 's' ? matriz.semilla : matriz.servicios)[Number(idx)];
    if (!item) return;
    matrizSelect.value = key;
    fillCase(item);
  }

  async function ensureMatriz() {
    if (matrizLoaded) return;
    try {
      matriz = await simApi('matriz', { auth: false });
      matrizLoaded = true;
      renderMatriz();
    } catch (error) {
      matrizBody.innerHTML = `<tr><td colspan="9" class="muted">${esc(
        error.message,
      )}</td></tr>`;
    }
  }

  // El desplegable solo precarga el formulario; «Usar» en las tablas ejecuta.
  matrizSelect.addEventListener('change', () => useCase(matrizSelect.value));
  btnNewId.addEventListener('click', () => {
    idExternaInput.value = newExternalId();
  });

  // ── sale + saleCheck ──────────────────────────────────────────────

  const CHECK_MAX_S = 120;

  function stopTimer() {
    if (timerHandle) clearInterval(timerHandle);
    timerHandle = null;
    checkTimer.textContent = '';
  }

  function startTimer() {
    stopTimer();
    const t0 = Date.now();
    checkTimer.textContent = '(0 s)';
    modalTick(0);
    timerHandle = setInterval(() => {
      const s = Math.floor((Date.now() - t0) / 1000);
      checkTimer.textContent = `(${s} s)`;
      modalTick(s);
    }, 1000);
  }

  // ── modal de progreso ─────────────────────────────────────────────

  const modal = $('sim-modal');
  const modalBadge = $('sim-modal-badge');
  const modalMeta = $('sim-modal-meta');
  const modalBar = $('sim-modal-bar');
  const modalTimer = $('sim-modal-timer');
  const modalLog = $('sim-modal-log');
  const modalResult = $('sim-modal-result');
  const modalCode = $('sim-modal-code');
  const modalText = $('sim-modal-text');
  const modalRaw = $('sim-modal-raw');
  const btnModalClose = $('btn-sim-modal-close');

  const CODIGO_INFO = {
    '00': ['Éxito', 'sim-ok'],
    '01': ['Rechazo del proveedor', 'sim-bad'],
    '99': ['Conciliación (no reintentar la venta)', 'sim-pend'],
    '--': ['Pendiente / en proceso', 'sim-pend'],
    NA: ['Error de validación propia (p. ej. saldo insuficiente)', 'sim-bad'],
  };

  const clock = () =>
    new Date().toLocaleTimeString('es-MX', { hour12: false }) +
    '.' +
    String(new Date().getMilliseconds()).padStart(3, '0');

  function modalOpen(body) {
    modalMeta.innerHTML = [
      ['idExterna', body.idExterna],
      ['sku', body.sku],
      ['monto', `$${body.monto}`],
      ['referencia', body.referencia],
    ]
      .map(([k, v]) => `<span><b>${k}</b>${esc(v)}</span>`)
      .join('');
    modalLog.innerHTML = '';
    modalResult.hidden = true;
    modalRaw.textContent = '—';
    modalBar.style.width = '0';
    modalTimer.textContent = `0 s / ${CHECK_MAX_S} s`;
    modalBadge.textContent = 'EN PROCESO';
    modalBadge.className = 'badge on';
    modal.hidden = false;
  }

  function modalStep(text, cls = '') {
    const li = document.createElement('li');
    if (cls) li.className = cls;
    li.innerHTML = `<span class="t">${clock()}</span><span>${esc(text)}</span>`;
    modalLog.appendChild(li);
    modalLog.scrollTop = modalLog.scrollHeight;
  }

  function modalTick(seconds) {
    const pct = Math.min(100, (seconds / CHECK_MAX_S) * 100);
    modalBar.style.width = `${pct}%`;
    modalTimer.textContent = `${seconds} s / ${CHECK_MAX_S} s`;
    if (seconds > 0 && seconds % 10 === 0) {
      modalStep(`/saleCheck sigue abierto… ${seconds} s`, 'wait');
    }
  }

  function modalFinish({ codigo, text, raw, ok }) {
    modalBar.style.width = '100%';
    modalBadge.textContent = ok ? 'TERMINADO' : 'CON ERROR';
    modalBadge.className = `badge ${ok ? 'on' : 'off'}`;
    modalResult.hidden = false;
    modalCode.textContent = codigo || '—';
    const info = CODIGO_INFO[codigo];
    modalCode.className = `sim-result-code ${info ? info[1] : 'sim-bad'}`;
    modalText.textContent = text || (info ? info[0] : '');
    modalRaw.textContent = prettyJson(raw);
  }

  function modalClose() {
    modal.hidden = true;
  }

  btnModalClose.addEventListener('click', modalClose);
  modal.addEventListener('click', (event) => {
    if (event.target === modal) modalClose();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !modal.hidden) modalClose();
  });

  function handleAuthError(error) {
    if (error.status === 401) {
      endSession('La sesión expiró o no es válida. Inicia sesión de nuevo.');
      return true;
    }
    return false;
  }

  saleForm.addEventListener('submit', (event) => {
    event.preventDefault();
    void runSale();
  });

  /** «Usar» en la matriz: carga el caso, genera idExterna y ejecuta sale + saleCheck. */
  appEl.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-use]');
    if (!btn || btnSale.disabled) return;
    useCase(btn.dataset.use);
    void runSale();
  });

  async function runSale() {
    if (btnSale.disabled) return;
    showError(saleError, '');
    outSale.textContent = '—';
    outCheck.textContent = '—';
    const body = {
      sku: skuInput.value.trim(),
      monto: Number(montoInput.value),
      referencia: refInput.value.trim(),
      idExterna: idExternaInput.value.trim(),
    };

    btnSale.disabled = true;
    setFlow('ENVIANDO /sale', 'on');
    modalOpen(body);
    let saleDone = false;
    try {
      modalStep(`POST ${baseUrl}/sale → enviando…`);
      const saleRes = await simApi('sale', { method: 'POST', body });
      saleDone = true;
      outSale.textContent = prettyJson({
        url: `POST ${baseUrl}/sale`,
        request: body,
        response: saleRes,
      });
      modalStep(
        `/sale respondió: ${saleRes?.message ?? prettyJson(saleRes)}`,
        'ok',
      );

      setFlow('ESPERANDO /saleCheck', 'on');
      outCheck.textContent = 'Esperando resultado… (puede tardar hasta 120 s)';
      modalStep(
        `POST ${baseUrl}/saleCheck → una sola petición abierta (hasta ${CHECK_MAX_S} s)`,
        'wait',
      );
      startTimer();
      const check = await simApi('sale-check', {
        method: 'POST',
        body: { idExterna: body.idExterna },
      });
      outCheck.textContent = prettyJson(check);
      const codigo = String(check?.codigo ?? '');
      setFlow(`RESULTADO ${codigo || '—'}`, codigo === '00' ? 'on' : 'off');

      const info = CODIGO_INFO[codigo];
      modalStep(
        `/saleCheck respondió código ${codigo || '—'}${
          check?.tiempoTotal != null ? ` · tiempoTotal ${check.tiempoTotal} s` : ''
        }${check?.mensajeError ? ` · ${check.mensajeError}` : ''}`,
        codigo === '00' ? 'ok' : info?.[1] === 'sim-pend' ? 'warn' : 'err',
      );
      modalFinish({
        codigo,
        text: check?.mensajeError || (info ? info[0] : ''),
        raw: check,
        ok: codigo === '00',
      });

      idExternaInput.value = newExternalId();
      void loadTransactions();
    } catch (error) {
      if (handleAuthError(error)) {
        modalClose();
        return;
      }
      showError(saleError, error.message || String(error));
      if (!saleDone) {
        outSale.textContent = prettyJson({ request: body, error: error.message });
      } else {
        outCheck.textContent = prettyJson({ error: error.message, data: error.data });
      }
      modalStep(
        `${saleDone ? '/saleCheck' : '/sale'} falló${
          error.status ? ` (HTTP ${error.status})` : ''
        }: ${error.message}`,
        'err',
      );
      modalFinish({
        codigo: error.status ? `HTTP ${error.status}` : 'ERROR',
        text: error.message,
        raw: { error: error.message, data: error.data },
        ok: false,
      });
      setFlow('ERROR', 'off');
    } finally {
      stopTimer();
      btnSale.disabled = false;
    }
  }

  // ── transacciones ─────────────────────────────────────────────────

  function codigoClass(codigo) {
    const c = String(codigo ?? '');
    if (c === '00') return 'sim-ok';
    if (c === '--') return 'sim-pend';
    return 'sim-bad';
  }

  async function loadTransactions() {
    if (!session?.token) return;
    const fecha = fechaInput.value || todayMx();
    showError(txError, '');
    btnTx.disabled = true;
    txMeta.textContent = `Consultando ${fecha}…`;
    try {
      const data = await simApi('transactions', {
        method: 'POST',
        body: { fecha },
      });
      const rows = Array.isArray(data) ? data : data?.data || [];
      rows.sort((a, b) => String(b.fechaHora).localeCompare(String(a.fechaHora)));
      lastRows = rows;
      lastFecha = fecha;

      const counts = {};
      let total = 0;
      for (const r of rows) {
        const c = String(r.codigo ?? '?');
        counts[c] = (counts[c] || 0) + 1;
        total += Number(r.monto) || 0;
      }
      txMeta.textContent = `${fecha} · ${rows.length} transacciones · $${total.toLocaleString(
        'es-MX',
      )} · actualizado ${new Date().toLocaleTimeString('es-MX')}`;
      txChips.innerHTML = Object.entries(counts)
        .sort((a, b) => b[1] - a[1])
        .map(
          ([c, n]) =>
            `<span class="sim-chip ${codigoClass(c)}"><strong>${n}</strong> código ${esc(c)}</span>`,
        )
        .join('');

      txBody.innerHTML = rows.length
        ? rows
            .map(
              (r) => `<tr>
                <td>${esc(r.fechaHora)}</td>
                <td>${esc(r.idExterna)}</td>
                <td>${esc(r.referencia)}</td>
                <td>${esc(r.skuDescripcion ?? r.sku)}</td>
                <td>$${esc(r.monto)}</td>
                <td class="${codigoClass(r.codigo)}">${esc(r.codigo)}</td>
                <td>${esc(r.tiempoTotal ?? '')}</td>
                <td>${esc(r.usuario ?? '')}</td>
                <td>${esc(r.mensajeError ?? '')}</td>
              </tr>`,
            )
            .join('')
        : '<tr><td colspan="9" class="muted">Sin transacciones en esa fecha.</td></tr>';
      return rows;
    } catch (error) {
      if (handleAuthError(error)) return null;
      showError(txError, error.message || String(error));
      txMeta.textContent = '';
      return null;
    } finally {
      btnTx.disabled = false;
    }
  }

  btnTx.addEventListener('click', () => void loadTransactions());

  // ── verificación contra la matriz ─────────────────────────────────

  const TOL_TIEMPO_S = 2;
  const CODIGOS_VALIDOS = ['00', '01', '99', '--', 'NA'];

  const btnVerify = $('btn-sim-verify');
  const reportEl = $('sim-report');
  const reportMeta = $('sim-report-meta');
  const reportChips = $('sim-report-chips');
  const reportCases = $('sim-report-cases');
  const reportDetail = $('sim-report-detail');
  const reportFilter = $('sim-report-filter');
  const reportRules = $('sim-report-rules');
  const btnReportCsv = $('btn-sim-report-csv');
  let lastReport = null;

  /** Convierte las columnas de texto de la matriz en reglas verificables. */
  function toRule(item, kind) {
    const fijo = /Fijo\s+(\d+)\s*s/i.exec(item.tiempo || '');
    const rango = /Aleatorio\s*\[(\d+),\s*(\d+)\)/i.exec(item.tiempo || '');
    const res = item.resultado || '';
    let esperado = 'aleatorio';
    if (/Siempre rechazo/i.test(res)) esperado = '01';
    else if (/Siempre [eé]xito/i.test(res)) esperado = '00';
    else if (/conciliaci[oó]n\s*\(99\)/i.test(res)) esperado = '99';
    return {
      key: `${kind}:${item.id}`,
      kind,
      id: item.id,
      referencia: String(item.referencia),
      sku: String(item.sku),
      monto: item.monto,
      tFijo: fijo ? Number(fijo[1]) : null,
      tMin: rango ? Number(rango[1]) : null,
      tMax: rango ? Number(rango[2]) : null,
      esperado,
      tiempoTxt: item.tiempo,
      resultadoTxt: item.resultado,
    };
  }

  function buildRules() {
    return [
      ...matriz.semilla.map((r) => toRule(r, 'semilla')),
      ...matriz.servicios.map((r) => toRule(r, 'servicio')),
    ];
  }

  const esperadoLabel = (r) =>
    r.esperado === 'aleatorio' ? '00 / 01 (~10 % rechazo)' : r.esperado;

  function verifyRow(row, rules) {
    const ref = String(row.referencia ?? '').trim();
    const sku = String(row.skuDescripcion ?? row.sku ?? '').trim();
    const codigo = String(row.codigo ?? '').trim();
    const tiempo =
      row.tiempoTotal === null || row.tiempoTotal === undefined || row.tiempoTotal === ''
        ? null
        : Number(row.tiempoTotal);
    const monto = Number(row.monto);

    const sameRef = rules.filter((r) => r.referencia === ref);
    const rule = sameRef.find((r) => r.sku.toUpperCase() === sku.toUpperCase());
    const issues = [];

    if (!rule) {
      if (sameRef.length) {
        issues.push({
          level: 'fail',
          text: `La referencia ${ref} en la matriz usa SKU ${sameRef
            .map((r) => r.sku)
            .join(' / ')}, pero llegó ${sku || '—'}`,
        });
        return { rule: null, verdict: 'FALLA', issues };
      }
      return {
        rule: null,
        verdict: 'FUERA DE MATRIZ',
        issues: [{ level: 'info', text: 'Referencia/SKU no está en la matriz' }],
      };
    }

    if (rule.kind === 'semilla' && monto !== rule.monto) {
      issues.push({
        level: 'fail',
        text: `Monto ${monto} ≠ ${rule.monto} (matriz, según SKU)`,
      });
    }

    if (!CODIGOS_VALIDOS.includes(codigo)) {
      issues.push({ level: 'fail', text: `Código inesperado "${codigo}"` });
    } else if (codigo === 'NA') {
      issues.push({
        level: 'fail',
        text: `NA = error de validación propia${
          row.mensajeError ? `: ${row.mensajeError}` : ''
        }`,
      });
    } else if (codigo !== '--') {
      if (rule.esperado === 'aleatorio') {
        if (codigo === '99') {
          issues.push({
            level: 'warn',
            text: 'Conciliación (99) en un caso aleatorio (esperado 00 / 01)',
          });
        }
      } else if (codigo !== rule.esperado) {
        issues.push({
          level: 'fail',
          text: `Código ${codigo} ≠ esperado ${rule.esperado}`,
        });
      }

      if (codigo === '00' || codigo === '01') {
        if (tiempo === null || Number.isNaN(tiempo)) {
          issues.push({ level: 'warn', text: 'Sin tiempoTotal' });
        } else if (rule.tFijo !== null) {
          if (Math.abs(tiempo - rule.tFijo) > TOL_TIEMPO_S) {
            issues.push({
              level: 'warn',
              text: `Tiempo ${tiempo} s vs fijo ${rule.tFijo} s (±${TOL_TIEMPO_S})`,
            });
          }
        } else if (rule.tMin !== null) {
          if (tiempo < rule.tMin || tiempo > rule.tMax + TOL_TIEMPO_S) {
            issues.push({
              level: 'warn',
              text: `Tiempo ${tiempo} s fuera de [${rule.tMin}, ${rule.tMax})`,
            });
          }
        }
      }
    }

    let verdict = 'OK';
    if (issues.some((i) => i.level === 'fail')) verdict = 'FALLA';
    else if (codigo === '--') verdict = 'PENDIENTE';
    else if (issues.some((i) => i.level === 'warn')) verdict = 'ADVERTENCIA';
    return { rule, verdict, issues };
  }

  const verdictClass = (v) =>
    v === 'OK'
      ? 'sim-ok'
      : v === 'FALLA'
        ? 'sim-bad'
        : v === 'FUERA DE MATRIZ'
          ? 'sim-out'
          : 'sim-pend';

  function buildReport(rows) {
    const rules = buildRules();
    const items = rows.map((row) => ({ row, ...verifyRow(row, rules) }));

    const totals = { OK: 0, FALLA: 0, ADVERTENCIA: 0, PENDIENTE: 0, 'FUERA DE MATRIZ': 0 };
    for (const it of items) totals[it.verdict] += 1;

    const perCase = rules.map((rule) => {
      const mine = items.filter((it) => it.rule?.key === rule.key);
      const c = { '00': 0, '01': 0, '99': 0, '--': 0, otros: 0 };
      let tSum = 0;
      let tN = 0;
      for (const it of mine) {
        const cod = String(it.row.codigo ?? '').trim();
        if (cod in c) c[cod] += 1;
        else c.otros += 1;
        const t = Number(it.row.tiempoTotal);
        if (it.row.tiempoTotal !== null && it.row.tiempoTotal !== '' && !Number.isNaN(t)) {
          tSum += t;
          tN += 1;
        }
      }
      const resueltas = c['00'] + c['01'];
      const fallas = mine.filter((it) => it.verdict === 'FALLA').length;
      const warns = mine.filter((it) => it.verdict === 'ADVERTENCIA').length;
      let estado = 'SIN EJECUTAR';
      if (mine.length) estado = fallas ? 'FALLA' : warns ? 'ADVERTENCIA' : 'OK';
      return {
        rule,
        total: mine.length,
        c,
        rechazoPct: resueltas ? (c['01'] / resueltas) * 100 : null,
        tProm: tN ? tSum / tN : null,
        fallas,
        estado,
      };
    });

    return { items, totals, perCase, rules, total: rows.length };
  }

  function renderReport(report, fecha) {
    lastReport = { ...report, fecha };
    reportEl.hidden = false;
    reportMeta.textContent = `Fecha ${fecha} · ${report.total} transacciones verificadas contra ${report.rules.length} casos de la matriz · ${new Date().toLocaleString(
      'es-MX',
    )}`;

    const t = report.totals;
    const chip = (n, label, cls) =>
      `<span class="sim-chip ${cls}"><strong>${n}</strong> ${label}</span>`;
    reportChips.innerHTML =
      chip(report.total, 'total', '') +
      chip(t.OK, 'OK', 'sim-ok') +
      chip(t.FALLA, 'fallas', 'sim-bad') +
      chip(t.ADVERTENCIA, 'advertencias', 'sim-pend') +
      chip(t.PENDIENTE, 'pendientes (--)', 'sim-pend') +
      chip(t['FUERA DE MATRIZ'], 'fuera de matriz', 'sim-out');

    reportCases.innerHTML = report.perCase
      .map((pc) => {
        const r = pc.rule;
        const estCls =
          pc.estado === 'OK'
            ? 'sim-ok'
            : pc.estado === 'FALLA'
              ? 'sim-bad'
              : pc.estado === 'SIN EJECUTAR'
                ? 'sim-out'
                : 'sim-pend';
        return `<tr>
          <td>${r.kind === 'semilla' ? '' : 'S'}${r.id}</td>
          <td>${esc(r.referencia)}</td><td>${esc(r.sku)}</td>
          <td>${esc(esperadoLabel(r))}</td>
          <td>${pc.total}</td><td>${pc.c['00']}</td><td>${pc.c['01']}</td>
          <td>${pc.c['99']}</td><td>${pc.c['--']}</td><td>${pc.c.otros}</td>
          <td>${pc.rechazoPct === null ? '—' : pc.rechazoPct.toFixed(1) + ' %'}</td>
          <td>${pc.tProm === null ? '—' : pc.tProm.toFixed(1) + ' s'}</td>
          <td>${pc.fallas}</td>
          <td class="${estCls}">${pc.estado}</td>
        </tr>`;
      })
      .join('');

    reportRules.textContent =
      'Reglas: (1) la referencia+SKU debe existir en la matriz; (2) monto = número del SKU (solo casos de semilla); ' +
      '(3) código esperado según «Resultado» (Siempre 01 / 00 / 99; aleatorio acepta 00 o 01); NA = falla; -- = pendiente; ' +
      `(4) tiempoTotal vs «Tiempo» (fijo ±${TOL_TIEMPO_S} s o dentro del rango aleatorio) en códigos 00/01. ` +
      'Casos de servicios: S1…S6 (monto libre, no se valida).';

    renderDetail();
    reportEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderDetail() {
    if (!lastReport) return;
    const onlyProblems = reportFilter.value === 'problems';
    const list = lastReport.items.filter((it) => !onlyProblems || it.verdict !== 'OK');
    reportDetail.innerHTML = list.length
      ? list
          .map((it) => {
            const r = it.row;
            const caso = it.rule
              ? `${it.rule.kind === 'semilla' ? '' : 'S'}${it.rule.id}`
              : '—';
            return `<tr>
              <td>${esc(r.fechaHora)}</td><td>${esc(r.idExterna)}</td>
              <td>${esc(r.referencia)}</td><td>${esc(r.skuDescripcion ?? r.sku)}</td>
              <td>$${esc(r.monto)}</td><td class="${codigoClass(r.codigo)}">${esc(r.codigo)}</td>
              <td>${esc(r.tiempoTotal ?? '')}</td><td>${caso}</td>
              <td class="${verdictClass(it.verdict)}">${it.verdict}</td>
              <td class="sim-wrap">${esc(it.issues.map((i) => i.text).join(' · '))}</td>
            </tr>`;
          })
          .join('')
      : `<tr><td colspan="10" class="muted">${
          onlyProblems ? 'Sin problemas: todas las transacciones cumplen la matriz.' : 'Sin transacciones.'
        }</td></tr>`;
  }

  function downloadReportCsv() {
    if (!lastReport) return;
    const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = [
      'fechaHora', 'idExterna', 'referencia', 'sku', 'monto', 'codigo',
      'tiempoTotal', 'caso', 'esperado', 'veredicto', 'motivos',
    ];
    const lines = [head.map(cell).join(',')];
    for (const it of lastReport.items) {
      const r = it.row;
      lines.push(
        [
          r.fechaHora, r.idExterna, r.referencia, r.skuDescripcion ?? r.sku, r.monto, r.codigo,
          r.tiempoTotal ?? '',
          it.rule ? `${it.rule.kind === 'semilla' ? '' : 'S'}${it.rule.id}` : '',
          it.rule ? esperadoLabel(it.rule) : '',
          it.verdict,
          it.issues.map((i) => i.text).join(' | '),
        ]
          .map(cell)
          .join(','),
      );
    }
    const blob = new Blob(['\ufeff' + lines.join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `verificacion-simulador-${lastReport.fecha}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  btnVerify.addEventListener('click', async () => {
    btnVerify.disabled = true;
    try {
      await ensureMatriz();
      if (!matrizLoaded) throw new Error('No se pudo cargar la matriz de pruebas');
      const rows = await loadTransactions();
      if (!rows) return;
      renderReport(buildReport(rows), fechaInput.value || lastFecha || todayMx());
    } catch (error) {
      showError(txError, error.message || String(error));
    } finally {
      btnVerify.disabled = false;
    }
  });

  reportFilter.addEventListener('change', renderDetail);
  btnReportCsv.addEventListener('click', downloadReportCsv);

  // ── init ──────────────────────────────────────────────────────────

  void (async () => {
    try {
      const info = await simApi('info', { auth: false });
      baseUrl = info?.baseUrl || '';
    } catch {
      baseUrl = '';
    }
    baseUrlEl.textContent = baseUrl;
    fechaInput.value = todayMx();
    session = loadStoredSession();
    applySession();
    if (session) void loadTransactions();
  })();
})();
