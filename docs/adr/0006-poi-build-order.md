# ADR-0006: POI build order and capability triggers

- **Status:** Accepted
- **Date:** 2026-07-28
- **Decides:** [#7 Recommend the build order](https://github.com/kissmygritts/placething/issues/7)
- **Part of:** [#1 Wayfinder map: placething POI capability spec](https://github.com/kissmygritts/placething/issues/1)

## Context

placething names several capabilities — POI, media, tile serving, custom basemaps, geo-data
serving. The project's rule is that a capability earns its slot only when a real consumer is
blocked without it (`rent-the-hard-geo-until-it-hurts`, `master-of-one`). This ADR fixes where
POI sits, what it leans on to ship, and what — if anything — comes after.

The recommendation is grounded in what the two real consumer repos actually do today, not in
completeness:

- **field-guides-alpha** — offline-first photographer's field guides. Each guide builds to a
  single static HTML file with every image inlined as a base64 `data:` URI and **zero network at
  view time**. Stops are hand-authored in per-guide content files carrying `name`, `gps.lat/lng/elev`,
  and prose. It renders **no map** (components are Masthead, DaySection, StopCard, FieldList,
  Gallery, Lightbox, JumpNav, MoonPanel, Credits — coordinates print as text). Imagery is already
  solved: sourced Unsplash → Flickr → Wikimedia with license and artist captured from each API.
- **gritts.dev** — statically built Nuxt 4 site on Nuxt Content v3 (file-based markdown
  collections). It **does** render maps, via MapLibre GL against **OpenFreeMap**
  (`tiles.openfreemap.org/styles/fiord`) — free, hosted, working in production.

## Decision

### POI ships first, in two phases, both build-time

**Phase 1 — POI + `point_log`, token-only, consumed at build time by field-guides-alpha.**

The full domain model ships together: POI *and* `point_log` ([ADR-0004](0004-poi-composition-model.md)).
POI-only was rejected as a smaller first slice — it removes the re-typing of coordinates but
leaves the ordered stop sequence hand-authored, and would prove the model against a use case
that never exercised composition, the half most likely to be wrong.

The build-time discount is taken elsewhere, and it is substantial. A build-time consumer calls
the API on the owner's laptop during `npm run build`; the built artifact has no network. So
phase 1 ships **without**:

- the anonymous public read tier (the builder holds the owner token),
- CORS,
- cache headers,
- any uptime or latency requirement — a Worker down for an hour breaks nothing a re-run doesn't fix.

**Phase 2 — gritts.dev as a *second build-time consumer*.**

Its adventure and photo content **stays in Nuxt Content**. Prose belongs in markdown, not in a
POI `properties` bag; what the site wants from placething is the place data *underneath* the
prose — coordinates, elevation, the stop sequence — which a build-time fetch during `nuxt build`
supplies. This is a deliberate rejection of moving site content into placething.

Consequence: **the anonymous read tier has no consumer and is not built.**

### The guide↔`point_log` boundary: a day is a log, a guide is not

A guide nests `guide → days → stops`; `point_log` does not nest ([ADR-0004](0004-poi-composition-model.md)).
The nesting stays entirely on the consumer's side of the seam:

- **A day's route is one `point_log`** of `kind` `adventure`.
- **A guide is field-guides-alpha's own ordered list of log ids**, in its content file. placething
  never learns the word "guide".

Rejected: modelling a guide as one `point_log` with the day number carried in each membership
edge's `properties`. It works, but it teaches placething a structure peculiar to one consumer.

Stop data splits along the same seam:

| Data | Home | Examples |
|---|---|---|
| Intrinsic to the place — true on every visit | **POI** | `name`, `gps.lat/lng/elev`, locale |
| Specific to this guide's visit | **membership edge `properties`** | `when`, `teaser`, `theShot`, `optional`, `badge`, `directions` |
| Authored narrative — a shooting script, not place data | **stays in field-guides-alpha** | masthead, day theme/route/summary, `legs`, `brief`, moon, dark-sites |

Pulling the narrative layer into placething would turn a POI capability into a CMS.

### One deployment, not one per project

Both consumers read the **same places**. Ownership is deployment-scoped to an *owner*
([ADR-0002](0002-poi-ownership-and-curation.md)), and both consumers belong to the same owner, so
they share **one** deployment — one Worker, one Crunchy DB, one token. This clarifies
[ADR-0005](0005-poi-stack-architecture.md)'s "each consuming project is one deployment", which
described how multiplicity is *stamped* for separate owners; it is not a per-consumer rule.

### Everything else is trigger-ordered, with no predetermined sequence

No other capability has a claim on being "next". Each gets a falsifiable trigger instead of a
slot, so the difference between *this hurts now* and *this would be nice to own* stays legible:

| Capability | Trigger that earns it a slot | Status |
|---|---|---|
| **Anonymous public read tier** | A surface that can't be pre-built — a live pan/query map, or a consumer the owner doesn't build | Both consumers build statically. **Not tripped.** |
| **Media seam (POI↔imgthing)** | POI needs photos that are the owner's own and intrinsic to the place, reused across consumers | field-guides uses CC-licensed stock per guide; gritts.dev uses `@nuxt/image` + Content. **Not tripped** — closest to tripping. |
| **Geo-data-server** | A consumer must query a dataset the owner didn't author — land boundaries, hydrography, access roads | Nothing asks; [ADR-0003](0003-poi-geo-boundary.md) already rules POI never calls it. **Not tripped.** |
| **Tile serving + custom basemaps (*breccia*)** | OpenFreeMap hurts — styling that can't be had, own data on the basemap, or rate limits/reliability | Working, free, in production. **Not tripped.** |

Whichever trips first is built. If several trip together the order is: media seam (imgthing
already exists, cheapest trigger to satisfy) → geo-data-server → self-hosted spine last, since
*breccia* is the largest build and has the strongest rented substitute.

## Consequences

- **POI's rented dependencies to ship phase 1** are exactly two: Crunchy Bridge (managed
  Postgres + PostGIS) and Cloudflare (Workers + Hyperdrive) — no media host, no tile host, no
  geo-data server on the critical path.
- The anonymous tier, CORS, and cache headers are **deferred, not descoped** — additive to the
  same query surface when a trigger fires, per [ADR-0002](0002-poi-ownership-and-curation.md)'s
  two-role model.
- placething is never on the critical path of a guide being *viewed* — only of one being *built*.
  Offline guarantees are unaffected.
- The media-seam trigger is the one to watch: field-guides tolerates stock photography because it
  is an alpha. The first time a guide should show the owner's own photo of a stop, it fires — and
  the open "imgthing multi-use-case model" question becomes live.
- *breccia* stays unbuilt. This is not a deferral of intent; OpenFreeMap passes the
  rent-until-it-hurts test today.
