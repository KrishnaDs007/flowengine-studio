ALTER TABLE "audit_events"
    ADD COLUMN "previous_role" "workspace_role",
    ADD COLUMN "new_role" "workspace_role",
    ADD CONSTRAINT "audit_events_role_transition_check" CHECK (
        (
            "action" = 'membership.role_changed'
            AND "previous_role" IS NOT NULL
            AND "new_role" IS NOT NULL
            AND "previous_role" <> "new_role"
        ) OR (
            "action" <> 'membership.role_changed'
            AND "previous_role" IS NULL
            AND "new_role" IS NULL
        )
    ) NOT VALID;
