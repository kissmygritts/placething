# POI domain model: opaque, point-only, extensible bag

A **POI** is a single named point (`geom` lon/lat, point-only — no lines or areas) carrying a server-minted UUIDv7 `id`, a required `name`, an opaque `kind` string, optional `tags`, an open `properties` JSON bag, `created_at`/`updated_at`, and a per-POI `visibility` (see ADR/decision for ownership). We deliberately keep placething ignorant of what a POI *means*: `kind` and `tags` are opaque strings whose vocabulary is owned by the consuming project, and `properties` is an opaque, non-queryable blob (`elevation` and every domain-specific field live there). The only query/filter axes are `kind` and `tags`.

This is the domain-agnostic guarantee that lets one POI store serve fishing / camping / photo / eat / fix without knowing the difference — the master-of-one, capabilities-don't-know-about-each-other stance.

## Considered options

- **Controlled `kind` taxonomy** (a fixed enum) — rejected: every new use-case becomes a schema change, and it bakes domain knowledge into a capability that is supposed to be generic.
- **Queryable `properties`** (index/filter on arbitrary property values) — rejected for v1: keeps the storage/query layer dumb and rentable. If a property needs querying, promote it to a `tag` instead.
- **Client-supplied ids / auto-increment / UUIDv4** — rejected in favour of server-minted **UUIDv7**: globally unique (safe across instances and dataset merges) and time-sortable (free "recently added" ordering). Auto-increment leaks row count and couples to one DB; plain v4 loses sortability. PostgreSQL 18's native `uuidv7()` makes this free at the DB layer.
