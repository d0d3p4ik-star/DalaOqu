-- The audit log stays append-only. The one permitted change is the automatic
-- ON DELETE SET NULL of "actorId" when a user account is deleted (e.g. together
-- with its school); every other column must stay identical (actorLabel keeps the name).
CREATE OR REPLACE FUNCTION dalaoqu_audit_append_only() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND OLD."actorId" IS NOT NULL
     AND NEW."actorId" IS NULL
     AND (to_jsonb(NEW) - 'actorId') = (to_jsonb(OLD) - 'actorId') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'AdminAuditLog is append-only';
END;
$$ LANGUAGE plpgsql;
