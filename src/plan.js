// Missed meals & days → what they cost, and how to catch up.
// For weight gain the weekly total is what matters, so shortfalls are carried forward
// and spread over the next few days (capped so it stays realistic to eat).
import { sumEntries, addDays, todayKey, KCAL_PER_KG, surplusFor } from './nutrition';
import { burnedOn } from './workout';

export const MEAL_SHARE = { Breakfast: 0.25, Lunch: 0.3, Dinner: 0.3, Snacks: 0.15 };
export const DEFAULT_CATCHUP = { on: true, cap: 500, spread: 3 };
const WINDOW = 7; // days a shortfall can still be made up
const ASK_DAYS = 3; // how far back we ask about unlogged days

export function startKey(store) {
  if (store.profile?.startDate) return store.profile.startDate;
  const keys = [...Object.keys(store.logs || {}), ...(store.weights || []).map((w) => w.date)].sort();
  return keys[0] || todayKey();
}

function dayTarget(store, key, base) {
  const ws = store.settings.workout || {};
  return base + (ws.addBurn ? burnedOn(store.workouts || [], key) : 0);
}

/** Status of one finished day. counted = include in the balance. */
export function dayInfo(store, key, base) {
  const entries = (store.logs || {})[key] || [];
  const status = (store.dayStatus || {})[key];
  const skipped = (store.skippedMeals || {})[key] || [];
  const eaten = sumEntries(entries).kcal;
  const target = dayTarget(store, key, base);
  const info = { key, eaten, target, status, skipped, counted: true, needsAnswer: false };
  // "Forgot to log" days are ignored — unless you went back and logged them properly.
  if (status === 'forgot') return { ...info, counted: eaten >= target * 0.7 };
  if (status === 'fasted') return info; // nothing logged → counts as 0 kcal
  if (status === 'confirmed') return info;
  const allSkipped = skipped.length >= 4;
  if (!entries.length && !allSkipped) return { ...info, counted: false, needsAnswer: true, kind: 'empty' };
  // Low day with nothing marked skipped: probably forgot some logging — ask before counting.
  if (eaten < target * 0.7 && skipped.length === 0) return { ...info, counted: false, needsAnswer: true, kind: 'partial' };
  return info;
}

export function consequence(kcal, store, cap) {
  const surplus = surplusFor(store.profile?.rate || 0.35) || 270;
  const c = cap || (store.settings.catchUp || DEFAULT_CATCHUP).cap;
  return {
    kcal: Math.round(kcal),
    grams: Math.round((kcal / KCAL_PER_KG) * 1000),
    days: Math.round((kcal / surplus) * 10) / 10,
    catchDays: Math.max(1, Math.ceil(kcal / c)),
  };
}

/**
 * Balance over the last 7 finished days + overall since you started.
 * base = your normal daily kcal target (without catch-up).
 */
export function planStatus(store, base, today = todayKey()) {
  const cu = { ...DEFAULT_CATCHUP, ...(store.settings.catchUp || {}) };
  const start = startKey(store);
  let weekNet = 0;
  let totalNet = 0;
  const pending = [];
  for (let k = start; k < today; k = addDays(k, 1)) {
    const d = dayInfo(store, k, base);
    if (d.needsAnswer && k >= addDays(today, -ASK_DAYS)) pending.push(d);
    if (!d.counted) continue;
    const diff = d.eaten - d.target;
    totalNet += diff;
    if (k >= addDays(today, -WINDOW)) weekNet += diff;
  }
  const debt = Math.max(0, -weekNet);
  const extraToday = cu.on && debt > 50 ? Math.min(cu.cap, Math.round(debt / cu.spread / 10) * 10) : 0;
  const surplus = surplusFor(store.profile?.rate || 0.35) || 270;
  return {
    debt: Math.round(debt),
    weekNet: Math.round(weekNet),
    extraToday,
    pending: pending.reverse(), // most recent first
    totalNet: Math.round(totalNet),
    daysBehind: totalNet < 0 ? Math.round((-totalNet / surplus) * 10) / 10 : 0,
    daysAhead: totalNet > 0 ? Math.round((totalNet / surplus) * 10) / 10 : 0,
    catchUp: cu,
  };
}

export function effectiveTarget(store, targets, key = todayKey()) {
  const withBurn = dayTarget(store, key, targets.kcal);
  if (key !== todayKey()) return { kcal: withBurn, extra: 0, burn: withBurn - targets.kcal };
  const plan = planStatus(store, targets.kcal);
  return { kcal: withBurn + plan.extraToday, extra: plan.extraToday, burn: withBurn - targets.kcal, plan };
}

/** Plain-language effects for the "what if I skip" explainer. */
export function whatIf(store, base) {
  const b = Math.round(base * MEAL_SHARE.Breakfast);
  const two = Math.round(base * (MEAL_SHARE.Breakfast + MEAL_SHARE.Lunch));
  const cb = consequence(b, store);
  const c2 = consequence(two, store);
  const cd = consequence(base, store);
  return [
    {
      title: 'Skip breakfast',
      kcal: b,
      cost: cb,
      body:
        `About −${b} kcal (${cb.grams} g of gain, ~${cb.days} day of progress) unless you make it up. ` +
        'Skipping breakfast doesn’t damage your metabolism — research shows the daily total matters, not the timing. ' +
        'The real problem when bulking: it’s a quarter of your food, and most people can’t fit it into lunch and dinner. ' +
        'A quick fix is a gainer shake or pandesal with peanut butter on the way out.',
    },
    {
      title: 'Skip two meals',
      kcal: two,
      cost: c2,
      body:
        `About −${two} kcal (${c2.grams} g of gain, ~${c2.days} days of progress). Making that up the same day means a ~${Math.round(base * 0.3 + two)} kcal dinner — very hard. ` +
        'You also get fewer protein meals, so fewer chances to build muscle that day. ' +
        `With catch-up on, the app spreads it over about ${c2.catchDays} days.`,
    },
    {
      title: 'Don’t eat for a whole day',
      kcal: base,
      cost: cd,
      body:
        `About −${base} kcal: ${cd.grams} g of gain and ~${cd.days} days of progress gone. ` +
        'Tomorrow the scale may drop 0.5–1.5 kg — that’s mostly water, stored carbs (glycogen) and food in your stomach, not real loss; it comes back in 1–2 days of normal eating. ' +
        'Muscle building pauses without food and protein. One day won’t cost you muscle, but regular no-eat days while bulking will slow your results a lot. ' +
        `Catch-up at +${(store.settings.catchUp || DEFAULT_CATCHUP).cap}/day takes about ${cd.catchDays} days.`,
    },
  ];
}
