CREATE TABLE "workflow_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "workflow_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "source_draft_revision" INTEGER NOT NULL,
    "graph" JSONB NOT NULL,
    "published_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workflow_versions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "workflow_versions_number_positive" CHECK ("number" > 0),
    CONSTRAINT "workflow_versions_source_revision_positive" CHECK ("source_draft_revision" > 0),
    CONSTRAINT "workflow_versions_graph_shape" CHECK (
        jsonb_typeof("graph") = 'object'
        AND jsonb_typeof("graph" -> 'nodes') IS NOT DISTINCT FROM 'array'
        AND jsonb_typeof("graph" -> 'edges') IS NOT DISTINCT FROM 'array'
    ),
    CONSTRAINT "workflow_versions_workflow_fkey"
        FOREIGN KEY ("organization_id", "workspace_id", "workflow_id")
        REFERENCES "workflows"("organization_id", "workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX "workflow_versions_scope_number_key"
    ON "workflow_versions" ("organization_id", "workspace_id", "workflow_id", "number");

CREATE FUNCTION reject_workflow_version_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Published workflow versions are immutable';
END;
$$;

CREATE TRIGGER workflow_versions_immutable
    BEFORE UPDATE OR DELETE OR TRUNCATE ON "workflow_versions"
    FOR EACH STATEMENT EXECUTE FUNCTION reject_workflow_version_mutation();
