-- Los avisos que solo venían de fuentes de usuarios no deben volverse públicos.
DELETE FROM "Property" p WHERE NOT EXISTS (
  SELECT 1 FROM "PropertySource" ps JOIN "Source" s ON s."id" = ps."sourceId"
  WHERE ps."propertyId" = p."id" AND s."isDefault"
);
DELETE FROM "Source" WHERE NOT "isDefault";

-- DropTable
DROP TABLE "UserSource";
DROP TABLE "PropertySource";

-- AlterTable
ALTER TABLE "Source" DROP COLUMN "isDefault";
