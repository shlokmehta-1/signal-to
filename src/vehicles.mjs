import pb from "protobufjs";
import { readFileSync } from "node:fs";
const Feed = pb
  .parse(
    `syntax="proto2";
message Feed { repeated Entity entity=2; }
message Entity { optional Vehicle vehicle=4; }
message Vehicle {optional Trip trip=1; optional Position position=2; optional uint64 timestamp=5; optional Descriptor vehicle=8;}
message Descriptor {optional string id=1;}
message Trip {optional string routeId=5;}
message Position {optional float latitude=1;optional float longitude=2;optional float bearing=3;optional float speed=5;}`,
  )
  .root.lookupType("Feed");
export function decode(bytes) {
  const vehicles = [];
  for (const { vehicle: v } of Feed.decode(bytes).entity) {
    const p = v?.position;
    if (
      !p ||
      !v.timestamp ||
      !v.trip?.routeId ||
      p.latitude < 43.5 ||
      p.latitude > 44 ||
      p.longitude < -80 ||
      p.longitude > -79
    )
      continue;
    vehicles.push({
      route: v.trip.routeId,
      id: v.vehicle?.id,
      lat: p.latitude,
      lon: p.longitude,
      time: Number(v.timestamp) * 1000,
      speed: Object.hasOwn(p, "speed") ? Math.round(p.speed * 3.6) : null,
    });
  }
  if (!vehicles.length) throw Error("No positions");
  return vehicles;
}
let cache = JSON.parse(readFileSync("data/snapshot.json")),
  next = 0,
  pending;
export async function live() {
  if (Date.now() >= next && !pending)
    pending = fetch("https://bustime.ttc.ca/gtfsrt/vehicles", {
      signal: AbortSignal.timeout(6000),
    })
      .then(async (r) => {
        if (!r.ok) throw Error(r.status);
        cache = decode(new Uint8Array(await r.arrayBuffer()));
      })
      .catch((e) => console.warn("Using saved positions", e.message))
      .finally(() => {
        pending = null;
        next = Date.now() + 20000;
      });
  await pending;
  return cache;
}
