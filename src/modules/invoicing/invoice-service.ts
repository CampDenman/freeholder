// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0

import { getInvoice, getPaymentReceipt, listInvoices, reconcileMoney } from "./invoice/queries";
import {
  createDraftInvoice,
  issueInvoice,
  markInvoiceOverdue,
  markInvoiceViewed,
  voidInvoice,
} from "./invoice/lifecycle";
import {
  cancelPayment,
  createPayment,
  failPayment,
  settlePayment,
  startPayment,
} from "./invoice/payments";
import {
  cancelRefund,
  createRefund,
  failRefund,
  reserveRefundBatch,
  settleRefund,
  startRefund,
} from "./invoice/refund-lifecycle";
import {
  applyCurrentMerchantRefundState,
  applyLegacyCurrentRefundState,
} from "./invoice/refund-bank-state";
import {
  createCreditNote,
  issueCreditNote,
  reconcilePluginRefund,
  voidCreditNote,
} from "./invoice/credits";
import "./invoice/shared";

export { listInvoices, getInvoice, getPaymentReceipt, reconcileMoney } from "./invoice/queries";
export {
  createDraftInvoice,
  issueInvoice,
  markInvoiceViewed,
  markInvoiceOverdue,
  voidInvoice,
} from "./invoice/lifecycle";
export {
  createPayment,
  startPayment,
  failPayment,
  cancelPayment,
  settlePayment,
} from "./invoice/payments";
export {
  createRefund,
  reserveRefundBatch,
  startRefund,
  failRefund,
  cancelRefund,
  settleRefund,
} from "./invoice/refund-lifecycle";
export {
  applyCurrentMerchantRefundState,
  applyLegacyCurrentRefundState,
} from "./invoice/refund-bank-state";
export {
  createCreditNote,
  issueCreditNote,
  reconcilePluginRefund,
  voidCreditNote,
} from "./invoice/credits";

export default [
  listInvoices,
  getInvoice,
  getPaymentReceipt,
  reconcileMoney,
  createDraftInvoice,
  issueInvoice,
  markInvoiceViewed,
  markInvoiceOverdue,
  voidInvoice,
  createPayment,
  startPayment,
  failPayment,
  cancelPayment,
  settlePayment,
  createRefund,
  reserveRefundBatch,
  startRefund,
  failRefund,
  cancelRefund,
  settleRefund,
  applyCurrentMerchantRefundState,
  applyLegacyCurrentRefundState,
  createCreditNote,
  issueCreditNote,
  reconcilePluginRefund,
  voidCreditNote,
];
