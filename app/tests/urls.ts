const admin = process.env.TEST_PG_ADMIN_URL ?? "postgresql://postgres@localhost:5433/postgres?host=/tmp";

function withDb(url: string, db: string, user?: { name: string; password: string }) {
  const u = new URL(url);
  u.pathname = `/${db}`;
  if (user) {
    u.username = user.name;
    u.password = user.password;
  }
  return u.toString();
}

export const adminUrl = admin;
export const ownerUrl = withDb(admin, "dtcrm_test");
export const appUrl = withDb(admin, "dtcrm_test", { name: "dtcrm_app", password: "test-app-password" });
