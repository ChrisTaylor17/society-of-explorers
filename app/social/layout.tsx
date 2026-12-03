import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import PublicNav from '@/components/PublicNav';
import { isSocialAppEnabled } from '@/lib/social/flag';
import { getViewer } from '@/lib/social/runtime';
import styles from './social.module.css';

export const metadata: Metadata = {
  title: 'Common room',
  description: 'A preview board for notes, replies, and reports. It stays off on the live site until it is turned on.',
  robots: { index: false, follow: false },
};

export const runtime = 'nodejs';

export default async function SocialLayout({ children }: { children: React.ReactNode }) {
  if (!isSocialAppEnabled()) notFound();

  let viewer = null;
  try {
    viewer = await getViewer();
  } catch {
    viewer = null;
  }

  return (
    <div className={styles.page}>
      <a className={styles.skip} href="#social-main">
        Skip to the common room
      </a>
      <PublicNav checkSession={false} />
      <div className={styles.main}>
        <nav className={styles.subnav} aria-label="Common room">
          <Link href="/social" prefetch={false}>
            Feed
          </Link>
          <Link href="/social/profile" prefetch={false}>
            Profile
          </Link>
          <Link href="/social/moderation" prefetch={false}>
            Report queue
          </Link>
        </nav>
        {viewer ? (
          <p className={styles.viewer}>
            You are{' '}
            <Link href={`/social/people/${viewer.profile.handle}`} prefetch={false}>
              {viewer.profile.displayName}
            </Link>
            .
            {viewer.moderator ? ' You can review reports.' : ''}
          </p>
        ) : (
          <p className={styles.viewer}>
            You are browsing.{' '}
            <Link href="/social/profile" prefetch={false}>
              Create a profile
            </Link>{' '}
            to post or report.
          </p>
        )}
        <main id="social-main" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}
