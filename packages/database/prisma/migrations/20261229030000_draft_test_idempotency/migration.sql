ALTER TABLE "workflow_draft_test_runs" ADD COLUMN "idempotency_key" VARCHAR(128);

CREATE UNIQUE INDEX "workflow_draft_test_runs_idempotency_key"
    ON "workflow_draft_test_runs" ("organization_id", "workspace_id", "workflow_id", "requested_by_id", "idempotency_key");
