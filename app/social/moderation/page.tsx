import type { Metadata } from 'next';
import Link from 'next/link';
import { REASON_LABEL } from '@/lib/social/types';
import { formatWhen } from '@/lib/social/text';
import { getSocialService, getViewer, sessionToken } from '@/lib/social/runtime';
import styles from '../social.module.css';
import { Notice } from '../ui';

export const metadata: Metadata = { title: 'Report queue' };

export default async function SocialModerationPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string | string[] }>;
}) {
  const [query, viewer] = await Promise.all([searchParams, getViewer()]);
  const notice = query.notice;
  let reports = null;
  if (viewer?.moderator) {
    try {
      reports = await getSocialService().openReports(await sessionToken());
    } catch {
      reports = null;
    }
  }

  return (
    <>
      <p className={styles.eyebrow}>Moderation</p>
      <h1>Report queue</h1>
      <p className={styles.lead}>
        Anyone with a profile can report a note or a reply. A moderator on this preview can hide it or dismiss the
        report. This queue is not a staffed help line, and it does not contact anyone.
      </p>
      <Notice code={notice} />
      {!viewer?.moderator ? (
        <p className={styles.empty}>
          The queue is open only to a moderator on this preview. You can still report a note from its page.
        </p>
      ) : reports === null ? (
        <p className={styles.notice} role="alert">
          The queue could not be read on this copy.
        </p>
      ) : reports.length === 0 ? (
        <p className={styles.empty}>No open reports.</p>
      ) : (
        reports.map((report) => (
          <article className={styles.report} key={report.id}>
            <header>
              <span>{REASON_LABEL[report.reason]}</span>
              <time className={styles.meta} dateTime={report.createdAt}>
                {formatWhen(report.createdAt)}
              </time>
            </header>
            <p className={styles.body}>{report.excerpt}</p>
            <p className={styles.meta}>
              Reported by @{report.reporterHandle}. Written by @{report.authorHandle}.
            </p>
            {report.note ? <p className={styles.hint}>{report.note}</p> : null}
            <p>
              <Link href={`/social/posts/${report.postId}`} prefetch={false}>
                Open the note
              </Link>
            </p>
            <div className={styles.actions}>
              <form method="post" action={`/api/social/moderation/${report.id}`}>
                <input type="hidden" name="action" value="hide" />
                <button className={styles.primary} type="submit">
                  {report.targetType === 'reply' ? 'Hide this reply' : 'Hide this note'}
                </button>
              </form>
              <form method="post" action={`/api/social/moderation/${report.id}`}>
                <input type="hidden" name="action" value="dismiss" />
                <button className={styles.secondary} type="submit">
                  Dismiss report
                </button>
              </form>
            </div>
          </article>
        ))
      )}
    </>
  );
}
