# ADR-0001: POI ownership & curation model

- **Status:** Accepted
- **Date:** 2026-07-23
- **Decides:** [#3 Decide the POI ownership & curation model](https://github.com/kissmygritts/placething/issues/3)
- **Part of:** [#1 Wayfinder map: placething POI capability spec](https://github.com/kissmygritts/placething/issues/1)

## Context

The POI capability needs an ownership and curation model. The constraints are the
project's own: `one-user-is-a-superpower`, `master-of-one`, and
`capabilities-don't-know-about-each-other`. The consumers pull in two directions —
the personal website serves POIs to anonymous internet visitors (public), while the
field guide is the owner's private tool (private). The model must stay minimal
without foreclosing a public/private split or an eventual second owner.

## Decision

### Owner model — deployment-scoped, no field

A deployment holds exactly one owner's data. POIs carry **no `owner` field**. If a
second owner is ever needed, they get a second deployment. Going multi-owner within
one deployment later is an additive migration (add the column, backfill it with the
single owner), not a rewrite. The seam being protected is "a deployment = one
owner's data," not a column. This matches how *imgthing* already works.

### Visibility — per-POI, binary, capability-enforced

Each POI carries a binary `visibility` field, `public` or `private`. There is no
`unlisted` third state.

A single deployment feeds both consumers: the website queries `visibility = public`;
the field guide reads everything. The dataset is therefore edited in one place with
no cross-deployment duplication.

The **capability** enforces visibility, not the consumer: `public` POIs are servable
without auth; `private` POIs are owner-only. A consumer bug cannot leak a private POI.

### Roles — exactly two

- **Anonymous reader** — public POIs only, no auth.
- **Owner** — reads all (public + private) and performs all curation (create, edit,
  delete, organize).

No per-POI ACLs, no collaborators, no intermediate "trusted viewer" tier. A future
shared-read-only case (e.g. sending a friend a private scouting list) is
foreclose-free: it becomes an additive scope/token, because enforcement is already
"public = open, everything else = owner."

## Scope

- The **mechanism** of owner authentication (session / token / Cloudflare Access /
  etc.) is deferred to [#6 Recommend the stack / architecture](https://github.com/kissmygritts/placething/issues/6).
  This ADR fixes the *model* — who may do what — only.
- Visibility granularity is deliberately per-POI rather than per-collection: a POI in
  both a public and a private collection would otherwise have ambiguous visibility.
  Collections (see [#5](https://github.com/kissmygritts/placething/issues/5)) may
  *filter* by visibility but do not *define* it.

## Consequences

- The POI entity gains one field, `visibility`, and no ownership field.
- The capability's API surface has a natural auth boundary: unauthenticated reads see
  only `public`; authenticated (owner) access sees everything and may write.
- Multi-owner and shared-read-only remain reachable as additive changes, not rewrites.
