-- A snoozed bill is postponed on purpose: shown grey until this date instead of turning overdue.
ALTER TABLE "payments" ADD COLUMN "snoozed_until" DATE;
