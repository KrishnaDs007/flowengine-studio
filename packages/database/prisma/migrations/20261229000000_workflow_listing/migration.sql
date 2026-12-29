CREATE INDEX "workflows_scope_created_id_idx"
    ON "workflows" ("organization_id", "workspace_id", "created_at" DESC, "id" DESC);
