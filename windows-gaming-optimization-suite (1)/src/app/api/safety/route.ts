import { TWEAKS, CATEGORIES } from "@/lib/tweaks";
import { validateTweak } from "@/lib/safety";

export const dynamic = "force-dynamic";

/** Runs the same safety validation the tests run, live, on the whole library. */
export async function GET() {
  const failures = TWEAKS.map((t) => ({ id: t.id, errors: validateTweak(t) })).filter((x) => x.errors.length);
  const ids = TWEAKS.map((t) => t.id);
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  const perCat = Object.fromEntries(CATEGORIES.map((c) => [c, TWEAKS.filter((t) => t.cat === c).length]));
  return Response.json({
    total: TWEAKS.length, recommended: TWEAKS.filter((t) => t.recommended).length, experimental: TWEAKS.filter((t) => t.experimental).length,
    needAdmin: TWEAKS.filter((t) => t.admin).length, perCat, duplicates: dup, failures, passed: !failures.length && !dup.length && TWEAKS.length >= 100,
  });
}
