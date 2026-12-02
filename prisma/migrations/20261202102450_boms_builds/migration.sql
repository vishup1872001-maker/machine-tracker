-- CreateEnum
CREATE TYPE "MaterialKind" AS ENUM ('BOUGHT', 'MADE');

-- CreateEnum
CREATE TYPE "BomStatus" AS ENUM ('DRAFT', 'CURRENT', 'OLD');

-- CreateEnum
CREATE TYPE "BuildStatus" AS ENUM ('OPEN', 'DONE', 'CANCELLED');

-- AlterEnum
ALTER TYPE "MovementType" ADD VALUE 'BUILT';

-- AlterTable
ALTER TABLE "materials" ADD COLUMN     "build_days" INTEGER,
ADD COLUMN     "kind" "MaterialKind" NOT NULL DEFAULT 'BOUGHT';

-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "build_job_id" TEXT;

-- CreateTable
CREATE TABLE "bom_versions" (
    "id" TEXT NOT NULL,
    "model_id" TEXT,
    "material_id" TEXT,
    "version_no" INTEGER NOT NULL,
    "status" "BomStatus" NOT NULL DEFAULT 'DRAFT',
    "change_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "released_at" TIMESTAMP(3),
    "released_by_id" TEXT,

    CONSTRAINT "bom_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bom_lines" (
    "id" TEXT NOT NULL,
    "bom_version_id" TEXT NOT NULL,
    "material_id" TEXT NOT NULL,
    "qty" DECIMAL(14,3) NOT NULL,

    CONSTRAINT "bom_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "build_jobs" (
    "id" TEXT NOT NULL,
    "job_no" TEXT NOT NULL,
    "material_id" TEXT NOT NULL,
    "bom_version_id" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "finished_qty" INTEGER NOT NULL DEFAULT 0,
    "status" "BuildStatus" NOT NULL DEFAULT 'OPEN',
    "person_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "note" TEXT,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMP(3),

    CONSTRAINT "build_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bom_versions_model_id_version_no_key" ON "bom_versions"("model_id", "version_no");

-- CreateIndex
CREATE UNIQUE INDEX "bom_versions_material_id_version_no_key" ON "bom_versions"("material_id", "version_no");

-- CreateIndex
CREATE UNIQUE INDEX "bom_lines_bom_version_id_material_id_key" ON "bom_lines"("bom_version_id", "material_id");

-- CreateIndex
CREATE UNIQUE INDEX "build_jobs_job_no_key" ON "build_jobs"("job_no");

-- CreateIndex
CREATE INDEX "stock_movements_build_job_id_idx" ON "stock_movements"("build_job_id");

-- AddForeignKey
ALTER TABLE "machines" ADD CONSTRAINT "machines_bom_version_id_fkey" FOREIGN KEY ("bom_version_id") REFERENCES "bom_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_build_job_id_fkey" FOREIGN KEY ("build_job_id") REFERENCES "build_jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_versions" ADD CONSTRAINT "bom_versions_model_id_fkey" FOREIGN KEY ("model_id") REFERENCES "machine_models"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_versions" ADD CONSTRAINT "bom_versions_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "materials"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_versions" ADD CONSTRAINT "bom_versions_released_by_id_fkey" FOREIGN KEY ("released_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_lines" ADD CONSTRAINT "bom_lines_bom_version_id_fkey" FOREIGN KEY ("bom_version_id") REFERENCES "bom_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_lines" ADD CONSTRAINT "bom_lines_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "build_jobs" ADD CONSTRAINT "build_jobs_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "build_jobs" ADD CONSTRAINT "build_jobs_bom_version_id_fkey" FOREIGN KEY ("bom_version_id") REFERENCES "bom_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "build_jobs" ADD CONSTRAINT "build_jobs_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "build_jobs" ADD CONSTRAINT "build_jobs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
