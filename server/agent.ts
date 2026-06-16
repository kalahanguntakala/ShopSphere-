import { invokeLLM } from "./_core/llm";
import {
  getLatestRefundPolicy,
  getOrderById,
  getCustomerById,
  getCustomerOrders,
  createAgentLog,
  updateRefundRequest,
} from "./db";

export interface AgentToolResult {
  toolName: string;
  input: unknown;
  output: unknown;
  reasoning: string;
}

export interface RefundDecision {
  approved: boolean;
  decision: string;
  reasoning: string;
  refundPercentage: number;
  toolCalls: AgentToolResult[];
}

/**
 * Tool: Check if refund request is within the return window
 */
async function validateReturnWindow(
  orderId: number,
  returnWindowDays: number
): Promise<{ isValid: boolean; daysOld: number; message: string }> {
  const order = await getOrderById(orderId);
  if (!order) {
    return {
      isValid: false,
      daysOld: -1,
      message: "Order not found",
    };
  }

  const orderDate = new Date(order.order.orderDate);
  const now = new Date();
  const daysOld = Math.floor((now.getTime() - orderDate.getTime()) / (1000 * 60 * 60 * 24));

  // Policy exception: Electronics have a shorter 15-day window than the
  // standard 30 days. Apply the tighter limit for that category.
  const category = order.product.category;
  const effectiveWindow = category === "Electronics" ? 15 : returnWindowDays;
  const isValid = daysOld <= effectiveWindow;

  return {
    isValid,
    daysOld,
    message: isValid
      ? `Order is ${daysOld} days old, within the ${effectiveWindow}-day return window for ${category}`
      : `Order is ${daysOld} days old, exceeds the ${effectiveWindow}-day return window for ${category}`,
  };
}

/**
 * Tool: Check if product category is returnable
 */
async function validateProductCategory(
  orderId: number,
  nonReturnableCategories: string[]
): Promise<{ isReturnable: boolean; category: string; message: string }> {
  const order = await getOrderById(orderId);
  if (!order) {
    return {
      isReturnable: false,
      category: "unknown",
      message: "Order not found",
    };
  }

  const category = order.product.category;
  const isReturnable = !nonReturnableCategories.includes(category);

  return {
    isReturnable,
    category,
    message: isReturnable
      ? `Product category "${category}" is returnable`
      : `Product category "${category}" is non-returnable per policy`,
  };
}

/**
 * Tool: Validate product condition and calculate refund percentage
 */
async function validateProductCondition(
  condition: string,
  conditionRequirements: Record<string, { refundPercentage: number; description: string }>
): Promise<{ isValid: boolean; refundPercentage: number; message: string }> {
  const conditionData = conditionRequirements[condition as keyof typeof conditionRequirements];

  if (!conditionData) {
    return {
      isValid: false,
      refundPercentage: 0,
      message: `Invalid condition: "${condition}"`,
    };
  }

  return {
    isValid: true,
    refundPercentage: conditionData.refundPercentage,
    message: `Product condition "${condition}" qualifies for ${conditionData.refundPercentage}% refund: ${conditionData.description}`,
  };
}

/**
 * Tool: Check customer history for fraud patterns
 */
async function checkCustomerHistory(customerId: number): Promise<{
  trustScore: number;
  refundCount: number;
  totalOrderCount: number;
  message: string;
}> {
  const customer = await getCustomerById(customerId);
  if (!customer) {
    return {
      trustScore: 0,
      refundCount: 0,
      totalOrderCount: 0,
      message: "Customer not found",
    };
  }

  // Get customer's order history to calculate trust score
  const customerOrders = await getCustomerOrders(customerId);
  const totalOrderCount = customerOrders.length;

  // Base trust score on account status and order history
  let trustScore = 50; // Base score
  if (customer.accountStatus === "active") trustScore += 35;
  if (totalOrderCount >= 5) trustScore += 15; // Loyal customer

  // In a production system, we would also check:
  // - Chargeback history
  // - Previous refund abuse patterns
  // - Return rate vs. average
  // - Account age
  // For now, we use a simplified model based on available data

  return {
    trustScore: Math.min(trustScore, 100),
    refundCount: 0, // Would be fetched from refund history in production
    totalOrderCount,
    message: `Customer "${customer.name}" (ID: ${customerId}) has trust score ${Math.min(trustScore, 100)}/100 with ${totalOrderCount} total orders and status: ${customer.accountStatus}`,
  };
}

/**
 * Main agent loop: Process refund request with LLM function calling
 */
export async function processRefundRequest(
  refundRequestId: number,
  customerId: number,
  orderId: number,
  reason: string,
  productCondition: string
): Promise<RefundDecision> {
  const toolCalls: AgentToolResult[] = [];

  // Fetch refund policy
  const policy = await getLatestRefundPolicy();
  if (!policy) {
    throw new Error("Refund policy not found");
  }

  const returnWindowDays = policy.returnWindowDays;
  const nonReturnableCategories = (policy.nonReturnableCategories as string[]) || [];
  const conditionRequirements = (policy.conditionRequirements as Record<
    string,
    { refundPercentage: number; description: string }
  >) || {};

  // Define tools for the LLM
  const tools = [
    {
      type: "function",
      function: {
        name: "validate_return_window",
        description: "Check if the order is within the return window",
        parameters: {
          type: "object",
          properties: {
            orderId: { type: "number", description: "The order ID" },
          },
          required: ["orderId"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "validate_product_category",
        description: "Check if the product category is returnable",
        parameters: {
          type: "object",
          properties: {
            orderId: { type: "number", description: "The order ID" },
          },
          required: ["orderId"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "validate_product_condition",
        description: "Validate product condition and get refund percentage",
        parameters: {
          type: "object",
          properties: {
            condition: { type: "string", description: "Product condition (unopened, like_new, good, fair, poor)" },
          },
          required: ["condition"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "check_customer_history",
        description: "Check customer history for fraud patterns and trust score",
        parameters: {
          type: "object",
          properties: {
            customerId: { type: "number", description: "The customer ID" },
          },
          required: ["customerId"],
        },
      },
    },
  ];

  // Compact policy summary (instead of the full document) — keeps each LLM call
  // small so a whole refund stays well under the rate-limit token budget.
  const conditionSummary = Object.entries(conditionRequirements)
    .map(([k, v]) => `${k} ${(v as { refundPercentage: number }).refundPercentage}%`)
    .join(", ");
  const systemPrompt = `You are a refund decision agent for an e-commerce platform. Use the validation tools to check the request, then make a final decision (approved or denied) with brief reasoning.

REFUND POLICY (summary):
- Return window: ${returnWindowDays} days (Electronics: 15 days). Outside the window -> deny, unless the item is defective/damaged.
- Non-returnable categories: ${nonReturnableCategories.join(", ") || "none"}.
- Refund % by condition: ${conditionSummary}.
- Defective or damaged items: full refund.

Call the validation tools (return window, product category, product condition, customer history), then decide. Be fair but strict. Keep your final reasoning to 2-3 sentences.`;

  // Initial message for the agent
  const userMessage = `Process this refund request:
- Customer ID: ${customerId}
- Order ID: ${orderId}
- Reason: ${reason}
- Product Condition: ${productCondition}

Please validate this request against our policy and make a decision.`;

  // Agent loop
  let messages: Array<{ role: string; content: string | object }> = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userMessage },
  ];

  let decision: RefundDecision = {
    approved: false,
    decision: "pending",
    reasoning: "",
    refundPercentage: 0,
    toolCalls: [],
  };

  // Run up to 5 iterations of the agent loop
  for (let iteration = 0; iteration < 5; iteration++) {
    const response = await invokeLLM({
      messages: messages as Parameters<typeof invokeLLM>[0]["messages"],
      tools: tools as Parameters<typeof invokeLLM>[0]["tools"],
      tool_choice: "auto",
      // Cap output so a single refund stays well under the rate-limit budget.
      max_tokens: 600,
    });

    const assistantMessage = response.choices[0]?.message;
    if (!assistantMessage) break;

    // Add assistant response to messages (keep tool_calls so the OpenAI-style
    // gateway can pair each tool_call_id with the tool messages that follow).
    messages.push({
      role: "assistant",
      content: typeof assistantMessage.content === "string" ? assistantMessage.content : "",
      ...(assistantMessage.tool_calls ? { tool_calls: assistantMessage.tool_calls } : {}),
    });

    // Process tool calls if any
    if (assistantMessage.tool_calls && assistantMessage.tool_calls.length > 0) {
      for (const toolCall of assistantMessage.tool_calls) {
        const toolName = toolCall.function.name;
        const toolInput = JSON.parse(toolCall.function.arguments);
        let toolOutput: unknown;
        let reasoning = "";

        try {
          switch (toolName) {
            case "validate_return_window":
              toolOutput = await validateReturnWindow(toolInput.orderId, returnWindowDays);
              reasoning = (toolOutput as { message: string }).message;
              break;

            case "validate_product_category":
              toolOutput = await validateProductCategory(toolInput.orderId, nonReturnableCategories);
              reasoning = (toolOutput as { message: string }).message;
              break;

            case "validate_product_condition":
              toolOutput = await validateProductCondition(toolInput.condition, conditionRequirements);
              reasoning = (toolOutput as { message: string }).message;
              break;

            case "check_customer_history":
              toolOutput = await checkCustomerHistory(toolInput.customerId);
              reasoning = (toolOutput as { message: string }).message;
              break;

            default:
              toolOutput = { error: `Unknown tool: ${toolName}` };
              reasoning = `Unknown tool called: ${toolName}`;
          }

          // Log tool call
          toolCalls.push({
            toolName,
            input: toolInput,
            output: toolOutput,
            reasoning,
          });

          // Store in database
          await createAgentLog({
            refundRequestId,
            toolName,
            toolInput,
            toolOutput,
            reasoning,
          });

          messages.push({
            role: "tool",
            tool_call_id: toolCall.id,
            content: JSON.stringify(toolOutput),
          });
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : String(error);
          messages.push({
            role: "tool",
            tool_call_id: toolCall.id,
            content: JSON.stringify({ error: errorMessage }),
          });
        }
      }
    } else if (assistantMessage.content) {
      // Agent has finished - extract decision from content
      let contentText = "";
      if (typeof assistantMessage.content === "string") {
        contentText = assistantMessage.content;
      } else if (Array.isArray(assistantMessage.content)) {
        // Extract text from content array
        contentText = assistantMessage.content
          .filter((c) => c.type === "text")
          .map((c) => (c as { type: string; text: string }).text)
          .join(" ");
      }

      const content = contentText.toLowerCase();

      // Robust intent detection: match word stems, not exact words, so
      // "approve/approved/approving/approval" and "deny/denied/denying/denial"
      // all register. Explicit denial language wins over an approval mention.
      const saysDeny = /\b(den(y|ie|ia)|reject|not eligible|cannot (be )?(approv|refund))/i.test(content);
      const saysApprove = /\bapprov/i.test(content);
      let approved = saysApprove && !saysDeny;

      // --- Defensive policy guard ("hold the line"), AUTHORITATIVE ---
      // Deterministic tool outputs override the model's prose. A hard policy
      // violation (return window exceeded / non-returnable category) always
      // denies, so a lenient or mistaken LLM can never approve an ineligible
      // refund — even on a "defective" claim outside the window.
      const windowTool = toolCalls.find((t) => t.toolName === "validate_return_window");
      const categoryTool = toolCalls.find((t) => t.toolName === "validate_product_category");
      const windowViolation =
        !!windowTool && (windowTool.output as { isValid?: boolean })?.isValid === false;
      const categoryViolation =
        !!categoryTool && (categoryTool.output as { isReturnable?: boolean })?.isReturnable === false;

      let guardReason = "";
      if (windowViolation || categoryViolation) {
        if (approved) {
          guardReason = windowViolation
            ? (windowTool!.output as { message: string }).message
            : (categoryTool!.output as { message: string }).message;
          await createAgentLog({
            refundRequestId,
            toolName: "policy_guard_override",
            toolInput: { modelDecision: "approved" },
            toolOutput: { enforced: "denied", reason: guardReason },
            reasoning: `Overrode model approval — hard policy rule: ${guardReason}`,
          });
        }
        approved = false; // hard violation always denies
      }

      // Final decision (never left "pending").
      decision.approved = approved;
      decision.decision = approved ? "approved" : "denied";
      if (approved) {
        const conditionTool = toolCalls.find((t) => t.toolName === "validate_product_condition");
        const pct =
          conditionTool && typeof conditionTool.output === "object" && conditionTool.output !== null
            ? (conditionTool.output as { refundPercentage?: number }).refundPercentage
            : undefined;
        decision.refundPercentage = pct ?? 100;
      } else {
        decision.refundPercentage = 0;
      }
      decision.reasoning = guardReason
        ? `[Policy guard] Refund denied on a hard policy rule: ${guardReason}. ` +
          `This override protects against an incorrect approval.\n\n${contentText}`
        : contentText;
      decision.toolCalls = toolCalls;

      // Update refund request status
      await updateRefundRequest(refundRequestId, {
        status: decision.approved ? "approved" : "denied",
        agentDecision: decision.decision,
        agentReasoning: decision.reasoning,
        decidedAt: new Date(),
      });

      break;
    } else {
      break;
    }
  }

  // Safety net: the loop must never leave a request "pending" (e.g. if the
  // model used all iterations on tool calls without a final answer).
  if (decision.decision === "pending") {
    decision.approved = false;
    decision.decision = "denied";
    decision.refundPercentage = 0;
    decision.reasoning =
      decision.reasoning ||
      "We could not automatically approve this request against the refund policy.";
    await updateRefundRequest(refundRequestId, {
      status: "denied",
      agentDecision: "denied",
      agentReasoning: decision.reasoning,
      decidedAt: new Date(),
    });
  }

  decision.toolCalls = toolCalls;
  return decision;
}
