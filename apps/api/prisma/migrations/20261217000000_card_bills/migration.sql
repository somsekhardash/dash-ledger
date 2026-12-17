-- A credit card bill is a settlement, not new spending; items paid with a card point at the card bill they land in.
ALTER TABLE "events" ADD COLUMN "is_card_bill" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "payments" ADD COLUMN "card_payment_id" UUID REFERENCES "payments"("id") ON DELETE SET NULL;
CREATE INDEX "payments_card_payment_id_idx" ON "payments"("card_payment_id");
