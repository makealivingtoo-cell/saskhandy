// A completed job is a relationship, not an automatic favourite.
// Preserve the most recent project and deduplicate by professional.
export type HomeProject = {
  id: number;
  title: string;
  handymanId: number | null;
  updatedAt: Date;
};

export function homeRelationships(
  savedIds: readonly number[],
  history: readonly HomeProject[]
) {
  const result = new Map<
    number,
    { saved: boolean; lastProject: HomeProject | null }
  >();
  for (const project of history) {
    if (project.handymanId !== null && !result.has(project.handymanId)) {
      result.set(project.handymanId, { saved: false, lastProject: project });
    }
  }
  for (const id of savedIds) {
    const existing = result.get(id);
    result.set(id, { saved: true, lastProject: existing?.lastProject ?? null });
  }
  return result;
}

export function positiveId(value: string | null): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

// Never hydrate a public draft into a private request, or one pro's draft into another's.
export function homeRequestDraftKey(
  owner: number,
  pro: number | null,
  task: number | null
) {
  const base = "saskhandy-post-job-draft-v2:" + owner;
  return pro
    ? base + ":professional:" + pro
    : task
      ? base + ":maintenance:" + task
      : base;
}

export function canReceiveHomeRequest(p: {
  emailVerified: boolean | null;
  identityStatus: string;
  bio: string | null;
  profileImageUrl: string | null;
  acceptingJobs?: boolean;
  restricted: boolean;
}) {
  return (
    !!p.emailVerified &&
    p.identityStatus === "approved" &&
    !!p.profileImageUrl &&
    (p.bio?.trim().length ?? 0) >= 25 &&
    p.acceptingJobs !== false &&
    !p.restricted
  );
}
