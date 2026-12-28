// Lifecycle numbers from a forge's merged pull requests: time from issue to merge, first-pass merges, time to first review.
export interface MergedPr {
  number: number;
  merged_at: number;
  /** When the issue it closes was opened; null when it closes none. */
  issue_opened_at: number | null;
  opened_at: number;
  /** Each review a person submitted, with its time and state, in order. */
  reviews: { at: number; state: string }[];
  ready_at: number[] | null;
}
interface LifecycleNumber { reading: string; value: number; unit: string; n: number }
const median = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)]!;
const waitsFrom = (p: MergedPr, review: number): number => Math.max(p.opened_at, ...(p.ready_at ?? []).filter((t) => t <= review));
/** A number with nothing to count is left out, so it reads missing, never zero. */
export function lifecycleNumbers(repo: string, prs: readonly MergedPr[]): LifecycleNumber[] {
  const key = repo.replace(/[^0-9A-Za-z]/g, '');
  const out: LifecycleNumber[] = [];
  const toMerge = prs.flatMap((p) => (p.issue_opened_at === null ? [] : [p.merged_at - p.issue_opened_at]));
  if (toMerge.length) out.push({ reading: `reading:${key}issuetomerge`, value: median(toMerge), unit: 'ms', n: toMerge.length });
  const reviewed = prs.filter((p) => p.reviews.length);
  if (reviewed.length) out.push({ reading: `reading:${key}firstpass`, value: reviewed.filter((p) => !p.reviews.some((r) => r.state === 'CHANGES_REQUESTED')).length / reviewed.length, unit: 'share', n: reviewed.length });
  if (prs.length) out.push({ reading: `reading:${key}notreviewed`, value: prs.length - reviewed.length, unit: 'count', n: prs.length });
  const toReview = reviewed.flatMap((p) => {
    if (p.ready_at === null) return [];
    const first = Math.min(...p.reviews.map((r) => r.at));
    return [first - waitsFrom(p, first)];
  });
  if (toReview.length) out.push({ reading: `reading:${key}firstreview`, value: median(toReview), unit: 'ms', n: toReview.length });
  return out;
}
