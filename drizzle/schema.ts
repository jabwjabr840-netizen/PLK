import { index, int, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const tlsCertificates = mysqlTable("tls_certificates", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
  domain: varchar("domain", { length: 253 }).notNull(),
  contactEmail: varchar("contactEmail", { length: 320 }).notNull(),
  status: mysqlEnum("status", ["pending_dns", "validating", "issued", "failed"]).default("pending_dns").notNull(),
  issuer: varchar("issuer", { length: 128 }).default("Let's Encrypt").notNull(),
  acmeOrderUrl: text("acmeOrderUrl"),
  acmeAccountUrl: text("acmeAccountUrl"),
  encryptedAccountKey: text("encryptedAccountKey"),
  encryptedPrivateKey: text("encryptedPrivateKey"),
  csrPem: text("csrPem"),
  challengeName: varchar("challengeName", { length: 255 }),
  challengeValue: text("challengeValue"),
  certificatePem: text("certificatePem"),
  issuedAt: timestamp("issuedAt"),
  expiresAt: timestamp("expiresAt"),
  alertDays: int("alertDays").default(14).notNull(),
  renewalLeadDays: int("renewalLeadDays").default(30).notNull(),
  errorMessage: text("errorMessage"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  userIdIdx: index("tls_cert_user_idx").on(table.userId),
  domainIdx: index("tls_cert_domain_idx").on(table.domain),
  statusIdx: index("tls_cert_status_idx").on(table.status),
}));

export const accessKeys = mysqlTable("access_keys", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 120 }).notNull(),
  keyValue: varchar("keyValue", { length: 128 }).notNull(),
  category: mysqlEnum("category", ["software", "game", "vpn", "api"]).default("software").notNull(),
  status: mysqlEnum("status", ["active", "paused", "revoked"]).default("active").notNull(),
  maxDevices: int("maxDevices").default(1).notNull(),
  usedDevices: int("usedDevices").default(0).notNull(),
  expiresAt: timestamp("expiresAt"),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  userIdIdx: index("access_key_user_idx").on(table.userId),
  statusIdx: index("access_key_status_idx").on(table.status),
  expiryIdx: index("access_key_expiry_idx").on(table.expiresAt),
}));

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type TlsCertificate = typeof tlsCertificates.$inferSelect;
export type AccessKey = typeof accessKeys.$inferSelect;
