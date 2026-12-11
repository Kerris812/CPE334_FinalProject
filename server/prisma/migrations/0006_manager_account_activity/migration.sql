-- Additive account administration storage. Existing queue/session data is untouched.
CREATE TYPE "AccountAction" AS ENUM ('ACCOUNT_CREATED', 'PROFILE_UPDATED', 'ACCOUNT_ACTIVATED', 'ACCOUNT_DEACTIVATED', 'ACCOUNT_DELETED');
CREATE TABLE "account_activities" (
  "id" UUID NOT NULL,
  "actor_id" UUID NOT NULL,
  "target_user_id" UUID NOT NULL,
  "actor_display_name" VARCHAR(100) NOT NULL,
  "actor_email" VARCHAR(254) NOT NULL,
  "target_display_name" VARCHAR(100) NOT NULL,
  "target_email" VARCHAR(254) NOT NULL,
  "action" "AccountAction" NOT NULL,
  "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "before" JSONB NOT NULL,
  "after" JSONB NOT NULL,
  CONSTRAINT "account_activities_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "account_activities_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "account_activities_target_user_id_fkey" FOREIGN KEY ("target_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "account_activities_occurred_at_id_idx" ON "account_activities"("occurred_at", "id");
CREATE INDEX "account_activities_actor_id_occurred_at_id_idx" ON "account_activities"("actor_id", "occurred_at", "id");
CREATE INDEX "account_activities_target_user_id_occurred_at_id_idx" ON "account_activities"("target_user_id", "occurred_at", "id");
CREATE INDEX "users_role_is_active_created_at_id_idx" ON "users"("role", "is_active", "created_at", "id");
