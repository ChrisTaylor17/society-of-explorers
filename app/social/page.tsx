import Link from 'next/link';
import { getSocialService, getViewer } from '@/lib/social/runtime';
import styles from './social.module.css';
import { Notice, PostCard } from './ui';

export default async function SocialFeedPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string | string[] }>;
}) {
  const [query, viewer, posts] = await Promise.all([
    searchParams,
    getViewer(),
    getSocialService().feed().catch(() => null),
  ]);
  const notice = query.notice;

  return (
    <>
      <p className={styles.eyebrow}>Preview</p>
      <h1>
        The common room.
        <br />
        <em>Notes, replies, and reports.</em>
      </h1>
      <p className={styles.lead}>
        Write a short note, reply to someone, or report a note that should come down. Profiles on this preview stay on
        this copy. They are not member accounts, and this board stays off on the live site until it is turned on.
      </p>
      <Notice code={notice} />
      {posts === null ? (
        <p className={styles.notice} role="alert">
          The common room could not be read on this copy.
        </p>
      ) : (
        <>
          {viewer ? (
            <form className={styles.form} method="post" action="/api/social/posts">
              <label htmlFor="post-body">Write a note</label>
              <textarea id="post-body" name="body" required maxLength={1000} rows={4} />
              <p className={styles.hint}>Up to 1000 characters. Reports are reviewed in the queue on this copy.</p>
              <button className={styles.primary} type="submit">
                Post note
              </button>
            </form>
          ) : (
            <p className={styles.empty}>
              <Link href="/social/profile" prefetch={false}>
                Create a profile
              </Link>{' '}
              to post a note.
            </p>
          )}
          {posts.length === 0 ? <p className={styles.empty}>No notes yet. The first note starts the board.</p> : null}
          {posts.map((post) => (
            <PostCard key={post.id} post={post} />
          ))}
        </>
      )}
    </>
  );
}
