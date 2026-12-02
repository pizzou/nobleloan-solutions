-- Compare imported monthly contracts with the standard equal-principal schedule.
-- Differences require contract verification before any financial correction.
\pset pager off
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;

WITH RECURSIVE imported AS (
    SELECT id, reference_number, status, amount, duration_months,
           interest_rate, management_fee_rate, total_interest, management_fee,
           interest_paid, management_fee_paid, total_paid, total_repayable
    FROM loans
    WHERE organization_id = 1 AND deleted_at IS NULL AND imported
      AND interest_rate_type = 'MONTHLY' AND duration_months BETWEEN 1 AND 1200
      AND amount > 0 AND interest_rate >= 0 AND management_fee_rate >= 0
), schedule AS (
    SELECT id, 0 AS installment, ROUND(amount, 2) AS balance,
           0::numeric AS interest, 0::numeric AS management
    FROM imported
    UNION ALL
    SELECT s.id, s.installment + 1,
           s.balance - ROUND(s.balance / (l.duration_months - s.installment), 2),
           s.interest + ROUND(s.balance * l.interest_rate / 100, 2),
           s.management + ROUND(s.balance * l.management_fee_rate / 100, 2)
    FROM schedule s JOIN imported l ON l.id = s.id
    WHERE s.installment < l.duration_months
)
SELECT l.reference_number, l.status, l.amount AS principal, l.duration_months,
       l.interest_rate, l.management_fee_rate,
       l.total_interest AS saved_interest, s.interest AS reducing_interest,
       l.management_fee AS saved_management, s.management AS reducing_management,
       l.total_interest - s.interest AS interest_difference,
       l.management_fee - s.management AS management_difference,
       l.interest_paid, l.management_fee_paid,
       l.total_repayable AS saved_repayable,
       ROUND(l.amount, 2) + s.interest + s.management AS reducing_scheduled_repayment,
       l.total_paid AS recorded_received,
       (l.total_interest = ROUND(l.amount * l.interest_rate * l.duration_months / 100, 2)
        AND l.management_fee = ROUND(l.amount * l.management_fee_rate * l.duration_months / 100, 2))
          AS saved_fees_match_flat_formula
FROM schedule s JOIN imported l ON l.id = s.id AND s.installment = l.duration_months
WHERE l.total_interest IS DISTINCT FROM s.interest
   OR l.management_fee IS DISTINCT FROM s.management
ORDER BY l.reference_number;

-- Trace the target loan's opening, receipt and adjustment journals, and later
-- debits to the pooled credit account that could affect receipt availability.
WITH target AS (
    SELECT id, organization_id, reference_number FROM loans
    WHERE organization_id = 1 AND deleted_at IS NULL AND reference_number = 'NLS-000117'
), receipts AS (
    SELECT pt.id, pt.organization_id, pt.transaction_reference, pt.unapplied_amount,
           pt.installment_id
    FROM payment_transactions pt JOIN target l
      ON pt.loan_id = l.id AND pt.organization_id = l.organization_id
    WHERE pt.status = 'POSTED' AND NOT COALESCE(pt.reversed, false)
)
SELECT je.id AS journal_id, je.entry_date, je.source_type, je.source_id,
       je.reference, a.code, SUM(jl.debit) AS debit, SUM(jl.credit) AS credit
FROM target l JOIN journal_entries je ON je.organization_id = l.organization_id
JOIN journal_lines jl ON jl.journal_entry_id = je.id
JOIN chart_of_accounts a ON a.id = jl.account_id
WHERE NOT COALESCE(je.reversed, false) AND je.recycle_loan_id IS NULL
  AND a.code IN ('1150', '1160', '2100')
  AND (je.reference = l.reference_number OR je.source_id = 'LOAN:' || l.id
       OR je.source_id LIKE 'LOAN:' || l.id || ':%'
       OR (je.source_type = 'PAYMENT_RECEIVED' AND EXISTS (
            SELECT 1 FROM receipts r
            WHERE je.source_id IN ('PAYTX:' || r.id, r.installment_id::text)))
       OR (a.code = '2100' AND jl.debit > 0 AND je.entry_date >= DATE '2026-12-01'))
GROUP BY je.id, je.entry_date, je.source_type, je.source_id, je.reference, a.code
ORDER BY je.entry_date, je.id, a.code;

ROLLBACK;
