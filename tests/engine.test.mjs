import test from "node:test";
import assert from "node:assert/strict";
import { info, plan, predict, insights } from "../src/engine.mjs";
import { decode } from "../src/vehicles.mjs";
import history from "../data/history.json" with { type: "json" };
const d = info.dates[1],
  trip = { d, from: "Union", to: "Kipling", time: "08:00" };
test("requested departure time is respected", () => {
  const result = plan({ ...trip, time: "15:30" });
  assert.ok(result.legs[0].dep >= 15 * 3600 + 30 * 60);
  assert.ok(result.arr > result.legs[0].dep);
});
test("line totals add up to the full dashboard", () => {
  const lines = [1, 2, 4].map((line) => insights({ line }));
  for (const key of ["major", "count", "total"])
    assert.equal(
      lines.reduce((n, l) => n + l[key], 0),
      insights({})[key],
    );
});
test("transfer times and station continuity", () => {
  const result = plan(trip);
  assert.ok(result.legs[0].dep >= 8 * 3600);
  assert.equal(result.legs.at(-1).path.at(-1), "Kipling");
  assert.ok(result.legs.length >= 2);
  for (let i = 1; i < result.legs.length; i++) {
    const prev = result.legs[i - 1],
      next = result.legs[i];
    assert.equal(prev.path.at(-1), next.path[0]);
    assert.ok(next.dep - prev.arr >= (next.path[0] === "Spadina" ? 480 : 300));
  }
});
test("direct ride and reverse journey", () => {
  for (const [from, to] of [
    ["Union", "Finch"],
    ["Finch", "Union"],
  ]) {
    const result = plan({ ...trip, from, to });
    assert.equal(result.legs.length, 1);
    assert.equal(result.legs[0].path[0], from);
    assert.equal(result.legs[0].path.at(-1), to);
  }
});
test("rejects unsupported dates, unknown stations and invalid times", () => {
  for (const change of [
    { d: "1999-01-01" },
    { from: "Unknown" },
    { to: "Union" },
    { time: "29:61" },
  ])
    assert.equal(plan({ ...trip, ...change }), null);
});
test("all forecast probabilities and evaluation windows are valid", () => {
  for (const line of [1, 2, 4]) {
    const a = predict({ line, d });
    assert.equal(a.values.length, 18);
    assert.ok(a.values.every((v) => v >= 0 && v <= 1));
    assert.ok(a.cut > info.start && a.cut < info.end);
    assert.ok(
      a.score >= 0 && a.score <= 1 && a.baseline >= 0 && a.baseline <= 1,
    );
  }
  assert.equal(predict({ line: 3, d }), null);
});
test("monthly totals reconcile to individual reports", () => {
  const month = info.start.slice(0, 7);
  const a = insights({ line: 1, month });
  const rows = history.filter(
    ([date, , l, m]) => date.startsWith(month) && l === 1 && m > 0,
  );
  assert.equal(a.count, rows.length);
  assert.equal(
    a.total,
    rows.reduce((n, r) => n + r[3], 0),
  );
  assert.equal(
    a.total,
    a.bins.reduce((n, v) => n + v, 0),
  );
});
test("invalid feed cannot replace saved positions", () => {
  assert.throws(() => decode(new Uint8Array()));
  assert.throws(() => decode(new Uint8Array([255])));
});
test("offline feed returns archived observations", async () => {
  const original = global.fetch;
  try {
    global.fetch = async () => {
      throw Error("simulated outage");
    };
    const { live } = await import("../src/vehicles.mjs?offline");
    const rows = await live();
    assert.ok(rows.length && rows.every((v) => v.time && v.route));
  } finally {
    global.fetch = original;
  }
});
