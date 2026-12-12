-- Let projects and tasks exist without a Linear mirror (created by Régie or by
-- hand), carry project-level billing terms, and record logged time.
-- Additive only: existing rows keep their Linear ids and become source LINEAR.
CREATE TYPE "RecordSource" AS ENUM ('LINEAR', 'REGIE', 'MANUAL');

ALTER TABLE "projects"
  ADD COLUMN "source" "RecordSource" NOT NULL DEFAULT 'LINEAR',
  ADD COLUMN "externalRef" TEXT,
  ADD COLUMN "billingMode" "BillingMode",
  ADD COLUMN "rate" DECIMAL(10,2),
  ADD COLUMN "fixedPrice" DECIMAL(10,2),
  ADD COLUMN "billable" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "hoursPerDay" DECIMAL(4,2),
  ALTER COLUMN "linearProjectId" DROP NOT NULL;

ALTER TABLE "tasks"
  ADD COLUMN "source" "RecordSource" NOT NULL DEFAULT 'LINEAR',
  ADD COLUMN "externalRef" TEXT,
  ALTER COLUMN "linearIssueId" DROP NOT NULL,
  ALTER COLUMN "linearIdentifier" DROP NOT NULL;

CREATE UNIQUE INDEX "projects_userId_externalRef_key" ON "projects"("userId", "externalRef");
CREATE UNIQUE INDEX "tasks_userId_externalRef_key" ON "tasks"("userId", "externalRef");

ALTER TABLE "projects" ADD CONSTRAINT "projects_linear_source_check"
  CHECK ("source" <> 'LINEAR' OR "linearProjectId" IS NOT NULL);
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_linear_source_check"
  CHECK ("source" <> 'LINEAR' OR ("linearIssueId" IS NOT NULL AND "linearIdentifier" IS NOT NULL));
ALTER TABLE "projects" ADD CONSTRAINT "projects_hours_per_day_check"
  CHECK ("hoursPerDay" IS NULL OR ("hoursPerDay" > 0 AND "hoursPerDay" <= 24));
-- A billing-mode override always carries its own price, so a project can
-- never bill 0 or borrow a rate in other units.
ALTER TABLE "projects" ADD CONSTRAINT "projects_billing_override_check"
  CHECK (
    "billingMode" IS NULL
    OR ("billingMode" = 'FIXED' AND "fixedPrice" IS NOT NULL)
    OR ("billingMode" <> 'FIXED' AND "rate" IS NOT NULL)
  );

-- Identifiers of tasks created outside Linear (<KEY>-R<n>) are unique per
-- project, which makes their generation race-safe.
CREATE UNIQUE INDEX "tasks_projectId_local_identifier_key"
  ON "tasks"("projectId", "linearIdentifier")
  WHERE "source" <> 'LINEAR';

-- Logged time keeps exact days: hours with two decimals divided by 8 need
-- five decimals. Widening only, no existing value changes.
ALTER TABLE "tasks" ALTER COLUMN "actualDays" TYPE DECIMAL(9,5);

CREATE TABLE "time_entries" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "hours" DECIMAL(6,2) NOT NULL,
    "note" TEXT,
    "date" DATE NOT NULL,
    "externalRef" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "time_entries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "time_entries_hours_check" CHECK ("hours" > 0)
);

CREATE INDEX "time_entries_taskId_date_idx" ON "time_entries"("taskId", "date");
CREATE INDEX "time_entries_userId_date_idx" ON "time_entries"("userId", "date");
CREATE UNIQUE INDEX "time_entries_userId_externalRef_key" ON "time_entries"("userId", "externalRef");

ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
