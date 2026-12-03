import Link from 'next/link';
import { getViewer } from '@/lib/social/runtime';
import styles from '../social.module.css';
import { Notice } from '../ui';

export const metadata = { title: 'Your profile' };

export default async function SocialProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string | string[] }>;
}) {
  const [query, viewer] = await Promise.all([searchParams, getViewer()]);
  const notice = query.notice;

  return (
    <>
      <p className={styles.eyebrow}>Profile</p>
      <h1>{viewer ? 'Your profile' : 'Create a profile'}</h1>
      <p className={styles.lead}>
        This preview keeps a display name and a handle on this copy. It does not ask for an email address, and it is
        not a Society of Explorers account.
      </p>
      <Notice code={notice} />
      <form className={styles.form} method="post" action="/api/social/profile">
        <label htmlFor="display-name">Display name</label>
        <input
          id="display-name"
          name="displayName"
          required
          maxLength={40}
          autoComplete="nickname"
          defaultValue={viewer?.profile.displayName ?? ''}
        />
        {viewer ? (
          <p className={styles.hint}>Your handle is @{viewer.profile.handle}. It stays the same so links keep working.</p>
        ) : (
          <>
            <label htmlFor="handle">Handle</label>
            <input
              id="handle"
              name="handle"
              required
              minLength={3}
              maxLength={24}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="username"
            />
            <p className={styles.hint}>3 to 24 letters, numbers, or single hyphens. You cannot change it later.</p>
          </>
        )}
        <label htmlFor="bio">Bio</label>
        <textarea id="bio" name="bio" maxLength={280} rows={4} defaultValue={viewer?.profile.bio ?? ''} />
        <button className={styles.primary} type="submit">
          {viewer ? 'Save profile' : 'Create profile'}
        </button>
      </form>
      {viewer ? (
        <div className={styles.actions}>
          <Link className={styles.textLink} href={`/social/people/${viewer.profile.handle}`} prefetch={false}>
            View public profile
          </Link>
          <form method="post" action="/api/social/profile/sign-out">
            <button className={styles.secondary} type="submit">
              Sign out of this preview
            </button>
          </form>
        </div>
      ) : null}
    </>
  );
}
