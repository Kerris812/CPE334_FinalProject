BEGIN;

ALTER TABLE "users"
    ADD COLUMN "account_version" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "deleted_at" TIMESTAMPTZ(6),
    ADD CONSTRAINT "users_account_version_nonnegative" CHECK ("account_version" >= 0),
    ADD CONSTRAINT "users_deleted_inactive" CHECK ("deleted_at" IS NULL OR NOT "is_active");

CREATE TABLE "account_rate_buckets" (
    "key_hash" CHAR(64) NOT NULL,
    "window_start" TIMESTAMPTZ(6) NOT NULL,
    "count" INTEGER NOT NULL,
    CONSTRAINT "account_rate_buckets_pkey" PRIMARY KEY ("key_hash", "window_start"),
    CONSTRAINT "account_rate_buckets_count_nonnegative" CHECK ("count" >= 0)
);

CREATE INDEX "account_rate_buckets_window_start_idx" ON "account_rate_buckets" ("window_start");

COMMIT;
