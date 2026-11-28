const chapters = [
  {
    title: "Set up the organization and staff",
    explanation: "Administrators set up staff accounts and roles. Each person signs in with their own account and completes any verification requested. Permissions determine who can enter a record, approve it, or carry out a financial action.",
    verify: "Open Users & Roles to review access. In Loan Products, verify the approved terms, rates, and fees before staff use a product.",
  },
  {
    title: "Set up the account that handles loan cash",
    explanation: "If the same real bank account sends disbursements and receives repayments, link it to GL 1000 in Accounting → Bank Accounts. Use an internal label such as Main Loan Bank. The link uses existing ledger entries and creates no opening journal.",
    verify: "Check that the account shows GL 1000. Use the bank statement to verify the recorded balance. Record funding or transfers only when supported by actual movements.",
  },
  {
    title: "Register the borrower and submit the application",
    explanation: "Borrowers can apply through the public site and track their application with their reference and registered phone number. Staff can find or register a borrower and create a loan application in the dashboard. The borrower profile holds identity details, while the loan record holds the amount, product, terms, documents, and decisions.",
    verify: "Check for an existing borrower first. Review the application reference, required documents, requested amount, and loan terms before handing it over for approval.",
  },
  {
    title: "Approve, document, and disburse the loan",
    explanation: "An authorized reviewer checks the application and contractual pricing and records a decision. Follow the agreement and document steps shown on the loan. An authorized disbursement user records the release using the actual date and method. Posting records the principal owed and the cash paid out. A fee withheld at payout can make the amount received by the borrower smaller than the principal.",
    verify: "Check the loan status and repayment schedule, then match the cash payout in Accounting to evidence of the transfer. If the posting period is closed, have an authorized accountant review the actual transaction date.",
  },
  {
    title: "Record and verify repayments",
    explanation: "For a manual receipt, staff select the loan in Payments and submit the amount, method, and transaction reference. The Business Owner compares it with the bank or collection record before approving or rejecting it. A pending or rejected request leaves balances unchanged. Approval posts the receipt and applies the system’s allocation rules to the amounts due.",
    verify: "Check the posted payment and its allocation, the updated loan balance, and the matching cash journal. If a provider payment is awaiting confirmation, check its status before recording another receipt.",
  },
  {
    title: "Manage collections and close out the loan",
    explanation: "The loan schedule shows what is due and when. Use Collections to review overdue accounts and record follow-up. When the borrower has settled the loan, check its status and outstanding components. Use the appropriate correction or amendment workflow if the records need to change.",
    verify: "Compare the schedule, posted receipts, and remaining principal, interest, fees, and penalties. Check why any amount is still due before treating the loan as settled.",
  },
  {
    title: "Record expenses, funding, and transfers",
    explanation: "Use Expenses for costs such as rent or salaries. The category explains what the company paid for, and the payment account identifies which bank or cash account paid. Use the relevant Accounting action for actual funding or transfers between company accounts. Historical imports and accounting corrections have separate procedures and approval requirements.",
    verify: "Match the expense to its receipt or invoice and the money movement to the account that actually paid. Use an approved correcting journal when posted figures need correction.",
  },
  {
    title: "Reconcile the books and read the reports",
    explanation: "Trial Balance compares total debits and credits. Balance Sheet shows balances on a date. Profit & Loss shows recognized income and expenses during a period. Cash Flow shows money in and out during the period. Loan Portfolio shows what borrowers owe, which can include amounts scheduled for later.",
    verify: "Use the same dates and portfolio scope when comparing Accounting, General Reports, and BNR. Explain differences in definitions and match recorded cash to bank statements before relying on it.",
  },
  {
    title: "Review approvals, changes, and deleted records",
    explanation: "Use the approval history and Audit Log to see who acted and when. The Business Owner can review supported loan corrections and is the only role that can delete loans, restore eligible loans, or delete staff users. Deleted records go through recycle-bin controls.",
    verify: "Review the reason, supporting record, and resulting journal or record status. If an action is missing, ask your administrator to confirm your role and the record’s current status.",
  },
];

export default function SystemWalkthrough() {
  return (
    <details className="rounded-xl border border-[#E6D6A0] bg-white">
      <summary className="cursor-pointer rounded-xl px-5 py-4 font-semibold text-[#0B1F3A] focus-visible:outline focus-visible:outline-2">
        How the system works from start to finish
      </summary>
      <div className="space-y-6 border-t border-slate-100 px-5 py-5 text-sm leading-6 text-slate-700">
        <p>Follow the order below to see how the borrower record, loan, bank activity, and reports fit together. Use the learning paths for instructions on individual screens.</p>
        <ol className="list-decimal space-y-5 pl-5">
          {chapters.map(({ title, explanation, verify }) => (
            <li key={title} className="pl-1">
              <h3 className="font-semibold text-slate-950">{title}</h3>
              <p className="mt-1">{explanation}</p>
              <p className="mt-1"><strong>What to check</strong> — {verify}</p>
            </li>
          ))}
        </ol>
        <div className="rounded-lg bg-slate-50 p-4">
          <h3 className="font-semibold text-slate-950">Example of a loan and its first repayment</h3>
          <p className="mt-1">For an illustrative RWF 1,000,000 loan with no fee withheld, posting the disbursement adds RWF 1,000,000 to principal owed and records RWF 1,000,000 in cash out. If the borrower later sends RWF 200,000, approval records RWF 200,000 in cash in. The principal falls only by the part allocated to principal. The payment details show how the receipt was split.</p>
        </div>
      </div>
    </details>
  );
}
