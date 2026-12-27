CREATE INDEX "audit_events_scope_target_created_id_idx"
    ON "audit_events" ("organization_id", "workspace_id", "target_id", "created_at" DESC, "id" DESC);
