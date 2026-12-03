'use client';

import Link from 'next/link';
import styles from './social.module.css';

export default function SocialError() {
  return (
    <>
      <h1>The common room could not open</h1>
      <p className={styles.lead}>This preview could not be read on this copy. The rest of the site is unchanged.</p>
      <Link className={styles.textLink} href="/" prefetch={false}>
        Back to the home page
      </Link>
    </>
  );
}
