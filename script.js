(() => {
  const TZ_OFFSET_MIN = -180; // GMT-03 (America/Sao_Paulo)
  const STORAGE_KEY = "painel_ao_vivo_state_v1";
  const MEDIA_DB_NAME = "painel_ao_vivo_media_v1";
  const MEDIA_STORE = "images";
  const LAYOUT_KEY = "painel_ao_vivo_layout_v1";

  const DEFAULT_LAYOUT = {
    shopeeSize: 40,
    bagSize: 190,
    bagPosX: 22,
    cardScale: 100
  };

  // Intervalos intercalados em segundos: 30s, 4m, 7m, 2m, 5m, 3m, 6m
  const RANDOM_INTERVAL_POOL_SEC = [30, 240, 420, 120, 300, 180, 360];

  let layoutSettings = loadLayoutSettings();
  let climbRafId = null;
  let hintTimeoutId = null;

  function makeThumbSvg(bg, fg, label) {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' rx='8' fill='${bg}'/><rect x='14' y='18' width='36' height='32' rx='5' fill='${fg}' opacity='0.18'/><path d='M24 18v-4a8 8 0 0 1 16 0v4' stroke='${fg}' stroke-width='3' fill='none'/><text x='32' y='40' text-anchor='middle' font-family='Roboto,sans-serif' font-size='11' font-weight='700' fill='${fg}'>${label}</text></svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }

  const PRODUCT_CATALOG = [
    { id: "natal-1", name: "Pisca-Pisca LED Natal 10m", cat: "Natal", basePrice: 34, thumb: makeThumbSvg("#fff1ee", "#ee4d2d", "LED") },
    { id: "natal-2", name: "Árvore de Natal Nevadas 1,5m", cat: "Natal", basePrice: 118, thumb: makeThumbSvg("#eef7f2", "#1f7a4c", "1.5m") },
    { id: "natal-3", name: "Guirlanda Decorativa Vermelha", cat: "Natal", basePrice: 49, thumb: makeThumbSvg("#fdecec", "#c62828", "MIX") },
    { id: "natal-4", name: "Kit Bolas Natalinas 24un", cat: "Natal", basePrice: 28, thumb: makeThumbSvg("#fff7e6", "#d97706", "24un") },
    { id: "eletro-1", name: "Mini Luminária USB Touch", cat: "Eletrônicos", basePrice: 29, thumb: makeThumbSvg("#eef4ff", "#2563eb", "USB") },
    { id: "eletro-2", name: "Carregador Turbo GaN 33W", cat: "Eletrônicos", basePrice: 67, thumb: makeThumbSvg("#f1f5f9", "#0f172a", "33W") },
    { id: "eletro-3", name: "Fone Bluetooth TWS ANC", cat: "Eletrônicos", basePrice: 89, thumb: makeThumbSvg("#f3e8ff", "#7e22ce", "TWS") },
    { id: "eletro-4", name: "Ring Light de Mesa LED", cat: "Eletrônicos", basePrice: 58, thumb: makeThumbSvg("#fff1f2", "#e11d48", "RING") },
    { id: "casa-1", name: "Organizador Acrílico Bancada", cat: "Casa", basePrice: 42, thumb: makeThumbSvg("#f0f9ff", "#0284c7", "ORG") },
    { id: "casa-2", name: "Kit Potes Herméticos 6 Peças", cat: "Casa", basePrice: 74, thumb: makeThumbSvg("#ecfeff", "#0e7490", "6P") },
    { id: "casa-3", name: "Jogo Americano Impermeável", cat: "Casa", basePrice: 24, thumb: makeThumbSvg("#fefce8", "#a16207", "MESA") },
    { id: "casa-4", name: "Difusor Elétrico Aromas", cat: "Casa", basePrice: 63, thumb: makeThumbSvg("#faf5ff", "#6d28d9", "AROMA") },
    { id: "banho-1", name: "Toalha Felpuda Algodão 500g", cat: "Banho", basePrice: 46, thumb: makeThumbSvg("#eff6ff", "#1d4ed8", "500g") },
    { id: "banho-2", name: "Tapete Antiderrapante Nuvem", cat: "Banho", basePrice: 27, thumb: makeThumbSvg("#f8fafc", "#475569", "BATH") },
    { id: "banho-3", name: "Kit Saboneteira + Porta-Escova", cat: "Banho", basePrice: 38, thumb: makeThumbSvg("#f0fdf4", "#15803d", "KIT") },
    { id: "banho-4", name: "Chuveirinho Pressurizado Filtro", cat: "Banho", basePrice: 54, thumb: makeThumbSvg("#e0f2fe", "#0369a1", "DUCHA") }
  ];

  function getGmt3Now() {
    const now = new Date();
    const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
    return new Date(utcMs + TZ_OFFSET_MIN * 60000);
  }

  function formatDateKey(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function formatBrDate(d) {
    const day = String(d.getDate()).padStart(2, "0");
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const y = d.getFullYear();
    return `${day}/${m}/${y}`;
  }

  function formatTimestamp(d) {
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    const ss = String(d.getSeconds()).padStart(2, "0");
    return `${formatBrDate(d)} ${hh}:${mm}:${ss} (GMT-03)`;
  }

  function formatBRL(val) {
    const num = Number(val) || 0;
    return num.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function formatIntervalLabel(sec) {
    if (sec < 60) return `${sec}s`;
    const min = Math.round(sec / 60);
    return `${min} min`;
  }

  function parseBRLInput(raw) {
    if (typeof raw === "number") return Number.isFinite(raw) ? raw : 0;
    const cleaned = String(raw || "")
      .replace(/[^\d,.-]/g, "")
      .replace(/\.(?=\d{3}(?:,|$))/g, "")
      .replace(",", ".");
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function seededRandom(seedStr) {
    let h = 2166136261;
    for (let i = 0; i < seedStr.length; i++) {
      h ^= seedStr.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return () => {
      h += 0x6d2b79f5;
      let t = Math.imul(h ^ (h >>> 15), 1 | h);
      t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function buildDailyTop5(dateKey) {
    const rand = seededRandom(`top5-${dateKey}`);
    const pool = [...PRODUCT_CATALOG];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, 5).map((item, idx) => {
      const units = Math.max(1, Math.round((5 - idx) * (2 + rand() * 2)));
      const revenue = Number((units * item.basePrice).toFixed(2));
      return { ...item, units, revenue, manual: true };
    });
  }

  function buildYesterdaySeries(dateKey) {
    const rand = seededRandom(`yday-${dateKey}`);
    const arr = new Array(24).fill(0);
    let acc = 0;
    for (let h = 0; h < 24; h++) {
      const factor = h >= 8 && h <= 22 ? 0.6 + rand() * 1.4 : rand() * 0.2;
      acc += Math.round(factor * 18);
      arr[h] = acc;
    }
    return arr;
  }

  function calcCommission(unitPrice, qty, profile, customPct) {
    const gross = unitPrice * qty;
    if (profile === "custom") return gross * (Math.max(0, Number(customPct) || 0) / 100);
    if (profile === "cpf") {
      const fixed = unitPrice < 80 ? 4.5 : 16;
      return gross * 0.2 + fixed * qty;
    }
    if (unitPrice < 80) return gross * 0.2 + 4.5 * qty;
    if (unitPrice < 200) return gross * 0.14 + 16 * qty;
    if (unitPrice < 500) return gross * 0.14 + 20 * qty;
    return gross * 0.14 + 26 * qty;
  }

  function randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function pickNextRandomIntervalSec(prevSec = null) {
    const candidates = RANDOM_INTERVAL_POOL_SEC.filter((s) => s !== prevSec);
    if (prevSec === 30) {
      const longer = candidates.filter((s) => s >= 180);
      return longer[randomInt(0, longer.length - 1)];
    }
    return candidates[randomInt(0, candidates.length - 1)];
  }

  function getPeriodWeight(hour) {
    if (hour < 6) return 0.12;
    if (hour < 12) return 0.55;
    if (hour < 18) return 1.15;
    return 1.95;
  }

  function generateRealisticDayMetrics() {
    const nowGmt3 = getGmt3Now();
    const currentHour = nowGmt3.getHours();
    const currentMin = nowGmt3.getMinutes();

    const minP = Math.max(1, Number(state.minPrice) || 22);
    const maxP = Math.max(minP, Number(state.maxPrice) || 120);

    const hourlySales = new Array(24).fill(0);
    let totalSales = 0;
    let totalCommission = 0;
    let totalOrders = 0;
    let totalUnits = 0;
    let totalVisitors = 0;
    let totalClicks = 0;

    for (let h = 0; h <= currentHour; h++) {
      const weight = getPeriodWeight(h);
      const frac = h === currentHour ? Math.max(0.25, currentMin / 60) : 1;
      const ordersInHour = Math.max(h >= 7 ? 1 : 0, Math.round((1 + Math.random() * 3.2) * weight * frac));

      let hourGross = 0;
      for (let i = 0; i < ordersInHour; i++) {
        const qty = Math.random() < 0.72 ? 1 : randomInt(2, 3);
        const periodFactor = h < 12 ? 0.85 : h < 18 ? 1.05 : 1.2;
        const unitPrice = Math.max(minP, Number((randomInt(minP, maxP) * periodFactor).toFixed(2)));
        const gross = Number((unitPrice * qty).toFixed(2));
        const fee = calcCommission(unitPrice, qty, state.feeProfile, state.customFee);

        hourGross += gross;
        totalSales += gross;
        totalCommission += fee;
        totalOrders += 1;
        totalUnits += qty;
      }

      hourlySales[h] = Number(hourGross.toFixed(2));
      const visitorsInHour = Math.round(ordersInHour * randomInt(14, 28) * (h >= 18 ? 1.15 : 1));
      const clicksInHour = visitorsInHour + randomInt(6, 24);
      totalVisitors += visitorsInHour;
      totalClicks += clicksInHour;
    }

    const repeatRatio = 0.14 + Math.random() * 0.12;
    state.salesTotal = Number(totalSales.toFixed(2));
    state.commissionTotal = Number(totalCommission.toFixed(2));
    state.orders = totalOrders;
    state.units = totalUnits;
    state.visitors = totalVisitors;
    state.clicks = totalClicks;
    state.buyers = Math.max(1, Math.round(totalOrders * (1 - repeatRatio)));
    state.hourlySales = hourlySales;
    state.lastTickEpochSec = Math.floor(Date.now() / 1000);
    state.nextIntervalSec = pickNextRandomIntervalSec(state.nextIntervalSec);
    state.intervalSec = state.nextIntervalSec;
  }

  // Subida gradual do valor total e da linha laranja até o valor informado
  function animateSalesToTarget(targetValue) {
    if (climbRafId) cancelAnimationFrame(climbRafId);

    const nowGmt3 = getGmt3Now();
    const currentHour = nowGmt3.getHours();
    const startTotal = Number(state.salesTotal) || 0;
    const endTotal = Math.max(0, Number(targetValue) || 0);
    const baseHourly = [...state.hourlySales];

    const weights = [];
    let weightSum = 0;
    for (let h = 0; h <= currentHour; h++) {
      const w = Math.max(0.08, getPeriodWeight(h) * (0.75 + Math.random() * 0.5));
      weights.push(w);
      weightSum += w;
    }

    const durationMs = 2600;
    const startTime = performance.now();

    function step(now) {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const currentTotal = startTotal + (endTotal - startTotal) * eased;

      state.salesTotal = Number(currentTotal.toFixed(2));

      const nextHourly = new Array(24).fill(0);
      for (let h = 0; h <= currentHour; h++) {
        const share = weightSum > 0 ? weights[h] / weightSum : 1 / (currentHour + 1);
        const targetHourVal = endTotal * share;
        const startHourVal = baseHourly[h] || 0;
        nextHourly[h] = Number((startHourVal + (targetHourVal - startHourVal) * eased).toFixed(2));
      }
      state.hourlySales = nextHourly;

      if (state.orders === 0 && endTotal > 0) {
        state.orders = Math.max(1, Math.round(endTotal / 65));
        state.units = Math.max(state.orders, Math.round(state.orders * 1.3));
        state.visitors = state.orders * 18;
        state.clicks = state.visitors + state.orders * 6;
        state.buyers = Math.max(1, Math.round(state.orders * 0.85));
      }

      renderMetrics();
      renderChart(getGmt3Now());

      if (t < 1) {
        climbRafId = requestAnimationFrame(step);
      } else {
        climbRafId = null;
        saveState();
      }
    }

    climbRafId = requestAnimationFrame(step);
  }

  function createDefaultState(dateKey) {
    const nextInterval = pickNextRandomIntervalSec(null);
    return {
      dateKey,
      running: true,
      intervalSec: nextInterval,
      nextIntervalSec: nextInterval,
      minPrice: 22,
      maxPrice: 120,
      feeProfile: "cnpj2026",
      customFee: 18,
      lastTickEpochSec: Math.floor(Date.now() / 1000),
      salesTotal: 0,
      commissionTotal: 0,
      orders: 0,
      units: 0,
      visitors: 0,
      clicks: 0,
      buyers: 0,
      hourlySales: new Array(24).fill(0),
      yesterdaySeries: buildYesterdaySeries(dateKey),
      top5: buildDailyTop5(dateKey)
    };
  }

  function loadState() {
    const todayKey = formatDateKey(getGmt3Now());
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState(todayKey);
      const parsed = JSON.parse(raw);
      if (parsed.dateKey !== todayKey) {
        const next = createDefaultState(todayKey);
        next.running = parsed.running ?? true;
        next.minPrice = parsed.minPrice ?? 22;
        next.maxPrice = parsed.maxPrice ?? 120;
        next.feeProfile = parsed.feeProfile ?? "cnpj2026";
        next.customFee = parsed.customFee ?? 18;
        if (Array.isArray(parsed.top5) && parsed.top5.length >= 5) next.top5 = parsed.top5;
        return next;
      }
      const merged = { ...createDefaultState(todayKey), ...parsed };
      if (!Array.isArray(merged.top5) || merged.top5.length < 5) merged.top5 = buildDailyTop5(todayKey);
      if (!merged.nextIntervalSec || merged.nextIntervalSec < 30) merged.nextIntervalSec = pickNextRandomIntervalSec(null);
      return merged;
    } catch {
      return createDefaultState(todayKey);
    }
  }

  let state = loadState();

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
  }

  function openMediaDb() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) return reject(new Error("no-idb"));
      const req = indexedDB.open(MEDIA_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(MEDIA_STORE)) db.createObjectStore(MEDIA_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function savePersistentImage(key, dataUrl) {
    try {
      localStorage.setItem(`painel_img_${key}`, dataUrl);
      return;
    } catch {}
    try {
      const db = await openMediaDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(MEDIA_STORE, "readwrite");
        tx.objectStore(MEDIA_STORE).put(dataUrl, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {}
  }

  async function loadPersistentImage(key) {
    try {
      const lsVal = localStorage.getItem(`painel_img_${key}`);
      if (lsVal) return lsVal;
    } catch {}
    try {
      const db = await openMediaDb();
      return await new Promise((resolve) => {
        const tx = db.transaction(MEDIA_STORE, "readonly");
        const req = tx.objectStore(MEDIA_STORE).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }

  function loadLayoutSettings() {
    try {
      const raw = localStorage.getItem(LAYOUT_KEY);
      return raw ? { ...DEFAULT_LAYOUT, ...JSON.parse(raw) } : { ...DEFAULT_LAYOUT };
    } catch {
      return { ...DEFAULT_LAYOUT };
    }
  }

  function saveLayoutSettings(layout) {
    try {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
    } catch {}
  }

  function applyLayoutToDom(layout) {
    const shopeeImg = document.getElementById("shopeeLogoImg");
    const bagContainer = document.getElementById("watermarkContainer");
    const salesCard = document.getElementById("totalSalesCard");

    if (shopeeImg) shopeeImg.style.maxHeight = `${layout.shopeeSize}px`;
    if (bagContainer) {
      bagContainer.style.width = `${layout.bagSize}px`;
      bagContainer.style.height = `${Number(layout.bagSize) + 10}px`;
      bagContainer.style.right = `${layout.bagPosX}px`;
    }
    if (salesCard) salesCard.style.transform = `scale(${layout.cardScale / 100})`;

    const setRange = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = String(val);
    };
    const setText = (id, txt) => {
      const el = document.getElementById(id);
      if (el) el.textContent = txt;
    };

    setRange("shopeeSizeRange", layout.shopeeSize);
    setRange("bagSizeRange", layout.bagSize);
    setRange("bagPosXRange", layout.bagPosX);
    setRange("cardScaleRange", layout.cardScale);

    setText("shopeeSizeVal", `${layout.shopeeSize}px`);
    setText("bagSizeVal", `${layout.bagSize}px`);
    setText("bagPosXVal", `${layout.bagPosX}px`);
    setText("cardScaleVal", `${layout.cardScale}%`);
  }

  async function restoreSavedVisuals() {
    layoutSettings = loadLayoutSettings();
    applyLayoutToDom(layoutSettings);

    const mappings = [
      { key: "headerBg", id: "headerBgImg", showAsBlock: true, round: false },
      { key: "storeLogo", id: "storeLogoImg", showAsBlock: false, round: true },
      { key: "shopeeLogo", id: "shopeeLogoImg", showAsBlock: false, round: false },
      { key: "watermark", id: "watermarkImg", showAsBlock: false, round: false }
    ];

    for (const item of mappings) {
      const saved = await loadPersistentImage(item.key);
      const img = document.getElementById(item.id);
      if (saved && img) {
        img.src = saved;
        if (item.showAsBlock) img.style.display = "block";
        if (item.round) img.style.borderRadius = "50%";
      }
    }

    for (let i = 0; i < state.top5.length; i++) {
      const prod = state.top5[i];
      if (!prod) continue;
      const savedProdImg = await loadPersistentImage(`top5_${prod.id}`);
      if (savedProdImg) prod.thumb = savedProdImg;
    }

    renderTop5();
    renderTop5Editor();
  }

  function bindImagePreview(input, key, imgId, showAsBlock = false, round = false) {
    if (!input) return;
    input.addEventListener("change", function () {
      if (this.files && this.files[0]) {
        const reader = new FileReader();
        reader.onload = async function (evt) {
          const dataUrl = evt.target.result;
          const img = document.getElementById(imgId);
          if (img) {
            img.src = dataUrl;
            if (showAsBlock) img.style.display = "block";
            if (round) img.style.borderRadius = "50%";
          }
          await savePersistentImage(key, dataUrl);
        };
        reader.readAsDataURL(this.files[0]);
      }
    });
  }

  function pickSaleItem(customName, customPrice) {
    const hasCustom = Boolean(customName && customName.trim());
    const minP = Math.max(1, Number(state.minPrice) || 22);
    const maxP = Math.max(minP, Number(state.maxPrice) || 120);
    const unitPrice = customPrice && Number(customPrice) > 0 ? Number(customPrice) : randomInt(minP, maxP);

    if (hasCustom) {
      return { id: `manual-${customName.trim().toLowerCase().slice(0, 18)}`, name: customName.trim(), cat: "Manual", unitPrice };
    }
    const base = PRODUCT_CATALOG[randomInt(0, PRODUCT_CATALOG.length - 1)];
    return { id: base.id, name: base.name, cat: base.cat, unitPrice };
  }

  function applySale({ productName = "", unitPrice = null, qty = null, hour = null } = {}) {
    const nowGmt3 = getGmt3Now();
    const saleHour = hour !== null ? hour : nowGmt3.getHours();
    const quantity = qty !== null ? Math.max(1, Number(qty) || 1) : randomInt(1, 3);
    const chosen = pickSaleItem(productName, unitPrice);
    const gross = chosen.unitPrice * quantity;
    const fee = calcCommission(chosen.unitPrice, quantity, state.feeProfile, state.customFee);

    state.salesTotal = Number((state.salesTotal + gross).toFixed(2));
    state.commissionTotal = Number((state.commissionTotal + fee).toFixed(2));
    state.orders += 1;
    state.units += quantity;

    const addedVisitors = randomInt(4, 14);
    const addedClicks = addedVisitors + randomInt(2, 10);
    state.visitors += addedVisitors;
    state.clicks += addedClicks;

    const isRepeatBuyer = state.buyers > 0 && Math.random() < 0.22;
    if (!isRepeatBuyer) state.buyers += 1;

    state.hourlySales[saleHour] = Number((state.hourlySales[saleHour] + gross).toFixed(2));
  }

  function updateNextAutoHint() {
    const hint = document.getElementById("nextAutoSaleHint");
    if (!hint) return;
    if (!state.running) {
      hint.textContent = "Auto: pausado";
      return;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    const waitSec = state.nextIntervalSec || pickNextRandomIntervalSec(null);
    const rem = Math.max(0, waitSec - (nowSec - (state.lastTickEpochSec || nowSec)));
    hint.textContent = `Próx.: ${rem}s (${formatIntervalLabel(waitSec)})`;
  }

  function catchUpMissedSales() {
    if (!state.running) return;
    const nowSec = Math.floor(Date.now() / 1000);
    let lastTick = state.lastTickEpochSec || nowSec;
    let nextWait = state.nextIntervalSec || pickNextRandomIntervalSec(null);
    let safetyCount = 0;

    while (nowSec - lastTick >= nextWait && safetyCount < 8) {
      applySale();
      lastTick += nextWait;
      nextWait = pickNextRandomIntervalSec(nextWait);
      safetyCount++;
    }

    if (safetyCount > 0) {
      state.lastTickEpochSec = nowSec;
      state.nextIntervalSec = nextWait;
      state.intervalSec = nextWait;
      saveState();
    }
  }

  function renderMetrics() {
    const setTxt = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    setTxt("totalSalesAmount", formatBRL(state.salesTotal));
    setTxt("metricVisitors", String(state.visitors));
    setTxt("metricClicks", String(state.clicks));
    setTxt("metricOrders", String(state.orders));
    setTxt("metricUnits", String(state.units));
    setTxt("metricBuyers", String(state.buyers));

    const conv = state.visitors > 0 ? (state.orders / state.visitors) * 100 : 0;
    setTxt("metricConversion", `${conv.toFixed(2).replace(".", ",")}%`);
    updateNextAutoHint();
  }

  function renderChart(nowGmt3) {
    const currentHour = nowGmt3.getHours();
    const currentMin = nowGmt3.getMinutes();
    const progressRatio = Math.min(1, Math.max(0.02, (currentHour + currentMin / 60) / 23));

    const yAxisEl = document.getElementById("chartYAxis");
    const todayLineEl = document.getElementById("todayLine");
    const yesterdayLineEl = document.getElementById("yesterdayLine");
    const dotEl = document.getElementById("currentDot");

    const todayCum = [];
    let accToday = 0;
    for (let h = 0; h <= currentHour; h++) {
      accToday += state.hourlySales[h] || 0;
      todayCum.push(accToday);
    }

    const maxVal = Math.max(1, accToday, state.yesterdaySeries[currentHour] || 0);
    const step = maxVal / 5;
    if (yAxisEl) {
      const ticks = [5, 4, 3, 2, 1, 0].map((i) => {
        const v = i * step;
        if (maxVal === 1) return String(Number((i * 0.2).toFixed(1))).replace(".", ",");
        return v >= 100 ? Math.round(v).toLocaleString("pt-BR") : v.toFixed(1).replace(".", ",");
      });
      yAxisEl.innerHTML = ticks.map((t) => `<span>${t}</span>`).join("");
    }

    const width = 1000;
    const height = 240;

    const yPts = state.yesterdaySeries.map((val, h) => {
      const x = (h / 23) * width;
      const y = height - Math.min(1, val / maxVal) * (height - 16) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

    const tPts = todayCum.map((val, h) => {
      const x = (h / 23) * width;
      const y = height - Math.min(1, val / maxVal) * (height - 16) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

    if (yesterdayLineEl) yesterdayLineEl.setAttribute("points", yPts.join(" "));
    if (todayLineEl) todayLineEl.setAttribute("points", tPts.join(" "));

    const lastTodayVal = todayCum[todayCum.length - 1] || 0;
    const dotLeftPct = progressRatio * 100;
    const dotBottomPx = Math.min(height - 18, (lastTodayVal / maxVal) * (height - 16));

    if (dotEl) {
      dotEl.style.left = `${dotLeftPct}%`;
      dotEl.style.bottom = `${dotBottomPx - 4}px`;
    }
  }

  function bindTop5ImageEvents() {
    const container = document.getElementById("topProductsContainer");
    if (!container) return;

    container.querySelectorAll(".top-product-thumb-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const idx = Number(btn.dataset.topIndex);
        const input = document.getElementById(`topProductFile-${idx}`);
        if (input) input.click();
      });
    });

    container.querySelectorAll(".top-product-file").forEach((input) => {
      input.addEventListener("change", function () {
        const idx = Number(this.dataset.topIndex);
        const item = state.top5[idx];
        if (!item || !this.files || !this.files[0]) return;

        const reader = new FileReader();
        reader.onload = async function (evt) {
          const dataUrl = evt.target.result;
          item.thumb = dataUrl;
          saveState();
          await savePersistentImage(`top5_${item.id}`, dataUrl);
          renderTop5();
        };
        reader.readAsDataURL(this.files[0]);
      });
    });
  }

  function renderTop5() {
    const container = document.getElementById("topProductsContainer");
    if (!container) return;

    const list = (state.top5 || []).slice(0, 5);
    container.className = "top-products-list";
    container.innerHTML = list
      .map((item, idx) => {
        const catalogMatch = PRODUCT_CATALOG.find((p) => p.id === item.id || p.name === item.name);
        const thumbSrc = item.thumb || (catalogMatch && catalogMatch.thumb) || makeThumbSvg("#fff1ee", "#ee4d2d", "ITEM");
        const displayRevenue = Math.max(0, Number(item.revenue) || 0);

        return `
          <div class="top-product-row">
            <span class="top-rank">${idx + 1}</span>
            <button type="button" class="top-product-thumb-btn" data-top-index="${idx}" aria-label="Trocar imagem do produto ${idx + 1}">
              <img class="top-product-thumb" src="${thumbSrc}" alt="${item.name}" />
            </button>
            <input type="file" id="topProductFile-${idx}" class="top-product-file" data-top-index="${idx}" accept="image/*" hidden />
            <div class="top-product-info">
              <span class="top-product-name">${item.name}</span>
              <span class="top-product-meta">${item.cat || "Produto"} · ${Math.max(0, Number(item.units) || 0)} un</span>
            </div>
            <span class="top-product-val">R$ ${formatBRL(displayRevenue)}</span>
          </div>
        `;
      })
      .join("");

    bindTop5ImageEvents();
  }

  function renderTop5Editor() {
    const editor = document.getElementById("top5EditorList");
    if (!editor) return;

    const list = (state.top5 || []).slice(0, 5);
    editor.innerHTML = list
      .map(
        (item, idx) => `
        <div class="top5-editor-row">
          <span>${idx + 1}</span>
          <input type="text" class="top5-name-input" data-idx="${idx}" value="${(item.name || "").replace(/"/g, "&quot;")}" placeholder="Produto ${idx + 1}" />
          <input type="number" class="top5-units-input" data-idx="${idx}" min="0" value="${Number(item.units) || 0}" title="Unidades" />
          <input type="text" class="top5-rev-input" data-idx="${idx}" value="${formatBRL(item.revenue)}" title="Valor R$" />
        </div>
      `
      )
      .join("");
  }

  function showFullscreenHint() {
    const hint = document.getElementById("fullscreenHint");
    if (!hint) return;
    hint.classList.add("visible");
    if (hintTimeoutId) clearTimeout(hintTimeoutId);
    hintTimeoutId = setTimeout(() => {
      hint.classList.remove("visible");
    }, 3500);
  }

  function updateClockAndDates() {
    const nowGmt3 = getGmt3Now();
    const todayKey = formatDateKey(nowGmt3);

    if (todayKey !== state.dateKey) {
      const savedTop5 = state.top5;
      state = createDefaultState(todayKey);
      if (Array.isArray(savedTop5) && savedTop5.length >= 5) state.top5 = savedTop5;
      saveState();
    }

    const tsEl = document.getElementById("heroTimestamp");
    if (tsEl) tsEl.textContent = formatTimestamp(nowGmt3);

    const yesterday = new Date(nowGmt3.getTime() - 86400000);
    const yLabel = document.getElementById("yesterdayDateLabel");
    if (yLabel) yLabel.textContent = formatBrDate(yesterday);

    renderChart(nowGmt3);
    updateNextAutoHint();
  }

  function initControls() {
    const headerBgInput = document.getElementById("headerBgInput");
    const storeLogoInput = document.getElementById("storeLogoInput");
    const shopeeLogoInput = document.getElementById("shopeeLogoInput");
    const watermarkInput = document.getElementById("watermarkInput");

    document.getElementById("heroHeader")?.addEventListener("dblclick", (e) => {
      if (e.target.id === "heroHeader" || e.target.id === "headerBgImg") headerBgInput?.click();
    });
    document.getElementById("storeLogoTrigger")?.addEventListener("click", () => storeLogoInput?.click());
    document.getElementById("shopeeLogoTrigger")?.addEventListener("click", () => shopeeLogoInput?.click());
    document.getElementById("watermarkContainer")?.addEventListener("click", () => watermarkInput?.click());

    bindImagePreview(headerBgInput, "headerBg", "headerBgImg", true, false);
    bindImagePreview(storeLogoInput, "storeLogo", "storeLogoImg", false, true);
    bindImagePreview(shopeeLogoInput, "shopeeLogo", "shopeeLogoImg", false, false);
    bindImagePreview(watermarkInput, "watermark", "watermarkImg", false, false);

    const sizePanel = document.getElementById("sizePanel");
    document.getElementById("metricsTitle")?.addEventListener("dblclick", () => {
      sizePanel?.classList.toggle("open");
      renderTop5Editor();
    });
    document.getElementById("closeSizePanel")?.addEventListener("click", () => sizePanel?.classList.remove("open"));
    document.addEventListener("keydown", (e) => {
      if (e.altKey && e.shiftKey && e.key.toLowerCase() === "l") {
        sizePanel?.classList.toggle("open");
        renderTop5Editor();
      }
    });

    document.getElementById("animateTargetBtn")?.addEventListener("click", () => {
      const targetVal = parseBRLInput(document.getElementById("targetAmountInput")?.value || 0);
      if (targetVal < 0) return;
      animateSalesToTarget(targetVal);
    });

    const intervalSel = document.getElementById("simIntervalSelect");
    const feeSel = document.getElementById("feeProfileSelect");
    const customFeeRow = document.getElementById("customFeeRow");
    const customFeeInput = document.getElementById("customFeeInput");
    const minPriceInput = document.getElementById("minPriceInput");
    const maxPriceInput = document.getElementById("maxPriceInput");
    const toggleSimBtn = document.getElementById("toggleSimBtn");

    if (intervalSel) intervalSel.value = String(state.nextIntervalSec || 180);
    if (feeSel) {
      feeSel.value = state.feeProfile;
      if (customFeeRow) customFeeRow.style.display = state.feeProfile === "custom" ? "flex" : "none";
    }
    if (customFeeInput) customFeeInput.value = String(state.customFee);
    if (minPriceInput) minPriceInput.value = String(state.minPrice);
    if (maxPriceInput) maxPriceInput.value = String(state.maxPrice);
    if (toggleSimBtn) toggleSimBtn.textContent = state.running ? "Vendas auto: ON" : "Vendas auto: OFF";

    intervalSel?.addEventListener("change", () => {
      const chosen = Number(intervalSel.value) || 180;
      state.nextIntervalSec = chosen;
      state.intervalSec = chosen;
      state.lastTickEpochSec = Math.floor(Date.now() / 1000);
      saveState();
      updateNextAutoHint();
    });
    feeSel?.addEventListener("change", () => {
      state.feeProfile = feeSel.value;
      if (customFeeRow) customFeeRow.style.display = state.feeProfile === "custom" ? "flex" : "none";
      saveState();
    });
    customFeeInput?.addEventListener("change", () => {
      state.customFee = Number(customFeeInput.value) || 18;
      saveState();
    });
    minPriceInput?.addEventListener("change", () => {
      state.minPrice = Math.max(1, Number(minPriceInput.value) || 22);
      saveState();
    });
    maxPriceInput?.addEventListener("change", () => {
      state.maxPrice = Math.max(state.minPrice, Number(maxPriceInput.value) || 120);
      saveState();
    });

    toggleSimBtn?.addEventListener("click", () => {
      state.running = !state.running;
      state.lastTickEpochSec = Math.floor(Date.now() / 1000);
      if (state.running && (!state.nextIntervalSec || state.nextIntervalSec < 30)) {
        state.nextIntervalSec = pickNextRandomIntervalSec(null);
      }
      toggleSimBtn.textContent = state.running ? "Vendas auto: ON" : "Vendas auto: OFF";
      saveState();
      updateNextAutoHint();
    });

    document.getElementById("generateMetricsBtn")?.addEventListener("click", () => {
      generateRealisticDayMetrics();
      saveState();
      renderMetrics();
      updateClockAndDates();
    });

    document.getElementById("triggerSaleBtn")?.addEventListener("click", () => {
      applySale();
      state.lastTickEpochSec = Math.floor(Date.now() / 1000);
      state.nextIntervalSec = pickNextRandomIntervalSec(state.nextIntervalSec);
      state.intervalSec = state.nextIntervalSec;
      saveState();
      renderMetrics();
      updateClockAndDates();
    });

    document.getElementById("resetDayBtn")?.addEventListener("click", () => {
      const todayKey = formatDateKey(getGmt3Now());
      const preservedTop5 = state.top5;
      const fresh = createDefaultState(todayKey);
      fresh.running = state.running;
      fresh.minPrice = state.minPrice;
      fresh.maxPrice = state.maxPrice;
      fresh.feeProfile = state.feeProfile;
      fresh.customFee = state.customFee;
      if (Array.isArray(preservedTop5) && preservedTop5.length >= 5) fresh.top5 = preservedTop5;
      state = fresh;
      saveState();
      applyLayoutToDom(layoutSettings);
      renderMetrics();
      restoreSavedVisuals();
      updateClockAndDates();
    });

    document.getElementById("addManualSaleBtn")?.addEventListener("click", () => {
      const prod = document.getElementById("manualProductInput")?.value || "";
      const price = parseBRLInput(document.getElementById("manualPriceInput")?.value || 0);
      const qty = Number(document.getElementById("manualQtyInput")?.value || 1);
      if (!price || price <= 0) return;

      applySale({ productName: prod, unitPrice: price, qty });
      saveState();
      renderMetrics();
      updateClockAndDates();
    });

    document.getElementById("saveTop5Btn")?.addEventListener("click", () => {
      const rows = document.querySelectorAll("#top5EditorList .top5-editor-row");
      const updated = [];

      rows.forEach((row, idx) => {
        const current = state.top5[idx] || {
          id: `custom-top5-${idx + 1}`,
          cat: "Personalizado",
          thumb: makeThumbSvg("#fff1ee", "#ee4d2d", `#${idx + 1}`)
        };
        const name = (row.querySelector(".top5-name-input")?.value || "").trim() || `Produto ${idx + 1}`;
        const units = Math.max(0, Number(row.querySelector(".top5-units-input")?.value || 0));
        const revenue = Math.max(0, Number(parseBRLInput(row.querySelector(".top5-rev-input")?.value || 0).toFixed(2)));

        updated.push({ ...current, name, units, revenue, manual: true });
      });

      state.top5 = updated;
      saveState();
      renderTop5();
      renderTop5Editor();
    });

    document.getElementById("shopeeSizeRange")?.addEventListener("input", function () {
      layoutSettings.shopeeSize = Number(this.value) || 40;
      saveLayoutSettings(layoutSettings);
      applyLayoutToDom(layoutSettings);
    });
    document.getElementById("bagSizeRange")?.addEventListener("input", function () {
      layoutSettings.bagSize = Number(this.value) || 190;
      saveLayoutSettings(layoutSettings);
      applyLayoutToDom(layoutSettings);
    });
    document.getElementById("bagPosXRange")?.addEventListener("input", function () {
      layoutSettings.bagPosX = Number(this.value) || 0;
      saveLayoutSettings(layoutSettings);
      applyLayoutToDom(layoutSettings);
    });
    document.getElementById("cardScaleRange")?.addEventListener("input", function () {
      layoutSettings.cardScale = Number(this.value) || 100;
      saveLayoutSettings(layoutSettings);
      applyLayoutToDom(layoutSettings);
    });

    document.getElementById("fullscreenBtn")?.addEventListener("click", () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.()
          .then(() => showFullscreenHint())
          .catch(() => showFullscreenHint());
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });

    document.addEventListener("fullscreenchange", () => {
      if (document.fullscreenElement) {
        showFullscreenHint();
      } else {
        document.getElementById("fullscreenHint")?.classList.remove("visible");
      }
    });

    document.getElementById("refreshSyncBtn")?.addEventListener("click", () => {
      catchUpMissedSales();
      renderMetrics();
      updateClockAndDates();
    });
  }

  initControls();
  restoreSavedVisuals();
  catchUpMissedSales();
  renderMetrics();
  renderTop5();
  renderTop5Editor();
  updateClockAndDates();

  setInterval(() => {
    updateClockAndDates();
    if (state.running && !climbRafId) {
      const nowSec = Math.floor(Date.now() / 1000);
      const waitSec = state.nextIntervalSec || pickNextRandomIntervalSec(null);
      if (nowSec - (state.lastTickEpochSec || nowSec) >= waitSec) {
        applySale();
        state.lastTickEpochSec = nowSec;
        state.nextIntervalSec = pickNextRandomIntervalSec(waitSec);
        state.intervalSec = state.nextIntervalSec;
        saveState();
        renderMetrics();
        updateClockAndDates();
      }
    }
  }, 1000);
})();
