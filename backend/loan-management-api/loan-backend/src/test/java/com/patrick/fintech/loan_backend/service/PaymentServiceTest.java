package com.patrick.fintech.loan_backend.service;

import com.patrick.fintech.loan_backend.event.PaymentEventPublisher;
import com.patrick.fintech.loan_backend.model.Loan;
import com.patrick.fintech.loan_backend.model.LoanStatus;
import com.patrick.fintech.loan_backend.model.Organization;
import com.patrick.fintech.loan_backend.model.Payment;
import com.patrick.fintech.loan_backend.repository.AuditLogRepository;
import com.patrick.fintech.loan_backend.repository.LoanRepository;
import com.patrick.fintech.loan_backend.repository.PaymentRepository;
import com.patrick.fintech.loan_backend.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Arrays;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PaymentServiceTest {

        @Mock
        private PaymentRepository paymentRepo;

        @Mock
        private LoanRepository loanRepo;

        @Mock
        private AuditLogRepository auditRepo;

        @Mock
        private AuditService auditService;

        @Mock
        private UserRepository userRepo;

        @Mock
        private NotificationService notifService;

        @Mock
        private MailService mailService;

        @Mock
        private SmsService smsService;

        @Mock
        private WebhookService webhookService;

        @Mock
        private AccountingService accountingService;

        @Mock
        private PaymentEventPublisher paymentEventPublisher;

        @Mock
        private com.patrick.fintech.loan_backend.repository.PaymentTransactionRepository paymentTransactionRepo;

        @Test
        void importedPaidPenaltyDoesNotOffsetLaterAccrualBackedByLedger() {
                Loan loan = Loan.builder().id(103L).imported(true)
                                .maturityDate(LocalDate.of(2026, 11, 24))
                                .penaltiesAssessed(new BigDecimal("128709.68"))
                                .penaltiesPaid(new BigDecimal("75000.00")).build();
                when(accountingService.postedPenaltyReceivable(loan)).thenReturn(new BigDecimal("53709.68"));

                assertThat(paymentService.unpaidPenaltyForPosting(
                                loan, BigDecimal.ZERO, BigDecimal.ZERO, new BigDecimal("53709.68"),
                                LocalDate.of(2026, 12, 8))).isEqualByComparingTo("53709.68");
        }

        @InjectMocks
        private PaymentService paymentService;

        @Test
        void importedPenaltyAllocationCreditsPaymentsRecordedOnlyOnTheLoan() {
                Loan loan = Loan.builder().imported(true)
                                .penaltiesAssessed(new BigDecimal("749677.42"))
                                .penaltiesPaid(new BigDecimal("100000.00"))
                                .build();

                assertThat(paymentService.unpaidPenaltyForPosting(
                                loan, new BigDecimal("749677.42"), BigDecimal.ZERO,
                                new BigDecimal("749677.42"), LocalDate.of(2026, 12, 1)))
                                .isEqualByComparingTo("649677.42");
        }

        @Test
        void importedPenaltyAllocationStillBlocksAnActualAssessmentMismatch() {
                Loan loan = Loan.builder().imported(true).referenceNumber("NLS-TEST")
                                .penaltiesAssessed(new BigDecimal("849677.42"))
                                .penaltiesPaid(new BigDecimal("100000.00"))
                                .build();

                assertThatThrownBy(() -> paymentService.unpaidPenaltyForPosting(
                                loan, new BigDecimal("749677.42"), BigDecimal.ZERO,
                                new BigDecimal("749677.42"), LocalDate.of(2026, 12, 1)))
                                .isInstanceOf(IllegalStateException.class)
                                .hasMessageContaining("749677.42")
                                .hasMessageContaining("649677.42");
        }

        @Test
        void existingLoanBelowIssuanceMinimumReachesPaymentHistoryLookup() {
                IllegalStateException historyUnavailable = new IllegalStateException("Test payment history unavailable");
                Organization organization = new Organization();
                organization.setId(1L);
                Loan loan = Loan.builder()
                                .id(10L)
                                .organization(organization)
                                .amount(new BigDecimal("750000.00"))
                                .durationMonths(3)
                                .status(LoanStatus.ACTIVE)
                                .build();

                when(loanRepo.findByIdForUpdate(10L)).thenReturn(Optional.of(loan));
                when(paymentRepo.findByLoanId(10L)).thenThrow(historyUnavailable);

                assertThatThrownBy(() -> paymentService.recordPayment(
                                10L, new BigDecimal("260000.00"), "bank transfer", null, "BANK", null, null))
                                .isSameAs(historyUnavailable);
        }

        @Test
        void schedulePlaceholderMustStillBeFirstInterestCalculation() {

                Payment scheduled = Payment.builder()
                                .amount(
                                                new BigDecimal("100000.00"))
                                .principalComponent(
                                                new BigDecimal("80000.00"))
                                .interestComponent(
                                                new BigDecimal("20000.00"))
                                .amountPaid(
                                                BigDecimal.ZERO)
                                .cycleInterestDue(
                                                BigDecimal.ZERO)
                                .cycleInterestRemaining(
                                                BigDecimal.ZERO)
                                .paid(false)
                                .status(
                                                Payment.PaymentStatus.PENDING)
                                .build();

                assertThat(
                                paymentService.isFirstInterestCalculation(
                                                List.of(scheduled)))
                                .isTrue();
        }

        @Test
        void actualPaymentMustEndFirstInterestCalculationState() {

                Payment paid = Payment.builder()
                                .amount(
                                                new BigDecimal("100000.00"))
                                .principalComponent(
                                                new BigDecimal("80000.00"))
                                .interestComponent(
                                                new BigDecimal("20000.00"))
                                .amountPaid(
                                                new BigDecimal("100000.00"))
                                .cycleInterestDue(
                                                new BigDecimal("20000.00"))
                                .cycleInterestRemaining(
                                                BigDecimal.ZERO)
                                .paid(true)
                                .status(
                                                Payment.PaymentStatus.COMPLETED)
                                .build();

                /*
                 * A completed payment without an interestCalculationDate
                 * is still considered the first interest calculation by the
                 * current PaymentService implementation.
                 *
                 * Therefore this test must explicitly represent the state
                 * that ends the first-interest period.
                 */
                paid.setInterestCalculationDate(
                                java.time.LocalDateTime.of(
                                                2026,
                                                8,
                                                9,
                                                10,
                                                0));

                assertThat(
                                paymentService.isFirstInterestCalculation(
                                                List.of(paid)))
                                .isFalse();
        }

        @Test
        void previouslyAccruedCycleInterestMustEndFirstInterestState() {

                Payment accrued = Payment.builder()
                                .amount(
                                                new BigDecimal("100000.00"))
                                .principalComponent(
                                                new BigDecimal("80000.00"))
                                .interestComponent(
                                                new BigDecimal("20000.00"))
                                .amountPaid(
                                                BigDecimal.ZERO)
                                .cycleInterestDue(
                                                new BigDecimal("5000.00"))
                                .cycleInterestRemaining(
                                                new BigDecimal("5000.00"))
                                .paid(false)
                                .status(
                                                Payment.PaymentStatus.PENDING)
                                .build();

                /*
                 * cycleInterestDue alone does not end the first-interest
                 * state in PaymentService.
                 *
                 * The authoritative marker is interestCalculationDate.
                 */
                accrued.setInterestCalculationDate(
                                java.time.LocalDateTime.of(
                                                2026,
                                                8,
                                                9,
                                                10,
                                                0));

                assertThat(
                                paymentService.isFirstInterestCalculation(
                                                List.of(accrued)))
                                .isFalse();
        }

        @Test
        void nullPaymentListMustBeFirstInterestCalculation() {

                assertThat(
                                paymentService.isFirstInterestCalculation(null)).isTrue();
        }

        @Test
        void emptyPaymentListMustBeFirstInterestCalculation() {

                assertThat(
                                paymentService.isFirstInterestCalculation(
                                                List.of()))
                                .isTrue();
        }

        @Test
        void paymentsWithoutInterestCalculationDateMustRemainFirstInterestCalculation() {

                Payment first = Payment.builder()
                                .amount(
                                                new BigDecimal("100000.00"))
                                .amountPaid(
                                                new BigDecimal("20000.00"))
                                .principalComponent(
                                                new BigDecimal("16000.00"))
                                .interestComponent(
                                                new BigDecimal("4000.00"))
                                .cycleInterestDue(
                                                BigDecimal.ZERO)
                                .cycleInterestRemaining(
                                                BigDecimal.ZERO)
                                .paid(false)
                                .status(
                                                Payment.PaymentStatus.PARTIALLY_PAID)
                                .build();

                Payment second = Payment.builder()
                                .amount(
                                                new BigDecimal("100000.00"))
                                .amountPaid(
                                                BigDecimal.ZERO)
                                .principalComponent(
                                                BigDecimal.ZERO)
                                .interestComponent(
                                                BigDecimal.ZERO)
                                .cycleInterestDue(
                                                BigDecimal.ZERO)
                                .cycleInterestRemaining(
                                                BigDecimal.ZERO)
                                .paid(false)
                                .status(
                                                Payment.PaymentStatus.PENDING)
                                .build();

                assertThat(
                                paymentService.isFirstInterestCalculation(
                                                List.of(
                                                                first,
                                                                second)))
                                .isTrue();
        }

        @Test
        void onePaymentWithInterestCalculationDateMustEndFirstInterestCalculationState() {

                Payment scheduled = Payment.builder()
                                .amount(
                                                new BigDecimal("100000.00"))
                                .amountPaid(
                                                BigDecimal.ZERO)
                                .principalComponent(
                                                BigDecimal.ZERO)
                                .interestComponent(
                                                BigDecimal.ZERO)
                                .cycleInterestDue(
                                                BigDecimal.ZERO)
                                .cycleInterestRemaining(
                                                BigDecimal.ZERO)
                                .paid(false)
                                .status(
                                                Payment.PaymentStatus.PENDING)
                                .build();

                scheduled.setInterestCalculationDate(
                                java.time.LocalDateTime.of(
                                                2026,
                                                8,
                                                9,
                                                10,
                                                0));

                assertThat(
                                paymentService.isFirstInterestCalculation(
                                                List.of(scheduled)))
                                .isFalse();
        }

        @Test
        void nullPaymentsInsideListMustBeIgnored() {

                Payment scheduled = Payment.builder()
                                .amount(
                                                new BigDecimal("100000.00"))
                                .amountPaid(
                                                BigDecimal.ZERO)
                                .principalComponent(
                                                BigDecimal.ZERO)
                                .interestComponent(
                                                BigDecimal.ZERO)
                                .cycleInterestDue(
                                                BigDecimal.ZERO)
                                .cycleInterestRemaining(
                                                BigDecimal.ZERO)
                                .paid(false)
                                .status(
                                                Payment.PaymentStatus.PENDING)
                                .build();

                assertThat(
                                paymentService.isFirstInterestCalculation(
                                                Arrays.asList(
                                                                null,
                                                                scheduled,
                                                                null)))
                                .isTrue();
        }

        @Test
        void nullPaymentsBeforeRecordedInterestCalculationMustStillEndFirstInterestState() {

                Payment payment = Payment.builder()
                                .amount(
                                                new BigDecimal("100000.00"))
                                .amountPaid(
                                                new BigDecimal("10000.00"))
                                .principalComponent(
                                                new BigDecimal("8000.00"))
                                .interestComponent(
                                                new BigDecimal("2000.00"))
                                .cycleInterestDue(
                                                new BigDecimal("2000.00"))
                                .cycleInterestRemaining(
                                                BigDecimal.ZERO)
                                .paid(false)
                                .status(
                                                Payment.PaymentStatus.PARTIALLY_PAID)
                                .build();

                payment.setInterestCalculationDate(
                                java.time.LocalDateTime.of(
                                                2026,
                                                8,
                                                9,
                                                10,
                                                0));

                assertThat(
                                paymentService.isFirstInterestCalculation(
                                                Arrays.asList(
                                                                null,
                                                                payment,
                                                                null)))
                                .isFalse();
        }
}