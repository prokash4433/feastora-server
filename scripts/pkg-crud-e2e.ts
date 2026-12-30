/**
 * End-to-end exercise of the manager package CRUD API against a running
 * server (API on :5000, Next.js auth on :3000).
 *
 * Run: npx tsx scripts/pkg-crud-e2e.ts
 *
 * Covers: create → list → read → update (incl. menu items) → ownership 403 →
 * delete (hard, no bookings) → delete (archive, bookings preserved) →
 * public visibility of archived packages → role gates → cleanup.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- JSON envelope fixtures are intentionally loose here; the assertions check the values that matter. */
import { connectToMongoDB, db, disconnectFromMongoDB } from "../src/config/database.js";
import { ObjectId } from "mongodb";

const API = "http://localhost:5000/api/v1";
const AUTH = "http://localhost:3000/api/auth";
const MGR_EMAIL = "pkg.e2e.mgr@feastora.test";
const CUST_EMAIL = "pkg.e2e.cust@feastora.test";
const PASSWORD = "E2eTestPass123!";

let passed = 0;
let failed = 0;
const failures: string[] = [];

function check(label: string, ok: boolean, detail = "") {
  if (ok) {
    passed += 1;
    console.log(`  PASS  ${label}`);
  } else {
    failed += 1;
    failures.push(`${label} ${detail}`);
    console.log(`  FAIL  ${label} ${detail}`);
  }
}

interface Envelope<T = any> {
  success: boolean;
  message: string;
  data?: T;
  error?: { code?: string; details?: unknown };
}

async function call<T = any>(
  method: string,
  path: string,
  opts: { token?: string | null; body?: unknown; cookie?: string } = {},
): Promise<{ status: number; body: Envelope<T> }> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.token) headers["Authorization"] = `Bearer ${opts.token}`;
  if (opts.cookie) headers["Cookie"] = opts.cookie;

  const res = await fetch(`${API}${path}`, {
    method,
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const body = (await res.json().catch(() => ({}))) as Envelope<T>;
  return { status: res.status, body };
}

/** Sign in through Better Auth and return the session cookie + JWT. */
async function auth(email: string, password: string): Promise<{ token: string; cookie: string }> {
  const cookieJar = new Map<string, string>();

  const post = async (path: string, body: unknown) => {
    const res = await fetch(`${AUTH}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        // Better Auth rejects cross-origin writes without an Origin header.
        Origin: "http://localhost:3000",
        Referer: "http://localhost:3000/",
      },
      body: JSON.stringify(body),
    });
    const setCookie = res.headers.getSetCookie?.() ?? [];
    for (const raw of setCookie) {
      const [pair] = raw.split(";");
      const idx = pair?.indexOf("=") ?? -1;
      if (pair && idx > 0) cookieJar.set(pair.slice(0, idx), pair.slice(idx + 1));
    }
    return { status: res.status, json: await res.json().catch(() => ({})) };
  };

  let result = await post("/sign-up/email", { name: "PKG E2E Manager", email, password });
  if (result.status >= 400) {
    // Already registered — fall back to signing in with the same credentials.
    result = await post("/sign-in/email", { email, password });
  }
  if (result.status >= 400) {
    throw new Error(`auth failed (${result.status}): ${JSON.stringify(result.json)}`);
  }

  const cookie = [...cookieJar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
  const tokenRes = await fetch(`${AUTH}/token`, {
    headers: {
      Cookie: cookie,
      Accept: "application/json",
      Origin: "http://localhost:3000",
      Referer: "http://localhost:3000/",
    },
  });
  const tokenBody = (await tokenRes.json()) as { token?: string };
  if (!tokenRes.ok || !tokenBody.token) {
    throw new Error(`token fetch failed (${tokenRes.status}): ${JSON.stringify(tokenBody)}`);
  }
  return { token: tokenBody.token, cookie };
}

async function main() {
  await connectToMongoDB();

  // --- accounts -----------------------------------------------------------
  // Start from a clean slate so the credentials below are always the ones the
  // script owns (Better Auth keeps users, accounts and sessions in separate
  // collections — all three are cleared for the two test emails).
  const testEmails = [MGR_EMAIL, CUST_EMAIL];
  const staleUsers = await db
    .collection("user")
    .find({ email: { $in: testEmails } })
    .project<{ _id: ObjectId }>({ _id: 1 })
    .toArray();
  if (staleUsers.length > 0) {
    const ids = staleUsers.map((u) => u._id);
    await db.collection("session").deleteMany({ userId: { $in: ids } });
    await db.collection("account").deleteMany({ userId: { $in: ids } });
  }
  await db.collection("user").deleteMany({ email: { $in: testEmails } });
  await db.collection("account").deleteMany({ email: { $in: testEmails } });
  await db.collection("verification").deleteMany({ email: { $in: testEmails } });

  // Create both accounts, apply the roles, then issue a FRESH sign-in so the
  // JWT carries the role the API checks (Better Auth refuses role writes).
  await auth(MGR_EMAIL, PASSWORD);
  await auth(CUST_EMAIL, PASSWORD);
  for (const [email, role, name] of [
    [MGR_EMAIL, "manager", "PKG E2E Manager"],
    [CUST_EMAIL, "customer", "PKG E2E Customer"],
  ] as const) {
    await db
      .collection("user")
      .updateOne({ email }, { $set: { role, status: "active", name } });
  }

  const manager = await auth(MGR_EMAIL, PASSWORD);
  const customer = await auth(CUST_EMAIL, PASSWORD);

  // --- 1. role / auth gates ----------------------------------------------
  console.log("\n[1] Authentication and role gates");
  {
    const noAuth = await call("DELETE", "/packages/000000000000000000000000");
    check("unauthenticated DELETE is 401", noAuth.status === 401, `→ ${noAuth.status}`);

    const asCustomer = await call("DELETE", "/packages/000000000000000000000000", {
      token: customer.token,
    });
    check(
      "customer DELETE is 403",
      asCustomer.status === 403,
      `→ ${asCustomer.status} ${asCustomer.body.message}`,
    );

    const badId = await call("DELETE", "/packages/not-an-id", { token: manager.token });
    check("invalid package id is 400", badId.status === 400, `→ ${badId.status}`);

    const missing = await call("DELETE", "/packages/000000000000000000000000", {
      token: manager.token,
    });
    check(
      "unknown package id is 404",
      missing.status === 404,
      `→ ${missing.status} ${missing.body.message}`,
    );
  }

  // --- 2. create ----------------------------------------------------------
  console.log("\n[2] Create package");
  const facets = await call<{ categories: { slug: string; name: string }[] }>(
    "GET",
    "/packages/facets",
  );
  const categorySlug = facets.body.data?.categories?.[0]?.slug;
  check("a catalogue category exists", Boolean(categorySlug), `→ ${categorySlug}`);

  const created = await call<{ id: string; title: string }>("POST", "/manager/packages", {
    token: manager.token,
    body: {
      title: "E2E Royal Tasting Menu",
      description: "An end-to-end fixture package created by the CRUD test suite.",
      category: categorySlug,
      pricePerGuest: 1750,
      minGuests: 20,
      maxGuests: 200,
      additionalInfo: "Serving staff included.",
      images: ["https://example.test/e2e-cover.jpg"],
      menuItems: [
        { name: "Shami Kebab", course: "Starters", description: "Slow-cooked lentil patties" },
        { name: "Kacchi Biryani", course: "Main Course", description: "Fragrant rice" },
        { name: "Firni", course: "Desserts", description: "Rice pudding" },
      ],
    },
  });
  check(
    "POST /manager/packages creates a package",
    created.status === 201 && Boolean(created.body.data?.id),
    `→ ${created.status} ${created.body.message}`,
  );
  const pkgId = created.body.data?.id ?? "";

  // --- 3. list + read -----------------------------------------------------
  console.log("\n[3] List and read own package");
  const list = await call<{ items: { id: string; title: string; category: string }[] }>(
    "GET",
    "/manager/packages?limit=50",
    { token: manager.token },
  );
  const listed = list.body.data?.items?.find((i) => i.id === pkgId);
  check("GET /manager/packages lists it", Boolean(listed), `→ ${list.status}`);
  check(
    "resolved category name is populated",
    Boolean(listed && listed.category),
    `→ ${listed?.category}`,
  );

  const detail = await call<{
    title: string;
    additionalInfo: string;
    images: string[];
    menuItems: { name: string; course: string; description?: string }[];
  }>("GET", `/manager/packages/${pkgId}`, { token: manager.token });
  check(
    "GET /manager/packages/:id returns the package",
    detail.status === 200 && detail.body.data?.title === "E2E Royal Tasting Menu",
    `→ ${detail.status}`,
  );
  check(
    "menu items are returned for editing",
    (detail.body.data?.menuItems?.length ?? 0) === 3,
    `→ ${detail.body.data?.menuItems?.length}`,
  );

  // --- 4. update ----------------------------------------------------------
  console.log("\n[4] Update own package (info, pricing, images, menu items)");
  const updated = await call<{ title: string; pricePerGuest: number }>(
    "PATCH",
    `/manager/packages/${pkgId}`,
    {
      token: manager.token,
      body: {
        title: "E2E Royal Tasting Menu v2",
        description: "Updated description for the end-to-end CRUD test suite.",
        category: categorySlug,
        pricePerGuest: 1999,
        minGuests: 25,
        maxGuests: 150,
        additionalInfo: "",
        images: ["https://example.test/e2e-cover-2.jpg"],
        menuItems: [
          { name: "Shami Kebab", course: "Starters", description: "Slow-cooked lentil patties" },
          { name: "Kacchi Biryani", course: "Main Course", description: "Fragrant rice" },
          { name: "Jilapi", course: "Desserts", description: "Freshly fried" },
          { name: "Borhani", course: "Beverages", description: "Spiced yoghurt drink" },
        ],
      },
    },
  );
  check(
    "PATCH /manager/packages/:id updates the package",
    updated.status === 200 && updated.body.data?.pricePerGuest === 1999,
    `→ ${updated.status} ${updated.body.message}`,
  );

  const afterUpdate = await call<{
    title: string;
    additionalInfo: string;
    images: string[];
    menuItems: { name: string; course: string }[];
  }>("GET", `/manager/packages/${pkgId}`, { token: manager.token });
  const data = afterUpdate.body.data;
  check("new title persisted", data?.title === "E2E Royal Tasting Menu v2", `→ ${data?.title}`);
  check(
    "additional info cleared (empty string saved)",
    data?.additionalInfo === "",
    `→ ${JSON.stringify(data?.additionalInfo)}`,
  );
  check(
    "images persisted",
    data?.images?.[0] === "https://example.test/e2e-cover-2.jpg",
    `→ ${JSON.stringify(data?.images)}`,
  );
  check("menu items replaced (4 now)", data?.menuItems?.length === 4, `→ ${data?.menuItems?.length}`);

  const publicDetail = await call<{ name: string; pricePerPerson: number; images: string[] }>(
    "GET",
    `/packages/${pkgId}`,
  );
  check(
    "public catalogue sees the edit (canonical fields in sync)",
    publicDetail.status === 200 &&
      publicDetail.body.data?.name === "E2E Royal Tasting Menu v2" &&
      publicDetail.body.data?.pricePerPerson === 1999,
    `→ ${publicDetail.status} ${publicDetail.body.data?.name}`,
  );

  // --- 5. ownership -------------------------------------------------------
  console.log("\n[5] Ownership enforcement");
  const managerUser = await db.collection("user").findOne({ email: MGR_EMAIL });
  const otherPkg = await db.collection("packages").findOne({
    managerId: { $ne: managerUser!._id },
  });
  const otherId = otherPkg ? String(otherPkg._id) : "";
  check("another manager's package exists to test against", Boolean(otherId));
  if (otherId) {
    const foreign = await call("PATCH", `/manager/packages/${otherId}`, {
      token: manager.token,
      body: { title: "Hijacked title attempt" },
    });
    check(
      "updating someone else's package is 403",
      foreign.status === 403 && /do not own/i.test(foreign.body.message),
      `→ ${foreign.status} ${foreign.body.message}`,
    );

    const foreignRead = await call("GET", `/manager/packages/${otherId}`, {
      token: manager.token,
    });
    check(
      "reading someone else's package is 403",
      foreignRead.status === 403,
      `→ ${foreignRead.status}`,
    );

    const foreignDelete = await call("DELETE", `/packages/${otherId}`, {
      token: manager.token,
    });
    check(
      "deleting someone else's package is 403",
      foreignDelete.status === 403,
      `→ ${foreignDelete.status} ${foreignDelete.body.message}`,
    );

    const stillThere = await db.collection("packages").findOne({ _id: otherPkg!._id });
    check("the foreign package is untouched", Boolean(stillThere));
  }

  // --- 6. delete without bookings (hard delete) ---------------------------
  console.log("\n[6] Delete a package that has no bookings");
  {
    const beforeMenu = await db
      .collection("package_menu_items")
      .countDocuments({ packageId: new ObjectId(pkgId) });
    const removed = await call<{ deleted: boolean; archived: boolean }>(
      "DELETE",
      `/packages/${pkgId}`,
      { token: manager.token },
    );
    check(
      "DELETE /packages/:id reports a real delete",
      removed.status === 200 && removed.body.data?.deleted === true,
      `→ ${removed.status} ${removed.body.message}`,
    );
    const gone = await db.collection("packages").findOne({ _id: new ObjectId(pkgId) });
    check("package document removed", gone === null);
    const afterMenu = await db
      .collection("package_menu_items")
      .countDocuments({ packageId: new ObjectId(pkgId) });
    check(
      `menu items cleaned up (${beforeMenu} → ${afterMenu})`,
      afterMenu === 0 && beforeMenu > 0,
    );
    const publicAfter = await call("GET", `/packages/${pkgId}`);
    check("public detail answers 404 after delete", publicAfter.status === 404, `→ ${publicAfter.status}`);
  }

  // --- 7. delete with bookings (archive) ----------------------------------
  console.log("\n[7] Delete a package that HAS bookings → archive, history kept");
  let archivePkgId = "";
  let bookingRef = "";
  {
    const created2 = await call<{ id: string }>("POST", "/manager/packages", {
      token: manager.token,
      body: {
        title: "E2E Booked Package",
        description: "A package that already has a booking and must be archived.",
        category: categorySlug,
        pricePerGuest: 2500,
        minGuests: 10,
        maxGuests: 100,
        images: ["https://example.test/booked.jpg"],
        menuItems: [
          { name: "Beef Bhuna", course: "Main Course", description: "Slow cooked" },
          { name: "Kheer", course: "Desserts", description: "Rice pudding" },
        ],
      },
    });
    archivePkgId = created2.body.data?.id ?? "";
    check("second package created", Boolean(archivePkgId));

    // Fixture booking — same shape createBooking writes (packageId ObjectId +
    // a packageSnapshot carrying the historical name/price/image).
    bookingRef = `FST-E2E-${Date.now().toString(36).toUpperCase()}`;
    await db.collection("bookings").insertOne({
      _id: new ObjectId(),
      bookingRef,
      customerId: new ObjectId(),
      customerName: "E2E Customer",
      customerEmail: CUST_EMAIL,
      managerId: new ObjectId(),
      packageId: new ObjectId(archivePkgId),
      packageSnapshot: {
        name: "E2E Booked Package",
        pricePerPerson: 2500,
        currency: "BDT",
        image: "https://example.test/booked.jpg",
        categoryName: "Wedding",
        minGuestCount: 10,
      },
      eventDate: "2027-06-15",
      eventLocation: "Dhaka",
      guestCount: 40,
      totalAmount: 100000,
      currency: "BDT",
      bookingStatus: "Pending",
      paymentStatus: "Unpaid",
      createdAt: new Date(),
      updatedAt: new Date(),
    } as any);

    const removed = await call<{ deleted: boolean; archived: boolean; bookingCount: number }>(
      "DELETE",
      `/packages/${archivePkgId}`,
      { token: manager.token },
    );
    check(
      "DELETE reports archived, not deleted",
      removed.status === 200 &&
        removed.body.data?.archived === true &&
        removed.body.data?.deleted === false &&
        removed.body.data?.bookingCount === 1,
      `→ ${removed.status} ${JSON.stringify(removed.body.data)} ${removed.body.message}`,
    );

    const archivedDoc = await db.collection("packages").findOne({ _id: new ObjectId(archivePkgId) });
    check("package document still exists", archivedDoc !== null);
    check(
      "archived package is hidden",
      archivedDoc?.visibility === "hidden" && archivedDoc?.isAvailable === false,
      `→ visibility=${archivedDoc?.visibility}`,
    );

    const booking = await db.collection("bookings").findOne({ bookingRef });
    check("booking record untouched", booking !== null);
    check(
      "booking keeps its historical snapshot",
      (booking as any)?.packageSnapshot?.name === "E2E Booked Package" &&
        (booking as any)?.packageSnapshot?.pricePerPerson === 2500,
      `→ ${JSON.stringify((booking as any)?.packageSnapshot)}`,
    );

    const publicList = await call<{ items: { id: string }[] }>("GET", "/packages?limit=50");
    check(
      "archived package hidden from the public list",
      !(publicList.body.data?.items ?? []).some((i) => i.id === archivePkgId),
    );
    const publicDetail2 = await call("GET", `/packages/${archivePkgId}`);
    check(
      "archived package not publicly readable (no new bookings)",
      publicDetail2.status === 404,
      `→ ${publicDetail2.status}`,
    );

    const ownList = await call<{ items: { id: string; visibility: string }[] }>(
      "GET",
      "/manager/packages?limit=50",
      { token: manager.token },
    );
    const ownArchived = (ownList.body.data?.items ?? []).find((i) => i.id === archivePkgId);
    check(
      "manager still sees their archived package",
      Boolean(ownArchived) && ownArchived?.visibility === "hidden",
      `→ ${JSON.stringify(ownArchived)}`,
    );

    const menuLeft = await db
      .collection("package_menu_items")
      .countDocuments({ packageId: new ObjectId(archivePkgId) });
    check("archived package keeps its menu", menuLeft === 2, `→ ${menuLeft}`);
  }

  // --- 8. cleanup ---------------------------------------------------------
  console.log("\n[8] Cleanup");
  {
    await db.collection("bookings").deleteOne({ bookingRef });
    const again = await call<{ deleted: boolean }>("DELETE", `/packages/${archivePkgId}`, {
      token: manager.token,
    });
    check(
      "once bookings are gone the package can be removed",
      again.body.data?.deleted === true,
      `→ ${again.status} ${JSON.stringify(again.body.data)}`,
    );
    await db.collection("bookings").deleteOne({ bookingRef });
    // Safety net: remove anything the API calls above left behind.
    const leftovers = await db
      .collection("packages")
      .find({ title: { $regex: "^E2E " } })
      .project({ _id: 1 })
      .toArray();
    if (leftovers.length > 0) {
      await db
        .collection("package_menu_items")
        .deleteMany({ packageId: { $in: leftovers.map((d) => d._id) } });
      await db.collection("packages").deleteMany({ _id: { $in: leftovers.map((d) => d._id) } });
    }
    const testUsers = await db
      .collection("user")
      .find({ email: { $in: [MGR_EMAIL, CUST_EMAIL] } })
      .project<{ _id: ObjectId }>({ _id: 1 })
      .toArray();
    if (testUsers.length > 0) {
      const ids = testUsers.map((u) => u._id);
      await db.collection("session").deleteMany({ userId: { $in: ids } });
      await db.collection("account").deleteMany({ userId: { $in: ids } });
    }
    await db.collection("user").deleteMany({ email: { $in: [MGR_EMAIL, CUST_EMAIL] } });
    await db.collection("account").deleteMany({ email: { $in: [MGR_EMAIL, CUST_EMAIL] } });
    await db.collection("verification").deleteMany({ email: { $in: [MGR_EMAIL, CUST_EMAIL] } });
    console.log("  (test packages, booking fixture and test accounts removed)");
  }

  await disconnectFromMongoDB();

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  if (failures.length > 0) {
    console.log(failures.map((f) => ` - ${f}`).join("\n"));
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => disconnectFromMongoDB());
