'use strict';

/* ============================================================
   Recetas de Mamá — aplicación web instalable (PWA)
   Datos guardados en el propio dispositivo (IndexedDB).
   ============================================================ */

/* ---------- Utilidades ---------- */
const $app = document.getElementById('app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const fmtDate = iso => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
};
let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ---------- Cantidades: leer, escalar y mostrar ---------- */
// Acepta "2", "2,5", "1/2", "1 1/2", "½"
function parseQty(text) {
  let s = String(text ?? '').trim().replace(',', '.');
  if (!s) return null;
  const uni = { '½': .5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': .25, '¾': .75, '⅛': .125 };
  for (const [k, v] of Object.entries(uni)) {
    if (s.includes(k)) { const rest = s.replace(k, '').trim(); return (rest ? parseFloat(rest) || 0 : 0) + v; }
  }
  let m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (m) return +m[1] + m[2] / m[3];
  m = s.match(/^(\d+)\/(\d+)$/);
  if (m) return m[2] != 0 ? m[1] / m[2] : null;
  const n = parseFloat(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
const FRACS = [[0, ''], [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'], [1 / 2, '½'], [5 / 8, '⅝'], [2 / 3, '⅔'], [3 / 4, '¾'], [7 / 8, '⅞'], [1, '']];
function fmtNumber(n, allowFractions) {
  if (n >= 10 || !allowFractions) {
    const r = n >= 100 ? Math.round(n) : Math.round(n * 10) / 10;
    return String(r).replace('.', ',');
  }
  const whole = Math.floor(n), frac = n - whole;
  let best = FRACS[0];
  for (const f of FRACS) if (Math.abs(f[0] - frac) < Math.abs(best[0] - frac)) best = f;
  if (Math.abs(best[0] - frac) > 0.04) return String(Math.round(n * 100) / 100).replace('.', ',');
  if (best[0] === 1) return String(whole + 1);
  if (best[1] === '') return String(whole);
  return whole ? `${whole} ${best[1]}` : best[1];
}
const FRACTIONAL_UNITS = /^(|ud|uds|unidad|unidades|cucharada|cucharadas|cucharadita|cucharaditas|cdta|cda|taza|tazas|diente|dientes|rama|ramas|hoja|hojas|pizca|pizcas|lata|latas|loncha|lonchas|rebanada|rebanadas|vaso|vasos)$/i;
function formatIngredient(ing, factor) {
  if (ing.qty == null) return { q: '', text: ing.name };
  let n = ing.qty * factor, unit = (ing.unit || '').trim();
  const u = unit.toLowerCase();
  if (u === 'g' && n >= 1000) { n /= 1000; unit = 'kg'; }
  else if (u === 'ml' && n >= 1000) { n /= 1000; unit = 'l'; }
  else if (u === 'kg' && n < 1) { n *= 1000; unit = 'g'; }
  else if (u === 'l' && n < 1) { n *= 1000; unit = 'ml'; }
  const q = `${fmtNumber(n, FRACTIONAL_UNITS.test(unit))} ${unit}`.trim();
  return { q, text: ing.name };
}
function qtyToInput(q) { return q == null ? '' : String(Math.round(q * 1000) / 1000).replace('.', ','); }

/* ---------- Base de datos (IndexedDB) ---------- */
const DB = {
  _db: null,
  open() {
    if (this._db) return Promise.resolve(this._db);
    return new Promise((res, rej) => {
      const r = indexedDB.open('recetas-db', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('recipes', { keyPath: 'id' });
      r.onsuccess = () => { this._db = r.result; res(this._db); };
      r.onerror = () => rej(r.error);
    });
  },
  async tx(mode, fn) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const t = db.transaction('recipes', mode);
      const req = fn(t.objectStore('recipes'));
      t.oncomplete = () => res(req && req.result);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  },
  all() { return this.tx('readonly', s => s.getAll()); },
  get(id) { return this.tx('readonly', s => s.get(id)); },
  put(r) { return this.tx('readwrite', s => s.put(r)); },
  del(id) { return this.tx('readwrite', s => s.delete(id)); },
};

/* ---------- Fotos: reducir tamaño para no llenar el móvil ---------- */
function resizeImage(file, max = 1280, quality = 0.8) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      res(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('No se pudo leer la imagen')); };
    img.src = url;
  });
}

/* ---------- Modelo ---------- */
const emptyRecipe = () => ({
  id: uid(), title: '', createdAt: today(), updatedAt: Date.now(), servings: 4,
  ingredients: [{ qty: null, unit: '', name: '' }], ingredientPhotos: [],
  steps: [''], stepPhotos: [],
  notes: '', resultPhotos: [],
});
const firstPhoto = r => (r.resultPhotos[0] || r.ingredientPhotos[0] || r.stepPhotos[0] || '');

/* ---------- Router ---------- */
window.addEventListener('hashchange', route);
async function route() {
  const [, page, id] = location.hash.split('/');
  window.scrollTo(0, 0);
  $app.onclick = $app.oninput = $app.onchange = null; // limpia manejadores de la vista anterior
  try {
    if (page === 'receta' && id) return await viewDetail(id);
    if (page === 'nueva') return viewForm(null);
    if (page === 'editar' && id) return viewForm(id);
    return await viewList();
  } catch (e) {
    console.error(e);
    $app.innerHTML = `<div class="page"><div class="empty"><div class="big">⚠️</div><p>Ha ocurrido un error al cargar los datos.</p><a class="btn primary" href="#/">Volver</a></div></div>`;
  }
}

/* ============================================================
   VISTA: LISTA
   ============================================================ */
let searchTerm = '';
async function viewList() {
  const recipes = (await DB.all()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '') || b.updatedAt - a.updatedAt);
  $app.innerHTML = `
    <header class="topbar">
      <h1>🍲 Recetas de Mamá</h1>
      <button class="icon-btn" id="menuBtn" aria-label="Copia de seguridad">⋮</button>
    </header>
    <main class="page">
      ${recipes.length ? `<input class="search" id="search" type="search" placeholder="Buscar receta o ingrediente…" value="${esc(searchTerm)}" autocomplete="off">` : ''}
      <div class="cards" id="cards"></div>
    </main>
    <a class="fab" href="#/nueva" aria-label="Añadir receta"><span>＋</span> Nueva receta</a>
    <dialog id="menuDlg"><div class="dlg">
      <h2>Copia de seguridad</h2>
      <p>Tus recetas se guardan solo en este móvil. Guarda una copia de vez en cuando (por ejemplo en Google Drive o enviándotela por WhatsApp).</p>
      <button class="btn primary" id="exportBtn">⬇ Guardar copia</button>
      <button class="btn" id="importBtn">⬆ Restaurar copia</button>
      <input type="file" id="importFile" accept="application/json,.json" hidden>
      <button class="btn" id="closeMenu">Cerrar</button>
    </div></dialog>`;

  const cards = document.getElementById('cards');
  const draw = () => {
    const q = searchTerm.trim().toLowerCase();
    const list = q ? recipes.filter(r => (r.title + ' ' + r.ingredients.map(i => i.name).join(' ')).toLowerCase().includes(q)) : recipes;
    if (!recipes.length) {
      cards.innerHTML = `<div class="empty"><div class="big">📖</div><h2>Aún no hay recetas</h2><p>Pulsa «Nueva receta» para guardar la primera.</p></div>`;
    } else if (!list.length) {
      cards.innerHTML = `<div class="empty"><div class="big">🔍</div><p>No hay recetas que coincidan.</p></div>`;
    } else {
      cards.innerHTML = list.map(r => {
        const p = firstPhoto(r);
        return `<a class="card-link" href="#/receta/${esc(r.id)}">
          <div class="thumb" ${p ? `style="background-image:url('${p}')"` : ''}>${p ? '' : '🍽️'}</div>
          <div class="card-body"><h2>${esc(r.title)}</h2>
            <div class="meta"><span>📅 ${esc(fmtDate(r.createdAt))}</span><span>👥 ${r.servings} ${r.servings === 1 ? 'persona' : 'personas'}</span></div>
          </div></a>`;
      }).join('');
    }
  };
  draw();

  const search = document.getElementById('search');
  if (search) search.addEventListener('input', e => { searchTerm = e.target.value; draw(); });

  const dlg = document.getElementById('menuDlg');
  document.getElementById('menuBtn').onclick = () => dlg.showModal();
  document.getElementById('closeMenu').onclick = () => dlg.close();
  document.getElementById('exportBtn').onclick = async () => { await exportBackup(); dlg.close(); };
  const file = document.getElementById('importFile');
  document.getElementById('importBtn').onclick = () => file.click();
  file.onchange = async () => {
    if (!file.files[0]) return;
    try { const n = await importBackup(file.files[0]); toast(`Restauradas ${n} recetas`); dlg.close(); route(); }
    catch (e) { toast(e.message || 'Archivo no válido'); }
  };
}

async function exportBackup() {
  const data = { app: 'recetas-de-mama', version: 1, exportedAt: new Date().toISOString(), recipes: await DB.all() };
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const name = `recetas-copia-${today()}.json`;
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Copia de recetas' }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('Copia guardada');
}
async function importBackup(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { throw new Error('El archivo no es una copia válida'); }
  if (!data || !Array.isArray(data.recipes)) throw new Error('El archivo no es una copia válida');
  let n = 0;
  for (const r of data.recipes) {
    if (!r || !r.id || !r.title) continue;
    await DB.put(sanitize(r)); n++;
  }
  return n;
}
function sanitize(r) {
  return {
    id: String(r.id), title: String(r.title), createdAt: r.createdAt || today(), updatedAt: r.updatedAt || Date.now(),
    servings: Math.max(1, parseInt(r.servings) || 1),
    ingredients: (r.ingredients || []).map(i => ({ qty: typeof i.qty === 'number' ? i.qty : null, unit: String(i.unit || ''), name: String(i.name || '') })),
    ingredientPhotos: Array.isArray(r.ingredientPhotos) ? r.ingredientPhotos : [],
    steps: (r.steps || []).map(String),
    stepPhotos: Array.isArray(r.stepPhotos) ? r.stepPhotos : [],
    notes: String(r.notes || ''),
    resultPhotos: Array.isArray(r.resultPhotos) ? r.resultPhotos : [],
  };
}

/* ============================================================
   VISTA: DETALLE (con calculadora de raciones)
   ============================================================ */
async function viewDetail(id) {
  const r = await DB.get(id);
  if (!r) { location.hash = '#/'; return; }
  let people = r.servings;
  const gallery = arr => arr.length ? `<div class="gallery">${arr.map(p => `<img src="${p}" alt="" loading="lazy">`).join('')}</div>` : '';

  $app.innerHTML = `
    <header class="topbar">
      <a class="icon-btn" href="#/" aria-label="Volver" style="text-decoration:none">←</a>
      <h1>${esc(r.title)}</h1>
      <a class="icon-btn" href="#/editar/${esc(r.id)}" aria-label="Editar" style="text-decoration:none">✎</a>
    </header>
    <main class="page">
      ${r.resultPhotos[0] ? `<img class="hero" src="${r.resultPhotos[0]}" alt="Resultado de ${esc(r.title)}">` : ''}
      <h2 class="detail-title">${esc(r.title)}</h2>
      <div class="meta"><span>📅 Guardada el ${esc(fmtDate(r.createdAt))}</span><span>👥 Original para ${r.servings}</span></div>

      <section class="section">
        <h2><span class="num">1</span> Ingredientes</h2>
        <div class="scaler">
          <div><strong>Para cuántas personas</strong><div class="meta" id="factorNote"></div></div>
          <div class="stepper">
            <button type="button" id="minus" aria-label="Menos personas">−</button>
            <output id="people" aria-live="polite">${people}</output>
            <button type="button" id="plus" aria-label="Más personas">+</button>
          </div>
          <button type="button" class="reset" id="reset" hidden>Volver a ${r.servings}</button>
        </div>
        <ul class="ing-list" id="ings"></ul>
        ${gallery(r.ingredientPhotos)}
      </section>

      <section class="section">
        <h2><span class="num">2</span> Proceso</h2>
        ${r.steps.length ? `<ol class="steps">${r.steps.map(s => `<li><p>${esc(s)}</p></li>`).join('')}</ol>` : '<p class="meta">Sin pasos.</p>'}
        ${gallery(r.stepPhotos)}
      </section>

      <section class="section">
        <h2><span class="num">3</span> Resultado</h2>
        ${r.notes ? `<p class="notes">${esc(r.notes)}</p>` : ''}
        ${gallery(r.resultPhotos)}
        ${!r.notes && !r.resultPhotos.length ? '<p class="meta">Aún sin notas ni fotos del resultado.</p>' : ''}
      </section>

      <div class="actions">
        <button class="btn block" id="printBtn">🖨 Imprimir</button>
        <button class="btn danger block" id="delBtn">🗑 Borrar</button>
      </div>
    </main>`;

  const ings = document.getElementById('ings');
  const draw = () => {
    const f = people / r.servings;
    document.getElementById('people').textContent = people;
    document.getElementById('reset').hidden = people === r.servings;
    document.getElementById('factorNote').textContent = f === 1 ? 'Cantidades originales' : `Cantidades × ${fmtNumber(f, true)}`;
    ings.innerHTML = r.ingredients.length
      ? r.ingredients.map(i => { const x = formatIngredient(i, f); return `<li><span class="q">${esc(x.q)}</span><span>${esc(x.text)}</span></li>`; }).join('')
      : '<li class="meta">Sin ingredientes.</li>';
  };
  draw();
  document.getElementById('plus').onclick = () => { people = Math.min(people + 1, 999); draw(); };
  document.getElementById('minus').onclick = () => { people = Math.max(people - 1, 1); draw(); };
  document.getElementById('reset').onclick = () => { people = r.servings; draw(); };
  document.getElementById('printBtn').onclick = () => window.print();
  document.getElementById('delBtn').onclick = async () => {
    if (confirm(`¿Seguro que quieres borrar «${r.title}»? No se puede deshacer.`)) {
      await DB.del(r.id); toast('Receta borrada'); location.hash = '#/';
    }
  };
}

/* ============================================================
   VISTA: FORMULARIO (nueva / editar)
   ============================================================ */
const PHOTO_SECTIONS = { ingredientPhotos: 'ingredientes', stepPhotos: 'proceso', resultPhotos: 'resultado' };
const UNITS = ['g', 'kg', 'ml', 'l', 'cucharada', 'cucharadita', 'taza', 'vaso', 'unidad', 'diente', 'pizca', 'lata', 'rama', 'hoja', 'loncha'];

async function viewForm(id) {
  let r;
  if (id) { r = await DB.get(id); if (!r) { location.hash = '#/'; return; } r = structuredClone(r); }
  else r = emptyRecipe();
  if (!r.ingredients.length) r.ingredients.push({ qty: null, unit: '', name: '' });
  if (!r.steps.length) r.steps.push('');
  // Texto de cantidad en edición (permite escribir "1/2" sin que se reformatee)
  r.ingredients.forEach(i => { i._q = qtyToInput(i.qty); });
  let dirty = false;

  const render = (focusSel) => {
    $app.innerHTML = `
      <header class="topbar">
        <button class="icon-btn" id="back" aria-label="Cancelar">←</button>
        <h1>${id ? 'Editar receta' : 'Nueva receta'}</h1>
      </header>
      <form class="page" id="form" autocomplete="off" novalidate>
        <section class="section" style="margin-top:0">
          <label class="field"><span>Nombre de la receta *</span>
            <input class="input" data-f="title" value="${esc(r.title)}" placeholder="Ej. Lentejas de mamá" maxlength="120" required></label>
          <div class="row2">
            <label class="field"><span>Fecha de guardado</span>
              <input class="input" type="date" data-f="createdAt" value="${esc(r.createdAt)}"></label>
            <label class="field"><span>Para cuántas personas</span>
              <input class="input" type="number" inputmode="numeric" min="1" max="999" data-f="servings" value="${r.servings}"></label>
          </div>
        </section>

        <section class="section">
          <h2><span class="num">1</span> Ingredientes</h2>
          <p class="hint">Cantidad, unidad y nombre. Si no lleva cantidad (p. ej. «sal al gusto») deja la cantidad vacía. Puedes escribir fracciones como 1/2.</p>
          <datalist id="units">${UNITS.map(u => `<option value="${u}">`).join('')}</datalist>
          <div id="ingRows">${r.ingredients.map((i, n) => `
            <div class="ing-row">
              <input class="input" inputmode="decimal" placeholder="Cant." aria-label="Cantidad" data-ing="${n}" data-k="_q" value="${esc(i._q)}">
              <input class="input" list="units" placeholder="Unidad" aria-label="Unidad" data-ing="${n}" data-k="unit" value="${esc(i.unit)}">
              <input class="input" placeholder="Ingrediente" aria-label="Ingrediente" data-ing="${n}" data-k="name" value="${esc(i.name)}">
              <button type="button" class="x-btn" data-act="del-ing" data-i="${n}" aria-label="Quitar ingrediente">✕</button>
            </div>`).join('')}</div>
          <button type="button" class="btn small" data-act="add-ing">＋ Añadir ingrediente</button>
          ${photoBlock('ingredientPhotos', 'Fotos de los ingredientes')}
        </section>

        <section class="section">
          <h2><span class="num">2</span> Proceso</h2>
          <div id="stepRows">${r.steps.map((s, n) => `
            <div class="step-row">
              <div class="n">${n + 1}</div>
              <textarea class="input" rows="2" placeholder="Describe este paso…" aria-label="Paso ${n + 1}" data-step="${n}">${esc(s)}</textarea>
              <button type="button" class="x-btn" data-act="del-step" data-i="${n}" aria-label="Quitar paso">✕</button>
            </div>`).join('')}</div>
          <button type="button" class="btn small" data-act="add-step">＋ Añadir paso</button>
          ${photoBlock('stepPhotos', 'Fotos del proceso')}
        </section>

        <section class="section">
          <h2><span class="num">3</span> Resultado</h2>
          <label class="field"><span>Notas, trucos o consejos</span>
            <textarea class="input" rows="3" data-f="notes" placeholder="Cómo debe quedar, tiempo de horno, consejos de mamá…">${esc(r.notes)}</textarea></label>
          ${photoBlock('resultPhotos', 'Fotos del resultado final')}
        </section>
        <div style="height:70px"></div>
      </form>
      <div class="savebar">
        <button type="button" class="btn block" id="cancel">Cancelar</button>
        <button type="button" class="btn primary block" id="save">💾 Guardar</button>
      </div>`;
    if (focusSel) { const el = document.querySelector(focusSel); if (el) el.focus(); }
  };

  function photoBlock(key, label) {
    return `<div style="margin-top:14px"><strong>${label}</strong>
      <div class="photo-edit">${r[key].map((p, n) => `<div class="ph"><img src="${p}" alt=""><button type="button" data-act="rm-photo" data-k="${key}" data-i="${n}" aria-label="Quitar foto">✕</button></div>`).join('')}</div>
      <div style="margin-top:10px"><label class="btn small" style="cursor:pointer">📷 Añadir foto
        <input type="file" accept="image/*" multiple hidden data-photos="${key}"></label></div></div>`;
  }

  render();

  const leave = () => {
    if (dirty && !confirm('¿Salir sin guardar los cambios?')) return;
    if (history.length > 1) history.back(); else location.hash = '#/';
  };

  $app.onclick = async e => {
    const b = e.target.closest('[data-act], #back, #cancel, #save');
    if (!b) return;
    const act = b.dataset.act, i = +b.dataset.i;
    if (b.id === 'back' || b.id === 'cancel') return leave();
    if (b.id === 'save') return save();
    dirty = true;
    if (act === 'add-ing') { r.ingredients.push({ qty: null, unit: '', name: '', _q: '' }); render(`[data-ing="${r.ingredients.length - 1}"][data-k="_q"]`); }
    else if (act === 'del-ing') { r.ingredients.splice(i, 1); if (!r.ingredients.length) r.ingredients.push({ qty: null, unit: '', name: '', _q: '' }); render(); }
    else if (act === 'add-step') { r.steps.push(''); render(`[data-step="${r.steps.length - 1}"]`); }
    else if (act === 'del-step') { r.steps.splice(i, 1); if (!r.steps.length) r.steps.push(''); render(); }
    else if (act === 'rm-photo') { r[b.dataset.k].splice(i, 1); render(); }
  };

  $app.oninput = e => {
    const t = e.target; dirty = true;
    if (t.dataset.f) r[t.dataset.f] = t.dataset.f === 'servings' ? t.value : t.value;
    else if (t.dataset.ing !== undefined) r.ingredients[+t.dataset.ing][t.dataset.k] = t.value;
    else if (t.dataset.step !== undefined) r.steps[+t.dataset.step] = t.value;
  };

  $app.onchange = async e => {
    const t = e.target;
    if (!t.dataset.photos) return;
    const key = t.dataset.photos, files = [...t.files];
    if (!files.length) return;
    toast('Procesando fotos…');
    let added = 0;
    for (const f of files) {
      try { r[key].push(await resizeImage(f)); added++; } catch { toast('No se pudo leer una de las fotos'); }
    }
    if (added) { dirty = true; render(); toast(`${added} foto${added > 1 ? 's' : ''} añadida${added > 1 ? 's' : ''}`); }
  };

  async function save() {
    const title = r.title.trim();
    if (!title) { toast('Escribe el nombre de la receta'); document.querySelector('[data-f="title"]').focus(); return; }
    const servings = parseInt(r.servings);
    if (!servings || servings < 1) { toast('Indica para cuántas personas (mínimo 1)'); document.querySelector('[data-f="servings"]').focus(); return; }
    const bad = r.ingredients.findIndex(i => i._q.trim() && parseQty(i._q) == null);
    if (bad >= 0) { toast('Cantidad no válida. Usa por ejemplo 2, 1,5 o 1/2'); document.querySelector(`[data-ing="${bad}"][data-k="_q"]`).focus(); return; }
    const out = {
      id: r.id, title, createdAt: r.createdAt || today(), updatedAt: Date.now(), servings,
      ingredients: r.ingredients.filter(i => i.name.trim() || i._q.trim()).map(i => ({ qty: parseQty(i._q), unit: i.unit.trim(), name: i.name.trim() })),
      ingredientPhotos: r.ingredientPhotos,
      steps: r.steps.map(s => s.trim()).filter(Boolean),
      stepPhotos: r.stepPhotos, notes: r.notes.trim(), resultPhotos: r.resultPhotos,
    };
    try {
      await DB.put(out); dirty = false; toast('Receta guardada ✓');
      location.replace(`#/receta/${out.id}`);
    } catch (e) {
      console.error(e);
      toast('No se pudo guardar (¿poco espacio? prueba con menos fotos)');
    }
  }
}

/* ---------- Visor de fotos ---------- */
const lb = document.getElementById('lightbox');
document.addEventListener('click', e => {
  const img = e.target.closest('.gallery img, .hero');
  if (img) { lb.querySelector('img').src = img.src; lb.hidden = false; }
  else if (e.target.closest('#lightbox')) lb.hidden = true;
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') lb.hidden = true; });

/* ---------- Arranque ---------- */
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
route();
