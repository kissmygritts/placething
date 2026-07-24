# ADR-0003: POI ↔ geo boundary

- **Status:** Accepted
- **Date:** 2026-07-23
- **Decides:** [#4 Decide the POI to geo boundary](https://github.com/kissmygritts/placething/issues/4)
- **Part of:** [#1 Wayfinder map: placething POI capability spec](https://github.com/kissmygritts/placething/issues/1)

## Context

The POI capability needs somewhere to store and query its points. The open question was
whether POI owns its own point storage and spatial query, or leans on a separate (and not
yet built) geo-data-server. The constraints are the project's own: `master-of-one`,
`rent-the-hard-geo-until-it-hurts`, and `capabilities-don't-know-about-each-other`. POI must
also stay shippable on rented maps regardless.

## Decision

**POI owns its own point storage and spatial query. It never calls a geo-data-server.**

### Query surface

The server answers: bbox, radius + distance-sort, and attribute filters (kind / owner /
collection). Nothing heavier — no routing, polygon/region containment, isochrones,
clustering, or route-proximity.

### Boundary — owns-its-own

POI stores its point geometry alongside its attributes and executes all of the above in its
own store (PostGIS geometry + spatial index). A POI's point is intrinsic to the entity
("point + something there"), not a foreign dataset borrowed across a service boundary. This
is the cheap end of geo; `rent-until-it-hurts` targets tiles / basemaps / raster, none of
which is here — so there is nothing to rent, and leaning on a not-yet-existing
geo-data-server would block POI on vaporware and break
`capabilities-don't-know-about-each-other`.

### What the geo-data-server is for

Serving *foreign* geo datasets (large third-party / derived data — the actual hard thing),
not app-authored POIs. Because the concerns don't overlap, POI owning its points is not a
land-grab on the geo-data-server, and POI never depends on it.

### Rented-maps invariant

POI is **basemap-agnostic** — it emits coordinates, not pixels; consumers render them on
whatever basemap they rent, and provider selection is out of POI's scope. There is **no
server-side map rendering** in POI: static thumbnails / preview images belong to the consumer
or a future capability, since pulling a rented static-map API into POI would re-introduce the
provider dependency this decision removes. Concrete output format (GeoJSON / CRS) is left to
the API prototype ([#8](https://github.com/kissmygritts/placething/issues/8)).

## Consequences

- POI's store is a Postgres + PostGIS-class database owned by POI, sized for cheap point
  queries — not a dependency on external geo infrastructure. This feeds the stack
  recommendation ([#6](https://github.com/kissmygritts/placething/issues/6)).
- POI ships without any geo-data-server existing; the two capabilities stay independent.
- The API's spatial surface is bounded to bbox / radius / attribute filters — anything
  heavier is explicitly out of scope for POI.
