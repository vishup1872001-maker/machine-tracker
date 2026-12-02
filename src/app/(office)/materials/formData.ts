import type { SessionUser } from "@/server/auth/session";
import { listSuppliers } from "@/server/suppliers/suppliers.service";
import { listCategories } from "@/server/materials/materials.service";
import { UNITS, UNIT_CODES } from "@/server/stock/units";

/** Option lists for the material form. */
export async function materialFormData(user: SessionUser) {
  const [suppliers, categories] = await Promise.all([listSuppliers(user, {}), listCategories()]);
  return {
    units: UNIT_CODES.map((code) => ({ code, whole: UNITS[code].whole })),
    suppliers: suppliers.map((s) => ({ id: s.id, name: s.name })),
    categories,
  };
}
