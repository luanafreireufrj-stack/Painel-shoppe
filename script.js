const STORAGE_KEY = 'painel_shopee_lua_modas_v7';

const IMG_KEYS = {
  assistente: 'painel_img_assistente',
  curso1: 'painel_img_curso1',
  curso2: 'painel_img_curso2'
};

const PERIOD_LABELS = {
  realtime: 'Tempo Real',
  yesterday: 'Ontem',
  '7d': 'Últimos 7 Dias',
  '30d': 'Últimos 30 Dias'
};

const TRAFFIC_LABELS = {
  card: 'Card do Produto',
  lives: 'Lives',
  video: 'Vídeo do Vendedor',
  afiliado: 'Afiliado Shopee',
  ads: 'Shopee Ads'
};

const TRAFFIC_WEIGHTS = {
  card: 0.42,
  lives: 0.18,
  video: 0.15,
  afiliado: 0.13,
  ads: 0.12
};

function getBrasiliaParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  const map = {};
  formatter.formatToParts(date).forEach((p) => {
    if (p.type !== 'literal') map[p.type] = p.value;
  });
  return {
    dateKey: `${map.year}-${map.month}-${map.day}`,
    hour: Number(map.hour || 0),
    minute: Number(map.minute || 0),
    hm: `${map.hour}:${map.minute}`,
    text: `${map.hour}:${map.minute} (GMT-3)`
  };
}

function createEmptyPeriod() {
  return {
    vendas: 0,
    pedidos: 0,
    compradores: 0,
    visitantes: 0,
    hourlyVendas: Array(24).fill(0),
    hourlyPedidos: Array(24).fill(0)
  };
}

function createDefaultState() {
  const { dateKey } = getBrasiliaParts();
  return {
    lastBrasiliaDate: dateKey,
    activePeriod: 'realtime',
    activeGroup: 'day',
    activeChipType: 'period',
    activeMetric: 'vendas',
    activeTraffic: 'card',
    storeName: 'Lua Modas',
    storeHandle: '[BR] luam0das',
    badge: '8',
    aEnviar: '0',
    cancelado: '0',
    devolucao: '0',
    emAvaliacao: '0',
    feeRate: '2%',
    recarga: 'R$0,00',
    avaliacao: '0',
    conta: 'Excelente',
    indicado: 'Non PS',
    periods: {
      realtime: createEmptyPeriod(),
      yesterday: createEmptyPeriod(),
      '7d': createEmptyPeriod(),
      '30d': createEmptyPeriod()
    },
    scheduledSales: [],
    simulator: {
      active: false,
      intervalMin: 5,
      qty: 3,
      saleValue: 89.9,
      visitorsPerSale: 12,
      totalGenerated: 0,
      lastBatchTotal: 0,
      nextSaleAt: 0
    }
  };
}

let state = loadState();
let engineTimer = null;

function loadState() {
  const def = createDefaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw);
    return {
      ...def,
      ...parsed,
      periods: {
        realtime: { ...createEmptyPeriod(), ...(parsed.periods?.realtime || {}) },
        yesterday: { ...createEmptyPeriod(), ...(parsed.periods?.yesterday || {}) },
        '7d': { ...createEmptyPeriod(), ...(parsed.periods?.['7d'] || {}) },
        '30d': { ...createEmptyPeriod(), ...(parsed.periods?.['30d'] || {}) }
      },
      scheduledSales: Array.isArray(parsed.scheduledSales) ? parsed.scheduledSales : [],
      simulator: { ...def.simulator, ...(parsed.simulator || {}) }
    };
  } catch (e) {
    return def;
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    // Ignora falha de quota
  }
}

function parseBRLInput(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? Math.max(0, raw) : 0;
  const cleaned = String(raw || '')
    .replace(/[^\d,.-]/g, '')
    .replace(/\.(?=\d{3}(\D|$))/g, '')
    .replace(',', '.');
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? Math.max(0, num) : 0;
}

function formatBRL(value) {
  const v = Number.isFinite(value) ? value : 0;
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function safeDiv(a, b) {
  return b > 0 ? a / b : 0;
}

function computeMetrics(periodObj) {
  const vendas = Number(periodObj.vendas) || 0;
  const pedidos = Math.max(0, parseInt(periodObj.pedidos, 10) || 0);
  const compradores = Math.max(0, parseInt(periodObj.compradores, 10) || 0);
  const visitantes = Math.max(0, parseInt(periodObj.visitantes, 10) || 0);
  return {
    vendas,
    pedidos,
    compradores,
    visitantes,
    vpp: safeDiv(vendas, pedidos),
    vpc: safeDiv(vendas, compradores),
    conversao: safeDiv(pedidos, visitantes) * 100
  };
}

function checkMidnightReset() {
  const { dateKey } = getBrasiliaParts();
  if (state.lastBrasiliaDate !== dateKey) {
    state.periods.yesterday = {
      vendas: state.periods.realtime.vendas,
      pedidos: state.periods.realtime.pedidos,
      compradores: state.periods.realtime.compradores,
      visitantes: state.periods.realtime.visitantes,
      hourlyVendas: [...state.periods.realtime.hourlyVendas],
      hourlyPedidos: [...state.periods.realtime.hourlyPedidos]
    };
    state.periods.realtime = createEmptyPeriod();
    state.scheduledSales = state.scheduledSales.filter((item) => item.dateKey === dateKey && !item.executed);
    state.lastBrasiliaDate = dateKey;
    saveState();
    renderAll();
  }
}

function buildSeries(periodKey, metricKey) {
  const p = state.periods[periodKey] || createEmptyPeriod();
  const baseVendas = Array.isArray(p.hourlyVendas) ? p.hourlyVendas : Array(24).fill(0);
  const basePedidos = Array.isArray(p.hourlyPedidos) ? p.hourlyPedidos : Array(24).fill(0);
  const source = metricKey === 'pedidos' ? basePedidos : baseVendas;

  if (state.activeGroup === 'week') {
    return [0.12, 0.16, 0.11, 0.19, 0.15, 0.14, 0.13].map((w) => (p.vendas || 0) * w);
  }
  if (state.activeGroup === 'month') {
    return [0.18, 0.24, 0.27, 0.31].map((w) => (p.vendas || 0) * w);
  }
  return source.map((v) => Number(v) || 0);
}

function renderChart() {
  const series = buildSeries(state.activePeriod, state.activeMetric);
  const maxVal = Math.max(5, ...series);
  const yEl = document.getElementById('chart-y-vendas');
  if (yEl) {
    const steps = [5, 4, 3, 2, 1, 0].map((s) => {
      const val = (maxVal / 5) * s;
      return state.activeMetric === 'pedidos'
        ? String(Math.round(val))
        : (maxVal <= 5 ? String(s) : Math.round(val).toString());
    });
    yEl.innerHTML = steps.map((t) => `<span>${t}</span>`).join('');
  }

  const lineEl = document.getElementById('chart-series-line');
  if (lineEl) {
    const total = series.length;
    const points = series.map((val, idx) => {
      const x = total > 1 ? (idx / (total - 1)) * 600 : 0;
      const ratio = maxVal > 0 ? Math.min(1, val / maxVal) : 0;
      const y = 132 - ratio * 120;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const hasAny = series.some((v) => v > 0);
    lineEl.setAttribute('points', hasAny ? points.join(' ') : '');
  }

  const xEl = document.getElementById('chart-x-vendas');
  const xProdEl = document.getElementById('chart-x-produto');
  let labels = ['00:00', '04:00', '08:00', '12:00', '16:00', '20:00', '23:59'];
  if (state.activeGroup === 'week') labels = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
  if (state.activeGroup === 'month') labels = ['Sem 1', 'Sem 2', 'Sem 3', 'Sem 4'];

  const html = labels.map((l) => `<span>${l}</span>`).join('');
  if (xEl) xEl.innerHTML = html;
  if (xProdEl) xProdEl.innerHTML = html;

  const prodLine = document.getElementById('chart-produto-line');
  const prodOverlay = document.getElementById('produto-no-data');
  const hasAny = series.some((v) => v > 0);
  if (prodLine) {
    prodLine.setAttribute('points', hasAny ? lineEl?.getAttribute('points') || '' : '');
  }
  if (prodOverlay) {
    prodOverlay.style.display = hasAny ? 'none' : 'flex';
  }
}

function renderTraffic(metrics) {
  const src = state.activeTraffic || 'card';
  const weight = TRAFFIC_WEIGHTS[src] ?? 0.42;
  const label = TRAFFIC_LABELS[src] || 'Card do Produto';
  const srcVendas = metrics.vendas * weight;

  const summaryLabel = document.getElementById('traffic-summary-label');
  if (summaryLabel) {
    summaryLabel.innerHTML = `${label} Vendas <span class="help-circle">?</span>`;
  }

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setText('perf-card-vendas', formatBRL(srcVendas));

  const salesBox = document.getElementById('traffic-sales-analysis');
  const prodBox = document.getElementById('traffic-product-analysis');

  if (metrics.vendas <= 0) {
    if (salesBox) {
      salesBox.className = 'traffic-empty';
      salesBox.textContent = 'Nenhuma Fonte Encontrada';
    }
    if (prodBox) {
      prodBox.className = 'traffic-empty';
      prodBox.textContent = 'Nenhum Produto Encontrado';
    }
    return;
  }

  if (salesBox) {
    salesBox.className = 'traffic-rows';
    salesBox.innerHTML = Object.keys(TRAFFIC_WEIGHTS)
      .map((k) => {
        const pct = Math.round(TRAFFIC_WEIGHTS[k] * 100);
        return `<div class="traffic-row"><span>${TRAFFIC_LABELS[k]} (${pct}%)</span><strong>${formatBRL(metrics.vendas * TRAFFIC_WEIGHTS[k])}</strong></div>`;
      })
      .join('');
  }

  if (prodBox) {
    prodBox.className = 'traffic-rows';
    prodBox.innerHTML = `
      <div class="traffic-row"><span>Conjunto Alfaiataria Lua Modas</span><strong>${formatBRL(srcVendas * 0.6)}</strong></div>
      <div class="traffic-row"><span>Vestido Midi Canelado</span><strong>${formatBRL(srcVendas * 0.4)}</strong></div>
    `;
  }
}

function renderAll() {
  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setText('display-store-name', state.storeName);
  setText('display-store-handle', state.storeHandle);
  setText('display-badge', String(Math.max(0, parseInt(state.badge, 10) || 0)));
  setText('display-a-enviar', String(Math.max(0, parseInt(state.aEnviar, 10) || 0)));
  setText('display-cancelado', state.cancelado);
  setText('display-devolucao', state.devolucao);
  setText('display-em-avaliacao', state.emAvaliacao);
  setText('display-fee-rate', state.feeRate);
  setText('display-recarga', state.recarga);

  const activePeriodObj = state.periods[state.activePeriod] || createEmptyPeriod();
  const m = computeMetrics(activePeriodObj);

  setText('perf-vendas', formatBRL(m.vendas));
  setText('perf-pedidos', String(m.pedidos));
  setText('perf-vpp', formatBRL(m.vpp));
  setText('perf-compradores', String(m.compradores));
  setText('perf-vpc', formatBRL(m.vpc));
  setText('perf-conversao', `${m.conversao.toFixed(2).replace('.', ',')}%`);

  setText('perf-avaliacao', state.avaliacao);
  setText('perf-conta', state.conta);
  setText('perf-indicado', state.indicado);

  const activeType = state.activeChipType || 'period';
  document.querySelectorAll('.perf-chips').forEach((group) => {
    group.querySelectorAll('.perf-chip[data-period]').forEach((btn) => {
      btn.classList.toggle('active', activeType === 'period' && btn.dataset.period === state.activePeriod);
    });
    group.querySelectorAll('.perf-chip[data-group]').forEach((btn) => {
      btn.classList.toggle('active', activeType === 'group' && btn.dataset.group === state.activeGroup);
    });
  });

  renderTraffic(m);
  renderChart();
  renderSimUI();
  renderScheduledSalesList();
}

function switchView(viewName) {
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  const target = document.getElementById('view-' + viewName);
  if (target) {
    target.classList.add('active');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
}

function selectPeriodChip(el) {
  const period = el.dataset.period;
  if (!period) return;
  state.activePeriod = period;
  state.activeChipType = 'period';
  saveState();
  renderAll();
}

function selectGroupChip(el) {
  const grp = el.dataset.group;
  if (!grp) return;
  state.activeGroup = grp;
  state.activeChipType = 'group';
  saveState();
  renderAll();
}

function handlePorMesDblClick(event) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  state.activeGroup = 'month';
  state.activeChipType = 'group';
  saveState();
  openPersonalize();
}

function bindPorMesDoubleTriggers() {
  document.querySelectorAll('.chip-por-mes').forEach((btn) => {
    if (btn.dataset.dblBound === '1') return;
    btn.dataset.dblBound = '1';

    let lastTap = 0;
    btn.addEventListener('dblclick', handlePorMesDblClick);
    btn.addEventListener('pointerup', (ev) => {
      if (ev.pointerType === 'mouse') return;
      const now = Date.now();
      if (now - lastTap <= 380) {
        lastTap = 0;
        handlePorMesDblClick(ev);
      } else {
        lastTap = now;
      }
    });
  });
}

function selectMetricCard(el) {
  const metric = el.dataset.metric;
  if (!metric) return;
  state.activeMetric = metric;
  document.querySelectorAll('.perf-metric-card').forEach((c) => {
    c.classList.toggle('selected', c.dataset.metric === metric);
  });
  saveState();
  renderChart();
}

function selectTraffic(el) {
  const src = el.dataset.source;
  if (!src) return;
  state.activeTraffic = src;
  const parent = el.parentElement;
  if (parent) {
    parent.querySelectorAll('.traffic-tab').forEach((t) => t.classList.remove('active'));
    el.classList.add('active');
  }
  saveState();
  renderTraffic(computeMetrics(state.periods[state.activePeriod] || createEmptyPeriod()));
}

function selectProdSubtab(el) {
  const parent = el.parentElement;
  if (!parent) return;
  parent.querySelectorAll('.prod-subtab').forEach((t) => t.classList.remove('active'));
  el.classList.add('active');
  const box = document.getElementById('products-list-box');
  if (box) {
    const m = computeMetrics(state.periods[state.activePeriod] || createEmptyPeriod());
    box.textContent = m.vendas > 0
      ? `Mostrando ${el.textContent.toLowerCase()} para ${PERIOD_LABELS[state.activePeriod]}.`
      : 'Carregando...';
  }
}

function refreshModalComputedFields() {
  const vendas = parseBRLInput(document.getElementById('input-vendas')?.value);
  const pedidos = Math.max(0, parseInt(document.getElementById('input-pedidos')?.value, 10) || 0);
  const compradores = Math.max(0, parseInt(document.getElementById('input-compradores')?.value, 10) || 0);
  const visitantes = Math.max(0, parseInt(document.getElementById('input-visitantes')?.value, 10) || 0);

  const setVal = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.value = v;
  };
  setVal('input-vpp', formatBRL(safeDiv(vendas, pedidos)));
  setVal('input-vpc', formatBRL(safeDiv(vendas, compradores)));
  setVal('input-conversao', `${(safeDiv(pedidos, visitantes) * 100).toFixed(2).replace('.', ',')}%`);
}

function openPersonalize() {
  checkMidnightReset();
  const p = state.periods[state.activePeriod] || createEmptyPeriod();
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val;
  };

  setVal('input-store-name', state.storeName);
  setVal('input-store-handle', state.storeHandle);
  setVal('input-badge', state.badge);
  setVal('input-a-enviar', state.aEnviar);
  setVal('input-cancelado', state.cancelado);
  setVal('input-devolucao', state.devolucao);
  setVal('input-em-avaliacao', state.emAvaliacao);
  setVal('input-recarga', state.recarga);

  const labelEl = document.getElementById('modal-period-label');
  if (labelEl) labelEl.textContent = PERIOD_LABELS[state.activePeriod] || 'Tempo Real';

  setVal('input-vendas', (p.vendas || 0).toFixed(2).replace('.', ','));
  setVal('input-pedidos', p.pedidos || 0);
  setVal('input-compradores', p.compradores || 0);
  setVal('input-visitantes', p.visitantes || 0);

  setVal('sim-interval-min', state.simulator.intervalMin);
  setVal('sim-qty', state.simulator.qty);
  setVal('sim-sale-value', String(state.simulator.saleValue).replace('.', ','));
  setVal('sim-visitors-per-sale', state.simulator.visitorsPerSale);

  const schedTimeEl = document.getElementById('sched-time');
  if (schedTimeEl && !schedTimeEl.value) {
    const { hm } = getBrasiliaParts();
    schedTimeEl.value = hm;
  }

  refreshModalComputedFields();
  renderSimUI();
  renderScheduledSalesList();

  const modal = document.getElementById('modal-personalize');
  if (modal) modal.classList.add('open');
}

function closePersonalize() {
  const modal = document.getElementById('modal-personalize');
  if (modal) modal.classList.remove('open');
}

function saveData() {
  const getVal = (id, fallback) => {
    const el = document.getElementById(id);
    return el ? el.value : fallback;
  };

  const prevBadge = Math.max(0, parseInt(state.badge, 10) || 0);
  const inputBadge = Math.max(0, parseInt(getVal('input-badge', prevBadge), 10) || 0);
  const prevAEnviar = Math.max(0, parseInt(state.aEnviar, 10) || 0);
  const inputAEnviar = Math.max(0, parseInt(getVal('input-a-enviar', prevAEnviar), 10) || 0);

  state.storeName = getVal('input-store-name', state.storeName);
  state.storeHandle = getVal('input-store-handle', state.storeHandle);
  state.cancelado = getVal('input-cancelado', state.cancelado);
  state.devolucao = getVal('input-devolucao', state.devolucao);
  state.emAvaliacao = getVal('input-em-avaliacao', state.emAvaliacao);
  state.recarga = getVal('input-recarga', state.recarga);

  const key = state.activePeriod;
  const target = state.periods[key] || createEmptyPeriod();
  const nextVendas = parseBRLInput(getVal('input-vendas', target.vendas));
  const nextPedidos = Math.max(0, parseInt(getVal('input-pedidos', target.pedidos), 10) || 0);
  const nextCompradores = Math.max(0, parseInt(getVal('input-compradores', target.compradores), 10) || 0);
  const nextVisitantes = Math.max(0, parseInt(getVal('input-visitantes', target.visitantes), 10) || 0);

  const diffVendas = nextVendas - (target.vendas || 0);
  const diffPedidos = nextPedidos - (target.pedidos || 0);
  const diffCompradores = nextCompradores - (target.compradores || 0);
  const diffVisitantes = nextVisitantes - (target.visitantes || 0);

  target.vendas = nextVendas;
  target.pedidos = nextPedidos;
  target.compradores = nextCompradores;
  target.visitantes = nextVisitantes;

  const { hour } = getBrasiliaParts();
  if (diffVendas !== 0) {
    target.hourlyVendas[hour] = Math.max(0, (target.hourlyVendas[hour] || 0) + diffVendas);
  }
  if (diffPedidos !== 0) {
    target.hourlyPedidos[hour] = Math.max(0, (target.hourlyPedidos[hour] || 0) + diffPedidos);
  }

  let nextAEnviar = inputAEnviar;
  let nextBadge = inputBadge;
  if (key === 'realtime' && diffPedidos > 0) {
    nextAEnviar += diffPedidos;
    nextBadge += diffPedidos;
  }
  state.aEnviar = String(Math.max(0, nextAEnviar));
  state.badge = String(Math.max(0, nextBadge));

  const propagate = Boolean(document.getElementById('input-propagate-totals')?.checked);
  if (propagate && key === 'realtime') {
    ['7d', '30d'].forEach((accKey) => {
      const acc = state.periods[accKey];
      acc.vendas = Math.max(0, (acc.vendas || 0) + diffVendas);
      acc.pedidos = Math.max(0, (acc.pedidos || 0) + diffPedidos);
      acc.compradores = Math.max(0, (acc.compradores || 0) + diffCompradores);
      acc.visitantes = Math.max(0, (acc.visitantes || 0) + diffVisitantes);
    });
  }

  syncSimInputsToState();
  saveState();
  renderAll();
  closePersonalize();
}

function generateBuyerSaleValue(baseValue) {
  const base = Math.max(5, Number(baseValue) || 89.9);
  const factor = 0.62 + Math.random() * 0.93;
  const centsOptions = [0, 0.5, 0.9];
  const raw = base * factor;
  const ending = centsOptions[Math.floor(Math.random() * centsOptions.length)];
  const val = Math.max(9.9, Math.floor(raw) + ending);
  return Number(val.toFixed(2));
}

function applyLiveSale(qty, saleValue, visitorsPerSale, exactBatch = false) {
  checkMidnightReset();
  const maxBatch = Math.max(1, parseInt(qty, 10) || 1);
  const batchOrders = exactBatch
    ? maxBatch
    : (maxBatch === 1 ? 1 : Math.floor(Math.random() * maxBatch) + 1);

  let batchTotal = 0;
  let uniqueBuyers = 0;
  let visitorsAdd = 0;

  for (let i = 0; i < batchOrders; i++) {
    const buyerAmount = generateBuyerSaleValue(saleValue);
    batchTotal += buyerAmount;
    if (Math.random() < 0.86 || uniqueBuyers === 0) {
      uniqueBuyers += 1;
    }
    const perOrderVisitors = Math.max(1, parseInt(visitorsPerSale, 10) || 12);
    visitorsAdd += Math.max(1, Math.round(perOrderVisitors * (0.65 + Math.random() * 0.8)));
  }

  const { hour } = getBrasiliaParts();

  ['realtime', '7d', '30d'].forEach((key) => {
    const p = state.periods[key];
    p.vendas = Number(((Number(p.vendas) || 0) + batchTotal).toFixed(2));
    p.pedidos = (parseInt(p.pedidos, 10) || 0) + batchOrders;
    p.compradores = (parseInt(p.compradores, 10) || 0) + uniqueBuyers;
    p.visitantes = (parseInt(p.visitantes, 10) || 0) + visitorsAdd;
  });

  state.aEnviar = String((Math.max(0, parseInt(state.aEnviar, 10) || 0)) + batchOrders);
  state.badge = String((Math.max(0, parseInt(state.badge, 10) || 0)) + batchOrders);
  state.periods.realtime.hourlyVendas[hour] = Number(((Number(state.periods.realtime.hourlyVendas[hour]) || 0) + batchTotal).toFixed(2));
  state.periods.realtime.hourlyPedidos[hour] = (parseInt(state.periods.realtime.hourlyPedidos[hour], 10) || 0) + batchOrders;
  state.simulator.totalGenerated = (parseInt(state.simulator.totalGenerated, 10) || 0) + batchOrders;
  state.simulator.lastBatchTotal = Number(batchTotal.toFixed(2));

  saveState();
  renderAll();
}

function addScheduledSale() {
  const hm = String(document.getElementById('sched-time')?.value || '').trim();
  if (!/^\d{2}:\d{2}$/.test(hm)) {
    alert('Escolha um horário válido (HH:MM).');
    return;
  }
  const qty = Math.max(1, parseInt(document.getElementById('sched-qty')?.value, 10) || 1);
  const saleValue = parseBRLInput(document.getElementById('sched-value')?.value || 89.9);
  const { dateKey } = getBrasiliaParts();

  state.scheduledSales.push({
    id: String(Date.now()) + '-' + Math.random().toString(36).slice(2, 6),
    dateKey,
    time: hm,
    qty,
    saleValue,
    executed: false
  });
  state.scheduledSales.sort((a, b) => a.time.localeCompare(b.time));
  saveState();
  renderScheduledSalesList();
}

function removeScheduledSale(id) {
  state.scheduledSales = state.scheduledSales.filter((item) => item.id !== id);
  saveState();
  renderScheduledSalesList();
}

function renderScheduledSalesList() {
  const box = document.getElementById('scheduled-sales-list');
  if (!box) return;
  if (!state.scheduledSales.length) {
    box.innerHTML = '<div class="sim-status-text">Nenhuma venda programada para hoje.</div>';
    return;
  }
  box.innerHTML = state.scheduledSales.map((item) => {
    const status = item.executed ? 'Concluída' : 'Agendada';
    return `
      <div class="scheduled-item ${item.executed ? 'done' : ''}">
        <span><strong>${item.time}</strong> • ${item.qty} pedido(s) ~${formatBRL(item.saleValue)} (${status})</span>
        <button type="button" onclick="removeScheduledSale('${item.id}')">Remover</button>
      </div>
    `;
  }).join('');
}

function processScheduledSales() {
  const { dateKey, hm } = getBrasiliaParts();
  let changed = false;
  state.scheduledSales.forEach((item) => {
    if (!item.executed && item.dateKey === dateKey && item.time <= hm) {
      item.executed = true;
      applyLiveSale(item.qty, item.saleValue, state.simulator.visitorsPerSale, true);
      changed = true;
    }
  });
  if (changed) {
    saveState();
    renderScheduledSalesList();
  }
}

function syncSimInputsToState() {
  const rawInterval = String(document.getElementById('sim-interval-min')?.value || '5').replace(',', '.');
  state.simulator.intervalMin = Math.max(0.05, parseFloat(rawInterval) || 5);
  state.simulator.qty = Math.max(1, parseInt(document.getElementById('sim-qty')?.value, 10) || 1);
  state.simulator.saleValue = parseBRLInput(document.getElementById('sim-sale-value')?.value || 89.9);
  state.simulator.visitorsPerSale = Math.max(0, parseInt(document.getElementById('sim-visitors-per-sale')?.value, 10) || 0);
}

function processSimulatorTick() {
  const sim = state.simulator;
  if (!sim || !sim.active) return;

  const intervalMs = Math.max(1000, Math.round((Number(sim.intervalMin) || 5) * 60 * 1000));
  const now = Date.now();

  if (!sim.nextSaleAt || sim.nextSaleAt > now + intervalMs * 2) {
    sim.nextSaleAt = now + intervalMs;
    saveState();
    return;
  }

  let fired = false;
  let guard = 0;
  while (sim.nextSaleAt <= now && guard < 20) {
    applyLiveSale(sim.qty, sim.saleValue, sim.visitorsPerSale, false);
    sim.nextSaleAt += intervalMs;
    fired = true;
    guard++;
  }

  if (fired) {
    saveState();
  }
}

function startLiveSimulation() {
  stopLiveSimulation(false);
  syncSimInputsToState();

  const intervalMs = Math.max(1000, Math.round(state.simulator.intervalMin * 60 * 1000));
  state.simulator.active = true;
  state.simulator.nextSaleAt = Date.now() + intervalMs;
  saveState();
  renderSimUI();
}

function stopLiveSimulation(persist = true) {
  if (persist) {
    state.simulator.active = false;
    state.simulator.nextSaleAt = 0;
    saveState();
  }
  renderSimUI();
}

function toggleLiveSimulation() {
  if (state.simulator.active) {
    stopLiveSimulation(true);
  } else {
    startLiveSimulation();
  }
}

function triggerManualLiveSale() {
  syncSimInputsToState();
  applyLiveSale(state.simulator.qty, state.simulator.saleValue, state.simulator.visitorsPerSale, true);
}

function renderSimUI() {
  const sim = state.simulator;
  const btn = document.getElementById('btn-sim-toggle');
  const statusEl = document.getElementById('sim-status-text');
  const banner = document.getElementById('live-sim-banner');

  if (banner) {
    banner.style.display = 'none';
  }

  const lastInfo = sim.lastBatchTotal > 0 ? ` • Último lote: ${formatBRL(sim.lastBatchTotal)}` : '';
  const desc = `até ${sim.qty} pedido(s) variados (~${formatBRL(sim.saleValue)}) a cada ${sim.intervalMin} min`;

  if (btn) {
    btn.textContent = sim.active ? 'Pausar Ao Vivo' : 'Iniciar Ao Vivo';
    btn.classList.toggle('running', Boolean(sim.active));
  }
  if (statusEl) {
    statusEl.textContent = sim.active
      ? `Rodando: ${desc}${lastInfo} • Reset 00:00 (GMT-3)`
      : `Ao vivo pausado${lastInfo} • Reset automático às 00:00 (GMT-3)`;
  }
}

function compressImageToDataUrl(file, maxSize, quality, callback) {
  const reader = new FileReader();
  reader.onload = function (ev) {
    const img = new Image();
    img.onload = function () {
      const ratio = Math.min(maxSize / img.width, maxSize / img.height, 1);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * ratio));
      canvas.height = Math.max(1, Math.round(img.height * ratio));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        callback(String(ev.target.result || ''));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      callback(canvas.toDataURL('image/jpeg', quality));
    };
    img.src = String(ev.target.result || '');
  };
  reader.readAsDataURL(file);
}

function setupImagePicker(inputId, imgId, storageKey, maxSize) {
  const input = document.getElementById(inputId);
  const img = document.getElementById(imgId);
  if (!input || !img) return;

  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) img.src = saved;
  } catch (e) {
    // Ignora
  }

  input.addEventListener('change', function () {
    const file = this.files && this.files[0];
    if (!file) return;

    compressImageToDataUrl(file, maxSize, 0.82, function (dataUrl) {
      img.src = dataUrl;
      try {
        localStorage.setItem(storageKey, dataUrl);
      } catch (err) {
        alert('A imagem é grande demais para o armazenamento do navegador.');
      }
    });
  });
}

function resetImages() {
  const defaults = [
    ['display-img-assistente', IMG_KEYS.assistente, '20261220_212259_0000.png'],
    ['display-img-curso1', IMG_KEYS.curso1, 'curso1.png'],
    ['display-img-curso2', IMG_KEYS.curso2, 'curso2.png']
  ];

  defaults.forEach(([imgId, key, src]) => {
    try {
      localStorage.removeItem(key);
    } catch (e) {
      // Ignora
    }
    const img = document.getElementById(imgId);
    if (img) img.src = src;
  });
}

function updateLiveClock() {
  checkMidnightReset();
  const { hour, minute, text } = getBrasiliaParts(new Date());

  ['perf-clock-vendas', 'perf-clock-produto'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  });

  const totalMinutes = hour * 60 + minute;
  const x = Math.max(0, Math.min(600, (totalMinutes / 1439) * 600));

  const line = document.getElementById('chart-progress-line');
  const halo = document.getElementById('chart-progress-halo');
  const dot = document.getElementById('chart-progress-dot');

  if (line) line.setAttribute('x2', x.toFixed(1));
  if (halo) {
    halo.setAttribute('cx', x.toFixed(1));
    halo.setAttribute('cy', '132');
  }
  if (dot) {
    dot.setAttribute('cx', x.toFixed(1));
    dot.setAttribute('cy', '132');
  }
}

function startEngine() {
  updateLiveClock();
  processScheduledSales();
  processSimulatorTick();

  if (engineTimer) clearInterval(engineTimer);
  engineTimer = setInterval(() => {
    updateLiveClock();
    processScheduledSales();
    processSimulatorTick();
  }, 1000);
}

function setupShortcutsIndicator() {
  const scrollEl = document.getElementById('shortcuts-scroll');
  const thumbEl = document.getElementById('shortcuts-thumb');
  if (!scrollEl || !thumbEl) return;

  const updateThumb = () => {
    const maxScroll = scrollEl.scrollWidth - scrollEl.clientWidth;
    if (maxScroll <= 0) {
      thumbEl.style.transform = 'translateX(0%)';
      return;
    }
    const pct = scrollEl.scrollLeft / maxScroll;
    const maxShift = (100 / 55 - 1) * 100;
    thumbEl.style.transform = `translateX(${(pct * maxShift).toFixed(1)}%)`;
  };

  scrollEl.addEventListener('scroll', updateThumb, { passive: true });
  window.addEventListener('resize', updateThumb);
  updateThumb();
}

document.addEventListener('DOMContentLoaded', function () {
  checkMidnightReset();
  bindPorMesDoubleTriggers();
  renderAll();
  setupImagePicker('input-img-assistente', 'display-img-assistente', IMG_KEYS.assistente, 240);
  setupImagePicker('input-img-curso1', 'display-img-curso1', IMG_KEYS.curso1, 640);
  setupImagePicker('input-img-curso2', 'display-img-curso2', IMG_KEYS.curso2, 640);
  setupShortcutsIndicator();
  startEngine();

  ['input-vendas', 'input-pedidos', 'input-compradores', 'input-visitantes'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', refreshModalComputedFields);
  });
});
