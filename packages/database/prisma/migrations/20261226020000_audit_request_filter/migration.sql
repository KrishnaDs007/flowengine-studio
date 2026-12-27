CREATE INDEX "audit_events_scope_request_created_id_idx"
    ON "audit_events" ("organization_id", "workspace_id", "request_id", "created_at" DESC, "id" DESC);
