import { z } from "zod";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { processRefundRequest } from "./agent";
import {
  createRefundRequest,
  getRefundRequestById,
  getRefundRequestsByCustomerId,
  getLatestRefundPolicy,
  getCustomerByEmail,
  getCustomerOrders,
  getAgentLogsByRefundRequestId,
  getAllRefundRequests,
  deleteRefundRequest,
  getOrderById,
} from "./db";
import { TRPCError } from "@trpc/server";

export const refundRouter = router({
  /**
   * Get the current refund policy
   */
  getPolicy: publicProcedure.query(async () => {
    const policy = await getLatestRefundPolicy();
    if (!policy) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Refund policy not found",
      });
    }
    return policy;
  }),

  /**
   * Submit a refund request
   */
  submitRequest: publicProcedure
    .input(
      z.object({
        email: z.string().email(),
        orderId: z.number().int().positive(),
        reason: z.string().min(10).max(500),
        productCondition: z.enum(["unopened", "like_new", "good", "fair", "poor"]),
      })
    )
    .mutation(async ({ input }) => {
      // Find customer by email
      const customer = await getCustomerByEmail(input.email);
      if (!customer) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Customer not found",
        });
      }

      // Verify order belongs to customer
      const order = await getOrderById(input.orderId);
      if (!order || order.order.customerId !== customer.id) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Order not found or does not belong to customer",
        });
      }

      // Create refund request
      const requestId = await createRefundRequest({
        customerId: customer.id,
        orderId: input.orderId,
        reason: input.reason,
        productCondition: input.productCondition,
      });

      // Process refund request with agent
      let decision;
      try {
        decision = await processRefundRequest(
          requestId,
          customer.id,
          input.orderId,
          input.reason,
          input.productCondition
        );
      } catch (err) {
        // Don't leave an orphaned "pending" row behind on failure.
        await deleteRefundRequest(requestId).catch(() => {});
        const msg = err instanceof Error ? err.message : String(err);
        if (/\b429\b/.test(msg) || /rate.?limit/i.test(msg)) {
          throw new TRPCError({
            code: "TOO_MANY_REQUESTS",
            message:
              "Groq rate limit reached. Please wait a few seconds and try again.",
          });
        }
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: msg });
      }

      // Fetch the updated request
      const refundRequest = await getRefundRequestById(requestId);

      return {
        requestId,
        status: refundRequest?.status || "pending",
        decision: decision.decision,
        approved: decision.approved,
        refundPercentage: decision.refundPercentage,
        reasoning: decision.reasoning,
      };
    }),

  /**
   * Get refund request status for a customer
   */
  getRequestStatus: publicProcedure
    .input(
      z.object({
        email: z.string().email(),
        requestId: z.number().int().positive(),
      })
    )
    .query(async ({ input }) => {
      const customer = await getCustomerByEmail(input.email);
      if (!customer) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Customer not found",
        });
      }

      const refundRequest = await getRefundRequestById(input.requestId);
      if (!refundRequest || refundRequest.customerId !== customer.id) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Refund request not found",
        });
      }

      return refundRequest;
    }),

  /**
   * Get all refund requests for a customer
   */
  getCustomerRequests: publicProcedure
    .input(z.object({ email: z.string().email() }))
    .query(async ({ input }) => {
      const customer = await getCustomerByEmail(input.email);
      if (!customer) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Customer not found",
        });
      }

      const requests = await getRefundRequestsByCustomerId(customer.id);
      return requests;
    }),

  /**
   * Get customer order history (for refund eligibility check)
   */
  getCustomerOrders: publicProcedure
    .input(z.object({ email: z.string().email() }))
    .query(async ({ input }) => {
      const customer = await getCustomerByEmail(input.email);
      if (!customer) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Customer not found",
        });
      }

      const orders = await getCustomerOrders(customer.id);
      return orders;
    }),

  /**
   * Admin: Get all refund requests with agent logs
   */
  adminGetAllRequests: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user?.role !== "admin") {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Admin access required",
      });
    }

    return await getAllRefundRequests();
  }),

  /**
   * Admin: delete a refund request and its reasoning logs.
   */
  adminDeleteRequest: protectedProcedure
    .input(z.object({ requestId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user?.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Admin access required" });
      }
      await deleteRefundRequest(input.requestId);
      return { success: true };
    }),













  /**
   * Admin: Get refund request details with agent reasoning logs
   */
  adminGetRequestDetails: protectedProcedure
    .input(z.object({ requestId: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      if (ctx.user?.role !== "admin") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Admin access required",
        });
      }

      const refundRequest = await getRefundRequestById(input.requestId);
      if (!refundRequest) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Refund request not found",
        });
      }

      const agentLogs = await getAgentLogsByRefundRequestId(input.requestId);

      return {
        refundRequest,
        agentLogs,
      };
    }),
});
