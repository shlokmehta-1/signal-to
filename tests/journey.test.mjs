import test from "node:test";
import assert from "node:assert/strict";
import { compare, notices } from "../src/journey.mjs";
import { info } from "../src/engine.mjs";
test("compare scheduled departures and skip invalid journeys", () => {
  const params = {
    from: "Union",
    to: "Kipling",
    d: info.dates[1],
    time: "08:00",
  };
  const { options } = compare(params);
  assert.deepEqual(
    options.map((o) => o.time),
    ["08:00", "07:45", "07:30"],
  );
  assert.ok(options.every((o) => o.dep < o.arr && Number.isFinite(o.peak)));
  assert.equal(compare({ ...params, to: "Union" }), null);
});
test("filter route alerts and preserve TTC periods", () => {
  const items = notices({
    routes: [
      {
        route: "1",
        title: "Closure",
        activePeriod: { end: "2026-12-21T12:00Z" },
        activePeriodGroup: ["Current"],
      },
      { route: "501", title: "Diversion" },
    ],
  });
  assert.equal(items.length, 1);
  assert.equal(items[0].current, true);
  assert.equal(items[0].end, "2026-12-21T12:00Z");
  assert.throws(() => notices({}));
});
