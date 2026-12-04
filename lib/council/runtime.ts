import { createCouncilService } from './service';
import { FileCouncilStore, resolveCouncilDataFile } from './store';
import { getSocialService } from '../social/runtime';

const service = createCouncilService({
  store: new FileCouncilStore(resolveCouncilDataFile()),
  posts: {
    async read(postId: string) {
      try {
        const thread = await getSocialService().thread(postId);
        if (!thread) return null;
        return { body: thread.post.body };
      } catch {
        return null;
      }
    },
  },
});

export function getCouncilService() {
  return service;
}
