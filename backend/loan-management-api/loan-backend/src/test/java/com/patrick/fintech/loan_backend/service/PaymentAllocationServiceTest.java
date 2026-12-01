package com.patrick.fintech.loan_backend.service;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

class PaymentAllocationServiceTest {

    private final PaymentAllocationService service = new PaymentAllocationService();

    @Test
    void maturedLoanWithSettledFeesPaysPenaltyBeforePrincipal() {
        LocalDate date = LocalDate.of(2026, 12, 1);
        BigDecimal penalty = new BigDecimal("649677.42");
        BigDecimal principal = new BigDecimal("1000000.00");

        var partial = service.allocateDueInstallments(new BigDecimal("300000.00"),
                penalty, BigDecimal.ZERO, principal, date, List.of()).total();
        assertEquals(new BigDecimal("300000.00"), partial.penalty());
        assertEquals(new BigDecimal("349677.42"), penalty.subtract(partial.penalty()));
        assertEquals(new BigDecimal("0.00"), partial.principal());

        var larger = service.allocateDueInstallments(new BigDecimal("700000.00"),
                penalty, BigDecimal.ZERO, principal, date, List.of()).total();
        assertEquals(penalty, larger.penalty());
        assertEquals(new BigDecimal("50322.58"), larger.principal());
        assertEquals(new BigDecimal("0.00"), larger.interest());
        assertEquals(new BigDecimal("0.00"), larger.managementFee());
    }

    @Test
    void allocatesPaymentInContractualOrderWithoutCapitalizingFeesOrPenalty() {
        PaymentAllocationService.Allocation result = service.allocate(
                new BigDecimal("1200000.00"),
                new BigDecimal("50000.00"),
                new BigDecimal("100000.00"),
                new BigDecimal("100000.00"),
                new BigDecimal("100000.00"),
                new BigDecimal("500000.00"));

        assertEquals(new BigDecimal("100000.00"), result.interest());
        assertEquals(new BigDecimal("100000.00"), result.managementFee());
        assertEquals(new BigDecimal("500000.00"), result.principal());
        assertEquals(new BigDecimal("100000.00"), result.extensionFee());
        assertEquals(new BigDecimal("50000.00"), result.penalty());
        assertEquals(new BigDecimal("350000.00"), result.overpayment());

        BigDecimal totalAllocated = result.interest()
                .add(result.managementFee())
                .add(result.principal())
                .add(result.extensionFee())
                .add(result.penalty())
                .add(result.overpayment());
        assertEquals(new BigDecimal("1200000.00"), totalAllocated);
    }

    @Test
    void partialPaymentSettlesPenaltyThenSplitsTheRemainderEqually() {
        PaymentAllocationService.Allocation result = service.allocate(
                new BigDecimal("125.00"),
                new BigDecimal("30.00"),
                new BigDecimal("40.00"),
                new BigDecimal("50.00"),
                new BigDecimal("50.00"),
                new BigDecimal("500.00"));

        assertEquals(new BigDecimal("47.50"), result.interest());
        assertEquals(new BigDecimal("47.50"), result.managementFee());
        assertEquals(new BigDecimal("0.00"), result.principal());
        assertEquals(new BigDecimal("0.00"), result.extensionFee());
        assertEquals(new BigDecimal("30.00"), result.penalty());
        assertEquals(new BigDecimal("0.00"), result.overpayment());
    }

    @Test
    void oddCentGoesToInterestWhenBothChargesAreDue() {
        var result = service.allocate(new BigDecimal("100.01"), new BigDecimal("20.00"), null,
                new BigDecimal("100.00"), new BigDecimal("100.00"), new BigDecimal("500.00"));
        assertEquals(new BigDecimal("40.01"), result.interest());
        assertEquals(new BigDecimal("40.00"), result.managementFee());
    }

    @Test
    void redirectsAnUnusedShareToTheOtherChargeBeforePrincipal() {
        var result = service.allocate(new BigDecimal("95.01"), null, null,
                new BigDecimal("100.00"), new BigDecimal("20.00"), new BigDecimal("500.00"));
        assertEquals(new BigDecimal("75.01"), result.interest());
        assertEquals(new BigDecimal("20.00"), result.managementFee());
        assertEquals(new BigDecimal("0.00"), result.principal());
    }

    @Test
    void nullAndNegativeInputsCannotCreateNegativeAllocations() {
        PaymentAllocationService.Allocation result = service.allocate(
                new BigDecimal("-1.00"),
                new BigDecimal("-2.00"),
                null,
                new BigDecimal("10.00"),
                new BigDecimal("10.00"),
                new BigDecimal("10.00"));

        assertEquals(new BigDecimal("0.00"), result.interest());
        assertEquals(new BigDecimal("0.00"), result.managementFee());
        assertEquals(new BigDecimal("0.00"), result.principal());
        assertEquals(new BigDecimal("0.00"), result.extensionFee());
        assertEquals(new BigDecimal("0.00"), result.penalty());
        assertEquals(new BigDecimal("0.00"), result.overpayment());
    }
    @Test
    void splitsAcrossAllDueMonthsBeforePrincipal() {
        LocalDate paymentDate = LocalDate.of(2026, 11, 19);
        BigDecimal monthCharge = new BigDecimal("3150000.00");
        var first = new PaymentAllocationService.InstallmentDue(
                1, paymentDate.minusMonths(2), monthCharge, monthCharge);
        var second = new PaymentAllocationService.InstallmentDue(
                2, paymentDate.minusMonths(1), monthCharge, monthCharge);
        var future = new PaymentAllocationService.InstallmentDue(
                3, paymentDate.plusDays(1), monthCharge, monthCharge);

        var result = service.allocateDueInstallments(new BigDecimal("12100000.00"),
                new BigDecimal("5583333.33"), BigDecimal.ZERO, new BigDecimal("33500000.00"),
                paymentDate, List.of(future, second, first));

        assertEquals(new BigDecimal("5583333.33"), result.total().penalty());
        assertEquals(new BigDecimal("3258333.33"), result.total().managementFee());
        assertEquals(new BigDecimal("3258333.34"), result.total().interest());
        assertEquals(new BigDecimal("0.00"), result.total().principal());
        assertEquals(List.of(
                new PaymentAllocationService.InstallmentAllocation(1, monthCharge, monthCharge),
                new PaymentAllocationService.InstallmentAllocation(2, new BigDecimal("108333.33"), new BigDecimal("108333.34"))),
                result.installments());
    }
}
