-- Review imported penalty approval discrepancies across the live portfolio.
-- This is a diagnostic estimate based on the same payment rows as the posting replay.
\pset pager off
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TIME ZONE 'Africa/Kigali';

WITH loans_to_check AS (
  SELECT l.*,
         GREATEST(l.maturity_date,
           CASE WHEN l.duration_months > 0 THEN
             (COALESCE(l.disbursed_at::date,
                CASE WHEN l.maturity_date IS NULL THEN l.start_date END)
                + make_interval(months => l.duration_months))::date
           END) + 4 AS first_overdue_day
  FROM loans l
  WHERE l.organization_id = 1 AND l.deleted_at IS NULL AND l.imported
    AND l.status IN ('ACTIVE', 'OVERDUE')
), replay AS (
  SELECT l.*,
         COALESCE(calc.assessed, 0) AS replay_assessed,
         COALESCE(receipts.penalty_paid, 0) AS posted_penalty_paid,
         COALESCE(reviews.pending, 0) AS pending_reviews
  FROM loans_to_check l
  LEFT JOIN LATERAL (
    SELECT ROUND(SUM(
      GREATEST(ROUND(COALESCE(l.outstanding_balance, 0) + COALESCE((
        SELECT SUM(p.principal_component) FROM payments p
        WHERE p.loan_id = l.id AND p.paid_date >= day::date
      ), 0), 2), 0)
      * ROUND(l.penalty_rate / 100 / EXTRACT(DAY FROM
        (date_trunc('month', day) + interval '1 month - 1 day')), 16)
    ), 2) AS assessed
    FROM generate_series(l.first_overdue_day::timestamp, CURRENT_DATE::timestamp,
                         interval '1 day') AS d(day)
  ) calc ON true
  LEFT JOIN LATERAL (
    SELECT SUM(pt.penalty_component) AS penalty_paid
    FROM payment_transactions pt
    WHERE pt.loan_id = l.id AND pt.organization_id = l.organization_id
      AND pt.status = 'POSTED' AND NOT COALESCE(pt.reversed, false)
      AND (pt.created_at IS NULL OR pt.created_at::date >= l.first_overdue_day)
  ) receipts ON true
  LEFT JOIN LATERAL (
    SELECT COUNT(*) AS pending FROM payment_reviews pr
    WHERE pr.loan_id = l.id AND pr.organization_id = l.organization_id
      AND pr.status = 'PENDING'
  ) reviews ON true
), balances AS (
  SELECT r.*, GREATEST(r.penalties_assessed - r.penalties_paid, 0) AS stored_unpaid,
         GREATEST(r.replay_assessed - r.penalties_paid, 0) AS replay_less_all_paid,
         GREATEST(r.replay_assessed - r.posted_penalty_paid, 0) AS replay_less_posted_paid
  FROM replay r
)
SELECT reference_number, status, pending_reviews, maturity_date, first_overdue_day,
       outstanding_balance AS principal_left, penalties_assessed, penalties_paid,
       posted_penalty_paid, stored_unpaid, replay_assessed,
       replay_less_all_paid, replay_less_posted_paid,
       stored_unpaid - replay_less_posted_paid AS difference_after_posted_payments,
       COALESCE(gl.net_balance, 0) AS linked_penalty_ledger,
       COALESCE(gl.premature, 0) AS penalty_accrual_before_grace,
       COALESCE(gl.opening, 0) AS imported_penalty_ledger
FROM balances b
LEFT JOIN LATERAL (
  SELECT SUM(jl.debit - jl.credit) AS net_balance,
         SUM(jl.debit - jl.credit) FILTER
           (WHERE je.source_type = 'PENALTY_ACCRUAL' AND je.entry_date < b.first_overdue_day) AS premature,
         SUM(jl.debit - jl.credit) FILTER
           (WHERE je.source_type IN ('LEGACY_LOAN_OPENING', 'LEGACY_PENALTY_OPENING',
                                     'LEGACY_PENALTY_OPENING_ADJUSTMENT')) AS opening
  FROM journal_entries je
  JOIN journal_lines jl ON jl.journal_entry_id = je.id
  JOIN chart_of_accounts a ON a.id = jl.account_id
  WHERE je.organization_id = b.organization_id AND a.code = '1175'
    AND NOT COALESCE(je.reversed, false) AND je.recycle_loan_id IS NULL
    AND (je.reference = b.reference_number OR je.source_id = 'LOAN:' || b.id
      OR je.source_id LIKE 'LOAN:' || b.id || ':%'
      OR (je.source_type = 'PENALTY_ACCRUAL' AND je.source_id LIKE b.id || '-%')
      OR (je.source_type = 'PAYMENT_RECEIVED' AND EXISTS (
         SELECT 1 FROM payment_transactions pt
         WHERE pt.organization_id = b.organization_id AND pt.loan_id = b.id
           AND je.source_id IN ('PAYTX:' || pt.id, pt.installment_id::text))))
) gl ON true
WHERE stored_unpaid - replay_less_all_paid > 0.01
   OR pending_reviews > 0
ORDER BY pending_reviews DESC, reference_number;

-- Show offsets as well as penalty receivables to distinguish duplicate
-- accruals, migration opening balances, and actual payment activity.
SELECT l.reference_number, je.id AS journal_id, je.entry_date,
       je.source_type, je.source_id, a.code AS gl, jl.debit, jl.credit
FROM loans l
JOIN journal_entries je ON je.organization_id = l.organization_id
JOIN journal_lines jl ON jl.journal_entry_id = je.id
JOIN chart_of_accounts a ON a.id = jl.account_id
WHERE l.organization_id = 1 AND l.deleted_at IS NULL
  AND l.reference_number IN ('NLS-000075', 'NLS-000089', 'NLS-000093')
  AND NOT COALESCE(je.reversed, false) AND je.recycle_loan_id IS NULL
  AND (je.reference = l.reference_number OR je.source_id = 'LOAN:' || l.id
       OR je.source_id LIKE 'LOAN:' || l.id || ':%'
       OR (je.source_type = 'PENALTY_ACCRUAL' AND je.source_id LIKE l.id || '-%')
       OR (je.source_type = 'PAYMENT_RECEIVED' AND EXISTS (
           SELECT 1 FROM payment_transactions pt
           WHERE pt.organization_id = l.organization_id AND pt.loan_id = l.id
             AND je.source_id IN ('PAYTX:' || pt.id, pt.installment_id::text))))
  AND EXISTS (
      SELECT 1 FROM journal_lines penalty
      JOIN chart_of_accounts account ON account.id = penalty.account_id
      WHERE penalty.journal_entry_id = je.id AND account.code = '1175')
ORDER BY l.reference_number, je.entry_date, je.id, a.code;

ROLLBACK;
