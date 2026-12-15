# Signal TO

As a second-year student at Toronto Metropolitan University, I built Signal TO around a question that comes up when planning a trip to campus. How much can public TTC data tell me about a commute?

The app combines live bus and streetcar locations, subway schedules and historical delay reports. It runs locally with Node.js and plain browser JavaScript.

![Signal TO showing live routes on a map of downtown Toronto](screenshots/desktop.png)

## Run locally

Use Node.js 24.6+ or 26 and npm. The included snapshots let the planner, analytics and model run without downloading a schedule first.

```sh
npm ci
npm start
```

Open http://127.0.0.1:4173. On Windows, use npm.cmd if PowerShell blocks npm.ps1. Internet access is needed for new vehicle observations and street tiles.

- Run `npm test` for offline engine tests.
- With the server running, run `npm run smoke` for desktop and mobile browser checks. Requires Edge, or set BROWSER_CHANNEL to chrome for locally installed Chrome. The test updates `screenshots/desktop.png`.
- Run `npm run refresh` to rebuild the subway data from Toronto Open Data. Restart the server after rebuilding. Allow at least 2 GB of free RAM. Check the validity dates before replacing a timetable because Toronto may publish a future schedule.

## A short demo

1. Search for a route in **Live**, select it and open a vehicle marker. Click the star to pin the route when vehicles are reporting. Favourites and the light or dark theme are saved in this browser.
2. In Navigator, try Union to Kipling at 08:00 on a weekday. Expand the legs, inspect line risk and reverse the journey.
3. In Insights, compare the hourly profile for Lines 1 and 2 in the same month. Identify locations with the most reported minutes.
4. In Predict, change the weekday and compare model performance with the constant baseline. Try Line 4 to see how the app handles a weaker model.

## Design and tradeoffs

| Layer | Implementation |
| --- | --- |
| Browser | JavaScript modules, responsive CSS, Leaflet, OpenStreetMap |
| HTTP | Node server bound to loopback, explicit asset allowlist and six read-only JSON endpoints |
| Live | Protobuf decoding of TTC BusTime GTFS Realtime, shared in-flight request, 20-second server cache, 30-second UI polling |
| Preparation | ZIP extraction, CSV joins, stop sequence ordering, normalization of Bloor and Yonge platforms into one interchange |
| Routing | Earliest-arrival connection scan with per-train boarding state, service calendars and exception dates |
| Forecasting | L2-regularized logistic regression trained at startup using deterministic batch gradient descent |

### Departure comparisons and alerts

Navigator also searches 15 and 30 minutes earlier. It recommends a lower maximum boarding-hour line risk across legs, comparing estimates rounded to one decimal place. This is a comparison metric, not the probability of a personal delay.

Navigator checks [TTC route notices](https://alerts.ttc.ca/api/alerts/list) every minute. Published windows are compared with scheduled legs in Toronto time. Notices can apply to only some stops or hours and do not alter routing. Other current notices appear separately.

### Coverage

The bundled timetable covers December 20, 2026 through January 2, 2027. Navigator supports 70 stations on Lines 1, 2 and 4. Times belong to the selected service day, so 25:00 means 01:00 the following morning. Transfers use five minutes, or eight at Spadina. The planner assumes trains run as published. Walking access, elevator outages, surface transfers and live disruptions are outside its current scope.

Vehicle positions cover the surface network. The client filters observations more than five minutes behind the newest one. If the newest observation is more than three minutes old the display switches to saved positions. A failed refresh keeps the last successful result or the bundled snapshot. Route numbers in the 500s are marked as streetcar routes, including possible replacement buses.

The historical snapshot contains 49,799 records from January 2025 through October 2026. Only unambiguous YU, YUS, BD and SHP records with nonnegative delay values are retained. Insights counts positive delays and groups location labels as reported. Incidents can overlap. The data lack a denominator of scheduled and completed trips, so these figures cannot establish an on-time percentage.

### What the model predicts

For each line and clock hour between 06:00 and midnight, the target is one if at least one report starts with a delay of five minutes or more during that hour. Unreported windows are treated as negatives. Missing reports and service closures could bias the result. The features are hour and weekday indicators plus an intercept.

The first 80% of dates train the model. The final 20% compare mean squared probability error (Brier score) against the training-period event rate. Lower scores are better. The app uses the better performer per line. Because this holdout also selects the displayed estimator, a separate future evaluation is needed to measure post-selection performance.

| Line | Logistic | Constant |
| --- | ---: | ---: |
| 1 | 0.18115 | 0.18558 |
| 2 | 0.15371 | 0.15508 |
| 4 | 0.01840 | 0.01840 |

The constant estimate narrowly wins on Line 4 before rounding. The line-wide probability does not predict an individual rider's arrival time.

## Challenges and lessons

- A map can still look current after a feed outage. The timestamp and saved-position label help riders check how old the locations are.
- The earliest train at a station may leave too little time for a transfer. The planner keeps track of the train a rider is already on and adds walking time when changing trains.
- Line 4 showed why a simple baseline matters. The historical average edged out the trained model, so the app uses that average for this line.

## Next steps

Compare predictions against a new month of reports and check how often predicted risks match observed outcomes. For routing, handle overlapping timetable releases so the current schedule stays available when the next one arrives.

## Data and attribution

Contains information licensed under the [Open Government Licence – Toronto](https://open.toronto.ca/open-data-licence/).

- [TTC routes and schedules](https://open.toronto.ca/dataset/ttc-routes-and-schedules/)
- [TTC subway delay data](https://open.toronto.ca/dataset/ttc-subway-delay-data/)
- [TTC BusTime](https://open.toronto.ca/dataset/ttc-bustime-real-time-next-vehicle-arrival-nvas/)
- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Review the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/) before public deployment.
