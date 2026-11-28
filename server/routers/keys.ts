import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { accessKeys } from "../../drizzle/schema";
import { getDb } from "../db";
import { protectedProcedure, router } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { generateAccessKey } from "../services/keyGenerator";

async function requiredDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "قاعدة البيانات غير متاحة حاليًا." });
  return db;
}

const keySummary = {
  id: accessKeys.id,
  name: accessKeys.name,
  category: accessKeys.category,
  status: accessKeys.status,
  maxDevices: accessKeys.maxDevices,
  usedDevices: accessKeys.usedDevices,
  expiresAt: accessKeys.expiresAt,
  notes: accessKeys.notes,
  createdAt: accessKeys.createdAt,
  updatedAt: accessKeys.updatedAt,
};

export const keysRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    const db = await requiredDb();
    return db.select(keySummary).from(accessKeys)
      .where(eq(accessKeys.userId, ctx.user.id))
      .orderBy(desc(accessKeys.createdAt));
  }),

  create: protectedProcedure.input(z.object({
    name: z.string().trim().min(1).max(120),
    category: z.enum(["software", "game", "vpn", "api"]),
    durationDays: z.number().int().min(1).max(3650).nullable(),
    maxDevices: z.number().int().min(1).max(10000),
    usedDevices: z.number().int().min(0).max(10000).default(0),
    notes: z.string().trim().max(1000).nullable().default(null),
  })).mutation(async ({ ctx, input }) => {
    if (input.usedDevices > input.maxDevices) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "عدد الأجهزة المستخدمة لا يمكن أن يتجاوز الحد المسموح." });
    }
    const db = await requiredDb();
    const keyValue = generateAccessKey();
    const expiresAt = input.durationDays === null
      ? null
      : new Date(Date.now() + input.durationDays * 24 * 60 * 60 * 1000);
    const inserted = await db.insert(accessKeys).values({
      userId: ctx.user.id,
      name: input.name,
      keyValue,
      category: input.category,
      status: "active",
      maxDevices: input.maxDevices,
      usedDevices: input.usedDevices,
      expiresAt,
      notes: input.notes,
    }).$returningId();
    const id = Number(inserted[0]?.id);
    if (!id) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "تعذر حفظ المفتاح في قاعدة البيانات." });
    return { id, keyValue, expiresAt, success: true };
  }),

  getValue: protectedProcedure.input(z.object({ id: z.number().int().positive() })).query(async ({ ctx, input }) => {
    const db = await requiredDb();
    const [row] = await db.select({ keyValue: accessKeys.keyValue }).from(accessKeys).where(and(
      eq(accessKeys.id, input.id), eq(accessKeys.userId, ctx.user.id),
    )).limit(1);
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "لم يتم العثور على المفتاح." });
    return { keyValue: row.keyValue };
  }),

  setStatus: protectedProcedure.input(z.object({
    id: z.number().int().positive(),
    status: z.enum(["active", "paused", "revoked"]),
  })).mutation(async ({ ctx, input }) => {
    const db = await requiredDb();
    const result = await db.update(accessKeys).set({ status: input.status }).where(and(
      eq(accessKeys.id, input.id), eq(accessKeys.userId, ctx.user.id),
    ));
    if (!result[0]?.affectedRows) throw new TRPCError({ code: "NOT_FOUND", message: "لم يتم العثور على المفتاح." });
    return { success: true };
  }),

  updateDevices: protectedProcedure.input(z.object({
    id: z.number().int().positive(),
    maxDevices: z.number().int().min(1).max(10000),
    usedDevices: z.number().int().min(0).max(10000),
  })).mutation(async ({ ctx, input }) => {
    if (input.usedDevices > input.maxDevices) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "عدد الأجهزة المستخدمة لا يمكن أن يتجاوز الحد المسموح." });
    }
    const db = await requiredDb();
    const result = await db.update(accessKeys).set({ maxDevices: input.maxDevices, usedDevices: input.usedDevices }).where(and(
      eq(accessKeys.id, input.id), eq(accessKeys.userId, ctx.user.id),
    ));
    if (!result[0]?.affectedRows) throw new TRPCError({ code: "NOT_FOUND", message: "لم يتم العثور على المفتاح." });
    return { success: true };
  }),

  delete: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const db = await requiredDb();
    const result = await db.delete(accessKeys).where(and(
      eq(accessKeys.id, input.id), eq(accessKeys.userId, ctx.user.id),
    ));
    if (!result[0]?.affectedRows) throw new TRPCError({ code: "NOT_FOUND", message: "لم يتم العثور على المفتاح." });
    return { success: true };
  }),
});
