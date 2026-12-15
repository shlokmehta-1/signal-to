import fs from "node:fs";
import { unzipSync, strFromU8 } from "fflate";
import papa from "papaparse";
const read = (file) => fs.readFileSync(file);
if (process.argv.includes("--refresh")) {
  for (const [file, url] of [
    [
      "schedule.zip",
      "https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/7795b45e-e65a-4465-81fc-c36b9dfff169/resource/cfb6b2b8-6191-41e3-bda1-b175c51148cb/download/opendata_ttc_schedules.zip",
    ],
    [
      "raw.json",
      "https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/996cfe8d-fb35-40ce-b569-698d51fc683b/resource/fed58a09-14bc-403f-9166-00397c7822a7/download/ttc-subway-delay-data-since-2025.json",
    ],
  ]) {
    const res = await fetch(url);
    if (!res.ok) throw Error(res.status);
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
}
const zip = unzipSync(read("schedule.zip"), {
  filter: (f) => f.name !== "shapes.txt",
});
const csv = (name) =>
  papa.parse(strFromU8(zip[name + ".txt"]), {
    header: true,
    skipEmptyLines: true,
  }).data;
const routes = Object.fromEntries(
  csv("routes").map((r) => [r.route_id, r.route_long_name]),
);
const calendar = csv("calendar"),
  exceptions = csv("calendar_dates");
const trips = new Map(
  csv("trips")
    .filter((t) => ["1", "2", "4"].includes(t.route_id))
    .map((t) => [
      +t.trip_id,
      { line: t.route_id, service: t.service_id, stops: [] },
    ]),
);
const stations = {},
  names = {};
for (const s of csv("stops")) {
  let name = s.stop_name.split(" - ")[0].split(" Station")[0];
  if (["Bloor", "Yonge"].includes(name)) name = "Bloor-Yonge";
  names[s.stop_id] = [name, +s.stop_lat, +s.stop_lon];
}
// Scan stop_times without allocating millions of row objects.
const data = Buffer.from(zip["stop_times.txt"]);
for (let i = data.indexOf(10) + 1, j; i < data.length; i = j + 1) {
  j = data.indexOf(10, i);
  if (j < 0) j = data.length;
  const trip = trips.get(+data.toString("ascii", i, data.indexOf(44, i)));
  if (!trip) continue;
  const [, arrival, departure, id, seq] = data
    .toString("utf8", i, j)
    .split(",");
  const [name, lat, lon] = names[id];
  stations[name] ??= [lat, lon];
  const seconds = (t) => t.split(":").reduce((a, b) => a * 60 + Number(b), 0);
  trip.stops[+seq] = [name, seconds(arrival), seconds(departure)];
}
const runs = [...trips.values()];
for (const t of runs) t.stops = t.stops.filter(Boolean);
const rows = [];
for (const r of JSON.parse(read("raw.json"))) {
  const line = { YU: 1, YUS: 1, BD: 2, SHP: 4 }[r.Line];
  if (
    line &&
    /^\d\d:/.test(r.Time) &&
    r["Min Delay"] != null &&
    +r["Min Delay"] >= 0
  )
    rows.push([
      r.Date,
      +r.Time.slice(0, 2),
      line,
      +r["Min Delay"],
      r.Station?.trim().replace(/ STATION$/, "") || "Unknown",
    ]);
}
rows.sort((a, b) => a[0].localeCompare(b[0]));
if (!runs.length || !rows.length) throw Error("Unexpected feed schema");
fs.mkdirSync("data", { recursive: true });
fs.writeFileSync(
  "data/network.json",
  JSON.stringify({ stations, routes, calendar, exceptions, runs }),
);
fs.writeFileSync("data/history.json", JSON.stringify(rows));
console.log(rows.length, runs.length, Object.keys(stations));
