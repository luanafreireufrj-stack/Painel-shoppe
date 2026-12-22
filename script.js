(() => {
  const TZ_OFFSET_MIN = -180;
  const MEDIA_VERSION = "v5";
  const STORAGE_KEY = `painel_ao_vivo_state_${MEDIA_VERSION}`;
  const MEDIA_DB_NAME = `painel_ao_vivo_media_${MEDIA_VERSION}`;
  const MEDIA_STORE = "images";
  const LAYOUT_KEY = `painel_ao_vivo_layout_${MEDIA_VERSION}`;

  const DEFAULT_LAYOUT = { shopeeSize: 40, bagSize: 190, bagPosX: 22, cardScale: 100 };
  const RANDOM_INTERVAL_POOL_SEC = [30, 240, 420, 120, 300, 180, 360];

  let layoutSettings = loadLayoutSettings();
  let climbRafId = null;
  let hintTimeoutId = null;

  function purgeLegacyCaches() {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (k.startsWith("painel_img_") && !k.endsWith(`_${MEDIA_VERSION}`)) localStorage.removeItem(k);
        if (k.startsWith("painel_ao_vivo_state_") && k !== STORAGE_KEY) localStorage.removeItem(k);
        if (k.startsWith("painel_ao_vivo_layout_") && k !== LAYOUT_KEY) localStorage.removeItem(k);
      }
      if ("indexedDB" in window) {
        ["painel_ao_vivo_media_v1", "painel_ao_vivo_media_v2", "painel_ao_vivo_media_v3", "painel_ao_vivo_media_v4"].forEach((dbName) => {
          indexedDB.deleteDatabase(dbName);
        });
      }
    } catch {}
  }

  function makeThumbSvg(bg, fg, label) {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' rx='8' fill='${bg}'/><rect x='14' y='18' width='36' height='32' rx='5' fill='${fg}' fill-opacity='0.18'/><path d='M24 18v-4a8 8 0 0 1 16 0v4' stroke='${fg}' stroke-width='3' fill='none'/><text x='32' y='40' text-anchor='middle' font-family='Roboto,sans-serif' font-size='11' font-weight='700' fill='${fg}'>${label}</text></svg>`;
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
    return new Date(now.getTime() + now.getTimezoneOffset() * 60000 + TZ_OFFSET_MIN * 60000);
  }
  function formatDateKey(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  function formatBrDate(d) {
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  }
  function formatTimestamp(d) {
    return `${formatBrDate(d)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")} (GMT-03)`;
  }
  function formatBRL(val) {
    return (Number(val) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function formatIntervalLabel(sec) {
    return sec < 60 ? `${sec}s` : `${Math.round(sec / 60)} min`;
  }
  function parseBRLInput(raw) {
    if (typeof raw === "number") return Number.isFinite(raw) ? raw : 0;
    const cleaned = String(raw || "").replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(?:,|$))/g, "").replace(",", ".");
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  function seededRandom(seedStr) {
    let h = 2166136261;
    for (let i = 0; i < seedStr.length; i++) { h ^= seedStr.charCodeAt(i); h = Math.imul(h, 16777619); }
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
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    return pool.slice(0, 5).map((item, idx) => {
      const units = Math.max(1, Math.round((5 - idx) * (2 + rand() * 2)));
      return { ...item, units, revenue: Number((units * item.basePrice).toFixed(2)), manual: true };
    });
  }
  function buildYesterdaySeries(dateKey, targetTotal = null) {
    const rand = seededRandom(`yday-${dateKey}`);
    const weights = new Array(24).fill(0);
    let sum = 0;
    for (let h = 0; h < 24; h++) {
      const factor = h >= 8 && h <= 22 ? 0.65 + rand() * 1.45 : rand() * 0.2;
      weights[h] = factor;
      sum += factor;
    }
    const baseTotal = targetTotal !== null && targetTotal >= 0 ? targetTotal : sum * 22;
    const arr = new Array(24).fill(0);
    let acc = 0;
    for (let h = 0; h < 24; h++) {
      acc += (weights[h] / (sum || 1)) * baseTotal;
      arr[h] = Number(acc.toFixed(2));
    }
    return arr;
  }
  function setYesterdaySalesTotal(totalValue) {
    const clean = Math.max(0, Number(totalValue) || 0);
    state.yesterdaySalesTotal = Number(clean.toFixed(2));
    state.yesterdaySeries = buildYesterdaySeries(state.dateKey, state.yesterdaySalesTotal);
    saveState();
    syncYesterdayInput();
    updateClockAndDates();
  }
  function syncYesterdayInput() {
    const input = document.getElementById("yesterdaySalesInput");
    if (input && document.activeElement !== input) {
      const currentTotal = state.yesterdaySalesTotal ?? state.yesterdaySeries[23] ?? 0;
      input.value = formatBRL(currentTotal);
    }
  }
  function calcCommission(unitPrice, qty, profile, customPct) {
    const gross = unitPrice * qty;
    if (profile === "custom") return gross * (Math.max(0, Number(customPct) || 0) / 100);
    if (profile === "cpf") return gross * 0.2 + (unitPrice < 80 ? 4.5 : 16) * qty;
    if (unitPrice < 80) return gross * 0.2 + 4.5 * qty;
    if (unitPrice < 200) return gross * 0.14 + 16 * qty;
    if (unitPrice < 500) return gross * 0.14 + 20 * qty;
    return gross * 0.14 + 26 * qty;
  }
  function randomInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
  function pickNextRandomIntervalSec(prevSec = null) {
    const candidates = RANDOM_INTERVAL_POOL_SEC.filter((s) => s !== prevSec);
    if (prevSec === 30) { const longer = candidates.filter((s) => s >= 180); return longer[randomInt(0, longer.length - 1)]; }
    return candidates[randomInt(0, candidates.length - 1)];
  }
  function getPeriodWeight(hour) {
    if (hour < 6) return 0.12; if (hour < 12) return 0.55; if (hour < 18) return 1.15; return 1.95;
  }
  function generateRealisticDayMetrics() {
    const nowGmt3 = getGmt3Now(), currentHour = nowGmt3.getHours(), currentMin = nowGmt3.getMinutes();
    const minP = Math.max(1, Number(state.minPrice) || 22), maxP = Math.max(minP, Number(state.maxPrice) || 120);
    const hourlySales = new Array(24).fill(0);
    let totalSales = 0, totalCommission = 0, totalOrders = 0, totalUnits = 0, totalVisitors = 0, totalClicks = 0;
    for (let h = 0; h <= currentHour; h++) {
      const weight = getPeriodWeight(h), frac = h === currentHour ? Math.max(0.25, currentMin / 60) : 1;
      const ordersInHour = Math.max(h >= 7 ? 1 : 0, Math.round((1 + Math.random() * 3.2) * weight * frac));
      let hourGross = 0;
      for (let i = 0; i < ordersInHour; i++) {
        const qty = Math.random() < 0.72 ? 1 : randomInt(2, 3);
        const unitPrice = Math.max(minP, Number((randomInt(minP, maxP) * (h < 12 ? 0.85 : h < 18 ? 1.05 : 1.2)).toFixed(2)));
        const gross = Number((unitPrice * qty).toFixed(2));
        hourGross += gross; totalSales += gross; totalCommission += calcCommission(unitPrice, qty, state.feeProfile, state.customFee);
        totalOrders += 1; totalUnits += qty;
      }
      hourlySales[h] = Number(hourGross.toFixed(2));
      const visitorsInHour = Math.round(ordersInHour * randomInt(14, 28) * (h >= 18 ? 1.15 : 1));
      totalVisitors += visitorsInHour; totalClicks += visitorsInHour + randomInt(6, 24);
    }
    state.salesTotal = Number(totalSales.toFixed(2)); state.commissionTotal = Number(totalCommission.toFixed(2));
    state.orders = totalOrders; state.units = totalUnits; state.visitors = totalVisitors; state.clicks = totalClicks;
    state.buyers = Math.max(1, Math.round(totalOrders * (0.86 - Math.random() * 0.12)));
    state.hourlySales = hourlySales; state.lastTickEpochSec = Math.floor(Date.now() / 1000);
    state.nextIntervalSec = pickNextRandomIntervalSec(state.nextIntervalSec); state.intervalSec = state.nextIntervalSec;
  }
  function animateSalesToTarget(targetValue) {
    if (climbRafId) cancelAnimationFrame(climbRafId);
    const nowGmt3 = getGmt3Now(), currentHour = nowGmt3.getHours();
    const startTotal = Number(state.salesTotal) || 0, endTotal = Math.max(0, Number(targetValue) || 0);
    const baseHourly = [...state.hourlySales];
    const weights = []; let weightSum = 0;
    for (let h = 0; h <= currentHour; h++) { const w = Math.max(0.08, getPeriodWeight(h) * (0.75 + Math.random() * 0.5)); weights.push(w); weightSum += w; }
    const durationMs = 2600, startTime = performance.now();
    function step(now) {
      const t = Math.min(1, (now - startTime) / durationMs), eased = 1 - Math.pow(1 - t, 3);
      state.salesTotal = Number((startTotal + (endTotal - startTotal) * eased).toFixed(2));
      const nextHourly = new Array(24).fill(0);
      for (let h = 0; h <= currentHour; h++) {
        const share = weightSum > 0 ? weights[h] / weightSum : 1 / (currentHour + 1);
        nextHourly[h] = Number(((baseHourly[h] || 0) + (endTotal * share - (baseHourly[h] || 0)) * eased).toFixed(2));
      }
      state.hourlySales = nextHourly;
      if (state.orders === 0 && endTotal > 0) {
        state.orders = Math.max(1, Math.round(endTotal / 65)); state.units = Math.max(state.orders, Math.round(state.orders * 1.3));
        state.visitors = state.orders * 18; state.clicks = state.visitors + state.orders * 6; state.buyers = Math.max(1, Math.round(state.orders * 0.85));
      }
      renderMetrics(); renderChart(getGmt3Now());
      if (t < 1) climbRafId = requestAnimationFrame(step); else { climbRafId = null; saveState(); }
    }
    climbRafId = requestAnimationFrame(step);
  }
  function createDefaultState(dateKey) {
    const nextInterval = pickNextRandomIntervalSec(null);
    const ySeries = buildYesterdaySeries(dateKey);
    return {
      dateKey, storeName: "Lua Modas", running: true, intervalSec: nextInterval, nextIntervalSec: nextInterval,
      minPrice: 22, maxPrice: 120, feeProfile: "cnpj2026", customFee: 18, lastTickEpochSec: Math.floor(Date.now() / 1000),
      salesTotal: 0, commissionTotal: 0, orders: 0, units: 0, visitors: 0, clicks: 0, buyers: 0,
      hourlySales: new Array(24).fill(0), yesterdaySalesTotal: ySeries[23], yesterdaySeries: ySeries, top5: buildDailyTop5(dateKey)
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
        next.storeName = parsed.storeName || "Lua Modas"; next.running = parsed.running ?? true;
        next.minPrice = parsed.minPrice ?? 22; next.maxPrice = parsed.maxPrice ?? 120;
        next.feeProfile = parsed.feeProfile ?? "cnpj2026"; next.customFee = parsed.customFee ?? 18;
        if (Array.isArray(parsed.top5) && parsed.top5.length >= 5) next.top5 = parsed.top5;
        return next;
      }
      const merged = { ...createDefaultState(todayKey), ...parsed };
      if (!Array.isArray(merged.top5) || merged.top5.length < 5) merged.top5 = buildDailyTop5(todayKey);
      if (!merged.nextIntervalSec || merged.nextIntervalSec < 30) merged.nextIntervalSec = pickNextRandomIntervalSec(null);
      if (!Array.isArray(merged.yesterdaySeries) || merged.yesterdaySeries.length < 24) {
        merged.yesterdaySeries = buildYesterdaySeries(todayKey, merged.yesterdaySalesTotal ?? null);
      }
      return merged;
    } catch { return createDefaultState(todayKey); }
  }

  purgeLegacyCaches();
  let state = loadState();
  if ((state.salesTotal || 0) === 0 && (state.orders || 0) === 0) { generateRealisticDayMetrics(); saveState(); }

  function saveState() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {} }
  function openMediaDb() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) return reject(new Error("no-idb"));
      const req = indexedDB.open(MEDIA_DB_NAME, 1);
      req.onupgradeneeded = () => { const db = req.result; if (!db.objectStoreNames.contains(MEDIA_STORE)) db.createObjectStore(MEDIA_STORE); };
      req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
    });
  }
  async function savePersistentImage(key, dataUrl) {
    const scopedKey = `painel_img_${key}_${MEDIA_VERSION}`;
    try { localStorage.setItem(scopedKey, dataUrl); return; } catch {}
    try {
      const db = await openMediaDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(MEDIA_STORE, "readwrite");
        tx.objectStore(MEDIA_STORE).put(dataUrl, key);
        tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
      });
    } catch {}
  }
  async function loadPersistentImage(key) {
    const scopedKey = `painel_img_${key}_${MEDIA_VERSION}`;
    try { const lsVal = localStorage.getItem(scopedKey); if (lsVal && lsVal.startsWith("data:image/")) return lsVal; } catch {}
    try {
      const db = await openMediaDb();
      return await new Promise((resolve) => {
        const tx = db.transaction(MEDIA_STORE, "readonly");
        const req = tx.objectStore(MEDIA_STORE).get(key);
        req.onsuccess = () => resolve(typeof req.result === "string" && req.result.startsWith("data:image/") ? req.result : null);
        req.onerror = () => resolve(null);
      });
    } catch { return null; }
  }
  function loadLayoutSettings() {
    try { const raw = localStorage.getItem(LAYOUT_KEY); return raw ? { ...DEFAULT_LAYOUT, ...JSON.parse(raw) } : { ...DEFAULT_LAYOUT }; } catch { return { ...DEFAULT_LAYOUT }; }
  }
  function saveLayoutSettings(layout) { try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout)); } catch {} }
  function applyLayoutToDom(layout) {
    const shopeeImg = document.getElementById("shopeeLogoImg"), bagContainer = document.getElementById("watermarkContainer"), salesCard = document.getElementById("totalSalesCard");
    if (shopeeImg) shopeeImg.style.maxHeight = `${layout.shopeeSize}px`;
    if (bagContainer) { bagContainer.style.width = `${layout.bagSize}px`; bagContainer.style.height = `${Number(layout.bagSize) + 10}px`; bagContainer.style.right = `${layout.bagPosX}px`; }
    if (salesCard) salesCard.style.transform = `scale(${layout.cardScale / 100})`;
    const setRange = (id, val) => { const el = document.getElementById(id); if (el) el.value = String(val); };
    const setText = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
    setRange("shopeeSizeRange", layout.shopeeSize); setRange("bagSizeRange", layout.bagSize); setRange("bagPosXRange", layout.bagPosX); setRange("cardScaleRange", layout.cardScale);
    setText("shopeeSizeVal", `${layout.shopeeSize}px`); setText("bagSizeVal", `${layout.bagSize}px`); setText("bagPosXVal", `${layout.bagPosX}px`); setText("cardScaleVal", `${layout.cardScale}%`);
  }
  function applyStoreNameToDom() {
    const name = (state.storeName || "Lua Modas").trim() || "Lua Modas";
    const nameEl = document.getElementById("storeNameText"), inputEl = document.getElementById("storeNameInput");
    if (nameEl) nameEl.textContent = name;
    if (inputEl && document.activeElement !== inputEl) inputEl.value = name;
  }
  async function restoreSavedVisuals() {
    layoutSettings = loadLayoutSettings(); applyLayoutToDom(layoutSettings); applyStoreNameToDom(); syncYesterdayInput();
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
    renderTop5(); renderTop5Editor();
  }
  function bindImagePreview(input, key, imgId, showAsBlock = false, round = false) {
    if (!input) return;
    input.addEventListener("change", function () {
      if (this.files && this.files[0]) {
        const reader = new FileReader();
        reader.onload = async function (evt) {
          const dataUrl = evt.target.result, img = document.getElementById(imgId);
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
    const minP = Math.max(1, Number(state.minPrice) || 22), maxP = Math.max(minP, Number(state.maxPrice) || 120);
    const unitPrice = customPrice && Number(customPrice) > 0 ? Number(customPrice) : randomInt(minP, maxP);
    if (hasCustom) return { id: `manual-${customName.trim().toLowerCase().slice(0, 18)}`, name: customName.trim(), cat: "Manual", unitPrice };
    const base = PRODUCT_CATALOG[randomInt(0, PRODUCT_CATALOG.length - 1)];
    return { id: base.id, name: base.name, cat: base.cat, unitPrice };
  }
  function applySale({ productName = "", unitPrice = null, qty = null, hour = null } = {}) {
    const nowGmt3 = getGmt3Now(), saleHour = hour !== null ? hour : nowGmt3.getHours();
    const quantity = qty !== null ? Math.max(1, Number(qty) || 1) : randomInt(1, 3);
    const chosen = pickSaleItem(productName, unitPrice), gross = chosen.unitPrice * quantity;
    state.salesTotal = Number((state.salesTotal + gross).toFixed(2));
    state.commissionTotal = Number((state.commissionTotal + calcCommission(chosen.unitPrice, quantity, state.feeProfile, state.customFee)).toFixed(2));
    state.orders += 1; state.units += quantity;
    const addedVisitors = randomInt(4, 14);
    state.visitors += addedVisitors; state.clicks += addedVisitors + randomInt(2, 10);
    if (!(state.buyers > 0 && Math.random() < 0.22)) state.buyers += 1;
    state.hourlySales[saleHour] = Number(((state.hourlySales[saleHour] || 0) + gross).toFixed(2));
  }
  function updateNextAutoHint() {
    const hint = document.getElementById("nextAutoSaleHint"); if (!hint) return;
    if (!state.running) { hint.textContent = "Auto: pausado"; return; }
    const nowSec = Math.floor(Date.now() / 1000), waitSec = state.nextIntervalSec || pickNextRandomIntervalSec(null);
    hint.textContent = `Próx.: ${Math.max(0, waitSec - (nowSec - (state.lastTickEpochSec || nowSec)))}s (${formatIntervalLabel(waitSec)})`;
  }
  function catchUpMissedSales() {
    if (!state.running) return;
    const nowSec = Math.floor(Date.now() / 1000);
    let lastTick = state.lastTickEpochSec || nowSec, nextWait = state.nextIntervalSec || pickNextRandomIntervalSec(null), safetyCount = 0;
    while (nowSec - lastTick >= nextWait && safetyCount < 8) { applySale(); lastTick += nextWait; nextWait = pickNextRandomIntervalSec(nextWait); safetyCount++; }
    if (safetyCount > 0) { state.lastTickEpochSec = nowSec; state.nextIntervalSec = nextWait; state.intervalSec = nextWait; saveState(); }
  }
  function renderMetrics() {
    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setTxt("totalSalesAmount", formatBRL(state.salesTotal)); setTxt("metricVisitors", String(state.visitors));
    setTxt("metricClicks", String(state.clicks)); setTxt("metricOrders", String(state.orders));
    setTxt("metricUnits", String(state.units)); setTxt("metricBuyers", String(state.buyers));
    setTxt("metricConversion", `${(state.visitors > 0 ? (state.orders / state.visitors) * 100 : 0).toFixed(2).replace(".", ",")}%`);
    updateNextAutoHint();
  }
  function renderChart(nowGmt3) {
    const currentHour = nowGmt3.getHours(), currentMin = nowGmt3.getMinutes();
    const progressRatio = Math.min(1, Math.max(0.03, (currentHour + currentMin / 60) / 23));
    const yAxisEl = document.getElementById("chartYAxis"), todayLineEl = document.getElementById("todayLine"), yesterdayLineEl = document.getElementById("yesterdayLine"), dotEl = document.getElementById("currentDot");

    const todayCum = [];
    let accToday = 0;
    for (let h = 0; h <= currentHour; h++) {
      accToday += Number(state.hourlySales[h]) || 0;
      todayCum.push(accToday);
    }
    const totalToday = Number(state.salesTotal) || 0;
    if (totalToday > 0 && accToday < totalToday) {
      const diff = totalToday - accToday;
      todayCum[todayCum.length - 1] = totalToday;
      accToday = totalToday;
      state.hourlySales[currentHour] = Number(((state.hourlySales[currentHour] || 0) + diff).toFixed(2));
    }

    const yesterdayUpToHour = state.yesterdaySeries.slice(0, currentHour + 1);
    const maxY = Math.max(1, accToday, ...yesterdayUpToHour);
    const step = maxY / 5;
    if (yAxisEl) {
      yAxisEl.innerHTML = [5, 4, 3, 2, 1, 0].map((i) => {
        const v = i * step;
        return `<span>${maxY === 1 ? String(Number((i * 0.2).toFixed(1))).replace(".", ",") : v >= 100 ? Math.round(v).toLocaleString("pt-BR") : v.toFixed(1).replace(".", ",")}</span>`;
      }).join("");
    }

    const width = 1000, height = 240;
    const toSvgY = (val) => height - Math.min(1, (Number(val) || 0) / maxY) * (height - 16) - 2;

    if (yesterdayLineEl) {
      yesterdayLineEl.setAttribute("points", state.yesterdaySeries.map((val, h) => `${((h / 23) * width).toFixed(1)},${toSvgY(val).toFixed(1)}`).join(" "));
    }
    if (todayLineEl) {
      const pts = todayCum.map((val, h) => `${((h / 23) * width).toFixed(1)},${toSvgY(val).toFixed(1)}`);
      const endX = (progressRatio * width).toFixed(1);
      const endY = toSvgY(todayCum[todayCum.length - 1] || 0).toFixed(1);
      pts[pts.length - 1] = `${endX},${endY}`;
      todayLineEl.setAttribute("points", pts.join(" "));
    }
    if (dotEl) {
      dotEl.style.left = `${progressRatio * 100}%`;
      dotEl.style.bottom = `${height - toSvgY(todayCum[todayCum.length - 1] || 0) - 4}px`;
    }
  }
  function bindTop5ImageEvents() {
    const container = document.getElementById("topProductsContainer"); if (!container) return;
    container.querySelectorAll(".top-product-thumb-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => { e.stopPropagation(); document.getElementById(`topProductFile-${Number(btn.dataset.topIndex)}`)?.click(); });
    });
    container.querySelectorAll(".top-product-file").forEach((input) => {
      input.addEventListener("change", function () {
        const idx = Number(this.dataset.topIndex), item = state.top5[idx];
        if (!item || !this.files || !this.files[0]) return;
        const reader = new FileReader();
        reader.onload = async function (evt) { item.thumb = evt.target.result; saveState(); await savePersistentImage(`top5_${item.id}`, item.thumb); renderTop5(); };
        reader.readAsDataURL(this.files[0]);
      });
    });
  }
  function renderTop5() {
    const container = document.getElementById("topProductsContainer"); if (!container) return;
    const list = (state.top5 || []).slice(0, 5);
    container.className = "top-products-list";
    container.innerHTML = list.map((item, idx) => {
      const catalogMatch = PRODUCT_CATALOG.find((p) => p.id === item.id || p.name === item.name);
      const thumbSrc = item.thumb || (catalogMatch && catalogMatch.thumb) || makeThumbSvg("#fff1ee", "#ee4d2d", "ITEM");
      return `<div class="top-product-row"><span class="top-rank">${idx + 1}</span><button type="button" class="top-product-thumb-btn" data-top-index="${idx}" aria-label="Trocar imagem do produto ${idx + 1}"><img class="top-product-thumb" src="${thumbSrc}" alt="${item.name}" /></button><input type="file" id="topProductFile-${idx}" class="top-product-file" data-top-index="${idx}" accept="image/*" hidden /><div class="top-product-info"><span class="top-product-name">${item.name}</span><span class="top-product-meta">${item.cat || "Produto"} · ${Math.max(0, Number(item.units) || 0)} un</span></div><span class="top-product-val">R$ ${formatBRL(item.revenue)}</span></div>`;
    }).join("");
    bindTop5ImageEvents();
  }
  function renderTop5Editor() {
    const editor = document.getElementById("top5EditorList"); if (!editor) return;
    editor.innerHTML = (state.top5 || []).slice(0, 5).map((item, idx) => `<div class="top5-editor-row"><span>${idx + 1}</span><input type="text" class="top5-name-input" data-idx="${idx}" value="${(item.name || "").replace(/"/g, "&quot;")}" /><input type="number" class="top5-units-input" data-idx="${idx}" min="0" value="${Number(item.units) || 0}" /><input type="text" class="top5-rev-input" data-idx="${idx}" value="${formatBRL(item.revenue)}" /></div>`).join("");
  }
  function showFullscreenHint() {
    const hint = document.getElementById("fullscreenHint"); if (!hint) return;
    hint.classList.add("visible");
    if (hintTimeoutId) clearTimeout(hintTimeoutId);
    hintTimeoutId = setTimeout(() => hint.classList.remove("visible"), 3500);
  }
  function updateClockAndDates() {
    const nowGmt3 = getGmt3Now(), todayKey = formatDateKey(nowGmt3);
    if (todayKey !== state.dateKey) {
      const savedTop5 = state.top5, savedStoreName = state.storeName;
      state = createDefaultState(todayKey); state.storeName = savedStoreName || "Lua Modas";
      if (Array.isArray(savedTop5) && savedTop5.length >= 5) state.top5 = savedTop5;
      generateRealisticDayMetrics(); saveState();
    }
    const tsEl = document.getElementById("heroTimestamp"); if (tsEl) tsEl.textContent = formatTimestamp(nowGmt3);
    const yLabel = document.getElementById("yesterdayDateLabel"); if (yLabel) yLabel.textContent = formatBrDate(new Date(nowGmt3.getTime() - 86400000));
    renderChart(nowGmt3); updateNextAutoHint();
  }
  function initControls() {
    const headerBgInput = document.getElementById("headerBgInput"), storeLogoInput = document.getElementById("storeLogoInput"), shopeeLogoInput = document.getElementById("shopeeLogoInput"), watermarkInput = document.getElementById("watermarkInput");
    document.getElementById("heroHeader")?.addEventListener("dblclick", (e) => { if (e.target.id === "heroHeader" || e.target.id === "headerBgImg") headerBgInput?.click(); });
    document.getElementById("storeLogoTrigger")?.addEventListener("click", () => storeLogoInput?.click());
    document.getElementById("shopeeLogoTrigger")?.addEventListener("click", () => shopeeLogoInput?.click());
    document.getElementById("watermarkContainer")?.addEventListener("click", () => watermarkInput?.click());
    bindImagePreview(headerBgInput, "headerBg", "headerBgImg", true, false);
    bindImagePreview(storeLogoInput, "storeLogo", "storeLogoImg", false, true);
    bindImagePreview(shopeeLogoInput, "shopeeLogo", "shopeeLogoImg", false, false);
    bindImagePreview(watermarkInput, "watermark", "watermarkImg", false, false);

    const saveStoreName = () => {
      const val = (document.getElementById("storeNameInput")?.value || "").trim();
      if (!val) return; state.storeName = val; saveState(); applyStoreNameToDom();
    };
    document.getElementById("saveStoreNameBtn")?.addEventListener("click", saveStoreName);
    document.getElementById("storeNameInput")?.addEventListener("keydown", (e) => { if (e.key === "Enter") saveStoreName(); });

    const saveYesterday = () => {
      const val = parseBRLInput(document.getElementById("yesterdaySalesInput")?.value || 0);
      if (val >= 0) setYesterdaySalesTotal(val);
    };
    document.getElementById("saveYesterdaySalesBtn")?.addEventListener("click", saveYesterday);
    document.getElementById("yesterdaySalesInput")?.addEventListener("keydown", (e) => { if (e.key === "Enter") saveYesterday(); });

    const sizePanel = document.getElementById("sizePanel");
    document.getElementById("metricsTitle")?.addEventListener("dblclick", () => { sizePanel?.classList.toggle("open"); applyStoreNameToDom(); syncYesterdayInput(); renderTop5Editor(); });
    document.getElementById("closeSizePanel")?.addEventListener("click", () => sizePanel?.classList.remove("open"));
    document.addEventListener("keydown", (e) => { if (e.altKey && e.shiftKey && e.key.toLowerCase() === "l") { sizePanel?.classList.toggle("open"); applyStoreNameToDom(); syncYesterdayInput(); renderTop5Editor(); } });

    document.getElementById("animateTargetBtn")?.addEventListener("click", () => {
      const targetVal = parseBRLInput(document.getElementById("targetAmountInput")?.value || 0);
      if (targetVal >= 0) animateSalesToTarget(targetVal);
    });

    const intervalSel = document.getElementById("simIntervalSelect"), feeSel = document.getElementById("feeProfileSelect"), customFeeRow = document.getElementById("customFeeRow"), customFeeInput = document.getElementById("customFeeInput"), minPriceInput = document.getElementById("minPriceInput"), maxPriceInput = document.getElementById("maxPriceInput"), toggleSimBtn = document.getElementById("toggleSimBtn");
    if (intervalSel) intervalSel.value = String(state.nextIntervalSec || 180);
    if (feeSel) { feeSel.value = state.feeProfile; if (customFeeRow) customFeeRow.style.display = state.feeProfile === "custom" ? "flex" : "none"; }
    if (customFeeInput) customFeeInput.value = String(state.customFee);
    if (minPriceInput) minPriceInput.value = String(state.minPrice);
    if (maxPriceInput) maxPriceInput.value = String(state.maxPrice);
    if (toggleSimBtn) toggleSimBtn.textContent = state.running ? "Vendas auto: ON" : "Vendas auto: OFF";

    intervalSel?.addEventListener("change", () => { const chosen = Number(intervalSel.value) || 180; state.nextIntervalSec = chosen; state.intervalSec = chosen; state.lastTickEpochSec = Math.floor(Date.now() / 1000); saveState(); updateNextAutoHint(); });
    feeSel?.addEventListener("change", () => { state.feeProfile = feeSel.value; if (customFeeRow) customFeeRow.style.display = state.feeProfile === "custom" ? "flex" : "none"; saveState(); });
    customFeeInput?.addEventListener("change", () => { state.customFee = Number(customFeeInput.value) || 18; saveState(); });
    minPriceInput?.addEventListener("change", () => { state.minPrice = Math.max(1, Number(minPriceInput.value) || 22); saveState(); });
    maxPriceInput?.addEventListener("change", () => { state.maxPrice = Math.max(state.minPrice, Number(maxPriceInput.value) || 120); saveState(); });
    toggleSimBtn?.addEventListener("click", () => {
      state.running = !state.running; state.lastTickEpochSec = Math.floor(Date.now() / 1000);
      if (state.running && (!state.nextIntervalSec || state.nextIntervalSec < 30)) state.nextIntervalSec = pickNextRandomIntervalSec(null);
      toggleSimBtn.textContent = state.running ? "Vendas auto: ON" : "Vendas auto: OFF"; saveState(); updateNextAutoHint();
    });
    document.getElementById("generateMetricsBtn")?.addEventListener("click", () => { generateRealisticDayMetrics(); saveState(); renderMetrics(); updateClockAndDates(); });
    document.getElementById("triggerSaleBtn")?.addEventListener("click", () => { applySale(); state.lastTickEpochSec = Math.floor(Date.now() / 1000); state.nextIntervalSec = pickNextRandomIntervalSec(state.nextIntervalSec); state.intervalSec = state.nextIntervalSec; saveState(); renderMetrics(); updateClockAndDates(); });
    document.getElementById("resetDayBtn")?.addEventListener("click", () => {
      const todayKey = formatDateKey(getGmt3Now()), preservedTop5 = state.top5, preservedStoreName = state.storeName;
      const fresh = createDefaultState(todayKey); fresh.storeName = preservedStoreName || "Lua Modas"; fresh.running = state.running; fresh.minPrice = state.minPrice; fresh.maxPrice = state.maxPrice; fresh.feeProfile = state.feeProfile; fresh.customFee = state.customFee;
      if (Array.isArray(preservedTop5) && preservedTop5.length >= 5) fresh.top5 = preservedTop5;
      state = fresh; generateRealisticDayMetrics(); saveState(); applyLayoutToDom(layoutSettings); renderMetrics(); restoreSavedVisuals(); updateClockAndDates();
    });
    document.getElementById("addManualSaleBtn")?.addEventListener("click", () => {
      const prod = document.getElementById("manualProductInput")?.value || "", price = parseBRLInput(document.getElementById("manualPriceInput")?.value || 0), qty = Number(document.getElementById("manualQtyInput")?.value || 1);
      if (!price || price <= 0) return; applySale({ productName: prod, unitPrice: price, qty }); saveState(); renderMetrics(); updateClockAndDates();
    });
    document.getElementById("saveTop5Btn")?.addEventListener("click", () => {
      const rows = document.querySelectorAll("#top5EditorList .top5-editor-row"), updated = [];
      rows.forEach((row, idx) => {
        const current = state.top5[idx] || { id: `custom-top5-${idx + 1}`, cat: "Personalizado", thumb: makeThumbSvg("#fff1ee", "#ee4d2d", `#${idx + 1}`) };
        updated.push({ ...current, name: (row.querySelector(".top5-name-input")?.value || "").trim() || `Produto ${idx + 1}`, units: Math.max(0, Number(row.querySelector(".top5-units-input")?.value || 0)), revenue: Math.max(0, Number(parseBRLInput(row.querySelector(".top5-rev-input")?.value || 0).toFixed(2))), manual: true });
      });
      state.top5 = updated; saveState(); renderTop5(); renderTop5Editor();
    });
    [["shopeeSizeRange", "shopeeSize", 40], ["bagSizeRange", "bagSize", 190], ["bagPosXRange", "bagPosX", 22], ["cardScaleRange", "cardScale", 100]].forEach(([id, key, fallback]) => {
      document.getElementById(id)?.addEventListener("input", function () { layoutSettings[key] = Number(this.value) || fallback; saveLayoutSettings(layoutSettings); applyLayoutToDom(layoutSettings); });
    });
    document.getElementById("fullscreenBtn")?.addEventListener("click", () => {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().then(() => showFullscreenHint()).catch(() => showFullscreenHint());
      else document.exitFullscreen?.().catch(() => {});
    });
    document.addEventListener("fullscreenchange", () => { if (document.fullscreenElement) showFullscreenHint(); else document.getElementById("fullscreenHint")?.classList.remove("visible"); });
    document.getElementById("refreshSyncBtn")?.addEventListener("click", () => { catchUpMissedSales(); renderMetrics(); updateClockAndDates(); });
  }

  initControls(); restoreSavedVisuals(); catchUpMissedSales(); renderMetrics(); renderTop5(); renderTop5Editor(); updateClockAndDates();
  setInterval(() => {
    updateClockAndDates();
    if (state.running && !climbRafId) {
      const nowSec = Math.floor(Date.now() / 1000), waitSec = state.nextIntervalSec || pickNextRandomIntervalSec(null);
      if (nowSec - (state.lastTickEpochSec || nowSec) >= waitSec) { applySale(); state.lastTickEpochSec = nowSec; state.nextIntervalSec = pickNextRandomIntervalSec(waitSec); state.intervalSec = state.nextIntervalSec; saveState(); renderMetrics(); updateClockAndDates(); }
    }
  }, 1000);
})();
