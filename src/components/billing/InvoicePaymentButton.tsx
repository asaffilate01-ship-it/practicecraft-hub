import { useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { CreditCard, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { trustedStripeCheckoutUrl } from "../../../supabase/functions/_shared/stripeSettlement";

interface Props {
  invoiceId: string;
  checkoutUrl?: string | null;
}

export function InvoicePaymentButton({ invoiceId }: Props) {
  const [loading, setLoading] = useState(false);

  const busy=useRef(false);
  const handleCreate = async () => {
    if(busy.current)return;
    busy.current=true;
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("stripe", {
        body: {
          action: "create-invoice-payment",
          invoiceId,
          successUrl: `${window.location.origin}/portal/invoices/${invoiceId}?payment=success`,
          cancelUrl: `${window.location.origin}/portal/invoices/${invoiceId}?payment=cancelled`,
        },
      });
      if (error) throw error;
      const url=trustedStripeCheckoutUrl(data?.url);
      if(!url)throw new Error("Verified checkout link unavailable");
      window.location.assign(url);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to create payment link");
    } finally {
      busy.current=false;
      setLoading(false);
    }
  };

  return (
    <Button variant="outline" size="sm" onClick={handleCreate} disabled={loading} className="gap-1.5">
      {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CreditCard className="w-3.5 h-3.5" />}
      Verify and open checkout
    </Button>
  );
}
