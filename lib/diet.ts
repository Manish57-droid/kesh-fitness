// Weight-gain diet plans (migration 014).

export const WEIGHT_MIN = 30;
export const WEIGHT_MAX = 110;
export const GOALS = [3, 5, 8, 10, 15] as const;

/** Daily targets shown on the website. Keep in sync with build_diet_plan() in migration 014. */
export function dietTargets(weight: number, goal: number) {
  const surplus = goal <= 3 ? 300 : goal <= 5 ? 400 : goal <= 8 ? 500 : 600;
  return {
    calories: Math.round((weight * 32 + surplus) / 50) * 50,
    protein: Math.round(weight * 1.6),
    water: Math.max(2.5, Math.round(weight * 0.04 * 2) / 2),
    weeks: Math.ceil(goal / 0.5),
  };
}
