// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Invoice detail, issue/void, tax evidence, credits, and receipts.

import { randomUUID } from "node:crypto";
import { invoiceOutstanding } from "@/modules/invoicing/invoice-balance";
import { notFound } from "next/navigation";
import { WarningCircle } from "@phosphor-icons/react/dist/ssr";
import { getContact } from "@/core/contacts/service";
import { formatDateTime } from "@/core/i18n";
import { currentBusiness } from "@/core/settings/read";
import { hasModuleAccess, ServiceError } from "@/core/service";
import {
  getInvoice,
  getPaymentReceipt,
} from "@/modules/invoicing/invoice-service";
import { Button, Callout, Card, CardBody, CardHeader, Field, Input, Pill } from "@/ui/primitives";
import { getT } from "../../../../i18n";
import { invoiceAction } from "../../../invoice-actions";
import {
  assessLateFeeAction,
  cancelPaymentPlanAction,
  createPaymentPlanAction,
} from "../../../advanced-money-actions";
import { scheduleRemindersAction } from "../../../recurring-actions";
import { listInvoiceReminders } from "@/modules/invoicing/recurring-service";
import { getPaymentPlan } from "@/modules/invoicing/advanced-money-service";
import { listInvoiceMerchantPayments } from "@/modules/invoicing/merchant/merchant-payment-review";
import { invoiceRefundStates } from "@/modules/invoicing/refunds/merchant-refund-bank-state-service";
import { RefundStatusList } from "../../../../portal/invoices/RefundStatusList";
import { LEGACY_REPLACEMENT_CONFIRMATION } from "@/modules/invoicing/legacy-bank/legacy-bank-replacement-proof";
import { LEGACY_READER_STOP_CONFIRMATION, legacyBankReaderRecoveryPlan } from "@/modules/invoicing/legacy-bank/legacy-bank-reader-recovery";
import { BANK_REPLACEMENT_CONFIRMATION } from "@/modules/invoicing/merchant/merchant-bank-replacement-proof";
import { requireStaffActor } from "../../guard";
import { formatPpm, invoiceLineAmounts, invoiceTone, money, quantityFromMicros } from "../format";
import { domainOrNull } from "../../../read-helpers";

import {reviewAtomicFeeReconciliation} from "@/modules/invoicing/controlled/controlled-atomic-fee-review";
import {AtomicFeeReconciliation} from "../../../../components/AtomicFeeReconciliation";
export const dynamic = "force-dynamic";

export default async function InvoiceDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const actor = await requireStaffActor("invoicing");
  const { id } = await params;
  const query = await searchParams;
  const bundle = await getInvoice.call({ id }, actor).catch((error: unknown) => {
    if (error instanceof ServiceError && error.code === "not_found") notFound();
    throw error;
  });
  const [contact, business, t, reminders, plan] = await Promise.all([
    domainOrNull(getContact.call({ id: bundle.invoice.contactId }, actor)),
    currentBusiness(),
    getT(),
    // Empty rather than null on failure: chasing is a detail on this page, and
    // an unreadable reminder list must not take the invoice down with it.
    listInvoiceReminders.call({ invoiceId: id }, actor).catch(() => []),
    domainOrNull(getPaymentPlan.call({ invoiceId: id }, actor)),
  ]);
  const canManage = hasModuleAccess(actor, "invoicing", "manage");
  const stepUpValid = actor.kind === "user" && actor.security?.stepUpValid !== false;
  const timezone = business?.timezone ?? "UTC";
  const locale = business?.defaultLocale ?? "en";
  const invoice = bundle.invoice;
  const atomicFees=await reviewAtomicFeeReconciliation.call({invoiceId:id},actor);
  const merchantPayments = new Set(await listInvoiceMerchantPayments.call({ invoiceId: id }, actor));
  const refundStates = await invoiceRefundStates.call({ invoiceId: id }, actor);
  const interruptedReads = canManage ? await legacyBankReaderRecoveryPlan.call({ invoiceId: id }, actor) : [];
  const errorCode = ["validation", "conflict", "not_found", "permission", "rate_limited"].includes(query.error ?? "")
    ? query.error!
    : query.error
      ? "failed"
      : null;
  const receipts = (
    await Promise.all(
      bundle.payments
        .filter((payment) => payment.status === "succeeded")
        .map((payment) => domainOrNull(getPaymentReceipt.call({ paymentId: payment.id }, actor))),
    )
  ).filter((row) => row !== null);

  return (
    <div className="grid gap-6">
      <div>
        <a href="/admin/invoices" className="text-sm text-ink-muted">{t("invoices.back")}</a>
        <h1 className="mt-2 flex flex-wrap items-center gap-3 text-xl font-bold tracking-tight">
          {invoice.number ?? t("invoices.draftNumber")}
          <Pill tone={invoiceTone(invoice.status)}>{t(`invoices.status.${invoice.status}`)}</Pill>
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          {contact ? (
            <a href={`/admin/contacts/${contact.id}`} className="font-semibold text-ink hover:text-accent">
              {contact.name}
            </a>
          ) : invoice.contactId}{" "}
          · {money(invoice.totalMinor, invoice.currency)}
        </p>
      </div>

      {invoice.sourceType === "subscription" && invoice.sourceId?.split(":")[1] === "proration" && invoice.totalMinor > 0 ? <a className="text-accent underline" href={`/admin/invoices/${invoice.id}/commission`}>{t("agreementCommission.title")}</a> : null}
      <AtomicFeeReconciliation invoiceId={id} rows={atomicFees} manage={canManage} t={t} money={money}/>
      {errorCode ? (
        <Callout tone="danger" icon={<WarningCircle size={17} weight="fill" />}>
          {t(`invoices.error.${errorCode}`)}
        </Callout>
      ) : null}
      {query.saved ? <Callout tone="success">{t(`invoices.saved.${query.saved}`)}</Callout> : null}
      {canManage && ["sent", "viewed", "partially_paid", "overdue"].includes(invoice.status) ? (
        <form action={invoiceAction}>
          <input type="hidden" name="intent" value="send" />
          <input type="hidden" name="id" value={invoice.id} />
          <input type="hidden" name="idempotencyKey" value={randomUUID()} />
          <Button type="submit">{t("customerInvoice.send")}</Button>
        </form>
      ) : null}
      {canManage && !stepUpValid ? (
        <Callout tone="warning">
          {t("invoices.stepUp")}{" "}
          <a className="font-semibold underline" href={`/security/verify?returnTo=/admin/invoices/${invoice.id}`}>
            {t("invoices.verify")}
          </a>
        </Callout>
      ) : null}

      <RefundStatusList refunds={refundStates} t={t} locale={locale} />
      {canManage && stepUpValid ? refundStates.filter(refund => refund.requestId).map(refund => (
        <form key={refund.id} action={invoiceAction}>
          <input type="hidden" name="intent" value="reconcileRefundState" />
          <input type="hidden" name="id" value={invoice.id} />
          <input type="hidden" name="requestId" value={refund.requestId!} />
          <Button type="submit">{t("refundStatus.check", { amount: money(refund.amountMinor, refund.currency) })}</Button>
        </form>
      )) : null}
      {canManage && stepUpValid ? refundStates.filter(refund => refund.requestId && refund.canReplace).map(refund => (
        <form key={`replacement:${refund.id}`} action={invoiceAction} className="grid justify-items-start gap-2">
          <input type="hidden" name="intent" value="replaceReturnedBankRefund" />
          <input type="hidden" name="id" value={invoice.id} />
          <input type="hidden" name="requestId" value={refund.requestId!} />
          <label className="flex items-start gap-2"><input type="checkbox" name="confirmation" value={BANK_REPLACEMENT_CONFIRMATION} required />
            <span>{t("refundStatus.replaceConfirmation", { amount: money(refund.amountMinor, refund.currency) })}</span></label>
          <Button type="submit">{t("refundStatus.replace", { amount: money(refund.amountMinor, refund.currency) })}</Button>
        </form>
      )) : null}
      {canManage && stepUpValid ? refundStates.filter(refund => refund.legacy).map(refund => (
        <form key={`legacy-check:${refund.id}`} action={invoiceAction}>
          <input type="hidden" name="intent" value="recoverLegacyBankRefund" /><input type="hidden" name="id" value={invoice.id} /><input type="hidden" name="refundId" value={refund.id} />
          <Button type="submit">{t("refundStatus.check", { amount: money(refund.amountMinor, refund.currency) })}</Button>
        </form>
      )) : null}
      {canManage && stepUpValid ? refundStates.filter(refund => refund.legacy && refund.canReplace).map(refund => (
        <form key={`legacy-replace:${refund.id}`} action={invoiceAction} className="grid justify-items-start gap-2">
          <input type="hidden" name="intent" value="replaceLegacyReturnedBankRefund" /><input type="hidden" name="id" value={invoice.id} /><input type="hidden" name="refundId" value={refund.id} />
          <label className="flex items-start gap-2"><input type="checkbox" name="confirmation" value={LEGACY_REPLACEMENT_CONFIRMATION} required /><span>{t("refundStatus.replaceConfirmation", { amount: money(refund.amountMinor, refund.currency) })}</span></label>
          <Button type="submit">{t("refundStatus.replace", { amount: money(refund.amountMinor, refund.currency) })}</Button>
        </form>
      )) : null}
      {canManage ? interruptedReads.map(read => (
        <Card key={read.readId}>
          <CardHeader title={t("refundRecovery.interruptedTitle")} />
          <CardBody>
            <p>{t("refundRecovery.stopHint")}</p>
            <p>{t("refundRecovery.caller", { host: read.host, pid: read.pid })} · {formatDateTime(new Date(read.startedAt), timezone, locale)}</p>
            {read.liveness === "live" ? <Callout tone="warning">{t("refundRecovery.live")}</Callout> : stepUpValid ? (
              <form action={invoiceAction} className="grid justify-items-start gap-3">
                <input type="hidden" name="intent" value="reviewLegacyBankReaderStopped" /><input type="hidden" name="id" value={invoice.id} />
                <input type="hidden" name="readId" value={read.readId} /><input type="hidden" name="callerId" value={read.callerId} />
                <input type="hidden" name="originalDigest" value={read.originalDigest} /><input type="hidden" name="sourceRevision" value={read.sourceRevision} />
                <Field label={t("refundRecovery.evidence")} htmlFor={`legacy-reader-evidence-${read.readId}`}><textarea id={`legacy-reader-evidence-${read.readId}`} name="hostingEvidence" required minLength={30} maxLength={2000} className="w-full rounded border border-rule bg-surface p-2 text-ink" /></Field>
                <label className="flex items-start gap-2"><input type="checkbox" name="confirmation" value={LEGACY_READER_STOP_CONFIRMATION} required /><span>{t("refundRecovery.stopConfirmation")}</span></label>
                <Button type="submit">{t("refundRecovery.recordStop")}</Button>
              </form>
            ) : null}
          </CardBody>
        </Card>
      )) : null}
      <Card>
        <CardHeader title={t("invoices.totals")} />
        <CardBody>
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div className="flex justify-between gap-4"><dt className="text-ink-muted">{t("invoices.subtotal")}</dt><dd className="font-mono">{money(invoice.subtotalMinor, invoice.currency)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-ink-muted">{t("invoices.discount")}</dt><dd className="font-mono">{money(invoice.discountMinor, invoice.currency)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-ink-muted">{t("invoices.shippingAmount")}</dt><dd className="font-mono">{money(invoice.shippingMinor, invoice.currency)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-ink-muted">{t("invoices.taxAmount")}</dt><dd className="font-mono">{money(invoice.taxMinor, invoice.currency)}</dd></div>
            <div className="flex justify-between gap-4 font-semibold"><dt>{t("invoices.total")}</dt><dd className="font-mono">{money(invoice.totalMinor, invoice.currency)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-ink-muted">{t("invoices.paid")}</dt><dd className="font-mono">{money(invoice.paidMinor, invoice.currency)}</dd></div>
            {invoice.creditedMinor > 0 ? <div className="flex justify-between gap-4"><dt className="text-ink-muted">{t("customerInvoice.credited")}</dt><dd className="font-mono">{money(invoice.creditedMinor, invoice.currency)}</dd></div> : null}
            <div className="flex justify-between gap-4"><dt className="text-ink-muted">{t("invoices.refunded")}</dt><dd className="font-mono">{money(invoice.refundedMinor, invoice.currency)}</dd></div>
            {invoice.issuedAt ? (
              <div className="flex justify-between gap-4">
                <dt className="text-ink-muted">{t("invoices.issued")}</dt>
                <dd>{formatDateTime(invoice.issuedAt, timezone, locale)}</dd>
              </div>
            ) : null}
            {invoice.dueAt ? (
              <div className="flex justify-between gap-4">
                <dt className="text-ink-muted">{t("invoices.dueAt")}</dt>
                <dd>{formatDateTime(invoice.dueAt, timezone, locale)}</dd>
              </div>
            ) : null}
          </dl>
          {invoice.requiredTaxLegend ? <p className="mt-4 text-sm">{invoice.requiredTaxLegend}</p> : null}
          {invoice.memo ? <p className="mt-3 text-sm text-ink-muted">{invoice.memo}</p> : null}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={t("invoices.lines.title")} />
        <CardBody>
          <ul className="grid list-none gap-3 p-0">
            {bundle.lines.map((line) => {
              const amounts = invoiceLineAmounts(line);
              return (
                <li key={line.id} className="border-b border-rule pb-3 last:border-0">
                  <p className="font-medium">{line.description}</p>
                  <p className="mt-1 font-mono text-xs text-ink-muted">
                    {quantityFromMicros(line.quantityMicros)} × {money(line.unitAmountMinor, invoice.currency)} = {money(amounts.grossMinor, invoice.currency)}
                  </p>
                  {amounts.beforeTaxMinor !== null ? (
                    <p className="mt-1 font-mono text-xs text-ink-muted">
                      {t("invoices.lines.beforeTax", { amount: money(amounts.beforeTaxMinor, invoice.currency) })}
                    </p>
                  ) : null}
                  {amounts.discountMinor !== null ? (
                    <p className="mt-1 font-mono text-xs text-ink-muted">
                      {t("invoices.lines.discount", { amount: money(amounts.discountMinor, invoice.currency) })}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={t("invoices.taxLines")} />
        <CardBody>
          {bundle.taxLines.length === 0 ? (
            <p className="text-sm text-ink-muted">{t("invoices.taxLines.empty")}</p>
          ) : (
            <ul className="grid list-none gap-3 p-0">
              {bundle.taxLines.map((line) => (
                <li key={line.id} className="border-b border-rule pb-3 text-sm last:border-0">
                  <p className="font-medium">{line.rateName} · {formatPpm(line.ratePpm)} · {money(line.amountMinor, invoice.currency)}</p>
                  <p className="mt-1 text-ink-muted">{line.jurisdiction}{line.registrationNumber ? ` · ${line.registrationNumber}` : ""}</p>
                  {line.explanation ? <p className="mt-1 text-xs text-ink-muted">{line.explanation}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      {canManage && invoice.status === "draft" ? (
        <Card>
          <CardHeader title={t("invoices.issue")} />
          <CardBody>
            <form action={invoiceAction} className="grid gap-4 sm:grid-cols-[1fr_auto]">
              <input type="hidden" name="intent" value="issue" />
              <input type="hidden" name="id" value={invoice.id} />
              <Field label={t("invoices.dueAt")} htmlFor="issue-due">
                <Input id="issue-due" name="dueAt" type="date" />
              </Field>
              <div className="self-end"><Button type="submit">{t("invoices.issue")}</Button></div>
            </form>
            <p className="mt-3 text-xs text-ink-muted">{t("invoices.issueHint")}</p>
          </CardBody>
        </Card>
      ) : null}

      {/* Chasing, before and after the date. Offsets rather than absolute days
          so a re-dated invoice re-computes, and a paid one is never chased —
          decided at send time, because somebody paying yesterday is exactly
          the case a scheduled reminder gets wrong (C6.17). */}
      {canManage && invoice.dueAt && !["paid", "void", "refunded"].includes(invoice.status) ? (
        <Card>
          <CardHeader title={t("recurring.chase")} />
          <CardBody>
            {reminders.length > 0 ? (
              <ul className="grid list-none gap-1 p-0 text-sm">
                {reminders.map((reminder) => (
                  <li key={reminder.id} className="flex flex-wrap gap-3">
                    <span className="text-ink-muted">
                      {reminder.offsetDays < 0
                        ? t("recurring.before", { days: String(-reminder.offsetDays) })
                        : t("recurring.after", { days: String(reminder.offsetDays) })}
                    </span>
                    <Pill tone={reminder.status === "failed" ? "danger" : "neutral"}>
                      {t(`recurring.reminder.${reminder.status}`)}
                    </Pill>
                    {reminder.skipReason ? (
                      <span className="text-ink-muted">{reminder.skipReason}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">{t("recurring.noChasing")}</p>
            )}
            <form action={scheduleRemindersAction} className="mt-3 grid gap-2">
              <input type="hidden" name="invoiceId" value={invoice.id} />
              <div className="flex flex-wrap items-center gap-4 text-sm">
                {[-3, 1, 7, 14].map((offset) => (
                  <label key={offset} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      name="offsetDays"
                      value={offset}
                      defaultChecked={reminders.some((one) => one.offsetDays === offset)}
                    />
                    <span className="text-ink-muted">
                      {offset < 0
                        ? t("recurring.before", { days: String(-offset) })
                        : t("recurring.after", { days: String(offset) })}
                    </span>
                  </label>
                ))}
              </div>
              <div>
                <Button type="submit" variant="quiet">{t("recurring.action.chase")}</Button>
              </div>
            </form>
          </CardBody>
        </Card>
      ) : null}

      {canManage && ["draft", "sent", "viewed", "overdue", "partially_paid"].includes(invoice.status) && invoice.paidMinor === 0 && invoice.creditedMinor === 0 ? (
        <Card>
          <CardHeader title={t("invoices.void")} />
          <CardBody>
            <form action={invoiceAction} className="grid gap-4">
              <input type="hidden" name="intent" value="void" />
              <input type="hidden" name="id" value={invoice.id} />
              <Field label={t("invoices.voidReason")} htmlFor="void-reason">
                <Input id="void-reason" name="reason" minLength={3} maxLength={1000} required />
              </Field>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="confirm" value="yes" required className="mt-1" />
                {t("invoices.confirmVoid")}
              </label>
              <div><Button type="submit" variant="danger">{t("invoices.void")}</Button></div>
            </form>
          </CardBody>
        </Card>
      ) : null}

      <Card>
        <CardHeader title={t("invoices.payments")} />
        <CardBody>
          {bundle.payments.length === 0 ? (
            <p className="text-sm text-ink-muted">{t("invoices.payments.empty")}</p>
          ) : (
            <ul className="grid list-none gap-2 p-0 text-sm">
              {bundle.payments.map((payment) => (
                <li key={payment.id} className="flex flex-wrap gap-2">
                  <Pill>{payment.status}</Pill>
                  <span>{payment.provider} · {money(payment.amountMinor, payment.currency)}</span>
                  {merchantPayments.has(payment.id) ? <a className="text-accent underline" href={`/admin/payments/${payment.id}/merchant`}>{t("merchantPayments.title")}</a> : null}
                </li>
              ))}
            </ul>
          )}
          {invoice.status !== "draft" && invoice.status !== "void" && invoiceOutstanding(invoice) > 0 ? (
            <p className="mt-3 text-sm">
              <a href="/admin/payments" className="font-semibold text-accent">{t("invoices.recordPayment")}</a>
            </p>
          ) : null}
        </CardBody>
      </Card>

      {canManage && ["sent", "viewed", "partially_paid", "overdue"].includes(invoice.status) ? (
        <Card>
          <CardHeader title={t("invoices.plan.title")} />
          <CardBody>
            {plan ? (
              <div className="grid gap-3">
                <p className="text-sm text-ink-muted">
                  {t("invoices.plan.intro")} · {plan.plan.status}
                </p>
                <ul className="grid list-none gap-2 p-0 text-sm">
                  {plan.installments.map((row, index) => (
                    <li key={row.id} className="flex flex-wrap gap-3">
                      <span>{t("invoices.plan.installment", { n: index + 1 })}</span>
                      <span className="font-mono">{money(row.amountMinor, invoice.currency)}</span>
                      <span className="text-ink-muted">{formatDateTime(row.dueAt, timezone, locale)}</span>
                      <Pill tone="neutral">{row.status}</Pill>
                    </li>
                  ))}
                </ul>
                {plan.plan.status !== "cancelled" && plan.plan.status !== "completed" ? (
                  <form action={cancelPaymentPlanAction} className="grid gap-3">
                    <input type="hidden" name="invoiceId" value={invoice.id} />
                    <input type="hidden" name="planId" value={plan.plan.id} />
                    <Field label={t("invoices.plan.cancelReason")} htmlFor="plan-reason">
                      <Input id="plan-reason" name="reason" required minLength={3} maxLength={1000} />
                    </Field>
                    <div>
                      <Button type="submit" variant="danger">{t("invoices.plan.cancel")}</Button>
                    </div>
                  </form>
                ) : null}
              </div>
            ) : (
              <form action={createPaymentPlanAction} className="grid gap-4 sm:grid-cols-2">
                <input type="hidden" name="invoiceId" value={invoice.id} />
                <input type="hidden" name="currency" value={invoice.currency} />
                <input type="hidden" name="idempotencyKey" value={randomUUID()} />
                <p className="sm:col-span-2 max-w-prose text-sm text-ink-muted">{t("invoices.plan.empty")}</p>
                <Field label={t("invoices.plan.amount")} htmlFor="plan-amount1">
                  <Input id="plan-amount1" name="amount1" inputMode="decimal" required />
                </Field>
                <Field label={t("invoices.plan.due")} htmlFor="plan-due1">
                  <Input id="plan-due1" name="dueAt1" type="date" required />
                </Field>
                <Field label={t("invoices.plan.amount")} htmlFor="plan-amount2">
                  <Input id="plan-amount2" name="amount2" inputMode="decimal" required />
                </Field>
                <Field label={t("invoices.plan.due")} htmlFor="plan-due2">
                  <Input id="plan-due2" name="dueAt2" type="date" required />
                </Field>
                <div>
                  <Button type="submit">{t("invoices.plan.create")}</Button>
                </div>
              </form>
            )}
          </CardBody>
        </Card>
      ) : null}

      {canManage && invoice.dueAt && ["sent", "viewed", "partially_paid", "overdue"].includes(invoice.status) ? (
        <Card>
          <CardHeader title={t("invoices.lateFee.title")} />
          <CardBody>
            <p className="max-w-prose text-sm text-ink-muted">{t("invoices.lateFee.intro")}</p>
            <form action={assessLateFeeAction} className="mt-3 grid gap-4 sm:grid-cols-2">
              <input type="hidden" name="invoiceId" value={invoice.id} />
              <input type="hidden" name="currency" value={invoice.currency} />
              <input type="hidden" name="idempotencyKey" value={randomUUID()} />
              <Field label={t("invoices.lateFee.amount")} htmlFor="late-amount">
                <Input id="late-amount" name="amount" inputMode="decimal" required />
              </Field>
              <Field label={t("invoices.lateFee.grace")} htmlFor="late-grace">
                <Input id="late-grace" name="graceDays" inputMode="numeric" defaultValue="0" />
              </Field>
              <Field label={t("invoices.lateFee.reason")} htmlFor="late-reason">
                <Input id="late-reason" name="reason" required minLength={3} maxLength={1000} />
              </Field>
              <Field label={t("invoices.lateFee.taxReason")} htmlFor="late-tax">
                <Input id="late-tax" name="taxReason" defaultValue={t("invoices.lateFee.taxDefault")} />
              </Field>
              <div>
                <Button type="submit">{t("invoices.lateFee.assess")}</Button>
              </div>
            </form>
          </CardBody>
        </Card>
      ) : null}

      {receipts.length > 0 ? (
        <Card>
          <CardHeader title={t("invoices.receipt")} />
          <CardBody>
            <ul className="grid list-none gap-3 p-0 text-sm">
              {receipts.map((receipt) => (
                <li key={receipt.receiptNumber} className="rounded-md border border-rule p-3">
                  <p className="font-semibold">{receipt.receiptNumber}</p>
                  <p className="mt-1 text-ink-muted">
                    {receipt.payment.provider} · {money(receipt.payment.amountMinor, receipt.invoice.currency)}
                    {receipt.issuedAt ? ` · ${formatDateTime(receipt.issuedAt, timezone, locale)}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}

      <Card>
        <CardHeader title={t("invoices.credits")} />
        <CardBody>
          {bundle.creditNotes.length === 0 ? (
            <p className="text-sm text-ink-muted">{t("invoices.credits.empty")}</p>
          ) : (
            <ul className="grid list-none gap-3 p-0">
              {bundle.creditNotes.map((note) => (
                <li key={note.id} className="grid gap-3 border-b border-rule pb-3 last:border-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold">{note.number ?? t("invoices.draftNumber")}</span>
                    <Pill>{note.status}</Pill>
                    <span className="font-mono">{money(note.totalMinor, note.currency)}</span>
                  </div>
                  <p className="text-xs text-ink-muted">{note.reason}</p>
                  {canManage && note.status === "draft" ? (
                    <form action={invoiceAction}>
                      <input type="hidden" name="intent" value="issueCredit" />
                      <input type="hidden" name="id" value={invoice.id} />
                      <input type="hidden" name="creditId" value={note.id} />
                      <Button type="submit">{t("invoices.credit.issue")}</Button>
                    </form>
                  ) : null}
                  {canManage && note.status === "issued" ? (
                    <form action={invoiceAction} className="grid gap-3">
                      <input type="hidden" name="intent" value="voidCredit" />
                      <input type="hidden" name="id" value={invoice.id} />
                      <input type="hidden" name="creditId" value={note.id} />
                      <Field label={t("invoices.voidReason")} htmlFor={`void-credit-${note.id}`}>
                        <Input id={`void-credit-${note.id}`} name="reason" minLength={3} required />
                      </Field>
                      <label className="flex items-start gap-2 text-sm">
                        <input type="checkbox" name="confirm" value="yes" required className="mt-1" />
                        {t("invoices.credit.confirm")}
                      </label>
                      <div><Button type="submit" variant="danger">{t("invoices.credit.void")}</Button></div>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {canManage && invoice.status !== "draft" && invoice.status !== "void" ? (
            <form action={invoiceAction} className="mt-4 grid gap-4 rounded-md border border-rule p-4">
              <input type="hidden" name="intent" value="credit" />
              <input type="hidden" name="id" value={invoice.id} />
              <input type="hidden" name="currency" value={invoice.currency} />
              <input type="hidden" name="idempotencyKey" value={`admin-credit-${randomUUID()}`} />
              <Field label={t("invoices.credit.reason")} htmlFor="credit-reason">
                <Input id="credit-reason" name="reason" minLength={3} maxLength={1000} required />
              </Field>
              <Field label={t("invoices.description")} htmlFor="credit-description">
                <Input id="credit-description" name="description" required maxLength={1000} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label={t("invoices.quantity")} htmlFor="credit-quantity">
                  <Input id="credit-quantity" name="quantity" defaultValue="1" />
                </Field>
                <Field label={t("invoices.subtotal")} htmlFor="credit-subtotal">
                  <Input id="credit-subtotal" name="subtotal" inputMode="decimal" required />
                </Field>
                <Field label={t("invoices.taxAmount")} htmlFor="credit-tax">
                  <Input id="credit-tax" name="tax" inputMode="decimal" />
                </Field>
              </div>
              <div><Button type="submit">{t("invoices.credit.create")}</Button></div>
            </form>
          ) : null}
        </CardBody>
      </Card>
    </div>
  );
}
