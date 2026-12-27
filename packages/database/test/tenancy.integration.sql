BEGIN;

DO $$
DECLARE
    first_org uuid;
    second_org uuid;
BEGIN
    INSERT INTO organizations (name) VALUES ('First organization') RETURNING id INTO first_org;
    INSERT INTO organizations (name) VALUES ('Second organization') RETURNING id INTO second_org;

    INSERT INTO workspaces (organization_id, name)
    VALUES (first_org, 'Operations'), (second_org, 'Operations');

    BEGIN
        INSERT INTO workspaces (organization_id, name) VALUES (gen_random_uuid(), 'Orphan');
        RAISE EXCEPTION 'Expected workspace without an organization to be rejected';
    EXCEPTION
        WHEN foreign_key_violation THEN NULL;
    END;

    BEGIN
        DELETE FROM organizations WHERE id = first_org;
        RAISE EXCEPTION 'Expected deletion of an organization with a workspace to be rejected';
    EXCEPTION
        WHEN restrict_violation OR foreign_key_violation THEN NULL;
    END;
END;
$$;

DO $$
DECLARE
    first_org uuid;
    second_org uuid;
    first_workspace uuid;
    sibling_workspace uuid;
    other_workspace uuid;
    workflow uuid;
    draft record;
BEGIN
    INSERT INTO organizations (name) VALUES ('Draft tenant') RETURNING id INTO first_org;
    INSERT INTO organizations (name) VALUES ('Other draft tenant') RETURNING id INTO second_org;
    INSERT INTO workspaces (organization_id, name) VALUES (first_org, 'Draft workspace') RETURNING id INTO first_workspace;
    INSERT INTO workspaces (organization_id, name) VALUES (first_org, 'Sibling workspace') RETURNING id INTO sibling_workspace;
    INSERT INTO workspaces (organization_id, name) VALUES (second_org, 'Other workspace') RETURNING id INTO other_workspace;

    BEGIN
        INSERT INTO workflows (organization_id, workspace_id, name) VALUES (first_org, other_workspace, 'Mismatched tenant');
        RAISE EXCEPTION 'Expected a workflow with a mismatched tenant to be rejected';
    EXCEPTION
        WHEN foreign_key_violation THEN NULL;
    END;

    INSERT INTO workflows (organization_id, workspace_id, name)
    VALUES (first_org, first_workspace, 'Daily report') RETURNING id INTO workflow;
    INSERT INTO workflow_drafts (organization_id, workspace_id, workflow_id)
    VALUES (first_org, first_workspace, workflow) RETURNING revision, graph INTO draft;
    IF draft.revision IS DISTINCT FROM 1 OR draft.graph IS DISTINCT FROM '{"nodes":[],"edges":[]}'::jsonb THEN
        RAISE EXCEPTION 'Expected an empty revision-one draft';
    END IF;

    BEGIN
        INSERT INTO workflow_drafts (organization_id, workspace_id, workflow_id)
        VALUES (first_org, sibling_workspace, workflow);
        RAISE EXCEPTION 'Expected a draft in a sibling workspace to be rejected';
    EXCEPTION
        WHEN foreign_key_violation THEN NULL;
    END;

    BEGIN
        INSERT INTO workflow_drafts (organization_id, workspace_id, workflow_id)
        VALUES (second_org, other_workspace, workflow);
        RAISE EXCEPTION 'Expected a draft in another organization to be rejected';
    EXCEPTION
        WHEN foreign_key_violation THEN NULL;
    END;

    BEGIN
        INSERT INTO workflow_drafts (organization_id, workspace_id, workflow_id)
        VALUES (first_org, first_workspace, workflow);
        RAISE EXCEPTION 'Expected a second draft for the same workflow to be rejected';
    EXCEPTION
        WHEN unique_violation THEN NULL;
    END;

    BEGIN
        UPDATE workflow_drafts SET revision = 0
        WHERE organization_id = first_org AND workspace_id = first_workspace AND workflow_id = workflow;
        RAISE EXCEPTION 'Expected a nonpositive revision to be rejected';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    BEGIN
        UPDATE workflow_drafts SET graph = '[]'
        WHERE organization_id = first_org AND workspace_id = first_workspace AND workflow_id = workflow;
        RAISE EXCEPTION 'Expected a non-object graph to be rejected';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;
END;
$$;

ROLLBACK;
