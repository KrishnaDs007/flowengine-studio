ALTER TABLE "workflow_draft_test_dispatches"
    ADD COLUMN "recovery_checked_at" TIMESTAMPTZ(3),
    ADD CONSTRAINT "workflow_draft_test_dispatches_recovery_shape" CHECK (
        "recovery_checked_at" IS NULL OR "dispatched_at" IS NOT NULL
    );

CREATE INDEX "workflow_draft_test_dispatches_recovery_idx"
    ON "workflow_draft_test_dispatches" ((COALESCE("recovery_checked_at", "dispatched_at")), "run_id")
    WHERE "dispatched_at" IS NOT NULL;
