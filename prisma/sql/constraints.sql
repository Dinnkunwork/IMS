-- ==============================================================================
-- IMS Post-Migration PostgreSQL Constraints & Search Indexes (Idempotent)
-- Dijalankan otomatis oleh prisma/seed.ts atau psql setelah migrasi schema.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Partial unique indexes untuk soft delete
CREATE UNIQUE INDEX IF NOT EXISTS "Asset_assetTag_active_key"
  ON "Asset"("assetTag") WHERE "deletedAt" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "Asset_serialNumber_active_key"
  ON "Asset"("serialNumber") WHERE "serialNumber" IS NOT NULL AND "deletedAt" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "Application_code_active_key"
  ON "Application"("code") WHERE "deletedAt" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "Runbook_slug_active_key"
  ON "Runbook"("slug") WHERE "deletedAt" IS NULL;

-- CHECK constraints untuk integritas relasi lintas modul
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_apphost_single_target') THEN
    ALTER TABLE "ApplicationHost"
      ADD CONSTRAINT "chk_apphost_single_target"
      CHECK (num_nonnulls("assetId", "vmId") = 1);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_credlink_single_target') THEN
    ALTER TABLE "CredentialLink"
      ADD CONSTRAINT "chk_credlink_single_target"
      CHECK (num_nonnulls("assetId", "vmId", "applicationId") = 1);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_runbooklink_single_target') THEN
    ALTER TABLE "RunbookLink"
      ADD CONSTRAINT "chk_runbooklink_single_target"
      CHECK (num_nonnulls("assetId", "vmId", "applicationId") = 1);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_ipalloc_at_most_one_owner') THEN
    ALTER TABLE "IpAllocation"
      ADD CONSTRAINT "chk_ipalloc_at_most_one_owner"
      CHECK (num_nonnulls("assetId", "vmId") <= 1);
  END IF;
END $$;

-- GIN Trigram Indexes untuk Global Search (Ctrl+K)
CREATE INDEX IF NOT EXISTS "idx_asset_search_trgm"
  ON "Asset" USING gin (("name" || ' ' || coalesce("hostname",'') || ' ' || "assetTag" || ' ' || coalesce("serialNumber",'')) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "idx_vm_search_trgm"
  ON "VirtualMachine" USING gin (("name" || ' ' || coalesce("hostname",'')) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "idx_app_search_trgm"
  ON "Application" USING gin (("name" || ' ' || "code") gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "idx_runbook_search_trgm"
  ON "Runbook" USING gin ("title" gin_trgm_ops);
