// One pitch template per business category: what the athlete leads with, what the business
// gets, and how to follow up. Plain data plus {business}, {school}, {sport} and {first}
// placeholders, so copy can change without touching generate.js.
//
//   label        shown in the category list
//   angle        shown under the list: what this pitch leads with
//   subject      email subject
//   why          finishes "I'd like to ..."
//   offer        two category-specific benefits (reach is added in front)
//   deliverables three category-specific posts or visits
//   trade        what part of the price can be paid in
//   day4         the one new idea in the day-4 follow-up
//
// Keys are stored with saved pitches and drafts: add new ones freely, don't rename old ones.
export const TEMPLATES = {
  pizza: {
    label: 'Pizza',
    angle: 'a team-night special and post-game orders',
    subject: '{school} {sport} team night at {business}',
    why: 'make {business} the place our team and fans order from after games',
    offer: ['A post-game or team-night special, posted while people are deciding what to eat', 'Group orders: I share your order link with teammates, parents and friends before game days'],
    deliverables: ['A "rate my order" taste-test Reel filmed at your shop', 'One team-night post with your special, the date and how to order', 'A story with your order link on two game days'],
    trade: 'team pizza credit',
    day4: 'We could start small: one team-night special on our next home game day, and you see how many orders come in',
  },
  restaurant: {
    label: 'Restaurant / bar and grill',
    angle: 'game-day tables and visiting families',
    subject: 'Game-day tables at {business}: an idea from {school} {sport}',
    why: 'send families and fans to {business} before and after home games',
    offer: ['A game-day meal offer aimed at the parents and fans who come to town for home games', 'Real photos and video of your food, which you can reuse on your own pages'],
    deliverables: ['A "where we eat on game day" Reel filmed at one of your tables', 'One post featuring a dish you want to sell more of', 'A story before two home games with your hours and address'],
    trade: 'meal credit',
    day4: 'If you tell me your slowest night, I can build the first post around filling it',
  },
  coffee: {
    label: 'Coffee shop / smoothies',
    angle: 'a named drink students come in to try',
    subject: 'The {school} {sport} drink, only at {business}',
    why: 'get more students choosing {business} for study sessions and early mornings',
    offer: ['A featured drink with my name on it for the month, so every order is easy to count', 'Morning and study-hour posts, when students are deciding where to go'],
    deliverables: ['A "my order" Reel showing the featured drink being made', 'One study-session post from your shop', 'A morning story before practice in two different weeks'],
    trade: 'drink credit',
    day4: 'The easiest start is picking a drink you already sell and putting my name on it for the month',
  },
  gym: {
    label: 'Gym / fitness / training',
    angle: 'a filmed workout and a guest-pass offer',
    subject: 'Train like {school} {sport} at {business}',
    why: 'bring people into {business} who want to train the way a college athlete does',
    offer: ['A guest-pass offer in my name, so you can count who comes in and who joins', 'Workout video shot in your space with your equipment and your coaches'],
    deliverables: ['One full workout filmed at your gym, posted as a Reel', 'A "three lifts for {sport}" post with your location tagged', 'One open workout or Q&A at your gym, on a date that suits you'],
    trade: 'membership credit',
    day4: 'We could film one workout first, and you decide on the rest after you see it',
  },
  carwash: {
    label: 'Car wash / detailing',
    angle: 'a before-and-after video and a campus discount',
    subject: 'Before and after: {business} and {school} {sport}',
    why: 'turn the cars parked around campus into customers for {business}',
    offer: ['A before-and-after video, the kind of content people watch to the end', 'A student wash-day offer you can schedule for your slowest day'],
    deliverables: ['A before-and-after Reel of my own car at your wash', 'One post with your student offer, prices and hours', 'A story on a sunny weekend or after bad weather, when people think about a wash'],
    trade: 'wash or detail credit',
    day4: 'Pick your slowest weekday and I will build the student offer around it',
  },
  auto: {
    label: 'Auto repair / tires / dealership',
    angle: 'students and parents who need a shop they can trust',
    subject: 'The shop {school} students call first: {business}',
    why: 'make {business} the first name students and parents think of when a car needs work',
    offer: ['An introduction to students far from home who don\'t have a mechanic here yet', 'A student offer, such as a checkup before a break, that you can count'],
    deliverables: ['A "what to check before you drive home" Reel with one of your technicians', 'One post introducing your team and what you do best', 'A story before a school break, when students plan long drives'],
    trade: 'service credit',
    day4: 'A checkup offer before the next school break would be a simple first test',
  },
  salon: {
    label: 'Salon / barber / beauty',
    angle: 'a game-day look and bookings before big dates',
    subject: 'Game-day looks by {business}',
    why: 'fill chairs at {business} before games, photos and formals',
    offer: ['Your work shown on someone students already know', 'Posts timed to the dates people book for: team photos, formals and graduation'],
    deliverables: ['A start-to-finish appointment Reel with your stylist or barber tagged', 'One game-day look post with your booking link', 'A story when you have open slots to fill that week'],
    trade: 'cut or service credit',
    day4: 'Send me a week when you have open chairs and I will time the first post to it',
  },
  dentist: {
    label: 'Dentist / orthodontist',
    angle: 'local families and mouthguard season',
    subject: '{business} and {school} {sport}: healthy smiles this season',
    why: 'introduce {business} to local families who follow our team',
    offer: ['A friendly, familiar face for a visit many people put off', 'A new-patient message for families and for students who need a dentist near campus'],
    deliverables: ['A "day at the dentist" Reel at your office that shows how easy a visit is', 'One post on protecting your teeth in sports, with the facts checked by you', 'One family-friendly photo with your team, for your page and mine'],
    trade: 'care credit',
    day4: 'You approve every word before it goes up, so nothing is posted that your office would not say itself',
  },
  health: {
    label: 'Chiropractor / physical therapy',
    angle: 'in-season recovery, in your own words',
    subject: 'Staying healthy in season with {business}',
    why: 'show active people in town what {business} does',
    offer: ['An audience that already cares about training and recovery', 'Content that explains your services in plain language, approved by you before it is posted'],
    deliverables: ['A "how I look after my body in season" Reel at your office', 'One post where your staff answers a common question', 'One visit with a youth or school team, if you want to meet local families'],
    trade: 'visit credit',
    day4: 'You approve every word before it goes up, and I will only talk about what I have done myself',
  },
  retail: {
    label: 'Sporting goods / clothing / boutique',
    angle: 'products shown in use, with a code to count sales',
    subject: '{business} gear, worn by {school} {sport}',
    why: 'show off what {business} sells to students and fans who shop nearby',
    offer: ['Your products shown in real use, not on a hanger', 'Video and photos you can reuse on your website and in the store'],
    deliverables: ['A try-on or gear-check Reel with two of your products', 'One "what is in my bag" post that names your store', 'A story when new stock or a sale lands'],
    trade: 'store credit',
    day4: 'Choose two products you want to move and I will build the first post around them',
  },
  insurance: {
    label: 'Insurance / real estate / bank',
    angle: 'being the local name families trust',
    subject: '{business}: backing {school} {sport} this season',
    why: 'put {business} in front of the families, alumni and local fans who follow our season',
    offer: ['Community goodwill: a local business backing a local athlete, in public', 'Steady name recognition with parents and alumni, who make the decisions you care about'],
    deliverables: ['A "why I work with a local business" post introducing you and your office', 'One community event or office visit, with photos you can use', 'A thank-you post at the end of the month that tags your team'],
    trade: 'community event budget',
    day4: 'I know your posts may need a compliance check, so I will send you all the wording first and wait for your OK',
  },
  housing: {
    label: 'Student housing / hotel',
    angle: 'tours for students, rooms for visiting families',
    subject: 'Filling rooms at {business} with help from {school} {sport}',
    why: 'point students and visiting families to {business}',
    offer: ['A tour from someone students can picture as a neighbor', 'A message to families who travel in for games and need a place to stay or live'],
    deliverables: ['A walk-through Reel of your best room or unit', 'One post with what is nearby and how far it is from campus', 'A story when leases open, or before a home weekend, with your booking link'],
    trade: 'stay or rent credit',
    day4: 'Tell me which dates or units you most need to fill and I will start there',
  },
  service: {
    label: 'Home services / landscaping / cleaning',
    angle: 'proof of good work for local homeowners',
    subject: 'Local work, local athlete: {business} and {school} {sport}',
    why: 'show homeowners around here the work {business} does',
    offer: ['Your finished work shown by someone local, which beats a stock photo', 'Reach into the families and alumni who own homes near campus'],
    deliverables: ['A "day on the job" Reel where I work alongside your crew', 'One before-and-after post of a finished job', 'A story with your quote link at the start of your busy season'],
    trade: 'service credit',
    day4: 'I could join your crew for a morning, film it, and you keep the footage either way',
  },
  other: {
    label: 'Other local business',
    angle: 'your best seller, shown to campus and local fans',
    subject: '{school} {sport} x {business}: a one-month local partnership',
    why: 'introduce {business} to the campus community and local fans',
    offer: ['Content made by a real local athlete, which you can reuse on your own pages', 'A message built around the one thing you most want to sell this month'],
    deliverables: ['A Reel filmed at your business showing what you do best', 'One custom post built around your best-selling product', 'Two stories across the month, one of them on a game day'],
    trade: 'purchase credit',
    day4: 'Tell me the one thing you most want to sell this month and I will rewrite the plan around it',
  },
}

// One pass, so braces typed by the athlete are never treated as placeholders.
export const fill = (text, values) => text.replace(/\{(\w+)\}/g, (all, key) => values[key] ?? all)
