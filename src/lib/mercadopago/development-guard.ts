import "server-only";
import { NextResponse } from "next/server";

export function rejectPaymentInReadOnlyDevelopment(): NextResponse | null {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.SUSANOO_DEV_READ_ONLY !== "true"
  ) {
    return null;
  }

  return NextResponse.json(
    { error: "Pagamentos e reconciliação estão desativados no desenvolvimento somente leitura." },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}
