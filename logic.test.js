import test from 'node:test';
import assert from 'node:assert/strict';
import { ago, capture, dueLabel, esc, formatTime, parseTime, parseYouTube, sortVideos, splitLinks, stepsOf, videoGroup, videoUrl } from './logic.js';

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

test('a video moves from next to waiting to finished', () => {
  const v = { watch: {} };
  assert.equal(videoGroup(v, 'a', 'b'), 'next');
  v.watch.b = { s: 'done' };
  assert.equal(videoGroup(v, 'a', 'b'), 'next');
  v.watch = { a: { s: 'done' }, b: { s: 'watching' } };
  assert.equal(videoGroup(v, 'a', 'b'), 'waiting');
  assert.equal(videoGroup(v, 'a', null), 'finished');
  v.watch.b.s = 'done';
  assert.equal(videoGroup(v, 'a', 'b'), 'finished');
});

test('half-watched videos come first, then newest', () => {
  const list = [{ id: 1, at: 1 }, { id: 2, at: 3 }, { id: 3, at: 2, watch: { a: { s: 'watching' } } }];
  assert.deepEqual(sortVideos(list, 'a').map(v => v.id), [3, 2, 1]);
});

test('removed steps are skipped and the rest keep their order', () => {
  assert.deepEqual(stepsOf({ steps: { x: { t: 'B', o: 2 }, y: null, z: { t: 'A', o: 1 } } }).map(s => s.t), ['A', 'B']);
  assert.deepEqual(stepsOf({}), []);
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
