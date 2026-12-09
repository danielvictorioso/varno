import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import { useMemo, useState, type FormEvent } from "react";
import { Button } from "@/components/primitives/Button";

function Inner({ returnUrl }: { returnUrl: string }) {
  const stripe = useStripe();
  const elements = useElements();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements || busy) return;
    setBusy(true);
    setError(null);
    const res = await stripe.confirmPayment({ elements, confirmParams: { return_url: returnUrl } });
    if (res.error) setError(res.error.message ?? "Payment failed. Try another card.");
    setBusy(false);
  };
  return (
    <form className="form" onSubmit={(e) => void submit(e)}>
      <PaymentElement />
      {error ? (
        <p className="banner banner--error" role="alert">
          {error}
        </p>
      ) : null}
      <Button variant="primary" type="submit" loading={busy} disabled={!stripe}>
        Pay now
      </Button>
    </form>
  );
}

export default function StripePayment({ publishableKey, clientSecret, returnUrl }: { publishableKey: string; clientSecret: string; returnUrl: string }) {
  const stripePromise = useMemo(() => loadStripe(publishableKey), [publishableKey]);
  return (
    <Elements stripe={stripePromise} options={{ clientSecret }}>
      <Inner returnUrl={returnUrl} />
    </Elements>
  );
}
