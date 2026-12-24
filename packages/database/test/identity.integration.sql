BEGIN;

DO $$
DECLARE
    account_id uuid;
BEGIN
    INSERT INTO users DEFAULT VALUES RETURNING id INTO account_id;

    INSERT INTO identities (user_id, issuer, subject)
    VALUES
        (account_id, 'https://issuer-one.example', 'sample-subject'),
        (account_id, 'https://issuer-two.example', 'sample-subject');

    BEGIN
        INSERT INTO identities (user_id, issuer, subject)
        VALUES (account_id, 'https://issuer-one.example', 'sample-subject');
        RAISE EXCEPTION 'Expected duplicate issuer and subject to be rejected';
    EXCEPTION
        WHEN unique_violation THEN NULL;
    END;

    BEGIN
        INSERT INTO identities (user_id, issuer, subject)
        VALUES (gen_random_uuid(), 'https://issuer-one.example', 'orphan');
        RAISE EXCEPTION 'Expected identity without a user to be rejected';
    EXCEPTION
        WHEN foreign_key_violation THEN NULL;
    END;

    BEGIN
        DELETE FROM users WHERE id = account_id;
        RAISE EXCEPTION 'Expected deletion of a linked user to be rejected';
    EXCEPTION
        WHEN restrict_violation OR foreign_key_violation THEN NULL;
    END;
END;
$$;

ROLLBACK;
