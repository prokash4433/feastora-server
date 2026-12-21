import { ObjectId } from "mongodb";
import {
  connectToMongoDB,
  disconnectFromMongoDB,
  getMongoState,
  db,
} from "../config/database.js";

/**
 * Catalogue seed — 7 catering categories + 36 demo packages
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
  {
    name: "Outdoor Party",
    slug: "outdoor-party",
    description: "Garden parties, rooftop BBQs, picnics and open-air gatherings",
  },
  {
    name: "Cultural Event",
    slug: "cultural-event",
    description: "Pahela Baishakh, heritage nights and community cultural celebrations",
  },
];

type ServingStyle = "Buffet" | "Plated" | "Live Station" | "Box Meal";

interface PackageSeed {
  category: string;
  name: string;
  description: string;
  pricePerPerson: number;
  minGuestCount: number;
  servingStyle: ServingStyle;
  isAvailable?: boolean;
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
    servingStyle: "Live Station",
  },
  {
    category: "wedding",
    name: "Premium Nikah Dinner",
    description: "A refined set menu for close family gatherings and nikah ceremonies.",
    pricePerPerson: 1350,
    minGuestCount: 40,
    servingStyle: "Plated",
  },
  {
    category: "wedding",
    name: "Grand Dhakai Wedding Reception",
    description: "Reception classic: kacchi, rezala, roast and a lavish dessert table.",
    pricePerPerson: 2200,
    minGuestCount: 120,
    servingStyle: "Buffet",
  },
  {
    category: "wedding",
    name: "Traditional Wedding Bhuna Set",
    description:
      "Slow-cooked bhuna curries, polao and seasonal sides for a homely feast.",
    pricePerPerson: 1650,
    minGuestCount: 80,
    servingStyle: "Buffet",
  },
  {
    category: "wedding",
    name: "Royal Wedding Buffet Deluxe",
    description: "Live stations, carving counter and premium sweets in an open buffet.",
    pricePerPerson: 1950,
    minGuestCount: 100,
    servingStyle: "Buffet",
  },
  {
    category: "wedding",
    name: "Intimate Wedding Dining",
    description: "A cosy set menu for smaller wedding gatherings and family dinners.",
    pricePerPerson: 1450,
    minGuestCount: 30,
    servingStyle: "Plated",
  },
  {
    category: "wedding",
    name: "Wedding Sweet & Snack Counter",
    description: "Mithai, jilapi and savoury counters to keep guests mingling.",
    pricePerPerson: 750,
    minGuestCount: 60,
    servingStyle: "Live Station",
    isAvailable: false,
  },
  // Corporate
  {
    category: "corporate",
    name: "Premium Executive Lunch Box",
    description: "Premium boxed lunches for meetings, trainings and office events.",
    pricePerPerson: 600,
    minGuestCount: 20,
    servingStyle: "Box Meal",
  },
  {
    category: "corporate",
    name: "Premium Conference Buffet",
    description: "Full-day coffee breaks, lunch and snacks for seminars and conferences.",
    pricePerPerson: 1100,
    minGuestCount: 50,
    servingStyle: "Buffet",
  },
  {
    category: "corporate",
    name: "Corporate Tea & Snack Break",
    description: "Fresh tea, coffee and bite-size snacks for any corporate break.",
    pricePerPerson: 350,
    minGuestCount: 25,
    servingStyle: "Box Meal",
  },
  {
    category: "corporate",
    name: "Business Meeting Platter",
    description: "Individually plated appetizers and sandwiches for boardroom meetings.",
    pricePerPerson: 550,
    minGuestCount: 15,
    servingStyle: "Plated",
  },
  {
    category: "corporate",
    name: "Corporate Gala Dinner",
    description:
      "Formal three-course dinner with stage-ready service for company nights.",
    pricePerPerson: 1750,
    minGuestCount: 80,
    servingStyle: "Plated",
  },
  {
    category: "corporate",
    name: "Office Anniversary Bites",
    description: "Cake, canapés and refreshments for office milestones and team parties.",
    pricePerPerson: 450,
    minGuestCount: 20,
    servingStyle: "Box Meal",
  },
  // Birthday
  {
    category: "birthday",
    name: "Premium Kids Birthday Party",
    description: "Mini burgers, pasta, cupcakes and a chocolate fountain kids will love.",
    pricePerPerson: 650,
    minGuestCount: 25,
    servingStyle: "Buffet",
  },
  {
    category: "birthday",
    name: "Milestone Birthday Buffet",
    description: "A full buffet with carving station and a custom birthday cake.",
    pricePerPerson: 950,
    minGuestCount: 40,
    servingStyle: "Buffet",
  },
  {
    category: "birthday",
    name: "Kids Chocolate Fun Package",
    description: "Chocolate fountain, brownies and party favourites for little guests.",
    pricePerPerson: 550,
    minGuestCount: 20,
    servingStyle: "Live Station",
  },
  {
    category: "birthday",
    name: "Teen Party Pizza & Fries Box",
    description: "Pizza, loaded fries and shakes in a fun DIY party box.",
    pricePerPerson: 500,
    minGuestCount: 15,
    servingStyle: "Box Meal",
  },
  {
    category: "birthday",
    name: "Elegant Adult Birthday Dinner",
    description: "Chef's plated dinner with sparkling mocktails for grown-up birthdays.",
    pricePerPerson: 1400,
    minGuestCount: 35,
    servingStyle: "Plated",
    isAvailable: false,
  },
  // Engagement
  {
    category: "engagement",
    name: "Premium Engagement Soirée",
    description: "Cocktail canapés and an elegant dinner for engagement celebrations.",
    pricePerPerson: 2100,
    minGuestCount: 60,
    servingStyle: "Plated",
  },
  {
    category: "engagement",
    name: "Premium Holud Night",
    description: "Traditional holud menu with pithas, sweets and street-food stalls.",
    pricePerPerson: 1000,
    minGuestCount: 50,
    servingStyle: "Live Station",
  },
  {
    category: "engagement",
    name: "Sangeet Night Snack Bar",
    description: "Melody-night bites: kebabs, chaat and drinks with live counters.",
    pricePerPerson: 850,
    minGuestCount: 40,
    servingStyle: "Live Station",
  },
  {
    category: "engagement",
    name: "Ring Ceremony High Tea",
    description: "Tiered tea trays, mini desserts and savouries for the ring ceremony.",
    pricePerPerson: 700,
    minGuestCount: 30,
    servingStyle: "Plated",
  },
  {
    category: "engagement",
    name: "Engagement Garden BBQ",
    description: "Grilled platters and fresh salads for an open-air engagement party.",
    pricePerPerson: 1300,
    minGuestCount: 45,
    servingStyle: "Live Station",
  },
  {
    category: "engagement",
    name: "Mehendi Mehfil Bites",
    description: "Light, hand-friendly snacks and cool drinks for mehendi gatherings.",
    pricePerPerson: 600,
    minGuestCount: 25,
    servingStyle: "Box Meal",
  },
  // Festive
  {
    category: "festive",
    name: "Classic Pitha Utsav",
    description: "Live pitha stations, kheer gur sweets and hot winter beverages.",
    pricePerPerson: 400,
    minGuestCount: 30,
    servingStyle: "Live Station",
  },
  {
    category: "festive",
    name: "Premium Garden Party Grill",
    description: "BBQ, kebabs and refreshing mocktails for relaxed outdoor parties.",
    pricePerPerson: 1250,
    minGuestCount: 35,
    servingStyle: "Live Station",
  },
  {
    category: "festive",
    name: "Winter Pitha & Tea Festival",
    description: "Nakshi pitha, date-palm gur treats and spiced tea for winter days.",
    pricePerPerson: 450,
    minGuestCount: 25,
    servingStyle: "Live Station",
    isAvailable: false,
  },
  {
    category: "festive",
    name: "Eid Family Feast",
    description: "Eid spread with polao, sheer khurma and festive delicacies.",
    pricePerPerson: 1500,
    minGuestCount: 50,
    servingStyle: "Buffet",
  },
  {
    category: "festive",
    name: "Autumn Picnic Hamper",
    description: "Packed festive hampers with sandwiches, sweets and drinks for picnics.",
    pricePerPerson: 800,
    minGuestCount: 20,
    servingStyle: "Box Meal",
  },
  {
    category: "festive",
    name: "Festive Street Food Carnival",
    description: "Chaats, grills and sweets recreating the carnival street-food row.",
    pricePerPerson: 900,
    minGuestCount: 40,
    servingStyle: "Live Station",
  },
  // Outdoor Party
  {
    category: "outdoor-party",
    name: "Rooftop Sunset BBQ Bash",
    description: "Char-grilled skewers, smoky wings, salads and mocktails under the sky.",
    pricePerPerson: 1200,
    minGuestCount: 30,
    servingStyle: "Live Station",
  },
  {
    category: "outdoor-party",
    name: "Garden Lawn Brunch Buffet",
    description: "Sunny outdoor buffet with artisan pastries, pastas, grills and fresh juice.",
    pricePerPerson: 1050,
    minGuestCount: 40,
    servingStyle: "Buffet",
  },
  {
    category: "outdoor-party",
    name: "Weekend Picnic Box Feast",
    description: "Individually packed gourmet picnic boxes built for parks and day trips.",
    pricePerPerson: 650,
    minGuestCount: 15,
    servingStyle: "Box Meal",
  },
  // Cultural Event
  {
    category: "cultural-event",
    name: "Pahela Baishakh Heritage Spread",
    description: "Panta ilish, bhortas, traditional sweets and earthen-pot refreshments.",
    pricePerPerson: 1350,
    minGuestCount: 50,
    servingStyle: "Buffet",
  },
  {
    category: "cultural-event",
    name: "Cultural Night Live Folk Kitchen",
    description: "Regional specialties cooked live with spiced tea and handcrafted desserts.",
    pricePerPerson: 1150,
    minGuestCount: 45,
    servingStyle: "Live Station",
  },
  {
    category: "cultural-event",
    name: "Royal Heritage Plated Gala",
    description: "Curated four-course heritage dining experience for formal cultural evenings.",
    pricePerPerson: 1850,
    minGuestCount: 35,
    servingStyle: "Plated",
  },
];

type CourseName = "Starters" | "Main Course" | "Desserts" | "Beverages";

interface MenuTemplateItem {
  name: string;
  description: string;
  tags: string[];
  imageIndex?: number;
}

const COURSE_CATALOG: { course: CourseName; order: number; items: MenuTemplateItem[] }[] =
  [
    {
      course: "Starters",
      order: 1,
      items: [
        {
          name: "Chicken Samosa Platter",
          description:
            "Crisp golden samosas filled with spiced chicken, served with tamarind chutney.",
          tags: ["Halal"],
          imageIndex: 10,
        },
        {
          name: "Seekh Kebab",
          description:
            "Charcoal-grilled minced beef skewers with mint yoghurt dip.",
          tags: ["Halal", "Spicy"],
          imageIndex: 11,
        },
        {
          name: "Garden Fresh Salad",
          description:
            "Seasonal greens, cucumber, tomato and a lemon-herb dressing.",
          tags: ["Vegetarian"],
        },
        {
          name: "Chicken Chaap",
          description: "Slow-roasted chicken marinated in a rich spiced coating.",
          tags: ["Halal", "Spicy"],
          imageIndex: 6,
        },
        {
          name: "Vegetable Spring Rolls",
          description: "Crispy golden pastry rolls served with sweet chilli glaze.",
          tags: ["Vegetarian"],
          imageIndex: 4,
        },
        {
          name: "Paneer Tikka Bites",
          description: "Smoky tandoor-roasted cottage cheese cubes with mint sauce.",
          tags: ["Vegetarian", "Halal"],
        },
      ],
    },
    {
      course: "Main Course",
      order: 2,
      items: [
        {
          name: "Royal Mutton Kacchi Biryani",
          description:
            "Slow-cooked aged basmati layered with tender mutton, saffron and potatoes.",
          tags: ["Halal", "Signature"],
          imageIndex: 21,
        },
        {
          name: "Beef Rezala",
          description:
            "Slow-braised beef simmered in a creamy, lightly spiced yoghurt gravy.",
          tags: ["Halal"],
          imageIndex: 24,
        },
        {
          name: "Golden Chicken Roast",
          description:
            "Classic wedding-style roast chicken glazed with sweet-savoury masala.",
          tags: ["Halal"],
          imageIndex: 15,
        },
        {
          name: "Shahi Polao Rice",
          description:
            "Fragrant Chinigura rice steamed with ghee, caramelised onions and nuts.",
          tags: ["Vegetarian", "Halal"],
          imageIndex: 12,
        },
        {
          name: "Vegetable Korma",
          description:
            "Seasonal garden vegetables folded in a mild, aromatic cashew cream gravy.",
          tags: ["Vegetarian", "Halal"],
        },
        {
          name: "Grilled Fish Tikka",
          description:
            "Herb-crusted river fish fillet finished over live charcoal flames.",
          tags: ["Halal"],
          imageIndex: 9,
        },
      ],
    },
    {
      course: "Desserts",
      order: 3,
      items: [
        {
          name: "Earthen-Pot Firni",
          description:
            "Silky ground rice pudding set in clay bowls, topped with pistachio slivers.",
          tags: ["Vegetarian", "Halal"],
          imageIndex: 26,
        },
        {
          name: "Saffron Rasmalai",
          description:
            "Soft milk-cheese discs steeped in chilled saffron and cardamom cream.",
          tags: ["Vegetarian", "Signature"],
          imageIndex: 18,
        },
        {
          name: "Warm Crispy Jilapi",
          description:
            "Hand-piped golden spirals drenched in fragrant cardamom sugar syrup.",
          tags: ["Vegetarian"],
        },
        {
          name: "Classic Shahi Kheer",
          description:
            "Slow-simmered milk pudding infused with raisins, almonds and rose water.",
          tags: ["Vegetarian", "Halal"],
          imageIndex: 22,
        },
        {
          name: "Chocolate Ganache Cake",
          description:
            "Moist dark chocolate sponge layered with silky Belgian-style ganache.",
          tags: ["Vegetarian"],
          imageIndex: 19,
        },
        {
          name: "Seasonal Fruit Trifle",
          description:
            "Layered vanilla custard, fresh tropical fruits and lightly whipped cream.",
          tags: ["Vegetarian"],
        },
      ],
    },
    {
      course: "Beverages",
      order: 4,
      items: [
        {
          name: "Traditional Borhani",
          description:
            "Chilled spiced yoghurt drink blended with fresh mint and roasted cumin.",
          tags: ["Vegetarian", "Halal"],
          imageIndex: 17,
        },
        {
          name: "Fresh Lime Mint Cooler",
          description:
            "Hand-squeezed lime, sparkling soda and crushed garden mint leaves.",
          tags: ["Vegetarian"],
          imageIndex: 14,
        },
        {
          name: "Cardamom Masala Tea",
          description:
            "Full-bodied black tea simmered with ginger, cardamom pods and creamy milk.",
          tags: ["Vegetarian"],
        },
        {
          name: "Rose Badam Milk",
          description:
            "Velvety chilled almond milk scented with rose petals and crushed nuts.",
          tags: ["Vegetarian", "Halal"],
          imageIndex: 13,
        },
        {
          name: "Mango Lassi",
          description:
            "Thick yoghurt smoothie whipped with ripe mangoes and a touch of honey.",
          tags: ["Vegetarian"],
        },
        {
          name: "Sparkling Berry Mocktail",
          description:
            "Refreshing berry reduction topped with citrus zest and chilled fizz.",
          tags: ["Vegetarian"],
          imageIndex: 16,
        },
      ],
    },
  ];

const SERVING_STYLE_DETAILS: Record<ServingStyle, string> = {
  Buffet: "Full buffet + live grill",
  Plated: "Multi-course table service",
  "Live Station": "Interactive live cooking stations",
  "Box Meal": "Individually curated gourmet boxes",
};

const SERVING_DURATIONS = [
  "Up to 4 hours",
  "Up to 3 hours",
  "Up to 5 hours",
  "Up to 3.5 hours",
];

const STAFF_OPTIONS = [
  "1 waiter per 25 guests",
  "1 waiter per 20 guests",
  "Dedicated chef & service team",
  "2 event captains + service crew",
];

const DIETARY_OPTIONS = [
  "Vegetarian & halal",
  "100% halal · nut-free on request",
  "Halal, vegetarian & gluten-aware",
];

const CANCELLATION_POLICIES = [
  "Free up to 72 hours before",
  "Free up to 5 days before",
  "Free up to 48 hours before",
];

const LEAD_TIMES = [7, 5, 3, 7, 4];

const EXTRA_INFO = [
  "Includes free delivery within city limits.",
  "Dinnerware, crockery and on-site service staff included.",
  "Customisable spice levels; halal ingredients throughout.",
  "Advance booking recommended to lock preferred date.",
  "Live cooking stations staffed by our in-house chefs.",
  "Eco-friendly packaging and compostable serveware available.",
];

const CATERER_PROFILES = [
  {
    businessName: "Royal Feast Catering",
    verified: true,
    experienceYears: 12,
    eventsServed: 480,
    rating: 4.8,
    location: "Gulshan, Dhaka, Bangladesh",
    phone: "+880 1712-000000",
  },
  {
    businessName: "Feastora Signature Kitchen",
    verified: true,
    experienceYears: 9,
    eventsServed: 340,
    rating: 4.9,
    location: "Banani, Dhaka, Bangladesh",
    phone: "+880 1715-000000",
  },
  {
    businessName: "Heritage Banquet & Events",
    verified: true,
    experienceYears: 15,
    eventsServed: 620,
    rating: 4.7,
    location: "Dhanmondi, Dhaka, Bangladesh",
    phone: "+880 1718-000000",
  },
];

/** Build 12 distinct menu items across 4 courses (3 per course) for `package_menu_items`. */
function buildMenuItemsCollectionDocs(packageId: ObjectId, seed: number) {
  const createdAt = new Date();
  const docs: {
    _id: ObjectId;
    packageId: ObjectId;
    name: string;
    description: string;
    course: CourseName;
    courseOrder: number;
    itemOrder: number;
    image?: string;
    tags: string[];
    createdAt: Date;
  }[] = [];

  for (const group of COURSE_CATALOG) {
    const pool = group.items;
    for (let i = 0; i < 3; i += 1) {
      const picked = pool[(seed + i) % pool.length]!;
      docs.push({
        _id: new ObjectId(),
        packageId,
        name: picked.name,
        description: picked.description,
        course: group.course,
        courseOrder: group.order,
        itemOrder: i + 1,
        ...(picked.imageIndex !== undefined ? { image: imageAt(picked.imageIndex) } : {}),
        tags: picked.tags,
        createdAt,
      });
    }
  }

  return docs;
}

/** Build 5 distinct gallery photos per package for the 5-image showcase grid. */
function buildGallery(seed: number): string[] {
  return Array.from({ length: 5 }, (_, offset) => imageAt(seed + offset * 3));
}

function buildAboutText(pkg: PackageSeed): string {
  return (
    `Designed for memorable ${pkg.category.replace("-", " ")} celebrations, ` +
    `${pkg.name} pairs thoughtful hospitality with freshly prepared dishes made ` +
    `the same day by our culinary team. ${pkg.description} Vegetarian and custom ` +
    `spice preferences are accommodated on request. Explore the full 12-item ` +
    `menu below to see everything your guests will be served.`
  );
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
    db.collection("package_menu_items").deleteMany({}),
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
  const packageDocs = PACKAGES.map((pkg, index) => {
    const _id = new ObjectId();
    const categoryId = categoryIds.get(pkg.category);
    if (!categoryId) throw new Error(`Unknown category slug: ${pkg.category}`);
    const gallery = buildGallery(index);
    const caterer = CATERER_PROFILES[index % CATERER_PROFILES.length]!;
    return {
      _id,
      managerId: manager._id,
      categoryId,
      name: pkg.name,
      description: pkg.description,
      about: buildAboutText(pkg),
      image: gallery[0] as string,
      images: gallery,
      pricePerPerson: pkg.pricePerPerson,
      currency: "BDT",
      minGuestCount: pkg.minGuestCount,
      servingStyle: pkg.servingStyle,
      servingStyleDetail: SERVING_STYLE_DETAILS[pkg.servingStyle],
      servingDuration: SERVING_DURATIONS[index % SERVING_DURATIONS.length] as string,
      leadTimeDays: LEAD_TIMES[index % LEAD_TIMES.length] as number,
      staffIncluded: STAFF_OPTIONS[index % STAFF_OPTIONS.length] as string,
      dietaryOptions: DIETARY_OPTIONS[index % DIETARY_OPTIONS.length] as string,
      setupCleanup: "Included in price",
      cancellationPolicy: CANCELLATION_POLICIES[
        index % CANCELLATION_POLICIES.length
      ] as string,
      additionalInfo: EXTRA_INFO[index % EXTRA_INFO.length] as string,
      // Business metadata only — manager name/email intentionally not assigned yet.
      caterer,
      isAvailable: pkg.isAvailable ?? true,
      visibility: "visible",
      // Staggered so "default" (newest first) ordering is visibly distinct.
      createdAt: new Date(now - index * 2 * 24 * 60 * 60 * 1000),
    };
  });

  await db.collection("packages").insertMany(packageDocs);

  // Separate collection for "Everything Your Guests Will Be Served" (12 items / 4 courses).
  const allMenuDocs = packageDocs.flatMap((pkg, index) =>
    buildMenuItemsCollectionDocs(pkg._id, index),
  );
  await db.collection("package_menu_items").insertMany(allMenuDocs);

  // Helpful indexes for fast lookups and idempotent saves.
  await Promise.all([
    db
      .collection("package_menu_items")
      .createIndex({ packageId: 1, courseOrder: 1, itemOrder: 1 }),
    db
      .collection("saved_packages")
      .createIndex({ userId: 1, packageId: 1 }, { unique: true }),
    db.collection("bookings").createIndex({ customerId: 1, createdAt: -1 }),
  ]);

  console.log(
    `Seeded ${CATEGORIES.length} categories, ${packageDocs.length} packages, ` +
      `and ${allMenuDocs.length} menu items in package_menu_items ` +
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
