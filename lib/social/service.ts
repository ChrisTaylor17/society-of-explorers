import { randomUUID } from 'node:crypto';
import { SocialError } from './notices';
import type { SocialStore } from './store';
import {
  cleanBody,
  excerpt,
  hashSessionToken,
  newSessionToken,
  optionalBio,
  requireBody,
  requireDisplayName,
  requireHandle,
  tokenMatches,
} from './text';
import {
  LIMITS,
  REPORT_REASONS,
  type PostRecord,
  type PostView,
  type ProfileRecord,
  type ProfileView,
  type ReplyRecord,
  type ReplyView,
  type ReportReason,
  type ReportRecord,
  type ReportView,
  type SocialData,
  type SocialLimits,
  type Viewer,
} from './types';

export type SocialServiceOptions = {
  store: SocialStore;
  moderatorHandles?: ReadonlySet<string>;
  now?: () => string;
  limits?: Partial<SocialLimits>;
};

export type SocialService = ReturnType<typeof createSocialService>;

export function moderatorHandleSet(raw: string | undefined): Set<string> {
  const handles = new Set<string>();
  if (!raw) return handles;
  for (const part of raw.split(',')) {
    try {
      handles.add(requireHandle(part));
    } catch {
      // Skip a bad entry so one typo does not turn the queue off.
    }
    if (handles.size >= 20) break;
  }
  return handles;
}

export function createSocialService(options: SocialServiceOptions) {
  const store = options.store;
  const moderators = options.moderatorHandles ?? new Set<string>();
  const now = options.now ?? (() => new Date().toISOString());
  const limits: SocialLimits = { ...LIMITS, ...options.limits };

  function toProfile(profile: ProfileRecord): ProfileView {
    return {
      id: profile.id,
      handle: profile.handle,
      displayName: profile.displayName,
      bio: profile.bio,
      createdAt: profile.createdAt,
    };
  }

  function author(data: SocialData, authorId: string): ProfileView | null {
    const profile = data.profiles.find((item) => item.id === authorId);
    return profile ? toProfile(profile) : null;
  }

  function visibleReplyCount(data: SocialData, postId: string): number {
    return data.replies.filter((reply) => reply.postId === postId && !reply.hiddenAt).length;
  }

  function toPost(data: SocialData, post: PostRecord): PostView | null {
    const profile = author(data, post.authorId);
    if (!profile) return null;
    return {
      id: post.id,
      body: post.body,
      createdAt: post.createdAt,
      author: profile,
      replyCount: visibleReplyCount(data, post.id),
    };
  }

  function toReply(data: SocialData, reply: ReplyRecord): ReplyView | null {
    const profile = author(data, reply.authorId);
    if (!profile) return null;
    return {
      id: reply.id,
      postId: reply.postId,
      body: reply.body,
      createdAt: reply.createdAt,
      author: profile,
    };
  }

  function byNewest<T extends { createdAt: string; id: string }>(left: T, right: T): number {
    if (left.createdAt !== right.createdAt) return left.createdAt < right.createdAt ? 1 : -1;
    return left.id < right.id ? 1 : -1;
  }

  function byOldest<T extends { createdAt: string; id: string }>(left: T, right: T): number {
    return -byNewest(left, right);
  }

  function signedIn(data: SocialData, token: string | undefined): ProfileRecord {
    if (!token) throw new SocialError('need-profile');
    const profile = data.profiles.find((item) => tokenMatches(token, item.tokenHash));
    if (!profile) throw new SocialError('need-profile');
    return profile;
  }

  function assertModerator(profile: ProfileRecord) {
    if (!moderators.has(profile.handle)) throw new SocialError('not-allowed');
  }

  return {
    async viewer(token: string | undefined): Promise<Viewer | null> {
      if (!token) return null;
      const data = await store.read();
      const profile = data.profiles.find((item) => tokenMatches(token, item.tokenHash));
      if (!profile) return null;
      return { profile: toProfile(profile), moderator: moderators.has(profile.handle) };
    },

    async createProfile(input: { displayName: string; handle: string; bio: string }) {
      const displayName = requireDisplayName(input.displayName);
      const handle = requireHandle(input.handle);
      const bio = optionalBio(input.bio);
      const token = newSessionToken();
      const profile = await store.update((data) => {
        if (data.profiles.length >= limits.profiles) throw new SocialError('full');
        if (data.profiles.some((item) => item.handle === handle)) throw new SocialError('duplicate-handle');
        const created: ProfileRecord = {
          id: randomUUID(),
          handle,
          displayName,
          bio,
          tokenHash: hashSessionToken(token),
          createdAt: now(),
        };
        data.profiles.push(created);
        return created;
      });
      return { token, profile: toProfile(profile) };
    },

    async updateProfile(input: { token: string | undefined; displayName: string; bio: string }) {
      const displayName = requireDisplayName(input.displayName);
      const bio = optionalBio(input.bio);
      const profile = await store.update((data) => {
        const current = signedIn(data, input.token);
        current.displayName = displayName;
        current.bio = bio;
        return current;
      });
      return toProfile(profile);
    },

    async profilePage(handle: string) {
      let normalized: string;
      try {
        normalized = requireHandle(handle);
      } catch {
        return null;
      }
      const data = await store.read();
      const profile = data.profiles.find((item) => item.handle === normalized);
      if (!profile) return null;
      const posts = data.posts
        .filter((post) => post.authorId === profile.id && !post.hiddenAt)
        .sort(byNewest)
        .flatMap((post) => {
          const view = toPost(data, post);
          return view ? [view] : [];
        });
      return { profile: toProfile(profile), posts };
    },

    async feed() {
      const data = await store.read();
      return data.posts
        .filter((post) => !post.hiddenAt)
        .sort(byNewest)
        .slice(0, limits.feed)
        .flatMap((post) => {
          const view = toPost(data, post);
          return view ? [view] : [];
        });
    },

    async createPost(input: { token: string | undefined; body: string }) {
      const body = requireBody(input.body);
      return store.update((data) => {
        const profile = signedIn(data, input.token);
        if (data.posts.length >= limits.posts) throw new SocialError('full');
        if (data.posts.filter((post) => post.authorId === profile.id).length >= limits.postsPerProfile) {
          throw new SocialError('full');
        }
        const post: PostRecord = {
          id: randomUUID(),
          authorId: profile.id,
          body,
          createdAt: now(),
          hiddenAt: null,
        };
        data.posts.push(post);
        const view = toPost(data, post);
        if (!view) throw new SocialError('unavailable');
        return view;
      });
    },

    async thread(postId: string) {
      const data = await store.read();
      const post = data.posts.find((item) => item.id === postId && !item.hiddenAt);
      if (!post) return null;
      const view = toPost(data, post);
      if (!view) return null;
      const replies = data.replies
        .filter((reply) => reply.postId === post.id && !reply.hiddenAt)
        .sort(byOldest)
        .flatMap((reply) => {
          const replyView = toReply(data, reply);
          return replyView ? [replyView] : [];
        });
      return { post: view, replies };
    },

    async createReply(input: { token: string | undefined; postId: string; body: string }) {
      const body = requireBody(input.body);
      return store.update((data) => {
        const profile = signedIn(data, input.token);
        const post = data.posts.find((item) => item.id === input.postId && !item.hiddenAt);
        if (!post) throw new SocialError('not-found');
        if (data.replies.length >= limits.replies) throw new SocialError('full');
        if (data.replies.filter((reply) => reply.authorId === profile.id).length >= limits.repliesPerProfile) {
          throw new SocialError('full');
        }
        const reply: ReplyRecord = {
          id: randomUUID(),
          postId: post.id,
          authorId: profile.id,
          body,
          createdAt: now(),
          hiddenAt: null,
        };
        data.replies.push(reply);
        const view = toReply(data, reply);
        if (!view) throw new SocialError('unavailable');
        return view;
      });
    },

    async createReport(input: {
      token: string | undefined;
      targetType: string;
      targetId: string;
      reason: string;
      note: string;
    }) {
      if (input.targetType !== 'post' && input.targetType !== 'reply') throw new SocialError('invalid');
      const targetType = input.targetType;
      if (!REPORT_REASONS.includes(input.reason as ReportReason)) throw new SocialError('invalid');
      const reason = input.reason as ReportReason;
      const note = cleanBody(input.note);
      if (note.length > limits.note) throw new SocialError('invalid');
      if (reason === 'other' && note.length < 8) throw new SocialError('invalid-note');

      return store.update((data) => {
        const profile = signedIn(data, input.token);
        const target = findTarget(data, targetType, input.targetId);
        if (!target || target.record.hiddenAt) throw new SocialError('not-found');
        if (target.record.authorId === profile.id) throw new SocialError('own-content');
        if (data.reports.length >= limits.reports) throw new SocialError('full');
        if (data.reports.filter((report) => report.reporterId === profile.id).length >= limits.reportsPerProfile) {
          throw new SocialError('full');
        }
        const duplicate = data.reports.some(
          (report) =>
            report.status === 'open' &&
            report.reporterId === profile.id &&
            report.targetType === targetType &&
            report.targetId === target.record.id,
        );
        if (duplicate) throw new SocialError('already-reported');
        const report: ReportRecord = {
          id: randomUUID(),
          targetType,
          targetId: target.record.id,
          postId: target.postId,
          reporterId: profile.id,
          reason,
          note,
          excerpt: excerpt(target.record.body),
          status: 'open',
          createdAt: now(),
          resolvedAt: null,
        };
        data.reports.push(report);
        return { postId: target.postId };
      });
    },

    async openReports(token: string | undefined): Promise<ReportView[]> {
      const data = await store.read();
      const profile = signedIn(data, token);
      assertModerator(profile);
      return data.reports
        .filter((report) => report.status === 'open')
        .sort(byOldest)
        .map((report) => toReport(data, report))
        .filter((report): report is ReportView => Boolean(report));
    },

    async resolveReport(input: { token: string | undefined; reportId: string; action: string }) {
      if (input.action !== 'hide' && input.action !== 'dismiss') throw new SocialError('invalid');
      await store.update((data) => {
        const profile = signedIn(data, input.token);
        assertModerator(profile);
        const report = data.reports.find((item) => item.id === input.reportId && item.status === 'open');
        if (!report) throw new SocialError('not-found');
        const stamp = now();
        if (input.action === 'dismiss') {
          report.status = 'dismissed';
          report.resolvedAt = stamp;
          return;
        }
        const target = findTarget(data, report.targetType, report.targetId);
        if (target) target.record.hiddenAt = stamp;
        for (const item of data.reports) {
          if (item.status === 'open' && item.targetType === report.targetType && item.targetId === report.targetId) {
            item.status = 'hidden';
            item.resolvedAt = stamp;
          }
        }
      });
    },
  };
}

function findTarget(data: SocialData, targetType: 'post' | 'reply', targetId: string) {
  if (targetType === 'post') {
    const record = data.posts.find((post) => post.id === targetId);
    return record ? { record, postId: record.id } : null;
  }
  const record = data.replies.find((reply) => reply.id === targetId);
  return record ? { record, postId: record.postId } : null;
}

function toReport(data: SocialData, report: ReportRecord): ReportView | null {
  const reporter = data.profiles.find((profile) => profile.id === report.reporterId);
  const target = findTarget(data, report.targetType, report.targetId);
  const author = target ? data.profiles.find((profile) => profile.id === target.record.authorId) : undefined;
  if (!reporter || !target || !author) return null;
  return {
    id: report.id,
    targetType: report.targetType,
    targetId: report.targetId,
    postId: report.postId,
    reason: report.reason,
    note: report.note,
    excerpt: report.excerpt,
    createdAt: report.createdAt,
    reporterHandle: reporter.handle,
    authorHandle: author.handle,
    targetHidden: Boolean(target.record.hiddenAt),
  };
}
