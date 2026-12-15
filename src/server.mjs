import http from "node:http";
import { readFileSync } from "node:fs";
import { info, predict, insights } from "./engine.mjs";
import { compare, alerts } from "./journey.mjs";
import { live } from "./vehicles.mjs";
const files = {
  "/": "public/index.html",
  "/app.js": "public/app.js",
  "/style.css": "public/style.css",
  "/leaflet.js": "node_modules/leaflet/dist/leaflet.js",
  "/leaflet.css": "node_modules/leaflet/dist/leaflet.css",
};
const handlers = {
  "/api/info": () => info,
  "/api/plan": compare,
  "/api/alerts": alerts,
  "/api/predict": predict,
  "/api/insights": insights,
  "/api/live": live,
};
http
  .createServer(async (req, res) => {
    try {
      const { pathname: p, searchParams: q } = new URL(
        req.url,
        "http://localhost",
      );
      if (Object.hasOwn(files, p)) {
        const path = files[p];
        res.setHeader(
          "Content-Type",
          {
            js: "text/javascript",
            css: "text/css",
            html: "text/html",
          }[path.split(".").pop()] + "; charset=utf-8",
        );
        return res.end(readFileSync(path));
      }
      if (Object.hasOwn(handlers, p)) {
        res.setHeader("Content-Type", "application/json");
        return res.end(
          JSON.stringify(await handlers[p](Object.fromEntries(q))),
        );
      }
      res.writeHead(404).end();
    } catch (e) {
      console.error(e);
      res.writeHead(500).end();
    }
  })
  .listen(4173, "127.0.0.1", () =>
    console.log("Signal TO http://127.0.0.1:4173"),
  );
