// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// One registry export for the convergent money module (C5.02-C5.05).

import atomicAuxiliaryFeeServices from "./credits/atomic-auxiliary-fee-service";
import controlledCashApplicationServices from "./controlled/controlled-cash-application-service";
import controlledProviderFinancialReadinessServices from "./controlled/controlled-provider-financial-readiness";
import controlledCashObservationAuthorityServices from "./controlled/controlled-cash-observation-authority";
import controlledProviderCollectionAuthorityServices from "./controlled/controlled-provider-collection-authority";
import legacyBankFeedbackServices from "./legacy-bank/legacy-bank-feedback-service";
import originalCashRecoveryPhases from "./refunds/original-cash-recovery-service";
import originalCashRecoveryServices from "./refunds/original-cash-recovery";
import originalCashRecoveryRead from "./refunds/original-cash-recovery-read";
import originalCashPartialPhases from "./refunds/original-cash-partial-service";
import originalCashPartialServices from "./refunds/original-cash-partial";
import originalCashUnassignedServices from "./refunds/original-cash-unassigned-service";
import legacyBankReplacementServices from "./legacy-bank/legacy-bank-replacement-service";
import legacyBankReaderRecoveryServices from "./legacy-bank/legacy-bank-reader-recovery";
import legacyBankCurrentServices from "./legacy-bank/legacy-bank-current-service";
import prorationPaymentReadServices from "@/modules/subscriptions/proration/proration-card-read-runtime";
import prorationPaymentReadRecoveryServices from "@/modules/subscriptions/proration/proration-card-read-recovery";
import legacyBankReadServices from "./legacy-bank/legacy-bank-read-service";
import creditDispositionServices from "./credits/credit-disposition";
import creditApplicationServices from "./credits/credit-application-service";
import commercialAttestationServices from "./merchant/commercial-attestations";
import agreementFeeServices from "./merchant/agreement-fee-service";
import principalAuthorityServices from "./principal-authority";
import invoiceServices from "./invoice-service";
import buyerMoneyErasureServices from "./buyer-money-erasure";
import originalRefundRepairServices from "./refunds/merchant-refund-privacy-repair";
export { onOriginalMerchantRefundEvidence } from "./refunds/merchant-refund-privacy-repair";
import merchantRefundBasisServices from "./refunds/merchant-refund-basis";
import originalRefundPhaseServices0 from "./refunds/merchant-refund-request";
import originalRefundPhaseServices1 from "./refunds/merchant-refund-dispatch";
import originalRefundPhaseServices2 from "./refunds/merchant-refund-observations";
import originalRefundPhaseServices3 from "./refunds/merchant-refund-execution";
import originalRefundPhaseServices4 from "./merchant/merchant-cash-return-service";
import controlledCashInspectionServices from "./controlled/controlled-cash-inspection-service";
import cashInspectionStopServices from "./merchant/merchant-cash-inspection-stop-service";
import originalRefundPhaseServices5 from "./merchant/merchant-subscription-disposition";
import originalRefundCurrentServices from "./refunds/merchant-refund-current-service";
import originalRefundProviderServices from "./refunds/merchant-refund-provider-events";
import bankReplacementServices from "./merchant/merchant-bank-replacement-service";
import marketPolicyServices from "./market-policy";
import merchantAllocationServices from "./merchant/merchant-allocations";
import merchantCollectionServices from "./merchant/merchant-collection";
import merchantPaymentObservationServices from "./merchant/merchant-payment-observations";
import merchantTaxServices from "./merchant/merchant-tax";
import merchantInvoiceScopeServices from "./merchant/merchant-invoice-scope";
import merchantPaymentReviewServices from "./merchant/merchant-payment-review";
import merchantPaymentRecoveryServices from "./merchant/merchant-payment-recovery";
import merchantPaymentRequestServices from "./merchant/merchant-payment-request";
import merchantPaymentDebtServices from "./merchant/merchant-payment-debt";
import merchantSubscriptionApplicationServices from "./merchant/merchant-subscription-application";
import originalSubscriptionCashServices from "@/modules/subscriptions/provider/provider-charge-services";
import originalSubscriptionScopeServices from "@/modules/subscriptions/provider/provider-webhook-scope";
import merchantTaxQuiescenceServices from "@/modules/subscriptions/merchant/merchant-tax-quiescence-services";
import atomicFeeReviewServices from "./controlled/controlled-atomic-fee-review";
import merchantFeeServices from "./merchant/merchant-fee-service";
import merchantFeeInvocationRuntimeServices from "./merchant/merchant-fee-invocation-runtime";
import merchantFeeInvocationRecoveryServices from "./merchant/merchant-fee-invocation-recovery";
import {siteMerchantTaxServices} from "./tax/merchant-tax-profiles";
import {siteMerchantTaxThresholds} from "./tax/merchant-tax-thresholds";
import {siteMerchantTaxExemptionServices} from "./tax/merchant-tax-exemptions";
import merchantSettlementServices from "./merchant/merchant-settlement";
import advancedMoneyServices from "./advanced-money-service";
import paymentProviderServices from "./payment-provider-service";
import posServices from "./pos-service";
import taxServices from "./tax/tax-service";
import customerServices from "./customer-service";

export { quoteTax } from "./tax/tax-service";

import briefingContributors from "@/modules/invoicing/briefing";

import recurringServices from "./recurring-service";
import demoServices from "./demo";
// Claims this module's room in the customer portal (C8.11). Imported for
// its side effect: core owns the registry so it never imports a module,
// and something has to make the claim at load time.
import "./portal";
// Revenue by place (§4.7, C9.08).
import "./reporting";
// The funnel stages this module answers for (§4.7, C9.07).
import "./funnel";

export default [
  ...atomicAuxiliaryFeeServices,
  ...controlledCashApplicationServices,
  ...controlledProviderFinancialReadinessServices,
  ...controlledCashObservationAuthorityServices,
  ...controlledProviderCollectionAuthorityServices,
  ...originalCashRecoveryPhases,
  ...originalCashRecoveryServices,
  ...originalCashRecoveryRead,
  ...originalCashPartialPhases,
  ...originalCashPartialServices,
  ...originalCashUnassignedServices,
  ...prorationPaymentReadServices,
  ...prorationPaymentReadRecoveryServices,
  ...commercialAttestationServices,
  ...principalAuthorityServices,
  ...agreementFeeServices,
  ...creditDispositionServices,
  ...creditApplicationServices,
  ...legacyBankReadServices,
  ...legacyBankCurrentServices,
  ...legacyBankReaderRecoveryServices,
  ...legacyBankReplacementServices,
  ...legacyBankFeedbackServices,
  ...buyerMoneyErasureServices,
  ...originalRefundRepairServices,
  ...merchantRefundBasisServices,
  ...originalRefundPhaseServices0,
  ...originalRefundPhaseServices1,
  ...originalRefundPhaseServices2,
  ...originalRefundPhaseServices3,
  ...originalRefundPhaseServices4,
  ...cashInspectionStopServices,
  ...controlledCashInspectionServices,
  ...originalRefundPhaseServices5,
  ...originalRefundCurrentServices,
  ...originalRefundProviderServices,
  ...bankReplacementServices,
  ...marketPolicyServices,
  ...merchantAllocationServices,
  ...merchantCollectionServices,
  ...merchantPaymentObservationServices,
  ...merchantFeeServices,
  ...atomicFeeReviewServices,
  ...merchantFeeInvocationRuntimeServices,
  ...merchantFeeInvocationRecoveryServices,
  ...merchantPaymentReviewServices,
  ...merchantPaymentRecoveryServices,
  ...merchantPaymentRequestServices,
  ...merchantPaymentDebtServices,
  ...merchantSubscriptionApplicationServices,
  ...merchantInvoiceScopeServices,
  ...merchantTaxServices,
  ...originalSubscriptionCashServices,
  ...originalSubscriptionScopeServices,
  ...merchantTaxQuiescenceServices,
  ...siteMerchantTaxServices,
  siteMerchantTaxThresholds,
  ...siteMerchantTaxExemptionServices,
  ...merchantSettlementServices,
  ...demoServices,
  ...recurringServices,
  ...briefingContributors,
  ...taxServices,
  ...invoiceServices,
  ...advancedMoneyServices,
  ...paymentProviderServices,
  ...posServices,
  ...customerServices,
];
