-- CreateEnum
CREATE TYPE "RunKind" AS ENUM ('PUSH', 'BORROW', 'RESET');

-- CreateEnum
CREATE TYPE "RunStatus" AS ENUM ('QUEUED', 'RUNNING', 'DONE', 'FAILED');

-- CreateTable
CREATE TABLE "NavReading" (
    "id" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "navUsd" DECIMAL(38,14) NOT NULL,
    "basisPoints" INTEGER NOT NULL,
    "sourceTime" TIMESTAMP(3) NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "bodySha256" TEXT NOT NULL,
    "rawBody" TEXT NOT NULL,
    "onchainTx" TEXT,

    CONSTRAINT "NavReading_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DemoRun" (
    "id" TEXT NOT NULL,
    "kind" "RunKind" NOT NULL,
    "status" "RunStatus" NOT NULL DEFAULT 'QUEUED',
    "steps" JSONB NOT NULL DEFAULT '[]',
    "result" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "DemoRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Lock" (
    "name" TEXT NOT NULL,
    "runId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Lock_pkey" PRIMARY KEY ("name")
);

-- CreateTable
CREATE TABLE "RateHit" (
    "key" TEXT NOT NULL,
    "window" TIMESTAMP(3) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "RateHit_pkey" PRIMARY KEY ("key","window")
);

-- CreateIndex
CREATE INDEX "NavReading_symbol_fetchedAt_idx" ON "NavReading"("symbol", "fetchedAt");

-- CreateIndex
CREATE INDEX "DemoRun_createdAt_idx" ON "DemoRun"("createdAt");
