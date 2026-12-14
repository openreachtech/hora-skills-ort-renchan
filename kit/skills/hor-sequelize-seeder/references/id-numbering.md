# Id numbering (8 digits, in the shape `/hor-bank-id` gives)

How seed-row ids are allocated. Referenced from §4 of `SKILL.md`.

## The rule: an 8-digit id from the writer's own prefix

**Every seed row has an explicit `id` of 8 digits: the 3-digit prefix `/hor-bank-id` handed to the
writer, then 5 digits of the writer's own.** Ask `/hor-bank-id` for the prefix before writing the
first id. An orchestrator asks once per feature and passes the prefix to every agent writing in the
repository.

```
1  3  7  1  0  0  0  1
└──┬──┘  │  └───┬───┘
 prefix slot   row
(/hor-bank-id) (0-9) (0001-9999)
```

- **Explicit ids, never auto-increment.** `down` deletes by the exact id list
  (`seeds.map(it => it.id)`), and other seeds' FK columns point at known ids, so both need the id
  fixed in the source.
- **The five digits are the writer's to lay out.** The layout below, used in every example here,
  gives the first digit to the table's slot and the last four to the row, so a slot holds up to 9,999
  rows and one prefix covers ten tables. A writer whose feature seeds more tables takes two slot
  digits (a hundred tables of 999 rows) and keeps that layout through the feature.
- **A prefix holds across every table.** `/hor-bank-id` scopes it to the writer, not to a table, so
  `13700001` may stand in `customers` and in `admins`. Uniqueness has to hold within one table only.
- **An 8-digit id catches a `SMALLINT` column on MariaDB and MySQL only.** It exceeds `SMALLINT`'s
  maximum (32,767 signed / 65,535 unsigned), so MariaDB and MySQL in strict mode (their default)
  refuse the seed insert with error 1264. SQLite stores the id without an error, so only seeding
  against MariaDB or MySQL, or reading the migration, catches the mistake.

## Development suites: a slot per table within the suite

A `development/` suite gives each table *within the suite* its own slot, and the same slots recur
across suites. With the prefix `137`:

| Table position in the suite | Slot | Example rows |
| --- | --- | --- |
| 1st (root, `customers` / `admins`) | `0` | `13700001`, `13700002`, … |
| 2nd (`*_basics`) | `1` | `13710001`, `13710002`, … |
| 3rd (`*_secrets`) | `2` | `13720001`, … |
| 4th (`*_password_hashes`) | `3` | `13730001`, … |
| 5th (`*_access_tokens`) | `4` | `13740101`, `13740201`, … |

## FK columns reference the parent slot's ids

A seed's foreign-key column holds an id drawn from the referenced table's slot, so the reference is
readable and stable.

```js
// software_package_options rows point at software_packages rows by their slot ids
{ id: 13730001, software_package_id: 13720001, /* ... */ }
{ id: 13730002, software_package_id: 13720002, /* ... */ }

// customer_basics rows point at customers rows
{ id: 13710001, customer_id: 13700001, /* ... */ }
```

- This is why slots must be **predictable**: you allocate the parent's slot first, then reference
  those exact ids from the child slot.
- **A parent written by another writer keeps that writer's prefix.** A child row points at the id
  the parent's seeder wrote, whatever prefix it carries.

## Hierarchical rows: a structured id inside the slot

For rows that fan out per parent, encode the hierarchy into the row digits while staying **inside
the slot**. Access tokens use slot `4`, a 2-digit customer number and a 2-digit sequence:

```js
{ id: 13740101, customer_id: 13700001, /* first token of customer 01 */ }
{ id: 13740201, customer_id: 13700002, /* first token of customer 02  */ }
{ id: 13740202, customer_id: 13700002, /* second token of customer 02 */ }
```

- `13740101` … `13743001` all sit inside slot `4`, so the structuring does not break the slot rule.

## Production master is exempt

`master-*/` canonical data does **not** take a prefix. Its ids are small sequential (`1`…`7`) or
taken from `app/constants` (`AI_PROVIDER.DEFAULT.ID`).

- **Why exempt**: master ids are part of the product, stable and meaningful, and often referenced
  by application code through a constant. An 8-digit fixture id would obscure that. Prefixes are
  for *fixture* data (`development/`, and dev-only samples in `dev-master/`), where the goal is
  non-collision, traceability, and catching a `SMALLINT` mistake, rather than a meaningful value.

## Why 8-digit prefixed ids

- **Non-colliding across writers**: two features written one after the other both land in the
  tree and load together on the next refresh, and their prefixes keep them apart in every table.
- **SMALLINT detection**: an 8-digit id overflows a `SMALLINT` column (32,767 signed / 65,535
  unsigned), so on MariaDB and MySQL in strict mode a wrong column type fails at seed time instead
  of silently clipping. SQLite stores the id unchanged and catches nothing.
- **Deterministic**: `down` removes exactly what `up` inserted.
- **Cross-seed FKs resolve**: a child seed can hard-reference a parent id because the parent's slot
  is known.
- **Traceable**: a row's id names the writer (its prefix) and the table (its slot) at a glance.

## Keep different columns' values distinct (so a test mix-up is caught)

Beyond ids, choose seed values so that **the same value never appears in two different columns**.
The slots already do this for ids: a row's `id` (its own table's slot) and its FK columns (the
*parent* table's slot) always differ in the slot digit, so they never share a value. Extend the
same discipline to every column.

- **id vs same-row FK / numeric columns**: keep them in different ranges. If a row's `id` is
  `13700001`, a `user_id` on that row must sit in another slot (e.g. from `13710001`), never
  `13700001`. With the slots this is automatic (`id: 13710001` alongside `customer_id: 13700001`),
  so do not flatten them back onto the same value.
- **text columns**: give `username` and `name` (or any two string columns) **different** values;
  never reuse one string for both.
- **Why**: if `id` and `user_id` are both `13700001`, a unit test that accidentally reads `user_id`
  where it meant `id` still matches a row and **passes**, a false positive that hides the bug.
  Distinct values make the mistake fail loudly, and make it obvious, from the value in the failure
  output, which seeder and column are involved. (This is the seeder counterpart of keeping test-case
  values unique.)

```js
// Bad example (id == user_id, and username == name, so a column mix-up would pass silently)
{ id: 13700001, user_id: 13700001, username: 'taro', name: 'taro' }

// Good example (every column in its own value range / space)
{ id: 13710001, user_id: 13700001, username: 'user-13710001', name: 'Alpha Taro' }
```

## Seeders written before the prefix

**A seeder that already holds 6-digit ids keeps them.** A 6-digit id never equals an 8-digit one, so
the two shapes cannot collide in one table, and renumbering would break every test that names the
old ids. A new seeder, and a new row added to an old one, takes an 8-digit id from a prefix.
