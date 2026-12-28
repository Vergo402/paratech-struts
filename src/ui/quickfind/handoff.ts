/** What Quick Find carries to Add Shore Point: the opening and the load only. Wood and
 *  plates never come across, because the operator picks them on the real shore (#577). */
export interface ShorePointSeed {
  measurementEighths: number;
  /** As typed; '' when no load was entered. */
  estimatedLoad: string;
  /** Plates were picked in Quick Find: the form says that they stayed behind. */
  platesPicked: boolean;
}

let pending: ShorePointSeed | null = null;

export function offerShorePointSeed(seed: ShorePointSeed) {
  pending = seed;
}

/** One-shot: the Operations board takes it when it opens, so it can never open a form later. */
export function takeShorePointSeed(): ShorePointSeed | null {
  const seed = pending;
  pending = null;
  return seed;
}
