import { accountsFor, createAuth } from "@/lib/auth";

// Yalnızca localhost'ta ve ACCOUNTS_DEV_LOGIN=1 iken var; canlıda 404 döner.
const PASSWORD = "yerel-test-sifresi";

export async function POST(req: Request) {
  const config = await accountsFor(req);
  if (!config?.devLogin || req.headers.get("origin") !== config.origin) {
    return Response.json({ error: "not_found" }, { status: 404 });
  }
  const { who } = (await req.json()) as { who?: string };
  const name = who === "b" ? "Test B" : "Test A";
  const email = who === "b" ? "test-b@example.test" : "test-a@example.test";
  const auth = await createAuth(config);
  const signedIn = await auth.api.signInEmail({ body: { email, password: PASSWORD }, asResponse: true });
  if (signedIn.ok) return signedIn;
  return auth.api.signUpEmail({ body: { email, password: PASSWORD, name }, asResponse: true });
}
