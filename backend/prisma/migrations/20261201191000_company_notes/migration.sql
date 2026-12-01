-- Notes on company Finance records (1 Dec 2026): an invoice that isn't for
-- a project, or a company expense, belongs to neither a project nor an
-- opportunity. Every other note still belongs to exactly one of the two.
ALTER TABLE "Comment" DROP CONSTRAINT "Comment_has_owner_check";
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_has_owner_check" CHECK (
  (("projectId" IS NOT NULL) <> ("opportunityId" IS NOT NULL))
  OR ("projectId" IS NULL AND "opportunityId" IS NULL AND "entityType" IN ('FEE_INVOICE', 'COMPANY_EXPENSE'))
);
