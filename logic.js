const ID = /^[\w-]{11}$/;
const HOSTS = /^(www\.|m\.|music\.)?youtube(-nocookie)?\.com$/;

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

export function parseTime(text) {
  const s = String(text ?? '').trim().toLowerCase();
  if (/^\d+(:[0-5]?\d){0,2}$/.test(s)) return s.split(':').reduce((t, n) => t * 60 + +n, 0);
  const m = s.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  return s && m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : null;
}

export function formatTime(secs) {
  const h = Math.floor(secs / 3600), m = Math.floor(secs / 60) % 60, s = String(secs % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export function parseYouTube(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const parts = u.pathname.split('/').filter(Boolean);
  let yt = null;
  if (u.hostname === 'youtu.be') yt = parts[0];
  else if (!HOSTS.test(u.hostname)) return null;
  else if (parts[0] === 'watch') yt = u.searchParams.get('v');
  else if (['shorts', 'live', 'embed'].includes(parts[0])) yt = parts[1];
  if (!ID.test(yt ?? '')) yt = null;
  const list = u.searchParams.get('list');
  const safeList = /^[\w-]+$/.test(list ?? '') ? list : null;
  if (!yt && !safeList) return null;
  return { yt, list: safeList, start: parseTime(u.searchParams.get('t') ?? u.searchParams.get('start')) || 0 };
}

export function videoUrl({ yt, list, start = 0 }, pos) {
  if (!yt) return `https://www.youtube.com/playlist?list=${encodeURIComponent(list)}`;
  const q = new URLSearchParams({ v: yt });
  if (list) q.set('list', list);
  const t = pos || start;
  if (t) q.set('t', `${t}s`);
  return `https://www.youtube.com/watch?${q}`;
}

export function splitLinks(text) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(/https?:\/\/[^\s<>"]+/g)) {
    let url = m[0].replace(/[.,;:!?'\]]+$/, '');
    if (url.endsWith(')') && !url.includes('(')) url = url.slice(0, -1);
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    out.push({ url });
    last = m.index + url.length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

// A YouTube link with at most a short line beside it is a video; that line becomes its title.
export function capture(raw) {
  const text = raw.trim();
  if (!text) return null;
  const parts = splitLinks(text);
  const links = parts.filter(p => p.url);
  const video = links.length === 1 && parseYouTube(links[0].url);
  const title = parts.filter(p => p.text).map(p => p.text.trim()).filter(Boolean).join(' ');
  if (video && title.length <= 140 && !title.includes('\n')) return { kind: 'video', ...video, title };
  return { kind: links.length ? 'link' : 'note', text };
}

export const watchOf = (video, uid) => video.watch?.[uid]?.s ?? 'todo';

// 'other' is a named stand-in for someone invited who has not joined; a real second person replaces it.
export const boardPeople = list => [...list]
  .sort((x, y) => (x.id === 'other') - (y.id === 'other') || x.joined - y.joined).slice(0, 2);

export const canJoin = list => list.filter(p => p.id !== 'other').length < 2;

export const shortLink = url => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

// The person on the board who is not `uid`, or 'other' until they join.
export const otherThan = (uid, ids) => ids.find(id => id !== uid) ?? 'other';

// A video is for whoever did not add it.
export const watcherOf = (video, ids) => otherThan(video.by, ids);

export const goalOwner = (goal, ids) => goal.owner === 'other' ? otherThan(goal.by, ids) : goal.owner;

export function videoGroup(video, me, ids) {
  if (watchOf(video, watcherOf(video, ids)) === 'done') return 'finished';
  return video.by === me ? 'sent' : 'next';
}

export function sortVideos(videos, ids) {
  const rank = v => ['watching', 'todo', 'done'].indexOf(watchOf(v, watcherOf(v, ids)));
  return [...videos].sort((a, b) => rank(a) - rank(b) || b.at - a.at);
}

export const stepsOf = goal => Object.entries(goal.steps ?? {})
  .filter(([, s]) => s).map(([id, s]) => ({ id, ...s })).sort((a, b) => a.o - b.o);

// Prompts the learner pastes into their own AI chat: one to learn the goal, one to check the work.
export const promptsOf = goal => [['learn', 'Learn this with AI'], ['check', 'Check my work with AI']]
  .map(([key, label]) => ({ key, label, text: goal[key]?.trim() })).filter(p => p.text);

export function dueLabel(due, now = new Date()) {
  if (!due) return null;
  const [y, m, d] = due.split('-').map(Number);
  const days = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
  if (days < 0) return { late: true, text: days === -1 ? '1 day late' : `${-days} days late` };
  if (days < 2) return { late: false, text: days ? 'Due tomorrow' : 'Due today' };
  if (days < 15) return { late: false, text: `${days} days left` };
  const date = new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  return { late: false, text: `Due ${date}` };
}

export function ago(at, now = Date.now()) {
  const min = Math.floor((now - at) / 6e4);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 1440) return `${Math.floor(min / 60)} h ago`;
  const days = Math.floor(min / 1440);
  return days === 1 ? 'yesterday' : days < 30 ? `${days} days ago` : new Date(at).toLocaleDateString();
}
