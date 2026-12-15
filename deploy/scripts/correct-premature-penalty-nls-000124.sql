-- Reverse the fully documented pre-grace assessment. Daily accrual updates
-- penalties_assessed separately from total_repayable.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL TIME ZONE 'Africa/Kigali';

DO $correction$
DECLARE
  loan loans%ROWTYPE;
  penalty_account bigint;
  income_account bigint;
  adjustment_id bigint;
  source_key text := 'LOAN:124:PRE-GRACE-PENALTY';
  assessed numeric;
  all_journals_match boolean;
BEGIN
  SELECT * INTO STRICT loan FROM loans
  WHERE organization_id = 1 AND id = 124 AND reference_number = 'NLS-000124'
    AND deleted_at IS NULL
  FOR UPDATE;

  LOCK TABLE journal_entries, journal_lines IN SHARE ROW EXCLUSIVE MODE;

  IF EXISTS (SELECT 1 FROM journal_entries WHERE organization_id = 1
             AND source_type = 'LEGACY_IMPORT_DATA_CORRECTION'
             AND source_id = source_key) THEN
    RAISE EXCEPTION 'Correction already exists for NLS-000124.';
  END IF;

  IF (loan.imported AND loan.status = 'ACTIVE'
      AND loan.maturity_date = DATE '2027-01-12'
      AND loan.outstanding_balance = 2000000
      AND loan.penalties_assessed = 60000 AND loan.penalties_paid = 0
      AND CURRENT_DATE < DATE '2027-01-16') IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Loan no longer matches the reviewed pre-grace snapshot.';
  END IF;

  SELECT id INTO STRICT penalty_account FROM chart_of_accounts
  WHERE organization_id = 1 AND code = '1175';
  SELECT id INTO STRICT income_account FROM chart_of_accounts
  WHERE organization_id = 1 AND code = '4100';

  SELECT SUM(receivable), BOOL_AND(valid)
  INTO assessed, all_journals_match
  FROM (
    SELECT SUM(jl.debit - jl.credit) FILTER (WHERE jl.account_id = penalty_account) AS receivable,
           je.source_type = 'PENALTY_ACCRUAL'
             AND je.entry_date < DATE '2027-01-16'
             AND je.source_id = '124-' || je.entry_date
             AND COUNT(*) = 2
             AND COUNT(*) FILTER (WHERE jl.account_id = penalty_account
                                  AND jl.debit > 0 AND jl.credit = 0) = 1
             AND COUNT(*) FILTER (WHERE jl.account_id = income_account
                                  AND jl.credit > 0 AND jl.debit = 0) = 1
             AND SUM(jl.debit - jl.credit) = 0 AS valid
    FROM journal_entries je
    JOIN journal_lines jl ON jl.journal_entry_id = je.id
    WHERE je.organization_id = 1 AND NOT COALESCE(je.reversed, false)
      AND je.recycle_loan_id IS NULL
      AND (je.reference = loan.reference_number OR je.source_id = 'LOAN:124'
           OR je.source_id LIKE 'LOAN:124:%'
           OR (je.source_type = 'PENALTY_ACCRUAL' AND je.source_id LIKE '124-%')
           OR (je.source_type = 'PAYMENT_RECEIVED' AND EXISTS (
               SELECT 1 FROM payment_transactions pt
               WHERE pt.organization_id = 1 AND pt.loan_id = 124
                 AND je.source_id IN ('PAYTX:' || pt.id, pt.installment_id::text))))
    GROUP BY je.id
    HAVING COUNT(*) FILTER (WHERE jl.account_id = penalty_account) > 0
  ) journals;

  IF assessed IS DISTINCT FROM 60000 OR all_journals_match IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Penalty journals do not match the reviewed RWF 60,000 pre-grace assessment.';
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
     loan.reference_number, 'Reverse premature penalty accrual before contract grace ended',
     current_user, false, COALESCE(loan.business_owner_only, false))
  RETURNING id INTO adjustment_id;

  INSERT INTO journal_lines (journal_entry_id, account_id, debit, credit, description)
  VALUES
    (adjustment_id, income_account, assessed, 0, 'Reverse premature penalty income'),
    (adjustment_id, penalty_account, 0, assessed, 'Reverse premature penalty receivable');

  UPDATE loans SET penalties_assessed = 0, updated_at = CURRENT_TIMESTAMP
  WHERE id = loan.id AND organization_id = loan.organization_id;

  RAISE NOTICE 'NLS-000124 penalty corrected by journal %.', adjustment_id;
END
$correction$;

SELECT reference_number, status, outstanding_balance, penalties_assessed, penalties_paid
FROM loans WHERE id = 124 AND organization_id = 1;

COMMIT;
