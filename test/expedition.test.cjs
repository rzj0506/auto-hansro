'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const C = require('../src/ro-survivors-helper.user.js');
const native = require('./fixtures/native-stages.json');
const stages = cleared => native.stages.map((s, index) => ({ ...s, index, locked: false, cleared: cleared.includes(s.id) }));
const config = patch => C.validateConfig({ progression: true, expeditionLap: 4, expedition: 'payon_cave', ...patch });
const laps = Array.from({ length: 6 }, (_, i) => ({ lap: i + 1, locked: false }));

test('HANS and Jerry stage IDs follow the native order and share six lap labels', () => {
  // HANS 0.14.0 chapter two IDs followed by the three Jerry chapter three IDs.
  assert.deepEqual(C.STAGES.map(s => s[0]), [...native.stages.map(s => s.id), 'c2_gef', 'c2_clock', 'c2_abyss', 'c2_glast', 'c2_nif', 'c3_amatsu', 'c3_gefenia', 'c3_thor', 'c3_thanatos']);
  assert.equal(native.config.max, 6); assert.deepEqual(C.LAP_LABELS, native.config.label);
  assert.deepEqual(C.LAP_SUFFIXES, native.config.suffix);
  assert.equal(native.stages.find(s => s.id === 'prt_castle').storyOnly, true);
  assert.deepEqual(native.stages.filter(s => s.special).map(s => s.id), ['xmas', 'louyang']);
});

test('legacy settings keep fixed farming; laps four to six and future native tabs survive config round trips', () => {
  assert.equal(C.validateConfig({ repeat: true }).progression, false);
  for (const lap of [1, 2, 3, 4, 5, 6, 7]) assert.equal(C.validateConfig(JSON.parse(JSON.stringify({ expeditionLap: lap, progression: true }))).expeditionLap, lap);
  for (const lap of [0, -1, 1.1, 100, Infinity, 'not-a-lap']) assert.equal(C.validateConfig({ expeditionLap: lap }).expeditionLap, 1);
});

test('legacy named Thanatos targets resolve before visiting the third chapter', () => {
  for (const name of ['達納托斯之塔・中元鬼門祭', 'Torre de Thanatos: Festival de los Fantasmas', 'Thanatos Tower: Ghost Festival']) {
    assert.equal(C.validateConfig({ expedition: 'name:' + name }).expedition, 'c3_thanatos');
  }
  assert.equal(C.validateConfig({ expedition: 'name:新地圖' }).expedition, 'name:新地圖');
});

test('uncleared map is retried even when later maps are unlocked; fixed farming always retains its map', () => {
  const list = stages([]);
  assert.equal(C.nextExpedition(list, config(), laps).stage.id, 'payon_cave');
  assert.equal(C.nextExpedition(stages(['payon_cave']), config({ progression: false }), laps).stage.id, 'payon_cave');
  assert.equal(C.nextExpedition(list, config({ repeat: false }), laps).stage.id, 'payon_cave');
});

test('later laps skip story-only castle; first lap retains the story map', () => {
  const list = stages(['payon_cave']);
  assert.equal(C.nextExpedition(list, config(), laps).stage.id, 'orcs');
  assert.equal(C.nextExpedition(list, config({ expeditionLap: 1 }), laps).stage.id, 'prt_castle');
  assert.equal(C.nextExpedition(list, config({ expedition: 'prt_castle' }), laps).stage.id, 'orcs');
});

test('already cleared maps are skipped, but a locked next target is retained rather than bypassed', () => {
  const list = stages(['payon_cave', 'orcs']); list.find(s => s.id === 'pyramid').locked = true;
  const result = C.nextExpedition(list, config(), laps);
  assert.equal(result.stage.id, 'pyramid'); assert.equal(result.stage.locked, true);
});

test('new special maps follow maze in native order before crossing laps', () => {
  assert.equal(C.nextExpedition(stages(['maze']), config({ expedition: 'maze' }), laps).stage.id, 'xmas');
  assert.equal(C.nextExpedition(stages(['xmas']), config({ expedition: 'xmas' }), laps).stage.id, 'louyang');
});

test('completing the selected tail switches to the first map of the next unlocked lap', () => {
  const result = C.nextExpedition(stages(['louyang']), config({ expedition: 'louyang' }), laps);
  assert.equal(result.type, 'lap'); assert.equal(result.lap, 5); assert.equal(result.stage.id, 'prontera');
});

test('absent or disabled next lap waits, the last lap repeats its final map, and a future native seventh lap can continue', () => {
  const list = stages(['louyang']);
  assert.equal(C.nextExpedition(list, config({ expedition: 'louyang' }), laps.slice(0, 4)).type, 'wait');
  assert.equal(C.nextExpedition(list, config({ expedition: 'louyang' }), laps.map(l => ({ ...l, locked: l.lap === 5 }))).type, 'wait');
  const final = C.nextExpedition(stages(['maze', 'xmas', 'louyang']), config({ expedition: 'maze', expeditionLap: 6 }), laps);
  assert.equal(final.type, 'repeat-final');
  assert.equal(final.stage.id, 'louyang');
  const uncleared = C.nextExpedition(stages(['xmas']), config({ expedition: 'xmas', expeditionLap: 6 }), laps);
  assert.equal(uncleared.type, 'stage');
  assert.equal(uncleared.stage.id, 'louyang');
  assert.equal(C.nextExpedition(list, config({ expedition: 'louyang', expeditionLap: 6 }), [...laps, { lap: 7 }]).lap, 7);
});

test('unknown map or empty native list never advances, and unknown clear state never counts as victory', () => {
  assert.equal(C.nextExpedition([], config(), laps).type, 'wait');
  assert.equal(C.nextExpedition(stages([]), config({ expedition: 'missing' }), laps).type, 'wait');
  const list = stages([]); delete list.find(s => s.id === 'payon_cave').cleared;
  assert.equal(C.nextExpedition(list, config(), laps).stage.id, 'payon_cave');
});

test('only explicit native gear-score failures trigger farming, with other unmet requirements excluded', () => {
  for (const text of ['✗ 裝備分數 8000（目前 7000）', '装备评分 8000', '✗ 戰力 8000（目前 7000）', '战力门槛 8000', 'GS: 8000', 'Gearscore 8000 (you have 7000)', 'Gearscore 8000 (você tem 7000)']) assert.equal(C.gearOnlyBlocked([text]), true);
  for (const failed of [[], ['Job Lv 50'], ['裝備分數 8000', '打倒 MVP'], ['Gearscore 8000', '完成劇情']]) assert.equal(C.gearOnlyBlocked(failed), false);
});

test('farming prefers the current cleared map and excludes locked, uncleared, later and story stages', () => {
  const list = stages(['payon', 'payon_cave', 'prt_castle', 'orcs']);
  assert.equal(C.chooseFarmStage(list, 'pyramid', 'payon_cave').id, 'payon_cave');
  list.find(s => s.id === 'payon_cave').locked = true;
  assert.equal(C.chooseFarmStage(list, 'pyramid', 'payon_cave').id, 'orcs');
  assert.equal(C.chooseFarmStage(list, 'orcs', 'missing').id, 'payon');
  assert.equal(C.chooseFarmStage(list, 'prontera'), null);
  assert.equal(C.chooseFarmStage(list, 'unknown'), null);
  assert.equal(C.chooseFarmStage(list, null, 'orcs').id, 'orcs');
});
