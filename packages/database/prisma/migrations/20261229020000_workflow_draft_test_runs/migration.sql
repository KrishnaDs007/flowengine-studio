CREATE TABLE "workflow_draft_test_runs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "workflow_id" UUID NOT NULL,
    "snapshot_id" UUID NOT NULL,
    "requested_by_id" UUID NOT NULL,
    "admitted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workflow_draft_test_runs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "workflow_draft_test_runs_snapshot_fkey"
        FOREIGN KEY ("organization_id", "workspace_id", "workflow_id", "snapshot_id")
        REFERENCES "workflow_draft_snapshots"("organization_id", "workspace_id", "workflow_id", "id")
        ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "workflow_draft_test_runs_requested_by_fkey"
        FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX "workflow_draft_test_runs_scope_snapshot_key"
    ON "workflow_draft_test_runs" ("organization_id", "workspace_id", "workflow_id", "snapshot_id");
CREATE INDEX "workflow_draft_test_runs_requested_by_idx"
    ON "workflow_draft_test_runs" ("requested_by_id");
