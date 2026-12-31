ALTER TABLE "workflow_draft_test_dispatches"
    ADD COLUMN "lease_token" UUID,
    ADD COLUMN "lease_until" TIMESTAMPTZ(3),
    ADD CONSTRAINT "workflow_draft_test_dispatches_lease_shape" CHECK (
        ("lease_token" IS NULL) = ("lease_until" IS NULL)
        AND ("dispatched_at" IS NULL OR "lease_token" IS NULL)
    );
