// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// C12.38/C1.08: synthetic provider→agreement→invoice→receipt and data rights.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/core/db";
import { users } from "@/core/auth/schema";
import { contacts, contactMergeOperations } from "@/core/contacts/schema";
import { lockContactIdentity } from "@/core/contacts/identity-lock";
import { resolveContact, mergeContacts, undoContactMerge } from "@/core/contacts/service";
import { ready } from "@/core/runtime";
import { updateBusiness } from "@/core/settings/service";
import {
  contactPrivacySources,
  createDataRequest,
  fulfillDataRequest,
  verifyDataRequest,
  addRetentionException,
  removeRetentionException,
} from "@/core/privacy/service";
import { dataRequestArtifacts, dataRequests } from "@/core/privacy/schema";
import { createStripeConnect } from "@/adapters/payouts/stripe-connect";
import { setPayoutProviderForTests } from "@/adapters/payouts";
import * as paymentAdapters from "@/adapters/payments";
import { joinSite, updateMembershipRules } from "@/modules/members/service";
import { createMemberPlan } from "@/modules/members/member-subscriptions";
import { myPayoutAccount } from "@/modules/members/payouts";
import {
  refreshPayoutAccount,
  applyPayoutAccount,
  applyPayoutWebhook,
} from "@/modules/members/provider-payouts";
import { memberPayoutAccounts, memberSettings } from "@/modules/members/schema";
import { merchantIdentityErased } from "@/modules/members/merchant-identity-privacy";
import { getSubscriptionMarketPolicy } from "@/modules/subscriptions/market-policy";
import { quoteNewAgreement } from "@/modules/subscriptions/merchant/merchant-terms-quote";
import { applyMerchantCollectionConfiguration } from "@/modules/invoicing/merchant/merchant-collection";
import { saveMyMerchantTaxProfile } from "@/modules/invoicing/tax/merchant-tax-profiles";
import { renewDue, savePlan, subscribe } from "@/modules/subscriptions/service";
import { plans, subscriptions, subscriptionMarketPolicies } from "@/modules/subscriptions/schema";
import { getInvoiceMarketPolicy } from "@/modules/invoicing/market-policy";
import {
  beginCustomerCheckout,
  confirmCustomerPayment,
  customerPaymentReceipt,
  getCustomerInvoice,
} from "@/modules/invoicing/customer-service";
import { paymentReturnToken } from "@/modules/invoicing/customer-tokens";
import { invoices, invoiceMarketPolicies, payments } from "@/modules/invoicing/schema";
import {
  ANONYMOUS,
  closeDb,
  CUSTOMER,
  failure,
  hasDatabase,
  OWNER,
  truncateSpine,
} from "../helpers/spine";

const SELLER = CUSTOMER,
  BUYER = { ...CUSTOMER, userId: "00000000-0000-4000-8000-0000000000c2" },
  SYSTEM = { kind: "system" } as const;
const support = {
  email: "support@original-studio.example",
  phone: "+1 250 555 0123",
  url: "https://original-studio.example/help",
  address: {
    line1: "10 Public Studio Lane",
    line2: null,
    city: "Victoria",
    state: "BC",
    postalCode: "V8W 1P6",
    country: "CA",
  },
};
const replacement = {
  ...support,
  email: "replacement@studio.example",
  url: "https://replacement.example/help",
};
// A seller-merchant agreement needs the buyer's declared tax destination and a
// verified collection platform. Neither is inferred from current configuration.
const DESTINATION = { country: "CA", region: "BC" } as const,
  PLATFORM_ACCOUNT = "acct_fixturePlatform";

describe.runIf(hasDatabase)("frozen merchant commercial identity (C12.38)", () => {
  let buyerContact: string,
    sellerContact: string,
    currentSupport = support;
  beforeAll(ready, 60000);
  beforeEach(async () => {
    vi.restoreAllMocks();
    await truncateSpine();
    currentSupport = support;
    await db()
      .insert(users)
      .values([
        { id: OWNER.userId, email: "owner@example.test", role: "owner" },
        { id: SELLER.userId, email: "seller@example.test", role: "customer" },
        { id: BUYER.userId, email: "buyer@example.test", role: "customer" },
      ]);
    await updateBusiness.call(
      { name: "Current platform", country: "CA", baseCurrency: "CAD", timezone: "UTC" },
      OWNER,
    );
    await joinSite.call(
      { handle: "merchant", displayName: "Original Studio", meetsMinimumAge: true, isAdult: true },
      SELLER,
    );
    await updateMembershipRules.call(
      {
        marketplaceEnabled: true,
        listingReview: false,
        payoutModel: "instant",
        payoutAdapter: "stripe_connect",
        siteFeeBps: 1000,
      },
      OWNER,
    );
    const seller = (
      await resolveContact.call({ email: "seller@example.test", name: "Original Studio" }, OWNER)
    ).contact;
    const buyer = (await resolveContact.call({ email: "buyer@example.test", name: "Buyer" }, OWNER))
      .contact;
    sellerContact = seller.id;
    buyerContact = buyer.id;
    await db()
      .update(contacts)
      .set({ userId: SELLER.userId })
      .where(eq(contacts.id, sellerContact));
    await db().update(contacts).set({ userId: BUYER.userId }).where(eq(contacts.id, buyerContact));
    await db()
      .insert(memberPayoutAccounts)
      .values({
        userId: SELLER.userId,
        adapter: "stripe_connect",
        externalAccountId: "acct_OriginalCommercial",
        status: "pending",
      });
    setPayoutProviderForTests(
      "stripe_connect",
      createStripeConnect({
        secretKey: "synthetic-test-only",
        webhookSecrets: ["synthetic-test-only"],
        fetch: async () =>
          Response.json({
            id: "acct_OriginalCommercial",
            payouts_enabled: true,
            charges_enabled: true,
            capabilities: { transfers: "active", card_payments: "active" },
            business_profile: {
              name: "Original Studio",
              support_email: currentSupport.email,
              support_phone: currentSupport.phone,
              support_url: currentSupport.url,
              support_address: {
                line1: currentSupport.address.line1,
                line2: null,
                city: "Victoria",
                state: "BC",
                postal_code: "V8W 1P6",
                country: "CA",
              },
            },
            email: "private-representative@example.test",
            individual: { address: { line1: "Private home address" } },
          }),
      }),
    );
    await refreshPayoutAccount.call({}, SELLER);
    // Internal fixture only: the owner-facing verification orchestrator reads a
    // live provider, so record the platform identity it would have returned.
    await applyMerchantCollectionConfiguration.call(
      {
        collectionKind: "direct",
        providerPlatformAccountId: PLATFORM_ACCOUNT,
        initiatedBy: "merchant identity fixture",
      },
      SYSTEM,
    );
    // The merchant's own deliberate declaration. It collects no tax, so every
    // original amount asserted below stays the plan's own money.
    await saveMyMerchantTaxProfile.call(
      {
        expectedVersion: 0,
        idempotencyKey: randomUUID(),
        acceptPolicy: true,
        liability: "seller",
        origin: DESTINATION,
        collectionStatus: "not_registered",
        nonCollectionReason:
          "This fixture merchant is below every declared registration threshold.",
        registrations: [],
      },
      SELLER,
    );
  });
  afterEach(() => {
    setPayoutProviderForTests("stripe_connect", null);
    vi.restoreAllMocks();
  });
  afterAll(closeDb);

  async function agreement() {
    const { planId } = await createMemberPlan.call(
      { name: "Original merchant membership", price: "10" },
      SELLER,
    );
    const [plan] = await db().select().from(plans).where(eq(plans.id, planId));
    await savePlan.call(
      {
        id: planId,
        productId: plan!.productId,
        name: plan!.name,
        interval: "month",
        status: "active",
        trialDays: 14,
        billingMode: "manual",
      },
      OWNER,
    );
    // Internal fixture only: public owner activation stays unavailable.
    await db()
      .update(memberSettings)
      .set({ payoutModel: "seller_merchant" })
      .where(eq(memberSettings.id, 1));
    const input = { planId, contactId: buyerContact, taxDestination: DESTINATION };
    const quote = await quoteNewAgreement.call(input, OWNER);
    if (!quote)
      throw new Error("The original merchant quote unexpectedly selected legacy collection.");
    return subscribe.call(
      {
        ...input,
        commercialTerms: {
          quoteDigest: quote.quoteDigest,
          locale: "en" as const,
          source: "owner_subscription" as const,
        },
      },
      OWNER,
    );
  }
  /** Let the accepted first period actually end, rather than rewriting it: an
   * agreement's own immutable acceptance cannot be backdated under it. */
  async function renew(subscriptionId: string) {
    const [before] = await db()
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.id, subscriptionId));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(before!.currentPeriodEnd.getTime() + 60_000);
    try {
      expect((await renewDue.call({}, SYSTEM)).renewed).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  }
  async function issued() {
    const started = await agreement();
    await renew(started.subscription.id);
    const [invoice] = await db().select().from(invoices);
    return { started, invoice: invoice! };
  }
  async function request(kind: "export" | "erasure") {
    const created = await createDataRequest.call(
      { contactId: sellerContact, request: { kind } },
      OWNER,
    );
    await verifyDataRequest.call({ id: created.id, method: "Verified merchant request" }, OWNER);
    return created.id;
  }
  it("keeps provider public support through agreement, renewal, customer invoice and original-account receipt", async () => {
    expect((await db().select().from(memberPayoutAccounts))[0]).toMatchObject({
      merchantName: "Original Studio",
      merchantSupport: support,
    });
    expect(await myPayoutAccount.call({}, SELLER)).toMatchObject({
      merchantName: "Original Studio",
      merchantSupport: support,
    });
    expect(await myPayoutAccount.call({}, BUYER)).toMatchObject({
      merchantName: null,
      merchantSupport: null,
    });
    expect(await failure(myPayoutAccount.call({}, ANONYMOUS))).toMatchObject({
      code: "permission",
    });
    const started = await agreement();
    expect(
      await getSubscriptionMarketPolicy.call({ subscriptionId: started.subscription.id }, SYSTEM),
    ).toMatchObject({ merchantSupport: support, merchantContactId: sellerContact });
    currentSupport = replacement;
    await refreshPayoutAccount.call({}, SELLER);
    expect(await myPayoutAccount.call({}, SELLER)).toMatchObject({ merchantSupport: replacement });
    await renew(started.subscription.id);
    const [invoice] = await db().select().from(invoices);
    expect(await getInvoiceMarketPolicy.call({ invoiceId: invoice!.id }, SYSTEM)).toMatchObject({
      merchantSupport: support,
    });
    const manual = paymentAdapters.createManualPayments();
    const stripe = {
      ...manual,
      id: "stripe",
      capabilities: () => ({ ...manual.capabilities(), sellerMerchantCharges: true }),
      createCheckout: vi
        .fn<paymentAdapters.PaymentAdapter["createCheckout"]>()
        .mockResolvedValue({
          providerRef: "cs_OriginalCommercial",
          url: "https://checkout.example.test/original",
          providerAccountId: "acct_OriginalCommercial",
          providerPlatformAccountId: PLATFORM_ACCOUNT,
        }),
      captureCheckout: vi
        .fn<paymentAdapters.PaymentAdapter["captureCheckout"]>()
        .mockResolvedValue({
          providerRef: "pi_OriginalCommercial",
          status: "succeeded",
          amountMinor: 1000,
          currency: "CAD",
          providerAccountId: "acct_OriginalCommercial",
          providerPlatformAccountId: PLATFORM_ACCOUNT,
          customerChargeVerified: true,
          applicationFeeMinor: 100,
        }),
    };
    vi.spyOn(paymentAdapters, "paymentAdapter").mockImplementation((id) =>
      id === "stripe" ? stripe : manual,
    );
    expect(await getCustomerInvoice.call({ id: invoice!.id }, BUYER)).toMatchObject({
      issuerName: "Original Studio",
      issuerSupport: support,
      issuerIsMerchant: true,
    });
    await beginCustomerCheckout.call({ id: invoice!.id }, BUYER);
    const [payment] = await db().select().from(payments),
      input = { token: paymentReturnToken(payment!) };
    expect(await confirmCustomerPayment.call(input, ANONYMOUS)).toMatchObject({
      status: "succeeded",
      issuerSupport: support,
      issuerName: "Original Studio",
    });
    const receipt = await customerPaymentReceipt.call(input, ANONYMOUS);
    for (const privateValue of [
      "acct_OriginalCommercial",
      SELLER.userId,
      sellerContact,
      "merchantContactId",
      "private-representative",
      "Private home",
      replacement.email,
      "siteFeeBps",
    ])
      expect(JSON.stringify(receipt)).not.toContain(privateValue);
    expect((await db().select().from(invoices))[0]).toMatchObject({
      status: "paid",
      paidMinor: 1000,
    });
  });
  it("requires public support before a new direct agreement without inventing private representative details", async () => {
    await db()
      .update(memberPayoutAccounts)
      .set({ merchantSupport: null })
      .where(eq(memberPayoutAccounts.userId, SELLER.userId));
    expect(await failure(agreement())).toMatchObject({ code: "conflict" });
    expect(await db().select().from(subscriptionMarketPolicies)).toHaveLength(0);
  });
  it("refuses a pre-existing provider public name that collides with the erased-identity marker", async () => {
    await db()
      .update(memberPayoutAccounts)
      .set({ merchantName: "[privacy-erased-merchant]" })
      .where(eq(memberPayoutAccounts.userId, SELLER.userId));
    expect(await failure(agreement())).toMatchObject({ code: "conflict" });
    expect(await db().select().from(subscriptionMarketPolicies)).toHaveLength(0);
  });
  it("exports only this merchant's public account/agreement/invoice copies, then erases them while preserving financial records", async () => {
    const { invoice } = await issued(),
      source = contactPrivacySources().find((item) => item.scope === "members.merchantIdentity")!;
    const { artifact } = await fulfillDataRequest.call({ id: await request("export") }, OWNER);
    const [stored] = await db()
      .select()
      .from(dataRequestArtifacts)
      .where(eq(dataRequestArtifacts.id, artifact.id));
    const body = stored!.body as { sources: Record<string, unknown> };
    expect(JSON.stringify(body.sources[source.scope])).toContain(support.email);
    expect(JSON.stringify(body.sources[source.scope])).not.toContain("private-representative");
    expect(
      JSON.stringify(await db().transaction((tx) => source.exportData(tx, buyerContact))),
    ).not.toContain(support.email);
    await fulfillDataRequest.call({ id: await request("erasure"), confirmation: "ERASE" }, OWNER);
    const customer = await getCustomerInvoice.call({ id: invoice.id }, BUYER);
    expect(customer).toMatchObject({
      issuerName: null,
      issuerSupport: null,
      issuerIsMerchant: true,
      paymentMode: "unavailable",
      totalMinor: 1000,
    });
    const policies = await db().select().from(invoiceMarketPolicies);
    expect(JSON.stringify(policies)).not.toContain(support.email);
    expect(JSON.stringify(policies)).not.toContain("Original Studio");
    expect(policies[0]).toMatchObject({
      providerAccountId: "acct_OriginalCommercial",
      feeMinor: 100,
    });
  });
  it.each(["commerce.money", "members", "members.merchantIdentity"])(
    "respects the existing named hold %s for original commercial evidence",
    async (scope) => {
      await issued();
      const id = await request("erasure");
      await addRetentionException.call(
        {
          dataRequestId: id,
          scope,
          reason: "accounting_tax",
          legalBasis:
            "Original supplier records are required for this specific accounting dispute.",
        },
        OWNER,
      );
      const result = await fulfillDataRequest.call({ id, confirmation: "ERASE" }, OWNER);
      expect(JSON.stringify(result)).toContain("retained");
      expect((await db().select().from(invoiceMarketPolicies))[0]).toMatchObject({
        merchantName: "Original Studio",
        merchantSupport: support,
        merchantContactId: sellerContact,
      });
      if (scope === "members")
        expect((await db().select().from(memberPayoutAccounts))[0]).toMatchObject({
          merchantSupport: support,
        });
    },
  );
  it("redrives released financial identity after login deletion using its persistent contact ownership", async () => {
    await issued();
    const id = await request("erasure"),
      exception = await addRetentionException.call(
        {
          dataRequestId: id,
          scope: "members.merchantIdentity",
          reason: "accounting_tax",
          legalBasis:
            "Keep the original supplier identity until this specific accounting review ends.",
        },
        OWNER,
      );
    await fulfillDataRequest.call({ id, confirmation: "ERASE" }, OWNER);
    // This hold also reaches a login-requiring keeper (catalog.orderCommercial
    // retains on members.merchantIdentity), so the minimal login parent stays —
    // neutered, never usable — and the contact keeps its ownership pointer.
    expect((await db().select().from(users).where(eq(users.id, SELLER.userId)))[0]).toMatchObject({
      email: `erased-${SELLER.userId}@erased.invalid`,
      passwordHash: null,
      otpSecret: null,
    });
    expect(
      (await db().select().from(contacts).where(eq(contacts.id, sellerContact)))[0]?.userId,
    ).toBe(SELLER.userId);
    expect(
      await db().transaction((tx) => merchantIdentityErased(tx, SELLER.userId, sellerContact)),
    ).toBe(true);
    const source = contactPrivacySources().find(
      (item) => item.scope === "members.merchantIdentity",
    )!;
    expect(
      JSON.stringify(await db().transaction((tx) => source.exportData(tx, sellerContact))),
    ).toContain(support.email);
    await removeRetentionException.call({ id: exception.id }, OWNER);
    await fulfillDataRequest.call({ id: await request("erasure"), confirmation: "ERASE" }, OWNER);
    // Every hold released: now the login itself goes and the identity is released
    // through the contact that still owns the financial record.
    expect(await db().select().from(users).where(eq(users.id, SELLER.userId))).toHaveLength(0);
    expect(
      (await db().select().from(contacts).where(eq(contacts.id, sellerContact)))[0]?.userId,
    ).toBeNull();
    expect(
      JSON.stringify(await db().transaction((tx) => source.exportData(tx, sellerContact))),
    ).not.toContain(support.email);
  });
  it("erases an unheld payout account when only the minimal login has a retention hold", async () => {
    await issued();
    const id = await request("erasure");
    await addRetentionException.call(
      {
        dataRequestId: id,
        scope: "contact.credentials",
        reason: "legal_claim",
        legalBasis: "Retain only the minimal login parent for this specific legal claim.",
      },
      OWNER,
    );
    await fulfillDataRequest.call({ id, confirmation: "ERASE" }, OWNER);
    expect(await db().select().from(users).where(eq(users.id, SELLER.userId))).toHaveLength(1);
    expect(
      await db()
        .select()
        .from(memberPayoutAccounts)
        .where(eq(memberPayoutAccounts.userId, SELLER.userId)),
    ).toHaveLength(0);
    expect((await db().select().from(invoiceMarketPolicies))[0]).toMatchObject({
      merchantSupport: null,
      merchantName: "[privacy-erased-merchant]",
    });
  });
  it("preserves an earlier request's commercial hold until explicit release across a later erasure", async () => {
    await issued();
    const first = await request("erasure"),
      hold = await addRetentionException.call(
        {
          dataRequestId: first,
          scope: "members.merchantIdentity",
          reason: "accounting_tax",
          legalBasis:
            "Keep the original supplier identity while this specific accounting review remains active.",
        },
        OWNER,
      );
    await fulfillDataRequest.call({ id: first, confirmation: "ERASE" }, OWNER);
    const later = await fulfillDataRequest.call(
      { id: await request("erasure"), confirmation: "ERASE" },
      OWNER,
    );
    expect(later.request.status).toBe("partially_completed");
    expect((await db().select().from(invoiceMarketPolicies))[0]).toMatchObject({
      merchantSupport: support,
      merchantContactId: sellerContact,
    });
    await removeRetentionException.call({ id: hold.id }, OWNER);
    await fulfillDataRequest.call({ id: await request("erasure"), confirmation: "ERASE" }, OWNER);
    expect((await db().select().from(invoiceMarketPolicies))[0]).toMatchObject({
      merchantSupport: null,
      merchantName: "[privacy-erased-merchant]",
    });
  });
  it("repoints commercial ownership on contact merge and restores unchanged documents without copying support into recovery history", async () => {
    const { invoice, started } = await issued(),
      other = (
        await resolveContact.call(
          { email: "merchant-duplicate@example.test", name: "Same merchant duplicate" },
          OWNER,
        )
      ).contact;
    const merged = await mergeContacts.call(
      { duplicateId: sellerContact, survivingId: other.id },
      OWNER,
    );
    expect(await getInvoiceMarketPolicy.call({ invoiceId: invoice.id }, SYSTEM)).toMatchObject({
      merchantContactId: other.id,
      merchantSupport: support,
    });
    expect(
      await getSubscriptionMarketPolicy.call({ subscriptionId: started.subscription.id }, SYSTEM),
    ).toMatchObject({ merchantContactId: other.id, merchantSupport: support });
    const [operation] = await db()
      .select()
      .from(contactMergeOperations)
      .where(eq(contactMergeOperations.id, merged.mergeOperationId));
    expect(JSON.stringify(operation!.referenceState)).not.toContain(support.email);
    await undoContactMerge.call({ operationId: merged.mergeOperationId }, OWNER);
    expect(await getInvoiceMarketPolicy.call({ invoiceId: invoice.id }, SYSTEM)).toMatchObject({
      merchantContactId: sellerContact,
      merchantSupport: support,
    });
    expect(
      await getSubscriptionMarketPolicy.call({ subscriptionId: started.subscription.id }, SYSTEM),
    ).toMatchObject({ merchantContactId: sellerContact, merchantSupport: support });
  });
  it("refuses undo after new merchant documents enter the merged financial identity", async () => {
    await issued();
    const other = (
      await resolveContact.call(
        { email: "merchant-duplicate@example.test", name: "Same merchant duplicate" },
        OWNER,
      )
    ).contact;
    const merged = await mergeContacts.call(
      { duplicateId: sellerContact, survivingId: other.id },
      OWNER,
    );
    await agreement();
    expect(
      await failure(undoContactMerge.call({ operationId: merged.mergeOperationId }, OWNER)),
    ).toMatchObject({ code: "conflict" });
    expect(
      (await db().select().from(subscriptionMarketPolicies)).every(
        (row) => row.merchantContactId === other.id,
      ),
    ).toBe(true);
  });
  it("fences a pre74 merge after owner backfill without inventing financial recovery before-images", async () => {
    const { invoice } = await issued();
    // A pre74 record had no merchant_contact_id column or reference witness.
    await db().update(invoiceMarketPolicies).set({ merchantContactId: null });
    await db().update(subscriptionMarketPolicies).set({ merchantContactId: null });
    const other = (
      await resolveContact.call(
        { email: "legacy-canonical@example.test", name: "Same merchant canonical contact" },
        OWNER,
      )
    ).contact;
    const merged = await mergeContacts.call(
        { duplicateId: sellerContact, survivingId: other.id },
        OWNER,
      ),
      [operation] = await db()
        .select()
        .from(contactMergeOperations)
        .where(eq(contactMergeOperations.id, merged.mergeOperationId));
    const legacyState = (operation!.referenceState as { table: string }[]).filter(
      (row) => !["invoice_market_policies", "subscription_market_policies"].includes(row.table),
    );
    await db()
      .update(contactMergeOperations)
      .set({ referenceState: legacyState })
      .where(eq(contactMergeOperations.id, merged.mergeOperationId));
    const upgrade = readFileSync("db/migrations/0074_merchant_commercial_identity.sql", "utf8")
      .split("--> statement-breakpoint")
      .filter(
        (statement) =>
          statement.includes("SET merchant_contact_id=c.id") ||
          statement.includes("UPDATE contact_merge_operations m SET undoable=false"),
      );
    expect(upgrade).toHaveLength(3);
    for (const statement of upgrade) await db().execute(sql.raw(statement));
    expect(
      await failure(undoContactMerge.call({ operationId: merged.mergeOperationId }, OWNER)),
    ).toMatchObject({ code: "conflict" });
    expect(
      (await db().select().from(contacts).where(eq(contacts.userId, SELLER.userId)))[0]?.id,
    ).toBe(other.id);
    expect(await getInvoiceMarketPolicy.call({ invoiceId: invoice.id }, SYSTEM)).toMatchObject({
      merchantContactId: other.id,
      merchantSupport: support,
      providerAccountId: "acct_OriginalCommercial",
      feeMinor: 100,
    });
  });
  it.each(["invoice", "agreement"] as const)(
    "moves all 5,001 %s owner pointers while refusing an unbounded undo witness",
    async (kind) => {
      if (kind === "invoice") {
        await db().execute(sql`WITH seeded AS (
    INSERT INTO invoices(contact_id,idempotency_key,request_hash,status,currency)
    SELECT ${buyerContact}::uuid,'merchant-cap-'||n,repeat('0',64),'draft','CAD' FROM generate_series(1,5001) n RETURNING id
   ) INSERT INTO invoice_market_policies(invoice_id,model,adapter,site_fee_bps,hold_days,fee_minor,seller_user_id,merchant_name,merchant_support,merchant_contact_id,provider_account_id)
   SELECT id,'seller_merchant','stripe_connect',0,0,0,${SELLER.userId}::uuid,'Original Studio',${JSON.stringify(support)}::jsonb,${sellerContact}::uuid,'acct_OriginalCommercial' FROM seeded`);
      } else {
        const original = await agreement();
        await db().execute(sql`WITH seeded AS (
    INSERT INTO subscriptions(contact_id,plan_id,product_variant_id,currency,billing_mode,status,current_period_start,current_period_end)
    SELECT s.contact_id,s.plan_id,s.product_variant_id,s.currency,s.billing_mode,s.status,s.current_period_start,s.current_period_end
    FROM subscriptions s CROSS JOIN generate_series(1,5000) n WHERE s.id=${original.subscription.id}::uuid RETURNING id
   ) INSERT INTO subscription_market_policies(subscription_id,model,adapter,site_fee_bps,hold_days,seller_user_id,merchant_name,merchant_support,merchant_contact_id,provider_account_id)
   SELECT n.id,p.model,p.adapter,p.site_fee_bps,p.hold_days,p.seller_user_id,p.merchant_name,p.merchant_support,p.merchant_contact_id,p.provider_account_id
   FROM seeded n CROSS JOIN subscription_market_policies p WHERE p.subscription_id=${original.subscription.id}::uuid`);
      }
      const other = (
        await resolveContact.call(
          { email: "bounded-canonical@example.test", name: "Same merchant canonical contact" },
          OWNER,
        )
      ).contact;
      const merged = await mergeContacts.call(
          { duplicateId: sellerContact, survivingId: other.id },
          OWNER,
        ),
        table = kind === "invoice" ? invoiceMarketPolicies : subscriptionMarketPolicies;
      const [moved] = await db()
        .select({ count: sql<number>`count(*)::integer` })
        .from(table)
        .where(eq(table.merchantContactId, other.id));
      expect(moved!.count).toBe(5001);
      const [operation] = await db()
        .select()
        .from(contactMergeOperations)
        .where(eq(contactMergeOperations.id, merged.mergeOperationId));
      expect(operation!.undoable).toBe(false);
      expect(JSON.stringify(operation!.referenceState)).not.toContain(support.email);
      expect(
        await failure(undoContactMerge.call({ operationId: merged.mergeOperationId }, OWNER)),
      ).toMatchObject({ code: "conflict" });
    },
  );
  it("refuses late provider refresh and ignores personal copies in signed account feedback after the erasure marker", async () => {
    // The erasure marker is guarded: it may only be written while holding the
    // same exclusive identity cutover lock the real erasure path takes.
    await db().transaction(async (tx) => {
      await lockContactIdentity(tx);
      await tx
        .update(contacts)
        .set({ source: "privacy-erasure" })
        .where(eq(contacts.id, sellerContact));
    });
    expect(
      await failure(
        applyPayoutAccount.call(
          {
            adapter: "stripe_connect",
            externalAccountId: "acct_OriginalCommercial",
            status: "ready",
            chargesReady: true,
            merchantName: "Recreated Studio",
            merchantSupport: replacement,
          },
          SELLER,
        ),
      ),
    ).toMatchObject({ code: "conflict" });
    await applyPayoutWebhook.call(
      {
        provider: "stripe_connect",
        events: [
          {
            kind: "account",
            externalAccountId: "acct_OriginalCommercial",
            status: "ready",
            chargesReady: true,
            merchantName: "Recreated Studio",
            merchantSupport: replacement,
          },
        ],
      },
      SYSTEM,
    );
    expect((await db().select().from(memberPayoutAccounts))[0]).toMatchObject({
      merchantName: "Original Studio",
      merchantSupport: support,
      chargesReady: false,
    });
  });
  it("refuses a prior writer that skips owned commercial erasure instead of acknowledging completion", async () => {
    await issued();
    const id = await request("erasure"),
      source = contactPrivacySources().find((item) => item.scope === "members.merchantIdentity")!,
      original = source.erase;
    // An older image has no adapter for these new personal columns.
    source.erase = async () => ({ affected: 0 });
    let failure: unknown;
    try {
      await fulfillDataRequest.call({ id, confirmation: "ERASE" }, OWNER);
    } catch (error) {
      failure = error;
    } finally {
      source.erase = original;
    }
    expect(failure).toMatchObject({ cause: { code: "23514" } });
    expect((await db().select().from(dataRequests).where(eq(dataRequests.id, id)))[0]?.status).toBe(
      "verified",
    );
    expect((await db().select().from(invoiceMarketPolicies))[0]).toMatchObject({
      merchantName: "Original Studio",
      merchantSupport: support,
    });
  });
});
