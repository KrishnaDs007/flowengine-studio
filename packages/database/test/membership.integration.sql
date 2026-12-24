BEGIN;

DO $$
DECLARE
    actor_id uuid;
    first_org uuid;
    second_org uuid;
    target_workspace uuid;
BEGIN
    INSERT INTO users DEFAULT VALUES RETURNING id INTO actor_id;
    INSERT INTO organizations (name) VALUES ('First organization') RETURNING id INTO first_org;
    INSERT INTO organizations (name) VALUES ('Second organization') RETURNING id INTO second_org;
    INSERT INTO workspaces (organization_id, name) VALUES (first_org, 'Operations')
    RETURNING id INTO target_workspace;
    INSERT INTO organization_memberships (organization_id, user_id) VALUES (second_org, actor_id);

    BEGIN
        INSERT INTO workspace_memberships (organization_id, workspace_id, user_id, role)
        VALUES (second_org, target_workspace, actor_id, 'admin');
        RAISE EXCEPTION 'Expected a workspace grant across organizations to be rejected';
    EXCEPTION
        WHEN foreign_key_violation THEN NULL;
    END;

    BEGIN
        INSERT INTO workspace_memberships (organization_id, workspace_id, user_id, role)
        VALUES (first_org, target_workspace, actor_id, 'operator');
        RAISE EXCEPTION 'Expected a workspace grant without organization membership to be rejected';
    EXCEPTION
        WHEN foreign_key_violation THEN NULL;
    END;

    INSERT INTO organization_memberships (organization_id, user_id) VALUES (first_org, actor_id);
    INSERT INTO workspace_memberships (organization_id, workspace_id, user_id, role)
    VALUES (first_org, target_workspace, actor_id, 'editor');

    BEGIN
        INSERT INTO workspace_memberships (organization_id, workspace_id, user_id, role)
        VALUES (first_org, target_workspace, actor_id, 'operator');
        RAISE EXCEPTION 'Expected a duplicate workspace membership to be rejected';
    EXCEPTION
        WHEN unique_violation THEN NULL;
    END;

    BEGIN
        UPDATE workspace_memberships SET role = 'unknown'
        WHERE organization_id = first_org AND workspace_id = target_workspace AND user_id = actor_id;
        RAISE EXCEPTION 'Expected an invalid workspace role to be rejected';
    EXCEPTION
        WHEN invalid_text_representation THEN NULL;
    END;

    DELETE FROM organization_memberships WHERE organization_id = first_org AND user_id = actor_id;
    IF EXISTS (
        SELECT 1 FROM workspace_memberships
        WHERE organization_id = first_org AND workspace_id = target_workspace AND user_id = actor_id
    ) THEN
        RAISE EXCEPTION 'Expected organization membership removal to revoke workspace access';
    END IF;
END;
$$;

ROLLBACK;
