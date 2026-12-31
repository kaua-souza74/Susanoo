import { redirect } from "next/navigation";

/** Endereço antigo. A compra acontece no checkout do carrinho. */
export default function CheckoutPage() {
  redirect("/dashboard/checkout");
}
