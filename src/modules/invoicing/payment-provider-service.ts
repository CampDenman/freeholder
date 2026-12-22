// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0

import {
  listPaymentDisputes,
  listPaymentProviders,
  processPaymentProviderEvents,
  reconcilePaymentProviders,
  retainMerchantProviderEvent,
} from "./payment-provider/events";
import {
  applyPaymentCheckout,
  beginPaymentCheckout,
  claimPaymentCheckout,
  completePaymentCheckout,
  inspectMerchantPayment,
  providerPaymentSource,
  recordOfflinePayment,
  recordProviderPaymentResult,
} from "./payment-provider/checkout";
import {
  claimProviderRefund,
  recordOfflineRefund,
  recordProviderRefundCaller,
  recordProviderRefundResult,
  submitProviderRefund,
} from "./payment-provider/refunds";
import {
  applySavedPaymentMethodRevocation,
  getPayment,
  listPayments,
  listSavedPaymentMethods,
  revokeSavedPaymentMethod,
  savedPaymentMethodSource,
} from "./payment-provider/methods-queries";

export { providerEvent } from "./payment-provider/shared";
export {
  retainMerchantProviderEvent,
  retainPaymentProviderEvidence,
  processPaymentProviderEvents,
  listPaymentProviders,
  listPaymentDisputes,
  reconcilePaymentProviders,
} from "./payment-provider/events";
export {
  definitiveRefusal,
  refundRefusalCode,
  assertRetryableAttempt,
  refundNeedsReview,
  refundRefusalMessage,
} from "./payment-provider/refusals";
export {
  claimPaymentCheckout,
  applyPaymentCheckout,
  providerPaymentSource,
  recordProviderPaymentResult,
  beginPaymentCheckout,
  completePaymentCheckout,
  inspectMerchantPayment,
  recordOfflinePayment,
} from "./payment-provider/checkout";
export {
  claimProviderRefund,
  recordProviderRefundCaller,
  persistProviderRefundCaller,
  recordProviderRefundResult,
  submitProviderRefund,
  recordOfflineRefund,
} from "./payment-provider/refunds";
export {
  listSavedPaymentMethods,
  listPayments,
  getPayment,
  savedPaymentMethodSource,
  applySavedPaymentMethodRevocation,
  revokeSavedPaymentMethod,
} from "./payment-provider/methods-queries";

export default [
  // Registered even though the webhook route holds a direct reference: a
  // service that boot has never heard of has no audit entry, no OpenAPI row
  // and no truncation between tests, and "the route imports it" is not the
  // same thing as the registry knowing it exists.
  retainMerchantProviderEvent,
  processPaymentProviderEvents,
  listPaymentProviders,
  claimPaymentCheckout,
  applyPaymentCheckout,
  providerPaymentSource,
  recordProviderPaymentResult,
  claimProviderRefund,
  recordProviderRefundResult,
  recordProviderRefundCaller,
  beginPaymentCheckout,
  completePaymentCheckout,
  inspectMerchantPayment,
  submitProviderRefund,
  recordOfflinePayment,
  recordOfflineRefund,
  listSavedPaymentMethods,
  listPayments,
  getPayment,
  savedPaymentMethodSource,
  applySavedPaymentMethodRevocation,
  revokeSavedPaymentMethod,
  listPaymentDisputes,
  reconcilePaymentProviders,
];
