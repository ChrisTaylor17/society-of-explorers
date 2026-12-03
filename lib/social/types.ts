export const REPORT_REASONS = ['harassment', 'spam', 'off-topic', 'other'] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export const REASON_LABEL: Record<ReportReason, string> = {
  harassment: 'Harassment',
  spam: 'Spam',
  'off-topic': 'Off topic',
  other: 'Something else',
};

export type ProfileRecord = {
  id: string;
  handle: string;
  displayName: string;
  bio: string;
  tokenHash: string;
  createdAt: string;
};

export type PostRecord = {
  id: string;
  authorId: string;
  body: string;
  createdAt: string;
  hiddenAt: string | null;
};

export type ReplyRecord = {
  id: string;
  postId: string;
  authorId: string;
  body: string;
  createdAt: string;
  hiddenAt: string | null;
};

export type ReportStatus = 'open' | 'hidden' | 'dismissed';

export type ReportRecord = {
  id: string;
  targetType: 'post' | 'reply';
  targetId: string;
  postId: string;
  reporterId: string;
  reason: ReportReason;
  note: string;
  excerpt: string;
  status: ReportStatus;
  createdAt: string;
  resolvedAt: string | null;
};

export type SocialData = {
  version: 1;
  profiles: ProfileRecord[];
  posts: PostRecord[];
  replies: ReplyRecord[];
  reports: ReportRecord[];
};

export type ProfileView = {
  id: string;
  handle: string;
  displayName: string;
  bio: string;
  createdAt: string;
};

export type PostView = {
  id: string;
  body: string;
  createdAt: string;
  author: ProfileView;
  replyCount: number;
};

export type ReplyView = {
  id: string;
  postId: string;
  body: string;
  createdAt: string;
  author: ProfileView;
};

export type ReportView = {
  id: string;
  targetType: 'post' | 'reply';
  targetId: string;
  postId: string;
  reason: ReportReason;
  note: string;
  excerpt: string;
  createdAt: string;
  reporterHandle: string;
  authorHandle: string;
  targetHidden: boolean;
};

export type Viewer = {
  profile: ProfileView;
  moderator: boolean;
};

export const LIMITS = {
  displayName: 40,
  handleMin: 3,
  handleMax: 24,
  bio: 280,
  body: 1000,
  note: 400,
  feed: 40,
  profiles: 200,
  posts: 400,
  replies: 2000,
  reports: 800,
  postsPerProfile: 30,
  repliesPerProfile: 80,
  reportsPerProfile: 20,
} as const;

export type SocialLimits = { [Key in keyof typeof LIMITS]: number };

export function emptySocialData(): SocialData {
  return { version: 1, profiles: [], posts: [], replies: [], reports: [] };
}
