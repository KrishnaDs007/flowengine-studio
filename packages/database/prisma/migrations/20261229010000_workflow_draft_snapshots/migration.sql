CREATE TABLE "workflow_draft_snapshots" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "workflow_id" UUID NOT NULL,
    "source_draft_revision" INTEGER NOT NULL,
    "graph" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workflow_draft_snapshots_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "workflow_draft_snapshots_revision_positive" CHECK ("source_draft_revision" > 0),
    CONSTRAINT "workflow_draft_snapshots_graph_shape" CHECK (
        jsonb_typeof("graph") = 'object'
        AND jsonb_typeof("graph" -> 'nodes') IS NOT DISTINCT FROM 'array'
        AND jsonb_typeof("graph" -> 'edges') IS NOT DISTINCT FROM 'array'
    ),
    CONSTRAINT "workflow_draft_snapshots_workflow_fkey"
        FOREIGN KEY ("organization_id", "workspace_id", "workflow_id")
        REFERENCES "workflows"("organization_id", "workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX "workflow_draft_snapshots_scope_id_key"
    ON "workflow_draft_snapshots" ("organization_id", "workspace_id", "workflow_id", "id");

CREATE FUNCTION reject_workflow_draft_snapshot_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Workflow draft snapshots are immutable';
END;
$$;

CREATE TRIGGER workflow_draft_snapshots_immutable
    BEFORE UPDATE ON "workflow_draft_snapshots"
    FOR EACH STATEMENT EXECUTE FUNCTION reject_workflow_draft_snapshot_update();
