import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { isSocialAppEnabled, socialDisabledResponse } from '../../lib/social/flag.ts';
import { socialRedirectPath } from '../../lib/social/redirect.ts';
import { insertSocialNav } from '../../lib/social/nav.ts';
import { SocialError } from '../../lib/social/notices.ts';
import { createSocialService } from '../../lib/social/service.ts';
import { FileSocialStore, MemorySocialStore, resolveSocialDataFile } from '../../lib/social/store.ts';

const root = path.resolve(import.meta.dirname, '../..');

function clock() {
  let n = 0;
  return () => new Date(Date.UTC(2026, 0, 1, 0, 0, n++)).toISOString();
}

function room(handles = []) {
  return createSocialService({
    store: new MemorySocialStore(),
    moderatorHandles: new Set(handles),
    now: clock(),
  });
}

async function withFlag(value, check) {
  const previous = process.env.NEXT_PUBLIC_SOCIAL_APP_ENABLED;
  if (value === undefined) delete process.env.NEXT_PUBLIC_SOCIAL_APP_ENABLED;
  else process.env.NEXT_PUBLIC_SOCIAL_APP_ENABLED = value;
  try {
    await check();
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_SOCIAL_APP_ENABLED;
    else process.env.NEXT_PUBLIC_SOCIAL_APP_ENABLED = previous;
  }
}

function code(error) {
  assert.ok(error instanceof SocialError);
  return error.code;
}

test('the common room flag is off unless the value is exactly true', async () => {
  for (const value of [undefined, '', 'false', 'FALSE', 'TRUE', '1', ' true']) {
    await withFlag(value, () => {
      assert.equal(isSocialAppEnabled(), false);
      return Promise.resolve();
    });
  }
  await withFlag('true', async () => {
    assert.equal(isSocialAppEnabled(), true);
    assert.equal(socialDisabledResponse(), null);
  });
  await withFlag(undefined, async () => {
    const response = socialDisabledResponse();
    assert.equal(response.status, 404);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(await response.json(), { error: 'Not found' });
  });
});

test('redirects stay on the host the browser used', () => {
  assert.equal(socialRedirectPath('/social/profile', 'profile-saved'), '/social/profile?notice=profile-saved');
  assert.equal(socialRedirectPath('/social/posts/abc', 'posted').startsWith('/'), true);
  assert.equal(socialRedirectPath('https://example.test/phish', 'posted'), '/social');
  assert.equal(socialRedirectPath('//example.test', 'posted'), '/social');
});

test('the nav link is absent while the flag is off', () => {
  const links = [
    { l: 'Explore', h: '/explore' },
    { l: 'Salons', h: '/salons' },
    { l: 'Library', h: '/library' },
  ];
  assert.deepEqual(insertSocialNav(links, false), links);
  assert.equal(links.some((link) => link.h === '/social'), false);
  const enabled = insertSocialNav(links, true);
  assert.deepEqual(enabled.map((link) => link.h), ['/explore', '/salons', '/social', '/library']);
  assert.equal(links.length, 3);
});

test('profiles, notes, replies, reports, and the queue', async () => {
  const common = room(['host']);
  const ada = await common.createProfile({ displayName: 'Ada', handle: 'Ada', bio: 'Reads slowly.' });
  const host = await common.createProfile({ displayName: 'Host', handle: 'host', bio: '' });
  assert.equal(ada.profile.handle, 'ada');
  assert.equal((await common.viewer(ada.token)).profile.displayName, 'Ada');
  assert.equal((await common.viewer(host.token)).moderator, true);
  assert.equal((await common.viewer(ada.token)).moderator, false);

  const note = await common.createPost({ token: ada.token, body: 'What is a good question?' });
  await common.createPost({ token: host.token, body: 'A question you can sit with.' });
  const feed = await common.feed();
  assert.deepEqual(feed.map((post) => post.author.handle), ['host', 'ada']);
  assert.equal(feed[1].replyCount, 0);

  const reply = await common.createReply({ token: host.token, postId: note.id, body: 'Start with the text.' });
  const thread = await common.thread(note.id);
  assert.equal(thread.replies.length, 1);
  assert.equal(thread.replies[0].id, reply.id);
  assert.equal(thread.post.replyCount, 1);

  await assert.rejects(
    () => common.createReport({ token: ada.token, targetType: 'post', targetId: note.id, reason: 'spam', note: '' }),
    (error) => code(error) === 'own-content',
  );
  const report = await common.createReport({
    token: host.token,
    targetType: 'post',
    targetId: note.id,
    reason: 'spam',
    note: '',
  });
  assert.equal(report.postId, note.id);
  await assert.rejects(
    () => common.createReport({ token: host.token, targetType: 'post', targetId: note.id, reason: 'spam', note: '' }),
    (error) => code(error) === 'already-reported',
  );

  const queue = await common.openReports(host.token);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].reporterHandle, 'host');
  assert.equal(queue[0].authorHandle, 'ada');
  assert.equal(queue[0].excerpt, 'What is a good question?');
  await assert.rejects(
    () => common.openReports(ada.token),
    (error) => code(error) === 'not-allowed',
  );
  await assert.rejects(
    () => common.resolveReport({ token: ada.token, reportId: queue[0].id, action: 'hide' }),
    (error) => code(error) === 'not-allowed',
  );
  assert.ok(await common.thread(note.id));

  await common.resolveReport({ token: host.token, reportId: queue[0].id, action: 'hide' });
  assert.equal(await common.thread(note.id), null);
  assert.equal((await common.feed()).some((post) => post.id === note.id), false);
  assert.equal((await common.openReports(host.token)).length, 0);
  const profile = await common.profilePage('ada');
  assert.equal(profile.posts.some((post) => post.id === note.id), false);
});

test('dismissing a report leaves the note on the board', async () => {
  const common = room(['host']);
  const ada = await common.createProfile({ displayName: 'Ada', handle: 'ada', bio: '' });
  const host = await common.createProfile({ displayName: 'Host', handle: 'host', bio: '' });
  const note = await common.createPost({ token: ada.token, body: 'Still here.' });
  await common.createReport({ token: host.token, targetType: 'post', targetId: note.id, reason: 'off-topic', note: '' });
  const queue = await common.openReports(host.token);
  await common.resolveReport({ token: host.token, reportId: queue[0].id, action: 'dismiss' });
  assert.equal((await common.thread(note.id)).post.body, 'Still here.');
  assert.equal((await common.openReports(host.token)).length, 0);
});

test('hiding a reply leaves the note and drops that reply', async () => {
  const common = room(['host']);
  const ada = await common.createProfile({ displayName: 'Ada', handle: 'ada', bio: '' });
  const host = await common.createProfile({ displayName: 'Host', handle: 'host', bio: '' });
  const note = await common.createPost({ token: ada.token, body: 'A note.' });
  const reply = await common.createReply({ token: host.token, postId: note.id, body: 'A reply.' });
  await common.createReply({ token: ada.token, postId: note.id, body: 'Another reply.' });
  await common.createReport({ token: ada.token, targetType: 'reply', targetId: reply.id, reason: 'harassment', note: '' });
  const queue = await common.openReports(host.token);
  assert.equal(queue[0].targetType, 'reply');
  await common.resolveReport({ token: host.token, reportId: queue[0].id, action: 'hide' });
  const thread = await common.thread(note.id);
  assert.deepEqual(thread.replies.map((item) => item.body), ['Another reply.']);
  assert.equal((await common.feed())[0].id, note.id);
});

test('profile and note rules reject bad input', async () => {
  const common = room();
  const ada = await common.createProfile({ displayName: 'Ada', handle: 'ada', bio: '' });
  await assert.rejects(
    () => common.createProfile({ displayName: 'Other', handle: 'ada', bio: '' }),
    (error) => code(error) === 'duplicate-handle',
  );
  await assert.rejects(
    () => common.createProfile({ displayName: 'Mira', handle: 'mira', bio: '' }),
    (error) => code(error) === 'reserved-handle',
  );
  await assert.rejects(
    () => common.createProfile({ displayName: ' ', handle: 'new-name', bio: '' }),
    (error) => code(error) === 'invalid-name',
  );
  await assert.rejects(
    () => common.createPost({ token: undefined, body: 'Hello' }),
    (error) => code(error) === 'need-profile',
  );
  await assert.rejects(
    () => common.createPost({ token: ada.token, body: '   ' }),
    (error) => code(error) === 'invalid-body',
  );
  await assert.rejects(
    () => common.createReport({ token: ada.token, targetType: 'post', targetId: 'missing', reason: 'spam', note: '' }),
    (error) => code(error) === 'not-found',
  );
  const note = await common.createPost({ token: ada.token, body: 'Owned.' });
  const other = await common.createProfile({ displayName: 'Bea', handle: 'bea', bio: '' });
  await assert.rejects(
    () => common.createReport({ token: other.token, targetType: 'post', targetId: note.id, reason: 'other', note: 'short' }),
    (error) => code(error) === 'invalid-note',
  );
  await common.createReport({
    token: other.token,
    targetType: 'post',
    targetId: note.id,
    reason: 'other',
    note: 'It is off the board topic.',
  });
  await common.updateProfile({ token: ada.token, displayName: 'Ada L.', bio: 'Still reading.' });
  assert.equal((await common.profilePage('ada')).profile.displayName, 'Ada L.');
  await assert.rejects(
    () => common.updateProfile({ token: 'nope', displayName: 'Ada', bio: '' }),
    (error) => code(error) === 'need-profile',
  );
});

test('a full preview refuses another profile', async () => {
  const common = createSocialService({
    store: new MemorySocialStore(),
    now: clock(),
    limits: { profiles: 1 },
  });
  await common.createProfile({ displayName: 'Ada', handle: 'ada', bio: '' });
  await assert.rejects(
    () => common.createProfile({ displayName: 'Bea', handle: 'bea', bio: '' }),
    (error) => code(error) === 'full',
  );
});

test('the local file keeps the profile and not the session token', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'soe-social-'));
  const file = path.join(directory, 'social-app.json');
  const first = createSocialService({ store: new FileSocialStore(file), now: clock() });
  const ada = await first.createProfile({ displayName: 'Ada', handle: 'ada', bio: 'Local only.' });
  await first.createPost({ token: ada.token, body: 'Saved on this copy.' });
  const saved = await readFile(file, 'utf8');
  assert.equal(saved.includes(ada.token), false);
  assert.equal(saved.includes('tokenHash'), true);
  const second = createSocialService({ store: new FileSocialStore(file), now: clock() });
  assert.equal((await second.viewer(ada.token)).profile.bio, 'Local only.');
  assert.equal((await second.feed())[0].body, 'Saved on this copy.');
});

test('a custom data path cannot leave the local or temp directories', () => {
  const cwd = path.join(root, 'app');
  assert.equal(
    resolveSocialDataFile({ SOCIAL_APP_DATA_FILE: '/etc/passwd' }, cwd),
    path.join(cwd, '.local', 'social-app.json'),
  );
  const allowed = path.join(cwd, '.local', 'preview.json');
  assert.equal(resolveSocialDataFile({ SOCIAL_APP_DATA_FILE: allowed }, cwd), allowed);
});

test('routes and the live nav stay behind the flag', async () => {
  const nav = await readFile(path.join(root, 'components/PublicNav.tsx'), 'utf8');
  const primary = nav.slice(nav.indexOf('const PRIMARY_LINKS'), nav.indexOf('const NAV_LINKS'));
  const more = nav.slice(nav.indexOf('const NAV_LINKS'), nav.indexOf('const NAV_GROUPS'));
  assert.equal(primary.includes('/social'), false);
  assert.equal(more.includes('/social'), false);
  assert.match(nav, /insertSocialNav/);

  const guarded = [
    'app/social/layout.tsx',
    'app/api/social/profile/route.ts',
    'app/api/social/profile/sign-out/route.ts',
    'app/api/social/posts/route.ts',
    'app/api/social/posts/[id]/replies/route.ts',
    'app/api/social/reports/route.ts',
    'app/api/social/moderation/[id]/route.ts',
  ];
  for (const file of guarded) {
    const source = await readFile(path.join(root, file), 'utf8');
    assert.match(source, /isSocialAppEnabled|socialDisabledResponse/);
    assert.doesNotMatch(source, /miraTutor|republic-book-1\/mira/);
    assert.equal(source.includes('\u2014'), false);
    assert.equal(source.includes('\u2013'), false);
  }

  const example = await readFile(path.join(root, '.env.example'), 'utf8');
  assert.match(example, /^NEXT_PUBLIC_SOCIAL_APP_ENABLED=false$/m);
  assert.equal(example.includes('NEXT_PUBLIC_SOCIAL_APP_ENABLED=true'), false);
});
