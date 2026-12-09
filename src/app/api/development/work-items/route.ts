// Compatibility for already generated local bundles; canonical reads are /api/work-items.
import { GET as readWorkItems } from "@/app/api/work-items/route";
import { assertFunctionalDevelopment, developmentFailure } from "@/lib/development/server";
export async function GET(request: Request) {
  try { assertFunctionalDevelopment(request); return readWorkItems(request); }
  catch (error) { return developmentFailure(error); }
}
