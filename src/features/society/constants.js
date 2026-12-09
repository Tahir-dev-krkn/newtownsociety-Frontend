export const API_BASE = process.env.NEXT_PUBLIC_API_URL || "";
export const RAZORPAY_KEY = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || "";

export const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export const YEARS = Array.from(
  { length: new Date().getFullYear() - 1999 },
  (_, index) => 2000 + index,
);

/**
 * One tab per thing the app does, and nothing twice.
 *
 * It used to be Home, Gate, Pay, Dues, Account — two tabs for money, and the
 * noticeboard with no tab of its own, reachable only through a card on the home
 * screen. Pay and Dues are now one place ("Money": what you owe, paying it, and
 * every receipt), which frees the slot the notices always deserved.
 */
export const OWNER_NAV = [
  { name: "dashboard", label: "Home", icon: "home" },
  { name: "visitors", label: "Gate", icon: "gate" },
  { name: "money", label: "Money", icon: "payment" },
  { name: "notices", label: "Notices", icon: "notices" },
  { name: "profile", label: "Account", icon: "profile" },
];

/**
 * A guard signs in on the same app and sees only the gate. No money, no residents'
 * dues, no register of who owes what — a gate phone is passed between shifts.
 */
export const GUARD_NAV = [
  { name: "gateBoard", label: "Gate", icon: "gate" },
  { name: "gateArrive", label: "Log", icon: "addMember" },
  { name: "profile", label: "Account", icon: "profile" },
];

export const VISITOR_PURPOSES = [
  { value: "GUEST", label: "Guest" },
  { value: "DELIVERY", label: "Delivery" },
  { value: "CAB", label: "Cab or auto" },
  { value: "SERVICE", label: "Plumber, electrician, repairs" },
  { value: "DOMESTIC_HELP", label: "Domestic help" },
  { value: "OTHER", label: "Something else" },
];

/**
 * Five, matching the residents' five.
 *
 * It was eight, which overflowed the phone's bottom bar into a strip nobody
 * knew to scroll — "Gate" sat off the right edge, invisible. Three of those
 * eight were all money (Overdue, Payments, Reports) and two were one job
 * (Residents, New). Folded accordingly; nothing was removed from the app.
 */
export const ADMIN_NAV = [
  { name: "dashboard", label: "Overview", icon: "dashboard" },
  { name: "members", label: "Residents", icon: "members" },
  { name: "money", label: "Money", icon: "payment" },
  { name: "notices", label: "Notices", icon: "notices" },
  { name: "gateRegister", label: "Gate", icon: "gate" },
  /* Last, so the nav pill gives it the right-hand button the way the resident
     and guard navs do. It used to be reachable only from a header icon. */
  { name: "account", label: "Account", icon: "profile" },
];
