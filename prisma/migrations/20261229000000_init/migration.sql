-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Operation" AS ENUM ('alquiler', 'venta');

-- CreateEnum
CREATE TYPE "PropertyType" AS ENUM ('casa', 'departamento', 'duplex', 'otro');

-- CreateEnum
CREATE TYPE "Currency" AS ENUM ('ARS', 'USD', 'NO_ESPECIFICADO');

-- CreateEnum
CREATE TYPE "Tristate" AS ENUM ('si', 'no', 'no_especificado');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "nombre" TEXT NOT NULL,
    "apellido" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefreshToken" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Source" (
    "id" UUID NOT NULL,
    "url" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "rentUrl" TEXT,
    "saleUrl" TEXT,
    "lastScrapedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Source_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserSource" (
    "userId" UUID NOT NULL,
    "sourceId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserSource_pkey" PRIMARY KEY ("userId","sourceId")
);

-- CreateTable
CREATE TABLE "Property" (
    "id" UUID NOT NULL,
    "titulo" TEXT NOT NULL,
    "descripcionCorta" TEXT NOT NULL,
    "operacion" "Operation" NOT NULL,
    "tipoPropiedad" "PropertyType" NOT NULL,
    "precio" DECIMAL(14,2),
    "moneda" "Currency" NOT NULL,
    "expensas" DECIMAL(14,2),
    "provincia" TEXT NOT NULL,
    "ciudad" TEXT NOT NULL,
    "barrio" TEXT,
    "habitaciones" INTEGER,
    "aceptaMascotas" "Tristate" NOT NULL,
    "aceptaNinos" "Tristate" NOT NULL,
    "aceptaEstudiantes" "Tristate" NOT NULL,
    "urlOriginal" TEXT NOT NULL,
    "imagenUrl" TEXT,
    "fuente" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Property_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PropertySource" (
    "propertyId" UUID NOT NULL,
    "sourceId" UUID NOT NULL,

    CONSTRAINT "PropertySource_pkey" PRIMARY KEY ("propertyId","sourceId")
);

-- CreateTable
CREATE TABLE "Contacted" (
    "userId" UUID NOT NULL,
    "propertyId" UUID NOT NULL,
    "contactedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Contacted_pkey" PRIMARY KEY ("userId","propertyId")
);

-- CreateTable
CREATE TABLE "IgnoredBlock" (
    "url" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,

    CONSTRAINT "IgnoredBlock_pkey" PRIMARY KEY ("url")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "RefreshToken_userId_idx" ON "RefreshToken"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Source_url_key" ON "Source"("url");

-- CreateIndex
CREATE INDEX "UserSource_sourceId_idx" ON "UserSource"("sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "Property_urlOriginal_key" ON "Property"("urlOriginal");

-- CreateIndex
CREATE INDEX "Property_operacion_provincia_tipoPropiedad_idx" ON "Property"("operacion", "provincia", "tipoPropiedad");

-- CreateIndex
CREATE INDEX "Property_moneda_precio_idx" ON "Property"("moneda", "precio");

-- CreateIndex
CREATE INDEX "Property_createdAt_idx" ON "Property"("createdAt");

-- CreateIndex
CREATE INDEX "PropertySource_sourceId_idx" ON "PropertySource"("sourceId");

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserSource" ADD CONSTRAINT "UserSource_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserSource" ADD CONSTRAINT "UserSource_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "Source"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PropertySource" ADD CONSTRAINT "PropertySource_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PropertySource" ADD CONSTRAINT "PropertySource_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "Source"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contacted" ADD CONSTRAINT "Contacted_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contacted" ADD CONSTRAINT "Contacted_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;

