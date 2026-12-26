# Friendships & tour visibility

> Moved from the Vue repository (`sekael/tourenbuddy_frontend_vue`, release 0.54.0). Issue numbers
> are its issues. PWA file names map to the web port here: `x.vue` and composables →
> `presentation/web/x.web.tsx` / `x.web.ts`, `src/sw.ts` → `src/sw.web.ts`; domain and data files keep
> their names.

How TourenBuddy decides **who can see which tour, and how much of it** — plus the
friendship model it builds on. This is the authorization design for the
`friend-tour-visibility` change (issue #85); notifications are documented in
[notifications.md](./notifications.md).

## Friendship model

- **Identity is the verified phone.** A "user" you can befriend is an `auth.users`
  row with `phone_confirmed_at` set. A contact in your address book is _not_ a user
  reference — it's linked to a user only by matching its phone (`contact_methods.value`,
  normalized with `ltrim(value, '+')`) against `auth.users.phone`. The same
  normalization is used everywhere (`find_users_by_phones`, the cleanup triggers, and
  the `tour_partner_user_ids` resolver below).
- **`friend_requests`** holds pending/accepted/denied/cancelled requests between two
  verified users. On acceptance a row is written to **`friendships`**
  `(request_user_id, response_user_id)` — an undirected edge (match either column).
- **Blocking cleans up the edge.** `block_user` calls the internal
  `terminate_pending_and_friendship_between` (not client-callable), deleting the friendship. Because every
  authorization rule below keys on the `friendships` table, a block instantly revokes
  tour visibility and stops shared-tour notifications — no extra bookkeeping.

## Per-tour visibility

`tours.visibility` is `text NOT NULL DEFAULT 'friends'` with
`CHECK (visibility IN ('private', 'friends'))` (mirrors the `tour_type` pattern;
extensible to `'public'` later).

- **`friends`** (default): readable by the owner's accepted friends.
- **`private`**: owner-only. Hidden from _everyone_, including users marked as partners.

Only the owner changes it: clients have no UPDATE privilege on `tours`, and
`update_tour_full` raises for a non-owner. The owner sets it on the create form and toggles
it from the info sheet; both go through `create_tour_full` / `update_tour_full`, whose
`p_visibility` argument leaves the value untouched when omitted, so editing a tour never
resets it.

## Authorization model — two layers

A read decision has two independent questions:

| Question     | "May I see this tour at all?"                                         | "May I see _these fields_?"                                             |
| ------------ | --------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Concern      | **row** access                                                        | **column / detail** gating                                              |
| Rule         | accepted `friendship(owner, viewer)` **AND** `visibility = 'friends'` | viewer must be a **partner** on the tour                                |
| Gated fields | —                                                                     | `planned_date`, `end_date`, `start_time`, `gpx_filepath`, partner names |

RLS is row-level — it cannot null individual columns. So both questions are answered in
one place a client cannot go around: the definer function `fn_friend_tours()`
(`20261223080000_risk_assessment_hardening.sql`, D11). It selects the friends-visible
tours of the caller's friends and returns the gated fields as `null` unless the caller is
a partner. `friend_tours_view` is `select * from fn_friend_tours()`.

The **table** `tours` gives a friend a row only when they are a **partner**
(`tours_select_friend`: friendship, `visibility = 'friends'` and `is_tour_partner(id)`).
A partner may see every field, so the whole row is theirs to read; the attachment and
storage policies below look that row up.

### Why the predicates live in the function

Until D11 the view read `tours` directly, with the caller's rights, and the row policy
let **any** friend read a friends-visible row. The view nulled the gated columns; a
direct `GET /rest/v1/tours?id=eq.<tour>` did not, so a friend who was no partner read the
date and the track's path. The fix moved the row rule into the function and narrowed
the policy to partners.

**Predicate location determines blast radius:** know which layer enforces each predicate,
and you know exactly what leaks when a layer is removed.

- `fn_friend_tours()` is `security definer`, so it bypasses RLS: the friendship test, the
  `visibility = 'friends'` test and `user_id <> auth.uid()` in its `where` clause are
  **all** that keeps strangers' and private tours out. Dropping one of them leaks rows.
- It is callable by `authenticated` (the view needs that), also directly as an RPC: it
  must never return more than the view shows.
- The view stays `security_invoker = true`, as every view here
  ([supabase-rpc-authorization.md](./supabase-rpc-authorization.md)). A view _without_
  that flag runs as its owner and bypasses RLS entirely. This is not hypothetical: the
  owner view `tours_view` was created without the flag and was granted to `anon`, so
  until `20261012144059_security_hardening.sql` anyone with the public anon key could
  read, update and delete every tour through it. It is now `security_invoker`, filtered
  to `user_id = auth.uid()`, and granted SELECT to `authenticated` only.
- Adding a column to the view: a function's result cannot change in place. Create a new
  function with the longer result, `create or replace view` on it, then drop the old one.

### Why the partner resolver is `security_definer`

Resolving "is this viewer a partner?" must read the owner's _private_ `contacts` /
`contact_methods` — which the viewer cannot read under RLS. So
`tour_partner_user_ids(p_tour_id)` is `SECURITY DEFINER` (it bypasses RLS to traverse
that data). That power is **contained by its return shape**: it returns only `uuid[]`,
never contact rows, so no private contact data reaches the caller.

It is still the whole roster, so it is an internal helper with no client grant
(`20261013083452_tour_partner_ids_lockdown.sql` — any friend could call it with a tour id
from `friend_tours_view` until then). Everything that runs as the viewer — the view's
`is_partner`, the attachment and storage partner-friend policies — asks
`is_tour_partner(p_tour_id)` instead: one boolean about the caller. Definer code (RPCs,
notification jobs) keeps using the roster. Background:
[supabase-rpc-authorization.md](./supabase-rpc-authorization.md).

### Partner representation for friends

A friend never sees the owner's raw `contact_id`s (meaningless in their address book,
and the owner's non-registered contacts must not leak). The view returns
`partner_names` — the **registered-user** partners resolved to profile names via
`tour_partner_names(tour_id)` — and omits non-registered contacts. The owner's own view
(`tours_view`) is unchanged.

`tour_partner_names` is a **tour-scoped** `SECURITY DEFINER` resolver: it self-authorizes
(caller must be a partner on a `friends`-visible tour they are a friend of the owner on),
then returns the whole partner roster. It deliberately does **not** reuse the
friend-name lookup `get_user_names_by_ids`, which is **caller-relationship-scoped** —
that one only returns profiles the _caller_ is friends with and excludes the caller
itself. Tour co-partners are friends of the **owner**, not necessarily of each other,
so the caller-scoped predicate wrongly filtered the entire roster (the original bug).

### GPX files & attachments

The `tour-gpx` and `tour-attachments` buckets are otherwise owner-only
(`split_part(name, '/', 1) = auth.uid()`). Gating `gpx_filepath` in the view is not
enough — the object fetch itself is blocked. A storage `SELECT` policy on each bucket
lets a **partner-friend** of a `friends`-visible tour read the blobs (same friendship +
partner check), while non-partner friends and private tours stay blocked at the
storage layer. Those policies match the object by a path stored in a user-writable row,
so they also require the object to sit under the **tour owner's** prefix — otherwise a
crafted path could expose a third user's file.

Attachments add one extra layer: the `tour_attachments` **metadata rows** are themselves
RLS-guarded (originally owner-only), so a partner-friend also needs a table `SELECT`
policy with the same predicate — otherwise the strip queries zero rows and never even
reaches storage. Writes (insert/update/delete + reorder) stay owner-only; friends read.

## Read-decision flow

```
read a tour row
│
├─ I own it? ───────────────────────────────► FULL detail (tours_view)
│
└─ someone else's? (friend_tours_view, security_invoker)
   │
   ├─ friendship(owner, me) AND visibility='friends'?   ── no ─► NO ROW (RLS)
   │                                                            (private ⇒ owner-only)
   └─ yes ─► row returned
            │
            ├─ am I a partner?  (is_tour_partner(id))
            │      │
            │      ├─ yes ─► FULL: planned_date, gpx_filepath, partner names
            │      └─ no  ─► GATED: those fields null/empty; name/location/type shown
```

### Partner-resolution chain (live, no materialized table)

```
tour_partners.contact_id
   └─► contacts.id                       (owner's private address book)
         └─► contact_methods (method_type='phone', value)
               └─► ltrim(value, '+')  ==  auth.users.phone   (phone_confirmed_at NOT NULL)
                     └─► auth.users.id   ← the registered partner user id
```

Resolved live on every read because `contacts` / `tour_partners` change independently
of `tours`; correctness beats the maintenance cost of a trigger-kept link table.

## Notifications

Shared-tour (`tour_updates`) and same-tour (`tour_interest`) notifications are emitted by the
database inside the tour RPCs and only ever reach **friend partners** of a friends-visible
tour (`fn_friend_partner_ids`) or owners of colliding friend tours. Private tours notify no
one, and losing access deletes the entries about that tour. Details:
[notifications.md](./notifications.md).

## Map & list surfacing

- **Map**: own tours + friend tours you partner on (with a friendship indicator in the
  marker; non-partner friend tours never appear). A partner-friend tour colliding with an
  owned tour (≤ 200 m, `COLLISION_RADIUS_M`) is suppressed on the map (owned precedence)
  but stays in the list.
- **List ("My Tours")**: separate **Owned** / **Friends** tabs (default Owned, no merged
  list), each with independent search/filter. Non-partner friend tours show in gated
  form with an owner label and a "limited info" hint.

## Where it lives

- Migrations: `supabase/migrations/*_add_tours_visibility.sql`,
  `*_friend_tour_read_access.sql`, `*_friend_attachment_access.sql`,
  `*_security_hardening.sql`, `*_tour_partner_ids_lockdown.sql`
- RLS checks: `supabase/tests/friend_tour_visibility_rls.sql`, `supabase/tests/security_hardening.sql`
- Data: `src/features/tours/data/models/visibility.ts`, `…/tour-schema.ts`
- Domain: `src/features/tours/domain/collision.ts`
