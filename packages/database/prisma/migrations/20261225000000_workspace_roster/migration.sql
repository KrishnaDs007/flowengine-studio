-- CreateIndex
CREATE INDEX "workspace_memberships_organization_id_workspace_id_created__idx" ON "workspace_memberships"("organization_id", "workspace_id", "created_at" DESC, "user_id" DESC);
