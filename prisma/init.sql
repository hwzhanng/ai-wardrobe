-- CreateTable
CREATE TABLE IF NOT EXISTS "Garment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "category" TEXT,
    "subCategory" TEXT,
    "majorCategory" TEXT,
    "colorFamily" TEXT,
    "styleLabel" TEXT,
    "isBasic" BOOLEAN NOT NULL DEFAULT false,
    "basicCode" TEXT,
    "colorPrimary" TEXT,
    "colorPaletteJson" JSONB,
    "pattern" TEXT,
    "material" TEXT,
    "thicknessLevel" INTEGER,
    "seasonTagsJson" JSONB,
    "styleTagsJson" JSONB,
    "warmthScore" INTEGER,
    "formality" INTEGER,
    "sourceType" TEXT NOT NULL,
    "preference" TEXT NOT NULL DEFAULT 'neutral',
    "processingStage" TEXT NOT NULL DEFAULT 'idle',
    "processingProgress" INTEGER NOT NULL DEFAULT 0,
    "failureReason" TEXT,
    "originalImagePath" TEXT NOT NULL,
    "normalizedImagePath" TEXT,
    "analysisText" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Outfit" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "garmentIdsJson" JSONB NOT NULL,
    "logicText" TEXT,
    "seasonFitScore" INTEGER,
    "colorHarmonyScore" INTEGER,
    "wearabilityScore" INTEGER,
    "practicalityScore" INTEGER,
    "overallScore" INTEGER,
    "renderedImagePath" TEXT,
    "evaluationText" TEXT,
    "wearableReasonsJson" JSONB,
    "weakReasonsJson" JSONB,
    "missingItemsJson" JSONB,
    "replaceHintsJson" JSONB,
    "isFavorite" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "InspirationLook" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "imagePath" TEXT NOT NULL,
    "colorAnalysisJson" JSONB,
    "styleAnalysisText" TEXT,
    "matchedGarmentIdsJson" JSONB,
    "mimicOutfitId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "WardrobeAnalysisCache" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "seasonMode" TEXT NOT NULL,
    "wardrobeHash" TEXT NOT NULL,
    "resultJson" JSONB NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "WardrobeAnalysisCache_seasonMode_wardrobeHash_key"
ON "WardrobeAnalysisCache"("seasonMode", "wardrobeHash");

-- CreateTable
CREATE TABLE IF NOT EXISTS "Job" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "type" TEXT NOT NULL,
    "inputJson" JSONB,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "resultJson" JSONB,
    "errorText" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

