package com.patrick.fintech.loan_backend.service;

import com.patrick.fintech.loan_backend.util.FinancialPolicy;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.assertEquals;

class FinancialPolicyTest {

        @Test
        void historicalPenaltyCanBeReplayedAfterPrincipalIsPaidOff() {
                LocalDate first = LocalDate.of(2026, 11, 18);
                BigDecimal penalty = FinancialPolicy.historicalDailyPenalty(
                                BigDecimal.ZERO, first, first.plusDays(2), new BigDecimal("10"),
                                date -> date.isBefore(first.plusDays(2)) ? new BigDecimal("5000000") : BigDecimal.ZERO);
                org.junit.jupiter.api.Assertions.assertEquals(new BigDecimal("33333.33"), penalty);
        }

        @Test
        void platformRatesAreCentralized() {
                assertEquals(
                                new BigDecimal("5.00"),
                                FinancialPolicy.MONTHLY_INTEREST_RATE);

                assertEquals(
                                new BigDecimal("5.00"),
                                FinancialPolicy.MONTHLY_MANAGEMENT_FEE_RATE);

                assertEquals(
                                new BigDecimal("2.00"),
                                FinancialPolicy.APPLICATION_FEE_RATE);

                assertEquals(
                                new BigDecimal("15.00"),
                                FinancialPolicy.MONTHLY_PENALTY_RATE);

                /*
                 * Compatibility alias intentionally remains equal to the monthly
                 * penalty rate. It does NOT mean that 15% is charged every day.
                 */
                assertEquals(
                                FinancialPolicy.MONTHLY_PENALTY_RATE,
                                FinancialPolicy.DAILY_PENALTY_RATE);

                assertEquals(
                                3,
                                FinancialPolicy.PENALTY_GRACE_DAYS);

                assertEquals(
                                new BigDecimal("5.00"),
                                FinancialPolicy.EXTENSION_FEE_RATE);
        }

        @Test
        void fivePercentMonthlyRateOnTenMillionIsFiveHundredThousandForA31DayMonth() {
                BigDecimal principal = new BigDecimal("10000000.00");

                BigDecimal monthlyAmount = principal
                                .multiply(FinancialPolicy.MONTHLY_MANAGEMENT_FEE_RATE)
                                .divide(new BigDecimal("100"));

                assertEquals(
                                new BigDecimal("500000.00"),
                                monthlyAmount.setScale(2));

                BigDecimal combinedMonthlyRate = FinancialPolicy.MONTHLY_INTEREST_RATE
                                .add(FinancialPolicy.MONTHLY_MANAGEMENT_FEE_RATE);

                assertEquals(
                                new BigDecimal("10.00"),
                                combinedMonthlyRate);
        }

        @Test
        void scheduledMonthlyChargeIsExactlyFivePercentOfOpeningPrincipal() {
                BigDecimal principal = new BigDecimal("10000000.00");

                assertEquals(
                                new BigDecimal("500000.00"),
                                FinancialPolicy.accrueScheduledMonthly(
                                                principal,
                                                FinancialPolicy.MONTHLY_INTEREST_RATE));

                assertEquals(
                                new BigDecimal("500000.00"),
                                FinancialPolicy.accrueScheduledMonthly(
                                                principal,
                                                FinancialPolicy.MONTHLY_MANAGEMENT_FEE_RATE));
        }

        @Test
        void sixMonthDecliningPrincipalScheduleProduces1750000PerFivePercentCharge() {
                BigDecimal balance = new BigDecimal("10000000.00");

                BigDecimal totalInterest = BigDecimal.ZERO;

                for (int installment = 1; installment <= 6; installment++) {
                        BigDecimal principalComponent = installment == 6
                                        ? balance
                                        : balance.divide(
                                                        new BigDecimal(7 - installment),
                                                        16,
                                                        java.math.RoundingMode.HALF_UP);

                        totalInterest = totalInterest.add(
                                        FinancialPolicy.accrueScheduledMonthly(
                                                        balance,
                                                        FinancialPolicy.MONTHLY_INTEREST_RATE));

                        balance = balance.subtract(principalComponent);
                }

                assertEquals(
                                new BigDecimal("1750000.00"),
                                totalInterest.setScale(
                                                2,
                                                java.math.RoundingMode.HALF_UP));
        }

        @Test
        void threeMonthLoanCalculatesInterestAndManagementFeeOnDecliningOutstandingPrincipal() {
                BigDecimal balance = new BigDecimal("10000000.00");

                BigDecimal totalInterest = BigDecimal.ZERO;

                BigDecimal totalManagementFee = BigDecimal.ZERO;

                for (int installment = 1; installment <= 3; installment++) {
                        FinancialPolicy.ScheduleLine line = FinancialPolicy.contractualScheduleLine(
                                        balance,
                                        3 - installment + 1,
                                        FinancialPolicy.MONTHLY_INTEREST_RATE,
                                        FinancialPolicy.MONTHLY_MANAGEMENT_FEE_RATE);

                        totalInterest = totalInterest.add(line.interest());

                        totalManagementFee = totalManagementFee.add(line.managementFee());

                        balance = line.remainingBalance();
                }

                assertEquals(
                                new BigDecimal("1000000.00"),
                                totalInterest);

                assertEquals(
                                new BigDecimal("1000000.00"),
                                totalManagementFee);

                assertEquals(
                                new BigDecimal("0.00"),
                                balance);
        }

        @Test
        void contractualMonthlyInterestDoesNotDependOnCalendarDayCount() {
                BigDecimal january = FinancialPolicy.contractualMonthlyCharge(
                                new BigDecimal("5000000.00"),
                                FinancialPolicy.MONTHLY_INTEREST_RATE);

                BigDecimal february = FinancialPolicy.contractualMonthlyCharge(
                                new BigDecimal("5000000.00"),
                                FinancialPolicy.MONTHLY_INTEREST_RATE);

                assertEquals(
                                new BigDecimal("250000.00"),
                                january);

                assertEquals(
                                new BigDecimal("250000.00"),
                                february);
        }

        @Test
        void penaltyHasThreeDayGraceAndThenChargesFifteenPercentPerMonthProratedDaily() {
                BigDecimal principal = new BigDecimal("1000000.00");

                LocalDate firstChargeableDate = LocalDate.of(2026, 1, 5);

                assertEquals(
                                new BigDecimal("0.00"),
                                FinancialPolicy.dailyPenalty(
                                                principal,
                                                3,
                                                FinancialPolicy.MONTHLY_PENALTY_RATE,
                                                firstChargeableDate));

                /*
                 * January has 31 calendar days.
                 *
                 * Monthly penalty = 15%
                 * Daily fraction = 15% / 31
                 *
                 * One chargeable day:
                 * 1,000,000 × 0.15 / 31 = 4,838.709677...
                 * HALF_UP = 4,838.71
                 */
                assertEquals(
                                new BigDecimal("4838.71"),
                                FinancialPolicy.dailyPenalty(
                                                principal,
                                                4,
                                                FinancialPolicy.MONTHLY_PENALTY_RATE,
                                                firstChargeableDate));

                /*
                 * Three chargeable days:
                 * 3 × 4,838.709677... = 14,516.129032...
                 * HALF_UP = 14,516.13
                 */
                assertEquals(
                                new BigDecimal("14516.13"),
                                FinancialPolicy.dailyPenalty(
                                                principal,
                                                6,
                                                FinancialPolicy.MONTHLY_PENALTY_RATE,
                                                firstChargeableDate));
        }

        @Test
        void applicationFeeIsOneTimeAndExtensionFeeIsBasedOnOutstandingPrincipal() {
                assertEquals(
                                new BigDecimal("20000.00"),
                                FinancialPolicy.applicationFee(
                                                new BigDecimal("1000000.00")));

                assertEquals(
                                new BigDecimal("50000.00"),
                                FinancialPolicy.extensionFee(
                                                new BigDecimal("1000000.00")));
        }

        @Test
        void fiveMillionLoanHas250kInterestAnd250kManagementFeePerMonth() {
                BigDecimal principal = new BigDecimal("5000000.00");

                BigDecimal interest = FinancialPolicy.contractualMonthlyCharge(
                                principal,
                                FinancialPolicy.MONTHLY_INTEREST_RATE);

                BigDecimal managementFee = FinancialPolicy.contractualMonthlyCharge(
                                principal,
                                FinancialPolicy.MONTHLY_MANAGEMENT_FEE_RATE);

                assertEquals(
                                new BigDecimal("250000.00"),
                                interest);

                assertEquals(
                                new BigDecimal("250000.00"),
                                managementFee);

                assertEquals(
                                new BigDecimal("500000.00"),
                                interest.add(managementFee));
        }

        @Test
        void historicalPenaltyUsesThePrincipalBalanceThatExistedOnEachChargeableDay() {
                LocalDate firstChargeable = LocalDate.of(2026, 1, 5);

                LocalDate asOf = LocalDate.of(2026, 1, 7);

                /*
                 * Historical principal:
                 *
                 * Jan 5 -> RWF 1,000,000
                 * Jan 6 -> RWF 700,000
                 * Jan 7 -> RWF 700,000
                 *
                 * The Function-based API allows the production calculation to
                 * determine the principal that existed on each individual
                 * chargeable date.
                 */
                BigDecimal penalty = FinancialPolicy.historicalDailyPenalty(
                                new BigDecimal("700000.00"),
                                firstChargeable,
                                asOf,
                                FinancialPolicy.MONTHLY_PENALTY_RATE,
                                date -> {
                                        if (date.equals(LocalDate.of(2026, 1, 5))) {
                                                return new BigDecimal("1000000.00");
                                        }

                                        if (date.equals(LocalDate.of(2026, 1, 6))
                                                        || date.equals(LocalDate.of(2026, 1, 7))) {
                                                return new BigDecimal("700000.00");
                                        }

                                        return new BigDecimal("700000.00");
                                });

                /*
                 * Jan 5:
                 * 1,000,000 × 15% / 31 = 4,838.709677...
                 *
                 * Jan 6:
                 * 700,000 × 15% / 31 = 3,387.096774...
                 *
                 * Jan 7:
                 * 700,000 × 15% / 31 = 3,387.096774...
                 *
                 * Total = 11,612.903225...
                 * HALF_UP = 11,612.90
                 */
                assertEquals(
                                new BigDecimal("11612.90"),
                                penalty);
        }
}
