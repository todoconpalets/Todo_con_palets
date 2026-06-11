const IVA_RATE = 0.19;
const KEYS = {
  raw: "tcp_raw_materials",
  finished: "tcp_finished_products",
  recipes: "tcp_recipes",
  pricing: "tcp_pricing",
  sales: "tcp_sales",
  others: "tcp_other_moves",
  invoiceSales: "tcp_invoice_sales",
  invoicePurchases: "tcp_invoice_purchases",
};
const RESET_VERSION = "2026-06-11-zero-values-v2";
const MEASURE_UNITS = ["unidad", "ml"];
const STORES = ["Pica", "San Pedro de Atacama", "Tienda"];

if (localStorage.getItem("tcp_reset_version") !== RESET_VERSION) {
  Object.values(KEYS).forEach((key) => localStorage.setItem(key, "[]"));
  localStorage.setItem("tcp_reset_version", RESET_VERSION);
}

const state = {
  raw: load(KEYS.raw, []),
  finished: load(KEYS.finished, []),
  recipes: load(KEYS.recipes, []),
  pricing: load(KEYS.pricing, []),
  sales: load(KEYS.sales, []),
  others: load(KEYS.others, []),
  invoiceSales: load(KEYS.invoiceSales, []),
  invoicePurchases: load(KEYS.invoicePurchases, []),
};

const q = (s) => document.querySelector(s);
const qa = (s) => [...document.querySelectorAll(s)];

const salesRows = q("#salesRows");
const builderRows = q("#builderRows");
const pricingRows = q("#pricingRows");
const purchaseRows = q("#purchaseRows");
let rawInventoryEditing = false;

function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function save(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function uid() {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function n(v) {
  let value = String(v ?? 0).trim().replace(/\$/g, "").replace(/\s/g, "");
  if (value.includes(".") && value.includes(",")) {
    value = value.replace(/\./g, "").replace(",", ".");
  } else if (value.includes(",")) {
    value = value.replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(value)) {
    value = value.replace(/\./g, "");
  }
  const x = Number(value || 0);
  return Number.isFinite(x) ? x : 0;
}

function money(v) {
  return "$" + n(v).toLocaleString("es-CL", { maximumFractionDigits: 2 });
}

function formatAmount(v) {
  return n(v).toLocaleString("es-CL", { maximumFractionDigits: 2 });
}

function setMoneyValue(el, value) {
  if (!el) return;
  el.value = formatAmount(value);
}

function attachMoneyInput(el) {
  if (!el) return;
  el.addEventListener("blur", () => setMoneyValue(el, el.value));
}

function measureUnit(value) {
  return MEASURE_UNITS.includes(value) ? value : "unidad";
}

function unitOptions(selected = "unidad") {
  const current = measureUnit(selected);
  return MEASURE_UNITS
    .map((unit) => `<option value="${unit}" ${unit === current ? "selected" : ""}>${unit}</option>`)
    .join("");
}

function today() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function nowStamp() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const h = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  const s = String(d.getSeconds()).padStart(2, "0");
  return `${y}${m}${day}-${h}${min}${s}`;
}

function setMsg(id, text, isError = false) {
  const el = q(id);
  if (!el) return;
  el.textContent = text;
  el.classList.toggle("error", isError);
}

function switchPanel(target) {
  qa(".panel").forEach((p) => p.classList.toggle("active", p.id === target));
  qa(".menu-btn").forEach((b) => b.classList.toggle("active", b.dataset.target === target));
}

qa(".menu-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    switchPanel(btn.dataset.target);
    if (btn.dataset.target === "finanzas-estado") renderFinance();
    if (btn.dataset.target === "finanzas-facturas") renderInvoiceSection();
  });
});

function productOptions(source, placeholder) {
  return `<option value="">${placeholder}</option>` + source
    .sort((a, b) => a.name.localeCompare(b.name, "es"))
    .map((p) => `<option value="${p.id}">${p.name} (${measureUnit(p.unit)})</option>`)
    .join("");
}

function rawOptions() {
  return productOptions(state.raw, "Selecciona materia prima");
}

function finishedOptions() {
  const available = state.finished.filter((p) => n(p.stock) > 0);
  return productOptions(available, "Selecciona producto");
}

function recipeByProduct(productId) {
  return state.recipes.find((r) => r.productId === productId) || null;
}

function pricingByProduct(productId) {
  return state.pricing.find((r) => r.productId === productId) || null;
}

function normalizeStore(value) {
  return STORES.includes(value) ? value : "Tienda";
}

function ensureStoreStock(product) {
  if (!product.stockByStore || typeof product.stockByStore !== "object") {
    product.stockByStore = { Tienda: n(product.stock) };
  }
  STORES.forEach((store) => {
    product.stockByStore[store] = n(product.stockByStore[store]);
  });
  product.stock = STORES.reduce((sum, store) => sum + n(product.stockByStore[store]), 0);
  return product.stockByStore;
}

function productStoreStock(product, store) {
  return n(ensureStoreStock(product)[normalizeStore(store)]);
}

function updateProductTotalStock(product) {
  product.stock = STORES.reduce((sum, store) => sum + n(ensureStoreStock(product)[store]), 0);
}

function saleLocationOptions() {
  return STORES.map((store) => `<option value="${store}">${store}</option>`).join("");
}

function addSalesRow(prefill = {}) {
  const tr = document.createElement("tr");
  tr.innerHTML = `
    <td><select class="sale-product">${finishedOptions()}</select></td>
    <td><select class="sale-location">${saleLocationOptions()}</select></td>
    <td><input class="sale-qty" type="number" min="0" step="0.01" value="${prefill.qty || 0}" /></td>
    <td><input class="sale-unit" type="text" inputmode="decimal" value="${formatAmount(prefill.unitPrice || 0)}" readonly /></td>
    <td><input class="sale-net" type="text" inputmode="decimal" value="0" readonly /></td>
    <td><input class="sale-iva" type="text" inputmode="decimal" value="0" readonly /></td>
    <td><input class="sale-total" type="text" inputmode="decimal" value="0" readonly /></td>
    <td>
      <button type="button" class="sale-tax-toggle" aria-pressed="false">Con IVA</button>
      <button type="button" class="danger sale-del">Quitar</button>
    </td>
  `;
  salesRows.appendChild(tr);

  const sel = tr.querySelector(".sale-product");
  const location = tr.querySelector(".sale-location");
  const qty = tr.querySelector(".sale-qty");
  const unit = tr.querySelector(".sale-unit");
  const net = tr.querySelector(".sale-net");
  const iva = tr.querySelector(".sale-iva");
  const total = tr.querySelector(".sale-total");
  const taxToggle = tr.querySelector(".sale-tax-toggle");
  let withoutIva = Boolean(prefill.withoutIva);

  sel.value = prefill.productId || "";
  if (prefill.productId) {
    const pr = pricingByProduct(prefill.productId);
    if (pr) setMoneyValue(unit, pr.priceTotal);
  }
  location.value = prefill.location || "Tienda";

  const recalcFromQty = () => {
    const pr = pricingByProduct(sel.value);
    let netValue = 0;
    if (pr) {
      const saleUnitPrice = withoutIva ? n(pr.netValue) : n(pr.priceTotal);
      netValue = n(qty.value) * n(pr.netValue);
      setMoneyValue(unit, saleUnitPrice);
    } else {
      netValue = withoutIva
        ? n(qty.value) * n(unit.value)
        : (n(qty.value) * n(unit.value)) / (1 + IVA_RATE);
    }
    const ivaValue = withoutIva ? 0 : netValue * IVA_RATE;
    setMoneyValue(net, netValue);
    setMoneyValue(iva, ivaValue);
    setMoneyValue(total, netValue + ivaValue);
    recalcSalesTotals();
  };

  const refreshTaxToggle = () => {
    taxToggle.textContent = withoutIva ? "Sin IVA" : "Con IVA";
    taxToggle.classList.toggle("active", withoutIva);
    taxToggle.setAttribute("aria-pressed", String(withoutIva));
  };

  sel.addEventListener("change", () => {
    const pr = pricingByProduct(sel.value);
    if (pr) setMoneyValue(unit, pr.priceTotal);
    recalcFromQty();
  });
  qty.addEventListener("input", recalcFromQty);
  taxToggle.addEventListener("click", () => {
    withoutIva = !withoutIva;
    tr.dataset.withoutIva = String(withoutIva);
    refreshTaxToggle();
    recalcFromQty();
  });

  tr.querySelector(".sale-del").addEventListener("click", () => {
    tr.remove();
    recalcSalesTotals();
  });

  tr.dataset.withoutIva = String(withoutIva);
  refreshTaxToggle();
  recalcFromQty();
}

function recalcSalesTotals() {
  const rows = qa("#salesRows tr");
  const sum = { net: 0, iva: 0, total: 0 };
  rows.forEach((tr) => {
    sum.net += n(tr.querySelector(".sale-net")?.value);
    sum.iva += n(tr.querySelector(".sale-iva")?.value);
    sum.total += n(tr.querySelector(".sale-total")?.value);
  });
  q("#salesTotalNet").textContent = money(sum.net);
  q("#salesTotalIva").textContent = money(sum.iva);
  q("#salesTotalGross").textContent = money(sum.total);
}

function addBuilderRow(prefill = {}) {
  const tr = document.createElement("tr");
  tr.innerHTML = `
    <td><select class="build-mp">${rawOptions()}</select></td>
    <td><input class="build-qty" type="number" min="0" step="0.01" value="${prefill.qty || 0}" /></td>
    <td><select class="build-measure">${unitOptions(prefill.unit)}</select></td>
    <td><input class="build-unit" type="text" inputmode="decimal" value="${formatAmount(prefill.unitCost || 0)}" readonly /></td>
    <td><input class="build-total" type="text" inputmode="decimal" value="${formatAmount(prefill.total || 0)}" readonly /></td>
    <td><button class="danger build-del">Quitar</button></td>
  `;
  builderRows.appendChild(tr);

  const mp = tr.querySelector(".build-mp");
  const qty = tr.querySelector(".build-qty");
  const measure = tr.querySelector(".build-measure");
  const unit = tr.querySelector(".build-unit");
  const total = tr.querySelector(".build-total");
  mp.value = prefill.materialId || "";

  const recalc = () => {
    setMoneyValue(total, n(qty.value) * n(unit.value));
    recalcBuilderTotals();
  };

  mp.addEventListener("change", () => {
    const m = state.raw.find((x) => x.id === mp.value);
    if (m) {
      measure.value = measureUnit(m.unit);
      setMoneyValue(unit, m.unitCost);
    }
    recalc();
  });
  qty.addEventListener("input", recalc);
  measure.addEventListener("change", recalc);
  tr.querySelector(".build-del").addEventListener("click", () => {
    tr.remove();
    recalcBuilderTotals();
  });

  recalc();
}

function recalcBuilderTotals() {
  const materialTotal = qa("#builderRows .build-total").reduce((s, el) => s + n(el.value), 0);
  const laserCost = n(q("#builderLaserCost")?.value);
  const total = materialTotal + laserCost;
  const productQty = n(q("#builderProductQty")?.value);
  q("#builderGrandTotal").textContent = money(total);
  q("#builderUnitTotal").textContent = money(productQty > 0 ? total / productQty : 0);
}

function addPurchaseRow(prefill = {}) {
  const tr = document.createElement("tr");
  tr.innerHTML = `
    <td><input class="pur-name" type="text" value="${prefill.name || ""}" placeholder="Nombre producto"/></td>
    <td><input class="pur-qty" type="number" min="0" step="0.01" value="${prefill.qty || 0}"/></td>
    <td><select class="pur-measure">${unitOptions(prefill.unit)}</select></td>
    <td><input class="pur-unit money-input" type="text" inputmode="decimal" value="${formatAmount(prefill.unitCost || 0)}"/></td>
    <td>
      <select class="pur-mode">
        <option value="net">Valor unitario neto</option>
        <option value="gross">Valor unitario bruto</option>
      </select>
    </td>
    <td><input class="pur-net" type="text" inputmode="decimal" value="0" readonly /></td>
    <td><input class="pur-iva" type="text" inputmode="decimal" value="0" readonly /></td>
    <td><input class="pur-total" type="text" inputmode="decimal" value="0" readonly /></td>
    <td><button class="danger pur-del">Quitar</button></td>
  `;
  purchaseRows.appendChild(tr);
  const qty = tr.querySelector(".pur-qty");
  const measure = tr.querySelector(".pur-measure");
  const unit = tr.querySelector(".pur-unit");
  const mode = tr.querySelector(".pur-mode");
  const net = tr.querySelector(".pur-net");
  const iva = tr.querySelector(".pur-iva");
  const total = tr.querySelector(".pur-total");
  attachMoneyInput(unit);

  mode.value = prefill.mode || "net";

  const recalc = () => {
    const qtyVal = n(qty.value);
    const unitVal = n(unit.value);
    if (mode.value === "net") {
      const netVal = qtyVal * unitVal;
      const ivaVal = netVal * IVA_RATE;
      setMoneyValue(net, netVal);
      setMoneyValue(iva, ivaVal);
      setMoneyValue(total, netVal + ivaVal);
    } else {
      const grossVal = qtyVal * unitVal;
      const netVal = grossVal / (1 + IVA_RATE);
      const ivaVal = grossVal - netVal;
      setMoneyValue(net, netVal);
      setMoneyValue(iva, ivaVal);
      setMoneyValue(total, grossVal);
    }
    recalcPurchaseTotals();
  };

  qty.addEventListener("input", recalc);
  measure.addEventListener("change", recalc);
  unit.addEventListener("input", recalc);
  mode.addEventListener("change", recalc);
  net.addEventListener("input", recalcPurchaseTotals);
  iva.addEventListener("input", recalcPurchaseTotals);
  total.addEventListener("input", recalcPurchaseTotals);
  tr.querySelector(".pur-del").addEventListener("click", () => {
    tr.remove();
    recalcPurchaseTotals();
  });

  recalc();
}

function recalcPurchaseTotals() {
  const rows = qa("#purchaseRows tr");
  const sum = { net: 0, iva: 0, total: 0 };
  rows.forEach((tr) => {
    sum.net += n(tr.querySelector(".pur-net")?.value);
    sum.iva += n(tr.querySelector(".pur-iva")?.value);
    sum.total += n(tr.querySelector(".pur-total")?.value);
  });
  q("#purchaseTotalNet").textContent = money(sum.net);
  q("#purchaseTotalIva").textContent = money(sum.iva);
  q("#purchaseTotalGross").textContent = money(sum.total);
}

function renderPricing(selectedProductId = q("#pricingProductSelect")?.value) {
  pricingRows.innerHTML = "";
  const select = q("#pricingProductSelect");
  const products = [...state.finished].sort((a, b) => a.name.localeCompare(b.name, "es"));
  if (!products.length) {
    select.innerHTML = `<option value="">Sin productos terminados</option>`;
    pricingRows.innerHTML = `<div class="list-row">No hay productos terminados.</div>`;
    return;
  }

  select.innerHTML = products
    .map((product) => `<option value="${product.id}">${product.name}</option>`)
    .join("");
  const selected = products.some((product) => product.id === selectedProductId)
    ? selectedProductId
    : products[0].id;
  select.value = selected;

  const p = products.find((product) => product.id === selected);
  const rec = recipeByProduct(p.id);
  const baseCost = n(rec?.totalCost);
  const saved = pricingByProduct(p.id);
  const card = document.createElement("article");
  card.className = "pricing-card";
  card.innerHTML = `
    <div class="pricing-card-head">
      <div>
        <h3>${p.name}</h3>
        <span>Costo de producción: <b>${money(baseCost)}</b></span>
      </div>
      <span class="saved-price">Precio guardado: <b>${money(saved?.priceTotal || 0)}</b></span>
    </div>
    <div class="pricing-fields">
      <label>Mano de obra %
        <input class="pc-labor-pct" type="number" step="0.01" min="0" value="0" />
      </label>
      <label>Arriendo de local %
        <input class="pc-rent-pct" type="number" step="0.01" min="0" value="0" />
      </label>
      <label>Desgaste de herramientas %
        <input class="pc-tools-pct" type="number" step="0.01" min="0" value="0" />
      </label>
      <label>Margen %
        <input class="pc-margin-pct" type="number" step="0.01" min="0" value="0" />
      </label>
    </div>
    <div class="pricing-breakdown">
      <span>Mano de obra <b class="pc-labor-val">${money(0)}</b></span>
      <span>Arriendo <b class="pc-rent-val">${money(0)}</b></span>
      <span>Herramientas <b class="pc-tools-val">${money(0)}</b></span>
      <span>Margen <b class="pc-margin-val">${money(0)}</b></span>
    </div>
    <div class="pricing-totals">
      <div><span>Valor neto</span><b class="pc-net">${money(baseCost)}</b></div>
      <div><span>IVA 19%</span><b class="pc-iva">${money(baseCost * IVA_RATE)}</b></div>
      <div class="pricing-total-main"><span>Precio de venta</span><b class="pc-total">${money(baseCost * (1 + IVA_RATE))}</b></div>
    </div>
    <div class="actions">
      <button type="button" class="primary pc-save">Guardar precio</button>
    </div>
  `;

  const laborPct = card.querySelector(".pc-labor-pct");
  const rentPct = card.querySelector(".pc-rent-pct");
  const toolsPct = card.querySelector(".pc-tools-pct");
  const marginPct = card.querySelector(".pc-margin-pct");
  const laborVal = card.querySelector(".pc-labor-val");
  const rentVal = card.querySelector(".pc-rent-val");
  const toolsVal = card.querySelector(".pc-tools-val");
  const marginVal = card.querySelector(".pc-margin-val");
  const net = card.querySelector(".pc-net");
  const iva = card.querySelector(".pc-iva");
  const total = card.querySelector(".pc-total");

  const recalc = () => {
    const labor = baseCost * (n(laborPct.value) / 100);
    const rent = baseCost * (n(rentPct.value) / 100);
    const tools = baseCost * (n(toolsPct.value) / 100);
    const margin = baseCost * (n(marginPct.value) / 100);
    const netValue = baseCost + labor + rent + tools + margin;
    const ivaValue = netValue * IVA_RATE;
    laborVal.textContent = money(labor);
    rentVal.textContent = money(rent);
    toolsVal.textContent = money(tools);
    marginVal.textContent = money(margin);
    net.textContent = money(netValue);
    iva.textContent = money(ivaValue);
    total.textContent = money(netValue + ivaValue);
    return { labor, rent, tools, margin, netValue, ivaValue, priceTotal: netValue + ivaValue };
  };

  card.querySelector(".pc-save").addEventListener("click", () => {
    const values = recalc();
    upsertPricing({
      productId: p.id,
      laborPct: n(laborPct.value),
      rentPct: n(rentPct.value),
      toolsPct: n(toolsPct.value),
      marginPct: n(marginPct.value),
      laborValue: values.labor,
      rentValue: values.rent,
      toolsValue: values.tools,
      marginValue: values.margin,
      netValue: values.netValue,
      ivaValue: values.ivaValue,
      priceTotal: values.priceTotal,
    });
    card.querySelector(".saved-price b").textContent = money(values.priceTotal);
    [laborPct, rentPct, toolsPct, marginPct].forEach((input) => { input.value = 0; });
    recalc();
    setMsg("#pricingMsg", `Precio de ${p.name} guardado correctamente.`);
    refreshSalesProductSelects();
    renderFinishedInventory();
    renderFinance();
  });

  laborPct.addEventListener("input", recalc);
  rentPct.addEventListener("input", recalc);
  toolsPct.addEventListener("input", recalc);
  marginPct.addEventListener("input", recalc);

  pricingRows.appendChild(card);
  recalc();
}

function upsertPricing(rec) {
  const idx = state.pricing.findIndex((r) => r.productId === rec.productId);
  if (idx >= 0) state.pricing[idx] = rec;
  else state.pricing.push(rec);
  save(KEYS.pricing, state.pricing);
}

function recalculateDependentCosts() {
  state.recipes.forEach((recipe) => {
    recipe.items = arr(recipe.items).map((item) => {
      const material = state.raw.find((raw) => raw.id === item.materialId);
      const unitCost = material ? n(material.unitCost) : n(item.unitCost);
      return { ...item, unitCost, total: n(item.qty) * unitCost };
    });
    recipe.materialTotalCost = recipe.items.reduce((sum, item) => sum + n(item.total), 0);
    recipe.batchTotalCost = recipe.materialTotalCost + n(recipe.laserCost);
    recipe.totalCost = n(recipe.batchQty) > 0 ? recipe.batchTotalCost / n(recipe.batchQty) : 0;

    const pricing = pricingByProduct(recipe.productId);
    if (!pricing) return;
    const baseCost = n(recipe.totalCost);
    const laborValue = baseCost * (n(pricing.laborPct) / 100);
    const rentValue = baseCost * (n(pricing.rentPct) / 100);
    const toolsValue = baseCost * (n(pricing.toolsPct) / 100);
    const marginValue = baseCost * (n(pricing.marginPct) / 100);
    const netValue = baseCost + laborValue + rentValue + toolsValue + marginValue;
    pricing.laborValue = laborValue;
    pricing.rentValue = rentValue;
    pricing.toolsValue = toolsValue;
    pricing.marginValue = marginValue;
    pricing.netValue = netValue;
    pricing.ivaValue = netValue * IVA_RATE;
    pricing.priceTotal = netValue + pricing.ivaValue;
  });
  save(KEYS.recipes, state.recipes);
  save(KEYS.pricing, state.pricing);
}

function resetPurchaseForm() {
  purchaseRows.innerHTML = "";
  for (let i = 0; i < 5; i += 1) addPurchaseRow();
  recalcPurchaseTotals();
}

function resetBuilderForm() {
  q("#builderProductName").value = "";
  q("#builderProductQty").value = 0;
  q("#builderStore").value = "Tienda";
  setMoneyValue(q("#builderLaserCost"), 0);
  builderRows.innerHTML = "";
  for (let i = 0; i < 10; i += 1) addBuilderRow();
  recalcBuilderTotals();
}

function resetSalesForm() {
  salesRows.innerHTML = "";
  for (let i = 0; i < 3; i += 1) addSalesRow();
  recalcSalesTotals();
}

function refreshSalesProductSelects() {
  qa("#salesRows .sale-product").forEach((sel) => {
    const current = sel.value;
    sel.innerHTML = finishedOptions();
    if (current) sel.value = current;
  });
}

function renderRawInventory() {
  const box = q("#rawInventory");
  const totalValue = state.raw.reduce((sum, item) => sum + (n(item.stock) * n(item.unitCost)), 0);
  q("#rawInventoryValue").textContent = money(totalValue);
  q("#btnEditRawInventory").hidden = rawInventoryEditing;
  q("#btnSaveRawInventory").hidden = !rawInventoryEditing;
  q("#btnCancelRawInventory").hidden = !rawInventoryEditing;
  if (!state.raw.length) {
    box.innerHTML = `<div class="list-row">Sin materia prima.</div>`;
    return;
  }
  box.innerHTML = [...state.raw]
    .sort((a, b) => a.name.localeCompare(b.name, "es"))
    .map((r) => {
      const unit = measureUnit(r.unit);
      if (!rawInventoryEditing) {
        return `<div class="list-row raw-stock-row">
          <span><b>${r.name}</b></span>
          <span>Unidad: ${unit}</span>
          <span>Stock: ${n(r.stock).toFixed(2)} ${unit}</span>
          <span>Valor unitario: ${money(r.unitCost)}</span>
          <span><b>Valor inventario: ${money(n(r.stock) * n(r.unitCost))}</b></span>
        </div>`;
      }
      return `<div class="list-row raw-stock-row">
        <label>Producto
          <input class="raw-name-edit" data-id="${r.id}" type="text" value="${r.name}" />
        </label>
        <label>Unidad
          <select class="raw-unit-edit" data-id="${r.id}">${unitOptions(unit)}</select>
        </label>
        <label>Stock
          <input class="raw-stock-edit" data-id="${r.id}" type="number" min="0" step="0.01" value="${n(r.stock)}" />
        </label>
        <label>Valor unitario
          <input class="raw-cost-edit" data-id="${r.id}" type="text" inputmode="decimal" value="${formatAmount(r.unitCost)}" />
        </label>
        <span><b>Valor: ${money(n(r.stock) * n(r.unitCost))}</b></span>
      </div>`;
    })
    .join("");
}

function renderFinishedInventory() {
  const box = q("#finishedInventory");
  const filter = q("#finishedStoreFilter")?.value || "all";
  const rows = [];
  [...state.finished]
    .sort((a, b) => a.name.localeCompare(b.name, "es"))
    .forEach((p) => {
      ensureStoreStock(p);
      STORES.forEach((store) => {
        if (filter !== "all" && filter !== store) return;
        const stock = productStoreStock(p, store);
        if (filter === "all" && stock <= 0) return;
        rows.push({ p, store, stock });
      });
    });
  const inventoryValue = rows.reduce((sum, { p, stock }) => {
    const productionCost = n(recipeByProduct(p.id)?.totalCost);
    return sum + (stock * productionCost);
  }, 0);
  q("#finishedInventoryValue").textContent = money(inventoryValue);
  if (!rows.length) {
    box.innerHTML = `<div class="list-row">Sin productos terminados.</div>`;
    return;
  }
  box.innerHTML = rows
    .map(({ p, store, stock }) => {
      const rec = recipeByProduct(p.id);
      const pr = pricingByProduct(p.id);
      const unit = measureUnit(p.unit);
      return `<div class="list-row finished-stock-row">
        <span><b>${p.name}</b></span>
        <span>Tienda: ${store}</span>
        <span>Stock: ${stock.toFixed(2)} ${unit}</span>
        <span>Costo producción: ${money(rec?.totalCost || 0)} / ${unit}</span>
        <span><b>Valor inventario: ${money(stock * n(rec?.totalCost))}</b></span>
        <span>Precio venta: ${money(pr?.priceTotal || 0)}</span>
        <button class="danger finished-product-delete" data-id="${p.id}">Eliminar producto</button>
      </div>`;
    }).join("");
}

function renderOthers() {
  const box = q("#otherList");
  if (!state.others.length) {
    box.innerHTML = `<div class="list-row">Sin movimientos.</div>`;
    return;
  }
  box.innerHTML = [...state.others]
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .map((m) => `<div class="list-row"><span>${m.date}</span><span>${m.type === "expense" ? "Gasto no operacional" : "Ingreso no operacional"}</span><span>${money(m.amount)}</span><span>${m.note || ""}</span></div>`)
    .join("");
}

function invoiceIvaTotals() {
  const debit = state.invoiceSales.reduce((sum, f) => sum + n(f.iva), 0);
  const credit = state.invoicePurchases.reduce((sum, f) => sum + n(f.iva), 0);
  return {
    debit,
    credit,
    diff: debit - credit,
  };
}

function renderIvaSummary() {
  const boxMain = q("#ivaSummaryMain");
  const boxState = q("#ivaSummaryState");
  const totals = invoiceIvaTotals();
  const diffClass = totals.diff >= 0 ? "diff-positive" : "diff-negative";
  const label = totals.diff >= 0 ? "IVA por pagar" : "IVA remanente crédito";

  const html = `
    <div class="iva-card"><span>IVA débito (ventas)</span><b>${money(totals.debit)}</b></div>
    <div class="iva-card"><span>IVA crédito (compras)</span><b>${money(totals.credit)}</b></div>
    <div class="iva-card ${diffClass}"><span>${label}</span><b>${money(Math.abs(totals.diff))}</b></div>
  `;

  if (boxMain) boxMain.innerHTML = html;
  if (boxState) boxState.innerHTML = html;
}

function renderInvoiceList(containerId, invoices, entityLabel, type) {
  const box = q(containerId);
  if (!box) return;
  if (!invoices.length) {
    box.innerHTML = `<div class="list-row">Sin facturas registradas.</div>`;
    return;
  }

  box.innerHTML = [...invoices]
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .map((inv) => `
      <div class="list-row">
        <span>${inv.date} · ${inv.number || "Sin folio"}</span>
        <span>${entityLabel}: ${inv.entity || "-"}</span>
        <span>Neto ${money(inv.net)} | IVA ${money(inv.iva)} | Total ${money(inv.total)}</span>
        <span><button class="danger invoice-del" data-type="${type}" data-id="${inv.id}">Eliminar</button></span>
      </div>
    `)
    .join("");
}

function renderInvoiceSection() {
  renderInvoiceList("#invoiceSaleList", state.invoiceSales, "Cliente", "sale");
  renderInvoiceList("#invoicePurchaseList", state.invoicePurchases, "Proveedor", "purchase");
  renderIvaSummary();
}

function updateInvoicePreview(kind) {
  const isSale = kind === "sale";
  const netInput = q(isSale ? "#invoiceSaleNet" : "#invoicePurchaseNet");
  const preview = q(isSale ? "#invoiceSalePreview" : "#invoicePurchasePreview");
  if (!netInput || !preview) return;

  const net = n(netInput.value);
  const iva = net * IVA_RATE;
  const total = net + iva;
  preview.textContent = `IVA estimado: ${money(iva)} | Total factura: ${money(total)}`;
}

function addInvoice(kind) {
  const isSale = kind === "sale";
  const date = q(isSale ? "#invoiceSaleDate" : "#invoicePurchaseDate")?.value || today();
  const number = q(isSale ? "#invoiceSaleNumber" : "#invoicePurchaseNumber")?.value?.trim() || "";
  const entity = q(isSale ? "#invoiceSaleClient" : "#invoicePurchaseVendor")?.value?.trim() || "";
  const net = n(q(isSale ? "#invoiceSaleNet" : "#invoicePurchaseNet")?.value);

  if (!(net > 0)) return;

  const iva = net * IVA_RATE;
  const total = net + iva;
  const record = { id: uid(), date, number, entity, net, iva, total };

  if (isSale) {
    state.invoiceSales.push(record);
    save(KEYS.invoiceSales, state.invoiceSales);
  } else {
    state.invoicePurchases.push(record);
    save(KEYS.invoicePurchases, state.invoicePurchases);
  }

  q(isSale ? "#invoiceSaleNumber" : "#invoicePurchaseNumber").value = "";
  q(isSale ? "#invoiceSaleClient" : "#invoicePurchaseVendor").value = "";
  setMoneyValue(q(isSale ? "#invoiceSaleNet" : "#invoicePurchaseNet"), 0);

  updateInvoicePreview(kind);
  renderInvoiceSection();
  renderFinance();
}

function removeInvoice(type, id) {
  if (type === "sale") {
    state.invoiceSales = state.invoiceSales.filter((f) => f.id !== id);
    save(KEYS.invoiceSales, state.invoiceSales);
  } else {
    state.invoicePurchases = state.invoicePurchases.filter((f) => f.id !== id);
    save(KEYS.invoicePurchases, state.invoicePurchases);
  }
  renderInvoiceSection();
  renderFinance();
}

function salesInRange(from, to) {
  return state.sales.filter((s) => s.date >= from && s.date <= to);
}

function othersInRange(from, to, type) {
  return state.others
    .filter((m) => m.type === type)
    .filter((m) => m.date >= from && m.date <= to)
    .reduce((sum, m) => sum + n(m.amount), 0);
}

function renderFinance() {
  const from = q("#finFrom").value || today();
  const to = q("#finTo").value || today();

  const sales = salesInRange(from, to);
  const salesNet = sales.reduce((sum, s) => sum + n(s.totalNet), 0);
  const prodCost = sales.reduce((sum, s) => sum + n(s.totalProductionCost), 0);
  const netMargin = salesNet - prodCost;
  const nonOpExpenses = othersInRange(from, to, "expense");
  const nonOpIncome = othersInRange(from, to, "income");
  const finalResult = netMargin - nonOpExpenses + nonOpIncome;
  const ivaTotals = invoiceIvaTotals();
  const ivaLabel = ivaTotals.diff >= 0 ? "IVA por pagar" : "IVA remanente crédito";

  q("#financeBoard").innerHTML = `
    <div class="fin-row"><span>Ventas netas</span><b>${money(salesNet)}</b></div>
    <div class="fin-row"><span>Costo de producción (MP + mano de obra)</span><b>${money(prodCost)}</b></div>
    <div class="fin-row"><span>Margen neto</span><b>${money(netMargin)}</b></div>
    <div class="fin-row"><span>IVA débito acumulado (facturas venta)</span><b>${money(ivaTotals.debit)}</b></div>
    <div class="fin-row"><span>IVA crédito acumulado (facturas compra)</span><b>${money(ivaTotals.credit)}</b></div>
    <div class="fin-row"><span>${ivaLabel}</span><b>${money(Math.abs(ivaTotals.diff))}</b></div>
    <div class="fin-row"><span>Gastos no operacionales</span><b>${money(nonOpExpenses)}</b></div>
    <div class="fin-row"><span>Ingresos no operacionales</span><b>${money(nonOpIncome)}</b></div>
    <div class="fin-row total"><span>${finalResult >= 0 ? "Utilidad" : "Pérdida"}</span><b>${money(finalResult)}</b></div>
  `;
  renderIvaSummary();
}

function backupPayload() {
  return {
    app: "todo-con-palets",
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      raw: state.raw,
      finished: state.finished,
      recipes: state.recipes,
      pricing: state.pricing,
      sales: state.sales,
      others: state.others,
      invoiceSales: state.invoiceSales,
      invoicePurchases: state.invoicePurchases,
    },
  };
}

function exportBackup() {
  try {
    const payload = backupPayload();
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `todo-con-palets-backup-${nowStamp()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setMsg("#backupMsg", "Respaldo exportado correctamente.");
  } catch {
    setMsg("#backupMsg", "No se pudo exportar el respaldo.", true);
  }
}

function arr(v) {
  return Array.isArray(v) ? v : [];
}

function applyImportedData(data) {
  state.raw = arr(data.raw);
  state.finished = arr(data.finished);
  state.recipes = arr(data.recipes);
  state.pricing = arr(data.pricing);
  state.sales = arr(data.sales);
  state.others = arr(data.others);
  state.invoiceSales = arr(data.invoiceSales);
  state.invoicePurchases = arr(data.invoicePurchases);

  save(KEYS.raw, state.raw);
  save(KEYS.finished, state.finished);
  save(KEYS.recipes, state.recipes);
  save(KEYS.pricing, state.pricing);
  save(KEYS.sales, state.sales);
  save(KEYS.others, state.others);
  save(KEYS.invoiceSales, state.invoiceSales);
  save(KEYS.invoicePurchases, state.invoicePurchases);

  bootstrap();
}

async function importBackupFile(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || !parsed.data || typeof parsed.data !== "object") {
      setMsg("#backupMsg", "Archivo inválido: no contiene formato de respaldo.", true);
      return;
    }
    applyImportedData(parsed.data);
    setMsg("#backupMsg", "Respaldo importado correctamente.");
  } catch {
    setMsg("#backupMsg", "No se pudo importar el respaldo. Revisa que sea un JSON válido.", true);
  }
}

q("#btnAddSaleRow").addEventListener("click", () => addSalesRow());
q("#btnAddBuilderRow").addEventListener("click", () => addBuilderRow());
q("#btnAddPurchaseRow").addEventListener("click", () => addPurchaseRow());
q("#builderProductQty").addEventListener("input", recalcBuilderTotals);
q("#builderLaserCost").addEventListener("input", recalcBuilderTotals);
attachMoneyInput(q("#builderLaserCost"));

q("#btnSavePurchase").addEventListener("click", () => {
  const rows = qa("#purchaseRows tr");
  let savedRows = 0;
  if (!rows.length) {
    setMsg("#purchaseMsg", "Agrega al menos una compra.", true);
    return;
  }

  rows.forEach((tr) => {
    const name = tr.querySelector(".pur-name")?.value?.trim();
    const qty = n(tr.querySelector(".pur-qty")?.value);
    const unit = measureUnit(tr.querySelector(".pur-measure")?.value);
    const unitCost = n(tr.querySelector(".pur-unit")?.value);
    const mode = tr.querySelector(".pur-mode")?.value || "net";
    if (!name || qty <= 0 || unitCost <= 0) return;
    savedRows += 1;

    let realUnitNet = unitCost;
    if (mode === "gross") realUnitNet = unitCost / (1 + IVA_RATE);

    const idx = state.raw.findIndex((x) => (
      x.name.toLowerCase() === name.toLowerCase()
      && measureUnit(x.unit) === unit
    ));
    if (idx >= 0) {
      const old = state.raw[idx];
      const combinedQty = n(old.stock) + qty;
      const weighted = combinedQty > 0
        ? ((n(old.stock) * n(old.unitCost)) + (qty * realUnitNet)) / combinedQty
        : realUnitNet;
      state.raw[idx] = { ...old, unit, stock: combinedQty, unitCost: weighted };
    } else {
      state.raw.push({ id: uid(), name, unit, stock: qty, unitCost: realUnitNet });
    }
  });

  if (!savedRows) {
    setMsg("#purchaseMsg", "Completa al menos una compra válida.", true);
    return;
  }
  save(KEYS.raw, state.raw);
  recalculateDependentCosts();
  setMsg("#purchaseMsg", "Compras guardadas e inventario actualizado.");
  renderRawInventory();
  renderFinishedInventory();
  renderPricing();
  refreshSalesProductSelects();
  refreshBuilderMaterialSelects();
  resetPurchaseForm();
});

function refreshBuilderMaterialSelects() {
  qa("#builderRows .build-mp").forEach((sel) => {
    const cur = sel.value;
    sel.innerHTML = rawOptions();
    if (cur) sel.value = cur;
  });
}

q("#btnSaveProduct").addEventListener("click", () => {
  const name = q("#builderProductName").value.trim();
  const productQty = n(q("#builderProductQty")?.value);
  const store = normalizeStore(q("#builderStore")?.value);
  const productUnit = "unidad";
  if (!name) {
    setMsg("#builderMsg", "Ingresa nombre del producto.", true);
    return;
  }
  if (productQty <= 0) {
    setMsg("#builderMsg", "Ingresa la cantidad de productos terminados que vas a crear.", true);
    return;
  }

  const itemRows = qa("#builderRows tr");
  const items = [];
  let materialTotalCost = 0;
  const laserCost = n(q("#builderLaserCost")?.value);
  for (const tr of itemRows) {
    const materialId = tr.querySelector(".build-mp")?.value || "";
    const qty = n(tr.querySelector(".build-qty")?.value);
    const unit = measureUnit(tr.querySelector(".build-measure")?.value);
    if (!materialId || qty <= 0) continue;
    const mat = state.raw.find((x) => x.id === materialId);
    if (!mat) return;
    const matUnit = measureUnit(mat.unit);
    if (matUnit !== unit) {
      setMsg("#builderMsg", `${mat.name} está registrado en ${matUnit}. Usa esa unidad o ingrésalo al inventario como ${unit}.`, true);
      return;
    }
    if (n(mat.stock) < qty) {
      setMsg("#builderMsg", `Stock insuficiente de ${mat.name}. Disponible: ${n(mat.stock).toFixed(2)} ${matUnit}.`, true);
      return;
    }
    const realUnitCost = n(mat.unitCost);
    const total = qty * realUnitCost;
    items.push({ materialId, materialName: mat.name, qty, unit, unitCost: realUnitCost, total });
    materialTotalCost += total;
  }

  if (!items.length) {
    setMsg("#builderMsg", "Ingresa al menos una materia prima válida.", true);
    return;
  }

  const existing = state.finished.find((p) => p.name.toLowerCase() === name.toLowerCase());
  let productId;
  if (existing) {
    ensureStoreStock(existing);
    existing.stockByStore[store] = n(existing.stockByStore[store]) + productQty;
    updateProductTotalStock(existing);
    existing.unit = productUnit;
    productId = existing.id;
  } else {
    productId = uid();
    const stockByStore = { Pica: 0, "San Pedro de Atacama": 0, Tienda: 0 };
    stockByStore[store] = productQty;
    state.finished.push({ id: productId, name, unit: productUnit, stock: productQty, stockByStore });
  }

  items.forEach((item) => {
    const mat = state.raw.find((x) => x.id === item.materialId);
    if (mat) mat.stock = Math.max(0, n(mat.stock) - item.qty);
  });

  const recIdx = state.recipes.findIndex((r) => r.productId === productId);
  const batchTotalCost = materialTotalCost + laserCost;
  const unitCost = batchTotalCost / productQty;
  const payload = {
    id: uid(),
    productId,
    productName: name,
    productUnit,
    batchQty: productQty,
    batchTotalCost,
    materialTotalCost,
    laserCost,
    items,
    totalCost: unitCost,
  };
  if (recIdx >= 0) state.recipes[recIdx] = payload;
  else state.recipes.push(payload);

  recalculateDependentCosts();
  save(KEYS.finished, state.finished);
  save(KEYS.raw, state.raw);

  setMsg("#builderMsg", `${formatAmount(productQty)} producto(s) guardado(s). Costo unitario: ${money(unitCost)}.`);
  renderRawInventory();
  renderFinishedInventory();
  renderPricing();
  refreshSalesProductSelects();
  resetBuilderForm();
});

q("#btnGoSale").addEventListener("click", () => {
  switchPanel("ventas-productos");
  setMsg("#salesMsg", "Puedes vender el producto recién creado desde aquí.");
});

q("#btnSaveSale").addEventListener("click", () => {
  const rows = qa("#salesRows tr");
  const lines = [];
  let totalNet = 0;
  let totalIva = 0;
  let totalGross = 0;
  let totalProductionCost = 0;

  for (const tr of rows) {
    const productId = tr.querySelector(".sale-product")?.value || "";
    const location = tr.querySelector(".sale-location")?.value || "";
    const qty = n(tr.querySelector(".sale-qty")?.value);
    const unitPrice = n(tr.querySelector(".sale-unit")?.value);
    const withoutIva = tr.dataset.withoutIva === "true";
    const net = n(tr.querySelector(".sale-net")?.value);
    const iva = n(tr.querySelector(".sale-iva")?.value);
    const total = n(tr.querySelector(".sale-total")?.value);
    if (!productId || qty <= 0) continue;

    const prod = state.finished.find((x) => x.id === productId);
    const store = normalizeStore(location);
    if (!prod || productStoreStock(prod, store) < qty) {
      setMsg("#salesMsg", `Stock insuficiente para ${prod?.name || "producto"} en ${store}.`, true);
      return;
    }

    const rec = recipeByProduct(productId);
    const pr = pricingByProduct(productId);
    const productionUnit = n(rec?.totalCost) + n(pr?.laborValue);
    const lineProdCost = productionUnit * qty;

    lines.push({
      productId,
      productName: prod.name,
      location,
      locationDetail: "",
      withoutIva,
      qty,
      unitPrice,
      net,
      iva,
      total,
      lineProdCost,
    });
    totalNet += net;
    totalIva += iva;
    totalGross += total;
    totalProductionCost += lineProdCost;
  }

  if (!lines.length) {
    setMsg("#salesMsg", "Agrega al menos un producto válido.", true);
    return;
  }

  lines.forEach((ln) => {
    const p = state.finished.find((x) => x.id === ln.productId);
    const store = normalizeStore(ln.location);
    ensureStoreStock(p);
    p.stockByStore[store] = Math.max(0, n(p.stockByStore[store]) - ln.qty);
    updateProductTotalStock(p);
  });

  state.sales.push({
    id: uid(),
    date: today(),
    lines,
    totalNet,
    totalIva,
    totalGross,
    totalProductionCost,
  });

  save(KEYS.finished, state.finished);
  save(KEYS.sales, state.sales);

  setMsg("#salesMsg", "Venta guardada y stock de productos terminados descontado.");
  renderFinishedInventory();
  refreshSalesProductSelects();
  renderFinance();
  resetSalesForm();
});

q("#btnAddOther").addEventListener("click", () => {
  const type = q("#otherType").value;
  const amount = n(q("#otherAmount").value);
  const date = q("#otherDate").value || today();
  const note = q("#otherNote").value.trim();
  if (!(amount > 0)) return;
  state.others.push({ id: uid(), type, amount, date, note });
  save(KEYS.others, state.others);
  setMoneyValue(q("#otherAmount"), 0);
  q("#otherNote").value = "";
  renderOthers();
  renderFinance();
});

q("#btnRunFinance").addEventListener("click", renderFinance);
q("#btnAddInvoiceSale").addEventListener("click", () => addInvoice("sale"));
q("#btnAddInvoicePurchase").addEventListener("click", () => addInvoice("purchase"));
q("#invoiceSaleNet").addEventListener("input", () => updateInvoicePreview("sale"));
q("#invoicePurchaseNet").addEventListener("input", () => updateInvoicePreview("purchase"));
attachMoneyInput(q("#invoiceSaleNet"));
attachMoneyInput(q("#invoicePurchaseNet"));
attachMoneyInput(q("#otherAmount"));
q("#invoiceSaleList").addEventListener("click", (e) => {
  const btn = e.target.closest(".invoice-del");
  if (!btn) return;
  removeInvoice(btn.dataset.type, btn.dataset.id);
});
q("#invoicePurchaseList").addEventListener("click", (e) => {
  const btn = e.target.closest(".invoice-del");
  if (!btn) return;
  removeInvoice(btn.dataset.type, btn.dataset.id);
});
q("#pricingProductSelect").addEventListener("change", (e) => {
  renderPricing(e.target.value);
  setMsg("#pricingMsg", "");
});
q("#btnEditRawInventory").addEventListener("click", () => {
  rawInventoryEditing = true;
  renderRawInventory();
});
q("#btnCancelRawInventory").addEventListener("click", () => {
  rawInventoryEditing = false;
  renderRawInventory();
  setMsg("#purchaseMsg", "Edición cancelada.");
});
q("#btnSaveRawInventory").addEventListener("click", () => {
  const changes = state.raw.map((material) => ({
    material,
    name: q(`.raw-name-edit[data-id="${material.id}"]`)?.value?.trim() || "",
    unit: measureUnit(q(`.raw-unit-edit[data-id="${material.id}"]`)?.value),
    stock: n(q(`.raw-stock-edit[data-id="${material.id}"]`)?.value),
    unitCost: n(q(`.raw-cost-edit[data-id="${material.id}"]`)?.value),
  }));
  if (changes.some((change) => !change.name || change.stock < 0 || change.unitCost < 0)) {
    setMsg("#purchaseMsg", "Revisa los nombres, el stock y los valores unitarios.", true);
    return;
  }
  changes.forEach(({ material, name, unit, stock, unitCost }) => {
    material.name = name;
    material.unit = unit;
    material.stock = stock;
    material.unitCost = unitCost;
    state.recipes.forEach((recipe) => {
      recipe.items = arr(recipe.items).map((item) => (
        item.materialId === material.id
          ? { ...item, materialName: name, unit }
          : item
      ));
    });
  });
  save(KEYS.raw, state.raw);
  recalculateDependentCosts();
  rawInventoryEditing = false;
  renderRawInventory();
  renderFinishedInventory();
  renderPricing();
  refreshBuilderMaterialSelects();
  refreshSalesProductSelects();
  setMsg("#purchaseMsg", "Inventario de materia prima actualizado correctamente.");
});
q("#finishedInventory").addEventListener("click", (e) => {
  const btn = e.target.closest(".finished-product-delete");
  if (!btn) return;
  const product = state.finished.find((item) => item.id === btn.dataset.id);
  if (!product || !window.confirm(`¿Eliminar ${product.name} del inventario de productos terminados?`)) return;
  state.finished = state.finished.filter((item) => item.id !== product.id);
  state.recipes = state.recipes.filter((recipe) => recipe.productId !== product.id);
  state.pricing = state.pricing.filter((pricing) => pricing.productId !== product.id);
  save(KEYS.finished, state.finished);
  save(KEYS.recipes, state.recipes);
  save(KEYS.pricing, state.pricing);
  renderFinishedInventory();
  renderPricing();
  refreshSalesProductSelects();
  renderFinance();
  setMsg("#finishedInventoryMsg", `${product.name} fue eliminado.`);
});
q("#finishedStoreFilter").addEventListener("change", renderFinishedInventory);
q("#btnExportBackup").addEventListener("click", exportBackup);
q("#btnImportBackup").addEventListener("click", () => q("#backupFileInput").click());
q("#backupFileInput").addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  importBackupFile(file);
  e.target.value = "";
});

function bootstrap() {
  rawInventoryEditing = false;
  q("#finFrom").value = today();
  q("#finTo").value = today();
  q("#otherDate").value = today();
  q("#invoiceSaleDate").value = today();
  q("#invoicePurchaseDate").value = today();
  q("#builderProductQty").value = 0;
  setMoneyValue(q("#builderLaserCost"), 0);
  setMoneyValue(q("#invoiceSaleNet"), 0);
  setMoneyValue(q("#invoicePurchaseNet"), 0);
  setMoneyValue(q("#otherAmount"), 0);
  state.finished.forEach(ensureStoreStock);
  save(KEYS.finished, state.finished);

  salesRows.innerHTML = "";
  builderRows.innerHTML = "";
  purchaseRows.innerHTML = "";

  resetSalesForm();
  resetBuilderForm();
  resetPurchaseForm();

  renderRawInventory();
  renderFinishedInventory();
  renderPricing();
  renderOthers();
  renderInvoiceSection();
  updateInvoicePreview("sale");
  updateInvoicePreview("purchase");
  renderFinance();
}

bootstrap();
