# ADR-0005: POI capability stack / architecture

- **Status:** Accepted
- **Date:** 2026-07-24
- **Decides:** [#6 Recommend the stack / architecture](https://github.com/kissmygritts/placething/issues/6)
- **Part of:** [#1 Wayfinder map: placething POI capability spec](https://github.com/kissmygritts/placething/issues/1)

## Context

The POI capability needs a stack: data store, API runtime, auth, and deploy story. The open
fork was Cloudflare-native (à la *imgthing*: Workers + D1/R2) vs Postgres/PostGIS on a host —
driven by the spatial-query needs fixed in [ADR-0003](0003-poi-geo-boundary.md). Constraints
are the project's own: `master-of-one`, `rent-the-hard-geo-until-it-hurts`, operational
simplicity for a single operator, and a reusable API that several of the owner's own projects
compose. The surface is deliberately tiny and the scale is single-user.

## Decision

An opinionated, embarrassingly small stack straddling **two platforms** (Cloudflare +
Crunchy), DB-bound by design.

### Data store — managed Postgres + PostGIS on Crunchy Data (Bridge)

POI owns its own store (per [ADR-0003](0003-poi-geo-boundary.md)). The bounded query surface —
bbox, radius + distance-sort, attribute filters on `kind` / `tags` / `owner` — maps 1:1 onto
PostGIS primitives (`ST_DWithin`, `<->` KNN distance-sort, GiST spatial index). D1 (SQLite)
was rejected: it has no spatial index or geo functions, so it would mean hand-rolled Haversine
and bbox scans — a thing to later regret hardening into reusable infrastructure. The
spatial-correctness and index-stays-fast argument outweighs the pull to stay single-platform.

### API runtime — Cloudflare Workers + Hyperdrive

The Worker fronts Crunchy over **Hyperdrive**, which pools/caches connections to the external
Postgres and neutralizes the usual "Workers + external Postgres" pain. This holds the platform
count at **two** (Crunchy + Cloudflare) and reuses *imgthing*'s deploy/runtime muscle memory.
Co-locating a server on a third platform (e.g. Fly) next to Crunchy would shave DB round-trips,
but per-request latency at single-user scale doesn't justify a third control plane. Workers'
edge distribution is wasted on a single-region DB but is not harmful.

### Auth — single owner bearer token (Worker secret)

Ownership is deployment-scoped with exactly one owner and two roles
([ADR-0002](0002-poi-ownership-and-curation.md)). A single bearer token, stored as a Worker
secret, is required on all mutations and on private reads; an absent/invalid token is the
anonymous reader (public POIs only). Consumers are the owner's own projects calling
machine-to-machine, so they simply hold the token. Cloudflare Access was rejected: it is built
for interactive human SSO and is awkward for programmatic consumers.

### Deploy — wrangler + versioned SQL migrations, per-deployment

- **App**: `wrangler` deploy of the Worker + Hyperdrive binding + `wrangler secret` for the
  token — identical to *imgthing*'s flow.
- **Schema**: versioned plain-SQL migration files applied by a minimal runner (numbered `.sql`
  in order). No ORM, no migration framework.
- **Topology**: each consuming project is one deployment = **one Worker + one Crunchy DB + one
  token**, stamped from a single repo with per-deployment config. The Crunchy DB is provisioned
  per deployment from its dashboard/CLI. No Terraform / IaC — overkill for master-of-one.

## Consequences

- Two platforms to operate (Cloudflare + Crunchy); no third runtime host.
- The concrete API output format (GeoJSON / CRS) and payload shapes remain open, decided in the
  API prototype ([#8](https://github.com/kissmygritts/placething/issues/8)).
- Feeds the build-order recommendation ([#7](https://github.com/kissmygritts/placething/issues/7)).
- Deployment-scoped multiplicity (many projects) is handled by stamping identical
  Worker + Crunchy + token triples, not by multi-tenancy inside one deployment.
