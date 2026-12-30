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
    version_id uuid;
    snapshot_id uuid;
    requester_id uuid;
    draft_run_id uuid;
    wrong_scope record;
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

    INSERT INTO workflow_versions (organization_id, workspace_id, workflow_id, number, source_draft_revision, graph)
    SELECT organization_id, workspace_id, workflow_id, 1, revision, graph FROM workflow_drafts
    WHERE organization_id = first_org AND workspace_id = first_workspace AND workflow_id = workflow
    RETURNING id INTO STRICT version_id;

    FOR wrong_scope IN SELECT * FROM (VALUES
        (first_org, sibling_workspace), (second_org, other_workspace)
    ) AS scopes(org_id, ws_id)
    LOOP
        BEGIN
            INSERT INTO workflow_versions (organization_id, workspace_id, workflow_id, number, source_draft_revision, graph)
            VALUES (wrong_scope.org_id, wrong_scope.ws_id, workflow, 2, 1, draft.graph);
            RAISE EXCEPTION 'Expected a version in another scope to be rejected';
        EXCEPTION
            WHEN foreign_key_violation THEN NULL;
        END;
    END LOOP;

    BEGIN
        INSERT INTO workflow_versions (organization_id, workspace_id, workflow_id, number, source_draft_revision, graph)
        VALUES (first_org, first_workspace, workflow, 1, 1, draft.graph);
        RAISE EXCEPTION 'Expected a duplicate version number to be rejected';
    EXCEPTION
        WHEN unique_violation THEN NULL;
    END;

    BEGIN
        INSERT INTO workflow_versions (organization_id, workspace_id, workflow_id, number, source_draft_revision, graph)
        VALUES (first_org, first_workspace, workflow, 2, 1, '{}');
        RAISE EXCEPTION 'Expected a graph without node and edge arrays to be rejected';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    UPDATE workflow_drafts SET revision = 2, graph = '{"nodes":[{"id":"next"}],"edges":[]}'
    WHERE organization_id = first_org AND workspace_id = first_workspace AND workflow_id = workflow;
    IF NOT EXISTS (
        SELECT 1 FROM workflow_versions WHERE id = version_id AND source_draft_revision = 1 AND graph = draft.graph
    ) THEN
        RAISE EXCEPTION 'Expected subsequent draft edits to preserve the published snapshot';
    END IF;

    BEGIN
        UPDATE workflow_versions SET number = 2 WHERE id = version_id;
        RAISE EXCEPTION 'Expected a published version update to be rejected';
    EXCEPTION
        WHEN SQLSTATE '55000' THEN NULL;
    END;

    BEGIN
        DELETE FROM workflow_versions WHERE id = version_id;
        RAISE EXCEPTION 'Expected a published version deletion to be rejected';
    EXCEPTION
        WHEN SQLSTATE '55000' THEN NULL;
    END;

    BEGIN
        TRUNCATE workflow_versions;
        RAISE EXCEPTION 'Expected published version truncation to be rejected';
    EXCEPTION
        WHEN SQLSTATE '55000' THEN NULL;
    END;

    INSERT INTO workflow_draft_snapshots (organization_id, workspace_id, workflow_id, source_draft_revision, graph)
    SELECT organization_id, workspace_id, workflow_id, revision, graph FROM workflow_drafts
    WHERE organization_id = first_org AND workspace_id = first_workspace AND workflow_id = workflow
    RETURNING id INTO STRICT snapshot_id;

    INSERT INTO users DEFAULT VALUES RETURNING id INTO requester_id;
    INSERT INTO workflow_draft_test_runs (organization_id, workspace_id, workflow_id, snapshot_id, requested_by_id)
    VALUES (first_org, first_workspace, workflow, snapshot_id, requester_id)
    RETURNING id INTO draft_run_id;

    IF NOT EXISTS (
        SELECT 1 FROM workflow_draft_test_dispatches AS dispatch
        JOIN workflow_draft_test_runs AS run ON run.id = dispatch.run_id
        WHERE dispatch.run_id = draft_run_id AND dispatch.created_at = run.admitted_at
          AND dispatch.dispatched_at IS NULL
    ) THEN
        RAISE EXCEPTION 'Expected draft-test admission to record a pending dispatch';
    END IF;

    BEGIN
        UPDATE workflow_draft_test_runs
        SET status = 'succeeded', started_at = CURRENT_TIMESTAMP, finished_at = CURRENT_TIMESTAMP
        WHERE id = draft_run_id;
        RAISE EXCEPTION 'Expected a run to reject skipping the running state';
    EXCEPTION
        WHEN SQLSTATE '55000' THEN NULL;
    END;

    BEGIN
        INSERT INTO workflow_draft_test_runs (organization_id, workspace_id, workflow_id, snapshot_id, requested_by_id)
        VALUES (first_org, sibling_workspace, workflow, snapshot_id, requester_id);
        RAISE EXCEPTION 'Expected a run using another workspace snapshot to be rejected';
    EXCEPTION
        WHEN foreign_key_violation THEN NULL;
    END;

    BEGIN
        DELETE FROM workflow_draft_snapshots WHERE id = snapshot_id;
        RAISE EXCEPTION 'Expected a snapshot referenced by a run to be protected';
    EXCEPTION
        WHEN restrict_violation OR foreign_key_violation THEN NULL;
    END;

    FOR wrong_scope IN SELECT * FROM (VALUES
        (first_org, sibling_workspace), (second_org, other_workspace)
    ) AS scopes(org_id, ws_id)
    LOOP
        BEGIN
            INSERT INTO workflow_draft_snapshots (organization_id, workspace_id, workflow_id, source_draft_revision, graph)
            VALUES (wrong_scope.org_id, wrong_scope.ws_id, workflow, 2, draft.graph);
            RAISE EXCEPTION 'Expected a draft snapshot in another scope to be rejected';
        EXCEPTION
            WHEN foreign_key_violation THEN NULL;
        END;
    END LOOP;

    UPDATE workflow_drafts SET revision = 3, graph = '{"nodes":[],"edges":[]}'
    WHERE organization_id = first_org AND workspace_id = first_workspace AND workflow_id = workflow;
    IF NOT EXISTS (
        SELECT 1 FROM workflow_draft_snapshots
        WHERE id = snapshot_id AND source_draft_revision = 2
          AND graph = '{"nodes":[{"id":"next"}],"edges":[]}'::jsonb
    ) THEN
        RAISE EXCEPTION 'Expected the draft snapshot to retain its original revision and graph';
    END IF;

    BEGIN
        UPDATE workflow_draft_snapshots SET source_draft_revision = 3 WHERE id = snapshot_id;
        RAISE EXCEPTION 'Expected a draft snapshot update to be rejected';
    EXCEPTION
        WHEN SQLSTATE '55000' THEN NULL;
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
