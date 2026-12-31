CREATE TABLE "workflow_draft_test_steps" (
    "run_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "node_id" TEXT NOT NULL,
    "node_type" TEXT NOT NULL,
    "contract_version" INTEGER NOT NULL,
    "completed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT clock_timestamp(),

    CONSTRAINT "workflow_draft_test_steps_pkey" PRIMARY KEY ("run_id", "position"),
    CONSTRAINT "workflow_draft_test_steps_run_fkey"
        FOREIGN KEY ("run_id") REFERENCES "workflow_draft_test_runs"("id")
        ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT "workflow_draft_test_steps_position_positive" CHECK ("position" > 0),
    CONSTRAINT "workflow_draft_test_steps_contract_positive" CHECK ("contract_version" > 0)
);
