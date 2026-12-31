BEGIN;

CREATE TABLE "workflow_draft_test_dispatches" (
    "run_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "dispatched_at" TIMESTAMPTZ(3),

    CONSTRAINT "workflow_draft_test_dispatches_pkey" PRIMARY KEY ("run_id"),
    CONSTRAINT "workflow_draft_test_dispatches_run_fkey"
        FOREIGN KEY ("run_id") REFERENCES "workflow_draft_test_runs"("id")
        ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT "workflow_draft_test_dispatches_time_order"
        CHECK ("dispatched_at" IS NULL OR "dispatched_at" >= "created_at")
);

CREATE INDEX "workflow_draft_test_dispatches_pending_idx"
    ON "workflow_draft_test_dispatches" ("dispatched_at", "created_at", "run_id");

CREATE FUNCTION record_draft_test_dispatch() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO workflow_draft_test_dispatches (run_id, created_at)
    VALUES (NEW.id, NEW.admitted_at);
    RETURN NEW;
END;
$$;

CREATE TRIGGER workflow_draft_test_runs_record_dispatch
    AFTER INSERT ON "workflow_draft_test_runs"
    FOR EACH ROW EXECUTE FUNCTION record_draft_test_dispatch();

INSERT INTO workflow_draft_test_dispatches (run_id, created_at)
SELECT id, admitted_at FROM workflow_draft_test_runs WHERE status = 'admitted';

COMMIT;
