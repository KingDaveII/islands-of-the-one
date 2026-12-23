import { sql } from 'drizzle-orm';
import { bigint, boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

/**
 * Retired: no code reads or writes this table any more (accounts and kindled
 * replace it). It stays in the schema so drizzle-kit does not generate a
 * DROP: migrations are expand-only, and staging rolls code back but not
 * migrations. A later contract migration drops it (docs/design/accounts.md).
 */
export const players = pgTable('players', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull().unique(),
  level: integer('level').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
});

/** One account per player: a username and a password hash (argon2id, PHC string). */
export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Stored lowercase; the unique index on lower() keeps it unique in any case. */
    username: text('username').notNull(),
    passwordHash: text('password_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('accounts_username_lower_unique').on(sql`lower(${t.username})`)],
);

/** Logged-in sessions. Only the SHA-256 of the cookie token is stored. */
export const sessions = pgTable(
  'sessions',
  {
    /** Hex SHA-256 of the 32-byte token in the cookie. */
    tokenHash: text('token_hash').primaryKey(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sessions_account_id_idx').on(t.accountId)],
);

/** The account's Kindled: one per account, created once. */
export const kindled = pgTable('kindled', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountId: uuid('account_id')
    .notNull()
    .unique()
    .references(() => accounts.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  /** clay | ash | tide | wing (data/creation.json). */
  remembrance: text('remembrance').notNull(),
  /** A palette.json clay tone id. */
  clayTone: text('clay_tone').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  /**
   * The weapon a run takes, chosen at the weapon rack (M2 Task 8,
   * docs/design/holding.md "The weapon rack"): an item id of kind `weapon`,
   * or null, meaning the first weapon in roster order the Kindled owns that
   * can fight. Migration 0010, expand-only.
   */
  runWeapon: text('run_weapon'),
  /**
   * The consumable slots (Q / F): which item each holds, a choice the player
   * makes in the inventory (docs/design/inventory.md "The consumable slots"),
   * one entry per slot, an item id of kind `consumable` or null. Not a place:
   * the items stay in the pack. Null: nothing assigned. Migration 0011,
   * expand-only.
   */
  consumableSlots: jsonb('consumable_slots').$type<(string | null)[]>(),
});

/**
 * The holding's one active action per Kindled (docs/design/holding.md, M2
 * Task 3b): the station being worked, when this stretch of work started,
 * how many of its cycles have been credited, and the last heartbeat. The
 * server settles it on every holding request (nothing ticks in the
 * background) with the row locked FOR UPDATE; stopping deletes the row.
 */
export const holdingActivity = pgTable('holding_activity', {
  kindledId: uuid('kindled_id')
    .primaryKey()
    .references(() => kindled.id, { onDelete: 'cascade' }),
  /** A station id of data/stations.json. */
  stationId: text('station_id').notNull(),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
  /** Cycles of this stretch already paid into the basket and the skill. */
  creditedCycles: integer('credited_cycles').notNull().default(0),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull(),
});

/**
 * Skill XP (docs/design/holding.md): one row per Kindled and skill, written
 * only in the settle transaction. XP is not an item, so it is not in the item
 * ledger. bigint: skills have no level cap.
 */
export const skillXp = pgTable(
  'skill_xp',
  {
    kindledId: uuid('kindled_id')
      .notNull()
      .references(() => kindled.id, { onDelete: 'cascade' }),
    /** A skill of packages/shared/src/skills.ts. */
    skill: text('skill').notNull(),
    xp: bigint('xp', { mode: 'number' }).notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.kindledId, t.skill] })],
);

/**
 * The Writ (docs/design/holding.md "The Writ", M2 Task 4a): one per Kindled,
 * created on its first holding request (so existing Kindled get one too),
 * touched only by the holding module. The island's Name as typed and its
 * letters (hearName, computed on the server), null until named; whether the
 * Writ is certified (nobody can be in M2); when its charge runs out (set at
 * the pressing, pressChargeHours ahead); how many lines it has (1 in M2).
 * Everything else is derived by writView at request time; nothing ticks in
 * the background. `fed_at` (M2 Task 4b, migration 0006, expand-only) is
 * when the Writ was first fed, null until then: the client plays Kesh's
 * after-first-feeding line once, when it goes from null to set.
 * `last_seen_at` (M2 Task 5, migration 0007, expand-only) is the
 * holding-wide last heartbeat the basket cycles settle by: every holding
 * request refreshes it, and unlike the activity row's it survives a stop.
 * Null for a Kindled that hasn't been seen since this shipped.
 */
export const writs = pgTable('writs', {
  kindledId: uuid('kindled_id')
    .primaryKey()
    .references(() => kindled.id, { onDelete: 'cascade' }),
  name: text('name'),
  letters: text('letters'),
  certified: boolean('certified').notNull().default(false),
  emptyAt: timestamp('empty_at', { withTimezone: true }).notNull(),
  lines: integer('lines').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  fedAt: timestamp('fed_at', { withTimezone: true }),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
});

/**
 * Kesh's gifts (docs/design/holding.md "Kesh", M2 Task 4b): one row per
 * Kindled, touched only by the holding module. When his first sliver was
 * given (null until then) and the tide index (shared `tideIndex`) of the
 * last tide whose sliver was given (null until one was; the once-per-tide
 * sliver is M2's scaffolding, `m2Scaffold`). The row is created under the
 * Kindled's lock on the first request that needs it. Migration 0006,
 * expand-only. `word_given_at` and `seeds_given_at` (M2 Task 5, migration
 * 0007): when his word tile (after the Name) and his seeds (after the first
 * plot is named) were given, null until then.
 */
export const keshGifts = pgTable('kesh_gifts', {
  kindledId: uuid('kindled_id')
    .primaryKey()
    .references(() => kindled.id, { onDelete: 'cascade' }),
  firstSliverAt: timestamp('first_sliver_at', { withTimezone: true }),
  lastTide: integer('last_tide'),
  wordGivenAt: timestamp('word_given_at', { withTimezone: true }),
  seedsGivenAt: timestamp('seeds_given_at', { withTimezone: true }),
});

/**
 * The word tiles a Kindled knows (docs/design/holding.md "Plots", M2 Task
 * 5): knowledge, not items (no slot, no ledger). One row per Kindled and
 * word id of words.json, written only by the holding module (Kesh's gift,
 * the words:grant and words:forget CLIs). Migration 0007, expand-only.
 */
export const knownWords = pgTable(
  'known_words',
  {
    kindledId: uuid('kindled_id')
      .notNull()
      .references(() => kindled.id, { onDelete: 'cascade' }),
    wordId: text('word_id').notNull(),
    learnedAt: timestamp('learned_at', { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.kindledId, t.wordId] })],
);

/**
 * A plot's sentence (docs/design/holding.md "Plots", M2 Task 5): one row per
 * named plot (an unnamed plot has none), by the layout's plot id. The
 * Ground's and the Virtue's word ids (the Virtue null without one), when the
 * plot was first named, when its Virtue was last set (any change to either
 * tile restarts the count), how long the plot spent faded while it had its
 * Virtue (`virtue_paused_ms`, added at a relight: the count pauses while
 * faded) and when it was sown (null until then). Written only by the
 * holding module under the Kindled's lock. Migration 0007, expand-only.
 */
export const plots = pgTable(
  'plots',
  {
    kindledId: uuid('kindled_id')
      .notNull()
      .references(() => kindled.id, { onDelete: 'cascade' }),
    plotId: text('plot_id').notNull(),
    ground: text('ground').notNull(),
    virtue: text('virtue'),
    namedAt: timestamp('named_at', { withTimezone: true }).notNull(),
    virtueSetAt: timestamp('virtue_set_at', { withTimezone: true }),
    virtuePausedMs: bigint('virtue_paused_ms', { mode: 'number' }).notNull().default(0),
    sownAt: timestamp('sown_at', { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.kindledId, t.plotId] })],
);

/**
 * A station's basket cycle clock (docs/design/holding.md "Plots", M2 Task
 * 5): one row per Kindled and station with a cycle (a sown field by its plot
 * id, the twisted trees), created when the station comes into being with
 * `cycled_until` = then. `cycled_until` is how far the cycles have been paid
 * (moved on by whole cycles at every settle, or to now when the Writ went
 * dark or the cap bit, the lost time never paid); `carry_permille` the
 * Virtue's remainder under one item. Written only by the holding module in
 * the settle's transaction. Migration 0007, expand-only.
 */
export const basketCycles = pgTable(
  'basket_cycles',
  {
    kindledId: uuid('kindled_id')
      .notNull()
      .references(() => kindled.id, { onDelete: 'cascade' }),
    stationId: text('station_id').notNull(),
    cycledUntil: timestamp('cycled_until', { withTimezone: true }).notNull(),
    carryPermille: integer('carry_permille').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.kindledId, t.stationId] })],
);

/**
 * The upgrade pieces standing in a Kindled's plots (docs/design/holding.md
 * "Build mode", M2 Task 6): one row per Kindled, plot and piece kind (each
 * kind stands once per plot), by the layout's plot id and the piece id of
 * pieces.json, with the footprint's top-left tile and its rotation (0, 90,
 * 180 or 270) and when it was built. Written only by the holding module
 * under the Kindled's lock: built, moved and taken down by the build routes,
 * taken down by a Ground-changing rename and by the `plots:pieces --clear`
 * CLI. Migration 0008, expand-only.
 */
export const plotPieces = pgTable(
  'plot_pieces',
  {
    kindledId: uuid('kindled_id')
      .notNull()
      .references(() => kindled.id, { onDelete: 'cascade' }),
    plotId: text('plot_id').notNull(),
    pieceId: text('piece_id').notNull(),
    col: integer('col').notNull(),
    row: integer('row').notNull(),
    rotation: integer('rotation').notNull().default(0),
    builtAt: timestamp('built_at', { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.kindledId, t.plotId, t.pieceId] })],
);

/**
 * The While you were away card (docs/design/holding.md "Sleep, the away
 * card and toasts", M2 Task 7): one row per Kindled, written only by the
 * settle (holding.ts) when it finds an absence of `awayCardMinMs` or more
 * between the holding-wide last heartbeat and now: `from_at` the last
 * heartbeat before the absence, `to_at` the settle's now, `made` what each
 * place credited into its basket meanwhile (jsonb: station or plot id to
 * { itemId, quantity }) and `levels` the skills whose level rose (jsonb:
 * skill to { from, to }). It moves no items (inventory.apply is not
 * involved). An absence recorded while a row waits merges into it; POST
 * /api/holding/away/seen deletes it when its `to_at` still matches.
 * Migration 0009, expand-only.
 */
export const awayCards = pgTable('away_cards', {
  kindledId: uuid('kindled_id')
    .primaryKey()
    .references(() => kindled.id, { onDelete: 'cascade' }),
  fromAt: timestamp('from_at', { withTimezone: true }).notNull(),
  toAt: timestamp('to_at', { withTimezone: true }).notNull(),
  made: jsonb('made').$type<Record<string, { itemId: string; quantity: number }>>().notNull(),
  levels: jsonb('levels').$type<Record<string, { from: number; to: number }>>().notNull(),
});

/**
 * A run (docs/design/inventory.md "Runs"): what the server fixed at its
 * start, so the end can replay it: the seed, the weapon, the room templates
 * by name (null: all of rooms.json) and the consumable slots as filled from
 * the pack (jsonb: one { itemId, count } per slot). `ended_at` is set once,
 * when the run is settled (`status` cleared, dead or left, `result` the
 * settle's answer) or abandoned (a later run started first: `status`
 * abandoned, nothing settled). Migration 0011, expand-only.
 */
export const runs = pgTable(
  'runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    kindledId: uuid('kindled_id')
      .notNull()
      .references(() => kindled.id, { onDelete: 'cascade' }),
    seed: bigint('seed', { mode: 'number' }).notNull(),
    weapon: text('weapon').notNull(),
    rooms: jsonb('rooms').$type<string[]>(),
    /**
     * The encounter the run plays (EF-6), one of tuning.json's `run.encounters`; null: the tuning's default
     * (`run.encounter`, the `cave`). The end's replay plays it. Migration 0013, expand-only.
     */
    encounter: text('encounter'),
    slots: jsonb('slots').$type<{ itemId: string | null; count: number }[]>().notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    status: text('status'),
    result: jsonb('result').$type<Record<string, unknown>>(),
    /**
     * The tide the run was settled in (`tideIndex` of `ended_at`): the per-tide cap on found consumables sums the
     * credited finds (`result.items[].found`) of the Kindled's runs settled in the running tide. Null when not
     * settled. Migration 0012, expand-only.
     */
    tide: integer('tide'),
  },
  (t) => [index('runs_kindled_id_idx').on(t.kindledId)],
);

/**
 * A Pickup's claim spent (docs/design/inventory.md "Pickups"): one row per
 * Kindled and per definition id of interactables.json (`definitions[].id`,
 * never a placement: one definition may stand in several cells) for a
 * `one-per-player` pickup that Kindled has taken. Written in the same
 * transaction as the grant, only when the grant succeeds, and never given
 * back. `telling_id` is the Telling it was taken in. Written only by the
 * pickups module. Migration 0014, expand-only.
 */
export const pickupClaims = pgTable(
  'pickup_claims',
  {
    kindledId: uuid('kindled_id')
      .notNull()
      .references(() => kindled.id, { onDelete: 'cascade' }),
    pickupId: text('pickup_id').notNull(),
    tellingId: text('telling_id').notNull(),
    takenAt: timestamp('taken_at', { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.kindledId, t.pickupId] })],
);

/**
 * How many takes a `first-come` or `shared-pool` pickup has given in one
 * world (docs/design/inventory.md "Pickups"): one counter per definition id
 * and world, raised in the same transaction as the grant and the taker's row
 * of `pickup_pool_claims`. `first-come` stops
 * at 1, `shared-pool` at the definition's `pool`. `world` names the world the
 * thing stands in: the Telling's id while every Kindled shares one world.
 * Migration 0014, expand-only.
 */
export const pickupPools = pgTable(
  'pickup_pools',
  {
    pickupId: text('pickup_id').notNull(),
    world: text('world').notNull(),
    taken: integer('taken').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.pickupId, t.world] })],
);

/**
 * A counted pickup's share taken (docs/design/inventory.md "Pickups"; #455):
 * one row per Kindled, definition id and world for a `first-come` or
 * `shared-pool` pickup that Kindled has taken its one share of. Written in
 * the same transaction as the counter of `pickup_pools` and the grant, only
 * when the grant succeeds, and never given back. Its own table, not
 * `pickup_claims`: that one's key has no world, and a counted claim is per
 * world. Written only by the pickups module. Migration 0015, expand-only.
 */
export const pickupPoolClaims = pgTable(
  'pickup_pool_claims',
  {
    kindledId: uuid('kindled_id')
      .notNull()
      .references(() => kindled.id, { onDelete: 'cascade' }),
    pickupId: text('pickup_id').notNull(),
    world: text('world').notNull(),
    takenAt: timestamp('taken_at', { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.kindledId, t.pickupId, t.world] })],
);

export type Account = typeof accounts.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type KindledRow = typeof kindled.$inferSelect;
export type HoldingActivityRow = typeof holdingActivity.$inferSelect;
export type SkillXpRow = typeof skillXp.$inferSelect;
export type WritRow = typeof writs.$inferSelect;
export type KeshGiftRow = typeof keshGifts.$inferSelect;
export type KnownWordRow = typeof knownWords.$inferSelect;
export type PlotRow = typeof plots.$inferSelect;
export type BasketCycleRow = typeof basketCycles.$inferSelect;
export type PlotPieceRow = typeof plotPieces.$inferSelect;
export type AwayCardRow = typeof awayCards.$inferSelect;
export type RunRow = typeof runs.$inferSelect;
export type PickupClaimRow = typeof pickupClaims.$inferSelect;
export type PickupPoolRow = typeof pickupPools.$inferSelect;
export type PickupPoolClaimRow = typeof pickupPoolClaims.$inferSelect;
