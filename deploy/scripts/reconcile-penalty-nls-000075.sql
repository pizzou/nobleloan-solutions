-- December 16 production snapshot. The legacy opening was generated for
-- this loan before its chargeable period. Daily accruals are tracked outside
-- total_repayable, which included the historical opening amount.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL TIME ZONE 'Africa/Kigali';

DO $correction$
DECLARE
  loan loans%ROWTYPE;
  penalty_account bigint;
  income_account bigint;
  equity_account bigint;
  premature numeric;
  opening numeric;
  replay numeric := 974301.08;
  catch_up numeric;
  adjustment_id bigint;
  source_key text := 'LOAN:75:PENALTY-RECONCILIATION';
  assessed numeric;
  all_journals_match boolean;
BEGIN
  SELECT * INTO STRICT loan FROM loans
  WHERE organization_id = 1 AND id = 75 AND reference_number = 'NLS-000075'
    AND deleted_at IS NULL
  FOR UPDATE;

  LOCK TABLE journal_entries, journal_lines IN SHARE ROW EXCLUSIVE MODE;

  IF EXISTS (SELECT 1 FROM journal_entries WHERE organization_id = 1
             AND source_type = 'LEGACY_IMPORT_DATA_CORRECTION'
             AND source_id = source_key) THEN
    RAISE EXCEPTION 'Correction already exists for NLS-000075.';
  END IF;

  IF (loan.imported AND loan.status = 'OVERDUE'
      AND loan.maturity_date = DATE '2026-11-20'
      AND loan.disbursed_at::date = DATE '2026-05-20'
      AND loan.duration_months = 6 AND loan.penalty_rate = 10
      AND COALESCE(loan.extension_count, 0) = 0
      AND loan.amount = 20000000 AND loan.principal_paid = 7000000
      AND loan.outstanding_balance = 13000000
      AND loan.total_repayable = 32855483.87
      AND loan.penalties_assessed = 1829784.95 AND loan.penalties_paid = 0
      AND CURRENT_DATE = DATE '2026-12-16') IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Loan no longer matches the December 16 reviewed snapshot.';
  END IF;

  IF EXISTS (SELECT 1 FROM payments WHERE loan_id = loan.id
             AND paid_date >= DATE '2026-11-24' AND COALESCE(principal_component, 0) <> 0)
     OR EXISTS (SELECT 1 FROM payment_transactions WHERE loan_id = loan.id
                AND organization_id = 1 AND status = 'POSTED'
                AND NOT COALESCE(reversed, false)) THEN
    RAISE EXCEPTION 'Posted receipts require review before correction.';
  END IF;

  SELECT id INTO STRICT penalty_account FROM chart_of_accounts
  WHERE organization_id = 1 AND code = '1175';
  SELECT id INTO STRICT income_account FROM chart_of_accounts
  WHERE organization_id = 1 AND code = '4100';

  SELECT id INTO STRICT equity_account FROM chart_of_accounts
  WHERE organization_id = 1 AND code = '3010';

  SELECT SUM(receivable), BOOL_AND(valid),
         SUM(receivable) FILTER (WHERE source_type = 'PENALTY_ACCRUAL'
                                 AND entry_date < DATE '2026-11-24'),
         SUM(receivable) FILTER (WHERE journal_id = 186)
  INTO assessed, all_journals_match, premature, opening
  FROM (
    SELECT je.id AS journal_id, je.entry_date, je.source_type,
           SUM(jl.debit - jl.credit) FILTER (WHERE jl.account_id = penalty_account) AS receivable,
           COUNT(*) = 2
             AND COUNT(*) FILTER (WHERE jl.account_id = penalty_account
                                  AND jl.debit > 0 AND jl.credit = 0) = 1
             AND SUM(jl.debit - jl.credit) = 0
             AND ((je.source_type = 'PENALTY_ACCRUAL'
                   AND je.entry_date <= CURRENT_DATE
                   AND je.source_id = '75-' || je.entry_date
                   AND COUNT(*) FILTER (WHERE jl.account_id = income_account
                                        AND jl.credit > 0 AND jl.debit = 0) = 1)
               OR (je.id = 186 AND je.entry_date = DATE '2026-11-13'
                   AND je.source_type = 'LEGACY_PENALTY_OPENING'
                   AND je.source_id = 'LOAN:75:HISTORICAL-PENALTY'
                   AND COUNT(*) FILTER (WHERE jl.account_id = equity_account
                                        AND jl.credit > 0 AND jl.debit = 0) = 1)) AS valid
    FROM journal_entries je
    JOIN journal_lines jl ON jl.journal_entry_id = je.id
    WHERE je.organization_id = 1 AND NOT COALESCE(je.reversed, false)
      AND je.recycle_loan_id IS NULL
      AND (je.reference = loan.reference_number OR je.source_id = 'LOAN:75'
           OR je.source_id LIKE 'LOAN:75:%'
           OR (je.source_type = 'PENALTY_ACCRUAL' AND je.source_id LIKE '75-%')
           OR (je.source_type = 'PAYMENT_RECEIVED' AND EXISTS (
               SELECT 1 FROM payment_transactions pt
               WHERE pt.organization_id = 1 AND pt.loan_id = 75
                 AND je.source_id IN ('PAYTX:' || pt.id, pt.installment_id::text))))
    GROUP BY je.id
    HAVING COUNT(*) FILTER (WHERE jl.account_id = penalty_account) > 0
  ) journals;

  IF assessed IS DISTINCT FROM loan.penalties_assessed
     OR all_journals_match IS DISTINCT FROM TRUE
     OR premature IS DISTINCT FROM 476666.67
     OR opening IS DISTINCT FROM 855483.87 THEN
    RAISE EXCEPTION 'Penalty journals differ from the reviewed opening and accrual balances.';
  END IF;

  catch_up := replay - (assessed - opening - premature);
  IF catch_up <> 378816.67 THEN
    RAISE EXCEPTION 'Valid-period catch-up differs from the reviewed amount.';
  END IF;

  PERFORM 1 FROM accounting_periods
  WHERE organization_id = 1 AND status = 'OPEN'
    AND year = EXTRACT(YEAR FROM CURRENT_DATE) AND month = EXTRACT(MONTH FROM CURRENT_DATE)
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The current accounting period is not open.';
  END IF;

  INSERT INTO journal_entries
    (organization_id, branch_id, entry_date, source_type, source_id,
     reference, description, created_by, reversed, business_owner_only)
  VALUES
    (1, loan.branch_id, CURRENT_DATE, 'LEGACY_IMPORT_DATA_CORRECTION', source_key,
     loan.reference_number, 'Correct premature opening and accruals and recognize valid-period penalty',
     current_user, false, COALESCE(loan.business_owner_only, false))
  RETURNING id INTO adjustment_id;

  INSERT INTO journal_lines (journal_entry_id, account_id, debit, credit, description)
  VALUES
    (adjustment_id, equity_account, opening, 0, 'Reverse premature migration opening'),
    (adjustment_id, income_account, premature, 0, 'Reverse premature penalty income'),
    (adjustment_id, penalty_account, 0, opening + premature, 'Reverse premature penalty receivables'),
    (adjustment_id, penalty_account, catch_up, 0, 'Recognize outstanding valid-period accrual'),
    (adjustment_id, income_account, 0, catch_up, 'Recognize valid-period penalty income');

  UPDATE loans
  SET penalties_assessed = replay,
      total_repayable = total_repayable - opening,
      updated_at = CURRENT_TIMESTAMP
  WHERE id = loan.id AND organization_id = loan.organization_id;

  RAISE NOTICE 'NLS-000075 penalty corrected by journal %.', adjustment_id;
END
$correction$;

SELECT reference_number, status, outstanding_balance, penalties_assessed, penalties_paid
FROM loans WHERE id = 75 AND organization_id = 1;

COMMIT;
