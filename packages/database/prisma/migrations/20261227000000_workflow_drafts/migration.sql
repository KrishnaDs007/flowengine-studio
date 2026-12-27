CREATE TABLE "workflows" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workflows_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "workflows_name_nonblank" CHECK ("name" ~ '[^[:space:]]'),
    CONSTRAINT "workflows_organization_id_workspace_id_fkey"
        FOREIGN KEY ("organization_id", "workspace_id")
        REFERENCES "workspaces"("organization_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX "workflows_scope_id_key" ON "workflows" ("organization_id", "workspace_id", "id");

CREATE TABLE "workflow_drafts" (
    "organization_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "workflow_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "graph" JSONB NOT NULL DEFAULT '{"nodes":[],"edges":[]}',
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workflow_drafts_pkey" PRIMARY KEY ("organization_id", "workspace_id", "workflow_id"),
    CONSTRAINT "workflow_drafts_revision_positive" CHECK ("revision" > 0),
    CONSTRAINT "workflow_drafts_graph_object" CHECK (jsonb_typeof("graph") = 'object'),
    CONSTRAINT "workflow_drafts_organization_id_workspace_id_workflow_id_fkey"
        FOREIGN KEY ("organization_id", "workspace_id", "workflow_id")
        REFERENCES "workflows"("organization_id", "workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
