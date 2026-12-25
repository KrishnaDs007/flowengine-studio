-- CreateIndex
CREATE INDEX "workspace_memberships_user_created_workspace_idx" ON "workspace_memberships"("user_id", "created_at" DESC, "workspace_id" DESC);
