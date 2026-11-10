/* Shared specs for Musa AI's pure helpers.
   Runs unchanged in Node (tests/run.mjs) and in the browser (tests/unit.html).
   `api` is whatever object exposes the functions from src/js/00-pure.js. */
function musaSpecs(api, test, assert) {
  const {
    esc, utf8Len, metaOf, sigOf, buildIndex, mergeStore,
    fitChatForCloud, nextMidnight, relativeTime,
  } = api;

  test('esc escapes HTML-significant characters', () => {
    assert.equal(esc('<a href="x">&</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
    assert.equal(esc('plain'), 'plain');
  });

  test('utf8Len counts bytes, not UTF-16 units', () => {
    assert.equal(utf8Len('abc'), 3);
    assert.equal(utf8Len('é'), 2);
    assert.equal(utf8Len('😀'), 4);
  });

  test('metaOf ignores rows without an id', () => {
    assert.equal(metaOf(null), null);
    assert.equal(metaOf({}), null);
    assert.equal(metaOf({ id: '' }), null);
  });

  test('metaOf keeps index fields and never the body', () => {
    const m = metaOf({
      id: 'c1', title: 'Hello', ts: '2026-01-01T00:00:00Z', updatedAt: '5',
      msgs: [{ text: 'a' }, { text: 'b' }], branches: [{}], pinned: 1, body: 'secret',
    });
    assert.equal(m.id, 'c1');
    assert.equal(m.updatedAt, 5);
    assert.equal(m.msgCount, 2);
    assert.equal(m.hasBranches, true);
    assert.equal(m.pinned, true);
    assert.equal(m.folder, null);
    assert.equal(m.body, undefined, 'bodies must never enter the cloud index');
  });

  test('sigOf is stable and changes with metadata', () => {
    const a = { id: 'c1', title: 'A', updatedAt: 1 };
    const b = { id: 'c1', title: 'A', updatedAt: 1 };
    assert.equal(sigOf(a), sigOf(b));
    assert.notEqual(sigOf(a), sigOf({ ...a, title: 'B' }));
    assert.equal(sigOf(null), '');
  });

  test('buildIndex stamps a version and keeps tombstones/folders', () => {
    const idx = buildIndex({
      updatedAt: 123, deleted: ['gone'], folders: [{ id: 'f1' }],
      chats: [{ id: 'a' }, {}, { id: 'b' }],
    });
    assert.equal(idx.v, 2);
    assert.equal(idx.updatedAt, 123);
    assert.equal(idx.chats.length, 2, 'invalid chats are filtered');
    assert.deepEqual(idx.deleted, ['gone']);
    assert.deepEqual(idx.folders, [{ id: 'f1' }]);
  });

  test('mergeStore lets the newer copy win', () => {
    const local = { chats: [{ id: 'a', title: 'old', updatedAt: 10 }] };
    const remote = { chats: [{ id: 'a', title: 'new', updatedAt: 20 }] };
    assert.equal(mergeStore(local, remote).chats[0].title, 'new');

    const localNew = { chats: [{ id: 'a', title: 'local-new', updatedAt: 30 }] };
    assert.equal(mergeStore(localNew, remote).chats[0].title, 'local-new');
  });

  test('mergeStore unions tombstones so a delete on either side wins', () => {
    const local = { chats: [{ id: 'a', updatedAt: 1 }, { id: 'keep', updatedAt: 1 }], deleted: [] };
    const remote = { chats: [{ id: 'a', updatedAt: 99 }], deleted: ['a'] };
    const merged = mergeStore(local, remote);
    assert.deepEqual(merged.chats.map(c => c.id), ['keep']);
    assert.ok(merged.deleted.includes('a'));
  });

  test('mergeStore unions folders and tolerates junk', () => {
    const merged = mergeStore(
      { chats: 'nope', folders: [{ id: 'f1', name: 'One' }] },
      { chats: null, folders: [{ id: 'f2', name: 'Two' }] },
    );
    assert.deepEqual(merged.chats, []);
    assert.deepEqual(merged.folders.map(f => f.id).sort(), ['f1', 'f2']);
  });

  test('fitChatForCloud returns small chats untouched', () => {
    const chat = { id: 'c1', msgs: [{ text: 'hi' }] };
    assert.equal(fitChatForCloud(chat), chat, 'same reference for the common case');
    assert.equal(fitChatForCloud(null), null);
  });

  test('fitChatForCloud strips old inline images but keeps the newest', () => {
    const big = 'data:image/png;base64,' + 'x'.repeat(300 * 1024);
    const chat = {
      id: 'c1',
      msgs: [
        { text: 'old', img: big },
        { text: 'new', image: { url: big } },
      ],
    };
    const copy = fitChatForCloud(chat);
    assert.equal(copy.msgs[0].img, '', 'oldest image is dropped from the cloud copy');
    assert.equal(copy.msgs[1].image.url, big, 'newest image survives');
    assert.equal(chat.msgs[0].img, big, 'the local original is not mutated');
  });

  test('fitChatForCloud truncates an oversized text thread to the newest 60', () => {
    const msgs = [];
    for (let i = 0; i < 100; i++) msgs.push({ text: 'm' + i + '-' + 'x'.repeat(8 * 1024) });
    const copy = fitChatForCloud({ id: 'c1', msgs });
    assert.equal(copy.msgs.length, 60);
    assert.equal(copy.truncated, true);
    assert.equal(copy.msgs[59].text.slice(0, 3), 'm99');
  });

  test('nextMidnight is the next UTC midnight', () => {
    const now = Date.now();
    const n = nextMidnight();
    assert.ok(n > now, 'must be in the future');
    assert.ok(n - now <= 24 * 60 * 60 * 1000 + 1000, 'within a day');
    const d = new Date(n);
    assert.equal(d.getUTCHours(), 0);
    assert.equal(d.getUTCMinutes(), 0);
    assert.equal(d.getUTCSeconds(), 0);
  });

  test('relativeTime buckets ages', () => {
    const ago = ms => new Date(Date.now() - ms).toISOString();
    assert.equal(relativeTime(new Date().toISOString()), 'Just now');
    assert.equal(relativeTime(ago(5 * 60 * 1000)), '5m ago');
    assert.equal(relativeTime(ago(3 * 60 * 60 * 1000)), '3h ago');
    assert.equal(relativeTime(ago(2 * 24 * 60 * 60 * 1000)), '2d ago');
    assert.ok(!relativeTime(ago(30 * 24 * 60 * 60 * 1000)).includes('ago'));
  });
}
