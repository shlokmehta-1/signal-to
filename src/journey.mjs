import { plan, predict } from "./engine.mjs";

export function compare(params) {
  const trip = plan(params);
  if (!trip) return null;
  const [h, m] = params.time.split(":").map(Number);
  const options = [];
  for (const offset of [0, 15, 30]) {
    const minutes = h * 60 + m - offset;
    if (minutes < 0) continue;
    const time = new Date(minutes * 60000).toISOString().slice(11, 16);
    const route = offset ? plan({ ...params, time }) : trip;
    if (!route || (offset && route.legs[0].dep >= trip.legs[0].dep)) continue;
    const risks = route.legs.map(({ line, dep }) => {
      const hour = Math.floor(dep / 3600);
      if (hour < 6 || hour >= 24) return null;
      const model = predict({ line, d: params.d });
      return model.score >= model.baseline
        ? model.rate
        : model.values[hour - 6];
    });
    const peak = risks.includes(null)
      ? null
      : Math.round(Math.max(...risks) * 1000) / 10;
    options.push({ time, dep: route.legs[0].dep, arr: route.arr, peak });
  }
  return { ...trip, options };
}

export function notices(feed) {
  if (!Array.isArray(feed.routes)) throw Error("Missing routes");
  return feed.routes
    .filter(
      (r) =>
        ["1", "2", "4"].includes(String(r.route)) && (r.title || r.headerText),
    )
    .map((r) => ({
      line: String(r.route),
      text: r.title || r.headerText,
      start: r.activePeriod?.start,
      end: r.activePeriod?.end,
      current: r.activePeriodGroup?.includes("Current"),
    }));
}

let pending,
  expires = 0;
export function alerts() {
  if (Date.now() >= expires) {
    expires = Date.now() + 60000;
    pending = fetch("https://alerts.ttc.ca/api/alerts/list", {
      signal: AbortSignal.timeout(6000),
    })
      .then(async (response) => {
        if (!response.ok) throw Error("Feed unavailable");
        return { items: notices(await response.json()), checked: Date.now() };
      })
      .catch(() => null);
  }
  return pending;
}
