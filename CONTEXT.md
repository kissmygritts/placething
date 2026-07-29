# CONTEXT — placething

Personal, composable geospatial infrastructure: a set of narrow, deep capabilities that
the owner's own projects compose. This glossary defines the language shared across those
capabilities, starting with the POI capability. One entry per term; use these words (not
synonyms) in issues, code, and docs. Decisions that set these terms live in `docs/adr/`.

## Glossary

### POI (point of interest)

A single named point on the earth carrying a server-minted UUIDv7 `id`, a required `name`,
an opaque `kind`, optional `tags`, an open bag of domain-specific `properties`,
`created_at`/`updated_at`, and a per-POI `visibility`. The atom of the POI capability.
Placething stores POIs without knowing what any of them mean — a fishing spot and a
restaurant are the same shape. See [ADR-0001](docs/adr/0001-poi-domain-model.md).
_Avoid_: Place, marker, pin, feature, location

### Kind

A single opaque string naming what a POI is (e.g. `fishing_spot`, `campsite`). Its
vocabulary and meaning are owned by the consuming project, never by placething; placething
only stores, indexes, and filters on it. `point_log` carries its own `kind` on the same
terms (e.g. `adventure`).
_Avoid_: Type, category, class, taxonomy

### Point log (`point_log`)

A first-class entity: an **ordered sequence of POI references**, separate from the POI and
owned by the capability. The compose primitive — an "adventure" is one `kind` of it. Carries
a UUIDv7 `id`, required `name`, opaque `kind`, optional `tags`, an open `properties` bag,
`visibility`, and `created_at`/`updated_at` — the POI shape retold one level up. A POI never
knows what logs it's in; the same POI sits in many. Membership is a separate many-to-many
**edge** (`{point_log_id, poi_id, position, properties}`) — always ordered, with an opaque
per-membership `properties` bag; members are POIs only (no nesting). A log's `visibility`
never widens a member POI's: private members are filtered out for anonymous readers.
What is intrinsic to the place lives on the POI; what is specific to *this* log's visit
(timing, framing notes, whether the stop is optional) lives in the edge's `properties`.
Consumers that need deeper nesting compose logs on their own side of the seam.
See [ADR-0004](docs/adr/0004-poi-composition-model.md), [ADR-0006](docs/adr/0006-poi-build-order.md).
_Avoid_: Collection, adventure (a kind, not the entity), group, set, list, route

### Tags

An optional list of opaque strings on a POI, indexed and filterable, for cross-cutting
facets that don't fit the single `kind` axis. Like `kind`, their vocabulary belongs to the
consumer.
_Avoid_: Labels, keywords, facets

### Properties

An open JSON bag on a POI holding every domain-specific attribute (species, hours,
elevation, best light, …). Opaque to placething: carried payload, never validated or
queried. A property that needs querying is the signal it should be promoted to a `tag`.
_Avoid_: Attributes, metadata, fields, extras

### Visibility

A per-POI binary field, `public` or `private` (no `unlisted`). `public` POIs are servable
without authentication; `private` POIs are owner-only. Enforced by the **capability**, not
by consumers. See [ADR-0002](docs/adr/0002-poi-ownership-and-curation.md).
_Avoid_: Access level, permission, scope

### Deployment

A single running instance of a capability that holds exactly **one owner's** data.
Ownership is deployment-scoped: there is no `owner` field on a POI — the deployment *is* the
owner boundary. A second owner means a second deployment.
See [ADR-0002](docs/adr/0002-poi-ownership-and-curation.md).

### Owner

The single person whose data a deployment holds. Reads everything (public and private) and
performs all curation. Not represented as a field — implied by the deployment.
See [ADR-0002](docs/adr/0002-poi-ownership-and-curation.md).

### Anonymous reader

An unauthenticated actor. Sees `public` POIs only. This is the personal website's visitor.
See [ADR-0002](docs/adr/0002-poi-ownership-and-curation.md).

### Curation

Create, edit, delete, and organize operations on POIs. Performed only by the owner.
See [ADR-0002](docs/adr/0002-poi-ownership-and-curation.md).
