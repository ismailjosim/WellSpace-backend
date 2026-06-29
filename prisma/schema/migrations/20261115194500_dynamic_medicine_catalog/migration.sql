CREATE TYPE "MedicineCatalogType" AS ENUM (
    'CATEGORY',
    'GENERIC_NAME',
    'BRAND',
    'MANUFACTURER',
    'DOSAGE_FORM'
);

CREATE TABLE "medicine_catalog_options" (
    "id" TEXT NOT NULL,
    "type" "MedicineCatalogType" NOT NULL,
    "value" TEXT NOT NULL,
    "normalizedValue" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "medicine_catalog_options_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "medicine_catalog_options_type_normalizedValue_key" ON "medicine_catalog_options" ("type", "normalizedValue");

CREATE INDEX "medicine_catalog_options_type_value_idx" ON "medicine_catalog_options" ("type", "value");

WITH raw_values AS (
    SELECT 'CATEGORY'::"MedicineCatalogType" AS "type", "category" AS "rawValue" FROM "medicines"
    UNION ALL
    SELECT 'GENERIC_NAME'::"MedicineCatalogType", "genericName" FROM "medicines"
    UNION ALL
    SELECT 'BRAND'::"MedicineCatalogType", "brand" FROM "medicines"
    UNION ALL
    SELECT 'MANUFACTURER'::"MedicineCatalogType", "manufacturer" FROM "medicines"
    UNION ALL
    SELECT 'DOSAGE_FORM'::"MedicineCatalogType", "dosageForm" FROM "medicines"
),
normalized_values AS (
    SELECT
        "type",
        regexp_replace(btrim("rawValue"), '\s+', ' ', 'g') AS "value",
        lower(regexp_replace(btrim("rawValue"), '\s+', ' ', 'g')) AS "normalizedValue"
    FROM raw_values
    WHERE "rawValue" IS NOT NULL AND btrim("rawValue") <> ''
),
canonical_values AS (
    SELECT DISTINCT ON ("type", "normalizedValue")
        "type",
        "value",
        "normalizedValue"
    FROM normalized_values
    ORDER BY "type", "normalizedValue", "value"
)
INSERT INTO "medicine_catalog_options" (
    "id",
    "type",
    "value",
    "normalizedValue",
    "createdAt",
    "updatedAt"
)
SELECT
    gen_random_uuid()::text,
    "type",
    "value",
    "normalizedValue",
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM canonical_values;

UPDATE "medicines" AS medicine
SET "category" = option."value"
FROM "medicine_catalog_options" AS option
WHERE option."type" = 'CATEGORY'
  AND option."normalizedValue" = lower(regexp_replace(btrim(medicine."category"), '\s+', ' ', 'g'));

UPDATE "medicines" AS medicine
SET "genericName" = option."value"
FROM "medicine_catalog_options" AS option
WHERE option."type" = 'GENERIC_NAME'
  AND option."normalizedValue" = lower(regexp_replace(btrim(medicine."genericName"), '\s+', ' ', 'g'));

UPDATE "medicines" AS medicine
SET "brand" = option."value"
FROM "medicine_catalog_options" AS option
WHERE option."type" = 'BRAND'
  AND option."normalizedValue" = lower(regexp_replace(btrim(medicine."brand"), '\s+', ' ', 'g'));

UPDATE "medicines" AS medicine
SET "manufacturer" = option."value"
FROM "medicine_catalog_options" AS option
WHERE option."type" = 'MANUFACTURER'
  AND option."normalizedValue" = lower(regexp_replace(btrim(medicine."manufacturer"), '\s+', ' ', 'g'));

UPDATE "medicines" AS medicine
SET "dosageForm" = option."value"
FROM "medicine_catalog_options" AS option
WHERE option."type" = 'DOSAGE_FORM'
  AND option."normalizedValue" = lower(regexp_replace(btrim(medicine."dosageForm"), '\s+', ' ', 'g'));
