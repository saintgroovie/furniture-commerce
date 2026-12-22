import { DeskError } from "./commands";

// A profile plan describes intent only. It never supplies a StaffAccess grant.
const plannedRoles = ["seller", "director", "accountant", "production", "logistics"] as const;
type PlannedRole = (typeof plannedRoles)[number];
type Company = "roel" | "cluster";
export type PlannedScope = { role: PlannedRole; organizations: Company[] };

function invalid(): never {
  throw new DeskError(400, "INVALID_STAFF_PLAN", "Проверьте роль и организации в плане");
}

export function plannedScope(input: unknown, employer: unknown): PlannedScope {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).length !== 2 || !Object.hasOwn(input, "role") ||
      !Object.hasOwn(input, "organizations")) return invalid();
  const { role, organizations } = input as Record<string, unknown>;
  const known = plannedRoles.find(r => r === role);
  if (!known || !Array.isArray(organizations) || organizations.length < 1 ||
      organizations.length > 2 || new Set(organizations).size !== organizations.length)
    return invalid();
  const companies = (["roel", "cluster"] as const).filter(c => organizations.includes(c));
  if (companies.length !== organizations.length) return invalid();
  if (known !== "seller" && (companies.length !== 1 || companies[0] !== employer))
    return invalid();
  if ((known === "logistics" || known === "production") && employer !== "cluster")
    return invalid();
  return { role: known, organizations: companies };
}
