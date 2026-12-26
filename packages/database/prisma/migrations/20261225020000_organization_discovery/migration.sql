-- DropIndex
DROP INDEX "organization_memberships_user_id_idx";

-- CreateIndex
CREATE INDEX "organization_memberships_user_created_org_idx" ON "organization_memberships"("user_id", "created_at" DESC, "organization_id" DESC);
