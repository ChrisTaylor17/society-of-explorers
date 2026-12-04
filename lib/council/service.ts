import { randomUUID } from 'node:crypto';
import { remarksAreLabeled, writeCouncilRemarks } from './thinkers';
import { CouncilError } from './notices';
import type { CouncilStore } from './store';
import {
  COUNCIL_LIMITS,
  type CouncilRemark,
  type CouncilSitting,
  type CouncilSittingView,
} from './types';
import { isUuid } from '../social/session';

export type CouncilPostSource = {
  read(postId: string): Promise<{ body: string } | null>;
};

export type CouncilServiceOptions = {
  store: CouncilStore;
  posts: CouncilPostSource;
  now?: () => string;
  writer?: (note: string) => CouncilRemark[];
  sittingsLimit?: number;
};

export function createCouncilService(options: CouncilServiceOptions) {
  const store = options.store;
  const posts = options.posts;
  const now = options.now ?? (() => new Date().toISOString());
  const writer = options.writer ?? writeCouncilRemarks;
  const sittingsLimit = options.sittingsLimit ?? COUNCIL_LIMITS.sittings;

  function toView(sitting: CouncilSitting): CouncilSittingView {
    return {
      id: sitting.id,
      postId: sitting.postId,
      createdAt: sitting.createdAt,
      remarks: sitting.remarks.map((remark) => ({ ...remark })),
    };
  }

  async function readPost(postId: string) {
    try {
      return await posts.read(postId);
    } catch (error) {
      if (error instanceof CouncilError) throw error;
      throw new CouncilError('council-quiet');
    }
  }

  return {
    async remarksFor(postId: string): Promise<CouncilSittingView | null> {
      if (!isUuid(postId)) return null;
      const post = await readPost(postId);
      if (!post) return null;
      const data = await store.read();
      const sitting = data.sittings.find((item) => item.postId === postId);
      return sitting ? toView(sitting) : null;
    },

    async ask(input: { postId: string; askedById: string }): Promise<CouncilSittingView> {
      if (!isUuid(input.postId)) throw new CouncilError('not-found');
      if (!isUuid(input.askedById)) throw new CouncilError('need-profile');
      const post = await readPost(input.postId);
      if (!post) throw new CouncilError('not-found');

      return store.update((data) => {
        const existing = data.sittings.find((item) => item.postId === input.postId);
        if (existing) return toView(existing);
        if (data.sittings.length >= sittingsLimit) throw new CouncilError('council-full');
        let remarks: CouncilRemark[];
        try {
          remarks = writer(post.body);
        } catch {
          throw new CouncilError('council-quiet');
        }
        if (!remarksAreLabeled(remarks)) throw new CouncilError('council-quiet');
        const sitting: CouncilSitting = {
          id: randomUUID(),
          postId: input.postId,
          askedById: input.askedById,
          createdAt: now(),
          remarks,
        };
        data.sittings.push(sitting);
        return toView(sitting);
      });
    },
  };
}
