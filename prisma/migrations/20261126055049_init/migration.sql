-- CreateEnum
CREATE TYPE "Role" AS ENUM ('PRODUCER', 'RIGHTS_HOLDER', 'ADMIN');

-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "VerificationReviewStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "SampleStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "RightsType" AS ENUM ('MASTER', 'PUBLISHING', 'MASTER_AND_PUBLISHING');

-- CreateEnum
CREATE TYPE "LicenseType" AS ENUM ('NON_EXCLUSIVE', 'EXCLUSIVE');

-- CreateEnum
CREATE TYPE "LicensingRequestStatus" AS ENUM ('PENDING', 'UNDER_REVIEW', 'OFFER_SENT', 'COUNTER_OFFERED', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "OfferStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "LicenseStatus" AS ENUM ('ACTIVE', 'REVOKED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "account_status" "AccountStatus" NOT NULL DEFAULT 'ACTIVE',
    "email_verified_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "producer_profiles" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "display_name" VARCHAR(100) NOT NULL,
    "biography" VARCHAR(2000),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "producer_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rights_holder_profiles" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "organization_name" VARCHAR(150) NOT NULL,
    "biography" VARCHAR(2000),
    "verification_status" "VerificationStatus" NOT NULL DEFAULT 'UNVERIFIED',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rights_holder_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rights_verifications" (
    "id" UUID NOT NULL,
    "rights_holder_id" UUID NOT NULL,
    "evidence_description" VARCHAR(5000) NOT NULL,
    "evidence_file_reference" VARCHAR(500),
    "status" "VerificationReviewStatus" NOT NULL DEFAULT 'PENDING',
    "reviewed_by_id" UUID,
    "review_notes" VARCHAR(2000),
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMP(3),

    CONSTRAINT "rights_verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "genres" (
    "id" UUID NOT NULL,
    "name" VARCHAR(50) NOT NULL,
    "slug" VARCHAR(50) NOT NULL,

    CONSTRAINT "genres_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "samples" (
    "id" UUID NOT NULL,
    "rights_holder_id" UUID NOT NULL,
    "genre_id" UUID NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "description" VARCHAR(5000) NOT NULL,
    "bpm" INTEGER,
    "musical_key" VARCHAR(20),
    "mood" VARCHAR(50),
    "rights_type" "RightsType" NOT NULL,
    "audio_file_reference" VARCHAR(500),
    "preview_file_reference" VARCHAR(500),
    "duration_seconds" INTEGER,
    "file_size_bytes" INTEGER,
    "audio_mime_type" VARCHAR(100),
    "price_minor" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "licensing_conditions" VARCHAR(5000) NOT NULL,
    "status" "SampleStatus" NOT NULL DEFAULT 'DRAFT',
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "samples_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "licensing_requests" (
    "id" UUID NOT NULL,
    "producer_id" UUID NOT NULL,
    "sample_id" UUID NOT NULL,
    "intended_usage" VARCHAR(2000) NOT NULL,
    "project_description" VARCHAR(5000) NOT NULL,
    "requested_license_type" "LicenseType" NOT NULL,
    "proposed_price_minor" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "status" "LicensingRequestStatus" NOT NULL DEFAULT 'PENDING',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "licensing_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "offers" (
    "id" UUID NOT NULL,
    "licensing_request_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "amount_minor" INTEGER NOT NULL,
    "terms" VARCHAR(5000) NOT NULL,
    "status" "OfferStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responded_at" TIMESTAMP(3),

    CONSTRAINT "offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "licenses" (
    "id" UUID NOT NULL,
    "licensing_request_id" UUID NOT NULL,
    "sample_id" UUID NOT NULL,
    "producer_id" UUID NOT NULL,
    "rights_holder_id" UUID NOT NULL,
    "agreed_price_minor" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "license_type" "LicenseType" NOT NULL,
    "license_terms" VARCHAR(10000) NOT NULL,
    "status" "LicenseStatus" NOT NULL DEFAULT 'ACTIVE',
    "document_reference" VARCHAR(500),
    "issued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "licenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actor_id" UUID,
    "action" VARCHAR(100) NOT NULL,
    "entity_type" VARCHAR(50) NOT NULL,
    "entity_id" VARCHAR(64) NOT NULL,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_GenreToProducerProfile" (
    "A" UUID NOT NULL,
    "B" UUID NOT NULL,

    CONSTRAINT "_GenreToProducerProfile_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_role_idx" ON "users"("role");

-- CreateIndex
CREATE INDEX "users_account_status_idx" ON "users"("account_status");

-- CreateIndex
CREATE UNIQUE INDEX "producer_profiles_user_id_key" ON "producer_profiles"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "rights_holder_profiles_user_id_key" ON "rights_holder_profiles"("user_id");

-- CreateIndex
CREATE INDEX "rights_holder_profiles_verification_status_idx" ON "rights_holder_profiles"("verification_status");

-- CreateIndex
CREATE INDEX "rights_verifications_rights_holder_id_idx" ON "rights_verifications"("rights_holder_id");

-- CreateIndex
CREATE INDEX "rights_verifications_status_submitted_at_idx" ON "rights_verifications"("status", "submitted_at");

-- CreateIndex
CREATE UNIQUE INDEX "genres_name_key" ON "genres"("name");

-- CreateIndex
CREATE UNIQUE INDEX "genres_slug_key" ON "genres"("slug");

-- CreateIndex
CREATE INDEX "samples_rights_holder_id_idx" ON "samples"("rights_holder_id");

-- CreateIndex
CREATE INDEX "samples_status_created_at_idx" ON "samples"("status", "created_at");

-- CreateIndex
CREATE INDEX "samples_genre_id_idx" ON "samples"("genre_id");

-- CreateIndex
CREATE INDEX "samples_bpm_idx" ON "samples"("bpm");

-- CreateIndex
CREATE INDEX "samples_price_minor_idx" ON "samples"("price_minor");

-- CreateIndex
CREATE INDEX "licensing_requests_producer_id_created_at_idx" ON "licensing_requests"("producer_id", "created_at");

-- CreateIndex
CREATE INDEX "licensing_requests_sample_id_idx" ON "licensing_requests"("sample_id");

-- CreateIndex
CREATE INDEX "licensing_requests_status_idx" ON "licensing_requests"("status");

-- CreateIndex
CREATE INDEX "offers_licensing_request_id_created_at_idx" ON "offers"("licensing_request_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "licenses_licensing_request_id_key" ON "licenses"("licensing_request_id");

-- CreateIndex
CREATE INDEX "licenses_producer_id_idx" ON "licenses"("producer_id");

-- CreateIndex
CREATE INDEX "licenses_rights_holder_id_idx" ON "licenses"("rights_holder_id");

-- CreateIndex
CREATE INDEX "licenses_sample_id_idx" ON "licenses"("sample_id");

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_entity_id_idx" ON "audit_logs"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "audit_logs_actor_id_idx" ON "audit_logs"("actor_id");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- CreateIndex
CREATE INDEX "_GenreToProducerProfile_B_index" ON "_GenreToProducerProfile"("B");

-- AddForeignKey
ALTER TABLE "producer_profiles" ADD CONSTRAINT "producer_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rights_holder_profiles" ADD CONSTRAINT "rights_holder_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rights_verifications" ADD CONSTRAINT "rights_verifications_rights_holder_id_fkey" FOREIGN KEY ("rights_holder_id") REFERENCES "rights_holder_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rights_verifications" ADD CONSTRAINT "rights_verifications_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "samples" ADD CONSTRAINT "samples_rights_holder_id_fkey" FOREIGN KEY ("rights_holder_id") REFERENCES "rights_holder_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "samples" ADD CONSTRAINT "samples_genre_id_fkey" FOREIGN KEY ("genre_id") REFERENCES "genres"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "licensing_requests" ADD CONSTRAINT "licensing_requests_producer_id_fkey" FOREIGN KEY ("producer_id") REFERENCES "producer_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "licensing_requests" ADD CONSTRAINT "licensing_requests_sample_id_fkey" FOREIGN KEY ("sample_id") REFERENCES "samples"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offers" ADD CONSTRAINT "offers_licensing_request_id_fkey" FOREIGN KEY ("licensing_request_id") REFERENCES "licensing_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offers" ADD CONSTRAINT "offers_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "licenses" ADD CONSTRAINT "licenses_licensing_request_id_fkey" FOREIGN KEY ("licensing_request_id") REFERENCES "licensing_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "licenses" ADD CONSTRAINT "licenses_sample_id_fkey" FOREIGN KEY ("sample_id") REFERENCES "samples"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "licenses" ADD CONSTRAINT "licenses_producer_id_fkey" FOREIGN KEY ("producer_id") REFERENCES "producer_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "licenses" ADD CONSTRAINT "licenses_rights_holder_id_fkey" FOREIGN KEY ("rights_holder_id") REFERENCES "rights_holder_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_GenreToProducerProfile" ADD CONSTRAINT "_GenreToProducerProfile_A_fkey" FOREIGN KEY ("A") REFERENCES "genres"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_GenreToProducerProfile" ADD CONSTRAINT "_GenreToProducerProfile_B_fkey" FOREIGN KEY ("B") REFERENCES "producer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
