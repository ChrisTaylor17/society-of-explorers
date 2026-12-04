import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { councilDisabledResponse, isCouncilAddonEnabled } from '../../lib/council/flag.ts';
import { CouncilError, councilNoticeCode, councilRedirectPath } from '../../lib/council/notices.ts';
import { createCouncilService } from '../../lib/council/service.ts';
import { FileCouncilStore, MemoryCouncilStore, resolveCouncilDataFile } from '../../lib/council/store.ts';
import { COUNCIL_THINKERS, remarksAreLabeled, writeCouncilRemarks } from '../../lib/council/thinkers.ts';
import { createSocialService } from '../../lib/social/service.ts';
import { MemorySocialStore } from '../../lib/social/store.ts';

const root = path.resolve(import.meta.dirname, '../..');
const NAMES = ['Socrates', 'Plato', 'Aristotle', 'Marcus Aurelius', 'Augustine', 'Nietzsche'];

function clock() {
  let n = 0;
  return () => new Date(Date.UTC(2026, 0, 1, 0, 0, n++)).toISOString();
}

async function withFlags(social, council, check) {
  const previousSocial = process.env.NEXT_PUBLIC_SOCIAL_APP_ENABLED;
  const previousCouncil = process.env.NEXT_PUBLIC_COUNCIL_ADDON_ENABLED;
  if (social === undefined) delete process.env.NEXT_PUBLIC_SOCIAL_APP_ENABLED;
  else process.env.NEXT_PUBLIC_SOCIAL_APP_ENABLED = social;
  if (council === undefined) delete process.env.NEXT_PUBLIC_COUNCIL_ADDON_ENABLED;
  else process.env.NEXT_PUBLIC_COUNCIL_ADDON_ENABLED = council;
  try {
    await check();
  } finally {
    if (previousSocial === undefined) delete process.env.NEXT_PUBLIC_SOCIAL_APP_ENABLED;
    else process.env.NEXT_PUBLIC_SOCIAL_APP_ENABLED = previousSocial;
    if (previousCouncil === undefined) delete process.env.NEXT_PUBLIC_COUNCIL_ADDON_ENABLED;
    else process.env.NEXT_PUBLIC_COUNCIL_ADDON_ENABLED = previousCouncil;
  }
}

function code(error) {
  assert.ok(error instanceof CouncilError);
  return error.code;
}

function room() {
  return createSocialService({
    store: new MemorySocialStore(),
    moderatorHandles: new Set(['host']),
    now: clock(),
  });
}

function councilFor(social, store = new MemoryCouncilStore(), writer) {
  return createCouncilService({
    store,
    now: clock(),
    writer,
    posts: {
      async read(postId) {
        const thread = await social.thread(postId);
        return thread ? { body: thread.post.body } : null;
      },
    },
  });
}

test('the council flag stays off unless both flags are exactly true', async () => {
  for (const social of [undefined, '', 'false', 'TRUE', 'true']) {
    for (const council of [undefined, '', 'false', 'TRUE', '1', ' true']) {
      if (social === 'true' && council === 'true') continue;
      await withFlags(social, council, () => {
        assert.equal(isCouncilAddonEnabled(), false);
        return Promise.resolve();
      });
    }
  }
  await withFlags('true', 'true', async () => {
    assert.equal(isCouncilAddonEnabled(), true);
    assert.equal(councilDisabledResponse(), null);
  });
  await withFlags(undefined, 'true', async () => {
    assert.equal(isCouncilAddonEnabled(), false);
    const response = councilDisabledResponse();
    assert.equal(response.status, 404);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(await response.json(), { error: 'Not found' });
  });
  await withFlags('true', undefined, async () => {
    const response = councilDisabledResponse();
    assert.equal(response.status, 404);
  });
});

test('readings are labeled AI interpretations of the public-domain roster', () => {
  assert.deepEqual(
    COUNCIL_THINKERS.map((thinker) => thinker.name),
    NAMES,
  );
  const remarks = writeCouncilRemarks('What is a good question?');
  assert.equal(remarksAreLabeled(remarks), true);
  assert.deepEqual(
    remarks.map((remark) => remark.name),
    NAMES,
  );
  for (const remark of remarks) {
    assert.equal(remark.label, 'AI interpretation');
    assert.match(remark.body, new RegExp(`An AI interpretation of ${remark.name}, not the historical person`));
    assert.match(remark.body, /What is a good question\?/);
    assert.equal(remark.body.includes('\u2014'), false);
    assert.equal(remark.body.includes('\u2013'), false);
    assert.equal(/\bI am\b/.test(remark.body), false);
  }
  const long = writeCouncilRemarks(`${'A very long note. '.repeat(80)}\u2014 still a note`);
  assert.equal(remarksAreLabeled(long), true);
  assert.equal(long.some((remark) => remark.body.includes('\u2014')), false);
});

test('asking the council leaves the note, replies, reports, and feed alone', async () => {
  const social = room();
  const ada = await social.createProfile({ displayName: 'Ada', handle: 'ada', bio: 'Reads slowly.' });
  const host = await social.createProfile({ displayName: 'Host', handle: 'host', bio: '' });
  const note = await social.createPost({ token: ada.token, body: 'What is a good question?' });
  const reply = await social.createReply({ token: host.token, postId: note.id, body: 'Start with the text.' });
  await social.createReport({
    token: host.token,
    targetType: 'post',
    targetId: note.id,
    reason: 'spam',
    note: '',
  });

  const store = new MemoryCouncilStore();
  const council = councilFor(social, store);
  const sitting = await council.ask({ postId: note.id, askedById: ada.profile.id });
  assert.deepEqual(
    sitting.remarks.map((remark) => remark.name),
    NAMES,
  );
  const again = await council.ask({ postId: note.id, askedById: host.profile.id });
  assert.equal(again.id, sitting.id);
  assert.equal(store.data.sittings.length, 1);

  const thread = await social.thread(note.id);
  assert.equal(thread.post.body, 'What is a good question?');
  assert.equal(thread.post.replyCount, 1);
  assert.equal(thread.replies[0].id, reply.id);
  assert.deepEqual(
    (await social.feed()).map((post) => post.id),
    [note.id],
  );
  assert.equal((await social.openReports(host.token)).length, 1);
  assert.equal((await social.profilePage('ada')).profile.displayName, 'Ada');

  await social.createReply({ token: host.token, postId: note.id, body: 'Still open.' });
  await social.createPost({ token: ada.token, body: 'Another note, with the council already on.' });
  assert.equal((await social.thread(note.id)).replies.length, 2);
  assert.equal((await social.feed()).length, 2);
  assert.equal((await council.remarksFor(note.id)).id, sitting.id);
});

test('a failed reading does not block a later reply, report, or post', async () => {
  const social = room();
  const ada = await social.createProfile({ displayName: 'Ada', handle: 'ada', bio: '' });
  const host = await social.createProfile({ displayName: 'Host', handle: 'host', bio: '' });
  const note = await social.createPost({ token: ada.token, body: 'Hold this thought.' });
  const store = new MemoryCouncilStore();
  const council = councilFor(social, store, () => {
    throw new Error('the reading failed');
  });

  await assert.rejects(
    () => council.ask({ postId: note.id, askedById: ada.profile.id }),
    (error) => code(error) === 'council-quiet',
  );
  assert.equal(store.data.sittings.length, 0);
  assert.equal(councilNoticeCode(new Error('the reading failed')), 'council-quiet');
  assert.equal(await council.remarksFor(note.id), null);

  const reply = await social.createReply({ token: host.token, postId: note.id, body: 'The note is still here.' });
  const report = await social.createReport({
    token: ada.token,
    targetType: 'reply',
    targetId: reply.id,
    reason: 'off-topic',
    note: '',
  });
  const next = await social.createPost({ token: ada.token, body: 'Posting still works.' });
  assert.equal((await social.thread(note.id)).post.body, 'Hold this thought.');
  assert.equal((await social.feed()).length, 2);
  assert.equal((await social.openReports(host.token))[0].postId, report.postId);
  assert.equal(next.body, 'Posting still works.');
});

test('a failed note lookup stays on the note', async () => {
  const social = room();
  const ada = await social.createProfile({ displayName: 'Ada', handle: 'ada', bio: '' });
  const note = await social.createPost({ token: ada.token, body: 'Still on the board.' });
  const council = createCouncilService({
    store: new MemoryCouncilStore(),
    now: clock(),
    posts: {
      async read() {
        throw new Error('the board could not be read');
      },
    },
  });

  await assert.rejects(
    () => council.ask({ postId: note.id, askedById: ada.profile.id }),
    (error) => code(error) === 'council-quiet',
  );
  await assert.rejects(
    () => council.remarksFor(note.id),
    (error) => code(error) === 'council-quiet',
  );
  assert.equal(
    councilRedirectPath(councilNoticeCode(new Error('the board could not be read')), note.id),
    `/social/posts/${note.id}`,
  );
  assert.equal((await social.thread(note.id)).post.body, 'Still on the board.');
  assert.equal((await social.feed()).map((post) => post.id).join(','), note.id);
  await social.createReply({ token: ada.token, postId: note.id, body: 'The reply still posts.' });
  assert.equal((await social.thread(note.id)).replies.length, 1);
});

test('a missing or hidden note gets no reading', async () => {
  const social = room();
  const ada = await social.createProfile({ displayName: 'Ada', handle: 'ada', bio: '' });
  const host = await social.createProfile({ displayName: 'Host', handle: 'host', bio: '' });
  const note = await social.createPost({ token: ada.token, body: 'Visible for a moment.' });
  const report = await social.createReport({
    token: host.token,
    targetType: 'post',
    targetId: note.id,
    reason: 'spam',
    note: '',
  });
  await social.resolveReport({ token: host.token, reportId: (await social.openReports(host.token))[0].id, action: 'hide' });
  const store = new MemoryCouncilStore();
  const council = councilFor(social, store);
  await assert.rejects(
    () => council.ask({ postId: note.id, askedById: ada.profile.id }),
    (error) => code(error) === 'not-found',
  );
  await assert.rejects(
    () => council.ask({ postId: report.postId, askedById: 'not-a-profile' }),
    (error) => code(error) === 'need-profile',
  );
  assert.equal(store.data.sittings.length, 0);
  assert.equal(await council.remarksFor(note.id), null);
  assert.equal(councilRedirectPath('not-found', note.id), '/social');
  assert.equal(councilRedirectPath('need-profile', note.id), '/social/profile');
  assert.equal(councilRedirectPath('council-quiet', note.id), `/social/posts/${note.id}`);
});

test('an unlabeled reading is refused and the board stays put', async () => {
  const social = room();
  const ada = await social.createProfile({ displayName: 'Ada', handle: 'ada', bio: '' });
  const note = await social.createPost({ token: ada.token, body: 'A plain note.' });
  const store = new MemoryCouncilStore();
  const council = councilFor(social, store, () => [
    { thinkerId: 'socrates', name: 'Socrates', label: 'AI interpretation', body: 'I am Socrates.' },
  ]);
  await assert.rejects(
    () => council.ask({ postId: note.id, askedById: ada.profile.id }),
    (error) => code(error) === 'council-quiet',
  );
  assert.equal(store.data.sittings.length, 0);
  assert.equal((await social.feed())[0].body, 'A plain note.');
});

test('the council file is separate from the common room file', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'soe-council-'));
  const social = createSocialService({
    store: new MemorySocialStore(),
    now: clock(),
  });
  const ada = await social.createProfile({ displayName: 'Ada', handle: 'ada', bio: '' });
  const note = await social.createPost({ token: ada.token, body: 'Stored apart.' });
  const file = path.join(directory, 'council-addon.json');
  const council = createCouncilService({
    store: new FileCouncilStore(file),
    now: clock(),
    posts: {
      async read(postId) {
        const thread = await social.thread(postId);
        return thread ? { body: thread.post.body } : null;
      },
    },
  });
  await council.ask({ postId: note.id, askedById: ada.profile.id });
  const saved = await readFile(file, 'utf8');
  assert.equal(saved.includes(ada.token), false);
  assert.match(saved, /AI interpretation/);
  assert.equal(saved.includes('\u2014'), false);
  const reopened = createCouncilService({
    store: new FileCouncilStore(file),
    now: clock(),
    posts: {
      async read() {
        return { body: note.body };
      },
    },
  });
  assert.equal((await reopened.remarksFor(note.id)).remarks.length, NAMES.length);

  await writeFile(file, '{', 'utf8');
  await assert.rejects(() => reopened.remarksFor(note.id), (error) => code(error) === 'unavailable');
  assert.equal(councilNoticeCode(new CouncilError('unavailable')), 'council-quiet');
  const posted = await social.createPost({ token: ada.token, body: 'The board still takes notes.' });
  assert.equal(posted.body, 'The board still takes notes.');
});

test('a custom council path cannot leave the local or temp directories', () => {
  const cwd = path.join(root, 'app');
  assert.equal(
    resolveCouncilDataFile({ COUNCIL_ADDON_DATA_FILE: '/etc/passwd' }, cwd),
    path.join(cwd, '.local', 'council-addon.json'),
  );
  const allowed = path.join(cwd, '.local', 'council-addon.json');
  assert.equal(resolveCouncilDataFile({ COUNCIL_ADDON_DATA_FILE: allowed }, cwd), allowed);
});

test('the common room keeps working with the council wired only as an add-on', async () => {
  const untouched = [
    'lib/social/service.ts',
    'lib/social/store.ts',
    'app/api/social/posts/route.ts',
    'app/api/social/posts/[id]/replies/route.ts',
    'app/api/social/reports/route.ts',
    'app/api/social/profile/route.ts',
    'app/social/page.tsx',
    'app/social/moderation/page.tsx',
  ];
  for (const file of untouched) {
    const source = await readFile(path.join(root, file), 'utf8');
    assert.equal(source.toLowerCase().includes('council'), false, file);
  }

  const notePage = await readFile(path.join(root, 'app/social/posts/[id]/page.tsx'), 'utf8');
  assert.match(notePage, /isCouncilAddonEnabled\(\)/);
  const route = await readFile(path.join(root, 'app/api/social/posts/[id]/council/route.ts'), 'utf8');
  assert.match(route, /councilDisabledResponse\(\)/);
  assert.doesNotMatch(route, /createPost|createReply|createReport|resolveReport/);
  assert.doesNotMatch(route, /miraTutor|stripe|supabase/i);
  assert.equal(route.includes('\u2014'), false);

  const example = await readFile(path.join(root, '.env.example'), 'utf8');
  assert.match(example, /^NEXT_PUBLIC_COUNCIL_ADDON_ENABLED=false$/m);
  assert.equal(example.includes('NEXT_PUBLIC_COUNCIL_ADDON_ENABLED=true'), false);
  assert.match(example, /^NEXT_PUBLIC_SOCIAL_APP_ENABLED=false$/m);
});
