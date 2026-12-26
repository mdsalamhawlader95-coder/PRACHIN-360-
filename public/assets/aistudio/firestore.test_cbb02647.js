const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require("@firebase/rules-unit-testing");
const { test, before, after, beforeEach } = require("node:test");
const fs = require("node:fs");

let testEnv;
const PROJECT_ID = process.env.GCP_PROJECT || "demo-no-project";
const ALICE_UID = "alice_admin";
const BOB_UID = "bob_other";

const [emulatorHost, emulatorPortStr] = (
  process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085"
).split(":");
const emulatorPort = parseInt(emulatorPortStr, 10);

before(async () => {
  const rules = fs.readFileSync("./firestore.rules", "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: emulatorHost,
      port: emulatorPort,
    },
  });
});

after(async () => {
  if (testEnv) await testEnv.cleanup();
});

beforeEach(async () => {
  if (testEnv) await testEnv.clearFirestore();
});

test("Unauthenticated users cannot read or write config, products, or orders", async () => {
  const unauth = testEnv.unauthenticatedContext().firestore();
  const now = new Date(Date.now() - 1000);
  await assertFails(unauth.collection("users").doc(ALICE_UID).collection("config").doc("app").get());
  await assertFails(unauth.collection("users").doc(ALICE_UID).collection("products").get());
  await assertFails(
    unauth.collection("users").doc(ALICE_UID).collection("config").doc("app").set({
      userId: ALICE_UID,
      appName: "Hacked",
      themeId: "emerald",
      useCustomColor: false,
      broadcastEnabled: false,
      floatingEnabled: false,
      createdAt: now,
      updatedAt: now,
    })
  );
});

test("Owner can create and update AppConfig; extra/ghost fields & bad hex fail", async () => {
  const alice = testEnv.authenticatedContext(ALICE_UID).firestore();
  const created = new Date(Date.now() - 5000);
  const ref = alice.collection("users").doc(ALICE_UID).collection("config").doc("app");

  await assertSucceeds(
    ref.set({
      userId: ALICE_UID,
      appName: "PRACHIN 360 • প্রাচীন ৩৬০",
      logoEmoji: "৩৬০",
      logoUrl: "",
      themeId: "emerald",
      customColorHex: "#047857",
      useCustomColor: false,
      broadcastEnabled: true,
      floatingEnabled: true,
      broadcastBadge: "নতুন অফার",
      broadcastTitle: "উদ্যোক্তা প্রশিক্ষণ",
      broadcastMessage: "বিশেষ গাইডলাইন চালু হয়েছে।",
      broadcastLink: "",
      disabledServiceIds: [],
      createdAt: created,
      updatedAt: created,
    })
  );

  // Valid partial update
  await assertSucceeds(
    ref.update({
      themeId: "royal",
      useCustomColor: true,
      customColorHex: "#1d4ed8",
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // Reject ghost field on update
  await assertFails(
    ref.update({
      isAdmin: true,
      updatedAt: new Date(Date.now() - 200),
    })
  );

  // Reject invalid hex color
  await assertFails(
    ref.update({
      customColorHex: "not-a-color",
      updatedAt: new Date(Date.now() - 200),
    })
  );

  // Reject immutable createdAt modification
  await assertFails(
    ref.update({
      createdAt: new Date(Date.now() - 100),
      updatedAt: new Date(Date.now() - 100),
    })
  );
});

test("Owner can manage custom categories, custom services, products, and orders", async () => {
  const alice = testEnv.authenticatedContext(ALICE_UID).firestore();
  const now = new Date(Date.now() - 2000);

  // Custom Category
  await assertSucceeds(
    alice.collection("users").doc(ALICE_UID).collection("custom_categories").doc("cat_agro").set({
      userId: ALICE_UID,
      titleBn: "কৃষি সেবা",
      titleEn: "Agro",
      createdAt: now,
      updatedAt: now,
    })
  );

  // Custom Service
  await assertSucceeds(
    alice.collection("users").doc(ALICE_UID).collection("custom_services").doc("svc_1").set({
      userId: ALICE_UID,
      categoryId: "cat_agro",
      nameBn: "প্রশিক্ষণ",
      nameEn: "Training",
      iconKey: "link",
      url: "https://example.com",
      notes: "উদ্যোক্তা গাইডলাইন",
      serviceType: "LINK",
      badge: "NEW",
      enabled: true,
      createdAt: now,
      updatedAt: now,
    })
  );

  // Toggle service enabled
  await assertSucceeds(
    alice.collection("users").doc(ALICE_UID).collection("custom_services").doc("svc_1").update({
      enabled: false,
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // Product
  await assertSucceeds(
    alice.collection("users").doc(ALICE_UID).collection("products").doc("prod_1").set({
      userId: ALICE_UID,
      name: "প্রাচীন ৩৬০ উদ্যোক্তা কিট",
      price: 1800,
      discount: 15,
      imageUrl: "",
      videoUrl: "",
      youtubeUrl: "https://youtube.com",
      facebookUrl: "https://facebook.com",
      tiktokUrl: "https://tiktok.com",
      shareLink: "https://prachin360.example/kit",
      details: "সম্পূর্ণ প্যাকেজ",
      createdAt: now,
      updatedAt: now,
    })
  );

  // Order create & courier update
  const orderRef = alice.collection("users").doc(ALICE_UID).collection("orders").doc("ORD-123456");
  await assertSucceeds(
    orderRef.set({
      userId: ALICE_UID,
      productId: "prod_1",
      productName: "প্রাচীন ৩৬০ উদ্যোক্তা কিট",
      finalPrice: 1530,
      customerName: "রহিম মিয়া",
      phone: "01700000000",
      age: "30",
      address: "ঢাকা, বাংলাদেশ",
      issue: "দ্রুত ডেলিভারি",
      status: "Confirmed (24-72h)",
      courier: "",
      trackingId: "",
      createdAt: now,
      updatedAt: now,
    })
  );

  await assertSucceeds(
    orderRef.update({
      courier: "Pathao Courier",
      trackingId: "TRK-12345678",
      status: "Courier Booked",
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // Future timestamp rejected
  await assertFails(
    orderRef.update({
      status: "Delivered",
      updatedAt: new Date(Date.now() + 60000),
    })
  );
});

test("Cross-user access is strictly denied across all collections", async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const now = new Date(Date.now() - 5000);
    await ctx.firestore().collection("users").doc(ALICE_UID).collection("orders").doc("ORD-999").set({
      userId: ALICE_UID,
      productId: "p1",
      productName: "Kit",
      finalPrice: 1000,
      customerName: "Alice",
      phone: "01711111111",
      address: "Dhaka",
      status: "Pending",
      createdAt: now,
      updatedAt: now,
    });
  });

  const bob = testEnv.authenticatedContext(BOB_UID).firestore();
  await assertFails(bob.collection("users").doc(ALICE_UID).collection("config").doc("app").get());
  await assertFails(bob.collection("users").doc(ALICE_UID).collection("orders").get());
  await assertFails(
    bob.collection("users").doc(ALICE_UID).collection("orders").doc("ORD-999").update({
      status: "Delivered",
      updatedAt: new Date(Date.now() - 500),
    })
  );
});
