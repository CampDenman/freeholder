// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// C12.38/C1.08: original business privacy, exact merge witnesses and real jobs.
import { and, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { registerContactReference } from "@/core/contacts/service";
import {
  completeErasureJob,
  erasureArtifactIsIntact,
  reopenErasureJob,
  registerContactPrivacySource,
} from "@/core/privacy/service";
import {
  dataRequestArtifacts,
  dataRequests,
  privacyRetentionExceptions,
} from "@/core/privacy/schema";
import { lockContactIdentity } from "@/core/contacts/identity-lock";
import {
  defineService,
  getService,
  ServiceError,
  type ServiceContext,
  type Tx,
} from "@/core/service";
import { merchantTaxProfiles, merchantTaxProfileVersions } from "./merchant-tax-schema";
import { taxRegistrations } from "../schema";
import { allowMerchantTaxWrites, merchantTaxDigest } from "./merchant-tax-store";
import { invoiceMerchantTaxQuotes } from "./merchant-tax-schema";
import { invoiceMerchantCollections, merchantPaymentRoutes } from "../merchant/merchant-collection-schema";
import {
  invoiceMerchantScopes,
  merchantInvoicePaymentRoutes,
} from "../merchant/merchant-invoice-scope-schema";
import { merchantAgreementPaymentRoutes } from "../merchant/merchant-agreement-schema";
import {
  subscriptionCommercialTerms,
  subscriptionMerchantScopes,
  subscriptionProviderChargeReceipts,
} from "@/modules/subscriptions/schema";
import {
  subscriptionProviderScheduleOperations,
  subscriptionProviderScheduleResources,
} from "@/modules/subscriptions/provider/provider-schedule-schema";
import { subscriptionProviderReadWitnesses } from "@/modules/subscriptions/provider/provider-read-witness";
import { subscriptionCommercialResumptions } from "@/modules/subscriptions/merchant/commercial-resumption-schema";
import { subscriptionCommercialAmendments } from "@/modules/subscriptions/merchant/commercial-amendment-schema";
import { subscriptionProviderGenerations } from "@/modules/subscriptions/provider/provider-generation-schema";
import {
  subscriptionProviderInvoiceObservations,
  subscriptionProviderInvoiceLines,
} from "@/modules/subscriptions/provider/provider-period-schema";
import { merchantRefundDependencyFingerprints } from "../refunds/merchant-refund-dependencies";
import { originalCashRecoveryFinancialWitness } from "../refunds/original-cash-recovery-store";
import { exportOriginalCashHistory } from "../refunds/original-cash-invoice-history";
import {
  cashInspectionFinancialWitness,
  exportCashInspectionStops,
  exportControlledCashInspectionLineages,
} from "../merchant/merchant-cash-inspection-financial";
import { prorationFinancialWitness } from "../proration/proration-financial-witness";
import { exportProrationMerchantHistory } from "../proration/proration-merchant-export";

import {
  controlledFinancialWitness,
  exportControlledFinancialHistory,
} from "../controlled/controlled-provider-financial-witness";
import {
  merchantFeeInvocationFinancialWitness,
  exportMerchantFeeInvocationHistory,
  type MerchantFeeInvocationEntry,
  type MerchantFeeInvocationScope,
} from "../merchant/merchant-fee-invocation-witnesses";
const scope = "commerce.merchantTax";
export const MERCHANT_TAX_ERASURE_JOB = "subscriptions.quiesceMerchantSchedules";
const witness = z.object({
  id: z.uuid(),
  contactId: z.uuid().nullable(),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
});
async function merchantProfileCashOwners(tx: Tx, profileIds: string[]) {
  if (profileIds.length > 5000) return null;
  const allocationPayments = await tx
    .select({ id: merchantPaymentRoutes.paymentId })
    .from(invoiceMerchantTaxQuotes)
    .innerJoin(
      invoiceMerchantCollections,
      and(
        eq(invoiceMerchantCollections.invoiceId, invoiceMerchantTaxQuotes.invoiceId),
        sql`${invoiceMerchantCollections.taxPolicy}->>'profileId'=${invoiceMerchantTaxQuotes.profileId}::text`,
      ),
    )
    .innerJoin(
      merchantPaymentRoutes,
      eq(merchantPaymentRoutes.allocationId, invoiceMerchantCollections.allocationId),
    )
    .where(inArray(invoiceMerchantTaxQuotes.profileId, profileIds))
    .limit(5001);
  const bookingPayments = await tx
    .select({ id: merchantInvoicePaymentRoutes.paymentId })
    .from(invoiceMerchantTaxQuotes)
    .innerJoin(
      invoiceMerchantScopes,
      and(
        eq(invoiceMerchantScopes.invoiceId, invoiceMerchantTaxQuotes.invoiceId),
        sql`${invoiceMerchantScopes.taxPolicy}->>'profileId'=${invoiceMerchantTaxQuotes.profileId}::text`,
      ),
    )
    .innerJoin(
      merchantInvoicePaymentRoutes,
      eq(merchantInvoicePaymentRoutes.invoiceId, invoiceMerchantScopes.invoiceId),
    )
    .where(inArray(invoiceMerchantTaxQuotes.profileId, profileIds))
    .limit(5001);
  const agreementPayments = await tx
    .select({ id: merchantAgreementPaymentRoutes.paymentId })
    .from(subscriptionMerchantScopes)
    .innerJoin(
      merchantAgreementPaymentRoutes,
      eq(merchantAgreementPaymentRoutes.subscriptionId, subscriptionMerchantScopes.subscriptionId),
    )
    .where(inArray(subscriptionMerchantScopes.taxProfileId, profileIds))
    .limit(5001);
  // Unapplied authenticated subscription cash can have no local payment.
  const originalReceipts = await tx
    .select({ id: subscriptionProviderChargeReceipts.id })
    .from(subscriptionMerchantScopes)
    .innerJoin(
      subscriptionProviderChargeReceipts,
      eq(
        subscriptionProviderChargeReceipts.subscriptionId,
        subscriptionMerchantScopes.subscriptionId,
      ),
    )
    .where(inArray(subscriptionMerchantScopes.taxProfileId, profileIds))
    .limit(5001);
  if (
    [allocationPayments, bookingPayments, agreementPayments, originalReceipts].some(
      (found) => found.length > 5000,
    )
  )
    return null;
  const paymentIds = [
    ...new Set(
      [...allocationPayments, ...bookingPayments, ...agreementPayments].map((row) => row.id),
    ),
  ].sort();
  const subscriptionChargeReceiptIds = [...new Set(originalReceipts.map((row) => row.id))].sort();
  if (paymentIds.length + subscriptionChargeReceiptIds.length > 5000) return null;
  return { paymentIds, subscriptionChargeReceiptIds };
}
/** Target quote profile AND exact collection restrict fee callers. A shared
 * platform profile or a sibling payment on one invoice never selects them. */
async function merchantProfileFeeInvocations(
  tx: Tx,
  profileIds: string[],
  owners: { paymentIds: string[]; subscriptionChargeReceiptIds: string[] },
  controlled: Awaited<ReturnType<typeof controlledFinancialWitness>>,
) {
  const scopes: MerchantFeeInvocationScope[] = [],
    entries = new Map<string, MerchantFeeInvocationEntry>();
  for (const profileId of [...new Set(profileIds)]) {
    const quotes = new Set(
      controlled.targets?.quotes
        .filter((row) => row.profileId === profileId)
        .map((row) => row.id) ?? [],
    );
    const collections =
      controlled.targets?.collections.filter((row) => quotes.has(row.quoteId)) ?? [];
    const invoiceIds = [
      ...new Set(collections.flatMap((row) => (row.invoiceId ? [row.invoiceId] : []))),
    ];
    if (
      !owners.paymentIds.length &&
      !owners.subscriptionChargeReceiptIds.length &&
      !invoiceIds.length
    )
      continue;
    const scope = {
      paymentIds: owners.paymentIds,
      receiptIds: owners.subscriptionChargeReceiptIds,
      invoiceIds,
      profileId,
      collectionIds: collections.map((row) => row.id),
    };
    const selected = await merchantFeeInvocationFinancialWitness(tx, scope);
    scopes.push(scope);
    for (const entry of selected.entries) {
      const prior = entries.get(entry.id);
      if (prior && prior.fingerprint !== entry.fingerprint)
        throw new ServiceError(
          "conflict",
          "Restore the exact original merchant fee caller before privacy export.",
        );
      entries.set(entry.id, entry);
    }
  }
  if (entries.size > 5000)
    throw new ServiceError(
      "conflict",
      "Restore the complete bounded original merchant fee history.",
    );
  return { scopes, entries: [...entries.values()].sort((a, b) => a.id.localeCompare(b.id)) };
}
async function snapshot(tx: Tx, ids: string[]) {
  // Preserve the outer identity inside child subqueries: the ORM renders bare
  // Column chunks unqualified in a single-table SELECT. Inner child.id is not
  // the original profile id. Table/identifier chunks retain this qualification.
  const originalProfileId = sql`${merchantTaxProfiles}.${sql.identifier("id")}`;
  const rows = await tx
    .select({
      id: merchantTaxProfiles.id,
      contactId: merchantTaxProfiles.contactId,
      material: sql<string>`jsonb_build_object('profile',to_jsonb(${merchantTaxProfiles}),'versions',(select encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(v) order by v.version),'[]'::jsonb)::text,'UTF8')),'hex') from merchant_tax_profile_versions v where v.profile_id=${originalProfileId}),'registrations',(select encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(r) order by r.id),'[]'::jsonb)::text,'UTF8')),'hex') from tax_registrations r where r.merchant_profile_id=${originalProfileId}),'exemptions',(select encode(sha256(convert_to(coalesce(jsonb_agg((to_jsonb(e)-'contact_id')||jsonb_build_object('contact_id',case when e.contact_id in (${sql.join(
        ids.map((id) => sql`${id}::uuid`),
        sql`,`,
      )}) then 'merged-subject' else e.contact_id::text end) order by e.id),'[]'::jsonb)::text,'UTF8')),'hex') from tax_exemptions e where e.merchant_profile_id=${originalProfileId}))::text`,
    })
    .from(merchantTaxProfiles)
    .where(inArray(merchantTaxProfiles.contactId, ids))
    .orderBy(merchantTaxProfiles.id)
    .limit(5001);
  if (rows.length > 5000) return null;
  if (!rows.length) return [];
  const profileIds = rows.map((row) => row.id);
  const prorationFinancial = await prorationFinancialWitness(tx, {
    kind: "merchant_profile",
    ids: profileIds,
  });
  if (prorationFinancial.incomplete) return null;
  // Accepted terms belong to their frozen profile, including when no charge
  // exists yet. Hash in PostgreSQL so private accepted destinations and notices
  // never enter the merge witness or an unnecessarily large application result.
  const acceptedTerms = await tx
    .select({
      id: subscriptionCommercialTerms.id,
      profileId: subscriptionCommercialTerms.profileId,
      fingerprint: sql<string>`encode(sha256(convert_to(to_jsonb(${subscriptionCommercialTerms})::text,'UTF8')),'hex')`,
    })
    .from(subscriptionCommercialTerms)
    .where(inArray(subscriptionCommercialTerms.profileId, profileIds))
    .orderBy(subscriptionCommercialTerms.profileId, subscriptionCommercialTerms.id)
    .limit(5001);
  if (acceptedTerms.length > 5000) return null;
  // Auxiliary products and original provider callers are financial children
  // even before a charge exists. Join through the frozen profile scope, not a
  // buyer's current contact, today's account or another seller's invoice.
  const providerScopes = await tx
    .select({
      id: subscriptionMerchantScopes.subscriptionId,
      profileId: subscriptionMerchantScopes.taxProfileId,
      fingerprint: sql<string>`encode(sha256(convert_to(to_jsonb(${subscriptionMerchantScopes})::text,'UTF8')),'hex')`,
    })
    .from(subscriptionMerchantScopes)
    .where(inArray(subscriptionMerchantScopes.taxProfileId, profileIds))
    .orderBy(subscriptionMerchantScopes.taxProfileId, subscriptionMerchantScopes.subscriptionId)
    .limit(5001);
  const providerOperations = await tx
    .select({
      id: subscriptionProviderScheduleOperations.id,
      profileId: subscriptionMerchantScopes.taxProfileId,
      fingerprint: sql<string>`encode(sha256(convert_to(to_jsonb(${subscriptionProviderScheduleOperations})::text,'UTF8')),'hex')`,
    })
    .from(subscriptionProviderScheduleOperations)
    .innerJoin(
      subscriptionMerchantScopes,
      eq(
        subscriptionMerchantScopes.subscriptionId,
        subscriptionProviderScheduleOperations.subscriptionId,
      ),
    )
    .where(inArray(subscriptionMerchantScopes.taxProfileId, profileIds))
    .orderBy(subscriptionMerchantScopes.taxProfileId, subscriptionProviderScheduleOperations.id)
    .limit(5001);
  const providerResources = await tx
    .select({
      id: subscriptionProviderScheduleResources.subscriptionId,
      profileId: subscriptionMerchantScopes.taxProfileId,
      fingerprint: sql<string>`encode(sha256(convert_to((to_jsonb(${subscriptionProviderScheduleResources})-'updated_at')::text,'UTF8')),'hex')`,
    })
    .from(subscriptionProviderScheduleResources)
    .innerJoin(
      subscriptionMerchantScopes,
      eq(
        subscriptionMerchantScopes.subscriptionId,
        subscriptionProviderScheduleResources.subscriptionId,
      ),
    )
    .where(inArray(subscriptionMerchantScopes.taxProfileId, profileIds))
    .orderBy(
      subscriptionMerchantScopes.taxProfileId,
      subscriptionProviderScheduleResources.subscriptionId,
    )
    .limit(5001);
  const amendments = await tx
    .select({
      id: subscriptionCommercialAmendments.termsId,
      profileId: subscriptionMerchantScopes.taxProfileId,
      fingerprint: sql<string>`encode(sha256(convert_to(to_jsonb(${subscriptionCommercialAmendments})::text,'UTF8')),'hex')`,
    })
    .from(subscriptionCommercialAmendments)
    .innerJoin(
      subscriptionMerchantScopes,
      eq(
        subscriptionMerchantScopes.subscriptionId,
        subscriptionCommercialAmendments.subscriptionId,
      ),
    )
    .where(inArray(subscriptionMerchantScopes.taxProfileId, profileIds))
    .orderBy(subscriptionMerchantScopes.taxProfileId, subscriptionCommercialAmendments.termsId)
    .limit(5001);
  const resumptions = await tx
    .select({
      id: subscriptionCommercialResumptions.termsId,
      profileId: subscriptionMerchantScopes.taxProfileId,
      fingerprint: sql<string>`encode(sha256(convert_to(to_jsonb(${subscriptionCommercialResumptions})::text,'UTF8')),'hex')`,
    })
    .from(subscriptionCommercialResumptions)
    .innerJoin(
      subscriptionMerchantScopes,
      eq(
        subscriptionMerchantScopes.subscriptionId,
        subscriptionCommercialResumptions.subscriptionId,
      ),
    )
    .where(inArray(subscriptionMerchantScopes.taxProfileId, profileIds))
    .orderBy(subscriptionMerchantScopes.taxProfileId, subscriptionCommercialResumptions.termsId)
    .limit(5001);
  const generations = await tx
    .select({
      id: subscriptionProviderGenerations.id,
      profileId: subscriptionMerchantScopes.taxProfileId,
      fingerprint: sql<string>`encode(sha256(convert_to(to_jsonb(${subscriptionProviderGenerations})::text,'UTF8')),'hex')`,
    })
    .from(subscriptionProviderGenerations)
    .innerJoin(
      subscriptionMerchantScopes,
      eq(subscriptionMerchantScopes.subscriptionId, subscriptionProviderGenerations.subscriptionId),
    )
    .where(inArray(subscriptionMerchantScopes.taxProfileId, profileIds))
    .orderBy(subscriptionMerchantScopes.taxProfileId, subscriptionProviderGenerations.id)
    .limit(5001);
  const periodInvoices = await tx
    .select({
      id: subscriptionProviderInvoiceObservations.id,
      profileId: subscriptionMerchantScopes.taxProfileId,
      fingerprint: sql<string>`encode(sha256(convert_to(to_jsonb(${subscriptionProviderInvoiceObservations})::text,'UTF8')),'hex')`,
    })
    .from(subscriptionProviderInvoiceObservations)
    .innerJoin(
      subscriptionMerchantScopes,
      eq(
        subscriptionMerchantScopes.subscriptionId,
        subscriptionProviderInvoiceObservations.subscriptionId,
      ),
    )
    .where(inArray(subscriptionMerchantScopes.taxProfileId, profileIds))
    .orderBy(subscriptionMerchantScopes.taxProfileId, subscriptionProviderInvoiceObservations.id)
    .limit(5001);
  const periodLines = await tx
    .select({
      id: subscriptionProviderInvoiceLines.id,
      profileId: subscriptionMerchantScopes.taxProfileId,
      fingerprint: sql<string>`encode(sha256(convert_to(to_jsonb(${subscriptionProviderInvoiceLines})::text,'UTF8')),'hex')`,
    })
    .from(subscriptionProviderInvoiceLines)
    .innerJoin(
      subscriptionProviderInvoiceObservations,
      eq(
        subscriptionProviderInvoiceObservations.id,
        subscriptionProviderInvoiceLines.observationId,
      ),
    )
    .innerJoin(
      subscriptionMerchantScopes,
      eq(
        subscriptionMerchantScopes.subscriptionId,
        subscriptionProviderInvoiceObservations.subscriptionId,
      ),
    )
    .where(inArray(subscriptionMerchantScopes.taxProfileId, profileIds))
    .orderBy(subscriptionMerchantScopes.taxProfileId, subscriptionProviderInvoiceLines.id)
    .limit(5001);
  // Paid effects are partitioned by the target quote profile and exact
  // collection/invoice FKs, never by all invoices of an ancestor subscription.
  const controlledFinancial = await controlledFinancialWitness(tx, { profileIds });
  if (controlledFinancial.incomplete) return null;
  const originalHistoryCount =
    rows.length +
    acceptedTerms.length +
    providerScopes.length +
    providerOperations.length +
    providerResources.length +
    amendments.length +
    resumptions.length +
    generations.length +
    periodInvoices.length +
    periodLines.length +
    prorationFinancial.entries.length;
  if (originalHistoryCount > 5000) return null;
  const originalReaders = await subscriptionProviderReadWitnesses(
    tx,
    providerScopes.map((row) => row.id),
  );
  const readerCount =
    originalReaders.tickets.length + originalReaders.finishes.length + originalReaders.stops.length;
  if (originalReaders.incomplete || originalHistoryCount + readerCount > 5000) return null;
  // Anchor each charge to the original profile's allocation/single-source
  // route. Selecting every payment on a mixed invoice would attach another
  // seller's refund history to this subject.
  const cashOwners = await merchantProfileCashOwners(tx, profileIds);
  if (!cashOwners) return null;
  const { paymentIds, subscriptionChargeReceiptIds } = cashOwners;
  const feeInvocations = await merchantProfileFeeInvocations(
    tx,
    profileIds,
    cashOwners,
    controlledFinancial,
  );
  const feeEntries = feeInvocations.entries.map(({ table, id, fingerprint }) => ({
      table,
      id,
      fingerprint,
    })),
    feeIds = new Set(feeEntries.map((row) => row.id));
  const allChildren = await merchantRefundDependencyFingerprints(tx, {
    paymentIds,
    subscriptionChargeReceiptIds,
  });
  // This new physical family belongs to its accepted target profile, independently
  // of an ancestor subscription's earlier profile or another mixed-invoice seller.
  const children = {
    ...allChildren,
    entries: allChildren.entries.filter(
      (row) => row.table !== "merchant_fee_refund_invocations" || feeIds.has(row.id),
    ),
  };
  const ownedFinancialEntries = [...controlledFinancial.entries, ...feeEntries];
  const controlledKeys = new Set(ownedFinancialEntries.map((row) => `${row.table}:${row.id}`));
  if (
    children.entries.some(
      (row) =>
        controlledKeys.has(`${row.table}:${row.id}`) &&
        ownedFinancialEntries.find(
          (original) => original.table === row.table && original.id === row.id,
        )?.fingerprint !== row.fingerprint,
    )
  )
    return null;
  const distinctChildren = children.entries.filter(
    (row) => !controlledKeys.has(`${row.table}:${row.id}`),
  );
  if (
    children.incomplete ||
    originalHistoryCount +
      readerCount +
      distinctChildren.length +
      controlledFinancial.entries.length +
      feeEntries.length >
      5000
  )
    return null;
  // The immutable child set belongs to this entire merge pair. Folding it
  // inside the existing fingerprint keeps its retained JSON shape unchanged.
  return rows.map(({ id, contactId, material }) => ({
    id,
    contactId,
    fingerprint: merchantTaxDigest({
      material,
      acceptedTerms,
      providerScopes,
      providerOperations,
      providerResources,
      amendments,
      resumptions,
      generations,
      periodInvoices,
      periodLines,
      ...(readerCount ? { originalReaders } : {}),
      ...(prorationFinancial.entries.length ? { prorationFinancial } : {}),
      ...(controlledFinancial.entries.length ? { controlledFinancial } : {}),
      ...(feeEntries.length ? { originalFeeInvocations: feeEntries } : {}),
      cashOwners: { paymentIds, subscriptionChargeReceiptIds },
      children,
    }),
  }));
}
registerContactReference({
  table: "merchant_tax_profiles",
  repoint: async (tx, from, to) => {
    await allowMerchantTaxWrites(tx);
    await tx
      .update(merchantTaxProfiles)
      .set({ contactId: to })
      .where(eq(merchantTaxProfiles.contactId, from));
  },
  captureForUndo: async (tx, from, to) => {
    const rows = await snapshot(tx, [from, to]);
    return {
      state: rows ?? [],
      undoable: rows !== null,
      ...(rows === null
        ? { blocker: "Original business tax ownership exceeds the safe undo limit." }
        : {}),
    };
  },
  restoreAfterUndo: async (tx, beforeState, afterState, from, to) => {
    const before = witness.array().max(5000).parse(beforeState),
      after = witness.array().max(5000).parse(afterState),
      current = await snapshot(tx, [from, to]);
    if (current === null || JSON.stringify(current) !== JSON.stringify(after))
      throw new ServiceError(
        "conflict",
        "Original tax business declarations changed after this contact merge.",
      );
    const moved = before.filter((row) => row.contactId === from).map((row) => row.id);
    if (moved.length) {
      await allowMerchantTaxWrites(tx);
      await tx
        .update(merchantTaxProfiles)
        .set({ contactId: from })
        .where(inArray(merchantTaxProfiles.id, moved));
    }
  },
});

async function prepareExternalErasure(
  profileId: string,
  requestId: string,
  service: ServiceContext,
) {
  const prepare = getService("subscriptions.prepareMerchantTaxErasure");
  if (!prepare)
    throw new ServiceError(
      "conflict",
      "Original billing schedule recovery is required before minimizing a merchant's tax policy.",
    );
  const result = await service.callAsSystem(prepare, { profileId, requestId });
  return z.object({ pendingJobs: z.array(z.string().min(1)) }).parse(result).pendingJobs;
}
async function minimize(tx: Tx, profileId: string) {
  await allowMerchantTaxWrites(tx, true);
  const [profile] = await tx
    .select()
    .from(merchantTaxProfiles)
    .where(eq(merchantTaxProfiles.id, profileId))
    .limit(1)
    .for("update");
  if (!profile || profile.state === "erased") return 0;
  const now = new Date();
  const versions = await tx
    .update(merchantTaxProfileVersions)
    .set({
      origin: {},
      rulesSnapshot: [],
      nonCollectionReason: null,
      merchantName: null,
      merchantSupport: null,
      erasedAt: now,
    })
    .where(
      and(
        eq(merchantTaxProfileVersions.profileId, profileId),
        sql`${merchantTaxProfileVersions.erasedAt} is null`,
      ),
    )
    .returning({ id: merchantTaxProfileVersions.id });
  await tx.delete(taxRegistrations).where(eq(taxRegistrations.merchantProfileId, profileId));
  // Customer certificates belong to their own commerce.money privacy scope.
  // Erasing this business never authorizes erasing another subject's evidence;
  // the erased profile itself already prevents any future tax collection.
  await tx
    .update(merchantTaxProfiles)
    .set({ state: "erased", contactId: null, erasedAt: now })
    .where(eq(merchantTaxProfiles.id, profileId));
  return versions.length + 1;
}
export const completeMerchantTaxErasure = defineService({
  name: "invoicing.completeMerchantTaxErasure",
  summary:
    "Minimize the original merchant tax declaration after actual billing schedules are quiescent.",
  kind: "mutation",
  permission: "system",
  external: false,
  input: z.object({ profileId: z.uuid(), requestId: z.uuid(), jobId: z.uuid() }),
  output: z.object({
    affected: z.number().int().nonnegative(),
    pendingJobs: z.array(z.uuid()),
    settled: z.boolean(),
    recoveryRequired: z.boolean(),
  }),
  auditInputFields: ["profileId", "requestId", "jobId"],
  handler: async ({ profileId, requestId, jobId }, ctx) => {
    await lockContactIdentity(ctx.tx);
    await ctx.tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`privacy:${requestId}`}))`);
    const [request] = await ctx.tx
      .select()
      .from(dataRequests)
      .where(eq(dataRequests.id, requestId))
      .limit(1)
      .for("update");
    const [profile] = await ctx.tx
      .select()
      .from(merchantTaxProfiles)
      .where(eq(merchantTaxProfiles.id, profileId))
      .limit(1);
    if (
      !request ||
      request.kind !== "erasure" ||
      !profile ||
      !request.verifiedAt ||
      !["in_progress", "completed", "partially_completed"].includes(request.status) ||
      (profile.state !== "erased" && profile.contactId !== request.contactId)
    )
      throw new ServiceError(
        "permission",
        "That original tax business is not owned by this applied verified erasure request.",
      );
    const [artifact] = await ctx.tx
      .select()
      .from(dataRequestArtifacts)
      .where(eq(dataRequestArtifacts.dataRequestId, requestId))
      .limit(1)
      .for("update");
    const receipt = z
      .object({
        format: z.literal("freeholder.erasure-receipt"),
        outcomes: z.array(
          z
            .object({
              scope: z.string(),
              outcome: z.string(),
              pendingJobs: z.array(z.uuid()).optional(),
            })
            .passthrough(),
        ),
      })
      .passthrough()
      .safeParse(artifact?.body);
    const outcome = receipt.success
      ? receipt.data.outcomes.find((item) => item.scope === scope)
      : undefined;
    if (!erasureArtifactIsIntact(artifact) || !receipt.success || !outcome) {
      // The actual running task remains debt. On a bad artifact the shared
      // reopen operation commits recovery state without inventing another task.
      await ctx.callAsSystem(reopenErasureJob, {
        requestId,
        scope,
        jobName: MERCHANT_TAX_ERASURE_JOB,
        jobData: { profileId },
        idempotencyKey: `merchant-tax-artifact:${jobId}`,
      });
      return { affected: 0, pendingJobs: [jobId], settled: false, recoveryRequired: true };
    }
    if (outcome.outcome === "erased" && profile.state === "erased")
      return { affected: 0, pendingJobs: [], settled: true, recoveryRequired: false };
    if (outcome.outcome !== "pending" || !outcome.pendingJobs?.includes(jobId))
      return { affected: 0, pendingJobs: [jobId], settled: false, recoveryRequired: true };
    const [hold] = await ctx.tx
      .select({ id: privacyRetentionExceptions.id })
      .from(privacyRetentionExceptions)
      .innerJoin(dataRequests, eq(dataRequests.id, privacyRetentionExceptions.dataRequestId))
      .where(
        and(
          eq(dataRequests.contactId, request.contactId),
          eq(privacyRetentionExceptions.scope, scope),
          or(
            isNull(privacyRetentionExceptions.expiresAt),
            gt(privacyRetentionExceptions.expiresAt, new Date()),
          ),
        ),
      )
      .limit(1);
    if (hold) return { affected: 0, pendingJobs: [jobId], settled: false, recoveryRequired: false };
    const pendingJobs = await prepareExternalErasure(profileId, requestId, ctx);
    if (pendingJobs.length)
      return { affected: 0, pendingJobs, settled: false, recoveryRequired: false };
    const affected = await minimize(ctx.tx, profileId);
    await ctx.callAsSystem(completeErasureJob, { requestId, scope, jobId });
    ctx.setSubject("dataRequest", requestId);
    return { affected, pendingJobs: [], settled: true, recoveryRequired: false };
  },
});
registerContactPrivacySource({
  scope,
  tables: ["merchant_tax_profiles"],
  requiresLogin: true,
  eraseOrder: 35,
  exportData: async (tx, contactId) => {
    const profiles = await tx
      .select()
      .from(merchantTaxProfiles)
      .where(eq(merchantTaxProfiles.contactId, contactId))
      .limit(5001);
    const ids = profiles.map((profile) => profile.id);
    const owners = await merchantProfileCashOwners(tx, ids);
    if (!owners)
      throw new ServiceError(
        "conflict",
        "Restore the complete original merchant cash ownership before financial export.",
      );
    const cash = await originalCashRecoveryFinancialWitness(
      tx,
      owners.paymentIds,
      owners.subscriptionChargeReceiptIds,
    );
    const inspectionStops = await cashInspectionFinancialWitness(tx, {
      paymentIds: owners.paymentIds,
      receiptIds: owners.subscriptionChargeReceiptIds,
    });
    const versions = ids.length
      ? await tx
          .select()
          .from(merchantTaxProfileVersions)
          .where(inArray(merchantTaxProfileVersions.profileId, ids))
          .limit(5001)
      : [];
    const registrations = ids.length
      ? await tx
          .select()
          .from(taxRegistrations)
          .where(inArray(taxRegistrations.merchantProfileId, ids))
          .limit(5001)
      : [];
    const existingRows =
      profiles.length +
      versions.length +
      registrations.length +
      Object.values(cash).reduce((sum, rows) => sum + rows.length, 0) +
      inspectionStops.admissions.length +
      inspectionStops.stops.length +
      inspectionStops.lineages.length;
    if (existingRows > 5000)
      throw new ServiceError(
        "conflict",
        "Restore the complete bounded original merchant financial export.",
      );
    const originalCommercialHistory = await exportProrationMerchantHistory(tx, ids, {
      existingRows,
    });
    if (existingRows + originalCommercialHistory.entries.length > 5000)
      throw new ServiceError(
        "conflict",
        "Restore the complete bounded original merchant financial export.",
      );
    const controlled = await exportControlledFinancialHistory(tx, {
      profileIds: ids,
      receiptIds: owners.subscriptionChargeReceiptIds,
    });
    const retainedRows =
      existingRows +
      originalCommercialHistory.entries.length +
      controlled.selected.entries.length +
      controlled.exported.originalCashReceipts.length;
    if (retainedRows > 5000)
      throw new ServiceError(
        "conflict",
        "Restore the complete bounded original merchant controlled history.",
      );
    const feeInvocations = await merchantProfileFeeInvocations(
      tx,
      ids,
      owners,
      controlled.selected,
    );
    const feeInvocationExport: Awaited<
      ReturnType<typeof exportMerchantFeeInvocationHistory>
    >["exported"] = [];
    const exportedIds = new Set<string>();
    for (const feeScope of feeInvocations.scopes) {
      const projection = await exportMerchantFeeInvocationHistory(tx, feeScope, {
        existingRows: retainedRows + exportedIds.size,
      });
      if (
        projection.selected.entries.some(
          (row) =>
            feeInvocations.entries.find((original) => original.id === row.id)?.fingerprint !==
            row.fingerprint,
        )
      )
        throw new ServiceError(
          "conflict",
          "Original merchant fee evidence changed during the subject export.",
        );
      for (const row of projection.exported)
        if (!exportedIds.has(row.id)) {
          feeInvocationExport.push(row);
          exportedIds.add(row.id);
        }
    }
    if (exportedIds.size !== feeInvocations.entries.length)
      throw new ServiceError(
        "conflict",
        "Restore every original merchant fee caller before exporting this subject.",
      );
    return {
      profiles,
      versions,
      registrations,
      ...(feeInvocationExport.length ? { originalFeeInvocations: feeInvocationExport } : {}),
      originalCash: exportOriginalCashHistory(cash),
      ...(inspectionStops.stops.length
        ? { originalCashInspectionStops: exportCashInspectionStops(inspectionStops.stops) }
        : {}),
      ...(inspectionStops.lineages.length
        ? {
            originalCashInspectionLineages: exportControlledCashInspectionLineages(
              inspectionStops.lineages,
            ),
          }
        : {}),
      ...(originalCommercialHistory.entries.length ? { originalCommercialHistory } : {}),
      ...(controlled.selected.entries.length
        ? { originalControlledProvider: controlled.exported }
        : {}),
    };
  },
  erase: async (tx, contactId, context) => {
    const profiles = await tx
      .select({ id: merchantTaxProfiles.id })
      .from(merchantTaxProfiles)
      .where(eq(merchantTaxProfiles.contactId, contactId));
    if (!profiles.length) return { affected: 0, pendingJobs: [] };
    if (!context.service)
      throw new ServiceError(
        "conflict",
        "Merchant tax erasure needs the actual shared privacy service context.",
      );
    let affected = 0;
    const pendingJobs: string[] = [];
    for (const profile of profiles) {
      const pending = await prepareExternalErasure(profile.id, context.requestId, context.service);
      pendingJobs.push(...pending);
      if (!pending.length) affected += await minimize(tx, profile.id);
    }
    return { affected, pendingJobs: [...new Set(pendingJobs)] };
  },
});
