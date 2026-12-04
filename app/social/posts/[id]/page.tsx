import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { isCouncilAddonEnabled } from '@/lib/council/flag';
import { getSocialService, getViewer } from '@/lib/social/runtime';
import { isUuid } from '@/lib/social/session';
import { CouncilPanel } from '../../council-panel';
import styles from '../../social.module.css';
import { Notice, ReplyCard, ReportForm } from '../../ui';

export const metadata: Metadata = { title: 'Note' };

export default async function SocialPostPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: string | string[] }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const notice = query.notice;
  if (!isUuid(id)) notFound();

  let thread;
  let viewer;
  try {
    [thread, viewer] = await Promise.all([getSocialService().thread(id), getViewer()]);
  } catch {
    return (
      <p className={styles.notice} role="alert">
        This note could not be read on this copy.
      </p>
    );
  }
  if (!thread) notFound();
  const mine = viewer?.profile.id === thread.post.author.id;

  return (
    <>
      <p className={styles.eyebrow}>Note</p>
      <h1>Note</h1>
      <Notice code={notice} />
      <article className={styles.card}>
        <header>
          <Link href={`/social/people/${thread.post.author.handle}`} prefetch={false}>
            {thread.post.author.displayName}
          </Link>
          <span className={styles.meta}>@{thread.post.author.handle}</span>
        </header>
        <p className={styles.body}>{thread.post.body}</p>
      </article>

      <h2>Replies</h2>
      {thread.replies.length === 0 ? <p className={styles.empty}>No replies yet.</p> : null}
      {thread.replies.map((reply) => (
        <div key={reply.id}>
          <ReplyCard reply={reply} />
          {viewer && viewer.profile.id !== reply.author.id ? (
            <ReportForm targetType="reply" targetId={reply.id} heading="Report this reply" />
          ) : null}
        </div>
      ))}

      {viewer ? (
        <form className={styles.form} method="post" action={`/api/social/posts/${thread.post.id}/replies`}>
          <label htmlFor="reply-body">Write a reply</label>
          <textarea id="reply-body" name="body" required maxLength={1000} rows={4} />
          <button className={styles.primary} type="submit">
            Post reply
          </button>
        </form>
      ) : (
        <p className={styles.empty}>
          <Link href="/social/profile" prefetch={false}>
            Create a profile
          </Link>{' '}
          to reply or report.
        </p>
      )}

      {viewer && !mine ? <ReportForm targetType="post" targetId={thread.post.id} heading="Report this note" /> : null}

      {isCouncilAddonEnabled() ? (
        <Suspense fallback={null}>
          <CouncilPanel postId={thread.post.id} signedIn={Boolean(viewer)} notice={notice} />
        </Suspense>
      ) : null}
    </>
  );
}
