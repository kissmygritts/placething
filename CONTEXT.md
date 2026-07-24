# CONTEXT — placething

Domain glossary for placething. One entry per term; use these words (not synonyms)
in issues, code, and docs. Decisions that set these terms live in `docs/adr/`.

## Glossary

### POI

A point of interest — the core entity of the POI capability. (Full entity
definition pending [#2](https://github.com/kissmygritts/placething/issues/2).)

### Deployment

A single running instance of a capability that holds exactly **one owner's** data.
Ownership is deployment-scoped: there is no `owner` field on a POI — the deployment
*is* the owner boundary. A second owner means a second deployment.
See [ADR-0001](docs/adr/0001-poi-ownership-and-curation.md).

### Owner

The single person whose data a deployment holds. Reads everything (public and
private) and performs all curation. Not represented as a field — implied by the
deployment. See [ADR-0001](docs/adr/0001-poi-ownership-and-curation.md).

### Visibility

A per-POI binary field, `public` or `private` (no `unlisted`). `public` POIs are
servable without authentication; `private` POIs are owner-only. Enforced by the
**capability**, not by consumers. See
[ADR-0001](docs/adr/0001-poi-ownership-and-curation.md).

### Anonymous reader

An unauthenticated actor. Sees `public` POIs only. This is the personal website's
visitor. See [ADR-0001](docs/adr/0001-poi-ownership-and-curation.md).

### Curation

Create, edit, delete, and organize operations on POIs. Performed only by the owner.
See [ADR-0001](docs/adr/0001-poi-ownership-and-curation.md).
