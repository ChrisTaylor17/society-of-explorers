export const COUNCIL_LIMITS = {
  sittings: 200,
  body: 400,
} as const;

export type CouncilRemark = {
  thinkerId: string;
  name: string;
  label: 'AI interpretation';
  body: string;
};

export type CouncilSitting = {
  id: string;
  postId: string;
  askedById: string;
  createdAt: string;
  remarks: CouncilRemark[];
};

export type CouncilData = {
  version: 1;
  sittings: CouncilSitting[];
};

export type CouncilSittingView = {
  id: string;
  postId: string;
  createdAt: string;
  remarks: CouncilRemark[];
};

export function emptyCouncilData(): CouncilData {
  return { version: 1, sittings: [] };
}
