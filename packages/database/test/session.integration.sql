BEGIN;

DO $$
DECLARE
    account_id uuid;
    session_id uuid;
    expiry timestamptz(3) := now() + interval '1 hour';
BEGIN
    INSERT INTO users DEFAULT VALUES RETURNING id INTO account_id;

    INSERT INTO sessions (user_id, token_hash, expires_at)
    VALUES (account_id, 'fixture-token-hash', expiry)
    RETURNING id INTO session_id;

    BEGIN
        INSERT INTO sessions (user_id, token_hash, expires_at)
        VALUES (account_id, 'fixture-token-hash', expiry);
        RAISE EXCEPTION 'Expected duplicate session token hash to be rejected';
    EXCEPTION
        WHEN unique_violation THEN NULL;
    END;

    BEGIN
        INSERT INTO sessions (user_id, token_hash, expires_at)
        VALUES (gen_random_uuid(), 'orphan-token-hash', expiry);
        RAISE EXCEPTION 'Expected session without a user to be rejected';
    EXCEPTION
        WHEN foreign_key_violation THEN NULL;
    END;

    BEGIN
        DELETE FROM users WHERE id = account_id;
        RAISE EXCEPTION 'Expected deletion of a user with a session to be rejected';
    EXCEPTION
        WHEN restrict_violation OR foreign_key_violation THEN NULL;
    END;

    UPDATE sessions SET revoked_at = now()
    WHERE id = session_id AND revoked_at IS NULL AND expires_at = expiry;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Expected the new session to have the supplied expiry and no revocation timestamp';
    END IF;
END;
$$;

ROLLBACK;
