import {describe,it,expect} from "vitest";
import {payableInvoicePence,assertBoundCheckout,validateSettlement,trustedStripeCheckoutUrl} from "../../supabase/functions/_shared/stripeSettlement";
const invoice={id:"invoice",tenant_id:"practice",total:120.05,amount_paid:20.05,status:"sent",stripe_session_id:"cs_test_1",stripe_payment_intent_id:null};
const session={id:"cs_test_1",mode:"payment",currency:"gbp",amount_total:10000,client_reference_id:"invoice",metadata:{invoice_id:"invoice",tenant_id:"practice",amount_pence:"10000"},payment_status:"paid",status:"complete",payment_intent:"pi_test_1"};
describe("Stripe checkout and settlement binding",()=>{
  it("calculates the exact outstanding balance and refuses draft or invalid balances",()=>{
    expect(payableInvoicePence(invoice)).toBe(10000);
    for(const changed of [{status:"draft"},{status:"cancelled"},{amount_paid:121},{total:120.051},{total:NaN}])expect(()=>payableInvoicePence({...invoice,...changed})).toThrow();
  });
  it("rejects stale sessions, amounts, currencies and foreign invoice or tenant references",()=>{
    expect(()=>assertBoundCheckout(invoice,session,10000)).not.toThrow();
    for(const changed of [{id:"cs_other"},{amount_total:9999},{currency:"usd"},{mode:"subscription"},{client_reference_id:"other"},{metadata:{...session.metadata,tenant_id:"other"}},{metadata:{...session.metadata,amount_pence:"10001"}}])expect(()=>assertBoundCheckout(invoice,{...session,...changed},10000)).toThrow();
  });
  it("only settles completed paid sessions with a payment intent",()=>{
    expect(validateSettlement(invoice,session)).toEqual({alreadySettled:false,paymentIntentId:"pi_test_1"});
    for(const changed of [{payment_status:"unpaid"},{status:"open"},{payment_intent:null}])expect(()=>validateSettlement(invoice,{...session,...changed})).toThrow();
  });
  it("accepts replay only for the recorded settled payment",()=>{
    const settled={...invoice,status:"paid",amount_paid:120.05,stripe_payment_intent_id:"pi_test_1"};
    expect(validateSettlement(settled,session).alreadySettled).toBe(true);
    expect(()=>validateSettlement(settled,{...session,payment_intent:"pi_other"})).toThrow();
  });
  it("permits only trusted HTTPS Stripe checkout destinations",()=>{
    expect(trustedStripeCheckoutUrl("https://checkout.stripe.com/c/pay/test")).toBe("https://checkout.stripe.com/c/pay/test");
    for(const url of ["http://checkout.stripe.com/c/pay/test","https://checkout.stripe.com.example.com","https://user@checkout.stripe.com","https://checkout.stripe.com:8080",null])expect(trustedStripeCheckoutUrl(url)).toBeNull();
  });
});
