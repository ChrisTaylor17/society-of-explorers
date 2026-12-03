import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getSocialService } from '@/lib/social/runtime';
import { requireHandle } from '@/lib/social/text';
import styles from '../../social.module.css';
import { PostCard } from '../../ui';

export async function generateMetadata(): Promise<Metadata> {
  return { title: 'Profile' };
}

export default async function SocialPersonPage({ params }: { params: Promise<{ handle: string }> }) {
  const raw = decodeURIComponent((await params).handle);
  let handle = raw;
  try {
    handle = requireHandle(raw);
  } catch {
    notFound();
  }
  let page;
  try {
    page = await getSocialService().profilePage(handle);
  } catch {
    return (
      <p className={styles.notice} role="alert">
        This profile could not be read on this copy.
      </p>
    );
  }
  if (!page) notFound();

  return (
    <>
      <p className={styles.eyebrow}>Profile</p>
      <h1>{page.profile.displayName}</h1>
      <p className={styles.meta}>@{page.profile.handle}</p>
      {page.profile.bio ? <p className={styles.lead}>{page.profile.bio}</p> : <p className={styles.hint}>No bio yet.</p>}
      <h2>Notes</h2>
      {page.posts.length === 0 ? <p className={styles.empty}>No visible notes yet.</p> : null}
      {page.posts.map((post) => (
        <PostCard key={post.id} post={post} />
      ))}
    </>
  );
}
