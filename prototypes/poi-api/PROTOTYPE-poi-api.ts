/**
 * PROTOTYPE — THROWAWAY. Not production code. Wipe me.
 *
 * Question it answers: does the tiny POI API shape feel right?
 *   (wayfinder ticket #8 — endpoint signatures + payload shapes)
 *
 * In-memory only. No DB, no auth beyond a string compare, no error handling
 * beyond what the walkthrough exercises. Everything it encodes traces to
 * ADR-0001..0006 plus the twelve shape decisions taken on #8.
 *
 *   bun prototypes/poi-api/PROTOTYPE-poi-api.ts          # scripted walkthrough
 *   bun prototypes/poi-api/PROTOTYPE-poi-api.ts --serve  # curl it on :8787
 */

const OWNER_TOKEN = "prototype-owner-token";

// ---------------------------------------------------------------------------
// Types — ADR-0001 (POI), ADR-0004 (point_log + membership edge)
// ---------------------------------------------------------------------------

type Visibility = "public" | "private";

type Poi = {
  id: string;
  name: string;
  kind: string;
  tags: string[];
  lng: number;
  lat: number;
  properties: Record<string, unknown>;
  visibility: Visibility;
  created_at: string;
  updated_at: string;
};

type PointLog = Omit<Poi, "lng" | "lat">;

/** {point_log_id, poi_id, position, properties} — position is storage-only */
type Edge = {
  point_log_id: string;
  poi_id: string;
  position: number;
  properties: Record<string, unknown>;
};

// ---------------------------------------------------------------------------
// Seed — shaped after a real field-guides-alpha day route (Alabama Hills)
// ---------------------------------------------------------------------------

const T = "2026-07-28T17:00:00.000Z";
const poi = (
  id: string, name: string, kind: string, tags: string[],
  lng: number, lat: number, properties: Record<string, unknown>,
  visibility: Visibility = "public",
): Poi => ({ id, name, kind, tags, lng, lat, properties, visibility, created_at: T, updated_at: T });

const pois = new Map<string, Poi>(
  ([
    poi("0198c1aa-0000-7000-8000-000000000001", "Mobius Arch", "arch", ["sunrise", "short_walk"],
      -118.1187, 36.6027, { elevation_m: 1494, locale: "Alabama Hills, CA" }),
    poi("0198c1aa-0000-7000-8000-000000000002", "Movie Road Pullout", "trailhead", ["roadside", "parking"],
      -118.1215, 36.6089, { elevation_m: 1481, surface: "graded dirt" }),
    poi("0198c1aa-0000-7000-8000-000000000003", "Boot Arch", "arch", ["sunset", "scramble"],
      -118.1301, 36.5934, { elevation_m: 1520 }),
    poi("0198c1aa-0000-7000-8000-000000000004", "Whitney Portal Road Overlook", "viewpoint", ["sunrise"],
      -118.1442, 36.5871, { elevation_m: 1602 }),
    // private: an unpublished spot the owner keeps (ADR-0002)
    poi("0198c1aa-0000-7000-8000-000000000005", "Unnamed slot canyon", "slot_canyon", ["fragile"],
      -118.1502, 36.6141, { elevation_m: 1558, note: "do not publish" }, "private"),
  ] as Poi[]).map((p) => [p.id, p]),
);

const LOG_A = "0198c1bb-0000-7000-8000-0000000000a1";
const pointLogs = new Map<string, PointLog>([
  [LOG_A, {
    id: LOG_A,
    name: "Day 2 — Alabama Hills dawn to dusk",
    kind: "adventure",
    tags: ["eastern_sierra", "one_day"],
    properties: { distance_km: 14.2, difficulty: "easy", vehicle: "any" },
    visibility: "public",
    created_at: T,
    updated_at: T,
  }],
]);

// visit-specific annotation lives on the edge (ADR-0006's seam table)
const edges: Edge[] = [
  { point_log_id: LOG_A, poi_id: "0198c1aa-0000-7000-8000-000000000002", position: 0,
    properties: { when: "05:10", teaser: "Park here; everything is on foot from now on.", directions: "2.7 mi up Movie Rd" } },
  { point_log_id: LOG_A, poi_id: "0198c1aa-0000-7000-8000-000000000001", position: 1,
    properties: { when: "05:40", theShot: "Whitney framed through the arch, 16mm, f/11", badge: "must" } },
  { point_log_id: LOG_A, poi_id: "0198c1aa-0000-7000-8000-000000000005", position: 2, // private member
    properties: { when: "10:00", optional: true } },
  { point_log_id: LOG_A, poi_id: "0198c1aa-0000-7000-8000-000000000003", position: 3,
    properties: { when: "19:35", theShot: "Backlit boot silhouette", badge: "must" } },
];

// ---------------------------------------------------------------------------
// Representation — flat is canonical; `format=geojson` re-renders POIs only,
// wherever a POI appears. Coordinates are always 2D WGS84; elevation stays in
// the opaque `properties` bag (ADR-0001).
// ---------------------------------------------------------------------------

const flatPoi = (p: Poi, distance_m?: number) => ({
  id: p.id, name: p.name, kind: p.kind, tags: p.tags,
  lng: p.lng, lat: p.lat,
  properties: p.properties,
  visibility: p.visibility,
  ...(distance_m === undefined ? {} : { distance_m: Math.round(distance_m) }),
  created_at: p.created_at, updated_at: p.updated_at,
});

const geoPoi = (p: Poi, distance_m?: number) => ({
  type: "Feature",
  id: p.id,
  geometry: { type: "Point", coordinates: [p.lng, p.lat] },
  properties: {
    name: p.name, kind: p.kind, tags: p.tags, visibility: p.visibility,
    ...(distance_m === undefined ? {} : { distance_m: Math.round(distance_m) }),
    created_at: p.created_at, updated_at: p.updated_at,
    properties: p.properties, // GeoJSON reserves `properties`; the bag nests. Known tax.
  },
});

const renderPoi = (p: Poi, format: string, distance_m?: number) =>
  format === "geojson" ? geoPoi(p, distance_m) : flatPoi(p, distance_m);

const renderPoiList = (list: Array<{ p: Poi; d?: number }>, format: string) =>
  format === "geojson"
    ? { type: "FeatureCollection", features: list.map(({ p, d }) => geoPoi(p, d)) }
    : { data: list.map(({ p, d }) => flatPoi(p, d)) };

// ---------------------------------------------------------------------------
// Query — bounded surface from ADR-0003. Every filter narrows (AND).
// No pagination; `limit` is top-N and only meaningful with `near`.
// ---------------------------------------------------------------------------

const haversine = (aLng: number, aLat: number, bLng: number, bLat: number) => {
  const R = 6371008.8, r = Math.PI / 180;
  const dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

const visibleTo = (v: Visibility, isOwner: boolean) => isOwner || v === "public";

function queryPois(q: URLSearchParams, isOwner: boolean) {
  let out = [...pois.values()].filter((p) => visibleTo(p.visibility, isOwner));

  const kind = q.get("kind");
  if (kind) out = out.filter((p) => p.kind === kind);

  const tags = q.get("tags");
  if (tags) {
    const want = tags.split(",");
    out = out.filter((p) => want.every((t) => p.tags.includes(t))); // AND
  }

  const vis = q.get("visibility"); // owner-only audit filter
  if (vis) out = out.filter((p) => p.visibility === vis);

  const bbox = q.get("bbox");
  if (bbox) {
    const [w, s, e, n] = bbox.split(",").map(Number);
    out = out.filter((p) => p.lng >= w && p.lng <= e && p.lat >= s && p.lat <= n);
  }

  const near = q.get("near");
  if (near) {
    const [lng, lat] = near.split(",").map(Number);
    const radius = Number(q.get("radius_m") ?? Infinity);
    const withD = out
      .map((p) => ({ p, d: haversine(lng, lat, p.lng, p.lat) }))
      .filter(({ d }) => d <= radius)
      .sort((a, b) => a.d - b.d);
    const limit = q.get("limit");
    return limit ? withD.slice(0, Number(limit)) : withD; // top-N, not page 1
  }

  return out.sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ p, d: undefined as number | undefined }));
}

// ---------------------------------------------------------------------------
// point_log rendering — get-one embeds its ordered POIs. No `position` on the
// wire: array order IS the order, matching the write side.
// ---------------------------------------------------------------------------

const logMembers = (logId: string, isOwner: boolean, format: string) =>
  edges
    .filter((e) => e.point_log_id === logId)
    .sort((a, b) => a.position - b.position)
    .map((e) => ({ e, p: pois.get(e.poi_id)! }))
    // ADR-0004: a log never widens a member's visibility
    .filter(({ p }) => visibleTo(p.visibility, isOwner))
    .map(({ e, p }) => ({ properties: e.properties, poi: renderPoi(p, format) }));

const renderLog = (l: PointLog, isOwner: boolean, format: string) => ({
  id: l.id, name: l.name, kind: l.kind, tags: l.tags,
  properties: l.properties, visibility: l.visibility,
  created_at: l.created_at, updated_at: l.updated_at,
  members: logMembers(l.id, isOwner, format),
});

const shallowLog = ({ id, name, kind, tags, properties, visibility, created_at, updated_at }: PointLog) =>
  ({ id, name, kind, tags, properties, visibility, created_at, updated_at });

/** whole-log replace: array index becomes position */
function replaceMembers(logId: string, members: Array<{ poi_id: string; properties?: Record<string, unknown> }>) {
  for (let i = edges.length - 1; i >= 0; i--) if (edges[i].point_log_id === logId) edges.splice(i, 1);
  members.forEach((m, i) =>
    edges.push({ point_log_id: logId, poi_id: m.poi_id, position: i, properties: m.properties ?? {} }));
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

let seq = 6;
const mintId = (prefix: string) => `${prefix}-0000-7000-8000-${String(++seq).padStart(12, "0")}`;

type Res = { status: number; body: unknown };
const err = (status: number, message: string, extra: Record<string, unknown> = {}): Res =>
  ({ status, body: { error: message, ...extra } });

const SERVER_OWNED = ["id", "created_at", "updated_at"];
function validate(body: any, required: string[]): string | null {
  for (const k of SERVER_OWNED) if (k in body) return `${k} is server-owned and cannot be set`;
  for (const k of required) if (body[k] === undefined) return `${k} is required`;
  if (body.visibility && !["public", "private"].includes(body.visibility)) return "visibility must be public or private";
  return null;
}

function handle(method: string, rawPath: string, isOwner: boolean, body?: any): Res {
  const url = new URL(rawPath, "http://x");
  const q = url.searchParams;
  const format = q.get("format") ?? "json";
  const seg = url.pathname.split("/").filter(Boolean);

  // ---- /pois ----
  if (seg[0] === "pois") {
    if (seg.length === 1 && method === "GET") {
      return { status: 200, body: renderPoiList(queryPois(q, isOwner), format) };
    }
    if (seg.length === 1 && method === "POST") {
      if (!isOwner) return err(401, "owner token required");
      const bad = validate(body, ["name", "kind", "lng", "lat"]);
      if (bad) return err(400, bad);
      const p: Poi = {
        id: mintId("0198c1aa"),
        name: body.name, kind: body.kind,
        tags: body.tags ?? [],
        lng: body.lng, lat: body.lat,
        properties: body.properties ?? {},
        visibility: body.visibility ?? "private", // safe default
        created_at: T, updated_at: T,
      };
      pois.set(p.id, p);
      return { status: 201, body: renderPoi(p, format) };
    }

    const p = pois.get(seg[1] ?? "");
    if (method === "GET") {
      // 404 for private-to-anonymous: indistinguishable from absent, nothing leaks
      if (!p || !visibleTo(p.visibility, isOwner)) return err(404, "not found");
      return { status: 200, body: renderPoi(p, format) };
    }
    if (!isOwner) return err(401, "owner token required");
    if (!p) return err(404, "not found");
    if (method === "PATCH") {
      const bad = validate(body, []);
      if (bad) return err(400, bad);
      Object.assign(p, body, { updated_at: T });
      return { status: 200, body: renderPoi(p, format) };
    }
    if (method === "DELETE") {
      const refs = edges.filter((e) => e.poi_id === p.id);
      if (refs.length && q.get("force") !== "true") {
        const logs = [...new Set(refs.map((e) => e.point_log_id))]
          .map((id) => ({ id, name: pointLogs.get(id)?.name }));
        return err(409, `poi is referenced by ${logs.length} point_log(s)`, { point_logs: logs });
      }
      for (let i = edges.length - 1; i >= 0; i--) if (edges[i].poi_id === p.id) edges.splice(i, 1);
      pois.delete(p.id);
      return { status: 204, body: null };
    }
  }

  // ---- /point-logs ----
  if (seg[0] === "point-logs") {
    if (seg.length === 1 && method === "GET") {
      const kind = q.get("kind");
      const tags = q.get("tags")?.split(",");
      const list = [...pointLogs.values()]
        .filter((l) => visibleTo(l.visibility, isOwner))
        .filter((l) => !kind || l.kind === kind)
        .filter((l) => !tags || tags.every((t) => l.tags.includes(t)))
        .map(shallowLog); // list is shallow; get-one is the embedding endpoint
      return { status: 200, body: { data: list } };
    }
    if (seg.length === 1 && method === "POST") {
      if (!isOwner) return err(401, "owner token required");
      const bad = validate(body, ["name", "kind"]);
      if (bad) return err(400, bad);
      const l: PointLog = {
        id: mintId("0198c1bb"),
        name: body.name, kind: body.kind,
        tags: body.tags ?? [],
        properties: body.properties ?? {},
        visibility: body.visibility ?? "private",
        created_at: T, updated_at: T,
      };
      pointLogs.set(l.id, l);
      if (body.members) replaceMembers(l.id, body.members); // members inline — one round-trip
      return { status: 201, body: renderLog(l, isOwner, format) };
    }

    const l = pointLogs.get(seg[1] ?? "");
    if (method === "GET") {
      if (!l || !visibleTo(l.visibility, isOwner)) return err(404, "not found");
      return { status: 200, body: renderLog(l, isOwner, format) };
    }
    if (!isOwner) return err(401, "owner token required");
    if (!l) return err(404, "not found");
    if (method === "PATCH") {
      const bad = validate(body, []);
      if (bad) return err(400, bad);
      const { members, ...fields } = body;
      Object.assign(l, fields, { updated_at: T });
      if (members !== undefined) replaceMembers(l.id, members); // present ⇒ replace; absent ⇒ untouched
      return { status: 200, body: renderLog(l, isOwner, format) };
    }
    if (method === "DELETE") {
      for (let i = edges.length - 1; i >= 0; i--) if (edges[i].point_log_id === l.id) edges.splice(i, 1);
      pointLogs.delete(l.id);
      return { status: 204, body: null };
    }
  }

  return err(404, "not found");
}

// ---------------------------------------------------------------------------
// Walkthrough — surface the state after every call
// ---------------------------------------------------------------------------

const show = (label: string, method: string, path: string, isOwner: boolean, body?: any) => {
  const res = handle(method, path, isOwner, body);
  console.log(`\n\x1b[1m── ${label}\x1b[0m`);
  console.log(`\x1b[2m${method} ${path}   ${isOwner ? "Authorization: Bearer <owner>" : "(anonymous)"}\x1b[0m`);
  if (body) console.log(`\x1b[2mrequest:\x1b[0m ${JSON.stringify(body)}`);
  console.log(`\x1b[2m→ ${res.status}\x1b[0m ${JSON.stringify(res.body, null, 2)}`);
};

function walkthrough() {
  console.log("\n\x1b[1mPOI API prototype — placething\x1b[0m  (throwaway; in-memory)");

  show("1. Create a POI — visibility defaults to private", "POST", "/pois", true, {
    name: "Lone Pine Peak spur", kind: "viewpoint", tags: ["sunrise"],
    lng: -118.1622, lat: 36.5798, properties: { elevation_m: 1710 },
  });
  show("2. Create rejects server-owned fields", "POST", "/pois", true, {
    id: "hand-picked", name: "x", kind: "y", lng: 0, lat: 0,
  });
  show("3. Create rejects missing required field", "POST", "/pois", true, { name: "x", kind: "y", lng: 0 });

  show("4. Get one POI — flat (canonical)", "GET", "/pois/0198c1aa-0000-7000-8000-000000000001", true);
  show("5. Same POI — geojson skin", "GET", "/pois/0198c1aa-0000-7000-8000-000000000001?format=geojson", true);

  show("6. bbox", "GET", "/pois?bbox=-118.14,36.59,-118.10,36.62", true);
  show("7. near + radius + top-N, distance-sorted", "GET", "/pois?near=-118.1187,36.6027&radius_m=5000&limit=3", true);
  show("8. tags AND (both, not either)", "GET", "/pois?tags=sunrise,short_walk", true);
  show("9. Anonymous — private POI absent from results", "GET", "/pois?kind=slot_canyon", false);
  show("10. Anonymous get private POI — 404, not 403", "GET", "/pois/0198c1aa-0000-7000-8000-000000000005", false);

  show("11. Create a whole day in one call — members inline", "POST", "/point-logs", true, {
    name: "Day 3 — Whitney Portal", kind: "adventure", tags: ["eastern_sierra"], visibility: "public",
    members: [
      { poi_id: "0198c1aa-0000-7000-8000-000000000004", properties: { when: "05:15", badge: "must" } },
      { poi_id: "0198c1aa-0000-7000-8000-000000000003", properties: { when: "18:40" } },
    ],
  });

  show("12. Get one log as owner — 4 ordered members, no `position`", "GET", `/point-logs/${LOG_A}`, true);
  show("13. Same log anonymous — private member gone, no gap", "GET", `/point-logs/${LOG_A}`, false);
  show("14. Log + geojson — envelope flat, members are Features", "GET", `/point-logs/${LOG_A}?format=geojson`, false);

  show("15. PATCH without `members` — membership untouched", "PATCH", `/point-logs/${LOG_A}`, true,
    { name: "Day 2 — Alabama Hills (revised)" });
  show("16. PATCH with `members` — whole-log replace, reordered", "PATCH", `/point-logs/${LOG_A}`, true, {
    members: [
      { poi_id: "0198c1aa-0000-7000-8000-000000000003", properties: { when: "06:05" } },
      { poi_id: "0198c1aa-0000-7000-8000-000000000002", properties: { when: "09:00" } },
    ],
  });

  show("17. Delete a referenced POI — 409 names the logs", "DELETE", "/pois/0198c1aa-0000-7000-8000-000000000003", true);
  show("18. …with force", "DELETE", "/pois/0198c1aa-0000-7000-8000-000000000003?force=true", true);
  show("19. Log now shorter", "GET", `/point-logs/${LOG_A}`, true);
  show("20. List logs — shallow, no members", "GET", "/point-logs?kind=adventure", true);
  console.log("");
}

// ---------------------------------------------------------------------------

if (process.argv.includes("--serve")) {
  Bun.serve({
    port: 8787,
    async fetch(req) {
      const isOwner = req.headers.get("authorization") === `Bearer ${OWNER_TOKEN}`;
      const body = req.method === "GET" || req.method === "DELETE" ? undefined : await req.json().catch(() => ({}));
      const u = new URL(req.url);
      const res = handle(req.method, u.pathname + u.search, isOwner, body);
      return new Response(res.body === null ? null : JSON.stringify(res.body, null, 2), {
        status: res.status,
        headers: { "content-type": "application/json" },
      });
    },
  });
  console.log(`PROTOTYPE serving on http://localhost:8787  (owner token: ${OWNER_TOKEN})`);
} else {
  walkthrough();
}
