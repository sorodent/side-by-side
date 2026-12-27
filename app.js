import { ago, boardPeople, canJoin, capture, dueLabel, esc, formatTime, goalOwner, parseTime, promptsOf, shortLink, sortVideos, splitLinks, stepsOf, videoGroup, videoUrl, watcherOf, watchOf } from './logic.js';

const $ = id => document.getElementById(id);
const STATES = { todo: 'To watch', watching: 'Watching', done: 'Finished' };
const KINDS = ['people', 'videos', 'goals', 'notes'];
const TABS = ['watch', 'goals', 'notes'];

const data = Object.fromEntries(KINDS.map(k => [k, []]));
const confirmed = new Set();
let db, me, canWrite = true, failed = false, slow = false;
let ui = { filter: null, drafts: {}, edit: null, open: {} };
let undo = null, toastTimer;

/* ---------- people ---------- */

const people = () => boardPeople(data.people);
const ids = () => people().map(p => p.id);
const joined = () => people().some(p => p.id === me);
const partner = () => people().find(p => p.id !== me);
const slot = uid => ['a', 'b'][people().findIndex(p => p.id === uid)] ?? 'a';
const nameOf = uid => uid === me ? 'You' : data.people.find(p => p.id === uid)?.name || 'Someone';

/* ---------- saving ---------- */

const queue = new Map();
const pause = ms => new Promise(r => setTimeout(r, ms));

async function attempt(write) {
  try { return await write(); } catch (e) {
    if (e?.code !== 'unavailable') throw e;
    await pause(500 + Math.random() * 1000);
    return write();
  }
}

function save(path, write) {
  const ref = db.doc(path);
  const job = (queue.get(path) ?? Promise.resolve()).then(() => attempt(() => write(ref))).then(() => true, e => {
    toast(e?.code === 'quota_exceeded' ? 'This board is full. Delete something first.' : 'That did not save. Check your connection and your access to this board.');
    return false;
  });
  queue.set(path, job);
  return job;
}

const create = (kind, body) => save(`${kind}/${db.collection(kind).doc().id}`, ref => ref.set({ ...body, by: me, at: Date.now() }));
const change = (kind, id, body) => save(`${kind}/${id}`, ref => ref.update(body));

function toast(text, onUndo = null) {
  undo = onUndo;
  $('toast').firstElementChild.textContent = text;
  $('toast').lastElementChild.hidden = !onUndo;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 8000);
}

/* ---------- drawing ---------- */

const draft = (id, fallback = '') => esc(ui.drafts[id] ?? fallback);

// Replaces only the rows whose markup changed, and puts focus back if it was in one of them.
function put(box, rows) {
  const old = new Map([...box.children].map(n => [n.dataset.key, n]));
  const focus = box.contains(document.activeElement) ? document.activeElement : null;
  const at = focus && { id: focus.id, start: focus.selectionStart, end: focus.selectionEnd };
  let prev = null;
  for (const [key, html] of rows) {
    let node = old.get(key);
    if (node?.html !== html) {
      const t = document.createElement('template');
      t.innerHTML = html;
      const fresh = t.content.firstElementChild;
      fresh.dataset.key = key;
      fresh.html = html;
      node?.replaceWith(fresh);
      node = fresh;
    }
    old.delete(key);
    const next = prev ? prev.nextSibling : box.firstChild;
    if (node !== next) box.insertBefore(node, next);
    prev = node;
  }
  old.forEach(n => n.remove());
  if (at?.id && document.activeElement !== focus) {
    const el = $(at.id);
    el?.focus();
    if (at.start != null) el?.setSelectionRange(at.start, at.end);
  }
}

const button = (what, id, label, extra = '', key = id) => `<button type="button" id="${what}-${key}" data-do="${what}" data-id="${id}" ${extra}>${label}</button>`;
const acts = (kind, id, more = '') => `<div class="acts needs-edit">${more}${button('edit', id, 'Edit', `data-kind="${kind}"`, `${kind}-${id}`)}${button('delete', id, 'Delete', `data-kind="${kind}"`, `${kind}-${id}`)}</div>`;

function mark(states) {
  const together = states[0] === 'done' && states[1] === 'done';
  const xs = together ? [26, 36] : [20, 42];
  const shape = (s, i) => {
    const c = `cx="${xs[i]}" cy="20" r="15"`, fill = `var(--${'ab'[i]})`;
    if (s === 'done') return `<circle ${c} fill="${fill}"/>`;
    const half = s === 'watching' ? `<path d="M${xs[i]} 5a15 15 0 0 0 0 30z" fill="${fill}"/>` : '';
    return `${half}<circle ${c} fill="none" stroke="${s ? fill : 'var(--line)'}" stroke-width="2.5"/>`;
  };
  const lens = together ? '<path d="M31 5.9A15 15 0 0 1 31 34.1A15 15 0 0 1 31 5.9" fill="var(--both)"/>' : '';
  return `<svg class="mark" viewBox="0 0 62 40" aria-hidden="true">${shape(states[0], 0)}${shape(states[1], 1)}${lens}</svg>`;
}

function videoRow(v) {
  const who = watcherOf(v, ids()), state = watchOf(v, who), pos = v.watch?.[who]?.pos;
  const yours = who === me, posId = `pos-${v.id}`;
  const progress = who === 'other' ? `Waiting for ${partner()?.name ?? 'the other person'} to join` : `${nameOf(who)}: ${STATES[state].toLowerCase()}${state === 'watching' && pos ? `, at ${formatTime(pos)}` : ''}`;
  return `<article class="video">
    ${mark(slot(v.by) === 'a' ? ['done', state] : [state, 'done'])}
    <div>
      <h3><a href="${esc(videoUrl(v, yours && state === 'watching' && pos))}" target="_blank" rel="noopener">${esc(v.title || (v.yt ? `YouTube video ${v.yt}` : 'YouTube playlist'))}</a></h3>
      ${v.why ? `<p>${esc(v.why)}</p>` : ''}
      <p class="meta">${esc(nameOf(v.by))} shared this ${esc(ago(v.at))}</p>
      ${yours ? `<div class="mine needs-edit ${slot(me)}">
        <div class="seg" role="group" aria-label="Your progress">${Object.entries(STATES).map(([s, label]) => button(`set-${s}`, v.id, label, `aria-pressed="${state === s}"`)).join('')}</div>
        ${state === 'watching' ? `<label class="pos" for="${posId}">Left off at <input id="${posId}" data-pos="${v.id}" inputmode="text" placeholder="12:30" value="${draft(posId, pos ? formatTime(pos) : '')}"></label>` : ''}
      </div>` : `<p class="theirs">${esc(progress)}</p>`}
      ${acts('videos', v.id)}
    </div>
  </article>`;
}

const linked = text => splitLinks(text).map(p => p.url?.startsWith('https://')
  ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(shortLink(p.url))}</a>` : esc(p.url ?? p.text)).join('');

function goalRow(g, unfold) {
  const steps = stepsOf(g), done = steps.filter(s => s.by), owner = goalOwner(g, ids());
  const doer = owner === 'both' || owner === me, open = doer || g.by === me;
  const due = g.doneAt ? null : dueLabel(g.due), stepId = `step-${g.id}`;
  const lock = doer && canWrite ? '' : 'disabled';
  return `<article class="goal"><details ${ui.open[`goals-${g.id}`] ?? unfold ? 'open' : ''}>
    <summary id="fold-goals-${g.id}" data-fold="goals-${g.id}"><h3>${esc(g.title)}</h3>${steps.length ? `<span class="meta">${done.length}/${steps.length}</span>` : ''}${due ? `<span class="meta due ${due.late ? 'late' : ''}">${esc(due.text)}</span>` : ''}</summary>
    ${g.owner === 'other' ? `<p class="meta">Set by ${g.by === me ? 'you' : esc(nameOf(g.by))}</p>` : ''}
    ${g.about ? `<p class="text">${linked(g.about)}</p>` : ''}
    ${promptsOf(g).map(({ key, label, text }) => `<div class="prompt"><details ${ui.open[`${key}-${g.id}`] ? 'open' : ''}><summary id="fold-${key}-${g.id}" data-fold="${key}-${g.id}">${label}</summary><p class="text">${esc(text)}</p></details>${button('copy', g.id, 'Copy prompt', `data-prompt="${key}" aria-label="Copy prompt: ${label}"`, `${key}-${g.id}`)}</div>`).join('')}
    ${steps.length ? `<div class="track" aria-hidden="true">${done.map(s => `<i style="width:${100 / steps.length}%;--c:var(--${slot(s.by)})"></i>`).join('')}</div><p class="meta">${done.length} of ${steps.length} steps done</p>` : ''}
    ${g.doneAt ? '' : steps.map(s => `<div class="step ${s.by ? 'done' : ''}" ${s.by ? `style="--c:var(--${slot(s.by)})"` : ''}>
      <label><input type="checkbox" id="tick-${g.id}-${esc(s.id)}" data-goal="${g.id}" data-step="${esc(s.id)}" ${s.by ? 'checked' : ''} ${lock}><span>${linked(s.t)}</span></label>
      ${open ? button('unstep', g.id, '×', `class="needs-edit" data-step="${esc(s.id)}" aria-label="Remove step: ${esc(s.t)}"`, `${g.id}-${esc(s.id)}`) : ''}</div>`).join('')}
    ${open && !g.doneAt ? `<form class="newstep needs-edit" data-newstep="${g.id}"><input id="${stepId}" maxlength="140" autocomplete="off" placeholder="Add a step" aria-label="Add a step" value="${draft(stepId)}"><button>Add</button></form>` : ''}
    ${open ? acts('goals', g.id, doer ? button('finish', g.id, g.doneAt ? 'Reopen' : 'Mark goal done') : '') : ''}
  </details></article>`;
}

function noteRow(n) {
  const cut = n.text.length > 300 ? n.text.indexOf('\n') : -1;
  const text = cut < 1 ? `<p class="text">${linked(n.text)}</p>`
    : `<details ${ui.open[`notes-${n.id}`] ? 'open' : ''}><summary id="fold-notes-${n.id}" data-fold="notes-${n.id}">${esc(n.text.slice(0, cut))}</summary><p class="text">${linked(n.text.slice(cut).trim())}</p></details>`;
  return `<article class="note">${text}<p class="meta">${esc(nameOf(n.by))}, ${esc(ago(n.at))}</p>${acts('notes', n.id, button('copy', n.id, 'Copy'))}</article>`;
}

const empty = text => [['empty', `<p class="empty">${esc(text)}</p>`]];

function drawVenn() {
  const [p, second] = people(), q = second?.id === 'other' ? null : second;
  const guest = second ?? { id: 'other', name: 'Second person' };
  const isDone = v => watchOf(v, watcherOf(v, ids())) === 'done';
  const left = uid => data.videos.filter(v => watcherOf(v, ids()) === uid && !isDone(v)).length;
  const finished = data.videos.filter(isDone).length;
  const side = (x, cx, fill) => {
    const size = x.name.length > 8 ? 15 : 21;
    return `<g fill="${fill}"><text x="${cx}" y="84" font-size="${size}" font-weight="600">${esc(x.name)}</text><text x="${cx}" y="130" font-size="46" font-weight="700">${left(x.id)}</text><text x="${cx}" y="152" font-size="16">to watch</text></g>`;
  };
  const html = `<svg viewBox="0 0 360 212" role="img" aria-label="${p ? `${esc(p.name)}: ${left(p.id)} to watch. ` : ''}${q ? `${esc(q.name)}: ${left(q.id)} to watch. Finished: ${finished}.` : `${esc(guest.name)}, not joined yet: ${left('other')} to watch.`}">
    ${p ? '<circle cx="120" cy="106" r="100" fill="var(--a)"/>' : '<circle cx="120" cy="106" r="99" fill="none" stroke="var(--ink)" stroke-width="2" stroke-dasharray="6 7"/>'}
    ${q ? '<circle cx="240" cy="106" r="100" fill="var(--b)"/><path d="M180 26A100 100 0 0 1 180 186A100 100 0 0 1 180 26" fill="var(--both)"/>' : '<circle cx="240" cy="106" r="99" fill="none" stroke="var(--ink)" stroke-width="2" stroke-dasharray="6 7"/>'}
    ${p ? side(p, 78, '#2a1140') : ''}
    ${q ? `${side(q, 282, '#fff')}<g fill="#ffcf33"><text x="180" y="112" font-size="40" font-weight="700">${finished}</text><text x="180" y="132" font-size="14">finished</text></g>` : side(guest, 282, 'var(--ink)')}
  </svg>`;
  if ($('venn').html !== html) $('venn').innerHTML = $('venn').html = html;
}

function status() {
  if (failed) return 'This board is not available here. Open it on claude.ai while signed in, then reload.';
  if (confirmed.size < KINDS.length) return slow ? 'Still connecting. What you see may be out of date.' : 'Opening your board…';
  if (!canWrite) return 'You can look but not change anything. Ask the owner to share this with you as an Editor.';
  if (!joined()) return canJoin(data.people) ? '' : 'Two people already share this board, so you can only look.';
  const pal = partner();
  return pal && pal.id !== 'other' ? '' : `Only you are here so far. Use Share to invite ${pal?.name ?? 'the other person'} as an Editor.`;
}

function draw() {
  const ready = confirmed.size === KINDS.length, member = joined() && canWrite;
  const text = status();
  $('status').textContent = text;
  $('status').hidden = !text;
  $('join').hidden = !(ready && canWrite && me && !joined() && canJoin(data.people));
  const invited = data.people.find(p => p.id === 'other');
  if (invited && !$('join-name').defaultValue) $('join-name').defaultValue = invited.name;
  $('add').hidden = !member;
  $('board').hidden = !people().length;
  document.body.classList.toggle('readonly', !member);
  drawVenn();

  const find = $('search').value.trim().toLowerCase();
  const hit = (...fields) => !find || fields.some(f => f?.toLowerCase().includes(find));
  const pal = partner();

  const videos = sortVideos(data.videos, ids()).filter(v => hit(v.title, v.why, v.yt));
  const groups = [['next', 'For you'], ['sent', `For ${pal?.name ?? 'the other person'}`], ['finished', 'Finished'], ['all', 'All']];
  const inGroup = g => videos.filter(v => g === 'all' || videoGroup(v, me, ids()) === g);
  if (ready) ui.filter ??= inGroup('next').length || !inGroup('sent').length ? 'next' : 'sent';
  put($('filters'), groups.map(([g, label]) => [g, button('filter', g, `${esc(label)} ${inGroup(g).length}`, `aria-pressed="${ui.filter === g}"`)]));
  const shown = inGroup(ui.filter);
  put($('videos'), shown.length ? shown.map(v => [v.id, videoRow(v)]) : empty(
    find ? 'No videos match your search.' : ui.filter === 'next' ? `Nothing for you to watch. Videos ${pal?.name ?? 'the other person'} shares show up here.` : ui.filter === 'sent' ? 'Paste a YouTube link in the box at the top to share it. Words you type beside the link become its title.' : 'Nothing here yet.'));

  const goals = data.goals.filter(g => hit(g.title, g.about, ...stepsOf(g).map(s => s.t))).sort((x, y) => (x.due || '9999').localeCompare(y.due || '9999') || x.at - y.at);
  const active = goals.filter(g => !g.doneAt), finished = goals.filter(g => g.doneAt);
  const owners = [['both', 'Together', 'both'], ...people().map(p => [p.id, p.id === me ? 'You' : p.name, slot(p.id)]), ...(pal ? [] : [['other', 'The other person', 'b']])];
  const forThem = $('goal-who').options[2];
  if (pal && forThem.textContent !== pal.name) forThem.textContent = pal.name;
  const goalRows = owners.flatMap(([id, label, dot]) => {
    const list = active.filter(g => goalOwner(g, ids()) === id);
    return list.length ? [[`h-${id}`, `<h3 class="group" style="--dot:${dot === 'both' ? 'linear-gradient(90deg,var(--a) 50%,var(--b) 50%)' : `var(--${dot})`}">${esc(label)}</h3>`], ...list.map((g, i) => [g.id, goalRow(g, find || i === 0)])] : [];
  });
  if (finished.length) goalRows.push(['done', `<details ${ui.open.done ? 'open' : ''}><summary id="fold-done" data-fold="done">Finished goals (${finished.length})</summary>${finished.map(g => goalRow(g, false)).join('')}</details>`]);
  put($('goals'), goalRows.length ? goalRows : empty(find ? 'No goals match your search.' : 'Add a goal for both of you, for yourself or for the other person, then break it into steps.'));

  const notes = data.notes.filter(n => hit(n.text)).sort((x, y) => y.at - x.at);
  put($('notes'), notes.length ? notes.map(n => [n.id, noteRow(n)]) : empty(find ? 'No notes match your search.' : 'Articles, quotes and any other text you add at the top land here.'));

  $('n-watch').textContent = data.videos.filter(v => videoGroup(v, me, ids()) === 'next').length;
  $('n-goals').textContent = data.goals.filter(g => !g.doneAt).length;
  $('n-notes').textContent = data.notes.length;
}

function hint() {
  const c = capture($('add-text').value), enter = matchMedia('(pointer: coarse)').matches ? '' : ' Enter adds it.';
  $('add-hint').textContent = !c ? '' : c.kind === 'video' ? `YouTube video for ${partner()?.name ?? 'the other person'}${c.title ? '' : ', add a few words for a title'}.${enter}` : c.kind === 'link' ? `Goes to Links and notes.${enter}` : `Text note.${enter}`;
}

function showTab() {
  const tab = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'watch';
  document.body.dataset.tab = tab;
  for (const a of document.querySelectorAll('nav a')) a.hash === `#${tab}` ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current');
}

/* ---------- editing ---------- */

const FORMS = {
  videos: ['Edit video', v => [['title', 'Title', v.title], ['why', 'Why watch it (optional)', v.why]]],
  notes: ['Edit note', n => [['text', 'Text', n.text, 'area']]],
  goals: ['Edit goal', g => [['title', 'Goal', g.title], ['about', 'Details (optional)', g.about, 'area'], ['learn', 'AI prompt to learn this (optional)', g.learn, 'area'], ['check', 'AI prompt to check the work (optional)', g.check, 'area'], ['due', 'Due date (optional)', g.due, 'date']]],
};

function openEdit(kind, id) {
  const item = data[kind].find(x => x.id === id);
  if (!item) return;
  const [head, fields] = FORMS[kind];
  ui.edit = { kind, id };
  $('edit-head').textContent = head;
  $('edit-fields').innerHTML = fields(item).map(([key, label, value, type]) => {
    const fid = `edit-${key}`, val = draft(fid, value);
    return `<div><label for="${fid}">${label}</label>${type === 'area' ? `<textarea id="${fid}" rows="6">${val}</textarea>` : `<input id="${fid}" type="${type ?? 'text'}" maxlength="300" value="${val}">`}</div>`;
  }).join('');
  if (!$('edit').open) $('edit').showModal();
}

function closeEdit() {
  for (const id of Object.keys(ui.drafts)) if (id.startsWith('edit-')) delete ui.drafts[id];
  ui.edit = null;
  if ($('edit').open) $('edit').close();
}

function clear(...ids) {
  for (const id of ids) { delete ui.drafts[id]; if ($(id)) $(id).value = ''; }
}

async function setWatch(id, s) {
  const { s: oldState = 'todo', pos = null } = data.videos.find(v => v.id === id)?.watch?.[me] ?? {};
  if (s === oldState) return;
  delete ui.drafts[`pos-${id}`];
  const write = (state, at) => change('videos', id, { watch: { [me]: { s: state, pos: at, at: Date.now() } } });
  if (await write(s, s === 'watching' ? pos : null) && s === 'done') toast('Marked as finished.', () => write(oldState, pos));
}

const actions = {
  'set-todo': id => setWatch(id, 'todo'),
  'set-watching': id => setWatch(id, 'watching'),
  'set-done': id => setWatch(id, 'done'),
  filter: id => { ui.filter = id; draw(); },
  edit: (id, el) => openEdit(el.dataset.kind, id),
  cancel: closeEdit,
  unstep: (id, el) => change('goals', id, { steps: { [el.dataset.step]: null } }),
  finish: id => change('goals', id, { doneAt: data.goals.find(g => g.id === id).doneAt ? null : Date.now() }),
  undo: () => { $('toast').hidden = true; undo?.(); },
  async delete(id, el) {
    const { kind } = el.dataset, { id: _, ...body } = data[kind].find(x => x.id === id);
    if (await save(`${kind}/${id}`, ref => ref.delete())) toast('Deleted.', () => save(`${kind}/${id}`, ref => ref.set(body)));
  },
  async copy(id, el) {
    const { prompt } = el.dataset;
    const text = prompt ? data.goals.find(g => g.id === id)[prompt] : data.notes.find(n => n.id === id).text;
    try { await navigator.clipboard.writeText(text); toast(prompt ? 'Copied. Paste it into your AI chat.' : 'Copied.'); }
    catch { toast('Copying was blocked. Select the text instead.'); }
  },
};

const submits = {
  async join() {
    const name = $('join-name').value.trim();
    if (name && await save(`people/${me}`, ref => ref.set({ name, joined: Date.now() }))) clear('join-name');
  },
  async add() {
    const raw = $('add-text').value, found = capture(raw);
    if (!found) return;
    const { kind, ...body } = found;
    clear('add-text');
    hint();
    if (await create(kind === 'video' ? 'videos' : 'notes', kind === 'video' ? { ...body, watch: {} } : body)) {
      if (kind === 'video') { ui.filter = 'sent'; draw(); }
      toast(kind === 'video' ? `Shared with ${partner()?.name ?? 'the other person'}.` : 'Added to Links and notes.');
    } else if (!$('add-text').value) { $('add-text').value = ui.drafts['add-text'] = raw; hint(); }
  },
  async goal() {
    const title = $('goal-title').value.trim();
    if (!title) return;
    const body = { title, owner: $('goal-who').value === 'me' ? me : $('goal-who').value, due: $('goal-due').value || null, steps: {}, doneAt: null };
    if (await create('goals', body)) clear('goal-title', 'goal-due');
  },
  async 'edit-form'() {
    const { kind, id } = ui.edit, body = {};
    for (const [key] of FORMS[kind][1]({})) body[key] = $(`edit-${key}`).value.trim();
    if (kind !== 'videos' && !(kind === 'goals' ? body.title : body.text)) return;
    if (await change(kind, id, body)) closeEdit();
  },
};

/* ---------- events ---------- */

document.addEventListener('click', e => {
  const el = e.target.closest('[data-do]');
  if (el) actions[el.dataset.do](el.dataset.id, el);
  const fold = e.target.closest('[data-fold]');
  if (fold) ui.open[fold.dataset.fold] = !fold.parentElement.open;
});

document.addEventListener('submit', async e => {
  e.preventDefault();
  const goal = e.target.dataset.newstep;
  if (!goal) return submits[e.target.id]();
  const box = $(`step-${goal}`), t = box.value.trim();
  if (!t) return;
  clear(box.id);
  const ok = await change('goals', goal, { steps: { [crypto.randomUUID().slice(0, 8)]: { t, o: Date.now(), by: null } } });
  if (!ok) { ui.drafts[box.id] = t; draw(); }
});

document.addEventListener('input', e => {
  if (e.target.id && e.target.type !== 'checkbox') ui.drafts[e.target.id] = e.target.value;
  if (e.target.id === 'add-text') hint();
  if (e.target.id === 'search') draw();
});

document.addEventListener('change', async e => {
  const { goal, step, pos } = e.target.dataset;
  if (step) change('goals', goal, { steps: { [step]: { by: e.target.checked ? me : null } } });
  if (pos) {
    const secs = parseTime(e.target.value);
    if (secs === null && e.target.value.trim()) return toast('Write the time like 12:30 or 1:02:30.');
    delete ui.drafts[e.target.id];
    change('videos', pos, { watch: { [me]: { pos: secs, at: Date.now() } } });
  }
});

$('add-text').addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing || matchMedia('(pointer: coarse)').matches) return;
  e.preventDefault();
  $('add').requestSubmit();
});
$('edit').addEventListener('close', closeEdit);
addEventListener('hashchange', showTab);

/* ---------- start ---------- */

async function start(kept) {
  if (kept?.drafts) ui = { ...ui, ...kept };
  for (const [id, value] of Object.entries(ui.drafts)) if ($(id)) $(id).value = value;
  showTab();
  hint();
  draw();
  const timer = setTimeout(() => { slow = true; draw(); }, 10000);
  const stop = () => { clearTimeout(timer); failed = true; draw(); };

  const user = await window.claude?.use('user');
  db = await window.claude?.use('db');
  me = await user?.id();
  if (!db || !me) return stop();
  canWrite = await user.can('data.write') !== false;

  for (const kind of KINDS) {
    db.collection(kind).onSnapshot(snap => {
      data[kind] = snap.docs.map(d => ({ ...d.data(), id: d.id }));
      if (!snap.metadata.fromCache) confirmed.add(kind);
      if (confirmed.size === KINDS.length) clearTimeout(timer);
      draw();
      if (ui.edit?.kind === kind && !$('edit').open) openEdit(kind, ui.edit.id);
    }, stop);
  }
}

const hot = window.claude?.hot;
hot?.snapshot?.(() => ui);
if (hot?.ready) hot.ready(start); else start(hot?.data);
