export const STAFF_ORGANIZATIONS = { roel: "Роэл", cluster: "Кластер" };
export function directoryRows(profiles, accounts) {
  const linked = new Set(profiles.map((p) => p.user_id).filter(Boolean));
  return [
    ...profiles.map((p) => ({
      ...p,
      kind: "profile",
      loginEmail: p.login_email || "",
      userId: p.user_id || "",
    })),
    ...accounts
      .filter((a) => !linked.has(a.id))
      .map((a) => ({
        id: `account:${a.id}`,
        kind: "account",
        name: a.name,
        email: a.email,
        email_verified: false,
        organization: "",
        position: "",
        status: "active",
        userId: a.id,
        loginEmail: a.email,
        access: a.access,
        version: 0,
      })),
  ];
}
export function staffAccessStatus(row, now = Date.now()) {
  if (!row.userId) return { code: "no_login", label: "Вход не выдан" };
  if (!row.access?.role) return { code: "no_role", label: "Роль не назначена" };
  const expiry = row.access.expiresAt;
  if (
    row.access.enabled !== true ||
    (expiry != null &&
      (!Number.isFinite(Date.parse(expiry)) || Date.parse(expiry) <= now))
  )
    return { code: "closed", label: "Доступ закрыт" };
  return { code: "open", label: "Доступ открыт" };
}
export function filterDirectory(
  rows,
  { query = "", organization = "all", status = "all" },
) {
  const needle = query.trim().toLocaleLowerCase("ru-RU");
  return rows.filter(
    (r) =>
      (organization === "all" ||
        (organization === "unassigned"
          ? !r.organization
          : r.organization === organization)) &&
      (status === "all" ||
        (status === "archived"
          ? r.status === "archived"
          : r.status !== "archived" && staffAccessStatus(r).code === status)) &&
      `${r.name} ${r.email} ${(r.additional_emails || []).join(" ")} ${r.loginEmail} ${r.position} ${STAFF_ORGANIZATIONS[r.organization] || ""}`
        .toLocaleLowerCase("ru-RU")
        .includes(needle),
  );
}

export function staffDirectoryPermissions(access, directoryWritable) {
  const manageAccess = access?.manageStaff === true;
  return {
    manageAccess,
    editProfiles: manageAccess && directoryWritable === true,
  };
}
export function staffMailto(email) {
  if (
    typeof email !== "string" ||
    !/^[a-z0-9_+-]+(?:\.[a-z0-9_+-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(
      email,
    )
  )
    return undefined;
  return `mailto:${encodeURIComponent(email)}`;
}
