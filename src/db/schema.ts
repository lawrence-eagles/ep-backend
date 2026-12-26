// Schemas

// APP TABLES
// User Table
// db/schema/user.ts
import {
  pgTable,
  text,
  timestamp,
  uuid,
  integer,
  boolean,
  index,
  uniqueIndex,
  primaryKey,
  AnyPgColumn,
  pgEnum,
  foreignKey,
  check,
  jsonb,
} from "drizzle-orm/pg-core";
import {
  relations,
  InferSelectModel,
  InferInsertModel,
  sql,
} from "drizzle-orm";

// BETTER AUTH GENERATED TABLES START
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
  imageFileId: text("image_file_id"),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [index("session_userId_idx").on(table.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("account_userId_idx").on(table.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);
// ---------------------------------
// BETTER AUTH GENERATED TABLES END.
// ---------------------------------

// -------------------------------
// Ban users table
// -------------------------------
export const userCommentBans = pgTable(
  "user_comment_bans",
  {
    // One active restriction record per user.
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),

    bannedBy: text("banned_by").references(() => user.id, {
      onDelete: "set null",
    }),

    reason: text("reason").notNull(),

    bannedAt: timestamp("banned_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),

    // NULL means the restriction does not expire.
    expiresAt: timestamp("expires_at", {
      withTimezone: true,
    }),
  },
  (table) => [
    index("user_comment_bans_banned_at_idx").on(table.bannedAt.desc()),
    index("user_comment_bans_expires_at_idx").on(table.expiresAt),
  ],
);

// --------------------------------
// Block and Unblock Table
// --------------------------------
export const userBlocks = pgTable(
  "user_blocks",
  {
    blockerId: text("blocker_id")
      .notNull()
      .references(() => user.id, {
        onDelete: "cascade",
      }),

    blockedId: text("blocked_id")
      .notNull()
      .references(() => user.id, {
        onDelete: "cascade",
      }),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      columns: [table.blockerId, table.blockedId],
    }),

    index("user_blocks_blocker_id_idx").on(table.blockerId),

    index("user_blocks_blocked_id_idx").on(table.blockedId),

    check(
      "user_blocks_no_self_block",
      sql`${table.blockerId} <> ${table.blockedId}`,
    ),
  ],
);

// UUID version 7 helper function
export const uuidV7PrimaryKey = () =>
  uuid("id")
    .primaryKey()
    .notNull()
    .default(sql`uuidv7()`);

// ---------------------------------------------
// Email Subscription Table
// ---------------------------------------------
// src/db/schema.ts

export const waitlistStatusEnum = pgEnum("waitlist_status", [
  "pending",
  "confirmed",
  "unsubscribed",
  "bounced",
]);

export const waitlistEmailTypeEnum = pgEnum("waitlist_email_type", [
  "verification",
  "welcome",
  "launch",
]);

export const waitlistOutboxStatusEnum = pgEnum("waitlist_outbox_status", [
  "pending",
  "processing",
  "sent",
  "failed",
]);

// -----------------------------------------------------------------------------
// WAITLIST SUBSCRIBERS
// -----------------------------------------------------------------------------

export const waitlistSubscribers = pgTable(
  "waitlist_subscribers",
  {
    id: uuidV7PrimaryKey(),

    // Always lowercase and trimmed before insertion.
    email: text("email").notNull(),

    status: waitlistStatusEnum("status").notNull().default("pending"),

    verificationTokenHash: text("verification_token_hash"),

    verificationTokenExpiresAt: timestamp("verification_token_expires_at", {
      withTimezone: true,
    }),

    unsubscribeTokenHash: text("unsubscribe_token_hash"),

    verificationSentAt: timestamp("verification_sent_at", {
      withTimezone: true,
    }),

    confirmedAt: timestamp("confirmed_at", {
      withTimezone: true,
    }),

    unsubscribedAt: timestamp("unsubscribed_at", {
      withTimezone: true,
    }),

    source: text("source"),

    consentAt: timestamp("consent_at", {
      withTimezone: true,
    }).notNull(),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),

    updatedAt: timestamp("updated_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },

  (table) => [
    // -------------------------------------------------------------------------
    // UNIQUE CONSTRAINTS / INDEXES
    // -------------------------------------------------------------------------

    // Prevent duplicate subscriber email addresses.
    uniqueIndex("waitlist_subscribers_email_unique").on(table.email),

    // Ensure verification token hashes are unique when present.
    uniqueIndex("waitlist_subscribers_verification_hash_unique")
      .on(table.verificationTokenHash)
      .where(sql`${table.verificationTokenHash} IS NOT NULL`),

    // Ensure unsubscribe token hashes are unique when present.
    uniqueIndex("waitlist_subscribers_unsubscribe_hash_unique")
      .on(table.unsubscribeTokenHash)
      .where(sql`${table.unsubscribeTokenHash} IS NOT NULL`),

    // -------------------------------------------------------------------------
    // SUBSCRIBER LIST / CURSOR PAGINATION INDEXES
    // -------------------------------------------------------------------------

    // General subscriber listing:
    // ORDER BY created_at DESC NULLS FIRST, id DESC NULLS FIRST
    index("waitlist_created_at_id_idx").on(
      table.createdAt.desc().nullsFirst(),
      table.id.desc().nullsFirst(),
    ),

    // Status-filtered subscriber listing:
    // WHERE status = ?
    // ORDER BY created_at DESC NULLS FIRST, id DESC NULLS FIRST
    index("waitlist_status_created_at_id_idx").on(
      table.status,
      table.createdAt.desc().nullsFirst(),
      table.id.desc().nullsFirst(),
    ),

    // -------------------------------------------------------------------------
    // EMAIL SEARCH INDEX
    // -------------------------------------------------------------------------

    // Supports case-insensitive substring searches:
    // WHERE email ILIKE '%search%'
    index("waitlist_subscribers_email_trgm_idx").using(
      "gin",
      sql`${table.email} gin_trgm_ops`,
    ),

    // -------------------------------------------------------------------------
    // VERIFICATION INDEXES
    // -------------------------------------------------------------------------

    // Supports finding subscribers with expired verification tokens.
    index("waitlist_subscribers_verification_expiry_idx").on(
      table.verificationTokenExpiresAt,
    ),
  ],
);

export const waitlistEmailOutbox = pgTable(
  "waitlist_email_outbox",
  {
    id: uuidV7PrimaryKey(),

    subscriberId: uuid("subscriber_id")
      .notNull()
      .references(() => waitlistSubscribers.id, { onDelete: "cascade" }),

    type: waitlistEmailTypeEnum("type").notNull(),

    // AES-256-GCM encrypted JSON. May contain a one-time verification token.
    payloadEncrypted: text("payload_encrypted").notNull(),

    status: waitlistOutboxStatusEnum("status").notNull().default("pending"),

    attempts: integer("attempts").notNull().default(0),

    nextAttemptAt: timestamp("next_attempt_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),

    lockedUntil: timestamp("locked_until", {
      withTimezone: true,
    }),

    lastError: text("last_error"),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),

    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (table) => [
    index("waitlist_outbox_pending_idx").on(table.status, table.nextAttemptAt),
    index("waitlist_outbox_subscriber_idx").on(table.subscriberId),
  ],
);
// ---------------------------------------------
// Email Subscription Table Ends
// ---------------------------------------------

// ─────────────────────────────────────────────
// REPORTING AND MODERATION BEGINS
// ─────────────────────────────────────────────

export const reportTargetTypeEnum = pgEnum("report_target_type", [
  "post",
  "comment",
  "user",
]);

export const reportReasonEnum = pgEnum("report_reason", [
  "spam",
  "harassment_bullying",
  "hate_speech",
  "violence_dangerous_content",
  "nudity_sexual_content",
  "misinformation",
  "impersonation",
  "inappropriate_content",
  "other",
]);

export const reportStatusEnum = pgEnum("report_status", [
  "pending",
  "in_review",
  "resolved",
  "dismissed",
]);

// A single table handles reports against posts, comments, replies and users.
export const reports = pgTable(
  "reports",
  {
    id: uuidV7PrimaryKey(),

    // Nullable so a report can remain available if its reporter deletes
    // their account.
    reporterId: text("reporter_id").references(() => user.id, {
      onDelete: "set null",
    }),

    targetType: reportTargetTypeEnum("target_type").notNull(),

    // UUID for posts/comments; Better Auth text ID for users.
    // Deliberately polymorphic: target records may be deleted while
    // the moderation record must remain available.
    targetId: text("target_id").notNull(),

    reason: reportReasonEnum("reason").notNull(),

    details: text("details"),

    // A small snapshot helps moderators understand a report even if
    // the original content is later deleted.
    targetSnapshot: text("target_snapshot"),

    status: reportStatusEnum("status").notNull().default("pending"),

    reviewedBy: text("reviewed_by").references(() => user.id, {
      onDelete: "set null",
    }),

    reviewedAt: timestamp("reviewed_at", {
      withTimezone: true,
    }),

    resolvedAt: timestamp("resolved_at", {
      withTimezone: true,
    }),

    resolutionNotes: text("resolution_notes"),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),

    updatedAt: timestamp("updated_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("reports_status_created_idx").on(
      table.status,
      table.createdAt.desc(),
    ),

    index("reports_target_idx").on(table.targetType, table.targetId),

    index("reports_reporter_idx").on(table.reporterId),

    // A user can report a particular target only once.
    // A nullable reporter ID allows reports to survive account deletion.
    uniqueIndex("reports_reporter_target_unique")
      .on(table.reporterId, table.targetType, table.targetId)
      .where(sql`${table.reporterId} IS NOT NULL`),
  ],
);

export const moderationActions = pgTable(
  "moderation_actions",
  {
    id: uuidV7PrimaryKey(),

    moderatorId: text("moderator_id").references(() => user.id, {
      onDelete: "set null",
    }),

    actionType: text("action_type").notNull(),

    targetType: text("target_type").notNull(),

    targetId: text("target_id").notNull(),

    commentId: uuid("comment_id").references(() => comments.id, {
      onDelete: "set null",
    }),

    reportId: uuid("report_id").references(() => reports.id, {
      onDelete: "set null",
    }),

    reason: text("reason").notNull(),

    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("moderation_actions_moderator_idx").on(
      table.moderatorId,
      table.createdAt.desc(),
    ),

    index("moderation_actions_comment_idx").on(
      table.commentId,
      table.createdAt.desc(),
    ),

    index("moderation_actions_created_at_id_idx").on(
      table.createdAt.desc(),
      table.id.desc(),
    ),

    index("moderation_actions_report_idx").on(table.reportId),

    index("moderation_actions_target_idx").on(
      table.targetType,
      table.targetId,
      table.createdAt.desc(),
    ),
  ],
);

// A user's personal hidden-comment preferences.
// This does NOT delete or modify the original comment.
export const userHiddenComments = pgTable(
  "user_hidden_comments",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, {
        onDelete: "cascade",
      }),

    commentId: uuid("comment_id")
      .notNull()
      .references(() => comments.id, {
        onDelete: "cascade",
      }),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    // Prevent a user from hiding the same comment multiple times.
    primaryKey({
      columns: [table.userId, table.commentId],
    }),

    // Efficiently find hidden-comment records by comment ID.
    index("user_hidden_comments_comment_idx").on(table.commentId),

    // Efficient user-specific cursor pagination.
    // Supports filtering by userId and ordering by
    // createdAt DESC, commentId DESC.
    index("user_hidden_comments_user_created_idx").on(
      table.userId,
      table.createdAt,
      table.commentId,
    ),
  ],
);

// Moderators are stored separately from Better Auth users.
// Initial administrators are configured through an environment variable.
export const moderatorRoles = pgTable(
  "moderator_roles",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, {
        onDelete: "cascade",
      }),

    grantedBy: text("granted_by").references(() => user.id, {
      onDelete: "set null",
    }),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("moderator_roles_granted_by_idx").on(table.grantedBy)],
);
// ─────────────────────────────────────────────
// REPORTING AND MODERATION ENDS
// ─────────────────────────────────────────────

// Deletion ledger / tombstone table
// This records: "User X has been confirmed as permanently deleted."
export const deletionLedger = pgTable("deletion_ledger", {
  deletionId: uuid("deletion_id").defaultRandom().primaryKey(),

  userId: text("user_id").notNull().unique(),

  /**
   * Time recorded by the PostgreSQL DELETE trigger.
   *
   * This record is created in the same transaction as the
   * user deletion.
   */
  deletedAt: timestamp("deleted_at", {
    withTimezone: true,
  }).notNull(),

  createdAt: timestamp("created_at", {
    withTimezone: true,
  })
    .notNull()
    .defaultNow(),
});

// This records: "The deletion event still needs to be exported to the independent external deletion store."
export const deletionOutbox = pgTable("deletion_outbox", {
  id: uuid("id").defaultRandom().primaryKey(),

  deletionId: uuid("deletion_id").notNull().unique(),

  userId: text("user_id").notNull(),

  status: text("status").notNull().default("pending"),

  attempts: integer("attempts").notNull().default(0),

  createdAt: timestamp("created_at", {
    withTimezone: true,
  })
    .notNull()
    .defaultNow(),

  processedAt: timestamp("processed_at", {
    withTimezone: true,
  }),

  lastError: text("last_error"),
});

// ImageKit cleanup deletion table
export const imagekitCleanupStatusEnum = pgEnum("imagekit_cleanup_status", [
  "pending",
  "processing",
  "completed",
  "failed",
]);

export const imagekitCleanup = pgTable(
  "imagekit_cleanup",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    fileId: text("file_id").notNull(),

    userId: text("user_id"),

    status: imagekitCleanupStatusEnum("status").notNull().default("pending"),

    attempts: integer("attempts").notNull().default(0),

    lastError: text("last_error"),

    claimRunId: text("claim_run_id"),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),

    processedAt: timestamp("processed_at", {
      withTimezone: true,
    }),

    nextAttemptAt: timestamp("next_attempt_at", {
      withTimezone: true,
    }),

    // Prevents a claimed job from becoming
    // permanently stuck in "processing".
    lockedUntil: timestamp("locked_until", {
      withTimezone: true,
    }),
  },
  (table) => [
    uniqueIndex("imagekit_cleanup_file_id_unique").on(table.fileId),

    index("imagekit_cleanup_status_idx").on(table.status),

    index("imagekit_cleanup_next_attempt_idx").on(table.nextAttemptAt),

    index("imagekit_cleanup_locked_until_idx").on(table.lockedUntil),
  ],
);

// Posts Table
// db/schema/posts.ts
// posts table with indexes
export const posts = pgTable(
  "posts",
  {
    id: uuidV7PrimaryKey(),

    title: text("title").notNull(),

    // 🔥 UNIQUE (already indexed internally)
    slug: text("slug").notNull().unique(),

    description: text("description"),
    url: text("url").notNull(),
    imageUrl: text("image_url"),

    sourceId: uuid("source_id")
      .notNull()
      .references(() => sources.id, {
        onDelete: "cascade",
      }),

    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, {
        onDelete: "cascade",
      }),

    // 🔥 CORE RANKING SIGNAL
    score: integer("score").default(0),

    // 🔥 CLICK TRACKING
    clicks: integer("clicks").default(0).notNull(),

    // 🔥 MATERIALIZED COUNTERS
    likesCount: integer("likes_count").default(0).notNull(),
    commentsCount: integer("comments_count").default(0).notNull(),

    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    // =========================
    // 🔥 TRENDING / FEED
    // =========================

    // Primary feed sorting (pre-ranking)
    index("idx_posts_trending").on(
      t.score.desc(),
      t.createdAt.desc(),
      t.id.desc(),
    ),

    // 🔥 NEW (missing, important)
    index("idx_posts_score_created").on(t.score.desc(), t.createdAt.desc()),

    // =========================
    // 🔥 PAGINATION
    // =========================

    index("idx_posts_created_at_id").on(t.createdAt.desc(), t.id.desc()),

    // =========================
    // 🔥 FILTERING
    // =========================

    index("idx_posts_category_id").on(t.categoryId),
    index("idx_posts_source_id").on(t.sourceId),

    // Filter + sort
    index("idx_posts_category_created").on(t.categoryId, t.createdAt.desc()),

    // =========================
    // 🔥 SORTING / ANALYTICS
    // =========================

    index("idx_posts_score").on(t.score.desc()),
    index("idx_posts_clicks").on(t.clicks),
  ],
);

// Source Table
// db/schema/sources.ts
export const sources = pgTable("sources", {
  id: uuidV7PrimaryKey(),
  name: text("name").notNull(),
  url: text("url").notNull().unique(),
});

// feedAliases.ts
export const feedAliases = pgTable(
  "feed_aliases",
  {
    id: uuidV7PrimaryKey(),

    // 🔥 normalized alias URL (always store normalized)
    aliasUrl: text("alias_url").notNull(),

    // 🔥 canonical source
    sourceId: uuid("source_id")
      .notNull()
      .references(() => sources.id, {
        onDelete: "cascade",
      }),

    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    // 🔥 absolute uniqueness (critical)
    uniqueIndex("uniq_feed_alias_url").on(t.aliasUrl),

    // 🔥 lookup performance
    index("idx_feed_alias_source").on(t.sourceId),
  ],
);

// ✅ What you SELECT from DB
export type Source = InferSelectModel<typeof sources>;

// ✅ What you INSERT into DB
export type NewSource = InferInsertModel<typeof sources>;

// Category table
// db/schema/categories.ts
export const categories = pgTable(
  "categories",
  {
    id: uuidV7PrimaryKey(),

    name: text("name").notNull(), // e.g. "Technology"
    slug: text("slug").notNull(), // e.g. "technology"

    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    // 🔥 UNIQUE NAME (case-sensitive — normalize in app layer)
    uniqueIndex("categories_name_idx").on(t.name),

    // 🔥 UNIQUE SLUG (used for routing)
    uniqueIndex("categories_slug_idx").on(t.slug),
  ],
);

// =========================
// ❤️ LIKES TABLE
// =========================
export const likes = pgTable(
  "likes",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),

    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
  },
  (t) => [
    // ✅ Composite Primary Key (enforces uniqueness + index)
    primaryKey({ columns: [t.userId, t.postId] }),

    // ✅ Fast lookup for "who liked this post"
    index("idx_likes_post_id").on(t.postId),

    // ✅ Fast lookup for "posts liked by user"
    index("idx_likes_user_id").on(t.userId),
  ],
);

// =========================
// COMMENTS LIKE TABLE
// =========================
export const commentLikes = pgTable(
  "comment_likes",
  {
    id: uuidV7PrimaryKey(),

    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),

    commentId: uuid("comment_id").notNull(),

    postId: uuid("post_id").notNull(),

    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    // =========================
    // 🔥 COMPOSITE FOREIGN KEY (CRITICAL FIX)
    // =========================
    foreignKey({
      name: "fk_comment_likes_comment_post",
      columns: [t.commentId, t.postId],
      foreignColumns: [comments.id, comments.postId],
    }).onDelete("cascade"),

    // =========================
    // INDEXES
    // =========================
    index("idx_comment_likes_comment_id").on(t.commentId),
    index("idx_comment_likes_user_id").on(t.userId),
    index("idx_comment_likes_post_id").on(t.postId),

    // 🔥 Composite index (performance)
    index("idx_comment_likes_user_post").on(t.userId, t.postId),

    // =========================
    // UNIQUE CONSTRAINT
    // =========================
    uniqueIndex("uniq_comment_like").on(t.userId, t.commentId),
  ],
);

// =========================
// ❤️ SHARES TABLE
// =========================
export const shares = pgTable(
  "shares",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),

    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),

    // 🔥 IMPORTANT
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.postId] }),

    index("idx_shares_post_id").on(t.postId),
    index("idx_shares_user_id").on(t.userId),

    // 🔥 future-proof (optional)
    // index("idx_shares_post_created").on(t.postId, t.createdAt),
  ],
);
// IMPORTANT NOTE
// My current indexes on the shares table optimises for: SELECT user_id FROM shares WHERE post_id = ?
// but if later I add: ORDER BY created_at DESC
// I will then need to comment and use this index: index("idx_shares_post_created").on(t.postId, t.createdAt)

// =========================
// 🔖 BOOKMARKS TABLE
// =========================

export const bookmarks = pgTable(
  "bookmarks",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),

    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
  },
  (t) => [
    // ✅ Composite Primary Key (enforces uniqueness + index)
    primaryKey({ columns: [t.userId, t.postId] }),

    // ✅ Fast lookup: all bookmarks for a post
    index("idx_bookmarks_post_id").on(t.postId),

    // ✅ Fast lookup: all bookmarks for a user (optional but recommended)
    index("idx_bookmarks_user_id").on(t.userId),
  ],
);

// =========================
// 💬 COMMENTS TABLE
// =========================

export const comments = pgTable(
  "comments",
  {
    id: uuidV7PrimaryKey(),

    content: text("content").notNull(),

    userId: text("user_id").references(() => user.id, {
      onDelete: "set null",
    }),

    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, {
        onDelete: "cascade",
      }),
    likesCount: integer("likes_count").default(0).notNull(),

    // 🔥 FIX: break circular inference
    // 👉 This explicitly tells TypeScript: "Don’t try to infer this — it returns a column"
    parentId: uuid("parent_id").references((): AnyPgColumn => comments.id, {
      onDelete: "cascade",
    }),

    createdAt: timestamp("created_at").defaultNow().notNull(),

    // Moderation soft deletion
    isDeleted: boolean("is_deleted").notNull().default(false),

    deletedAt: timestamp("deleted_at", {
      withTimezone: true,
    }),

    deletedBy: text("deleted_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (t) => [
    index("idx_comments_post_id").on(t.postId),
    index("idx_comments_parent_id").on(t.parentId),
    index("idx_comments_post_created").on(t.postId, t.createdAt),
    index("idx_comments_user_id").on(t.userId),
    uniqueIndex("uniq_comment_post").on(t.id, t.postId), // i added because of the commentLikes table
  ],
);

// Follows Table
// db/schema/follows.ts

export const follows = pgTable(
  "follows",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, {
        onDelete: "cascade",
      }),

    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, {
        onDelete: "cascade",
      }),

    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    // ✅ PRIMARY KEY (already indexed)
    primaryKey({ columns: [t.userId, t.categoryId] }),

    // ✅ Reverse lookup (VERY IMPORTANT)
    index("idx_follows_category_user").on(t.categoryId, t.userId),
  ],
);

// User behaviour Table
// db/schema/userBehavior.ts

export const userBehavior = pgTable(
  "user_behavior",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, {
        onDelete: "cascade", // ✅ prevent orphan rows
      }),

    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, {
        onDelete: "cascade", // ✅ prevent orphan rows
      }),

    // ✅ Must be NOT NULL for scoring math
    score: integer("score").default(0).notNull(),

    // ✅ NEW: when relationship was first created
    createdAt: timestamp("created_at").defaultNow().notNull(),

    // ✅ Useful for ranking/decay systems
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* `@__PURE__` */ new Date())
      .notNull(),
  },
  (t) => [
    // ✅ Composite Primary Key
    primaryKey({ columns: [t.userId, t.categoryId] }),

    // ✅ Category-based queries (who is interested in X)
    index("idx_user_behavior_category_user").on(t.categoryId, t.userId),

    // ✅ User-based queries (what user likes)
    index("idx_user_behavior_user_category").on(t.userId, t.categoryId),
  ],
);

// SHARE APP TABLES
// make sure the emum below is in sync with the allowedChannels in shareAppsController.ts
export const channelEnum = pgEnum("share_channel", [
  "twitter",
  "facebook",
  "whatsapp",
  "instagram",
  "tiktok",
  "linkedin",
  "email",
  "copy_link",
  "post-detail",
  "profile-detail",
]);

export const shareApps = pgTable(
  "share_apps",
  {
    id: uuidV7PrimaryKey(),

    userId: uuid("user_id").notNull(),
    // postId: uuid("post_id"),
    channel: channelEnum("channel").notNull(),
    // 🔥 CLICK TRACKING
    clicks: integer("clicks").default(0).notNull(),

    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("unique_user_channel").on(t.userId, t.channel),
    // index("idx_share_apps_user").on(t.userId), if you ever query WHERE user_id = ? add this index
  ],
);

// share clicks table
export const shareClicks = pgTable(
  "share_clicks",
  {
    id: uuidV7PrimaryKey(),

    shareId: uuid("share_id")
      .notNull()
      .references(() => shareApps.id, { onDelete: "cascade" }),

    ipHash: text("ip_hash").notNull(),
    userAgent: text("user_agent"),
    fingerprint: text("fingerprint"),

    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("share_click_idx").on(t.shareId)],
);

// share conversions table
export const shareConversions = pgTable(
  "share_conversions",
  {
    id: uuidV7PrimaryKey(),

    shareId: uuid("share_id")
      .notNull()
      .references(() => shareApps.id, { onDelete: "cascade" }),

    userId: uuid("user_id").notNull(),

    type: text("type").notNull(),

    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("unique_conversion").on(t.shareId, t.userId, t.type)],
);

// Firebase Notification Tables
export const deviceTokens = pgTable(
  "device_tokens",
  {
    id: uuidV7PrimaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    platform: text("platform").notNull(), // ios | android | web
    createdAt: timestamp("created_at").defaultNow(),
    lastSeenAt: timestamp("last_seen_at").defaultNow(),
  },
  (t) => [index("idx_device_tokens_last_seen").on(t.lastSeenAt)],
);

export const notifications = pgTable("notifications", {
  id: uuidV7PrimaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  postId: uuid("post_id").references(() => posts.id, { onDelete: "cascade" }),
  status: text("status"),
  error: text("error"),
  createdAt: timestamp("created_at").defaultNow(),
});

// Relations

// BETTER AUTH GENERATED RELATIONS START
// export const userRelations = relations(user, ({ many }) => ({
//   sessions: many(session),
//   accounts: many(account),
// }));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, {
    fields: [session.userId],
    references: [user.id],
  }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, {
    fields: [account.userId],
    references: [user.id],
  }),
}));

// BETTER AUTH GENERATED RELATIONS END.

// User Relations UPDATED WITH BETTER AUTH RELATIONS BY ADDING -- sessions and account relations
export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
  likes: many(likes),
  commentLikes: many(commentLikes),
  shares: many(shares),
  bookmarks: many(bookmarks),
  comments: many(comments),
  follows: many(follows),
  behavior: many(userBehavior),
}));

// Post Relations
export const postsRelations = relations(posts, ({ one, many }) => ({
  source: one(sources, {
    fields: [posts.sourceId],
    references: [sources.id],
  }),

  category: one(categories, {
    fields: [posts.categoryId],
    references: [categories.id],
  }),

  likes: many(likes),
  bookmarks: many(bookmarks),
  comments: many(comments),
}));

// Category Relations
export const categoriesRelations = relations(categories, ({ many }) => ({
  posts: many(posts),
  followers: many(follows),
  behavior: many(userBehavior),
}));

// Source Relations generated by copilot
export const sourcesRelations = relations(sources, ({ many }) => ({
  posts: many(posts),
  aliases: many(feedAliases),
}));

// Feed aliase relations
export const feedAliasesRelations = relations(feedAliases, ({ one }) => ({
  source: one(sources, {
    fields: [feedAliases.sourceId],
    references: [sources.id],
  }),
}));

// Likes Relations
export const likesRelations = relations(likes, ({ one }) => ({
  user: one(user, {
    fields: [likes.userId],
    references: [user.id],
  }),

  post: one(posts, {
    fields: [likes.postId],
    references: [posts.id],
  }),
}));

// commentLikes Relations
export const commentLikesRelations = relations(commentLikes, ({ one }) => ({
  user: one(user, {
    fields: [commentLikes.userId],
    references: [user.id],
  }),

  comment: one(comments, {
    fields: [commentLikes.commentId],
    references: [comments.id],
  }),
}));

// Shares Relations
export const sharesRelations = relations(shares, ({ one }) => ({
  user: one(user, {
    fields: [shares.userId],
    references: [user.id],
  }),

  post: one(posts, {
    fields: [shares.postId],
    references: [posts.id],
  }),
}));

// Comment Relations
export const commentsRelations = relations(comments, ({ one, many }) => ({
  user: one(user, {
    fields: [comments.userId],
    references: [user.id],
  }),

  post: one(posts, {
    fields: [comments.postId],
    references: [posts.id],
  }),

  parent: one(comments, {
    fields: [comments.parentId],
    references: [comments.id],
    relationName: "comment_replies",
  }),

  replies: many(comments, {
    relationName: "comment_replies",
  }),

  commentLikes: many(commentLikes),
}));

// Bookmark Relations
// db/relations/bookmarks.ts
export const bookmarksRelations = relations(bookmarks, ({ one }) => ({
  user: one(user, {
    fields: [bookmarks.userId],
    references: [user.id],
  }),

  post: one(posts, {
    fields: [bookmarks.postId],
    references: [posts.id],
  }),
}));

// Follows Relations
// db/relations/follows.ts
export const followsRelations = relations(follows, ({ one }) => ({
  user: one(user, {
    fields: [follows.userId],
    references: [user.id],
  }),

  category: one(categories, {
    fields: [follows.categoryId],
    references: [categories.id],
  }),
}));

// user Behavior Relation
// db/relations/userBehavior.ts
export const userBehaviorRelations = relations(userBehavior, ({ one }) => ({
  user: one(user, {
    fields: [userBehavior.userId],
    references: [user.id],
  }),

  category: one(categories, {
    fields: [userBehavior.categoryId],
    references: [categories.id],
  }),
}));
