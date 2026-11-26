import * as acme from "acme-client";
import { resolveTxt } from "node:dns/promises";
import { assertEncryptionReady, decryptPrivateMaterial, encryptPrivateMaterial } from "./certificateCrypto";
import type { TlsCertificate } from "../../drizzle/schema";

export type PreparedOrder = {
  orderUrl: string;
  accountUrl: string;
  encryptedAccountKey: string;
  encryptedPrivateKey: string;
  csrPem: string;
  challengeName: string;
  challengeValue: string;
};

function makeClient(row: TlsCertificate) {
  if (!row.encryptedAccountKey || !row.acmeAccountUrl) {
    throw new Error("ACME account data is missing");
  }
  const accountKey = decryptPrivateMaterial(row.encryptedAccountKey);
  return new acme.Client({
    directoryUrl: acme.directory.letsencrypt.production,
    accountKey,
    accountUrl: row.acmeAccountUrl,
    backoffAttempts: 1,
    backoffMin: 1000,
    backoffMax: 1000,
  });
}

export async function prepareOrder(domain: string, contactEmail: string): Promise<PreparedOrder> {
  assertEncryptionReady();
  const accountKey = await acme.crypto.createPrivateRsaKey(2048);
  const [privateKey, csr] = await acme.crypto.createCsr({
    commonName: domain,
    altNames: [domain],
    keySize: 2048,
    emailAddress: contactEmail,
  });
  const client = new acme.Client({
    directoryUrl: acme.directory.letsencrypt.production,
    accountKey,
    backoffAttempts: 1,
    backoffMin: 1000,
    backoffMax: 1000,
  });

  await client.createAccount({ termsOfServiceAgreed: true, contact: [`mailto:${contactEmail}`] });
  const accountUrl = client.getAccountUrl();
  const order = await client.createOrder({ identifiers: [{ type: "dns", value: domain }] });
  const authorizations = await client.getAuthorizations(order);
  const authorization = authorizations.find((item) => item.identifier.value === domain);
  const challenge = authorization?.challenges.find((item) => item.type === "dns-01");
  if (!challenge) throw new Error("Let’s Encrypt did not provide a DNS-01 challenge");

  return {
    orderUrl: order.url,
    accountUrl,
    encryptedAccountKey: encryptPrivateMaterial(accountKey.toString("utf8")),
    encryptedPrivateKey: encryptPrivateMaterial(privateKey.toString("utf8")),
    csrPem: csr.toString("utf8"),
    challengeName: `_acme-challenge.${domain}`,
    challengeValue: await client.getChallengeKeyAuthorization(challenge),
  };
}

export async function submitDnsProof(row: TlsCertificate): Promise<void> {
  if (!row.acmeOrderUrl || !row.challengeName || !row.challengeValue) {
    throw new Error("ACME DNS challenge data is missing");
  }
  let records: string[][];
  try {
    records = await resolveTxt(row.challengeName);
  } catch {
    throw new Error("DNS_TXT_NOT_VISIBLE");
  }
  const values = records.flat().map((value) => value.trim().replace(/^"|"$/g, ""));
  if (!values.includes(row.challengeValue)) {
    throw new Error("DNS_TXT_NOT_VISIBLE");
  }

  const client = makeClient(row);
  const order = await client.getOrder({ url: row.acmeOrderUrl } as acme.Order);
  const authorizations = await client.getAuthorizations(order);
  for (const authorization of authorizations) {
    if (authorization.status === "valid") continue;
    const challenge = authorization.challenges.find((item) => item.type === "dns-01");
    if (!challenge) throw new Error("Let’s Encrypt DNS challenge is unavailable");
    await client.completeChallenge(challenge);
  }
}

export type OrderProgress =
  | { status: "validating" }
  | { status: "failed"; errorMessage: string }
  | { status: "issued"; certificatePem: string; expiresAt: Date };

export async function advanceOrder(row: TlsCertificate): Promise<OrderProgress> {
  if (!row.acmeOrderUrl || !row.csrPem || !row.encryptedPrivateKey) {
    throw new Error("ACME order data is missing");
  }
  const client = makeClient(row);
  let order = await client.getOrder({ url: row.acmeOrderUrl } as acme.Order);
  if (order.status === "invalid") {
    return { status: "failed", errorMessage: "أبلغت جهة الإصدار أن التحقق غير صالح. راجع سجل DNS ثم ابدأ طلبًا جديدًا." };
  }
  if (order.status === "ready") {
    order = await client.finalizeOrder(order, row.csrPem);
  }
  if (order.status !== "valid") return { status: "validating" };

  const certificatePem = await client.getCertificate(order);
  const details = acme.crypto.readCertificateInfo(certificatePem);
  return { status: "issued", certificatePem, expiresAt: details.notAfter };
}

export function decryptIssuedPrivateKey(row: TlsCertificate): string {
  if (row.status !== "issued" || !row.encryptedPrivateKey) {
    throw new Error("A private key is available only for an issued certificate");
  }
  return decryptPrivateMaterial(row.encryptedPrivateKey);
}
