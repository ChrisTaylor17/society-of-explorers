import Link from 'next/link';
import { isCouncilAddonEnabled } from '@/lib/council/flag';
import { councilNoticeCopy } from '@/lib/council/notices';
import { getCouncilService } from '@/lib/council/runtime';
import type { CouncilSittingView } from '@/lib/council/types';
import styles from './social.module.css';

export async function CouncilPanel({
  postId,
  signedIn,
  notice,
}: {
  postId: string;
  signedIn: boolean;
  notice: string | string[] | undefined;
}) {
  if (!isCouncilAddonEnabled()) return null;

  let sitting: CouncilSittingView | null = null;
  let unavailable = false;
  try {
    sitting = await getCouncilService().remarksFor(postId);
  } catch {
    unavailable = true;
  }
  const message = councilNoticeCopy(notice);

  return (
    <section aria-labelledby="council-heading">
      <h2 id="council-heading">Council</h2>
      <p className={styles.hint}>
        These voices are AI interpretations of public-domain thinkers. They are not the historical people. Asking the
        Council does not change your note, your replies, or a report.
      </p>
      {message ? (
        <p className={styles.notice} role="status">
          {message}
        </p>
      ) : null}
      {unavailable ? (
        <p className={styles.notice} role="status">
          The Council could not be read. Your note is unchanged.
        </p>
      ) : null}
      {sitting
        ? sitting.remarks.map((remark) => (
            <article className={styles.card} key={remark.thinkerId}>
              <header>
                <span>{remark.name}</span>
                <span className={styles.meta}>AI interpretation</span>
              </header>
              <p className={styles.body}>{remark.body}</p>
            </article>
          ))
        : null}
      {unavailable || sitting ? null : signedIn ? (
        <form className={styles.form} method="post" action={`/api/social/posts/${postId}/council`}>
          <button className={styles.secondary} type="submit">
            Ask the Council
          </button>
        </form>
      ) : (
        <p className={styles.empty}>
          <Link href="/social/profile" prefetch={false}>
            Create a profile
          </Link>{' '}
          to ask the Council. You can still read and reply on this note.
        </p>
      )}
    </section>
  );
}
