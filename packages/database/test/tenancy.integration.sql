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

ROLLBACK;
