const $ = (s) => document.querySelector(s);
const icon = document.createElement("link");
icon.rel = "icon";
icon.href =
  "data:image/svg+xml," +
  encodeURIComponent(new XMLSerializer().serializeToString($("header svg")));
document.head.append(icon);
function preference(key, value) {
  try {
    if (value === undefined) return localStorage.getItem("signal." + key);
    localStorage.setItem("signal." + key, value);
  } catch {
    /* Private browsing may disable storage. */
  }
}
const favourites = new Set(
  (preference("routes") || "").split(",").filter(Boolean),
);
function theme(dark) {
  document.body.classList.toggle("dark", dark);
  $("#theme").setAttribute("aria-pressed", String(dark));
  $("#theme").textContent = dark ? "Light mode" : "Dark mode";
}
theme(preference("theme") === "dark");
$("#theme").onclick = () => {
  theme(!document.body.classList.contains("dark"));
  preference(
    "theme",
    document.body.classList.contains("dark") ? "dark" : "light",
  );
};
$("#error button").onclick = () => location.reload();
window.addEventListener("unhandledrejection", () => {
  $("#error").hidden = false;
});
const panel = $("#panel"),
  chart = $("#chart"),
  status = $("#status");
const fmt = (n) => n.toLocaleString("en-CA");
const esc = (x) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const api = async (name, params = {}) => {
  const response = await fetch(
    "/api/" + name + "?" + new URLSearchParams(params),
    { signal: AbortSignal.timeout(12000) },
  );
  if (!response.ok) throw Error("Data unavailable");
  return response.json();
};
const tz = { timeZone: "America/Toronto" };
let today;
function clock() {
  const date = new Date().toLocaleDateString("sv-SE", tz);
  if (date !== today) {
    today = date;
    if ($("#schedule-warning")) updateScheduleWarning();
  }
  $("time").textContent =
    new Date().toLocaleTimeString("en-CA", { ...tz, hour12: false }) + " ET";
}
clock();
setInterval(clock, 1000);
const info = await api("info").catch((error) => {
  panel.textContent = "Network details unavailable.";
  $("#map").hidden = true;
  $("#error").hidden = false;
  throw error;
});
const map = L.map("map", { preferCanvas: true }).setView([43.657, -79.39], 14);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution:
    '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
}).addTo(map);
const layer = L.layerGroup().addTo(map);
const titles = {
  Live: "Live fleet",
  Navigator: "Plan a trip",
  Insights: "Delay explorer",
  Predict: "Delay outlook",
};
const options = (list, value) =>
  list
    .map(
      (x) =>
        "<option " +
        (x === value ? "selected" : "") +
        ">" +
        esc(x) +
        "</option>",
    )
    .join("");
const lineOptions =
  '<option value="1">1 · Yonge–University</option><option value="2">2 · Bloor–Danforth</option><option value="4">4 · Sheppard</option>';
const stats = (pairs) =>
  '<div class="stats">' +
  pairs
    .map(
      ([name, n]) =>
        '<div class="stat"><b>' + fmt(n) + "</b>" + name + "</div>",
    )
    .join("") +
  "</div>";
let page,
  revision = 0,
  vehicles = [],
  chosen = "",
  timer;
$("nav").innerHTML = Object.keys(titles)
  .map((k) => "<button>" + k + "</button>")
  .join("");
for (const btn of $("nav").children)
  btn.onclick = () => openPage(btn.textContent);
function openPage(key) {
  $("#error").hidden = true;
  page = key;
  revision++;
  clearInterval(timer);
  for (const btn of $("nav").children)
    btn.classList.toggle("active", btn.textContent === key);
  $("h1").textContent = titles[key];
  status.textContent = "Loading…";
  layer.clearLayers();
  map.closePopup();
  chart.hidden = ["Live", "Navigator"].includes(key);
  $("#map").hidden = !chart.hidden;
  map.invalidateSize();
  chart.innerHTML = "";
  if (key === "Live") fleet();
  else if (key === "Navigator") planner();
  else analysis(key === "Predict");
}
const tram = (r) => /^5\d\d$/.test(r);
const stamp = (t) =>
  new Date(t).toLocaleString("en-CA", {
    ...tz,
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
function fleet() {
  panel.innerHTML =
    '<h2>Surface network</h2><div id="stats"></div><input type="search" aria-label="Find a route" placeholder="Search route number or name"><div class="key"><span>Bus</span><span>Streetcar route</span></div><div class="fleet"></div>';
  map.setView([43.657, -79.39], 14);
  chosen = "";
  $("input").oninput = () => {
    chosen = "";
    draw();
  };
  const id = revision;
  async function update() {
    const positions = await api("live").catch(() => null);
    if (id !== revision) return;
    if (!positions?.length) {
      status.textContent = "Feed unavailable · retrying in 30s";
      $("#error").hidden = false;
      if (vehicles.length) draw();
      return;
    }
    $("#error").hidden = true;
    const newest = Math.max(...positions.map((v) => v.time));
    const stale = Date.now() - newest > 180000;
    vehicles = positions.filter((v) => v.time > newest - 300000);
    status.textContent =
      (stale ? "Saved positions · " : "● Live · ") + stamp(newest);
    draw();
  }
  update();
  timer = setInterval(update, 30000);
}
function draw() {
  const query = $("input").value.toLowerCase().trim();
  const groups = Object.groupBy(vehicles, (v) => v.route);
  const routes = Object.keys(groups)
    .filter((r) =>
      (r + " " + (info.routes[r] || "")).toLowerCase().includes(query),
    )
    .sort(
      (a, b) =>
        Number(favourites.has(b)) - Number(favourites.has(a)) ||
        groups[b].length - groups[a].length,
    );
  if (!routes.includes(chosen)) chosen = "";
  const visible = routes
    .filter((r) => !chosen || chosen === r)
    .flatMap((r) => groups[r]);
  $("#stats").innerHTML = stats([
    ["Vehicles", visible.length],
    ["Routes", chosen ? 1 : routes.length],
  ]);
  $(".fleet").innerHTML =
    routes
      .map(
        (r, i) =>
          '<div class="route"><button data-i="' +
          i +
          '" class="' +
          (r === chosen ? "selected" : "") +
          '"><span class="pill ' +
          (tram(r) ? "tram" : "") +
          '">' +
          esc(r) +
          "</span>" +
          esc(info.routes[r] || "Route " + r) +
          "<em>" +
          groups[r].length +
          '</em></button><button class="star" aria-label="Favourite route ' +
          esc(r) +
          '" aria-pressed="' +
          favourites.has(r) +
          '">' +
          (favourites.has(r) ? "★" : "☆") +
          "</button></div>",
      )
      .join("") || "No matching routes.";
  for (const btn of document.querySelectorAll(".fleet [data-i]")) {
    const route = routes[btn.dataset.i];
    btn.nextElementSibling.onclick = () => {
      if (favourites.has(route)) favourites.delete(route);
      else favourites.add(route);
      preference("routes", [...favourites].join(","));
      draw();
      $(".fleet").scrollTop = 0;
    };
    btn.onclick = () => {
      const r = routes[btn.dataset.i];
      chosen = chosen === r ? "" : r;
      draw();
      if (chosen)
        map.fitBounds(
          groups[r].map((v) => [v.lat, v.lon]),
          { padding: [35, 35], maxZoom: 15 },
        );
      else map.setView([43.657, -79.39], 14);
    };
  }
  layer.clearLayers();
  for (const v of visible)
    L.marker([v.lat, v.lon], {
      keyboard: false,
      icon: L.divIcon({
        className: "pin " + (tram(v.route) ? "tram" : ""),
        html: esc(v.route),
        iconSize: [36, 24],
      }),
    })
      .bindPopup(
        "<b>" +
          esc(v.route) +
          " · " +
          esc(info.routes[v.route] || "") +
          "</b><br>Vehicle " +
          esc(v.id) +
          " · " +
          (v.speed == null ? "Speed unavailable" : v.speed + " km/h") +
          "<br>" +
          stamp(v.time),
      )
      .addTo(layer);
}
const timeLabel = (s) =>
  [Math.floor(s / 3600), Math.floor(s / 60) % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
function departures(options) {
  const [base, ...earlier] = options;
  const best = earlier
    .filter((o) => o.peak !== null && base.peak !== null && o.peak < base.peak)
    .sort((a, b) => a.peak - b.peak)[0];
  const heading = best
    ? "Lower line risk at " + timeLabel(best.dep)
    : earlier.some((o) => o.peak !== null) && base.peak !== null
      ? "No lower estimate found"
      : "No comparable earlier trip";
  return (
    "<h3>" +
    heading +
    "</h3><p>Highest line risk across boarding hours · not a trip probability</p>" +
    options
      .map((o) => {
        const label =
          timeLabel(o.dep) +
          " → " +
          timeLabel(o.arr) +
          " · " +
          (o.peak === null ? "Outside model hours" : o.peak + "%");
        return o === base
          ? "<p>Selected · " + label + "</p>"
          : '<button data-time="' +
              o.time +
              '">' +
              (o === best ? "Recommended · " : "") +
              label +
              "</button>";
      })
      .join("")
  );
}
async function showAlerts(trip, d, id) {
  const feed = await api("alerts").catch(() => null);
  if (id !== revision) return;
  const box = $("#notices");
  if (!feed) {
    box.textContent = "TTC alerts unavailable. Check TTC before travelling.";
    return;
  }
  const local = (ms) => new Date(ms).toLocaleString("sv-SE", tz);
  const serviceTime = (s) =>
    new Date(Date.parse(d) + s * 1000)
      .toISOString()
      .slice(0, 19)
      .replace("T", " ");
  const lines = feed.items.filter((a) =>
    trip.legs.some((l) => l.line === a.line),
  );
  const matches = lines.filter((a) =>
    trip.legs.some(
      (l) =>
        l.line === a.line &&
        (!a.start || local(a.start) <= serviceTime(l.arr)) &&
        (!a.end || local(a.end) >= serviceTime(l.dep)),
    ),
  );
  const current = lines.filter((a) => a.current && !matches.includes(a));
  const group = (title, list) =>
    list.length
      ? "<details><summary>" +
        title +
        " (" +
        list.length +
        ")</summary>" +
        list
          .map(
            (a) =>
              "<p><b>Line " + esc(a.line) + "</b> · " + esc(a.text) + "</p>",
          )
          .join("") +
        "</details>"
      : "";
  const expanded = box
    .querySelector("details[open]")
    ?.querySelector("summary").textContent;
  box.innerHTML =
    "<h3>TTC service alerts</h3>" +
    (group("Possible trip overlap", matches) ||
      "<p>No matching line notices for this time.</p>") +
    group("Other current notices on these lines", current) +
    "<p>Checked " +
    local(feed.checked).slice(11, 16) +
    " Toronto time · Notices may cover only part of a line.</p>";
  for (const detail of box.querySelectorAll("details"))
    detail.open = detail.querySelector("summary").textContent === expanded;
}
function updateScheduleWarning() {
  const warning = $("#schedule-warning");
  const first = info.dates[0],
    last = info.dates.at(-1);
  warning.textContent =
    today < first
      ? "This schedule starts on " + first + ". Today's trips are unavailable."
      : today > last
        ? "This schedule expired after " + last + ". Only past trips are shown."
        : "";
  warning.hidden = !warning.textContent;
}
function savedJourneys(form, stations) {
  const f = form.elements;
  let saved = [];
  try {
    saved = JSON.parse(preference("journeys") || "[]").filter(
      (j) =>
        j &&
        stations.includes(j.from) &&
        stations.includes(j.to) &&
        j.from !== j.to &&
        typeof j.time === "string" &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(j.time),
    );
  } catch {
    // Ignore malformed browser data.
  }
  form.insertAdjacentHTML(
    "afterend",
    `
    <section class="journeys">
      <button id="save-journey">☆ Save journey</button>
      <span role="status"></span>
      <div id="saved-list"></div>
    </section>`,
  );
  const list = $("#saved-list");
  const status = $(".journeys span");
  function persist(next) {
    const data = JSON.stringify(next);
    preference("journeys", data);
    if (preference("journeys") !== data) {
      status.textContent = "Browser storage unavailable.";
      return;
    }
    saved = next;
    status.textContent = "";
    render();
  }
  function render() {
    list.innerHTML = saved.length
      ? "<h3>Saved journeys</h3><small>Uses the selected service day</small>"
      : "";
    for (const j of saved) {
      const row = document.createElement("div");
      const use = document.createElement("button");
      use.textContent = j.from + " → " + j.to + " · " + j.time;
      use.onclick = () => {
        f.from.value = j.from;
        f.to.value = j.to;
        f.time.value = j.time;
        status.textContent = "";
        form.requestSubmit();
      };
      const remove = document.createElement("button");
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", "Remove " + use.textContent);
      remove.onclick = () => persist(saved.filter((item) => item !== j));
      row.append(use, remove);
      list.append(row);
    }
  }
  $("#save-journey").onclick = () => {
    if (!form.reportValidity()) return;
    const from = f.from.value,
      to = f.to.value,
      time = f.time.value;
    if (from === to) status.textContent = "Choose different stations.";
    else if (
      saved.some((j) => j.from === from && j.to === to && j.time === time)
    )
      status.textContent = "Already saved.";
    else persist([{ from, to, time }, ...saved]);
  };
  form.addEventListener("change", () => (status.textContent = ""));
  render();
}
function planner() {
  const stations = Object.keys(info.stations).sort();
  status.textContent =
    "Schedule · " + info.dates[0] + " to " + info.dates.at(-1);
  panel.innerHTML =
    '<button class="swap">⇅ Swap</button><h2>Subway trip</h2><p>Lines 1, 2 & 4 · Scheduled service</p><form><label>From<select name="from">' +
    options(stations, "Union") +
    '</select></label><label>To<select name="to">' +
    options(stations, "Kipling") +
    '</select></label><div class="row"><label>Service day<select name="d">' +
    options(
      info.dates,
      today < info.dates[0]
        ? info.dates[0]
        : info.dates.includes(today)
          ? today
          : info.dates.at(-1),
    ) +
    '</select></label><label>Leave after<input required type="time" name="time" value="08:00"></label></div><button class="cta">Find earliest arrival →</button></form><div id="result"></div>';
  const form = $("form"),
    f = form.elements;
  form.insertAdjacentHTML(
    "beforebegin",
    '<div id="schedule-warning" role="status"></div>',
  );
  updateScheduleWarning();
  savedJourneys(form, stations);
  $(".swap").onclick = () => {
    [f.from.value, f.to.value] = [f.to.value, f.from.value];
    form.requestSubmit();
  };
  form.onchange = () => {
    clearInterval(timer);
    layer.clearLayers();
    $("#result").textContent = "Update your trip to see new directions.";
    revision++;
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    clearInterval(timer);
    const id = ++revision;
    const params = Object.fromEntries(new FormData(form));
    const trip = await api("plan", params);
    if (id !== revision) return;
    layer.clearLayers();
    if (!trip) {
      $("#result").textContent =
        params.from === params.to
          ? "Choose different stations."
          : "No later train found. Try an earlier time.";
      return;
    }
    const forecasts = await Promise.all(
      trip.legs.map(({ line }) => api("predict", { line, d: params.d })),
    );
    if (id !== revision) return;
    const points = [];
    let html = stats([
      ["On journey", Math.ceil((trip.arr - trip.legs[0].dep) / 60) + " min"],
      ["Arrival", timeLabel(trip.arr)],
    ]);
    for (const [index, leg] of trip.legs.entries()) {
      const forecast = forecasts[index];
      const hour = Math.floor(leg.dep / 3600);
      const useMean = forecast.score >= forecast.baseline;
      const probability = useMean ? forecast.rate : forecast.values[hour - 6];
      const risk =
        hour >= 6 && hour < 24
          ? '<div class="muted">' +
            (probability * 100).toFixed(1) +
            "% line risk · " +
            (useMean
              ? "historical average"
              : timeLabel(hour * 3600) + " hour") +
            "</div>"
          : "";
      const color = { 1: "#cf9c00", 2: "#088660", 4: "#a63293" }[leg.line];
      const coords = leg.path.map((s) => info.stations[s]);
      points.push(...coords);
      L.polyline(coords, { color, weight: 6 }).addTo(layer);
      coords.forEach((c, i) =>
        L.circleMarker(c, {
          radius: !i || i === coords.length - 1 ? 7 : 4,
          color,
          fillColor: "white",
          fillOpacity: 1,
        })
          .bindTooltip(esc(leg.path[i]))
          .addTo(layer),
      );
      html +=
        '<div class="leg" style="--line:' +
        color +
        '"><b>' +
        timeLabel(leg.dep) +
        " · Line " +
        leg.line +
        "</b><br>" +
        esc(leg.path[0]) +
        " → " +
        esc(leg.path.at(-1)) +
        "<details><summary>" +
        (coords.length - 1) +
        " stops toward " +
        esc(leg.toward) +
        "</summary>" +
        leg.path.map(esc).join(" → ") +
        "</details>" +
        risk +
        "</div>";
    }
    map.fitBounds(points, { padding: [35, 35] });
    $("#result").innerHTML =
      html +
      '<div id="notices">Checking TTC alerts…</div>' +
      (trip.options ? departures(trip.options) : String()) +
      "<p>Line risk estimates a 5+ minute delay anywhere on the line during the departure hour. See Predict for model performance.</p><p>Allows 5 minutes to change trains, 8 at Spadina. Map connects stations directly. No live disruption adjustments.</p>";
    for (const button of panel.querySelectorAll("[data-time]"))
      button.onclick = () => {
        f.time.value = button.dataset.time;
        form.requestSubmit();
      };
    showAlerts(trip, params.d, id);
    timer = setInterval(() => showAlerts(trip, params.d, id), 60000);
  };
  form.requestSubmit();
}
function bars(values, start, unit, heading) {
  chart.innerHTML =
    "<h2>" +
    heading +
    '</h2><div class="bars">' +
    values
      .map(
        (v, i) =>
          '<button aria-label="' +
          (start + i) +
          ":00 " +
          v +
          unit +
          '" class="bar" style="height:' +
          (100 * v) / Math.max(1, ...values) +
          '%"><span>' +
          (i % 2 ? "" : i + start) +
          "</span></button>",
      )
      .join("") +
    '</div><div id="readout"></div><div id="extra"></div>';
  const buttons = [...$(".bars").children];
  buttons.forEach(
    (btn, i) =>
      (btn.onfocus =
        btn.onclick =
        btn.onmouseenter =
          () => {
            buttons.forEach((b) => b.classList.toggle("on", b === btn));
            $("#readout").innerHTML =
              "<b>" +
              timeLabel((start + i) * 3600) +
              " – " +
              timeLabel((start + i + 1) * 3600) +
              " &nbsp; · &nbsp; " +
              fmt(values[i]) +
              unit +
              "</b>";
          }),
  );
  buttons[values.indexOf(Math.max(...values))].onclick();
}
function analysis(ml) {
  status.textContent = "History · " + info.start + " to " + info.end;
  const months = [];
  for (
    let d = info.start.slice(0, 7);
    d <= info.end.slice(0, 7);
    d = new Date(Date.parse(d + "-01") + 32 * 86400000)
      .toISOString()
      .slice(0, 7)
  )
    months.push(d);
  panel.innerHTML =
    "<h2>" +
    (ml ? "Estimate risk" : "Explore incidents") +
    '</h2><form><label>Subway line<select name="line">' +
    (ml ? "" : '<option value="">All three lines</option>') +
    lineOptions +
    "</select></label>" +
    (ml
      ? '<label>Travel date<input required type="date" name="d" value="' +
        today +
        '"></label>'
      : '<label>Month<select name="month"><option value="">Entire period</option>' +
        options(months.reverse()) +
        "</select></label>") +
    '</form><div id="summary"></div>';
  const form = $("form");
  form.onchange = async () => {
    if (!form.checkValidity()) return;
    const id = ++revision;
    const a = await api(
      ml ? "predict" : "insights",
      Object.fromEntries(new FormData(form)),
    );
    if (id !== revision || !a) return;
    if (ml) {
      const fallback = a.score >= a.baseline;
      const values = a.values.map(
        (v) => +(100 * (fallback ? a.rate : v)).toFixed(1),
      );
      bars(values, 6, "% chance", "Hourly delay risk");
      $("#summary").innerHTML =
        '<div class="focus">Lowest estimated risk<big>' +
        Math.min(...values) +
        "%</big>" +
        (fallback
          ? "All hours · historical average"
          : timeLabel((6 + values.indexOf(Math.min(...values))) * 3600) +
            " – " +
            timeLabel((7 + values.indexOf(Math.min(...values))) * 3600)) +
        "</div><p>Chance of at least one reported delay of 5+ minutes anywhere on this line during the hour. This does not measure your individual trip.</p>";
      $("#extra").innerHTML =
        "<h3>How reliable is this estimate?</h3><p>Logistic regression learns patterns by weekday and hour. Dates on the same weekday share estimates. No weather, events or live incidents are used.</p>" +
        stats([
          ["Model Brier score", a.score.toFixed(5)],
          ["Average Brier score", a.baseline.toFixed(5)],
        ]) +
        "<p>Lower is better. Tested on " +
        fmt(a.n) +
        " hourly windows from " +
        a.cut +
        " onward. " +
        (fallback
          ? "The historical average performed better, so it is shown above."
          : "The model performed better, so it is shown above.") +
        "</p>";
    } else {
      bars(a.bins, 0, " min reported", "Delay minutes by hour");
      $("#summary").innerHTML =
        '<div class="focus">Reported delay minutes<big>' +
        fmt(a.total) +
        "</big>" +
        fmt(a.count) +
        " positive-delay reports</div>" +
        stats([
          ["5+ min reports", a.major],
          ["Mean minutes", a.count ? (a.total / a.count).toFixed(1) : "—"],
        ]) +
        "<p>Includes positive delays on Lines 1, 2 and 4 with a single recognized line code. Totals can overlap and do not measure passenger time lost or on-time performance.</p>";
      $("#extra").innerHTML =
        "<h3>Locations with the most delay minutes</h3>" +
        a.top
          .map(
            ([s, n]) =>
              '<div class="rank">' + esc(s) + "<b>" + fmt(n) + " min</b></div>",
          )
          .join("");
    }
  };
  form.onchange();
}
openPage("Live");
