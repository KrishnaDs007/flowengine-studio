BEGIN;

DO $$
DECLARE
    actor_id uuid;
    first_org uuid;
    second_org uuid;
    target_workspace uuid;
    event_id uuid;
BEGIN
    INSERT INTO users DEFAULT VALUES RETURNING id INTO actor_id;
    INSERT INTO organizations (name) VALUES ('Audit owner') RETURNING id INTO first_org;
    INSERT INTO organizations (name) VALUES ('Separate tenant') RETURNING id INTO second_org;
    INSERT INTO workspaces (organization_id, name) VALUES (first_org, 'Operations')
    RETURNING id INTO target_workspace;
    INSERT INTO organization_memberships (organization_id, user_id) VALUES (first_org, actor_id);

    INSERT INTO audit_events (organization_id, workspace_id, actor_user_id, action, target_type, target_id, request_id)
    VALUES (first_org, target_workspace, actor_id, 'credential.rotated', 'credential', gen_random_uuid(), gen_random_uuid())
    RETURNING id INTO event_id;

    BEGIN
        INSERT INTO audit_events (organization_id, workspace_id, actor_user_id, action, target_type, target_id, request_id)
        VALUES (second_org, target_workspace, actor_id, 'credential.rotated', 'credential', gen_random_uuid(), gen_random_uuid());
        RAISE EXCEPTION 'Expected a mismatched organization and workspace to be rejected';
    EXCEPTION
        WHEN foreign_key_violation THEN NULL;
    END;

    BEGIN
        INSERT INTO audit_events (organization_id, workspace_id, actor_user_id, action, target_type, target_id, request_id)
        VALUES (first_org, target_workspace, gen_random_uuid(), 'credential.rotated', 'credential', gen_random_uuid(), gen_random_uuid());
        RAISE EXCEPTION 'Expected an unknown audit actor to be rejected';
    EXCEPTION
        WHEN foreign_key_violation THEN NULL;
    END;

    DELETE FROM organization_memberships WHERE organization_id = first_org AND user_id = actor_id;
    IF NOT EXISTS (SELECT 1 FROM audit_events WHERE id = event_id AND actor_user_id = actor_id) THEN
        RAISE EXCEPTION 'Expected audit history to survive membership removal';
    END IF;

    BEGIN
        DELETE FROM workspaces WHERE id = target_workspace;
        RAISE EXCEPTION 'Expected deletion of a workspace with audit history to be rejected';
    EXCEPTION
        WHEN restrict_violation OR foreign_key_violation THEN NULL;
    END;
END;
$$;

ROLLBACK;
