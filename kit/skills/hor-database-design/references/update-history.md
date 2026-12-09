# Update history (the archive pattern)

How to retain a table's change history without bloating the live table. Referenced from
[SKILL.md](../SKILL.md). The mixin that implements this is written per `hor-sequelize-model`.

## Keep a table's update log with the archive pattern

When you need to retain the **update history** of a table, use the **archive pattern** as the base
pattern: keep the live table holding only the **current** row, and on every save **append** a copy
of the row's business attributes — as a new generation — to a **parallel archive table**. Do not
keep history by piling every revision into the live table (a `is_current` flag, per-row version
numbers).

- **Why**: the live table stays small and single-purpose — "the current state" — so ordinary
  queries need no "and it's the current one" filter and its indexes/constraints stay simple. The
  full history lives in an **append-only** companion that never complicates the main table. Folding
  current and historical rows into one table bloats it, slows every query, and muddies uniqueness
  constraints. History is a separate, additive structure (the
  [grand principle](../SKILL.md#grand-principle-the-database-holds-canonical-normalized-truth)),
  exactly like the summary tables in [normalization.md](./normalization.md).
- **Mechanics**: renchan implements the archive pattern with `BackupMixinModel` + a `*_bk` table
  (e.g. `customer_orders` → `customer_orders_bk`): on `afterSave` it copies every attribute of the
  live row except `id` / `created_at` / `updated_at` / `deleted_at`, and adds nothing of its own.
  So the generation marker (`saved_at`) is a column of the **live** table, set on every save, and
  the archive holds the same columns. The archive row carries no id of the live row, so the live
  table holds a column that names one row for good: the foreign key where there is one row per
  parent (`user_secrets` by `UserId`), or a unique key of its own otherwise (`order_code` below).
  A foreign key shared by many rows, or a status that changes, finds the history of several. Pass the mixin from the live model;
  see the mixin catalog in `hor-sequelize-model`.

```
-- Good: live table = current state; archive table = append-only generations
customer_orders     (id, order_code, CustomerId, OrderStatusId, ..., saved_at)  -- current row only
customer_orders_bk  (id, order_code, CustomerId, OrderStatusId, ..., saved_at)  -- one appended row per save
```

```
-- Avoid: history crammed into the live table
customer_orders (id, ..., version_no, is_current)   -- every query filters is_current; table bloats
```
