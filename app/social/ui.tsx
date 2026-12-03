import Link from 'next/link';
import { noticeCopy } from '@/lib/social/notices';
import { REASON_LABEL, REPORT_REASONS, type PostView, type ReplyView } from '@/lib/social/types';
import { formatWhen } from '@/lib/social/text';
import styles from './social.module.css';

export function Notice({ code }: { code: string | string[] | undefined }) {
  const message = noticeCopy(code);
  if (!message) return null;
  return (
    <p className={styles.notice} role="status">
      {message}
    </p>
  );
}

export function PostCard({ post }: { post: PostView }) {
  const replies = post.replyCount === 1 ? '1 reply' : `${post.replyCount} replies`;
  return (
    <article className={styles.card}>
      <header>
        <Link href={`/social/people/${post.author.handle}`} prefetch={false}>
          {post.author.displayName}
        </Link>
        <span className={styles.meta}>@{post.author.handle}</span>
        <time className={styles.meta} dateTime={post.createdAt}>
          {formatWhen(post.createdAt)}
        </time>
      </header>
      <p className={styles.body}>{post.body}</p>
      <p className={styles.meta}>{replies}</p>
      <Link className={styles.textLink} href={`/social/posts/${post.id}`} prefetch={false}>
        Open note
      </Link>
    </article>
  );
}

export function ReplyCard({ reply }: { reply: ReplyView }) {
  return (
    <article className={styles.card}>
      <header>
        <Link href={`/social/people/${reply.author.handle}`} prefetch={false}>
          {reply.author.displayName}
        </Link>
        <span className={styles.meta}>@{reply.author.handle}</span>
        <time className={styles.meta} dateTime={reply.createdAt}>
          {formatWhen(reply.createdAt)}
        </time>
      </header>
      <p className={styles.body}>{reply.body}</p>
    </article>
  );
}

export function ReportForm({
  targetType,
  targetId,
  heading,
}: {
  targetType: 'post' | 'reply';
  targetId: string;
  heading: string;
}) {
  return (
    <form className={styles.form} method="post" action="/api/social/reports">
      <input type="hidden" name="targetType" value={targetType} />
      <input type="hidden" name="targetId" value={targetId} />
      <fieldset className={styles.choices}>
        <legend>{heading}</legend>
        {REPORT_REASONS.map((reason) => (
          <label className={styles.choice} key={reason}>
            <input type="radio" name="reason" value={reason} required />
            {REASON_LABEL[reason]}
          </label>
        ))}
      </fieldset>
      <label htmlFor={`note-${targetId}`}>Note</label>
      <textarea id={`note-${targetId}`} name="note" maxLength={400} rows={3} />
      <p className={styles.hint}>Add a short note if you choose Something else. A report does not hide the note by itself.</p>
      <button className={styles.secondary} type="submit">
        Send report
      </button>
    </form>
  );
}
