# ADR-0004: POI composition model (`point_log`)

- **Status:** Accepted
- **Date:** 2026-07-24
- **Decides:** [#5 Design the POI composition model](https://github.com/kissmygritts/placething/issues/5)
- **Part of:** [#1 Wayfinder map: placething POI capability spec](https://github.com/kissmygritts/placething/issues/1)

## Context

POIs need to be composed into sets — an "adventure" being one arrangement, with others
implied. The open question was the compose primitive: is a grouping first-class, ordered or
not, many-to-many, nesting, and is "adventure" a type or its own concept.

A reframe during the grilling separated two ideas one word ("collection") had been
conflating:

- **Category** — "what a POI is" (fishing spot, waterfall). Inherent to the POI. This is
  already served by `kind` and `tags` ([ADR-0001](0001-poi-domain-model.md)); a category is
  just a filter over POIs that already carry the right kind/tag. **Nothing to build.**
- **Arrangement** — "a trip I authored." Not inherent to any POI: deliberately constructed
  by picking POIs and ordering them. The same POI sits in many with no contradiction.

Only the arrangement is a genuine *compose* primitive. "Collection" is dropped from the
model entirely.

## Decision

**A new first-class entity, `point_log`: an ordered sequence of POI references, separate
from the POI and owned by the capability.** POI stays an untouched flat atom; it has no idea
what logs it belongs to.

### Entity — `point_log`

Mirrors the POI shape one level up:

- `id` — server-minted UUIDv7
- `name` — required
- `kind` — a single opaque string (`adventure`, later `route`, `itinerary`, …). Placething
  never knows what a kind *means*; the consumer owns the vocabulary, exactly as for POI
  `kind`. `adventure` is its first value, not a baked-in concept.
- `tags` — optional list of opaque strings; cross-cutting, filterable facets (as on POI)
- `properties` — open JSON bag for log-level detail (description, distance, difficulty);
  opaque, never validated or queried
- `visibility` — per-log `public` / `private`
- `created_at` / `updated_at`

### Membership — the edge

Many-to-many: a `point_log` has many POIs; a POI belongs to many logs. Membership is a
separate relation, never a field on the POI. Each edge is:

`{ point_log_id, poi_id, position, properties }`

- **Always ordered** — every edge carries a `position`. Order is the defining trait of a
  log; unordered kinds simply ignore it. Storing the capacity everywhere beats a per-kind
  mode placething would have to reason about.
- **Opaque per-membership `properties`** — the same POI plays a different role in different
  logs ("trailhead where you park" vs "lunch stop"). That annotation is per-*edge*: it
  can't live on the POI (log-agnostic) or the log (per-member). One opaque JSONB column,
  consistent with the properties pattern; placething stays ignorant of its meaning.

### Flat, no nesting

Members are **POIs only**. A `point_log` never contains another `point_log`. Nesting would
buy polymorphic membership, cycle detection, and recursive queries for a use case not yet
hit; a consumer that needs a log-of-logs references log ids in `properties` itself.

### Visibility — POI wins

A `point_log` carries its own `visibility`, but membership never overrides a POI's own
visibility. When an anonymous reader fetches a `public` log, `private` members are filtered
out of the response. The POI's `visibility` ([ADR-0002](0002-poi-ownership-and-curation.md))
is the invariant; composition can never widen it. A public log may therefore have gaps for
an anonymous viewer — correct and safe, not a bug.

### API slice

Operation-level only; concrete payload shapes are the API prototype's job
([#8](https://github.com/kissmygritts/placething/issues/8)).

- **Curate** (owner): create / edit / delete a `point_log` and its fields.
- **Read**: list (filter by kind / tags, visibility-scoped) and get-one (returns the log
  plus its ordered members, private members filtered for anonymous readers).
- **Membership mutation — whole-log replace**: editing membership means submitting the log's
  full ordered member list; the server diffs and rewrites the edges. No per-edge endpoints.
  For a one-user curation tool with small logs, this keeps the API tiny, makes reordering
  free (resubmit the array), and prevents drift between a log and its members. Granular
  add/remove/reorder endpoints are a multi-user-scale shape this project doesn't need.
- **Get-one embeds the POIs** in order (not just ids), so a consumer renders an adventure in
  one request.
- **Reverse lookup** ("which logs is this POI in?") is **out** until a consumer needs it.

## Consequences

- The capability gains a second noun (`point_log`) and its membership edge — its own
  storage, visibility enforcement, and API surface, feeding the stack recommendation
  ([#6](https://github.com/kissmygritts/placething/issues/6)).
- POI is unchanged: no grouping fields, no awareness of logs. The atom stays shared and
  clean.
- The `collection` filter named in [ADR-0003](0003-poi-geo-boundary.md)'s query surface is
  superseded: there is no `collection`. "POIs in this log" is answered by get-one-log
  embedding, not a POI attribute filter.
- Payload shapes (log create/edit body, member array, embedded-POI representation) are
  carried into the API prototype ([#8](https://github.com/kissmygritts/placething/issues/8)).
