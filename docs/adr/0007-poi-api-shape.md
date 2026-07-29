# ADR-0007: POI API shape and payloads

- **Status:** Accepted
- **Date:** 2026-07-28
- **Decides:** [#8 Design the tiny POI API + payload prototype](https://github.com/kissmygritts/placething/issues/8)
- **Part of:** [#1 Wayfinder map: placething POI capability spec](https://github.com/kissmygritts/placething/issues/1)

## Context

Every prior ADR deferred concrete wire detail to this one:
[ADR-0003](0003-poi-geo-boundary.md) left the output format (GeoJSON / CRS) open,
[ADR-0004](0004-poi-composition-model.md) fixed `point_log` operations but not payload
shapes, and [ADR-0005](0005-poi-stack-architecture.md) restated both as open. This ADR
closes them.

The decisions were taken by reacting to a runnable throwaway prototype — an in-memory mock
of the whole surface — rather than to a table of endpoint names. It lives on the
[`prototype/poi-api`](https://github.com/kissmygritts/placething/tree/prototype/poi-api)
branch and is not merged to main.

Two constraints did most of the work. Both consumers are **build-time**
([ADR-0006](0006-poi-build-order.md)), so conversion work on the consumer's side is free and
no runtime tier exists to design around. And the deployment holds **one owner's** data
([ADR-0002](0002-poi-ownership-and-curation.md)), so scale is hundreds of POIs, not millions.

## Decision

### Endpoints — eight

| Method | Path | Notes |
|---|---|---|
| `POST` | `/pois` | `name`, `kind`, `lng`, `lat` required |
| `GET` | `/pois` | query surface, below |
| `GET` | `/pois/:id` | |
| `PATCH` | `/pois/:id` | |
| `DELETE` | `/pois/:id` | `?force=true` to override reference check |
| `POST` | `/point-logs` | accepts `members` inline |
| `GET` | `/point-logs` | shallow; filters `kind`, `tags` |
| `GET` | `/point-logs/:id` | embeds ordered members |
| `PATCH` | `/point-logs/:id` | accepts `members` |
| `DELETE` | `/point-logs/:id` | |

### Representation — flat JSON canonical, GeoJSON as an opt-in skin

The canonical POI is flat: `lng`/`lat` are top-level, and the open `properties` bag sits at
the top level with them. `?format=geojson` renders **a POI** as a `Feature`, and a POI list
as a `FeatureCollection`.

The rule is one sentence: **`format` controls how a POI is rendered, wherever a POI appears.**
So `GET /point-logs/:id?format=geojson` keeps a flat log envelope and renders each
`members[].poi` as a `Feature`; a map consumer plucks `members.map(m => m.poi)` in one line.
Rejected: making a log a `FeatureCollection` with log metadata as RFC 7946 foreign members —
MapLibre-native, but it invents structure for one consumer.

GeoJSON reserves `properties`, so in the skin the POI's own bag nests as
`properties.properties`. This is a known, accepted tax — and the reason flat is canonical
rather than the reverse.

Coordinates are **2D WGS84 (EPSG:4326)** everywhere — `[lng, lat]`, `bbox=w,s,e,n`, no CRS
parameter. Elevation stays in the `properties` bag per [ADR-0001](0001-poi-domain-model.md);
it is never emitted as a third coordinate. Rejected: 3D positions (elevation would appear
twice and could disagree, and the skin would have to validate a bag that is meant to be
opaque) and promoting elevation to a first-class field (it would be schema placething
validates but never queries — the exact test the bag exists to pass).

### Query surface

Filters: `bbox`, `near` + `radius_m`, `kind`, `tags`, `visibility`. **Every filter narrows —
all AND.** `tags=sunrise,short_walk` means *both* tags. Anything OR-shaped is two requests
merged by the caller, free at build time. Rejected: comma-means-OR, which puts two
combinators in one query string.

`near` results are distance-ascending and carry `distance_m` on each POI.

**No pagination.** Every list returns all matches; there is no cursor, offset, total, or
`has_more`. `limit` exists only as top-N on a `near` query ("nearest 5") and never implies a
page 2. The ceiling is documented rather than engineered: revisit past ~10k POIs per
deployment, which will not happen. Rejected: cursor pagination (every consumer writes a loop
forever) and a silent hard cap (a truncated build is a wrong build that looks fine).

### Writes

Server owns `id`, `created_at`, `updated_at`; supplying any of them is a 400. `visibility`
defaults to **`private`** — the failure mode of the other default is publishing a place you
meant to keep, which has no undo. `tags` defaults to `[]`, `properties` to `{}`. `kind` is
required, so every POI is filterable on the one axis the query surface has.

**No upsert.** Ids are minted once, on creation ([ADR-0001](0001-poi-domain-model.md)
unchanged); the consumer's content file records the id it got back and thereafter references
the POI by id. Placething is the source of truth for place data; a re-run of a seed script
duplicates, so it is not re-run — curation is a deliberate act, not a sync. Rejected:
client-chosen ids via `PUT /pois/:id` (amends ADR-0001, two creation paths) and an
`external_id` upsert key (a second identity on every POI, forever).

### Membership

`members` is a **field on the log**, not a sub-resource. `POST /point-logs` accepts it, so a
whole day is authored in one call. On `PATCH`, the key **absent** leaves membership
untouched; **present** replaces it wholesale, per
[ADR-0004](0004-poi-composition-model.md)'s whole-log replace. This supersedes the prototype's
earlier `PUT /point-logs/:id/members`.

**`position` never appears on the wire.** The members array's order *is* the order, on both
read and write — the index defines position on write, and it is omitted from responses. This
also dissolves the question of what an anonymous reader sees when a private member is filtered
out of a public log: they get a shorter list, with no gap and no count to infer. Rejected:
keeping gaps (`0, 1, 3` is a side channel revealing how many members are hidden and where) and
dense renumbering (the same member would have different positions for owner and anonymous,
inviting anyone to treat it as a stable reference).

### Deleting a referenced POI

`DELETE /pois/:id` returns **409** when the POI is a member of any `point_log`, and names the
logs that would break. `?force=true` deletes and cascades the edges. In storage this is
`ON DELETE RESTRICT` with force doing an explicit edge delete first. A one-person curation
tool has no second pair of eyes, so a day's route silently losing a stop is the failure worth
spending a status code on.

### Errors

A private POI returns **404** to an anonymous reader — byte-identical to a POI that does not
exist, so probing ids reveals nothing. (403 would confirm which ids are real.) Error bodies
are a flat `{"error": "..."}` plus whatever context helps, e.g. `point_logs` on the 409. No
RFC 7807 envelope for an eight-endpoint API with two consumers that are both the owner's own
scripts.

Status codes in use: `200 201 204 400 401 404 409`.

## Consequences

- Every wire-level question deferred by ADR-0003, ADR-0004 and ADR-0005 is now closed. No
  open payload questions remain before implementation.
- Two response shapes exist per POI endpoint (flat and GeoJSON) and must stay in sync — the
  accepted cost of serving a map consumer and a text consumer from one model.
- The prototype's 20-case walkthrough is the **conformance suite**; the acceptance criteria
  are derived from it, so an implementation is done when it reproduces those responses.
- `visibility` as a query filter and `kind`/`tags` on `GET /point-logs` are additions beyond
  the surface named in ADR-0003 — small, same AND semantics, no new query capability.
- The anonymous tier is specified here but not built ([ADR-0006](0006-poi-build-order.md));
  these rules are what it must do when a trigger fires.

## Acceptance criteria

1. A `private` POI is absent from anonymous list results **and** returns 404 by id — identical
   to a nonexistent id.
2. A `public` log read anonymously omits `private` members, with no positional trace of the
   omission.
3. `PATCH /point-logs/:id` without a `members` key leaves membership untouched; with one,
   membership matches the submitted array exactly, in order.
4. `POST /point-logs` with inline `members` creates the log and its ordered edges in one call.
5. `DELETE /pois/:id` on a referenced POI returns 409 naming the logs; with `?force=true` it
   returns 204 and the logs lose that member.
6. `near` results are distance-ascending, each carrying `distance_m`; `limit` truncates to
   top-N without implying more pages.
7. `tags=a,b` returns only POIs carrying **both**.
8. `?format=geojson` returns a `Feature` / `FeatureCollection` for POI routes, and a flat log
   envelope whose `members[].poi` are `Feature`s for log routes.
9. Coordinates are 2D in both representations; elevation appears only inside `properties`.
10. `POST` with any of `id`, `created_at`, `updated_at` returns 400; `POST` without `name`,
    `kind`, `lng`, or `lat` returns 400; `visibility` omitted yields `private`.
