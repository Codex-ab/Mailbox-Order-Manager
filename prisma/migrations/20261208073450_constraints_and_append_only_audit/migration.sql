-- Enforce Order mailboxCount bounds (1..50) at the database level
ALTER TABLE "Order"
  ADD CONSTRAINT "Order_mailboxCount_check"
  CHECK ("mailboxCount" BETWEEN 1 AND 50);

-- Enforce append-only semantics on AuditLog (reject UPDATE and DELETE at the DB level;
-- TRUNCATE in test resets bypasses row triggers).
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'AuditLog is append-only; UPDATE and DELETE are not permitted';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_log_append_only
  BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_log_mutation();
