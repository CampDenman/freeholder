// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Audit rows, said in English (MASTER.md §4.8: "a plain-English log of
// everything their AI did").
//
// Its own module rather than a helper inside the page, because it is the one
// piece of that screen with a right and a wrong answer, and a page file cannot
// export anything a test could reach.
import { listServices } from "@/core/service";
import type { Translate } from "@/core/i18n";

/**
 * A log line for someone who did not build this.
 *
 * Every service already carries a `summary` written for a human — "Merge a
 * duplicate contact into the one that survives." — so the activity feed reads
 * it rather than inventing prose from the service name. Deriving it was always
 * a guess, and it guessed wrong the moment a module's name was not a plural
 * noun: `cms.ensureDefaults` rendered as "Cm — ensure defaults".
 *
 * The fallback stays because an audit row outlives the service that wrote it.
 * A renamed or removed module leaves rows naming something the registry no
 * longer has, and that history still has to read as English. It no longer
 * singularizes anything, since nothing here knows whether the leading word is
 * a plural noun, an acronym or a coined name.
 */
export function describeAction(action: string): string {
  return listServices().get(action)?.def.summary ?? humanizeAction(action);
}

function humanizeAction(action: string): string {
  const [subject, verb] = action.split(".");
  if (!subject || !verb) return action;
  const readable = verb
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .trim();
  return `${subject.charAt(0).toUpperCase()}${subject.slice(1)} — ${readable}`;
}

/**
 * Things visitors, customers and the platform do that an owner reads as
 * business news, keyed to plain locale strings. A service summary is written
 * for whoever calls the service ("Open a guest or authorized contact cart and
 * issue its private access token"): right for the full diagnostic trail,
 * wrong for an owner's "What changed".
 */
export const OWNER_ACTIVITY_LABELS: Readonly<Record<string, string>> = {
  "passport.configureHub": "passport.configureHub",
  "passport.configureSpoke": "passport.configureSpoke",
  "passport.registerSpoke": "passport.registerSpoke",
  "passport.rotateSpokeSecret": "passport.rotateSpokeSecret",
  "passport.setSpokeStatus": "passport.setSpokeStatus",
  "passport.removeSpoke": "passport.removeSpoke",
  "passport.disable": "passport.disable",
  "passport.retryLogoutDelivery": "passport.retryLogoutDelivery",
  "passport.testConnection": "passport.testConnection",
  "imports.resolveReaderOwnership": "admin.activity.originalReaderAssigned",
  "imports.resolveReaderOwnershipBatch": "admin.activity.originalReadersAssigned",
  "invoicing.claimMerchantPaymentDispatch": "admin.activity.paymentUpdated",
  "invoicing.retainMerchantCreationRefusal": "admin.activity.paymentUpdated",
  "invoicing.retainMerchantRetirementAck": "admin.activity.paymentUpdated",
  "invoicing.applyMerchantTerminalReceipt": "admin.activity.paymentUpdated",
  "invoicing.reconcileMerchantCheckout": "admin.activity.paymentUpdated",
  "mail.reviewLegacyOwnership": "admin.activity.mailOwnershipReviewed",
  "mail.confirmCarrierWithdrawal": "mail.carrier.activityConfirmed",
  "mail.reconcileDispatch": "mail.recovery.activityReconciled",
  "mail.retryReconciled": "mail.recovery.activityRetried",
  "forms.submit": "admin.activity.formSubmitted",
  "forms.reviewSubmission": "admin.activity.formReviewed",
  "catalog.getOrCreateCart": "admin.activity.cartStarted",
  "catalog.addCartItem": "admin.activity.cartItemAdded",
  "catalog.shopperCheckout": "admin.activity.orderPlaced",
  "catalog.checkoutCart": "admin.activity.orderPlaced",
  "catalog.cancelOrder": "admin.activity.orderCancelled",
  "catalog.shipFulfillment": "admin.activity.orderShipped",
  "catalog.deliverFulfillment": "admin.activity.orderDelivered",
  "catalog.requestReturn": "admin.activity.returnRequested",
  "catalog.requestMyReturn": "admin.activity.returnRequested",
  "catalog.prepareReturnRefund": "admin.activity.returnRefundPrepared",
  "catalog.refundReturn": "admin.activity.refundUpdated",
  "catalog.submitReturnProviderRefund": "admin.activity.refundUpdated",
  "catalog.claimReturnProviderRefund": "admin.activity.refundUpdated",
  "catalog.reconcileReturnProviderRefunds": "admin.activity.refundUpdated",
  "catalog.reconcileReturnBankRefundState": "admin.activity.refundUpdated",
  "invoicing.retainOriginalMerchantRefundEvent": "admin.activity.refundUpdated",
  "members.reconcileBankRefundPayouts": "admin.activity.refundUpdated",
  "catalog.bookService": "admin.activity.appointmentBooked",
  "catalog.moveMyBooking": "admin.activity.appointmentMoved",
  "bookings.rescheduleByToken": "admin.activity.appointmentMoved",
  "bookings.cancelByToken": "admin.activity.appointmentCancelled",
  "bookings.create": "admin.activity.bookingCreated",
  "bookings.reschedule": "admin.activity.bookingMoved",
  "bookings.setStatus": "admin.activity.bookingUpdated",
  "events.register": "admin.activity.eventRegistration",
  "events.confirmPaidRegistration": "admin.activity.eventRegistration",
  "events.cancelRegistration": "admin.activity.eventRegistrationCancelled",
  "events.checkIn": "admin.activity.eventCheckIn",
  "newsletters.subscribe": "admin.activity.newsletterSubscribed",
  "newsletters.unsubscribe": "admin.activity.newsletterUnsubscribed",
  "reviews.submit": "admin.activity.reviewLeft",
  "quotes.accept": "admin.activity.quoteAccepted",
  "contracts.sign": "admin.activity.contractSigned",
  "messaging.startSiteChat": "admin.activity.chatStarted",
  "cms.submitSiteChat": "admin.activity.chatStarted",
  "cms.submitQuoteRequest": "admin.activity.quoteRequested",
  "waitlist.join": "admin.activity.waitlistJoined",
  "rentals.reserve": "admin.activity.rentalReserved",
  "invoicing.applyCustomerPayment": "admin.activity.invoicePaid",
  "invoicing.createDraft": "admin.activity.invoiceDrafted",
  "invoicing.issue": "admin.activity.invoiceIssued",
  "invoicing.send": "admin.activity.invoiceSent",
  "invoicing.viewCustomerInvoice": "admin.activity.invoiceViewed",
  "invoicing.markViewed": "admin.activity.invoiceViewed",
  "invoicing.void": "admin.activity.invoiceVoided",
  "conversations.record": "admin.activity.messageReceived",
  "conversations.replyAsContact": "admin.activity.messageReceived",
  "messaging.postSiteChat": "admin.activity.messageReceived",
  "conversations.reply": "admin.activity.messageReplied",
  "members.join": "admin.activity.memberJoined",
  "community.joinBySlug": "admin.activity.communityJoined",
  "members.linkAbuseReports": "admin.activity.uploadHeld",
  // Money the platform records from a provider is news, not machinery
  // (`events.recentActivity`: "webhook-applied payment stay").
  "invoicing.processPaymentProviderEvents": "admin.activity.paymentUpdated",
  "invoicing.recordProviderPaymentResult": "admin.activity.paymentUpdated",
  "invoicing.settlePayment": "admin.activity.paymentReceived",
  "invoicing.applyPaymentCheckout": "admin.activity.paymentReceived",
  "invoicing.applyCustomerCheckout": "admin.activity.paymentReceived",
  "invoicing.completePaymentCheckout": "admin.activity.paymentReceived",
  "invoicing.recordOfflinePayment": "admin.activity.paymentReceived",
  "invoicing.applyInPersonPayment": "admin.activity.paymentReceived",
  "invoicing.confirmCustomerPayment": "admin.activity.paymentReceived",
  "invoicing.failPayment": "admin.activity.paymentFailed",
  "invoicing.createRefund": "admin.activity.refundUpdated",
  "invoicing.startRefund": "admin.activity.refundUpdated",
  "invoicing.recordOfflineRefund": "admin.activity.refundUpdated",
  "invoicing.refundInPersonPayment": "admin.activity.refundUpdated",
  "invoicing.recordProviderRefundResult": "admin.activity.refundUpdated",
  "invoicing.recordProviderRefundCaller": "admin.activity.refundUpdated",
  "invoicing.settleRefund": "admin.activity.refundUpdated",
  "invoicing.failRefund": "admin.activity.refundUpdated",
  "invoicing.recordProviderPayout": "admin.activity.payoutRecorded",
  "invoicing.reconcileProviderPayout": "admin.activity.payoutRecorded",
  "members.recordPayouts": "admin.activity.payoutRecorded",
  "members.settlePayouts": "admin.activity.payoutRecorded",
  "members.applyPayoutWebhook": "admin.activity.payoutRecorded",
  "members.reversePayouts": "admin.activity.payoutReversed",
  "members.openDispute": "admin.activity.disputeOpened",
  // Money, sign-in, keys, roles and grants never fall through to the
  // generic line: an owner reads each as what it is (2026-10-23 review).
  "auth.registerOwner": "admin.activity.ownerRegistered",
  "auth.login": "admin.activity.signedIn",
  "auth.completePasskeyLogin": "admin.activity.signedIn",
  "auth.completeTwoFactorLogin": "admin.activity.signedIn",
  "auth.completeWebAuthnLogin": "admin.activity.signedIn",
  "auth.consumeCustomerMagicLink": "admin.activity.signedIn",
  "auth.beginPasskeyLogin": "admin.activity.signInStarted",
  "auth.requestCustomerMagicLink": "admin.activity.signInLinkRequested",
  "auth.logout": "admin.activity.signedOut",
  "auth.revokeSession": "admin.activity.signedOut",
  "auth.revokeOtherSessions": "admin.activity.signedOut",
  "auth.changePassword": "admin.activity.passwordChanged",
  "auth.resetPassword": "admin.activity.passwordChanged",
  "auth.requestPasswordReset": "admin.activity.passwordResetRequested",
  "auth.verifyStepUpCode": "admin.activity.identityConfirmed",
  "auth.beginWebAuthnStepUp": "admin.activity.identityConfirmed",
  "auth.finishWebAuthnStepUp": "admin.activity.identityConfirmed",
  "auth.beginTotpEnrollment": "admin.activity.securityChanged",
  "auth.confirmTotpEnrollment": "admin.activity.securityChanged",
  "auth.beginWebAuthnRegistration": "admin.activity.securityChanged",
  "auth.finishWebAuthnRegistration": "admin.activity.securityChanged",
  "auth.regenerateRecoveryCodes": "admin.activity.securityChanged",
  "auth.removeTotpFactor": "admin.activity.securityChanged",
  "auth.removeWebAuthnFactor": "admin.activity.securityChanged",
  "apikeys.create": "admin.activity.apiKeyCreated",
  "apikeys.createMine": "admin.activity.apiKeyCreated",
  "apikeys.revoke": "admin.activity.apiKeyRevoked",
  "apikeys.revokeMine": "admin.activity.apiKeyRevoked",
  "plugins.trustPublisherKey": "admin.activity.pluginPublisherTrusted",
  "plugins.revokePublisherKey": "admin.activity.pluginPublisherRevoked",
  "plugins.setRegistryPublisherKey": "admin.activity.pluginRegistryKeyChanged",
  "plugins.approvePermissions": "admin.activity.pluginPermissionsApproved",
  "plugins.revokePermissions": "admin.activity.pluginPermissionsRevoked",
  "plugins.reportRuntimeFailure": "admin.activity.pluginRuntimeDisabled",
  "roles.create": "admin.activity.rolesChanged",
  "roles.update": "admin.activity.rolesChanged",
  "roles.delete": "admin.activity.rolesChanged",
  "roles.assign": "admin.activity.roleAssigned",
  "connections.grantToAgent": "admin.activity.agentAccessGranted",
  "entitlements.grant": "admin.activity.accessGranted",
  "privacy.grantMediaConsent": "admin.activity.consentRecorded",
  "media.grantCapturePermission": "admin.activity.recordingAllowed",
  "catalog.grantDigitalFulfillment": "admin.activity.downloadsGranted",
  "webhooks.rotateSecret": "admin.activity.secretRotated",
  "calendars.issueFeed": "admin.activity.calendarLinkChanged",
  "calendars.revokeFeed": "admin.activity.calendarLinkChanged",
  "catalog.createPriceList": "admin.activity.pricesChanged",
  "catalog.setPriceListEntry": "admin.activity.pricesChanged",
  "catalog.setPriceBreak": "admin.activity.pricesChanged",
  "galleries.addPriceSheetItem": "admin.activity.pricesChanged",
  "galleries.removePriceSheetItem": "admin.activity.pricesChanged",
  "catalog.setPriceRule": "admin.activity.paymentOptionsChanged",
  "catalog.removePriceRule": "admin.activity.paymentOptionsChanged",
  "invoicing.createCreditNote": "admin.activity.creditNoteDrafted",
  "invoicing.issueCreditNote": "admin.activity.creditNoteIssued",
  "invoicing.reconcilePluginRefund": "admin.activity.creditNoteIssued",
  "invoicing.captureInvoiceMarketPolicy": "admin.activity.paymentOptionsChanged",
  "invoicing.configureMerchantCollection": "admin.activity.merchantCollectionChanged",
  "invoicing.applyMerchantCollectionConfiguration": "admin.activity.merchantCollectionChanged",
  "invoicing.recordMerchantPaymentObservation": "admin.activity.paymentUpdated",
  "invoicing.retainMerchantProviderEvent": "admin.activity.paymentUpdated",
  "invoicing.inspectMerchantPayment": "admin.activity.paymentUpdated",
  "invoicing.claimMerchantFeeReconciliation": "admin.activity.refundUpdated",
  "invoicing.recordMerchantFeeObservation": "admin.activity.refundUpdated",
  "invoicing.applyMerchantFeeResult": "admin.activity.refundUpdated",
  "invoicing.reconcileMerchantApplicationFee": "admin.activity.refundUpdated",
  "members.completeBookingTaxQuote": "admin.activity.bookingUpdated",
  "subscriptions.prepareMerchantTaxErasure": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.prepareBuyerAgreementErasure": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.completeBuyerAgreementErasure": "admin.activity.subscriptionRecoveryUpdated",
  "invoicing.completeBuyerMoneyErasure": "admin.activity.subscriptionRecoveryUpdated",
  "invoicing.reopenBuyerMoneyErasure": "admin.activity.subscriptionRecoveryUpdated",
  "invoicing.prepareBuyerCustomerErasure": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.settleMerchantTaxSchedules": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.retainProviderCharge": "admin.activity.paymentUpdated",
  "subscriptions.retainReadCash": "admin.activity.paymentUpdated",
  "subscriptions.reviewProviderReaderStopped": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.recoverProviderReader": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.retainProviderInvoice": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.proveProviderPeriod": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.merchantAmendmentTaskState": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.activateAcceptedAmendment": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.completePaidAmendment": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.retryAmendment": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.retryMyAmendment": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.acceptAmendment": "admin.activity.subscriptionAmendmentAccepted",
  "subscriptions.acceptMyAmendment": "admin.activity.subscriptionAmendmentAccepted",
  "subscriptions.claimMerchantPhaseProduct": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.observeMerchantPhaseProduct": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.finishMerchantPhaseProduct": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.createMerchantPhaseProduct": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.prepareMerchantPhaseProductRead": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.applyMerchantPhaseProductRead": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.recoverMerchantPhaseProduct": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.claimMerchantProviderPhases": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.observeMerchantProviderPhase": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.finishMerchantProviderPhase": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.admitMerchantProviderPhases": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.claimMerchantPhaseScheduleStop": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.observeMerchantPhaseScheduleStop": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.finishMerchantPhaseScheduleStop": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.prepareMerchantScheduleRead": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.observeMerchantScheduleRead": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.applyMerchantScheduleRead": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.recoverMerchantSchedule": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.claimMerchantInvoiceStop": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.observeMerchantInvoiceStop": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.finishMerchantInvoiceStop": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.claimMerchantScheduleCancellation": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.finishMerchantScheduleCaller": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.observeMerchantScheduleCancellation": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.retainMerchantScheduleInventory": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.reopenMerchantScheduleErasures": "admin.activity.subscriptionRecoveryUpdated",
  "subscriptions.reconcileMerchantTaxErasureEvidence": "admin.activity.merchantErasureRecoveryUpdated",
  "subscriptions.completeProviderChargeFee": "admin.activity.paymentUpdated",
  "subscriptions.freezeOriginalMerchantTerms": "admin.activity.subscriptionTermsAccepted",
  "invoicing.recordCustomerPaymentObservation": "admin.activity.paymentUpdated",
  "invoicing.voidCreditNote": "admin.activity.creditNoteVoided",
  "marketplace.reconcileRefund": "admin.activity.creditNoteIssued",
  "invoicing.createDepositAndBalance": "admin.activity.invoiceDrafted",
  "invoicing.createFlexiblePayment": "admin.activity.invoiceDrafted",
  "time.invoice": "admin.activity.invoiceDrafted",
  "ads.invoiceCampaign": "admin.activity.invoiceDrafted",
  "giftRegistry.invoiceItem": "admin.activity.invoiceDrafted",
  "giftRegistry.claimItemInvoice": "admin.activity.invoiceDrafted",
  "giftRegistry.applyItemInvoice": "admin.activity.invoiceDrafted",
  "invoicing.assessLateFee": "admin.activity.lateFeeAdded",
  "invoicing.adjustCustomerBalance": "admin.activity.balanceChanged",
  "invoicing.applyCustomerBalance": "admin.activity.balanceChanged",
  "catalog.applyGiftCardToInvoice": "admin.activity.balanceChanged",
  "invoicing.createPaymentPlan": "admin.activity.paymentPlanChanged",
  "invoicing.refreshPaymentPlans": "admin.activity.paymentPlanChanged",
  "invoicing.cancelPaymentPlan": "admin.activity.paymentPlanChanged",
  "invoicing.createPayment": "admin.activity.paymentStarted",
  "invoicing.startPayment": "admin.activity.paymentStarted",
  "invoicing.beginPaymentCheckout": "admin.activity.paymentStarted",
  "invoicing.claimPaymentCheckout": "admin.activity.paymentStarted",
  "invoicing.beginInPersonPayment": "admin.activity.paymentStarted",
  "invoicing.claimInPersonPayment": "admin.activity.paymentStarted",
  "invoicing.beginCustomerCheckout": "admin.activity.paymentStarted",
  "invoicing.claimCustomerCheckout": "admin.activity.paymentStarted",
  "catalog.issueGiftCard": "admin.activity.giftCardIssued",
  "catalog.sendGiftCard": "admin.activity.giftCardSent",
  "subscriptions.chargePlatformInvoice": "admin.activity.paymentStarted",
  "subscriptions.chargePlatformDue": "admin.activity.paymentStarted",
  "invoicing.cancelPayment": "admin.activity.paymentCancelled",
  "invoicing.recordProviderBalanceTransaction": "admin.activity.paymentUpdated",
  "findMeStill.registerDeskDevice": "admin.activity.securityChanged",
  "findMeStill.revokeDeskDevice": "admin.activity.securityChanged",
  "invoicing.revokeSavedPaymentMethod": "admin.activity.savedMethodRemoved",
  "invoicing.applySavedPaymentMethodRevocation": "admin.activity.savedMethodRemoved",
  "catalog.payOrder": "admin.activity.orderPaid",
  "catalog.releaseOrderPaymentMilestone": "admin.activity.paymentMilestoneReleased",
  "events.cancelRegistrationForInvoice": "admin.activity.eventRegistrationCancelled",
  "invoicing.cancelRefund": "admin.activity.refundCancelled",
  "invoicing.refundCustomerBalancePayment": "admin.activity.refundUpdated",
  "invoicing.submitProviderRefund": "admin.activity.refundUpdated",
  "invoicing.reserveRefundBatch": "admin.activity.refundUpdated",
  "invoicing.claimProviderRefund": "admin.activity.refundUpdated",
  "members.releaseDuePayouts": "admin.activity.payoutRecorded",
  "members.recordInvoicePayout": "admin.activity.payoutRecorded",
  "referrals.buildPayoutBatch": "admin.activity.payoutRecorded",
  "referrals.approvePayoutBatch": "admin.activity.payoutRecorded",
  "referrals.markPayoutBatchPaid": "admin.activity.payoutRecorded",
  "members.savePayoutInstructions": "admin.activity.payoutDetailsChanged",
  "members.setPayoutAccountStatus": "admin.activity.payoutDetailsChanged",
  "members.applyPayoutAccount": "admin.activity.payoutDetailsChanged",
  "members.startPayoutSetup": "admin.activity.payoutDetailsChanged",
  "members.refreshPayoutAccount": "admin.activity.payoutDetailsChanged",
  "members.withdrawDispute": "admin.activity.disputeUpdated",
  "members.resolveDispute": "admin.activity.disputeUpdated",
  // Connections, invitations, webhooks, tax, subscriptions and revocations.
  "connections.rotateCredentials": "admin.activity.credentialsRotated",
  "connections.revokeFromAgent": "admin.activity.agentAccessRevoked",
  "findMeStill.setDeskGrant": "admin.activity.findMeStillAccessChanged",
  "findMeStill.unpublishDesk": "admin.activity.findMeStillAccessChanged",
  "findMeStill.publishDeskV11": "admin.activity.findMeStillAccessChanged",
  "findMeStill.setDeskBookingCards": "admin.activity.findMeStillAccessChanged",
  "findMeStill.assignDeskThread": "admin.activity.findMeStillAccessChanged",
  "findMeStill.deleteRecoveryVault": "admin.activity.securityChanged",
  "connections.beginCalendarOAuth": "admin.activity.accountConnectStarted",
  "connections.beginMailReadOAuth": "admin.activity.accountConnectStarted",
  "signupContactImports.beginOAuth": "admin.activity.accountConnectStarted",
  "mail.beginOAuth": "admin.activity.accountConnectStarted",
  "social.beginOAuth": "admin.activity.accountConnectStarted",
  "connections.completeCalendarOAuth": "admin.activity.accountConnected",
  "connections.claimCalendarOAuthCompletion": "admin.activity.accountConnected",
  "connections.applyCalendarOAuthCompletion": "admin.activity.accountConnected",
  "connections.completeMailReadOAuth": "admin.activity.accountConnected",
  "connections.claimMailReadOAuthCompletion": "admin.activity.accountConnected",
  "connections.applyMailReadOAuthCompletion": "admin.activity.accountConnected",
  "signupContactImports.completeOAuth": "admin.activity.accountConnected",
  "signupContactImports.claimOAuthCompletion": "admin.activity.accountConnected",
  "signupContactImports.applyOAuthCompletion": "admin.activity.accountConnected",
  "mail.completeOAuth": "admin.activity.accountConnected",
  "mail.claimOAuthCompletion": "admin.activity.accountConnected",
  "mail.applyOAuthCompletion": "admin.activity.accountConnected",
  "social.completeOAuth": "admin.activity.accountConnected",
  "social.claimOAuthCompletion": "admin.activity.accountConnected",
  "social.applyOAuthCompletion": "admin.activity.accountConnected",
  "entitlements.revoke": "admin.activity.accessRevoked",
  "invitations.create": "admin.activity.invitationSent",
  "invitations.accept": "admin.activity.invitationAccepted",
  "invitations.resend": "admin.activity.invitationResent",
  "invitations.revoke": "admin.activity.invitationRevoked",
  "notifications.revokeDevice": "admin.activity.deviceRemoved",
  "members.revokeDevice": "admin.activity.deviceRemoved",
  "webhooks.create": "admin.activity.webhookAdded",
  "webhooks.update": "admin.activity.webhookChanged",
  "webhooks.remove": "admin.activity.webhookRemoved",
  "webhooks.replay": "admin.activity.webhookResent",
  "webhooks.rotateEndpoint": "admin.activity.webhookMoved",
  "webhooks.test": "admin.activity.webhookTested",
  "cms.revokePreviewLink": "admin.activity.previewLinkRevoked",
  "invoicing.createTaxCategory": "admin.activity.taxSettingsChanged",
  "invoicing.createTaxZone": "admin.activity.taxSettingsChanged",
  "invoicing.installTaxTemplate": "admin.activity.taxSettingsChanged",
  "invoicing.addTaxRate": "admin.activity.taxSettingsChanged",
  "invoicing.setTaxRegistration": "admin.activity.taxRegistrationChanged",
  "invoicing.setTaxExemption": "admin.activity.taxExemptionRecorded",
  "members.saveMerchantTaxProfile": "admin.activity.merchantTaxProfileSaved",
  "invoicing.saveSiteMerchantTaxProfile": "admin.activity.merchantTaxProfileSaved",
  "invoicing.completeMerchantTaxErasure": "admin.activity.merchantTaxProfileErased",
  "invoicing.finishMerchantPaymentDispatch": "audit.invoicing.finishMerchantPaymentDispatch",
  "invoicing.claimMerchantRefundRequest": "audit.invoicing.reservedOriginalRefund",
  "invoicing.claimMerchantRefundDispatch": "audit.invoicing.startedOriginalRefund",
  "invoicing.recordMerchantRefundResourceAcknowledgement": "audit.invoicing.recordedOriginalRefundReference",
  "invoicing.finishMerchantRefundDispatch": "audit.invoicing.finishedOriginalRefund",
  "invoicing.recordMerchantRefundObservation": "audit.invoicing.recordedOriginalRefundResponse",
  "catalog.recoverReturnBankRefunds": "admin.activity.refundUpdated",
  "catalog.replaceReturnBankRefunds": "admin.activity.refundUpdated",
  "invoicing.retainLegacyBankFeedback": "admin.activity.refundUpdated",
  "invoicing.claimOriginalCashRecovery": "admin.activity.refundUpdated",
  "invoicing.claimOriginalCashInspection": "admin.activity.refundUpdated",
  "invoicing.recordOriginalCashFact": "admin.activity.refundUpdated",
  "invoicing.claimOriginalCashAuxiliary": "admin.activity.refundUpdated",
  "invoicing.claimOriginalUnappliedCashRefund": "admin.activity.refundUpdated",
  "invoicing.originalCashRecoveryPhase": "admin.activity.refundUpdated",
  "invoicing.checkOriginalCashInventory": "admin.activity.refundUpdated",
  "invoicing.finalizeOriginalCashRecovery": "admin.activity.refundUpdated",
  "invoicing.returnOriginalCash": "admin.activity.refundUpdated",
  "invoicing.retainOriginalPartialCashTarget": "admin.activity.refundUpdated",
  "invoicing.claimOriginalPartialCashAuxiliary": "admin.activity.refundUpdated",
  "invoicing.finalizeOriginalPartialCashTarget": "admin.activity.refundUpdated",
  "invoicing.originalPartialCashEntry": "admin.activity.refundUpdated",
  "invoicing.originalPartialRefundInventory": "admin.activity.refundUpdated",
  "invoicing.reconcileOriginalPartialCashReturn": "admin.activity.refundUpdated",
  "invoicing.reviewOriginalUnassignedCash": "admin.activity.refundUpdated",
  "invoicing.inspectOriginalCashReturn": "admin.activity.refundUpdated",
  "invoicing.reviewOriginalCashCallerStopped": "admin.activity.refundUpdated",
  "invoicing.reviewOriginalCashLegacyFeeStopped": "admin.activity.refundUpdated",
  "invoicing.claimLegacyBankReplacement": "admin.activity.refundUpdated",
  "invoicing.replaceLegacyReturnedBankRefund": "admin.activity.refundUpdated",
  "invoicing.recoverLegacyBankRefund": "admin.activity.refundUpdated",
  "invoicing.reviewLegacyBankReaderStopped": "admin.activity.refundUpdated",
  "invoicing.completeLegacyBankCurrentRead": "audit.invoicing.confirmedCurrentRefundState",
  "invoicing.applyLegacyCurrentRefundState": "audit.invoicing.confirmedCurrentRefundState",
  "invoicing.reconcileLegacyBankRefund": "admin.activity.refundUpdated",
  "invoicing.prepareLegacyBankRead": "audit.invoicing.preparedRefundStatusRead",
  "invoicing.recordLegacyBankReadFact": "audit.invoicing.recordedOriginalCashReturnEvidence",
  "invoicing.finishLegacyBankRead": "audit.invoicing.finishedRefundStatusRead",
  "invoicing.inspectLegacyBankRefund": "audit.invoicing.finishedRefundStatusRead",
  "invoicing.prepareMerchantRefundCurrentRead": "audit.invoicing.preparedRefundStatusRead",
  "invoicing.recordMerchantRefundCurrentObservation": "audit.invoicing.recordedCurrentRefundResponse",
  "invoicing.finishMerchantRefundCurrentRead": "audit.invoicing.finishedRefundStatusRead",
  "invoicing.completeMerchantRefundCurrentRead": "audit.invoicing.confirmedCurrentRefundState",
  "invoicing.applyCurrentMerchantRefundState": "audit.invoicing.confirmedCurrentRefundState",
  "invoicing.reconcileMerchantRefundCurrentState": "admin.activity.refundUpdated",
  "invoicing.claimMerchantBankReplacement": "admin.activity.refundUpdated",
  "invoicing.replaceReturnedBankRefund": "admin.activity.refundUpdated",
  "invoicing.prepareMerchantCashReturnInspection": "audit.invoicing.preparedOriginalCashReturn",
  "invoicing.recordCashReturnPrimaryObservation": "audit.invoicing.recordedOriginalProviderCash",
  "invoicing.recordCashReturnObservation": "audit.invoicing.recordedOriginalCashReturnEvidence",
  "invoicing.finishMerchantCashReturnInspection": "audit.invoicing.finishedOriginalCashReturnReview",
  "invoicing.finalizeUnappliedCashReturn": "audit.invoicing.confirmedOriginalCashReturn",
  "invoicing.reviewMerchantPaymentCallerStopped": "audit.invoicing.reviewMerchantPaymentCallerStopped",
  "invoicing.reviewMerchantPaymentResourceOrigin": "audit.invoicing.reviewMerchantPaymentResourceOrigin",
  "invoicing.requestMerchantTaxExemption": "admin.activity.merchantTaxExemptionRequested",
  "invoicing.withdrawMerchantTaxExemption": "admin.activity.merchantTaxExemptionWithdrawn",
  "members.reviewMerchantTaxExemption": "admin.activity.merchantTaxExemptionReviewed",
  "invoicing.reviewSiteMerchantTaxExemption": "admin.activity.merchantTaxExemptionReviewed",
  "referrals.saveTaxProfile": "admin.activity.taxProfileUpdated",
  "catalog.revokeWishlistShare": "admin.activity.shareLinkRevoked",
  "documents.revokeShare": "admin.activity.shareLinkRevoked",
  "quotes.revokePartner": "admin.activity.partnerLinkRevoked",
  "galleries.revokePartner": "admin.activity.partnerLinkRevoked",
  "galleries.revokeGuest": "admin.activity.guestAccessRevoked",
  "contracts.void": "admin.activity.contractVoided",
  "quotes.convert": "admin.activity.quoteConverted",
  "quotes.send": "admin.activity.quoteSent",
  "projects.revokeConsent": "admin.activity.consentWithdrawn",
  "subscriptions.join": "admin.activity.subscriptionStarted",
  "subscriptions.subscribe": "admin.activity.subscriptionStarted",
  "subscriptions.captureMarketPolicy": "admin.activity.subscriptionStarted",
  "subscriptions.enroll": "admin.activity.subscriptionStarted",
  "subscriptions.activatePaidSignup": "admin.activity.subscriptionActivated",
  "subscriptions.finishSignups": "admin.activity.subscriptionActivated",
  "subscriptions.beginTrialCardSetup": "admin.activity.cardSetupRequested",
  "subscriptions.claimTrialCardSetup": "admin.activity.cardSetupRequested",
  "subscriptions.applyTrialCardSetup": "admin.activity.cardSetupUpdated",
  "subscriptions.claimTrialSetupDispatch": "admin.activity.cardSetupRequested",
  "subscriptions.recordTrialSetupDispatch": "admin.activity.cardSetupOutcomeRecorded",
  "subscriptions.claimTrialSetupErasure": "admin.activity.cardSetupCleanupPrepared",
  "subscriptions.finishTrialSetupErasure": "admin.activity.cardSetupCleanupUpdated",
  "subscriptions.claimTrialSetupReconciliation": "admin.activity.cardSetupRecoveryPrepared",
  "subscriptions.applyTrialSetupReconciliation": "admin.activity.cardSetupOutcomeRecorded",
  "subscriptions.reconcileTrialSetupDispatch": "admin.activity.cardSetupOutcomeRecorded",
  "subscriptions.startCardTrial": "admin.activity.trialStarted",
  "subscriptions.savePlan": "admin.activity.planSaved",
  "subscriptions.renewDue": "admin.activity.subscriptionRenewed",
  "subscriptions.attachProviderSchedule": "admin.activity.subscriptionBillingUpdated",
  "subscriptions.reconcileProviderPeriod": "admin.activity.subscriptionBillingUpdated",
  "subscriptions.changePlan": "admin.activity.subscriptionPlanChanged",
  "subscriptions.changeMine": "admin.activity.subscriptionPlanChanged",
  "subscriptions.completePaidPlanChange": "admin.activity.subscriptionPlanChanged",
  "subscriptions.pause": "admin.activity.subscriptionPaused",
  "subscriptions.resume": "admin.activity.subscriptionResumed",
  "subscriptions.cancel": "admin.activity.subscriptionCancelled",
  "subscriptions.cancelAgreement": "admin.activity.subscriptionCancelled",
  "subscriptions.cancelMine": "admin.activity.subscriptionCancelled",
  "subscriptions.cancelMyAgreement": "admin.activity.subscriptionCancelled",
  "invoicing.claimAtomicAuxiliaryFeeReturn": "admin.activity.refundUpdated",
  "invoicing.applyControlledReceiptBatch": "admin.activity.paymentUpdated",
  "subscriptions.claimProrationPaymentRead": "admin.activity.paymentUpdated",
  "subscriptions.retainProrationPaymentReadObservation": "admin.activity.paymentUpdated",
  "subscriptions.retainProrationPaymentReadRetirement": "admin.activity.paymentUpdated",
  "subscriptions.finishProrationPaymentRead": "admin.activity.paymentUpdated",
  "invoicing.reviewProrationPaymentReadStopped": "admin.activity.paymentUpdated",
  "invoicing.recordCommercialFee": "admin.activity.paymentUpdated",
  "invoicing.recordAgreementFeeRemittance": "admin.activity.paymentUpdated",
  "invoicing.fundProrationCredit": "admin.activity.balanceChanged",
  "invoicing.reserveInvoiceCredit": "admin.activity.balanceChanged",
  "invoicing.applyInvoiceCredit": "admin.activity.balanceChanged",
  "invoicing.releaseInvoiceCredit": "admin.activity.balanceChanged",
  "invoicing.recordMerchantFeeInvocationObservation": "admin.activity.paymentUpdated",
  "subscriptions.completePaidControlledPeriod": "admin.activity.subscriptionBillingUpdated",
  "subscriptions.bindObservedControlledCollection": "admin.activity.paymentUpdated",
  "subscriptions.collectControlledCollection": "admin.activity.paymentUpdated",
  "subscriptions.collectMyControlledCollection": "admin.activity.paymentUpdated",
  "subscriptions.planControlledPeriodPreview": "admin.activity.subscriptionBillingUpdated",
  "subscriptions.retainControlledPeriodQuote": "admin.activity.subscriptionBillingUpdated",
  "subscriptions.quoteControlledPeriod": "admin.activity.subscriptionBillingUpdated",
  "subscriptions.quoteMyControlledPeriod": "admin.activity.subscriptionBillingUpdated",
  "subscriptions.retainControlledPeriodTarget": "admin.activity.subscriptionBillingUpdated",
  "subscriptions.prepareControlledPeriodTarget": "admin.activity.subscriptionBillingUpdated",
  "subscriptions.prepareMyControlledPeriodTarget": "admin.activity.subscriptionBillingUpdated",
  "subscriptions.planControlledProrationPreview": "admin.activity.subscriptionPlanChanged",
  "subscriptions.retainControlledProrationQuote": "admin.activity.subscriptionPlanChanged",
  "subscriptions.quoteControlledProration": "admin.activity.subscriptionPlanChanged",
  "subscriptions.quoteMyControlledProration": "admin.activity.subscriptionPlanChanged",
  "subscriptions.acceptControlledProration": "admin.activity.subscriptionPlanChanged",
  "subscriptions.acceptMyControlledProration": "admin.activity.subscriptionPlanChanged",
  "subscriptions.retainControlledInvoiceBinding": "admin.activity.subscriptionBillingUpdated",
  "subscriptions.retainControlledItemReceipt": "admin.activity.paymentUpdated",
  "subscriptions.retainControlledInvoiceProof": "admin.activity.subscriptionBillingUpdated",
  "subscriptions.planControlledCollectionOperation": "admin.activity.paymentUpdated",
  "subscriptions.retainControlledProviderResource": "admin.activity.paymentUpdated",
  "subscriptions.planControlledProviderOperation": "admin.activity.paymentUpdated",
  "subscriptions.claimControlledProviderCall": "admin.activity.paymentUpdated",
  "subscriptions.retainControlledProviderFact": "admin.activity.paymentUpdated",
  "subscriptions.retainControlledProviderCashFact": "admin.activity.paymentUpdated",
  "subscriptions.finishControlledProviderCall": "admin.activity.paymentUpdated",
  "subscriptions.retainControlledProviderVerification": "admin.activity.paymentUpdated",
  "subscriptions.prepareControlledProviderCalendar": "admin.activity.subscriptionBillingUpdated",
  "subscriptions.claimProrationCardCharge": "admin.activity.paymentStarted",
  "subscriptions.collectProrationCard": "admin.activity.paymentUpdated",
  "subscriptions.collectMyProrationCard": "admin.activity.paymentUpdated",
  "subscriptions.acceptProration": "admin.activity.subscriptionPlanChanged",
  "subscriptions.acceptMyProration": "admin.activity.subscriptionPlanChanged",
  "subscriptions.applyProrationTask": "admin.activity.subscriptionPlanChanged",
  "subscriptions.completePaidProration": "admin.activity.subscriptionPlanChanged",
  "subscriptions.advanceDunning": "admin.activity.dunningAdvanced",
  "subscriptions.recoverDunning": "admin.activity.dunningRecovered",
};

/**
 * Plumbing a visitor's visit sets off around the thing they actually did:
 * the contact lookup behind a form, analytics, cart bookkeeping, demo entry.
 * Only these are left out of the owner's default feed; anything not listed
 * still shows, so a new business event is never hidden by omission.
 */
export const OWNER_HIDDEN_ACTIONS: ReadonlySet<string> = new Set([
  "media.captureTransferErasure",
  "media.admitTransferErasureCall",
  "media.finishTransferErasure",
  "media.captureProviderTransferErasureInventory",
  "media.readProviderTransferErasureInventory",
  "media.appendProviderTransferErasureInventory",
  "media.finishProviderTransferErasureInventory",
  "media.eraseStorageTransferLineage",
  "media.reconcileStorageTransferErasure",
  "media.captureStorageTransfer",
  "media.captureStorageTransferWork",
  "media.admitStorageTransferCall",
  "media.verifyStorageTransferCopy",
  "media.verifyOriginalProviderTransferRead",
  "media.adoptStorageTransfer",
  "media.finishStorageTransferRetirement",
  "media.captureProviderTransferInventory",
  "media.readProviderTransferInventory",
  "media.appendProviderTransferInventoryPage",
  "media.finishProviderTransferInventory",
  "media.captureTransferReview",
  "media.admitTransferReviewRead",
  "media.applyTransferReview",
  "media.captureOriginalPutRecovery",
  "media.admitOriginalPutRecoveryRead",
  "media.captureOriginalPutRecoveryInventory",
  "media.readOriginalPutRecoveryInventory",
  "media.admitOriginalPutInventoryRequest",
  "media.appendOriginalPutInventoryPage",
  "media.finishOriginalPutRecoveryInventory",
  "media.applyOriginalPutRecovery",

  "invoicing.captureMerchantCollections",
  "invoicing.captureMerchantScope",
  "members.captureBookingMarketPolicy",
  "contacts.resolve",
  "analytics.track",
  "analytics.identify",
  "analytics.recordExperimentConversion",
  "assistant.reindexPage",
  "imports.completeOriginalSourceErasure",
  "imports.prepareOriginalSourceErasure",
  "imports.reconcileOriginalSourceErasure",
  "imports.recordCrawlWrapperFinish",
  "imports.claimCrawlOriginalErasure",
  "imports.confirmCrawlOriginalErasure",
  "imports.reconcileCrawlOriginalObservation",
  "imports.retireExpiredCrawls",
  "imports.initializeCrawl",
  "imports.claimCrawlCapture",
  "imports.admitCrawlFetch",
  "imports.authorizeCrawlFetch",
  "imports.recordCrawlResponse",
  "imports.acceptCrawlObject",
  "imports.rememberCrawlCaptureFailure",
  "imports.applyCrawlDiscovery",
  "imports.sealOriginalCrawl",
  "imports.claimCrawlGraphIndex",
  "imports.applyCrawlGraphIndex",
  "imports.claimCrawlGraphCatalog",
  "imports.applyCrawlGraphCatalog",
  "imports.claimCrawlGraphCommit",
  "imports.stageCrawlGraphBatch",
  "imports.claimCrawlRecovery",
  "imports.applyCrawlRecovery",
  "imports.claimSourceGraph",
  "imports.applySourceGraphIndex",
  "imports.prepareSourceGraphPlan",
  "imports.claimSourceRebind",
  "imports.acceptSourceRebindChunk",
  "imports.releaseSourceGraphRead",
  "imports.releaseGraphBatchRead",
  "imports.claimGraphCommit",
  "imports.stageGraphBatch",
  "imports.acceptGraphBatch",
  "catalog.attachCartToContact",
  "catalog.quoteCartPromotions",
  "catalog.resolveCartPromotions",
  "playground.enter",
]);

/**
 * The part of the site an unmapped action touched, as a locale noun phrase.
 * A module missing here reads as "your site" rather than as its code name.
 */
export const OWNER_ACTIVITY_AREAS: Readonly<Record<string, string>> = {
  automations: "admin.activity.area.automations",
  bookings: "admin.activity.area.bookings",
  broadcasts: "admin.activity.area.broadcasts",
  catalog: "admin.activity.area.catalog",
  cms: "admin.activity.area.cms",
  community: "admin.activity.area.community",
  contacts: "admin.activity.area.contacts",
  contracts: "admin.activity.area.contracts",
  conversations: "admin.activity.area.conversations",
  events: "admin.activity.area.events",
  forms: "admin.activity.area.forms",
  galleries: "admin.activity.area.galleries",
  invoicing: "admin.activity.area.invoicing",
  media: "admin.activity.area.media",
  members: "admin.activity.area.members",
  messaging: "admin.activity.area.messaging",
  newsletters: "admin.activity.area.newsletters",
  projects: "admin.activity.area.projects",
  quotes: "admin.activity.area.quotes",
  rentals: "admin.activity.area.rentals",
  reviews: "admin.activity.area.reviews",
  settings: "admin.activity.area.settings",
  subscriptions: "admin.activity.area.subscriptions",
  tasks: "admin.activity.area.tasks",
};

/**
 * One line of the owner's default "What changed" feed, or null to leave the
 * row out of it. A mapped action reads as business news; known visitor
 * plumbing (`OWNER_HIDDEN_ACTIONS`) stays in the full log ("Include
 * background work"); anything else says which part of the site changed.
 *
 * Never the service summary: those are written for whoever calls the
 * service ("Allocate a gapless number and issue an immutable draft
 * invoice."), and an owner read them verbatim on the demo (2026-10-23
 * pre-launch check). The summary stays in the full log.
 */
export function ownerActivityLine(
  entry: { action: string; actor: string },
  t: Translate,
): string | null {
  // Protocol events originate in the logout transaction, outside the admin services.
  if (entry.action === "passport.codeReplay" || entry.action === "passport.logout") return t(entry.action);
  const key = OWNER_ACTIVITY_LABELS[entry.action];
  if (key) return t(key);
  if (OWNER_HIDDEN_ACTIONS.has(entry.action)) return null;
  const areaKey = OWNER_ACTIVITY_AREAS[entry.action.split(".")[0] ?? ""];
  const area = t(areaKey ?? "admin.activity.area.site");
  // Said by who did it (the `actorString` kinds): only the platform's own
  // work reads as "Freeholder updated…".
  if (entry.actor.startsWith("user:")) return t("admin.activity.teamUpdated", { area });
  if (entry.actor.startsWith("agent:")) return t("admin.activity.agentUpdated", { area });
  if (entry.actor.startsWith("plugin:")) return t("admin.activity.pluginUpdated", { area, name: entry.actor.slice("plugin:".length) });
  if (entry.actor === "system" || entry.actor.startsWith("system:")) return t("admin.activity.platformUpdated", { area });
  return t("admin.activity.visitorUpdated", { area });
}

/**
 * Actions an owner must never see as the generic "updated {area}" line:
 * money (payments, refunds, payouts, disputes, prices, balances, credit,
 * invoices), sign-in, API keys, roles, grants and secrets. Every registered
 * mutation this matches needs its own `OWNER_ACTIVITY_LABELS` entry, which
 * `tests/core/audit-labels.test.ts` enforces.
 */
export function needsOwnLine(action: string): boolean {
  const [module = "", verb = ""] = action.split(".");
  if (["auth", "apikeys", "roles", "subscriptions", "invitations", "webhooks"].includes(module)) return true;
  return (
    /^(pay|refund|charge|convert|void)/.test(verb) ||
    /OAuth|Credential|[rR]evoke|Tax|Void|Convert/.test(verb) ||
    /grant|Grant|Payment|Refund|Payout|Dispute|Price|Balance|Credit|Charge|LateFee|GiftCard|Invoice|Secret|Feed/.test(verb) ||
    (module === "invoicing" && /^(issue|void|send|createDraft|cancel|apply|settle|fail|record|reconcile|submit|claim|begin|start|complete|confirm|revoke|adjust|assess)/.test(verb))
  );
}

/**
 * Fold runs of the same owner line from the same actor into one row:
 * "Freeholder updated pages ×15" instead of fifteen rows. A bulk edit, an
 * import or a burst of platform work is one thing that happened, and the feed
 * has twelve rows to say what else did (2026-10-23).
 *
 * `entries` is the raw feed in order, with `line: null` for rows the owner
 * view hides. Only rows truly adjacent in it fold: a hidden row between two
 * identical lines is something else that happened, so it breaks the run (and
 * is then dropped). When the read stopped at its limit (`truncated`), a run
 * that reaches the last row read may go on past it, so its count says "+"
 * rather than undercounting silently. The row shown is the newest of its run.
 */
export function collapseOwnerFeed<Entry extends { actor: string; line: string | null }>(
  entries: readonly Entry[],
  t: Translate,
  options: { truncated?: boolean } = {},
): Array<Entry & { line: string; count: number }> {
  const runs: Array<{ entry: Entry & { line: string }; count: number; reachesEnd: boolean }> = [];
  let open: (typeof runs)[number] | null = null;
  entries.forEach((entry, index) => {
    const atEnd = index === entries.length - 1;
    if (entry.line === null) {
      open = null;
      return;
    }
    if (open && open.entry.actor === entry.actor && open.entry.line === entry.line) {
      open.count += 1;
      open.reachesEnd = atEnd;
      return;
    }
    open = { entry: entry as Entry & { line: string }, count: 1, reachesEnd: atEnd };
    runs.push(open);
  });
  return runs.map(({ entry, count, reachesEnd }) => {
    // A single row is not a run: it gets no count, "+" or otherwise.
    const more = Boolean(options.truncated) && reachesEnd && count > 1;
    return {
      ...entry,
      count,
      line: more
        ? t("admin.activity.repeatedMore", { line: entry.line, count })
        : count > 1
          ? t("admin.activity.repeated", { line: entry.line, count })
          : entry.line,
    };
  });
}
