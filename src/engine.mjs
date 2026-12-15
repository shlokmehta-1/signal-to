import net from "../data/network.json" with { type: "json" };
import history from "../data/history.json" with { type: "json" };
const { stations, routes, calendar, exceptions, runs } = net;
const date = (s) => s.replace(/^(....)(..)(..)$/, "$1-$2-$3");
const day = (d) => new Date(d + "T12:00Z").getUTCDay();
const days = (start, end) =>
  Array.from(
    { length: 1 + (Date.parse(end) - Date.parse(start)) / 86400000 },
    (_, i) =>
      new Date(Date.parse(start) + i * 86400000).toISOString().slice(0, 10),
  );
const dates = days(date(calendar[0].start_date), date(calendar[0].end_date));
export const info = {
  stations,
  routes,
  dates,
  start: history[0][0],
  end: history.at(-1)[0],
};
function schedule(d) {
  const key = d.replaceAll("-", "");
  const weekday = [
    "sunday",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
  ][day(d)];
  const active = new Set(
    calendar
      .filter(
        (c) => c[weekday] == "1" && key >= c.start_date && key <= c.end_date,
      )
      .map((c) => c.service_id),
  );
  for (const e of exceptions)
    if (e.date === key)
      active[e.exception_type == "1" ? "add" : "delete"](e.service_id);
  return runs
    .filter((t) => active.has(t.service))
    .flatMap((t) =>
      t.stops.slice(1).map(([to, arr], i) => ({
        from: t.stops[i][0],
        dep: t.stops[i][2],
        to,
        arr,
        t,
      })),
    )
    .sort((a, b) => a.dep - b.dep);
}
let cachedDay, connections;
// Each boarded train retains its path even if a different train arrives earlier.
export function plan({ from, to, d, time }) {
  if (
    !dates.includes(d) ||
    !Object.hasOwn(stations, from) ||
    !Object.hasOwn(stations, to) ||
    from === to ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
  )
    return null;
  const start = Number(time.slice(0, 2)) * 3600 + Number(time.slice(3)) * 60;
  if (d !== cachedDay) {
    connections = schedule(d);
    cachedDay = d;
  }
  const best = new Map([[from, { arr: start, legs: [] }]]),
    boarded = new Map();
  for (const { from: a, to: b, arr, dep, t } of connections) {
    if (dep < start) continue;
    if (dep >= (best.get(to)?.arr ?? Infinity)) break;
    const prev = best.get(a);
    if (
      !boarded.has(t) &&
      prev &&
      prev.arr + (a === from ? 0 : a === "Spadina" ? 480 : 300) <= dep
    )
      boarded.set(t, { prev, dep, path: [a] });
    const ride = boarded.get(t);
    if (!ride) continue;
    ride.path.push(b);
    if (arr < (best.get(b)?.arr ?? Infinity))
      best.set(b, {
        arr,
        legs: [
          ...ride.prev.legs,
          {
            line: t.line,
            dep: ride.dep,
            arr,
            toward: t.stops.at(-1)[0],
            path: [...ride.path],
          },
        ],
      });
  }
  return best.get(to) || null;
}
const hours = Array.from({ length: 18 }, (_, i) => i + 6);
const allDays = days(info.start, info.end);
const incidents = new Set(
  history.filter((r) => r[3] >= 5).map(([d, h, l]) => [d, h, l].join()),
);
// Regularized logistic regression on line-specific hour and weekday indicators.
const features = (d, h) => [0, 1 + h - 6, 19 + day(d)];
const prob = (weights, x) =>
  1 / (1 + Math.exp(-x.reduce((s, i) => s + weights[i], 0)));
function train(line) {
  const samples = allDays.flatMap((d) =>
    hours.map((h) => [
      features(d, h),
      Number(incidents.has([d, h, line].join())),
    ]),
  );
  const split = Math.floor(allDays.length * 0.8) * hours.length;
  const weights = Array(26).fill(0);
  for (let epoch = 0; epoch < 60; epoch++) {
    const grad = weights.map(() => 0);
    for (let i = 0; i < split; i++) {
      const [x, y] = samples[i],
        error = y - prob(weights, x);
      for (const k of x) grad[k] += error;
    }
    weights.forEach(
      (w, i) => (weights[i] += 4 * (grad[i] / split - (i ? 0.001 * w : 0))),
    );
  }
  const test = samples.slice(split);
  const baseline =
    samples.slice(0, split).reduce((a, r) => a + r[1], 0) / split;
  const score = (f) =>
    test.reduce((a, [x, y]) => a + (y - f(x)) ** 2, 0) / test.length;
  return {
    weights,
    rate: baseline,
    score: score((x) => prob(weights, x)),
    baseline: score(() => baseline),
    n: test.length,
    cut: allDays[split / 18],
  };
}
const models = Object.fromEntries([1, 2, 4].map((l) => [l, train(l)]));
export function predict({ line, d }) {
  if (
    !Object.hasOwn(models, line) ||
    !/^\d{4}-\d\d-\d\d$/.test(d) ||
    !Number.isFinite(day(d))
  )
    return null;
  const { weights, ...metrics } = models[line];
  return {
    ...metrics,
    values: hours.map((h) => prob(weights, features(d, h))),
  };
}
export function insights({ line, month }) {
  const rows = history.filter(
    ([d, h, l, m]) =>
      (!line || l == line) && d.startsWith(month || "") && m > 0,
  );
  const bins = Array(24).fill(0),
    places = new Map();
  let total = 0,
    major = 0;
  for (const [, h, , m, s] of rows) {
    bins[h] += m;
    total += m;
    major += Number(m >= 5);
    places.set(s, (places.get(s) || 0) + m);
  }
  return {
    bins,
    total,
    major,
    count: rows.length,
    top: [...places].sort((a, b) => b[1] - a[1]).slice(0, 6),
  };
}
