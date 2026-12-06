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

export const OWNER_NAV = [
  { name: "dashboard", label: "Home", icon: "home" },
  { name: "visitors", label: "Gate", icon: "gate" },
  { name: "payment", label: "Pay", icon: "payment" },
  { name: "due", label: "Dues", icon: "due" },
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

export const ADMIN_NAV = [
  { name: "dashboard", label: "Overview", icon: "dashboard" },
  { name: "members", label: "Residents", icon: "members" },
  { name: "addMember", label: "New", icon: "addMember" },
  { name: "pending", label: "Overdue", icon: "due" },
  { name: "history", label: "Payments", icon: "history" },
  { name: "excel", label: "Reports", icon: "export" },
  { name: "notices", label: "Notices", icon: "notices" },
  { name: "gateRegister", label: "Gate", icon: "gate" },
];
