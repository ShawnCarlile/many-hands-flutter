// Loads realistic test data into the Many Hands Firebase project:
// 20 members, 60 issues, 230 tasks (each member holds 10 tasks across 5 issues),
// plus task comments, issue discussion, and chat rooms.
//
// Each test member signs in and writes their own data, so everything passes firestore.rules
// exactly as it would from the app. The data was written by AI (Claude) for the class stress test.
//
//   cd tool/seed && npm install && SEED_PASSWORD='pick-a-password' npm run seed
//
// Safe to run twice: it stops if the seed data is already there.
import { readFileSync } from 'node:fs';
import { initializeApp } from 'firebase/app';
import { createUserWithEmailAndPassword, getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import {
  addDoc, collection, doc, getDoc, getDocs, getFirestore, limit, query, serverTimestamp, setDoc, where,
} from 'firebase/firestore';

const config = JSON.parse(readFileSync(new URL('./firebase-web-config.json', import.meta.url)));
const app = initializeApp(config);
const auth = getAuth(app);
const db = getFirestore(app);

// Password shared by every seeded (fake) account. It comes from the environment so it is
// never committed to this public repo:   SEED_PASSWORD='choose-one' npm run seed
const TEST_PASSWORD = process.env.SEED_PASSWORD;
if (!TEST_PASSWORD || TEST_PASSWORD.length < 8) {
  console.error('Set SEED_PASSWORD (at least 8 characters) before running, e.g. SEED_PASSWORD=... npm run seed');
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Deterministic random numbers, so a rerun makes the same data.
let seed = 20261202;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (list) => list[Math.floor(rand() * list.length)];
const pad = (n) => String(n).padStart(2, '0');
const isoDay = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// ---------------------------------------------------------------------------
// People
const NAMES = [
  'Maria Gonzalez', 'James Whitfield', 'Aisha Rahman', 'Tyler Brooks', 'Priya Patel',
  'Marcus Johnson', 'Emily Chen', 'DeShawn Carter', 'Hannah Kowalski', 'Luis Ramirez',
  'Grace Okafor', 'Ben Schultz', 'Sofia Rossi', 'Kevin Nguyen', 'Olivia Martin',
  'Ahmed Hassan', 'Rachel Stein', 'Carlos Mendoza', 'Jasmine Lee', 'Noah Fischer',
];
const AREA_CODES = ['989', '517', '313', '810', '616'];
const members = NAMES.map((name, i) => ({
  name,
  email: `${name.toLowerCase().replace(/[^a-z ]/g, '').replace(' ', '.')}@manyhands.test`,
  phone: `(${AREA_CODES[i % 5]}) ${String(200 + i * 37).slice(0, 3)}-${String(1000 + i * 413).slice(-4)}`,
}));

// ---------------------------------------------------------------------------
// What the community works on. Each issue has a category; tasks come from that category's pool.
const TASKS = {
  food: [
    ['Pick up donations from Meijer', 'Store manager set aside bakery and produce. Bring the van and two crates.'],
    ['Sort canned goods by expiration date', 'Anything past date goes in the red bin. Restock shelves by aisle.'],
    ['Pack 40 family boxes', 'Use the standard box list on the clipboard by the door.'],
    ['Staff the Saturday distribution line', 'Two-hour shift. Check people in and hand out boxes.'],
    ['Call regular donors for December', 'Use the donor sheet. Ask about holiday drives at their workplaces.'],
    ['Deliver boxes to homebound seniors', 'Six addresses on the east side. Text the coordinator when done.'],
    ['Clean and sanitize the walk-in cooler', 'Wipe shelves, check temperature log, toss spoiled produce.'],
    ['Update the pantry inventory sheet', 'Count protein, grains, and baby items. Note what is running low.'],
    ['Design the holiday drive flyer', 'Half-page flyer with drop-off times and the most needed items.'],
    ['Set up drop-off bins at the library', 'Two bins by the front desk. Label them clearly.'],
  ],
  cleanup: [
    ['Borrow grabbers and vests from the city', 'Parks department lends them for free. Pick up Friday.'],
    ['Bring trash bags and gloves', 'About 60 heavy-duty bags and 30 pairs of gloves.'],
    ['Map the cleanup zones', 'Split the area into four zones and print a map for each team lead.'],
    ['Lead the north zone team', 'Meet at the pavilion at 9am. Keep a count of bags collected.'],
    ['Arrange dumpster pickup', 'Call Waste Management for a Monday pickup at the lot.'],
    ['Post the event on the neighborhood Facebook group', 'Include date, time, meeting spot, and what to bring.'],
    ['Bring water and snacks for volunteers', 'Plan for about 30 people. Coolers are in the storage room.'],
    ['Take before and after photos', 'For the newsletter and the city grant report.'],
    ['Report illegal dumping spots to the city', 'Use the city app and note the locations on the map.'],
    ['Return borrowed equipment', 'Count everything before returning it to the parks department.'],
  ],
  repair: [
    ['Get quotes from two contractors', 'Ask for written quotes. We need them before the board meeting.'],
    ['Buy lumber and screws at Home Depot', 'Use the materials list. Keep the receipt for reimbursement.'],
    ['Remove the old railing', 'Bring a pry bar and a drill. Pile the scrap by the dumpster.'],
    ['Install the new handrail', 'Two people needed. Follow the code height of 34 to 38 inches.'],
    ['Patch and paint the hallway wall', 'Paint is in the closet, color is Agreeable Gray.'],
    ['Fix the leaking sink in the kitchen', 'The shutoff valve is under the sink. Bring a basin wrench.'],
    ['Replace burnt-out bulbs in the parking lot', 'Need a tall ladder. Bulbs are LED, 100W equivalent.'],
    ['Check smoke detectors and replace batteries', 'Log each detector and the date on the sheet.'],
    ['Schedule the inspection', 'Call the building department after the work is done.'],
    ['Write up the repair summary for the newsletter', 'Short paragraph with a photo, thank the volunteers.'],
  ],
  event: [
    ['Reserve the community center room', 'Call the front desk to reserve. Ask about tables and chairs.'],
    ['Make the sign-up sheet for volunteers', 'Shifts in 2-hour blocks. Share the link in the group chat.'],
    ['Order pizzas for the event', 'Plan on one pizza per four people. Get the nonprofit discount.'],
    ['Set up tables and decorations', 'Arrive one hour early. Decorations are in the blue bins.'],
    ['Run the welcome table', 'Hand out name tags and collect emails for the newsletter.'],
    ['Coordinate the raffle prizes', 'Pick up donated prizes from local businesses and label them.'],
    ['Set up the sound system', 'Speaker and microphone are in the storage closet. Test them first.'],
    ['Take down and clean up', 'Stack chairs, wipe tables, take trash to the dumpster.'],
    ['Send thank-you emails to sponsors', 'Thank each sponsor by name and include a photo from the event.'],
    ['Print programs and signs', 'The library prints for free up to 50 pages.'],
  ],
  tutoring: [
    ['Recruit two more math tutors', 'Ask at SVSU tutoring center and the high school honor society.'],
    ['Prepare reading worksheets for grades 2-4', 'Use the free sets from the library website.'],
    ['Tutor Tuesday 4-6pm session', 'Usually 6 to 8 kids. Mostly homework help.'],
    ['Collect permission slips', 'Every student needs a signed slip before the next session.'],
    ['Buy pencils, notebooks, and calculators', 'Budget is $75. Keep the receipt.'],
    ['Set up the laptop cart', 'Charge the laptops and check the Wi-Fi password still works.'],
    ['Track attendance in the spreadsheet', 'Add each student and the dates they came.'],
    ['Plan the end-of-semester celebration', 'Small party with certificates for every student.'],
    ['Email parents the progress update', 'One short paragraph per student. Keep it encouraging.'],
    ['Background check paperwork for new tutors', 'Send the forms to the coordinator by Friday.'],
  ],
  seniors: [
    ['Call seniors on the check-in list', 'Ten-minute friendly calls. Note any needs on the sheet.'],
    ['Drive Mrs. Alvarez to her appointment', 'Pick up at 9:15am. Clinic is on Bay Road.'],
    ['Shovel walkways after snowfall', 'Four houses on Elm Street. Salt is in the garage.'],
    ['Rake leaves for three neighbors', 'Bring a rake and bags. Bags go to the curb.'],
    ['Organize the card and game afternoon', 'Bring cards, Uno, and snacks to the senior center.'],
    ['Help set up a new phone', 'Mr. Daniels needs help with texting and video calls.'],
    ['Pick up prescriptions from CVS', 'Prescriptions are under the senior center account.'],
    ['Deliver holiday cards made by students', 'Hand-deliver to the residents at Heritage House.'],
    ['Change furnace filter for Mr. Thompson', 'Filter size is 16x25x1. He has spares in the basement.'],
    ['Write the volunteer schedule for December', 'Make sure every weekday has someone assigned.'],
  ],
  garden: [
    ['Order mulch delivery', 'Five yards of hardwood mulch. Ask for delivery by the shed.'],
    ['Build two new raised beds', 'Cedar boards are in the shed. Follow the plan sheet.'],
    ['Plant garlic for spring', 'Plant cloves 6 inches apart, pointy end up.'],
    ['Fix the drip irrigation line', 'Leak near bed 4. Bring tape and connectors.'],
    ['Water the beds on weekends', 'Fill the rain barrels first if they are low.'],
    ['Harvest and deliver produce to the pantry', 'Weigh what you harvest and log it.'],
    ['Teach the composting workshop', 'One hour at the garden. Bring the handout.'],
    ['Winterize the garden tools', 'Clean, oil, and hang the tools in the shed.'],
    ['Apply for the seed grant', 'Due at the end of the month. Use last year as a template.'],
    ['Paint the new garden sign', 'Stencils and outdoor paint are in the shed.'],
  ],
  fundraising: [
    ['Ask local businesses for silent auction items', 'Use the letter template. Aim for 15 items.'],
    ['Set up the online donation page', 'Use the free nonprofit tier. Add photos from past events.'],
    ['Count and deposit cash donations', 'Two people must count together. Deposit at the credit union.'],
    ['Thank donors by phone', 'Call everyone who gave over $50.'],
    ['Write the grant budget section', 'Line items for supplies, rent, and transportation.'],
    ['Make the donation thermometer poster', 'Put it in the front window and update it weekly.'],
    ['Plan the bake sale table', 'Sign up bakers and get the table permit from the city.'],
    ['Post fundraiser updates on Instagram', 'Two posts a week until the goal is reached.'],
    ['Collect matching gift forms', 'Ask donors if their employers match donations.'],
    ['Prepare the end-of-year donor report', 'Total raised, number of donors, and what it paid for.'],
  ],
};

const ISSUES = [
  ['food', 'Holiday Food Drive', 'Collect and distribute food boxes for 200 families before Christmas.'],
  ['food', 'Weekly Pantry Distribution', 'Keep the Saturday pantry stocked and staffed every week.'],
  ['food', 'Thanksgiving Meal Delivery', 'Cook and deliver Thanksgiving meals to homebound neighbors.'],
  ['food', 'Backpack Program for Kids', 'Weekend food backpacks for 60 students at Jefferson Elementary.'],
  ['food', 'Community Fridge Restock', 'Keep the community fridge on 5th Street clean and full.'],
  ['food', 'Mobile Pantry at Riverside Apartments', 'Monthly pop-up pantry for families without transportation.'],
  ['food', 'Farmers Market Produce Rescue', 'Collect unsold produce after the Saturday market.'],
  ['food', 'Baby Supplies Shelf', 'Stock diapers, wipes, and formula for young families.'],
  ['cleanup', 'Riverfront Park Cleanup', 'Clear trash along the riverwalk before the winter freeze.'],
  ['cleanup', 'Adopt-a-Street: Bay Road', 'Monthly litter pickup on our adopted mile of Bay Road.'],
  ['cleanup', 'Alley Cleanup Behind Main Street', 'Clean up the alley and report illegal dumping spots.'],
  ['cleanup', 'Playground Safety Sweep', 'Remove glass and debris from the Elm Street playground.'],
  ['cleanup', 'Creek Trail Restoration', 'Clear brush and fix erosion on the creek trail.'],
  ['cleanup', 'Spring Neighborhood Cleanup', 'Neighborhood-wide cleanup day with the city.'],
  ['cleanup', 'Bus Stop Beautification', 'Clean and repaint the bus shelters on State Street.'],
  ['repair', 'Community Center Ramp Repair', 'Fix the cracked wheelchair ramp at the community center entrance.'],
  ['repair', 'Senior Center Handrails', 'Replace loose handrails in the senior center hallway.'],
  ['repair', 'Fix Pantry Shelving', 'Repair broken shelving units in the pantry storeroom.'],
  ['repair', 'Paint the Youth Room', 'Repaint the youth room and fix the drywall damage.'],
  ['repair', 'Porch Repair for Mrs. Hill', 'Replace rotted porch boards for a longtime neighbor.'],
  ['repair', 'Kitchen Upgrade at the Shelter', 'Fix plumbing and lighting in the shelter kitchen.'],
  ['repair', 'Parking Lot Lighting', 'Replace burned-out lights in the church parking lot.'],
  ['event', 'Winter Coat Giveaway', 'Collect, sort, and give away winter coats for all ages.'],
  ['event', 'Neighborhood Potluck', 'Monthly potluck dinner to welcome new neighbors.'],
  ['event', 'Back-to-School Fair', 'School supplies, haircuts, and health checks for kids.'],
  ['event', 'Movie Night in the Park', 'Free outdoor family movie night with popcorn.'],
  ['event', 'Volunteer Appreciation Dinner', 'Thank our volunteers with a dinner and awards.'],
  ['event', 'Health and Wellness Fair', 'Free screenings and flu shots with local clinics.'],
  ['event', 'Holiday Toy Drive', 'Collect new toys and wrap them for families in need.'],
  ['event', 'Job Fair and Resume Help', 'Connect residents with local employers.'],
  ['tutoring', 'After-School Homework Help', 'Tuesday and Thursday homework help for grades 3-8.'],
  ['tutoring', 'Adult ESL Classes', 'Weekly English classes for adult learners.'],
  ['tutoring', 'Summer Reading Program', 'Keep kids reading over the summer with weekly book clubs.'],
  ['tutoring', 'GED Prep Study Group', 'Help adults prepare for the GED exam.'],
  ['tutoring', 'Coding Club for Teens', 'Intro to programming for middle and high schoolers.'],
  ['tutoring', 'Citizenship Test Prep', 'Practice sessions for the U.S. citizenship test.'],
  ['tutoring', 'Computer Basics for Seniors', 'Teach email, video calls, and online safety.'],
  ['seniors', 'Senior Check-In Calls', 'Weekly friendly phone calls to isolated seniors.'],
  ['seniors', 'Snow Shoveling Crew', 'Shovel walks and driveways for seniors after storms.'],
  ['seniors', 'Medical Appointment Rides', 'Free rides to doctor appointments for seniors.'],
  ['seniors', 'Fall Yard Cleanup for Seniors', 'Rake leaves and clean gutters for older neighbors.'],
  ['seniors', 'Heritage House Game Afternoons', 'Monthly games and conversation at Heritage House.'],
  ['seniors', 'Grocery Runs for Homebound Seniors', 'Weekly grocery shopping for seniors who cannot get out.'],
  ['seniors', 'Home Safety Checks', 'Smoke detectors, grab bars, and fall-risk checks.'],
  ['garden', 'Community Garden Winter Prep', 'Put the garden to bed for winter.'],
  ['garden', 'New Raised Beds at the Library', 'Build accessible raised beds at the branch library.'],
  ['garden', 'Pollinator Garden', 'Plant native flowers for bees and butterflies.'],
  ['garden', 'School Garden Partnership', 'Help Jefferson Elementary start a student garden.'],
  ['garden', 'Tree Planting on Oak Street', 'Plant 25 street trees with the city forester.'],
  ['garden', 'Rain Barrel Workshop', 'Teach neighbors to build and install rain barrels.'],
  ['garden', 'Garden Produce for the Pantry', 'Grow fresh vegetables for the food pantry.'],
  ['fundraising', 'Year-End Giving Campaign', 'Raise $15,000 to fund next year\'s programs.'],
  ['fundraising', 'Silent Auction Gala', 'Annual gala and silent auction at the community center.'],
  ['fundraising', '5K Fun Run', 'Charity 5K through the park to raise money for the pantry.'],
  ['fundraising', 'Community Foundation Grant', 'Apply for the community foundation\'s neighborhood grant.'],
  ['fundraising', 'Bake Sale for the Shelter', 'Bake sale outside the farmers market.'],
  ['fundraising', 'Van Replacement Fund', 'Raise money to replace the aging delivery van.'],
  ['fundraising', 'Corporate Sponsorship Drive', 'Recruit local businesses as yearly sponsors.'],
  ['food', 'Emergency Meal Kits', 'Assemble shelf-stable meal kits for emergencies.'],
  ['cleanup', 'Graffiti Removal Day', 'Remove graffiti from walls along the river trail.'],
];

const COMMENTS = [
  'I can do this Saturday morning if that works.',
  'Picked up the supplies, they are in the storage room.',
  'Running about 15 minutes late, start without me.',
  'Done! Took longer than expected but it looks great.',
  'Does anyone have a truck I could borrow for this?',
  'I called them and they said next Tuesday works.',
  'Can someone help with this? It is a two-person job.',
  'Receipt is in the envelope on the front desk.',
  'Great work everyone, thank you!',
  'Moved this to next week because of the weather.',
  'I have extra gloves if anyone needs them.',
  'Reminder: we need this done before the board meeting.',
  'Talked to the manager, they will donate again next month.',
  'Halfway there. Will finish tomorrow.',
  'Added a few notes to the description.',
];
const DISCUSSION = [
  'Should we move this to the weekend so more people can come?',
  'I think we need at least three more volunteers for this one.',
  'Last year this went really well. Let us do the same setup.',
  'I can bring my kids to help if that is OK.',
  'The city said they can help with supplies this time.',
  'Who has the key to the storage room this week?',
  'Let us aim to wrap this up before the holidays.',
  'Thanks for organizing this!',
];

// ---------------------------------------------------------------------------
async function signInAs(m) {
  try {
    const cred = await signInWithEmailAndPassword(auth, m.email, TEST_PASSWORD);
    return cred.user.uid;
  } catch (e) {
    if (e.code !== 'auth/invalid-credential' && e.code !== 'auth/user-not-found') throw e;
    const cred = await createUserWithEmailAndPassword(auth, m.email, TEST_PASSWORD);
    return cred.user.uid;
  }
}

async function main() {
  // 1. Accounts and profiles.
  console.log('Creating 20 members…');
  for (const m of members) {
    m.uid = await signInAs(m);
    const ref = doc(db, 'members', m.uid);
    if (!(await getDoc(ref)).exists()) {
      await setDoc(ref, { name: m.name, email: m.email, phone: m.phone, createdAt: serverTimestamp() });
    }
  }

  const existing = await getDocs(query(collection(db, 'issues'), where('ownerId', '==', members[0].uid), limit(1)));
  if (!existing.empty) {
    console.log('Seed issues already exist. Nothing more to do.');
    process.exit(0);
  }

  // 2. Issues: each member starts three.
  console.log('Creating 60 issues…');
  const issues = [];
  for (let i = 0; i < members.length; i++) {
    const owner = members[i];
    await signInAs(owner);
    for (let k = 0; k < 3; k++) {
      const [category, title, description] = ISSUES[i * 3 + k];
      const roll = rand();
      const status = roll < 0.6 ? 'open' : roll < 0.85 ? 'in_progress' : 'resolved';
      const dueDate = rand() < 0.75 ? isoDay(Math.floor(rand() * 75) - 15) : null;
      const ref = await addDoc(collection(db, 'issues'), {
        title, description, status, dueDate, ownerId: owner.uid, createdAt: serverTimestamp(),
      });
      issues.push({ id: ref.id, category, title, owner, used: new Set() });
    }
  }

  // 3. Tasks. Member m holds 10 tasks: 2 on each of 5 different issues.
  //    The issue's owner creates each task and assigns it.
  const plan = new Map(issues.map((is) => [is.id, []]));
  members.forEach((m, mi) => {
    for (let j = 0; j < 5; j++) {
      const issue = issues[(mi * 3 + j * 13) % issues.length];
      plan.get(issue.id).push(m, m);
    }
  });
  // Unclaimed tasks so the "needs someone" views have content: one on every other issue,
  // and two on any issue that got no assigned tasks.
  issues.forEach((is, i) => {
    const extra = plan.get(is.id).length === 0 ? 2 : i % 2 === 0 ? 1 : 0;
    for (let k = 0; k < extra; k++) plan.get(is.id).push(null);
  });

  let taskCount = 0;
  const allTasks = [];
  console.log('Creating tasks…');
  for (const is of issues) {
    await signInAs(is.owner);
    for (const assignee of plan.get(is.id)) {
      const pool = TASKS[is.category];
      let tpl;
      do tpl = pick(pool); while (is.used.has(tpl[0]) && is.used.size < pool.length);
      is.used.add(tpl[0]);
      const roll = rand();
      const status = !assignee ? 'todo' : roll < 0.4 ? 'todo' : roll < 0.7 ? 'doing' : 'done';
      const dueDate = rand() < 0.8 ? isoDay(Math.floor(rand() * 60) - 12) : null;
      const ref = await addDoc(collection(db, 'tasks'), {
        issueId: is.id,
        title: tpl[0],
        description: tpl[1],
        status,
        assigneeId: assignee ? assignee.uid : null,
        dueDate,
        createdBy: is.owner.uid,
        createdAt: serverTimestamp(),
      });
      allTasks.push({ id: ref.id, issue: is, assignee });
      taskCount++;
    }
  }
  console.log(`  ${taskCount} tasks`);

  // 4. Comments on tasks and discussion on issues, grouped by author to limit sign-ins.
  console.log('Adding comments and discussion…');
  const byAuthor = new Map(members.map((m) => [m.uid, { m, task: [], issue: [] }]));
  for (const t of allTasks) {
    if (rand() < 0.35) {
      const author = t.assignee && rand() < 0.6 ? t.assignee : pick(members);
      byAuthor.get(author.uid).task.push(t.id);
    }
  }
  for (const is of issues) {
    const n = Math.floor(rand() * 3);
    for (let k = 0; k < n; k++) byAuthor.get(pick(members).uid).issue.push(is.id);
  }
  let comments = 0;
  for (const { m, task, issue } of byAuthor.values()) {
    if (!task.length && !issue.length) continue;
    await signInAs(m);
    for (const taskId of task) {
      await addDoc(collection(db, 'comments'), { taskId, authorId: m.uid, text: pick(COMMENTS), createdAt: serverTimestamp() });
      comments++;
    }
    for (const issueId of issue) {
      await addDoc(collection(db, 'issueComments'), { issueId, authorId: m.uid, text: pick(DISCUSSION), createdAt: serverTimestamp() });
      comments++;
    }
  }
  console.log(`  ${comments} comments`);

  // 5. Chat: two rooms and some messages in General.
  console.log('Adding chat…');
  const rooms = [
    [members[0], 'Food Bank Crew', 'Pantry shifts, pickups, and deliveries.'],
    [members[5], 'Weekend Cleanup Team', 'Planning cleanups and borrowing equipment.'],
  ];
  for (const [creator, name, description] of rooms) {
    await signInAs(creator);
    const ref = await addDoc(collection(db, 'chatRooms'), { name, description, createdBy: creator.uid, createdAt: serverTimestamp() });
    for (let k = 0; k < 4; k++) {
      const sender = pick(members);
      await signInAs(sender);
      await addDoc(collection(db, 'chatRooms', ref.id, 'messages'), { senderId: sender.uid, text: pick(COMMENTS), createdAt: serverTimestamp() });
    }
  }
  const general = [
    'Welcome to everyone who joined this month!',
    'Reminder: volunteer appreciation dinner is coming up.',
    'Does anyone know if the community center is open on Monday?',
    'Huge thanks to everyone who helped with the coat giveaway.',
    'We are low on canned protein at the pantry if anyone can donate.',
    'Snow is coming this weekend. Check the shoveling crew schedule.',
  ];
  for (const text of general) {
    const sender = pick(members);
    await signInAs(sender);
    await addDoc(collection(db, 'chatRooms', 'general', 'messages'), { senderId: sender.uid, text, createdAt: serverTimestamp() });
  }

  console.log(`Done: ${members.length} members, ${issues.length} issues, ${taskCount} tasks, ${comments} comments.`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
