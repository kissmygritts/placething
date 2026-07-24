# placething

Personal, composable geospatial infrastructure: a set of narrow, deep capabilities that the owner's own projects compose. This glossary defines the language shared across those capabilities, starting with the POI capability.

## Language

**POI** (point of interest):
A single named point on the earth with an opaque `kind`, optional `tags`, and an open bag of domain-specific `properties`. The atom of the POI capability. Placething stores POIs without knowing what any of them mean — a fishing spot and a restaurant are the same shape.
_Avoid_: Place, marker, pin, feature, location

**Kind**:
A single opaque string naming what a POI is (e.g. `fishing_spot`, `campsite`). Its vocabulary and meaning are owned by the consuming project, never by placething; placething only stores, indexes, and filters on it.
_Avoid_: Type, category, class, taxonomy

**Tags**:
An optional list of opaque strings on a POI, indexed and filterable, for cross-cutting facets that don't fit the single `kind` axis. Like `kind`, their vocabulary belongs to the consumer.
_Avoid_: Labels, keywords, facets

**Properties**:
An open JSON bag on a POI holding every domain-specific attribute (species, hours, elevation, best light, …). Opaque to placething: carried payload, never validated or queried. A property that needs querying is the signal it should be promoted to a `tag`.
_Avoid_: Attributes, metadata, fields, extras

**Visibility**:
A per-POI flag, `public` or `private`, that the capability enforces on reads. Ownership itself is deployment-scoped (the whole deployment belongs to one owner), so a POI has no owner column — only its visibility. Defined in the ownership decision, recorded here for shared vocabulary.
_Avoid_: Access level, permission, scope
