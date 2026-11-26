import { and, desc, eq, or } from "drizzle-orm";
import { domainToASCII } from "node:url";
import { isIP } from "node:net";
import { z } from "zod";
import { tlsCertificates } from "../../drizzle/schema";
import { getDb } from "../db";
import { protectedProcedure, router } from "../_core/trpc";
import { advanceOrder, decryptIssuedPrivateKey, prepareOrder, submitDnsProof } from "../services/acme";
import { TRPCError } from "@trpc/server";

function normalizeDomain(input: string): string {
  const domain = domainToASCII(input.trim().replace(/\.$/, "").toLowerCase());
  const labels = domain.split(".");
  if (
    !domain || domain.length > 253 || !domain.includes(".") || isIP(domain) ||
    labels.some((label) => !label || label.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label)) ||
    labels.at(-1)!.length < 2
  ) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "أدخل نطاقًا عامًا صحيحًا تملكه، مثل example.com." });
  }
  return domain;
}

async function requiredDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة حاليًا." });
  return db;
}

const safeSelect = {
  id: tlsCertificates.id,
  domain: tlsCertificates.domain,
  contactEmail: tlsCertificates.contactEmail,
  status: tlsCertificates.status,
  issuer: tlsCertificates.issuer,
  challengeName: tlsCertificates.challengeName,
  challengeValue: tlsCertificates.challengeValue,
  issuedAt: tlsCertificates.issuedAt,
  expiresAt: tlsCertificates.expiresAt,
  alertDays: tlsCertificates.alertDays,
  renewalLeadDays: tlsCertificates.renewalLeadDays,
  errorMessage: tlsCertificates.errorMessage,
  createdAt: tlsCertificates.createdAt,
};

export const certificatesRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    const db = await requiredDb();
    return db.select(safeSelect).from(tlsCertificates)
      .where(eq(tlsCertificates.userId, ctx.user.id))
      .orderBy(desc(tlsCertificates.createdAt));
  }),

  createOrder: protectedProcedure.input(z.object({
    domain: z.string().min(1).max(253),
    contactEmail: z.string().email().max(320),
    alertDays: z.number().int().min(1).max(60).default(14),
    renewalLeadDays: z.number().int().min(7).max(60).default(30),
  })).mutation(async ({ ctx, input }) => {
    const domain = normalizeDomain(input.domain);
    const db = await requiredDb();
    const [activeOrder] = await db.select({ id: tlsCertificates.id }).from(tlsCertificates).where(and(
      eq(tlsCertificates.userId, ctx.user.id),
      eq(tlsCertificates.domain, domain),
      or(eq(tlsCertificates.status, "pending_dns"), eq(tlsCertificates.status, "validating")),
    )).limit(1);
    if (activeOrder) {
      throw new TRPCError({ code: "CONFLICT", message: "يوجد طلب إصدار نشط لهذا النطاق. أكمل التحقق أو انتظر نتيجته أولًا." });
    }
    let prepared;
    try {
      prepared = await prepareOrder(domain, input.contactEmail);
    } catch (error) {
      console.error("[ACME] Could not prepare certificate order", error instanceof Error ? error.name : "unknown error");
      const message = error instanceof Error && error.message.includes("APP_ENCRYPTION_KEY")
        ? "يلزم إعداد سر التشفير الخادمي قبل إصدار الشهادات."
        : "تعذر بدء طلب الشهادة لدى جهة الإصدار. تحقق من النطاق والبريد وحاول لاحقًا.";
      throw new TRPCError({ code: "PRECONDITION_FAILED", message });
    }
    const inserted = await db.insert(tlsCertificates).values({
      userId: ctx.user.id,
      domain,
      contactEmail: input.contactEmail,
      status: "pending_dns",
      acmeOrderUrl: prepared.orderUrl,
      acmeAccountUrl: prepared.accountUrl,
      encryptedAccountKey: prepared.encryptedAccountKey,
      encryptedPrivateKey: prepared.encryptedPrivateKey,
      csrPem: prepared.csrPem,
      challengeName: prepared.challengeName,
      challengeValue: prepared.challengeValue,
      alertDays: input.alertDays,
      renewalLeadDays: input.renewalLeadDays,
    }).$returningId();
    const id = inserted[0]?.id;
    if (!id) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "لم نتمكن من حفظ طلب الشهادة." });
    return { id: Number(id), domain, challengeName: prepared.challengeName, challengeValue: prepared.challengeValue, status: "pending_dns" as const };
  }),

  verifyDns: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const db = await requiredDb();
    const [row] = await db.select().from(tlsCertificates).where(and(
      eq(tlsCertificates.id, input.id), eq(tlsCertificates.userId, ctx.user.id),
    )).limit(1);
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "لم يتم العثور على طلب الشهادة." });
    if (row.status === "issued") return { status: "issued" as const };
    try {
      await submitDnsProof(row);
      await db.update(tlsCertificates).set({ status: "validating", errorMessage: null }).where(eq(tlsCertificates.id, row.id));
      return { status: "validating" as const };
    } catch (error) {
      if (error instanceof Error && error.message === "DNS_TXT_NOT_VISIBLE") {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "لم يظهر سجل TXT المطلوب بعد. انتظر انتشار DNS ثم أعد التحقق." });
      }
      console.error("[ACME] DNS proof submission failed", error instanceof Error ? error.name : "unknown error");
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "تعذر إرسال إثبات DNS إلى جهة الإصدار. تحقق من السجل وحاول مجددًا." });
    }
  }),

  refresh: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const db = await requiredDb();
    const [row] = await db.select().from(tlsCertificates).where(and(
      eq(tlsCertificates.id, input.id), eq(tlsCertificates.userId, ctx.user.id),
    )).limit(1);
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "لم يتم العثور على طلب الشهادة." });
    if (row.status === "issued") return { status: "issued" as const };
    try {
      const result = await advanceOrder(row);
      if (result.status === "issued") {
        await db.update(tlsCertificates).set({
          status: "issued",
          certificatePem: result.certificatePem,
          issuedAt: new Date(),
          expiresAt: result.expiresAt,
          errorMessage: null,
          encryptedAccountKey: null,
          acmeOrderUrl: null,
          acmeAccountUrl: null,
          csrPem: null,
          challengeName: null,
          challengeValue: null,
        }).where(eq(tlsCertificates.id, row.id));
      } else if (result.status === "failed") {
        await db.update(tlsCertificates).set({ status: "failed", errorMessage: result.errorMessage }).where(eq(tlsCertificates.id, row.id));
      }
      return { status: result.status, errorMessage: result.status === "failed" ? result.errorMessage : undefined };
    } catch (error) {
      console.error("[ACME] Certificate status refresh failed", error instanceof Error ? error.name : "unknown error");
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "تعذر تحديث حالة الإصدار الآن. حاول مرة أخرى بعد قليل." });
    }
  }),

  updatePreferences: protectedProcedure.input(z.object({
    id: z.number().int().positive(),
    alertDays: z.number().int().min(1).max(60),
    renewalLeadDays: z.number().int().min(7).max(60),
  })).mutation(async ({ ctx, input }) => {
    const db = await requiredDb();
    const [row] = await db.select({ id: tlsCertificates.id }).from(tlsCertificates).where(and(
      eq(tlsCertificates.id, input.id), eq(tlsCertificates.userId, ctx.user.id),
    )).limit(1);
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "لم يتم العثور على الشهادة." });
    await db.update(tlsCertificates).set({ alertDays: input.alertDays, renewalLeadDays: input.renewalLeadDays })
      .where(eq(tlsCertificates.id, input.id));
    return { success: true };
  }),

  downloadBundle: protectedProcedure.input(z.object({ id: z.number().int().positive() })).query(async ({ ctx, input }) => {
    const db = await requiredDb();
    const [row] = await db.select().from(tlsCertificates).where(and(
      eq(tlsCertificates.id, input.id), eq(tlsCertificates.userId, ctx.user.id),
    )).limit(1);
    if (!row || row.status !== "issued" || !row.certificatePem || !row.encryptedPrivateKey) {
      throw new TRPCError({ code: "NOT_FOUND", message: "ملفات PEM متاحة بعد إصدار الشهادة فقط." });
    }
    return {
      domain: row.domain,
      certificatePem: row.certificatePem,
      privateKeyPem: decryptIssuedPrivateKey(row),
    };
  }),
});
