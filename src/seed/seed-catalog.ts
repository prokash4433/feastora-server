import { ObjectId } from "mongodb";
import {
  connectToMongoDB,
  disconnectFromMongoDB,
  getMongoState,
  db,
} from "../config/database.js";

/**
 * Catalogue seed — 5 catering categories + 30 demo packages
 * (database-design.md §2.2–2.3, "sample packages for demo purposes").
 *
 * Idempotent: wipes `categories` and `packages` and re-inserts the demo
 * catalogue, so it can be re-run any time. Data lives in MongoDB and is only
 * ever read back through the public API (CH-1) — no static data ships in the
 * frontend.
 *
 * Usage: npm run seed
 */

/** Verified Unsplash CDN images (checked 200 before seeding). */
const IMAGES = [
  "1504674900247-0877df9cc836",
  "1546069901-ba9599a7e63c",
  "1565299624946-b28f40a0ae38",
  "1567620905732-2d1ec7ab7445",
  "1540189549336-e6e99c3679fe",
  "1414235077428-338989a2e8c0",
  "1555939594-58d7cb561ad1",
  "1512621776951-a57141f2eefd",
  "1482049016688-2d3e1b311543",
  "1467003909585-2f8a72700288",
  "1551782450-a2132b4ba21d",
  "1544025162-d76694265947",
  "1473093295043-cdd812d0e601",
  "1484723091739-30a097e8f929",
  "1517248135467-4c7edcad34c4",
  "1559339352-11d035aa65de",
  "1526318472351-c75fcf070305",
  "1495474472287-4d71bcdd2085",
  "1551024506-0bccd828d307",
  "1509440159596-0249088772ff",
  "1585032226651-759b368d7246",
  "1563379926898-05f4575a45d8",
  "1565958011703-44f9829ba187",
  "1476224203421-9ac39bcb3327",
  "1432139555190-58524dae6a55",
  "1499028344343-cd173ffc68a9",
  "1488477181946-6428a0291777",
  "1546833999-b9f581a1996d",
].map((id) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=800&q=70`);

function imageAt(index: number): string {
  return IMAGES[index % IMAGES.length] as string;
}

interface CategorySeed {
  name: string;
  slug: string;
  description: string;
}

const CATEGORIES: CategorySeed[] = [
  {
    name: "Wedding",
    slug: "wedding",
    description: "Grand receptions, nikah dinners and wedding feasts",
  },
  {
    name: "Corporate",
    slug: "corporate",
    description: "Conferences, office lunches and company celebrations",
  },
  {
    name: "Birthday",
    slug: "birthday",
    description: "Kids parties, milestone birthdays and surprise bashes",
  },
  {
    name: "Engagement",
    slug: "engagement",
    description: "Sangeet, holud, ring ceremonies and engagement soirées",
  },
  {
    name: "Festive",
    slug: "festive",
    description: "Pitha utsav, Eid spreads and seasonal celebrations",
  },
];

interface PackageSeed {
  category: string;
  name: string;
  description: string;
  pricePerPerson: number;
  minGuestCount: number;
}

const PACKAGES: PackageSeed[] = [
  // Wedding
  {
    category: "wedding",
    name: "Premium Royal Wedding Feast",
    description:
      "Seven-course royal menu with live grill, biryani station and signature desserts.",
    pricePerPerson: 2500,
    minGuestCount: 150,
  },
  {
    category: "wedding",
    name: "Premium Nikah Dinner",
    description: "A refined set menu for close family gatherings and nikah ceremonies.",
    pricePerPerson: 1350,
    minGuestCount: 40,
  },
  {
    category: "wedding",
    name: "Grand Dhakai Wedding Reception",
    description: "Reception classic: kacchi, rezala, roast and a lavish dessert table.",
    pricePerPerson: 2200,
    minGuestCount: 120,
  },
  {
    category: "wedding",
    name: "Traditional Wedding Bhuna Set",
    description:
      "Slow-cooked bhuna curries, polao and seasonal sides for a homely feast.",
    pricePerPerson: 1650,
    minGuestCount: 80,
  },
  {
    category: "wedding",
    name: "Royal Wedding Buffet Deluxe",
    description: "Live stations, carving counter and premium sweets in an open buffet.",
    pricePerPerson: 1950,
    minGuestCount: 100,
  },
  {
    category: "wedding",
    name: "Intimate Wedding Dining",
    description: "A cosy set menu for smaller wedding gatherings and family dinners.",
    pricePerPerson: 1450,
    minGuestCount: 30,
  },
  {
    category: "wedding",
    name: "Wedding Sweet & Snack Counter",
    description: "Mithai, jilapi and savoury counters to keep guests mingling.",
    pricePerPerson: 750,
    minGuestCount: 60,
  },
  // Corporate
  {
    category: "corporate",
    name: "Premium Executive Lunch Box",
    description: "Premium boxed lunches for meetings, trainings and office events.",
    pricePerPerson: 600,
    minGuestCount: 20,
  },
  {
    category: "corporate",
    name: "Premium Conference Buffet",
    description: "Full-day coffee breaks, lunch and snacks for seminars and conferences.",
    pricePerPerson: 1100,
    minGuestCount: 50,
  },
  {
    category: "corporate",
    name: "Corporate Tea & Snack Break",
    description: "Fresh tea, coffee and bite-size snacks for any corporate break.",
    pricePerPerson: 350,
    minGuestCount: 25,
  },
  {
    category: "corporate",
    name: "Business Meeting Platter",
    description: "Individually plated appetizers and sandwiches for boardroom meetings.",
    pricePerPerson: 550,
    minGuestCount: 15,
  },
  {
    category: "corporate",
    name: "Corporate Gala Dinner",
    description:
      "Formal three-course dinner with stage-ready service for company nights.",
    pricePerPerson: 1750,
    minGuestCount: 80,
  },
  {
    category: "corporate",
    name: "Office Anniversary Bites",
    description: "Cake, canapés and refreshments for office milestones and team parties.",
    pricePerPerson: 450,
    minGuestCount: 20,
  },
  // Birthday
  {
    category: "birthday",
    name: "Premium Kids Birthday Party",
    description: "Mini burgers, pasta, cupcakes and a chocolate fountain kids will love.",
    pricePerPerson: 650,
    minGuestCount: 25,
  },
  {
    category: "birthday",
    name: "Milestone Birthday Buffet",
    description: "A full buffet with carving station and a custom birthday cake.",
    pricePerPerson: 950,
    minGuestCount: 40,
  },
  {
    category: "birthday",
    name: "Kids Chocolate Fun Package",
    description: "Chocolate fountain, brownies and party favourites for little guests.",
    pricePerPerson: 550,
    minGuestCount: 20,
  },
  {
    category: "birthday",
    name: "Teen Party Pizza & Fries Box",
    description: "Pizza, loaded fries and shakes in a fun DIY party box.",
    pricePerPerson: 500,
    minGuestCount: 15,
  },
  {
    category: "birthday",
    name: "Elegant Adult Birthday Dinner",
    description: "Chef's plated dinner with sparkling mocktails for grown-up birthdays.",
    pricePerPerson: 1400,
    minGuestCount: 35,
  },
  // Engagement
  {
    category: "engagement",
    name: "Premium Engagement Soirée",
    description: "Cocktail canapés and an elegant dinner for engagement celebrations.",
    pricePerPerson: 2100,
    minGuestCount: 60,
  },
  {
    category: "engagement",
    name: "Premium Holud Night",
    description: "Traditional holud menu with pithas, sweets and street-food stalls.",
    pricePerPerson: 1000,
    minGuestCount: 50,
  },
  {
    category: "engagement",
    name: "Sangeet Night Snack Bar",
    description: "Melody-night bites: kebabs, chaat and drinks with live counters.",
    pricePerPerson: 850,
    minGuestCount: 40,
  },
  {
    category: "engagement",
    name: "Ring Ceremony High Tea",
    description: "Tiered tea trays, mini desserts and savouries for the ring ceremony.",
    pricePerPerson: 700,
    minGuestCount: 30,
  },
  {
    category: "engagement",
    name: "Engagement Garden BBQ",
    description: "Grilled platters and fresh salads for an open-air engagement party.",
    pricePerPerson: 1300,
    minGuestCount: 45,
  },
  {
    category: "engagement",
    name: "Mehendi Mehfil Bites",
    description: "Light, hand-friendly snacks and cool drinks for mehendi gatherings.",
    pricePerPerson: 600,
    minGuestCount: 25,
  },
  // Festive
  {
    category: "festive",
    name: "Classic Pitha Utsav",
    description: "Live pitha stations, kheer gur sweets and hot winter beverages.",
    pricePerPerson: 400,
    minGuestCount: 30,
  },
  {
    category: "festive",
    name: "Premium Garden Party Grill",
    description: "BBQ, kebabs and refreshing mocktails for relaxed outdoor parties.",
    pricePerPerson: 1250,
    minGuestCount: 35,
  },
  {
    category: "festive",
    name: "Winter Pitha & Tea Festival",
    description: "Nakshi pitha, date-palm gur treats and spiced tea for winter days.",
    pricePerPerson: 450,
    minGuestCount: 25,
  },
  {
    category: "festive",
    name: "Eid Family Feast",
    description: "Eid spread with polao, sheer khurma and festive delicacies.",
    pricePerPerson: 1500,
    minGuestCount: 50,
  },
  {
    category: "festive",
    name: "Autumn Picnic Hamper",
    description: "Packed festive hampers with sandwiches, sweets and drinks for picnics.",
    pricePerPerson: 800,
    minGuestCount: 20,
  },
  {
    category: "festive",
    name: "Festive Street Food Carnival",
    description: "Chaats, grills and sweets recreating the carnival street-food row.",
    pricePerPerson: 900,
    minGuestCount: 40,
  },
];

/** Menu pool per food category (FR-062 — items live inside each package). */
const MENU_POOL = {
  "Main Course": [
    {
      name: "Polao Rice",
      description: "Fragrant basmati rice cooked in ghee and whole spices.",
    },
    {
      name: "Beef Rezala",
      description: "Slow-cooked beef in a creamy, lightly spiced yogurt gravy.",
    },
    {
      name: "Chicken Roast",
      description: "Golden roast chicken glazed with a sweet-savoury sauce.",
    },
    {
      name: "Fish Curry",
      description: "River fish simmered in mustard and turmeric gravy.",
    },
    {
      name: "Vegetable Korma",
      description: "Mixed vegetables in a mild, fragrant korma.",
    },
  ],
  Appetizer: [
    {
      name: "Beef Kabab",
      description: "Char-grilled minced beef skewers with burnt onion.",
    },
    {
      name: "Chicken Chaap",
      description: "Slow-roasted chicken in a rich spiced coating.",
    },
    {
      name: "Vegetable Samosa",
      description: "Crisp pastry pockets with spiced potato and pea filling.",
    },
    {
      name: "Green Salad",
      description: "Garden greens with cucumber, tomato and lime dressing.",
    },
  ],
  Dessert: [
    {
      name: "Firni",
      description: "Ground rice pudding set in earthen pots, topped with pistachio.",
    },
    {
      name: "Kheer",
      description: "Slow-simmered milk pudding with rice, cardamom and raisins.",
    },
    {
      name: "Rasmalai",
      description: "Soft cheese discs soaked in saffron-scented milk.",
    },
    { name: "Jilapi", description: "Hot spiral doughnuts soaked in cardamom syrup." },
    {
      name: "Chocolate Cake",
      description: "Moist chocolate layer cake with ganache frosting.",
    },
  ],
  Beverage: [
    {
      name: "Borhani",
      description: "Salted yogurt drink blended with mint and roasted cumin.",
    },
    {
      name: "Fresh Lime Soda",
      description: "Hand-squeezed lime with soda and a hint of mint.",
    },
    {
      name: "Masala Tea",
      description: "Black tea simmered with ginger, cardamom and milk.",
    },
  ],
} as const;

const EXTRA_INFO = [
  "Includes free delivery within city limits.",
  "Dinnerware, crockery and on-site service staff included.",
  "Customisable spice levels; halal ingredients throughout.",
  "Advance booking required at least 3 days before the event.",
  "Live cooking stations staffed by our chefs.",
  "Eco-friendly packaging and compostable serveware.",
];

/** Four to five items per package, rotating through every food category (FR-062). */
function buildMenuItems(seed: number) {
  const mains = MENU_POOL["Main Course"];
  const apps = MENU_POOL.Appetizer;
  const desserts = MENU_POOL.Dessert;
  const drinks = MENU_POOL.Beverage;

  const picks = [
    { foodCategory: "Main Course", ...mains[seed % mains.length] },
    { foodCategory: "Appetizer", ...apps[(seed + 1) % apps.length] },
    { foodCategory: "Dessert", ...desserts[seed % desserts.length] },
    { foodCategory: "Beverage", ...drinks[(seed + 2) % drinks.length] },
  ];
  if (seed % 2 === 0) {
    picks.push({ foodCategory: "Dessert", ...desserts[(seed + 2) % desserts.length] });
  }
  return picks.map((item) => ({ _id: new ObjectId(), ...item }));
}

async function seed(): Promise<void> {
  await connectToMongoDB();
  if (getMongoState() !== "connected") {
    throw new Error("Could not connect to MongoDB — check DB_USER/DB_PASS in .env");
  }

  // Packages must belong to a real manager account (FR-061 ownership).
  const manager = await db
    .collection("user")
    .findOne({ role: "manager" }, { projection: { _id: 1, name: 1 } });
  if (!manager) {
    throw new Error("No manager user found — create a manager account first.");
  }

  await Promise.all([
    db.collection("packages").deleteMany({}),
    db.collection("categories").deleteMany({}),
  ]);

  const categoryIds = new Map<string, ObjectId>();
  await db.collection("categories").insertMany(
    CATEGORIES.map((category, index) => {
      const _id = new ObjectId();
      categoryIds.set(category.slug, _id);
      return {
        _id,
        ...category,
        image: imageAt(index + 4),
        isActive: true,
        createdAt: new Date(),
      };
    }),
  );

  const now = Date.now();
  await db.collection("packages").insertMany(
    PACKAGES.map((pkg, index) => {
      const categoryId = categoryIds.get(pkg.category);
      if (!categoryId) throw new Error(`Unknown category slug: ${pkg.category}`);
      return {
        _id: new ObjectId(),
        managerId: manager._id,
        categoryId,
        name: pkg.name,
        description: pkg.description,
        image: imageAt(index),
        pricePerPerson: pkg.pricePerPerson,
        currency: "BDT",
        minGuestCount: pkg.minGuestCount,
        menuItems: buildMenuItems(index),
        additionalInfo: EXTRA_INFO[index % EXTRA_INFO.length] as string,
        visibility: "visible",
        // Staggered so "default" (newest first) ordering is visibly distinct.
        createdAt: new Date(now - index * 2 * 24 * 60 * 60 * 1000),
      };
    }),
  );

  console.log(
    `Seeded ${CATEGORIES.length} categories and ${PACKAGES.length} packages ` +
      `(owner: ${String(manager.name)}).`,
  );
}

try {
  await seed();
} catch (error) {
  console.error("Seed failed:", error);
  process.exitCode = 1;
} finally {
  await disconnectFromMongoDB();
}
