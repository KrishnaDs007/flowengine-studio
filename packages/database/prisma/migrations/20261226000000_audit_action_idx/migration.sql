-- CreateIndex
CREATE INDEX "audit_events_scope_action_created_id_idx" ON "audit_events"("organization_id", "workspace_id", "action", "created_at" DESC, "id" DESC);
