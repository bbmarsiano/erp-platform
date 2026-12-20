-- Drop the 1:1 unique on productId so a product can have multiple BOM versions.
DROP INDEX IF EXISTS "BillOfMaterials_productId_key";

-- One active recipe per product. Partial unique index; Prisma cannot express this in schema.prisma.
CREATE UNIQUE INDEX IF NOT EXISTS
  "BillOfMaterials_tenantId_productId_active_key"
  ON "BillOfMaterials"("tenantId","productId")
  WHERE "isActive" = true;

-- Version strings are unique per tenant + product.
CREATE UNIQUE INDEX IF NOT EXISTS
  "BillOfMaterials_tenantId_productId_version_key"
  ON "BillOfMaterials"("tenantId","productId","version");

CREATE INDEX IF NOT EXISTS "BillOfMaterials_tenantId_idx"
  ON "BillOfMaterials"("tenantId");

CREATE INDEX IF NOT EXISTS "BillOfMaterials_tenantId_productId_idx"
  ON "BillOfMaterials"("tenantId","productId");
