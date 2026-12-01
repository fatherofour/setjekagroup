-- Finance simplified (the user, 1 Dec 2026): "no need for all the complex
-- finance stuff, just invoice generation and income". Company expenses are
-- dropped (none were recorded). Invoices to anyone stay.
DELETE FROM "Comment" WHERE "entityType" = 'COMPANY_EXPENSE';
DROP TABLE "CompanyExpense";
