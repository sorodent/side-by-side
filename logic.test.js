import test from 'node:test';
import assert from 'node:assert/strict';
import { ago, boardPeople, canJoin, capture, dueLabel, esc, formatTime, goalOwner, parseTime, parseYouTube, promptsOf, shortLink, sortVideos, splitLinks, stepsOf, videoGroup, videoUrl, watcherOf } from './logic.js';

const ID = 'dQw4w9WgXcQ';

test('recognises every common YouTube link shape', () => {
  for (const url of [`https://www.youtube.com/watch?v=${ID}`, `https://youtu.be/${ID}?si=abc`, `https://m.youtube.com/watch?app=x&v=${ID}`,
    `https://youtube.com/shorts/${ID}`, `https://www.youtube.com/live/${ID}`, `https://music.youtube.com/watch?v=${ID}`]) {
    assert.equal(parseYouTube(url)?.yt, ID, url);
  }
  assert.deepEqual(parseYouTube('https://www.youtube.com/playlist?list=PL123'), { yt: null, list: 'PL123', start: 0 });
});

test('rejects lookalikes and non-video pages', () => {
  for (const url of [`https://notyoutube.com/watch?v=${ID}`, `https://youtube.com.evil.test/watch?v=${ID}`, 'https://youtube.com/@channel', 'https://youtu.be/', 'nope']) {
    assert.equal(parseYouTube(url), null, url);
  }
});

test('keeps the start time and resumes from the saved position', () => {
  const v = parseYouTube(`https://youtu.be/${ID}?t=1m30s`);
  assert.equal(v.start, 90);
  assert.equal(videoUrl(v), `https://www.youtube.com/watch?v=${ID}&t=90s`);
  assert.equal(videoUrl(v, 750), `https://www.youtube.com/watch?v=${ID}&t=750s`);
  assert.equal(videoUrl({ yt: null, list: 'PL123' }), 'https://www.youtube.com/playlist?list=PL123');
});

test('reads and prints times', () => {
  assert.equal(parseTime('12:30'), 750);
  assert.equal(parseTime('1:02:03'), 3723);
  assert.equal(parseTime('90'), 90);
  for (const bad of ['', 'abc', '1:99', null]) assert.equal(parseTime(bad), null);
  assert.equal(formatTime(750), '12:30');
  assert.equal(formatTime(3723), '1:02:03');
});

test('capture sorts pasted text into video, link or note', () => {
  assert.deepEqual(capture(`Great talk https://youtu.be/${ID}`), { kind: 'video', yt: ID, list: null, start: 0, title: 'Great talk' });
  assert.equal(capture('read https://example.com/a').kind, 'link');
  assert.equal(capture('just a thought').kind, 'note');
  assert.equal(capture('   '), null);
});

test('a long note or several links that mention YouTube stay a note', () => {
  assert.equal(capture(`${'word '.repeat(40)} https://youtu.be/${ID}`).kind, 'link');
  assert.equal(capture(`https://youtu.be/${ID} https://example.com`).kind, 'link');
});

test('splitLinks leaves sentence punctuation outside the link', () => {
  assert.deepEqual(splitLinks('See (https://a.test/x), ok'), [{ text: 'See (' }, { url: 'https://a.test/x' }, { text: '), ok' }]);
  assert.deepEqual(splitLinks('https://a.test/w_(x)'), [{ url: 'https://a.test/w_(x)' }]);
});

test('a video is for the person who did not add it', () => {
  const ids = ['a', 'b'], v = { by: 'a', watch: {} };
  assert.equal(watcherOf(v, ids), 'b');
  assert.equal(videoGroup(v, 'a', ids), 'sent');
  assert.equal(videoGroup(v, 'b', ids), 'next');
  v.watch.a = { s: 'done' };
  assert.equal(videoGroup(v, 'b', ids), 'next');
  v.watch.b = { s: 'done' };
  assert.equal(videoGroup(v, 'a', ids), 'finished');
  assert.equal(videoGroup(v, 'b', ids), 'finished');
});

test('a video shared before the other person joins waits for them', () => {
  const v = { by: 'a', watch: { a: { s: 'done' } } };
  assert.equal(watcherOf(v, ['a']), 'other');
  assert.equal(videoGroup(v, 'a', ['a']), 'sent');
});

test('a goal set for the other person becomes theirs once they join', () => {
  const g = { by: 'a', owner: 'other' };
  assert.equal(goalOwner(g, ['a']), 'other');
  assert.equal(goalOwner(g, ['a', 'b']), 'b');
  assert.equal(goalOwner({ by: 'a', owner: 'both' }, ['a', 'b']), 'both');
  assert.equal(goalOwner({ by: 'a', owner: 'a' }, ['a', 'b']), 'a');
});

test('an invited person holds the second place until someone joins', () => {
  const a = { id: 'a', joined: 5 }, b = { id: 'b', joined: 9 }, invited = { id: 'other', name: 'Mia', joined: 0 };
  assert.deepEqual(boardPeople([invited, a]), [a, invited]);
  assert.equal(canJoin([invited, a]), true);
  assert.deepEqual(boardPeople([b, invited, a]), [a, b]);
  assert.equal(canJoin([b, invited, a]), false);
  assert.equal(watcherOf({ by: 'a' }, boardPeople([invited, a]).map(p => p.id)), 'other');
});

test('shortLink drops only the noise', () => {
  assert.equal(shortLink('https://www.sqlbolt.com/'), 'sqlbolt.com');
  assert.equal(shortLink('https://a.test/x/y?z=1'), 'a.test/x/y?z=1');
});

test('half-watched videos come first, then newest', () => {
  const list = [{ id: 1, by: 'b', at: 1 }, { id: 2, by: 'b', at: 3 }, { id: 3, by: 'b', at: 2, watch: { a: { s: 'watching' } } }];
  assert.deepEqual(sortVideos(list, ['a', 'b']).map(v => v.id), [3, 2, 1]);
});

test('removed steps are skipped and the rest keep their order', () => {
  assert.deepEqual(stepsOf({ steps: { x: { t: 'B', o: 2 }, y: null, z: { t: 'A', o: 1 } } }).map(s => s.t), ['A', 'B']);
  assert.deepEqual(stepsOf({}), []);
});

test('a goal shows only the prompts it has, learning first', () => {
  assert.deepEqual(promptsOf({ check: ' Review it ', learn: 'Teach me' }).map(p => [p.key, p.text]), [['learn', 'Teach me'], ['check', 'Review it']]);
  assert.deepEqual(promptsOf({ learn: '  ', check: null }), []);
  assert.deepEqual(promptsOf({}), []);
});

test('due dates use the local calendar day', () => {
  const now = new Date(2026, 11, 27, 23, 50);
  assert.equal(dueLabel('2026-12-27', now).text, 'Due today');
  assert.equal(dueLabel('2026-12-28', now).text, 'Due tomorrow');
  assert.equal(dueLabel('2027-01-03', now).text, '7 days left');
  assert.deepEqual(dueLabel('2026-12-26', now), { late: true, text: '1 day late' });
  assert.equal(dueLabel('', now), null);
});

test('ago and esc', () => {
  assert.equal(ago(0, 5 * 6e4), '5 min ago');
  assert.equal(ago(0, 30 * 36e5), 'yesterday');
  assert.equal(esc(`<b a="1">&'`), '&#60;b a=&#34;1&#34;&#62;&#38;&#39;');
});
