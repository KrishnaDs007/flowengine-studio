CREATE TYPE "workflow_draft_test_status" AS ENUM ('admitted', 'running', 'succeeded', 'failed');

ALTER TABLE "workflow_draft_test_runs"
    ADD COLUMN "status" "workflow_draft_test_status" NOT NULL DEFAULT 'admitted',
    ADD COLUMN "started_at" TIMESTAMPTZ(3),
    ADD COLUMN "finished_at" TIMESTAMPTZ(3),
    ADD COLUMN "failure_code" VARCHAR(64),
    ADD CONSTRAINT "workflow_draft_test_runs_lifecycle_shape" CHECK (
        CASE "status"
            WHEN 'admitted' THEN "started_at" IS NULL AND "finished_at" IS NULL AND "failure_code" IS NULL
            WHEN 'running' THEN "started_at" IS NOT NULL AND "finished_at" IS NULL AND "failure_code" IS NULL
            WHEN 'succeeded' THEN "started_at" IS NOT NULL AND "finished_at" IS NOT NULL AND "failure_code" IS NULL
            WHEN 'failed' THEN "started_at" IS NOT NULL AND "finished_at" IS NOT NULL
                AND "failure_code" IS NOT NULL AND "failure_code" COLLATE "C" ~ '^[A-Z][A-Z0-9_]{0,63}$'
        END
        AND ("started_at" IS NULL OR "started_at" >= "admitted_at")
        AND ("finished_at" IS NULL OR "finished_at" >= "started_at")
    );

CREATE FUNCTION enforce_draft_test_run_lifecycle() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status = 'admitted' THEN
            RETURN NEW;
        END IF;
    ELSIF (OLD.status = 'admitted' AND NEW.status = 'running')
        OR (OLD.status = 'running' AND NEW.status IN ('succeeded', 'failed')
            AND NEW.started_at IS NOT DISTINCT FROM OLD.started_at) THEN
        RETURN NEW;
    END IF;

    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Invalid draft-test run state transition';
END;
$$;

CREATE TRIGGER workflow_draft_test_runs_lifecycle
    BEFORE INSERT OR UPDATE OF status, started_at, finished_at, failure_code
    ON "workflow_draft_test_runs"
    FOR EACH ROW EXECUTE FUNCTION enforce_draft_test_run_lifecycle();
