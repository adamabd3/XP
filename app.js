const XP = { set: 10, meal: 10, cardio: 10 };
const PER_LEVEL = 500;
const P = { workouts: 'workout', meals: 'meal', cardio: 'cardio' };
const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayOf = item => (/^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : dayKey(new Date(item.date)));
const shiftDay = (key, n) => { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d + n)); };
const niceDay = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }); };
const toNum = v => (v === '' || v == null ? null : Number(v));
const fmt = n => Math.round(n * 10) / 10;
const fail = () => { $('error').textContent = 'Could not reach saved data. Reload and try again.'; };
const field = (form, name) => form.elements.namedItem(name);

let selected = dayKey();
const editing = { workouts: null, meals: null };

// Each workout record is one set. Older entries with a `sets` count still add up correctly.
const totals = list => list.reduce(
  (t, w) => ({
    sets: t.sets + (w.sets ?? 1),
    reps: t.reps + w.reps * (w.sets ?? 1),
    weight: t.weight + (w.weight || 0) * w.reps * (w.sets ?? 1),
  }),
  { sets: 0, reps: 0, weight: 0 });

function groupWorkouts(list) {
  const groups = new Map();
  for (const w of [...list].sort((a, b) => a.id - b.id)) {
    const key = w.name.trim().toLowerCase();
    if (!groups.has(key)) groups.set(key, { name: w.name.trim(), sets: [] });
    groups.get(key).sets.push(w);
  }
  return [...groups.values()];
}

// Totals from the most recent earlier day with the same exercise, never the same day.
function previousTotals(name, day, all) {
  const key = name.trim().toLowerCase();
  const past = all.filter(w => dayOf(w) < day && w.name.trim().toLowerCase() === key);
  if (!past.length) return null;
  const latest = past.map(dayOf).sort().at(-1);
  return { day: latest, ...totals(past.filter(w => dayOf(w) === latest)) };
}

function deltaSpan(label, now, before, unit = '') {
  const span = document.createElement('span');
  const pct = before ? ((now - before) / before) * 100 : now ? null : 0;
  span.textContent = `${label} ${fmt(before).toLocaleString()} → ${fmt(now).toLocaleString()}${unit} (${pct === null ? 'new' : `${pct > 0 ? '+' : ''}${fmt(pct)}%`})`;
  span.className = pct === null || pct === 0 ? 'muted' : pct > 0 ? 'up' : 'down';
  return span;
}

function iconButton(text, label, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.setAttribute('aria-label', label);
  b.onclick = onClick;
  return b;
}

function actions(onEdit, onDelete, name) {
  const div = document.createElement('div');
  div.className = 'row-actions';
  div.append(iconButton('✎', `Edit ${name}`, onEdit), iconButton('✕', `Delete ${name}`, onDelete));
  return div;
}

function setRow(w, i) {
  const li = document.createElement('li');
  const text = document.createElement('span');
  const weight = w.weight ? `${w.weight} lb × ` : '';
  text.textContent = w.sets ? `${w.sets} sets · ${weight}${w.reps} reps` : `Set ${i + 1}: ${weight}${w.reps} reps`;
  li.append(text, actions(() => startEdit('workouts', w), () => remove('workouts', w.id).then(render).catch(fail), `set ${i + 1}`));
  return li;
}

function groupRow(group, all) {
  const li = document.createElement('li');
  li.className = 'group';
  const t = totals(group.sets);

  const head = document.createElement('div');
  head.className = 'head';
  const title = document.createElement('strong');
  title.textContent = group.name;
  const sum = document.createElement('span');
  sum.textContent = `${t.sets} sets · ${t.reps} reps${t.weight ? ` · ${fmt(t.weight).toLocaleString()} lb` : ''}`;
  head.append(title, sum);

  const cmp = document.createElement('p');
  cmp.className = 'compare';
  const prev = previousTotals(group.name, selected, all);
  if (prev) {
    cmp.append(`vs ${niceDay(prev.day)}: `, deltaSpan('sets', t.sets, prev.sets));
    if (t.weight || prev.weight) cmp.append(' · ', deltaSpan('total weight', t.weight, prev.weight, ' lb'));
  }
  else cmp.textContent = 'No earlier session to compare';

  const ol = document.createElement('ol');
  ol.className = 'sets';
  ol.append(...group.sets.map(setRow));
  li.append(head, cmp, ol);
  return li;
}

function mealRow(m) {
  const li = document.createElement('li');
  const title = document.createElement('strong');
  title.textContent = m.type;
  const detail = document.createElement('span');
  detail.textContent = `${m.name} · ${m.calories} kcal · P ${m.protein} C ${m.carbs} F ${m.fat}`;
  li.append(title, detail, actions(() => startEdit('meals', m), () => remove('meals', m.id).then(render).catch(fail), m.name));
  return li;
}

function cardioRow(c) {
  const li = document.createElement('li');
  const title = document.createElement('strong');
  title.textContent = c.activity;
  const detail = document.createElement('span');
  detail.textContent = `${c.minutes} min`;
  li.append(title, detail, actions(() => startEdit('cardio', c), () => remove('cardio', c.id).then(render).catch(fail), c.activity));
  return li;
}

function renderFood(meals, limit) {
  const sum = key => meals.reduce((t, m) => t + (m[key] || 0), 0);
  const cal = sum('calories');
  $('totals').textContent = `${cal} kcal · Protein ${fmt(sum('protein'))} g · Carbs ${fmt(sum('carbs'))} g · Fat ${fmt(sum('fat'))} g`;
  const bar = $('calbar');
  const msg = $('limit-msg');
  if (limit) {
    bar.hidden = false;
    bar.max = limit;
    bar.value = Math.min(cal, limit);
    bar.classList.toggle('over', cal > limit);
    msg.textContent = cal > limit ? `Over limit by ${cal - limit} kcal` : `${limit - cal} kcal left of ${limit}`;
    msg.className = cal > limit ? 'warn' : 'muted';
  } else {
    bar.hidden = true;
    msg.textContent = 'Set a daily calorie limit below';
    msg.className = 'muted';
  }
}

function renderWeek(meals, limit) {
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const key = shiftDay(selected, -i);
    days.push({ key, cal: meals.filter(m => dayOf(m) === key).reduce((t, m) => t + (m.calories || 0), 0) });
  }
  const max = limit || Math.max(...days.map(d => d.cal), 1);
  $('week').replaceChildren(...days.map(({ key, cal }) => {
    const li = document.createElement('li');
    if (limit && cal > limit) li.className = 'over';
    const name = document.createElement('strong');
    name.textContent = niceDay(key);
    const val = document.createElement('span');
    val.textContent = cal ? `${cal} kcal` : '—';
    const bar = document.createElement('progress');
    bar.max = max;
    bar.value = cal;
    bar.setAttribute('aria-label', `${niceDay(key)} calories`);
    li.append(name, val, bar);
    return li;
  }));
}

function startEdit(store, record) {
  editing[store] = record;
  const form = $(`${P[store]}-form`);
  const values = store === 'workouts'
    ? { name: record.name, weight: record.weight ?? '', reps: record.reps }
    : store === 'cardio'
      ? { activity: record.activity, minutes: record.minutes }
      : { type: record.type, name: record.name, calories: record.calories, protein: record.protein, carbs: record.carbs, fat: record.fat };
  for (const [k, v] of Object.entries(values)) field(form, k).value = v;
  $(`${P[store]}-submit`).textContent = 'Save changes';
  $(`${P[store]}-cancel`).hidden = false;
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  form.querySelector('input').focus();
}

function cancelEdit(store) {
  editing[store] = null;
  $(`${P[store]}-form`).reset();
  $(`${P[store]}-submit`).textContent = { workouts: 'Add set', meals: 'Add meal', cardio: 'Add cardio' }[store];
  $(`${P[store]}-cancel`).hidden = true;
}

async function render() {
  const workouts = await getAll('workouts');
  const meals = await getAll('meals');
  const cardioAll = await getAll('cardio');
  const limit = await getSetting('calorieLimit');
  const today = dayKey();

  const xp = workouts.length * XP.set + meals.length * XP.meal + cardioAll.length * XP.cardio;
  const level = Math.floor(xp / PER_LEVEL) + 1;
  $('level').textContent = `Level ${level}`;
  $('bar').value = xp % PER_LEVEL;
  $('next').textContent = `${PER_LEVEL - (xp % PER_LEVEL)} XP to level ${level + 1}`;

  $('day').value = selected;
  $('day').max = today;
  $('next-day').disabled = selected >= today;
  $('day-label').textContent = `${niceDay(selected)}${selected === today ? ' · today' : ''}`;

  const groups = groupWorkouts(workouts.filter(w => dayOf(w) === selected));
  $('workouts').replaceChildren(...groups.map(g => groupRow(g, workouts)));
  $('workout-empty').hidden = groups.length > 0;

  const dayMeals = meals.filter(m => dayOf(m) === selected).sort((a, b) => a.id - b.id);
  $('meals').replaceChildren(...dayMeals.map(mealRow));
  $('food-empty').hidden = dayMeals.length > 0;
  const dayCardio = cardioAll.filter(c => dayOf(c) === selected).sort((a, b) => a.id - b.id);
  $('cardio-list').replaceChildren(...dayCardio.map(cardioRow));
  $('cardio-empty').hidden = dayCardio.length > 0;
  const mins = dayCardio.reduce((t, c) => t + (c.minutes || 0), 0);
  $('cardio-total').textContent = dayCardio.length ? `${mins} min total` : '';
  renderFood(dayMeals, limit);
  renderWeek(meals, limit);
}

function setDay(key) {
  const today = dayKey();
  selected = key > today ? today : key;
  cancelEdit('workouts');
  cancelEdit('meals');
  cancelEdit('cardio');
  render().catch(fail);
}

$('day').addEventListener('change', e => e.target.value && setDay(e.target.value));
$('prev-day').onclick = () => setDay(shiftDay(selected, -1));
$('next-day').onclick = () => setDay(shiftDay(selected, 1));
$('today').onclick = () => setDay(dayKey());
$('workout-cancel').onclick = () => cancelEdit('workouts');
$('meal-cancel').onclick = () => cancelEdit('meals');
$('cardio-cancel').onclick = () => cancelEdit('cardio');

function connect(store, clean) {
  const form = $(`${P[store]}-form`);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const data = clean(Object.fromEntries(new FormData(form)));
    const record = editing[store];
    try {
      if (record) {
        await put(store, { ...data, id: record.id, date: dayOf(record) });
        cancelEdit(store);
      } else {
        await add(store, { ...data, date: selected });
        if (store === 'workouts') {
          // keep the exercise and weight for the next set, clear only reps
          field(form, 'reps').value = '';
          field(form, 'reps').focus();
        } else {
          form.reset();
        }
      }
      await render();
    } catch { fail(); }
  });
}

connect('workouts', d => ({ name: d.name.trim(), weight: toNum(d.weight), reps: Number(d.reps) }));
connect('meals', d => ({
  type: d.type,
  name: d.name.trim(),
  calories: Number(d.calories) || 0,
  protein: Number(d.protein) || 0,
  carbs: Number(d.carbs) || 0,
  fat: Number(d.fat) || 0,
}));

connect('cardio', d => ({ activity: d.activity.trim(), minutes: Number(d.minutes) || 0 }));

$('limit-form').addEventListener('submit', async event => {
  event.preventDefault();
  const value = Number($('limit').value);
  if (!(value > 0)) return;
  try {
    await setSetting('calorieLimit', value);
    $('limit').value = '';
    await render();
  } catch { fail(); }
});

$('export').onclick = async () => {
  try {
    const backup = {
      app: 'xp',
      version: 3,
      exportedAt: new Date().toISOString(),
      workouts: await getAll('workouts'),
      meals: await getAll('meals'),
      cardio: await getAll('cardio'),
      settings: await getAll('settings'),
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `xp-backup-${dayKey()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch { fail(); }
};

$('import-btn').onclick = () => $('import').click();
$('import').addEventListener('change', async event => {
  const input = event.target;
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    $('error').textContent = 'That file could not be read.';
    return;
  }
  if (data.app !== 'xp' || !Array.isArray(data.workouts) || !Array.isArray(data.meals)) {
    $('error').textContent = 'That file is not an XP backup.';
    return;
  }
  const settings = Array.isArray(data.settings) ? data.settings : [];
  const cardio = Array.isArray(data.cardio) ? data.cardio : [];
  if (!confirm(`Replace everything on this device with this backup? It has ${data.workouts.length} sets and ${data.meals.length} meals.`)) return;
  try {
    for (const store of ['workouts', 'meals', 'cardio', 'settings']) await clear(store);
    for (const w of data.workouts) await put('workouts', w);
    for (const m of data.meals) await put('meals', m);
    for (const c of cardio) await put('cardio', c);
    for (const s of settings) await put('settings', s);
    $('error').textContent = '';
    await render();
  } catch { fail(); }
});

// Show install steps only in iPhone/iPad Safari, not once the app is on the home screen.
const isStandalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
if (/iphone|ipad|ipod/i.test(navigator.userAgent) && !isStandalone) $('install-hint').hidden = false;

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
navigator.storage?.persist?.();
render().catch(fail);