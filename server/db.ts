import { desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { InsertUser, users, customers, orders, products, refundRequests, agentLogs, refundPolicy } from "../drizzle/schema";
import { ENV } from './_core/env';

let _db: ReturnType<typeof drizzle> | null = null;

// Lazily create the drizzle instance so local tooling can run without a DB.
export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = 'admin';
      updateSet.role = 'admin';
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);

  return result.length > 0 ? result[0] : undefined;
}

// CRM Queries
export async function getCustomerByEmail(email: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(customers).where(eq(customers.email, email)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function getCustomerById(customerId: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(customers).where(eq(customers.id, customerId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function getCustomerOrders(customerId: number) {
  const db = await getDb();
  if (!db) return [];
  return await db
    .select({
      order: orders,
      product: products,
    })
    .from(orders)
    .innerJoin(products, eq(orders.productId, products.id))
    .where(eq(orders.customerId, customerId));
}

export async function getOrderById(orderId: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db
    .select({
      order: orders,
      product: products,
      customer: customers,
    })
    .from(orders)
    .innerJoin(products, eq(orders.productId, products.id))
    .innerJoin(customers, eq(orders.customerId, customers.id))
    .where(eq(orders.id, orderId))
    .limit(1);
  return result.length > 0 ? result[0] : undefined;
}

// Refund Policy Queries
export async function getLatestRefundPolicy() {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db
    .select()
    .from(refundPolicy)
    .orderBy(desc(refundPolicy.version))
    .limit(1);
  return result.length > 0 ? result[0] : undefined;
}

// Refund Request Queries
export async function createRefundRequest(data: {
  customerId: number;
  orderId: number;
  reason: string;
  productCondition: 'unopened' | 'like_new' | 'good' | 'fair' | 'poor';
}) {
  const db = await getDb();
  if (!db) throw new Error('Database not available');
  const [result] = await db.insert(refundRequests).values(data);
  return result.insertId;
}

export async function getRefundRequestById(requestId: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(refundRequests).where(eq(refundRequests.id, requestId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function updateRefundRequest(requestId: number, data: Partial<{
  status: 'pending' | 'approved' | 'denied';
  agentDecision: string;
  agentReasoning: string;
  decidedAt: Date;
}>) {
  const db = await getDb();
  if (!db) throw new Error('Database not available');
  await db.update(refundRequests).set(data).where(eq(refundRequests.id, requestId));
}

export async function getRefundRequestsByCustomerId(customerId: number) {
  const db = await getDb();
  if (!db) return [];
  return await db.select().from(refundRequests).where(eq(refundRequests.customerId, customerId));
}

export async function deleteRefundRequest(requestId: number) {
  const db = await getDb();
  if (!db) return;
  // Remove the reasoning logs first, then the request itself.
  await db.delete(agentLogs).where(eq(agentLogs.refundRequestId, requestId));
  await db.delete(refundRequests).where(eq(refundRequests.id, requestId));
}

export async function getAllRefundRequests() {
  const db = await getDb();
  if (!db) return [];
  return await db
    .select({
      id: refundRequests.id,
      customerId: refundRequests.customerId,
      orderId: refundRequests.orderId,
      status: refundRequests.status,
      agentDecision: refundRequests.agentDecision,
      reason: refundRequests.reason,
      productCondition: refundRequests.productCondition,
      createdAt: refundRequests.createdAt,
      decidedAt: refundRequests.decidedAt,
      customerEmail: customers.email,
      customerName: customers.name,
    })
    .from(refundRequests)
    .leftJoin(customers, eq(refundRequests.customerId, customers.id))
    .orderBy(desc(refundRequests.createdAt));
}

// Agent Log Queries
export async function createAgentLog(data: {
  refundRequestId: number;
  toolName: string;
  toolInput?: unknown;
  toolOutput?: unknown;
  reasoning?: string;
}) {
  const db = await getDb();
  if (!db) throw new Error('Database not available');
  const [result] = await db.insert(agentLogs).values(data);
  return result.insertId;
}

export async function getAgentLogsByRefundRequestId(refundRequestId: number) {
  const db = await getDb();
  if (!db) return [];
  return await db.select().from(agentLogs).where(eq(agentLogs.refundRequestId, refundRequestId));
}
