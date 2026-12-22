CREATE TYPE "PaymentMethod" AS ENUM ('ONLINE', 'PRESENCIAL');
CREATE TYPE "PaymentStatus" AS ENUM ('CREATING', 'PENDING', 'APPROVED', 'FAILED', 'CANCELED', 'REFUND_REVIEW', 'REFUND_PENDING', 'REFUNDED', 'REVIEW');
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "appointmentId" TEXT NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'CREATING',
    "amount" DECIMAL(10,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'PEN',
    "providerOrderId" TEXT,
    "checkoutUrl" TEXT,
    "requestBody" JSONB,
    "refundKey" TEXT,
    "providerUpdatedAt" TIMESTAMPTZ(3),
    "paidAt" TIMESTAMPTZ(3),
    "refundedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Payment_positive_amount" CHECK ("amount" > 0),
    CONSTRAINT "Payment_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Payment_providerOrderId_key" ON "Payment"("providerOrderId");
CREATE UNIQUE INDEX "Payment_refundKey_key" ON "Payment"("refundKey");
CREATE INDEX "Payment_appointmentId_createdAt_idx" ON "Payment"("appointmentId", "createdAt");
CREATE INDEX "Payment_status_createdAt_idx" ON "Payment"("status", "createdAt");
CREATE UNIQUE INDEX "Payment_one_open_or_approved" ON "Payment"("appointmentId") WHERE "status" IN ('CREATING', 'PENDING', 'APPROVED');
