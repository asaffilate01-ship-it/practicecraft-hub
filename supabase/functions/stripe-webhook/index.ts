import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import Stripe from "npm:stripe@18.5.0";
import { validateSettlement } from "../_shared/stripeSettlement.ts";

const stripeApiVersion = "2025-08-27.basil";

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function normalisePlanCode(value: unknown): "starter" | "pro" | "enterprise" | null {
  if (value === "professional") return "pro";
  if (value === "starter" || value === "pro" || value === "enterprise") return value;
  return null;
}

async function claimEvent(admin: ReturnType<typeof createClient<any>>, event: Stripe.Event): Promise<boolean> {
  const { data, error } = await admin.rpc("claim_stripe_webhook_event", {
    p_event_id: event.id,
    p_event_type: event.type,
    p_livemode: event.livemode,
  });
  if (error) throw error;
  return data === true;
}

async function markEvent(
  admin: ReturnType<typeof createClient<any>>,
  eventId: string,
  status: "processed" | "failed",
  lastError: string | null,
): Promise<void> {
  const {data,error}=await admin
    .from("stripe_webhook_events")
    .update({
      status,
      last_error: lastError,
      processed_at: status === "processed" ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("event_id", eventId).select("event_id");
  if(error||data?.length!==1)throw new Error("Webhook event status not confirmed");
}

async function recordInvoicePayment(
  admin: ReturnType<typeof createClient<any>>,
  session: Stripe.Checkout.Session,
): Promise<void> {
  const invoiceId = session.metadata?.invoice_id;
  const tenantId = session.metadata?.tenant_id;
  if (!invoiceId && !tenantId || session.mode!=="payment") return;
  if (!invoiceId || !tenantId) throw new Error("Missing invoice settlement binding");
  if (session.payment_status !== "paid") return;

  const {data:invoice,error:invoiceError}=await admin.from("invoices")
    .select("id,tenant_id,total,amount_paid,status,stripe_session_id,stripe_payment_intent_id")
    .eq("id",invoiceId).eq("tenant_id",tenantId).maybeSingle();
  if(invoiceError||!invoice)throw new Error("Invoice settlement source unavailable");
  const settlement=validateSettlement(invoice,session);
  if(settlement.alreadySettled)return;

  const {data,error}=await admin.from("invoices").update({
    status:"paid",amount_paid:invoice.total,paid_at:new Date().toISOString(),
    payment_method:"stripe",stripe_payment_intent_id:settlement.paymentIntentId,
    updated_at:new Date().toISOString(),
  }).eq("id",invoiceId).eq("tenant_id",tenantId).eq("stripe_session_id",session.id)
    .eq("status",invoice.status).eq("total",invoice.total).eq("amount_paid",invoice.amount_paid).select("id");
  if(error||data?.length!==1)throw new Error("Settlement save not confirmed; reconcile before retrying");
  const audit=await admin.from("audit_log").insert({
    tenant_id:tenantId,action:"payment_received",entity_name:"invoice",entity_id:invoiceId,
    after_json:{amount:invoice.total,stripe_event_session_id:session.id,stripe_payment_intent_id:settlement.paymentIntentId},
  });
  if(audit.error)throw new Error("Settlement recorded but audit write was not confirmed; inspect the invoice");
}

async function applySubscriptionCheckout(
  stripe: Stripe,
  admin: ReturnType<typeof createClient<any>>,
  session: Stripe.Checkout.Session,
): Promise<void> {
  const tenantId = session.metadata?.tenant_id;
  const planCode = normalisePlanCode(session.metadata?.plan_code);
  if (!tenantId || !planCode || !session.subscription) return;

  const { data: tenant } = await admin
    .from("tenants")
    .select("id,stripe_customer_id")
    .eq("id", tenantId)
    .maybeSingle();
  const sessionCustomerId = typeof session.customer === "string" ? session.customer : session.customer?.id || null;
  if (!tenant || !sessionCustomerId || tenant.stripe_customer_id !== sessionCustomerId) {
    throw new Error(`Subscription customer mismatch for tenant ${tenantId}`);
  }

  const { data: plan } = await admin.from("subscription_plans").select("id").eq("code", planCode).maybeSingle();
  if (!plan) throw new Error(`Unknown subscription plan ${planCode}`);

  const subscriptionId = typeof session.subscription === "string" ? session.subscription : session.subscription.id;
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  const itemPeriodEnd = subscription.items.data[0]?.current_period_end;
  const periodEnd = itemPeriodEnd ? new Date(itemPeriodEnd * 1000).toISOString() : new Date().toISOString();

  const { error } = await admin
    .from("tenant_subscriptions")
    .update({
      plan_id: plan.id,
      status: subscription.status === "active" || subscription.status === "trialing" ? "active" : "past_due",
      stripe_customer_id: sessionCustomerId,
      stripe_subscription_id: subscriptionId,
      current_period_end: periodEnd,
      updated_at: new Date().toISOString(),
    })
    .eq("tenant_id", tenantId);
  if (error) throw error;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
  const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const signature = req.headers.get("stripe-signature");
  if (!stripeKey || !webhookSecret || !supabaseUrl || !serviceRoleKey) {
    return json({ error: "Webhook service is not configured" }, 503);
  }
  if (!signature) return json({ error: "Stripe signature is required" }, 401);

  const stripe = new Stripe(stripeKey, { apiVersion: stripeApiVersion });
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(await req.text(), signature, webhookSecret);
  } catch {
    return json({ error: "Invalid Stripe signature" }, 400);
  }

  const expectedLiveMode = stripeKey.startsWith("sk_live_");
  if (event.livemode !== expectedLiveMode) return json({ error: "Stripe mode mismatch" }, 400);

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
  if (!(await claimEvent(admin, event))) return json({ received: true, duplicate: true });

  try {
    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      const session = event.data.object as Stripe.Checkout.Session;
      await recordInvoicePayment(admin, session);
      if(event.type==="checkout.session.completed"&&session.mode==="subscription")await applySubscriptionCheckout(stripe, admin, session);
    } else if (event.type === "customer.subscription.deleted") {
      const subscription = event.data.object as Stripe.Subscription;
      await admin
        .from("tenant_subscriptions")
        .update({ status: "cancelled", cancelled_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("stripe_subscription_id", subscription.id);
    } else if (event.type === "invoice.payment_failed") {
      const stripeInvoice = event.data.object as Stripe.Invoice;
      const subscriptionId = typeof stripeInvoice.parent?.subscription_details?.subscription === "string"
        ? stripeInvoice.parent.subscription_details.subscription
        : stripeInvoice.parent?.subscription_details?.subscription?.id;
      if (subscriptionId) {
        await admin
          .from("tenant_subscriptions")
          .update({ status: "past_due", updated_at: new Date().toISOString() })
          .eq("stripe_subscription_id", subscriptionId);
      }
    }

    await markEvent(admin, event.id, "processed", null);
    return json({ received: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Webhook processing failed";
    try {await markEvent(admin, event.id, "failed", message.slice(0, 500));} catch {console.error("Webhook event failure status not confirmed",event.id);}
    console.error("Stripe webhook processing failed", event.id, event.type, message);
    return json({ error: "Webhook processing failed" }, 500);
  }
});
