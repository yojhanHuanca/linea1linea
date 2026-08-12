-- CreateTable
CREATE TABLE "OperativeEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'registrado',
    "fecha" TEXT NOT NULL,
    "horaEvento" TEXT NOT NULL,
    "anio" INTEGER NOT NULL,
    "mes" TEXT NOT NULL,
    "mes_1" INTEGER NOT NULL,
    "sem" INTEGER NOT NULL,
    "dia" TEXT NOT NULL,
    "rangoHorario" TEXT NOT NULL,
    "tipoIncidente" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,
    "ubicacion" TEXT NOT NULL,
    "tipoVia" TEXT NOT NULL,
    "direccionVia" TEXT,
    "lugarIncidente" TEXT NOT NULL,
    "modeloMR" TEXT,
    "nroMR" TEXT,
    "nroCarrera" TEXT,
    "personalInvolucrado" TEXT,
    "tipoCausa" TEXT NOT NULL,
    "posibleCausa" TEXT,
    "informacionAdicional" TEXT,
    "camaraMonitoreada" BOOLEAN NOT NULL DEFAULT false,
    "camaraSeleccionada" TEXT,
    "demora" TEXT,
    "fuente" TEXT NOT NULL,
    "fechaImportacion" DATETIME,
    "archivoOriginal" TEXT,
    "urlOriginal" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "createdBy" TEXT,
    "updatedBy" TEXT
);

-- CreateTable
CREATE TABLE "EventHistory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "fecha" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuario" TEXT NOT NULL,
    "accion" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,
    CONSTRAINT "EventHistory_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "OperativeEvent" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "OperativeEvent_code_key" ON "OperativeEvent"("code");

-- CreateIndex
CREATE INDEX "EventHistory_eventId_idx" ON "EventHistory"("eventId");
