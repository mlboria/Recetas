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
const fmtStamp = ms => ms ? new Date(ms).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const fmtMin = m => !m ? '' : m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}` : `${m} min`;
const DAY = 86400000;
const LS = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } },
};
let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ---------- Cantidades: leer, escalar y mostrar ---------- */
function parseQty(text) {
  const s = String(text ?? '').trim().replace(',', '.');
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
  if (factor !== 1) { // al recalcular, se pasa a la unidad más cómoda; la receta original se muestra tal cual
    if (u === 'g' && n >= 1000) { n /= 1000; unit = 'kg'; }
    else if (u === 'ml' && n >= 1000) { n /= 1000; unit = 'l'; }
    else if (u === 'kg' && n < 1) { n *= 1000; unit = 'g'; }
    else if (u === 'l' && n < 1) { n *= 1000; unit = 'ml'; }
  }
  return { q: `${fmtNumber(n, FRACTIONAL_UNITS.test(unit))} ${unit}`.trim(), text: ing.name };
}
const qtyToInput = q => q == null ? '' : String(Math.round(q * 1000) / 1000).replace('.', ',');

/* ---------- Modelo de datos ---------- */
const CATS = ['Entrantes', 'Primeros', 'Carnes', 'Pescados', 'Arroces y pastas', 'Verduras', 'Guisos y sopas', 'Postres', 'Otros'];
const DIFFS = ['Fácil', 'Media', 'Difícil'];
const UNITS = ['g', 'kg', 'ml', 'l', 'cucharada', 'cucharadita', 'taza', 'vaso', 'unidad', 'diente', 'pizca', 'lata', 'rama', 'hoja', 'loncha'];
const TRASH_DAYS = 30;
const numOrNull = v => { const n = parseInt(v); return Number.isFinite(n) && n > 0 ? n : null; };

function sanitize(r) {
  return {
    id: String(r.id), title: String(r.title || ''), createdAt: r.createdAt || today(), updatedAt: Number(r.updatedAt) || Date.now(),
    servings: Math.max(1, parseInt(r.servings) || 1),
    category: CATS.includes(r.category) ? r.category : '',
    favorite: !!r.favorite,
    author: String(r.author || ''),
    tags: Array.isArray(r.tags) ? r.tags.map(String) : [],
    prep: numOrNull(r.prep), cook: numOrNull(r.cook),
    difficulty: DIFFS.includes(r.difficulty) ? r.difficulty : '',
    ingredients: (r.ingredients || []).map(i => ({
      qty: typeof i.qty === 'number' ? i.qty : null, unit: String(i.unit || ''), name: String(i.name || ''),
      photo: typeof i.photo === 'string' ? i.photo : '',
    })),
    ingredientPhotos: Array.isArray(r.ingredientPhotos) ? r.ingredientPhotos : [],
    steps: (r.steps || []).map(String),
    stepPhotos: Array.isArray(r.stepPhotos) ? r.stepPhotos : [],
    notes: String(r.notes || ''),
    resultPhotos: Array.isArray(r.resultPhotos) ? r.resultPhotos : [],
    deletedAt: Number(r.deletedAt) || 0,
  };
}
const emptyRecipe = () => sanitize({
  id: uid(), title: '', createdAt: today(), updatedAt: Date.now(), servings: 4,
  ingredients: [{}], steps: [''],
});
const firstPhoto = r => r.resultPhotos[0] || r.ingredientPhotos[0] || r.stepPhotos[0] || (r.ingredients.find(i => i.photo) || {}).photo || '';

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
  async all() { return (await this.tx('readonly', s => s.getAll())).map(sanitize); },
  async get(id) { const r = await this.tx('readonly', s => s.get(id)); return r ? sanitize(r) : null; },
  put(r) { return this.tx('readwrite', s => s.put(r)); },
  del(id) { return this.tx('readwrite', s => s.delete(id)); },
};
async function purgeTrash() {
  try {
    for (const r of await DB.all()) if (r.deletedAt && Date.now() - r.deletedAt > TRASH_DAYS * DAY) await DB.del(r.id);
  } catch (e) { console.error(e); }
}

/* ---------- Fotos: reducir tamaño para no llenar el móvil ---------- */
const loadImg = src => new Promise((res, rej) => {
  const img = new Image();
  img.onload = () => res(img);
  img.onerror = () => rej(new Error('decode'));
  img.src = src;
});
// Intenta abrir la foto de varias maneras (los móviles guardan fotos enormes o en formatos distintos)
let heicLib = null;
function loadHeic() { // conversor de fotos HEIC (se descarga solo cuando hace falta)
  if (!heicLib) heicLib = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'vendor/heic2any.min.js';
    s.onload = () => (window.heic2any ? res(window.heic2any) : rej(new Error('heic')));
    s.onerror = () => { heicLib = null; rej(new Error('heic')); };
    document.head.appendChild(s);
  });
  return heicLib;
}
async function decodeImage(file) {
  try { return await decodeNative(file); }
  catch {
    toast('Convirtiendo la foto del móvil…');
    const conv = await loadHeic();
    let out = await Promise.race([
      conv({ blob: file, toType: 'image/jpeg', quality: 0.85 }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 45000)),
    ]);
    if (Array.isArray(out)) out = out[0];
    return await decodeNative(out);
  }
}
async function decodeNative(file) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file); } catch { /* sigue con el siguiente intento */ }
    try { return await createImageBitmap(file, { resizeWidth: 2000, resizeQuality: 'medium' }); } catch { /* idem */ }
  }
  const url = URL.createObjectURL(file);
  try { return await loadImg(url); }
  catch {
    const data = await new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result); fr.onerror = () => rej(new Error('read'));
      fr.readAsDataURL(file);
    });
    return await loadImg(data);
  } finally { setTimeout(() => URL.revokeObjectURL(url), 15000); }
}
async function resizeImage(file, max = 1280, quality = 0.8) {
  const src = await decodeImage(file);
  const k = Math.min(1, max / Math.max(src.width, src.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(src.width * k)); c.height = Math.max(1, Math.round(src.height * k));
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  if (src.close) src.close();
  return c.toDataURL('image/jpeg', quality);
}
const photoError = f => `No se pudo leer la foto (${(f && f.type) || 'formato desconocido'}). Prueba con otra o en formato JPG.`;

/* ---------- Copias de seguridad ---------- */
async function exportBackup() {
  const data = { app: 'recetas-de-mama', version: 2, exportedAt: new Date().toISOString(), recipes: await DB.all() };
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const name = `recetas-copia-${today()}.json`;
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Copia de recetas' }); LS.set('lastBackup', String(Date.now())); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  LS.set('lastBackup', String(Date.now()));
  toast('Copia guardada');
  return true;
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
function backupStatus(recipes) {
  if (!LS.get('firstUse')) LS.set('firstUse', String(Date.now()));
  const last = Number(LS.get('lastBackup')) || 0;
  const ref = last || Number(LS.get('firstUse')) || Date.now();
  const days = Math.floor((Date.now() - ref) / DAY);
  const changed = recipes.some(r => r.updatedAt > ref);
  const snoozed = Date.now() < (Number(LS.get('remindSnooze')) || 0);
  return { show: recipes.length > 0 && changed && days >= 14 && !snoozed, never: !last, days };
}

/* ---------- Router ---------- */
let currentHash = location.hash, guard = null, ignoreHash = false, cookOn = false, wake = null;
window.addEventListener('hashchange', () => {
  if (ignoreHash) { ignoreHash = false; currentHash = location.hash; return; }
  if (guard && guard() && !confirm('Tienes cambios sin guardar. ¿Salir y perderlos?')) {
    ignoreHash = true; location.hash = currentHash; return;
  }
  currentHash = location.hash; route();
});
async function setWake(on) {
  try {
    if (on && 'wakeLock' in navigator) wake = await navigator.wakeLock.request('screen');
    else if (wake) { await wake.release(); wake = null; }
  } catch { /* no disponible */ }
}
document.addEventListener('visibilitychange', () => { if (cookOn && document.visibilityState === 'visible') setWake(true); });

async function route() {
  const [, page, id] = location.hash.split('/');
  window.scrollTo(0, 0);
  guard = null; window.onbeforeunload = null;
  $app.onclick = $app.oninput = $app.onchange = null;
  if (cookOn) { cookOn = false; setWake(false); }
  try {
    if (page === 'receta' && id) return await viewDetail(id);
    if (page === 'nueva') return await viewForm(null);
    if (page === 'editar' && id) return await viewForm(id);
    if (page === 'papelera') return await viewTrash();
    return await viewList();
  } catch (e) {
    console.error(e);
    $app.innerHTML = `<div class="page"><div class="empty"><div class="big">⚠️</div><p>Ha ocurrido un error al cargar los datos.</p><a class="btn primary" href="#/">Volver</a></div></div>`;
  }
}

/* ============================================================
   VISTA: LISTA
   ============================================================ */
let searchTerm = '', catFilter = '', favOnly = false, sortBy = LS.get('sort') || 'recientes';
const SORTERS = {
  recientes: (a, b) => (b.createdAt || '').localeCompare(a.createdAt || '') || b.updatedAt - a.updatedAt,
  modificadas: (a, b) => b.updatedAt - a.updatedAt,
  nombre: (a, b) => a.title.localeCompare(b.title, 'es', { sensitivity: 'base' }),
};

async function viewList() {
  const all = await DB.all();
  const recipes = all.filter(r => !r.deletedAt);
  const trashCount = all.length - recipes.length;
  if (!SORTERS[sortBy]) sortBy = 'recientes';
  if (catFilter && !recipes.some(r => r.category === catFilter)) catFilter = '';
  const bk = backupStatus(recipes);

  $app.innerHTML = `
    <header class="topbar">
      <h1>🍲 Recetas de Mamá</h1>
      <button class="icon-btn" id="menuBtn" aria-label="Menú">⋮</button>
    </header>
    <main class="page">
      ${bk.show ? `<div class="banner" id="banner">
        <span>💾 ${bk.never ? 'Aún no has hecho ninguna copia de seguridad.' : `Hace ${bk.days} días que no haces copia de seguridad.`} Si pierdes el móvil, perderías las recetas.</span>
        <div><button class="btn small primary" id="bnNow">Hacer copia</button> <button class="btn small" id="bnLater">Más tarde</button></div></div>` : ''}
      ${recipes.length ? `
        <input class="search" id="search" type="search" placeholder="Buscar por nombre, ingrediente, etiqueta…" value="${esc(searchTerm)}" autocomplete="off">
        <div class="tools">
          <div class="chips" id="chips"></div>
          <label class="sort"><span>Ordenar:</span>
            <select id="sort">
              <option value="recientes">Más recientes</option>
              <option value="modificadas">Última modificación</option>
              <option value="nombre">Nombre (A-Z)</option>
            </select></label>
        </div>
        <p class="meta" id="count" style="margin:4px 2px 10px"></p>` : ''}
      <div class="cards" id="cards"></div>
    </main>
    <a class="fab" href="#/nueva" aria-label="Añadir receta"><span>＋</span> Nueva receta</a>

    <dialog id="menuDlg"><div class="dlg">
      <h2>Menú de la app</h2>
      <a class="btn" href="#/papelera" id="trashLink">🗑 Papelera${trashCount ? ` (${trashCount})` : ''}</a>
      <button class="btn" id="helpBtn">❓ Cómo funciona</button>
      <hr style="border:0;border-top:1px solid var(--line);width:100%;margin:2px 0">
      <p>Tus recetas se guardan solo en este móvil. Guarda una copia de vez en cuando (en OneDrive, Telegram, correo…).</p>
      <button class="btn primary" id="exportBtn">⬇ Guardar copia</button>
      <button class="btn" id="importBtn">⬆ Restaurar copia</button>
      <input type="file" id="importFile" accept="application/json,.json" hidden>
      <button class="btn" id="closeMenu">Cerrar</button>
    </div></dialog>

    <dialog id="helpDlg"><div class="dlg">
      <h2>👋 Bienvenida</h2>
      <p><strong>＋ Nueva receta</strong>: guarda ingredientes, pasos y fotos.</p>
      <p><strong>Dentro de una receta</strong>: ✎ para corregirla, 🧮 para calcular otras raciones sin tocar la original y 👨‍🍳 para cocinar con la pantalla encendida.</p>
      <p><strong>⭐ Favoritas, categorías y etiquetas</strong> te ayudan a encontrar rápido cada receta.</p>
      <p><strong>Copias de seguridad</strong>: menú ⋮ → Guardar copia. Hazla de vez en cuando; las recetas solo viven en este móvil.</p>
      <button class="btn primary" id="closeHelp">Entendido</button>
    </div></dialog>`;

  const cards = document.getElementById('cards');
  const chips = document.getElementById('chips');
  const draw = () => {
    const q = searchTerm.trim().toLowerCase().replace(/^#/, '');
    let list = recipes.filter(r => (!catFilter || r.category === catFilter) && (!favOnly || r.favorite) &&
      (!q || [r.title, r.author, r.category, r.tags.join(' '), r.ingredients.map(i => i.name).join(' ')].join(' ').toLowerCase().includes(q)));
    list.sort(SORTERS[sortBy]);
    if (chips) {
      const cats = CATS.filter(c => recipes.some(r => r.category === c));
      chips.innerHTML = `<button class="chip ${!catFilter && !favOnly ? 'on' : ''}" data-chip="all">Todas</button>
        <button class="chip ${favOnly ? 'on' : ''}" data-chip="fav">★ Favoritas</button>
        ${cats.map(c => `<button class="chip ${catFilter === c ? 'on' : ''}" data-chip="${esc(c)}">${esc(c)}</button>`).join('')}`;
      document.getElementById('count').textContent = `${list.length} ${list.length === 1 ? 'receta' : 'recetas'}${list.length !== recipes.length ? ` de ${recipes.length}` : ''}`;
    }
    if (!recipes.length) {
      cards.innerHTML = `<div class="empty"><div class="big">📖</div><h2>Aún no hay recetas</h2><p>Pulsa «Nueva receta» para guardar la primera.</p></div>`;
    } else if (!list.length) {
      cards.innerHTML = `<div class="empty"><div class="big">🔍</div><p>No hay recetas que coincidan.</p></div>`;
    } else {
      cards.innerHTML = list.map(r => {
        const p = firstPhoto(r), t = (r.prep || 0) + (r.cook || 0);
        return `<a class="card-link" href="#/receta/${esc(r.id)}">
          <div class="thumb" ${p ? `style="background-image:url('${p}')"` : ''}>${p ? '' : '🍽️'}</div>
          <div class="card-body"><h2>${r.favorite ? '<span class="star">★</span> ' : ''}${esc(r.title)}</h2>
            <div class="meta">${r.category ? `<span class="pill">${esc(r.category)}</span>` : ''}<span>👥 ${r.servings}</span>${t ? `<span>⏱ ${esc(fmtMin(t))}</span>` : ''}</div>
            <div class="meta"><span>📅 ${esc(fmtDate(r.createdAt))}</span><span>✎ ${esc(fmtStamp(r.updatedAt))}</span></div>
          </div></a>`;
      }).join('');
    }
  };
  draw();

  const search = document.getElementById('search');
  if (search) {
    search.addEventListener('input', e => { searchTerm = e.target.value; draw(); });
    const sel = document.getElementById('sort'); sel.value = sortBy;
    sel.onchange = () => { sortBy = sel.value; LS.set('sort', sortBy); draw(); };
    chips.onclick = e => {
      const b = e.target.closest('[data-chip]'); if (!b) return;
      const k = b.dataset.chip;
      if (k === 'all') { catFilter = ''; favOnly = false; }
      else if (k === 'fav') favOnly = !favOnly;
      else catFilter = catFilter === k ? '' : k;
      draw();
    };
  }

  const bn = document.getElementById('banner');
  if (bn) {
    document.getElementById('bnNow').onclick = async () => { if (await exportBackup()) bn.remove(); };
    document.getElementById('bnLater').onclick = () => { LS.set('remindSnooze', String(Date.now() + 7 * DAY)); bn.remove(); };
  }

  const dlg = document.getElementById('menuDlg'), help = document.getElementById('helpDlg');
  document.getElementById('menuBtn').onclick = () => dlg.showModal();
  document.getElementById('closeMenu').onclick = () => dlg.close();
  document.getElementById('trashLink').onclick = () => dlg.close();
  document.getElementById('helpBtn').onclick = () => { dlg.close(); help.showModal(); };
  document.getElementById('closeHelp').onclick = () => help.close();
  help.addEventListener('close', () => LS.set('welcomed', '1'));
  document.getElementById('exportBtn').onclick = async () => { await exportBackup(); dlg.close(); route(); };
  const file = document.getElementById('importFile');
  document.getElementById('importBtn').onclick = () => file.click();
  file.onchange = async () => {
    if (!file.files[0]) return;
    try { const n = await importBackup(file.files[0]); toast(`Restauradas ${n} recetas`); dlg.close(); route(); }
    catch (e) { toast(e.message || 'Archivo no válido'); }
  };
  if (!LS.get('welcomed')) help.showModal();
}

/* ============================================================
   VISTA: PAPELERA
   ============================================================ */
async function viewTrash() {
  const list = (await DB.all()).filter(r => r.deletedAt).sort((a, b) => b.deletedAt - a.deletedAt);
  $app.innerHTML = `
    <header class="topbar">
      <a class="icon-btn" href="#/" aria-label="Volver" style="text-decoration:none">←</a>
      <h1>Papelera</h1>
    </header>
    <main class="page">
      <p class="meta" style="margin:0 2px 12px">Las recetas borradas se guardan aquí ${TRASH_DAYS} días y después se eliminan para siempre.</p>
      ${list.length ? list.map(r => {
        const left = Math.max(0, TRASH_DAYS - Math.floor((Date.now() - r.deletedAt) / DAY));
        return `<div class="section" style="margin-top:10px">
          <h2 style="font-size:1.05rem">${esc(r.title)}</h2>
          <p class="meta" style="margin:2px 0 10px">Borrada el ${esc(fmtStamp(r.deletedAt))} · se eliminará en ${left} ${left === 1 ? 'día' : 'días'}</p>
          <div class="actions" style="margin:0">
            <button class="btn small block" data-act="restore" data-id="${esc(r.id)}">↩ Recuperar</button>
            <button class="btn small danger block" data-act="purge" data-id="${esc(r.id)}">Eliminar ya</button>
          </div></div>`;
      }).join('') + `<div class="actions"><button class="btn danger block" data-act="empty">Vaciar papelera</button></div>`
      : `<div class="empty"><div class="big">🗑️</div><p>La papelera está vacía.</p></div>`}
    </main>`;
  $app.onclick = async e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act, id = b.dataset.id;
    if (act === 'restore') { const r = await DB.get(id); r.deletedAt = 0; await DB.put(r); toast('Receta recuperada'); }
    else if (act === 'purge') { if (!confirm('¿Eliminar esta receta para siempre?')) return; await DB.del(id); }
    else if (act === 'empty') { if (!confirm('¿Vaciar la papelera? Se eliminarán para siempre.')) return; for (const r of list) await DB.del(r.id); }
    route();
  };
}

/* ============================================================
   VISTA: DETALLE
   ============================================================ */
const checks = {}; // marcas de «hecho» mientras cocinas (no se guardan)

function recipeText(r, people) {
  const f = people / r.servings;
  const out = [`*${r.title}*`];
  if (r.author) out.push(r.author);
  out.push(`Para ${people} ${people === 1 ? 'persona' : 'personas'}`, '', '*Ingredientes*');
  r.ingredients.forEach(i => { const x = formatIngredient(i, f); out.push(`- ${x.q ? x.q + ' ' : ''}${x.text}`.trim()); });
  if (r.steps.length) { out.push('', '*Preparación*'); r.steps.forEach((s, n) => out.push(`${n + 1}. ${s}`)); }
  if (r.notes) out.push('', r.notes);
  return out.join('\n');
}

async function viewDetail(id) {
  const r = await DB.get(id);
  if (!r || r.deletedAt) { location.hash = '#/'; return; }
  let people = r.servings;
  const ck = checks[id] || (checks[id] = { ing: new Set(), step: new Set() });
  const gallery = arr => arr.length ? `<div class="gallery">${arr.map(p => `<img src="${p}" alt="" loading="lazy">`).join('')}</div>` : '';
  const total = (r.prep || 0) + (r.cook || 0);

  $app.innerHTML = `
    <header class="topbar">
      <a class="icon-btn" href="#/" aria-label="Volver" style="text-decoration:none">←</a>
      <h1>${esc(r.title)}</h1>
      <button class="icon-btn" id="favBtn" aria-label="Favorita" aria-pressed="${r.favorite}">${r.favorite ? '★' : '☆'}</button>
      <a class="icon-btn" href="#/editar/${esc(r.id)}" aria-label="Editar" style="text-decoration:none">✎</a>
    </header>
    <main class="page" id="detailPage">
      ${r.resultPhotos[0] ? `<img class="hero" src="${r.resultPhotos[0]}" alt="Resultado de ${esc(r.title)}">` : ''}
      <h2 class="detail-title">${esc(r.title)}</h2>
      <div class="meta" style="margin-bottom:6px">
        ${r.category ? `<span class="pill">${esc(r.category)}</span>` : ''}
        ${r.difficulty ? `<span class="pill">Dificultad: ${esc(r.difficulty)}</span>` : ''}
        ${r.prep ? `<span>🔪 Preparación ${esc(fmtMin(r.prep))}</span>` : ''}
        ${r.cook ? `<span>🔥 Cocción ${esc(fmtMin(r.cook))}</span>` : ''}
        ${r.prep && r.cook ? `<span>⏱ Total ${esc(fmtMin(total))}</span>` : ''}
      </div>
      ${r.author ? `<p class="author">👩‍🍳 ${esc(r.author)}</p>` : ''}
      ${r.tags.length ? `<div class="meta" style="margin-bottom:6px">${r.tags.map(t => `<a class="tag" href="#/" data-tag="${esc(t)}">#${esc(t)}</a>`).join('')}</div>` : ''}
      <div class="meta"><span>📅 Guardada el ${esc(fmtDate(r.createdAt))}</span><span>✎ Última modificación: ${esc(fmtStamp(r.updatedAt))}</span></div>
      <div class="toolbar">
        <button type="button" class="btn small" id="cookBtn">👨‍🍳 Modo cocina</button>
        <button type="button" class="btn small" id="shareBtn">📤 Compartir</button>
      </div>

      <section class="section">
        <h2><span class="num">1</span> Ingredientes</h2>
        <p class="meta" style="margin:0 0 8px">Cantidades de la receta original, para ${r.servings} ${r.servings === 1 ? 'persona' : 'personas'}. Toca un ingrediente para marcarlo como listo.</p>
        <button type="button" class="btn small" id="calcToggle">🧮 Calcular para otro número de personas</button>
        <div class="scaler" id="scaler" hidden style="margin-top:12px">
          <div><strong>Calculadora</strong><div class="meta" id="factorNote"></div>
            <div class="meta">Solo cambia lo que ves, no modifica la receta.</div></div>
          <div class="stepper">
            <button type="button" id="minus" aria-label="Menos personas">−</button>
            <output id="people" aria-live="polite">${people}</output>
            <button type="button" id="plus" aria-label="Más personas">+</button>
          </div>
          <button type="button" class="reset" id="reset" hidden>Volver a ${r.servings}</button>
        </div>
        <ul class="ing-list" id="ings" style="margin-top:8px"></ul>
        ${gallery(r.ingredientPhotos)}
      </section>

      <section class="section">
        <h2><span class="num">2</span> Proceso</h2>
        ${r.steps.length ? `<ol class="steps" id="steps">${r.steps.map((s, n) => `<li data-i="${n}" class="${ck.step.has(n) ? 'done' : ''}"><p>${esc(s)}</p></li>`).join('')}</ol>` : '<p class="meta">Sin pasos.</p>'}
        ${gallery(r.stepPhotos)}
      </section>

      <section class="section">
        <h2><span class="num">3</span> Resultado</h2>
        ${r.notes ? `<p class="notes">${esc(r.notes)}</p>` : ''}
        ${gallery(r.resultPhotos)}
        ${!r.notes && !r.resultPhotos.length ? '<p class="meta">Aún sin notas ni fotos del resultado.</p>' : ''}
      </section>

      <div class="actions"><a class="btn primary block" href="#/editar/${esc(r.id)}">✎ Editar receta</a></div>
      <div class="actions" style="margin-top:10px">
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
      ? r.ingredients.map((i, n) => {
        const x = formatIngredient(i, f);
        return `<li data-i="${n}" class="${ck.ing.has(n) ? 'done' : ''}"><span class="chk" aria-hidden="true"></span><span class="q">${esc(x.q)}</span><span class="t">${esc(x.text)}</span>${i.photo ? `<img class="ing-thumb" src="${i.photo}" alt="">` : ''}</li>`;
      }).join('')
      : '<li class="meta">Sin ingredientes.</li>';
  };
  draw();

  const scaler = document.getElementById('scaler'), toggle = document.getElementById('calcToggle');
  toggle.onclick = () => {
    scaler.hidden = !scaler.hidden;
    if (scaler.hidden) { people = r.servings; draw(); }
    toggle.textContent = scaler.hidden ? '🧮 Calcular para otro número de personas' : '✕ Cerrar calculadora';
  };
  document.getElementById('plus').onclick = () => { people = Math.min(people + 1, 999); draw(); };
  document.getElementById('minus').onclick = () => { people = Math.max(people - 1, 1); draw(); };
  document.getElementById('reset').onclick = () => { people = r.servings; draw(); };

  const page = document.getElementById('detailPage'), cookBtn = document.getElementById('cookBtn');
  cookBtn.onclick = () => {
    cookOn = !cookOn;
    page.classList.toggle('cook', cookOn);
    cookBtn.textContent = cookOn ? '✕ Salir del modo cocina' : '👨‍🍳 Modo cocina';
    setWake(cookOn);
    if (cookOn) toast('wakeLock' in navigator ? 'Modo cocina: la pantalla no se apagará' : 'Modo cocina (este navegador no puede mantener la pantalla encendida)');
  };

  document.getElementById('shareBtn').onclick = async () => {
    const text = recipeText(r, people);
    if (navigator.share) { try { await navigator.share({ title: r.title, text }); } catch { /* cancelado */ } }
    else window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
  };

  const favBtn = document.getElementById('favBtn');
  favBtn.onclick = async () => {
    r.favorite = !r.favorite;
    await DB.put(r);
    favBtn.textContent = r.favorite ? '★' : '☆';
    favBtn.setAttribute('aria-pressed', r.favorite);
    toast(r.favorite ? 'Añadida a favoritas' : 'Quitada de favoritas');
  };

  $app.onclick = e => {
    const tag = e.target.closest('[data-tag]');
    if (tag) { searchTerm = tag.dataset.tag; catFilter = ''; favOnly = false; return; }
    if (e.target.closest('img')) return;
    const flip = (set, li) => { const n = +li.dataset.i; set.has(n) ? set.delete(n) : set.add(n); li.classList.toggle('done'); };
    const li = e.target.closest('#ings li[data-i]'); if (li) return flip(ck.ing, li);
    const st = e.target.closest('#steps li'); if (st) return flip(ck.step, st);
  };

  document.getElementById('printBtn').onclick = () => window.print();
  document.getElementById('delBtn').onclick = async () => {
    if (!confirm(`¿Mover «${r.title}» a la papelera? Podrás recuperarla durante ${TRASH_DAYS} días.`)) return;
    r.deletedAt = Date.now(); await DB.put(r); toast('Receta movida a la papelera'); location.hash = '#/';
  };
}

/* ============================================================
   VISTA: FORMULARIO (nueva / editar)
   ============================================================ */
async function viewForm(id) {
  let r;
  if (id) { r = await DB.get(id); if (!r) { location.hash = '#/'; return; } }
  else r = emptyRecipe();
  if (!r.ingredients.length) r.ingredients.push({ qty: null, unit: '', name: '', photo: '' });
  if (!r.steps.length) r.steps.push('');
  r.ingredients.forEach(i => { i._q = qtyToInput(i.qty); });
  r.tagsText = r.tags.join(', ');
  let dirty = false;
  guard = () => dirty;
  window.onbeforeunload = e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };

  const blankIng = () => ({ qty: null, unit: '', name: '', photo: '', _q: '' });
  const swap = (arr, i, j) => { if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; };

  function photoBlock(key, label) {
    return `<div style="margin-top:14px"><strong>${label}</strong>
      <div class="photo-edit">${r[key].map((p, n) => `<div class="ph"><img src="${p}" alt=""><button type="button" data-act="rm-photo" data-k="${key}" data-i="${n}" aria-label="Quitar foto">✕</button></div>`).join('')}</div>
      <div style="margin-top:10px"><label class="btn small" style="cursor:pointer">📷 Añadir foto
        <input type="file" accept="image/*" multiple hidden data-photos="${key}"></label></div></div>`;
  }

  const render = focusSel => {
    $app.innerHTML = `
      <header class="topbar">
        <button class="icon-btn" id="back" aria-label="Cancelar">←</button>
        <h1>${id ? 'Editar receta' : 'Nueva receta'}</h1>
      </header>
      <form class="page" id="form" autocomplete="off" novalidate>
        <section class="section" style="margin-top:0">
          <label class="field"><span>Nombre de la receta *</span>
            <input class="input" data-f="title" value="${esc(r.title)}" placeholder="Ej. Lentejas de mamá" maxlength="120" required></label>
          <label class="field"><span>Quién la hizo / de dónde viene</span>
            <input class="input" data-f="author" value="${esc(r.author)}" placeholder="Ej. Receta de la abuela Carmen" maxlength="120"></label>
          <div class="row2">
            <label class="field"><span>Categoría</span>
              <select class="input" data-f="category"><option value="">Sin categoría</option>${CATS.map(c => `<option ${r.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
            <label class="field"><span>Dificultad</span>
              <select class="input" data-f="difficulty"><option value="">—</option>${DIFFS.map(d => `<option ${r.difficulty === d ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
          </div>
          <div class="row2">
            <label class="field"><span>Preparación (min)</span>
              <input class="input" type="number" inputmode="numeric" min="0" max="9999" data-f="prep" value="${r.prep ?? ''}" placeholder="Ej. 20"></label>
            <label class="field"><span>Cocción (min)</span>
              <input class="input" type="number" inputmode="numeric" min="0" max="9999" data-f="cook" value="${r.cook ?? ''}" placeholder="Ej. 45"></label>
          </div>
          <div class="row2">
            <label class="field"><span>Fecha de guardado</span>
              <input class="input" type="date" data-f="createdAt" value="${esc(r.createdAt)}"></label>
            <label class="field"><span>Para cuántas personas</span>
              <input class="input" type="number" inputmode="numeric" min="1" max="999" data-f="servings" value="${esc(r.servings)}"></label>
          </div>
          <label class="field"><span>Etiquetas (separadas por comas)</span>
            <input class="input" data-f="tagsText" value="${esc(r.tagsText)}" placeholder="Ej. navidad, rápido, sin gluten"></label>
          <label class="check"><input type="checkbox" data-f="favorite" ${r.favorite ? 'checked' : ''}> ★ Marcar como favorita</label>
        </section>

        <section class="section">
          <h2><span class="num">1</span> Ingredientes</h2>
          <p class="hint">Cantidad, unidad y nombre. Si no lleva cantidad (p. ej. «sal al gusto») deja la cantidad vacía. Puedes escribir fracciones como 1/2.</p>
          <datalist id="units">${UNITS.map(u => `<option value="${u}">`).join('')}</datalist>
          <div id="ingRows">${r.ingredients.map((i, n) => `
            <div class="ing-card">
              <div class="ing-row">
                <input class="input" inputmode="decimal" placeholder="Cant." aria-label="Cantidad" data-ing="${n}" data-k="_q" value="${esc(i._q)}">
                <input class="input" list="units" placeholder="Unidad" aria-label="Unidad" data-ing="${n}" data-k="unit" value="${esc(i.unit)}">
                <input class="input" placeholder="Ingrediente" aria-label="Ingrediente" data-ing="${n}" data-k="name" value="${esc(i.name)}">
                <button type="button" class="x-btn" data-act="del-ing" data-i="${n}" aria-label="Quitar ingrediente">✕</button>
              </div>
              <div class="mini">
                <button type="button" class="chip-btn" data-act="up-ing" data-i="${n}" aria-label="Subir">↑</button>
                <button type="button" class="chip-btn" data-act="down-ing" data-i="${n}" aria-label="Bajar">↓</button>
                ${i.photo
                  ? `<span class="ph inline"><img src="${i.photo}" alt=""><button type="button" data-act="rm-ingphoto" data-i="${n}" aria-label="Quitar foto del ingrediente">✕</button></span>`
                  : `<label class="chip-btn">📷 Foto<input type="file" accept="image/*" hidden data-ingphoto="${n}"></label>`}
              </div>
            </div>`).join('')}</div>
          <button type="button" class="btn small" data-act="add-ing">＋ Añadir ingrediente</button>
          ${photoBlock('ingredientPhotos', 'Fotos de los ingredientes (en conjunto)')}
        </section>

        <section class="section">
          <h2><span class="num">2</span> Proceso</h2>
          <div id="stepRows">${r.steps.map((s, n) => `
            <div class="step-row">
              <div class="n">${n + 1}</div>
              <div>
                <textarea class="input" rows="2" placeholder="Describe este paso…" aria-label="Paso ${n + 1}" data-step="${n}">${esc(s)}</textarea>
                <div class="mini">
                  <button type="button" class="chip-btn" data-act="up-step" data-i="${n}" aria-label="Subir paso">↑ Subir</button>
                  <button type="button" class="chip-btn" data-act="down-step" data-i="${n}" aria-label="Bajar paso">↓ Bajar</button>
                  <button type="button" class="chip-btn del" data-act="del-step" data-i="${n}" aria-label="Quitar paso">✕ Quitar</button>
                </div>
              </div>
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
  render();

  const leave = () => {
    if (dirty && !confirm('¿Salir sin guardar los cambios?')) return;
    dirty = false;
    if (history.length > 1) history.back(); else location.hash = '#/';
  };

  $app.onclick = e => {
    const b = e.target.closest('[data-act], #back, #cancel, #save');
    if (!b) return;
    if (b.id === 'back' || b.id === 'cancel') return leave();
    if (b.id === 'save') return save();
    const act = b.dataset.act, i = +b.dataset.i;
    dirty = true;
    switch (act) {
      case 'add-ing': r.ingredients.push(blankIng()); return render(`[data-ing="${r.ingredients.length - 1}"][data-k="_q"]`);
      case 'del-ing': r.ingredients.splice(i, 1); if (!r.ingredients.length) r.ingredients.push(blankIng()); return render();
      case 'up-ing': swap(r.ingredients, i, i - 1); return render();
      case 'down-ing': swap(r.ingredients, i, i + 1); return render();
      case 'rm-ingphoto': r.ingredients[i].photo = ''; return render();
      case 'add-step': r.steps.push(''); return render(`[data-step="${r.steps.length - 1}"]`);
      case 'del-step': r.steps.splice(i, 1); if (!r.steps.length) r.steps.push(''); return render();
      case 'up-step': swap(r.steps, i, i - 1); return render();
      case 'down-step': swap(r.steps, i, i + 1); return render();
      case 'rm-photo': r[b.dataset.k].splice(i, 1); return render();
    }
  };

  $app.oninput = e => {
    const t = e.target; dirty = true;
    if (t.dataset.f) r[t.dataset.f] = t.type === 'checkbox' ? t.checked : t.value;
    else if (t.dataset.ing !== undefined) r.ingredients[+t.dataset.ing][t.dataset.k] = t.value;
    else if (t.dataset.step !== undefined) r.steps[+t.dataset.step] = t.value;
  };

  $app.onchange = async e => {
    const t = e.target;
    if (t.dataset.ingphoto !== undefined) {
      const f = t.files[0]; if (!f) return;
      try { r.ingredients[+t.dataset.ingphoto].photo = await resizeImage(f, 800); dirty = true; render(); }
      catch { toast(photoError(f)); }
      return;
    }
    if (!t.dataset.photos) return;
    const key = t.dataset.photos, files = [...t.files];
    if (!files.length) return;
    toast('Procesando fotos…');
    let added = 0;
    for (const f of files) {
      try { r[key].push(await resizeImage(f)); added++; } catch { toast(photoError(f)); }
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
    const tags = [...new Set(String(r.tagsText).split(/[,;]/).map(s => s.trim().replace(/^#/, '')).filter(Boolean))].slice(0, 12);
    const out = sanitize({
      ...r, title, servings, tags, createdAt: r.createdAt || today(), updatedAt: Date.now(), deletedAt: 0,
      author: r.author.trim(), notes: r.notes.trim(),
      ingredients: r.ingredients.filter(i => i.name.trim() || i._q.trim()).map(i => ({ qty: parseQty(i._q), unit: i.unit.trim(), name: i.name.trim(), photo: i.photo })),
      steps: r.steps.map(s => s.trim()).filter(Boolean),
    });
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
  const img = e.target.closest('.gallery img, .hero, .ing-thumb');
  if (img) { lb.querySelector('img').src = img.src; lb.hidden = false; }
  else if (e.target.closest('#lightbox')) lb.hidden = true;
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') lb.hidden = true; });

/* ---------- Arranque ---------- */
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
purgeTrash().finally(route);
