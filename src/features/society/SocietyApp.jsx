"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import MarkParticles from "./MarkParticles";
import { Bar } from "react-chartjs-2";
import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from "chart.js";
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  CalendarDays,
  CheckCircle2,
  Clock,
  CreditCard,
  Delete,
  DoorOpen,
  Download,
  Edit3,
  FileSpreadsheet,
  Gauge,
  Grid2x2,
  History,
  Home,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Megaphone,
  MessageCircle,
  Phone,
  Pin,
  Plus,
  ReceiptText,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  User,
  UserPlus,
  Users,
  WalletCards,
  X,
} from "lucide-react";
import {
  apiRequest,
  downloadFile,
  isColdStartError,
  wakeServer,
  COLD_START_TIMEOUT_MS,
} from "./api";
import {
  ADMIN_NAV,
  GUARD_NAV,
  MONTHS,
  OWNER_NAV,
  RAZORPAY_KEY,
  VISITOR_PURPOSES,
  YEARS,
} from "./constants";
import { disablePush, enablePush, pushPermission, pushSubscribed, pushSupported } from "./push";

ChartJS.register(BarElement, CategoryScale, LinearScale, Tooltip, Legend);

const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      // Chart.js paints to a canvas, so it cannot read the CSS tokens — every
      // colour here has to be restated when the theme changes.
      labels: { color: "#c9b8a2", boxWidth: 12, font: { size: 12 } },
    },
  },
  scales: {
    x: {
      ticks: { color: "#a3907a" },
      grid: { display: false },
    },
    y: {
      ticks: { color: "#a3907a" },
      grid: { color: "rgba(246, 235, 218, 0.08)" },
    },
  },
};

/* The sheet is white, so a chart inside it needs dark ink — chartOptions is
   written for the dark canvas and cannot be reused there. */
const chartOptionsLight = {
  ...chartOptions,
  plugins: { legend: { labels: { color: "#5f574e", boxWidth: 12, font: { size: 12 } } } },
  scales: {
    x: { ticks: { color: "#857c72" }, grid: { display: false } },
    y: { ticks: { color: "#857c72" }, grid: { color: "rgba(21, 19, 15, 0.08)" } },
  },
};

const iconMap = {
  addMember: UserPlus,
  dashboard: Gauge,
  due: AlertCircle,
  export: FileSpreadsheet,
  gate: DoorOpen,
  history: History,
  home: Home,
  members: Users,
  notices: Megaphone,
  payment: CreditCard,
  profile: User,
};

const ADMIN_TITLES = {
  dashboard: "Overview",
  members: "Residents",
  addMember: "New resident",
  editMember: "Edit resident",
  addDue: "Add maintenance charge",
  pending: "Overdue",
  history: "Payments",
  excel: "Reports",
  complaints: "Requests",
  notices: "Notices",
  account: "Account",
  gateRegister: "Gate",
  gateGuards: "Gate staff",
  money: "Money",
};

const OWNER_TITLES = {
  dashboard: "Home",
  payment: "Current dues",
  due: "Outstanding",
  history: "Receipts",
  money: "Money",
  profile: "Account",
  editProfile: "Edit account",
  support: "Support",
  notices: "Notices",
  visitors: "My gate",
};

const GUARD_TITLES = {
  gateBoard: "The gate",
  gateArrive: "Log an arrival",
  profile: "Account",
};

/**
 * A screen about one thing should say what that thing is. The generic
 * "maintenance, payments, receipts" line under a heading that already reads
 * "My gate" is noise, and on a phone it wraps to two lines of it.
 */
function Icon({ name, size = 18 }) {
  const IconComponent = iconMap[name] || ShieldCheck;

  return <IconComponent aria-hidden="true" size={size} strokeWidth={2.2} />;
}

function money(value) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(value || 0));
}

function monthIndex(month) {
  return MONTHS.indexOf(month);
}

function paymentTotal(payments = [], status) {
  return payments
    .filter((payment) =>
      status === "paid" ? payment.status === "paid" : payment.status !== "paid",
    )
    .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
}

// "2 days ago" reads better than a date on a noticeboard.
function timeAgo(value) {
  const then = new Date(value).getTime();

  if (!Number.isFinite(then)) return "";

  const days = Math.floor((Date.now() - then) / 86400000);

  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 14) return "Last week";

  return new Date(value).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
  });
}

function paymentLabel(payment) {
  const description = String(payment?.description || "").trim();
  const period = `${payment?.month || "Charge"} ${payment?.year || ""}`.trim();

  return description || period;
}

function paymentMethodLabel(payment) {
  if (payment?.status !== "paid") return "";
  if (payment?.paymentMethod === "cash") return "Cash";
  if (payment?.paymentMethod === "online") return "Online";

  return "Collected";
}

function Toast({ toast }) {
  if (!toast.message) return null;

  return (
    <div className={`toast toast-${toast.type}`} role="status">
      {toast.type === "error" ? (
        <AlertCircle aria-hidden="true" size={18} strokeWidth={2.3} />
      ) : (
        <CheckCircle2 aria-hidden="true" size={18} strokeWidth={2.3} />
      )}
      {toast.message}
    </div>
  );
}

function Brand() {
  return (
    <div className="brand">
      <div className="brand-mark">
        <Image alt="" aria-hidden="true" src="/logo.png" width={48} height={48} priority />
      </div>
      <div>
        <p className="brand-name">New Town Society</p>
        <p className="brand-subtitle">Maintenance portal</p>
      </div>
    </div>
  );
}

/**
 * The bottom navigation: three buttons on a translucent pill.
 *
 * Home sits in the middle in a filled circle, the account to its right, and a
 * menu to its left that opens everything else above it. Five labelled items in
 * a full-width bar was a website's footer; this is what the phone apps Tahir
 * was looking at actually do.
 *
 * The menu closes on Escape, on a tap outside, and on choosing something — a
 * menu that stays open after you have used it is a menu you have to dismiss.
 */
function PillNav({ navItems, page, setPage }) {
  /* Which screen the menu was opened on, rather than a plain boolean. A screen
     change then closes it by itself — the menu has done its job — without an
     effect reaching in to set state after the render that changed the page. */
  const [openedOn, setOpenedOn] = useState(null);
  const open = openedOn !== null && openedOn === page;
  const setOpen = (value) => setOpenedOn(value ? page : null);

  const home = navItems[0];
  const last = navItems[navItems.length - 1];
  const account = last && last.name !== home.name && ["profile", "account"].includes(last.name) ? last : null;
  const middle = navItems.filter((item) => item !== home && item !== account);

  useEffect(() => {
    if (!open) return undefined;
    /* setOpenedOn, not the setOpen wrapper: a state setter is stable, so the
       effect does not need to be torn down and rebuilt on every render. */
    const onKey = (event) => {
      if (event.key === "Escape") setOpenedOn(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const go = (name) => {
    setOpen(false);
    setPage(name);
  };

  const menuHolds = middle.some((item) => item.name === page);

  return (
    <>
      {open && <div className="pill-scrim" onClick={() => setOpen(false)} role="presentation" />}

      <nav className="pill-nav" aria-label="Primary">
        {open && (
          <div className="pill-menu" role="menu">
            {middle.map((item) => (
              <button
                className={`pill-menu-item${page === item.name ? " is-active" : ""}`}
                key={item.name}
                onClick={() => go(item.name)}
                role="menuitem"
                type="button"
              >
                <span className="pill-menu-icon">
                  <Icon name={item.icon} size={17} />
                </span>
                {item.label}
              </button>
            ))}
          </div>
        )}

        <div className="pill">
          {middle.length > 0 && (
            <button
              className={`pill-button${open || menuHolds ? " is-lit" : ""}`}
              onClick={() => setOpen((v) => !v)}
              type="button"
              aria-label="More"
              aria-expanded={open}
              aria-haspopup="menu"
            >
              {open ? <X aria-hidden="true" size={20} strokeWidth={2.4} /> : <Grid2x2 aria-hidden="true" size={20} strokeWidth={2.4} />}
            </button>
          )}

          <button
            className={`pill-home${page === home.name ? " is-active" : ""}`}
            onClick={() => go(home.name)}
            type="button"
            aria-label={home.label}
          >
            <Icon name={home.icon} size={21} />
          </button>

          {account && (
            <button
              className={`pill-button${page === account.name ? " is-lit" : ""}`}
              onClick={() => go(account.name)}
              type="button"
              aria-label={account.label}
            >
              <Icon name={account.icon} size={20} />
            </button>
          )}
        </div>
      </nav>
    </>
  );
}

function AppShell({
  title,
  page,
  setPage,
  navItems,
  onLogout,
  headerActions,
  bare = false,
  children,
}) {
  return (
    <main className="app-shell">
      <aside className="app-nav" aria-label="Primary">
        <Brand />

        <div className="nav-list">
          {navItems.map((item) => (
            <button
              className={`nav-button ${page === item.name ? "active" : ""}`}
              key={item.name}
              onClick={() => setPage(item.name)}
              type="button"
            >
              <span className="nav-icon">
                <Icon name={item.icon} />
              </span>
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        <button className="nav-button danger" onClick={onLogout} type="button">
          <span className="nav-icon">
            <LogOut aria-hidden="true" size={18} strokeWidth={2.2} />
          </span>
          <span>Logout</span>
        </button>
      </aside>

      <section className="app-main">
        {/* An app bar, not a page masthead. The old header stacked the app's
            own name, a display-size title and a sentence explaining the screen
            on top of every screen — which is how a brochure introduces itself,
            not how an app you use every day behaves. The name is in the nav
            already, and a screen called "My gate" does not need telling you it
            is about your gate. */}
        {!bare && (
          <header className="screen-header">
            <h1>{title}</h1>
            {headerActions && <div className="header-actions">{headerActions}</div>}
          </header>
        )}

        {children}
      </section>

      <PillNav navItems={navItems} page={page} setPage={setPage} />
    </main>
  );
}

function StatCard({ label, value, tone = "neutral", action, caption }) {
  const Element = action ? "button" : "div";
  const actionProps = action ? { onClick: action, type: "button" } : {};

  return (
    <Element className={`stat-card tone-${tone}`} {...actionProps}>
      <span>{label}</span>
      <strong>{value}</strong>
      {caption && <small>{caption}</small>}
    </Element>
  );
}

/**
 * One screen, a few views. Used where several tabs were really one subject —
 * money, chiefly — so the bottom bar can stay at five.
 */
function SegmentedTabs({ tabs, value, onChange }) {
  return (
    <div className="segmented" role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          className={`segmented-option${value === tab.value ? " is-active" : ""}`}
          onClick={() => onChange(tab.value)}
          role="tab"
          aria-selected={value === tab.value}
          type="button"
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

function EmptyState({ title, text }) {
  return (
    <div className="empty-state">
      <strong>{title}</strong>
      {text && <p>{text}</p>}
    </div>
  );
}

function TextField({ label, value, onChange, type = "text", placeholder }) {
  const isSearch = label.toLowerCase() === "search";

  return (
    <label className={`field ${isSearch ? "search-field" : ""}`}>
      <span>{label}</span>
      {isSearch && <Search aria-hidden="true" size={17} strokeWidth={2.3} />}
      <input
        placeholder={placeholder || label}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function SelectField({ label, value, onChange, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {children}
      </select>
    </label>
  );
}

function TextareaField({ label, value, onChange, placeholder }) {
  return (
    <label className="field">
      <span>{label}</span>
      <textarea
        placeholder={placeholder || label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function BackButton({ onClick, label = "Back" }) {
  return (
    <button className="ghost-button" onClick={onClick} type="button">
      <ArrowLeft aria-hidden="true" size={17} strokeWidth={2.3} />
      {label}
    </button>
  );
}

function LoadingScreen() {
  return (
    <main className="auth-screen">
      <section className="auth-card compact">
        <Brand />
        <div className="loading-line" />
        <p className="muted">Preparing your account...</p>
      </section>
    </main>
  );
}

/**
 * The first thing anybody sees.
 *
 * What it used to do wrong: it said "New Town Society" twice inside 200px, led with a
 * list of features instead of a reason to care, and gave a Privacy link a button the
 * same size as Sign in — a legal link competing with the only action on the page.
 *
 * Now: the mark and the name once, a short promise, one button. The legal links are
 * where legal links belong.
 */
function OpeningScreen({ onStart }) {
  return (
    <main className="landing-screen">
      <section className="landing-hero">
        {/* The mark gathers itself out of particles on the way in, then settles
            into the clean shape and stops. */}
        <div className="landing-mark">
          <MarkParticles size={168} />
        </div>

        <div className="landing-copy">
          <h1>Welcome</h1>
          <p className="landing-sub">Your society, handled.</p>
        </div>

        <button className="primary-button landing-cta" onClick={onStart} type="button">
          Sign in
        </button>

        <p className="landing-terms">
          By continuing you agree to our <a href="/terms">Terms</a> and{" "}
          <a href="/privacy-policy">Privacy Policy</a>.
        </p>

        <p className="landing-operator">New Town Society · Rampurhat</p>
      </section>

      <footer className="landing-footer">
        <nav aria-label="Policies">
          <a href="/privacy-policy">Privacy</a>
          <a href="/terms">Terms</a>
          <a href="/refund-policy">Refunds</a>
          <a href="/contact">Contact</a>
        </nav>
        <p>Operated by MT Developers, promoter of New Town Society.</p>
      </footer>
    </main>
  );
}

/**
 * A field as a pill with its icon inside it, the way the reference builds a
 * login. The label is the placeholder — a form of four fields does not need
 * four headings above four boxes repeating them.
 */
function GlassField({ icon: Glyph, type = "text", value, onChange, placeholder, trailing, autoComplete }) {
  return (
    <label className="glass-field">
      <span className="glass-icon" aria-hidden="true">
        <Glyph size={17} strokeWidth={2.2} />
      </span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        autoComplete={autoComplete}
      />
      {trailing}
    </label>
  );
}

/**
 * The companion card: the split panel from the reference, with a date set in
 * two weights and a soft orange sun bleeding across the seam.
 *
 * It carries nothing personal, because nobody has signed in yet — today's date
 * and who operates the place, which is all a door plate says.
 */
function DateCard() {
  const now = new Date();
  const weekday = now.toLocaleDateString("en-GB", { weekday: "short" });
  const day = now.getDate();
  const ordinal =
    day % 10 === 1 && day !== 11
      ? "st"
      : day % 10 === 2 && day !== 12
        ? "nd"
        : day % 10 === 3 && day !== 13
          ? "rd"
          : "th";

  return (
    <aside className="date-card" aria-label="Today">
      <div className="date-left">
        <span className="date-glow" aria-hidden="true" />
        <p className="date-weekday">{weekday}</p>
        <p className="date-day">
          {day}
          <span>{ordinal}</span>
        </p>

        <div className="date-where">
          <p>{now.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</p>
          <p>New Town Society</p>
          <p>Rampurhat</p>
        </div>

        <div className="date-mark">
          <svg viewBox="0 0 64 64" width="26" height="26" aria-hidden="true">
            <path
              fill="currentColor"
              fillRule="evenodd"
              d="M18 50 V28 a14 14 0 0 1 28 0 V50 Z M25 50 V36 a7 7 0 0 1 14 0 V50 Z"
            />
            <circle cx="35.4" cy="42.5" r="2.1" fill="currentColor" />
          </svg>
          <span>NTS</span>
        </div>
      </div>

      <div className="date-right">
        <p className="date-kicker">
          Maintenance
          <br />
          and the gate
        </p>
        <span className="date-sun" aria-hidden="true" />
      </div>
    </aside>
  );
}

function AuthScreen({
  authMode,
  setAuthMode,
  setPage,
  flat,
  setFlat,
  password,
  setPassword,
  resetEmail,
  setResetEmail,
  newPassword,
  setNewPassword,
  verifyEmailOtp,
  setVerifyEmailOtp,
  verifyEmail,
  verificationEmail,
  login,
  sendResetLink,
  resetPasswordFromLink,
  busy,
}) {
  const authTitle = {
    login: "Sign in",
    forgot: "Reset password",
    resetSent: "Check your email",
    resetLink: "Set new password",
    emailVerify: "Verify email",
  }[authMode] || "Sign in";

  return (
    <main className="auth-screen">
      <div className="auth-stage">
        <section className="auth-card">
        <header className="glass-top">
          <span className="glass-brand">New Town Society</span>
          <button className="glass-back" onClick={() => setPage("landing")} type="button">
            Back
          </button>
        </header>

        <h2>{authTitle}</h2>

        {authMode === "login" && (
          <>
            {/* Everyone signs in here — a resident with a flat number, a guard
                with the ID the office issued, the office with its own. Saying
                "Flat number" asked two of the three for something they do not
                have. */}
            <GlassField
              icon={Home}
              value={flat}
              onChange={setFlat}
              placeholder="Flat number or staff ID"
              autoComplete="username"
            />
            <GlassField
              icon={Lock}
              type="password"
              value={password}
              onChange={setPassword}
              placeholder="Password"
              autoComplete="current-password"
              trailing={
                <button
                  className="glass-inline"
                  onClick={() => setAuthMode("forgot")}
                  type="button"
                >
                  I forgot
                </button>
              }
            />

            <div className="glass-foot">
              {/* The default-password rule is owner-only on the server
                  (role === "owner" ? compare : false), so it is stated as a
                  resident's case rather than everybody's. */}
              <p className="glass-legal">
                Residents sign in with their flat number, gate staff with the ID the
                office gave them. A resident who has never set a password uses their
                flat number, and will be asked to change it.
              </p>
              <button
                className="glass-go"
                disabled={busy}
                onClick={login}
                type="button"
                aria-label="Sign in"
              >
                <ArrowLeft aria-hidden="true" size={20} strokeWidth={2.6} />
              </button>
            </div>

            <p className="glass-note">Operated by MT Developers</p>
          </>
        )}

        {authMode === "emailVerify" && (
          <>
            <div className="verification-note">
              <Mail aria-hidden="true" size={20} strokeWidth={2.3} />
              <div>
                <strong>Email verification required</strong>
                <p>
                  Enter the OTP sent to {verificationEmail || "your registered email"}.
                </p>
              </div>
            </div>

            <TextField
              label="Email OTP"
              value={verifyEmailOtp}
              onChange={setVerifyEmailOtp}
              placeholder="6 digit OTP"
            />

            <button
              className="primary-button"
              disabled={busy}
              onClick={verifyEmail}
              type="button"
            >
              <ShieldCheck aria-hidden="true" size={18} strokeWidth={2.3} />
              Verify and sign in
            </button>

            <button className="secondary-button" disabled={busy} onClick={login} type="button">
              <Send aria-hidden="true" size={18} strokeWidth={2.3} />
              Resend OTP
            </button>
          </>
        )}

        {authMode === "forgot" && (
          <>
            <TextField label="Registered email" value={resetEmail} onChange={setResetEmail} />
            <button
              className="primary-button"
              disabled={busy}
              onClick={sendResetLink}
              type="button"
            >
              <Mail aria-hidden="true" size={18} strokeWidth={2.3} />
              Send reset link
            </button>
            <button
              className="secondary-button"
              onClick={() => setAuthMode("login")}
              type="button"
            >
              Back to sign in
            </button>
          </>
        )}

        {authMode === "resetSent" && (
          <>
            <div className="verification-note">
              <Mail aria-hidden="true" size={20} strokeWidth={2.3} />
              <div>
                <strong>Reset link sent</strong>
                <p>Open the password reset link sent to {resetEmail}.</p>
              </div>
            </div>
            <button
              className="secondary-button"
              disabled={busy}
              onClick={sendResetLink}
              type="button"
            >
              <Send aria-hidden="true" size={18} strokeWidth={2.3} />
              Send again
            </button>
            <button
              className="secondary-button"
              onClick={() => setAuthMode("login")}
              type="button"
            >
              Back to sign in
            </button>
          </>
        )}

        {authMode === "resetLink" && (
          <>
            <div className="verification-note">
              <ShieldCheck aria-hidden="true" size={20} strokeWidth={2.3} />
              <div>
                <strong>Secure reset link opened</strong>
                <p>Set a new password for {resetEmail || "your account"}.</p>
              </div>
            </div>
            <TextField
              label="New password"
              type="password"
              value={newPassword}
              onChange={setNewPassword}
            />
            <button
              className="primary-button"
              disabled={busy}
              onClick={resetPasswordFromLink}
              type="button"
            >
              <ShieldCheck aria-hidden="true" size={18} strokeWidth={2.3} />
              Reset password
            </button>
            <button
              className="secondary-button"
              onClick={() => setAuthMode("login")}
              type="button"
            >
              Back to sign in
            </button>
          </>
        )}

        <div className="policy-links">
          <a href="/privacy-policy">Privacy</a>
          <a href="/terms">Terms</a>
          <a href="/refund-policy">Refunds</a>
          <a href="/contact">Contact</a>
        </div>
        </section>

        <DateCard />
      </div>
    </main>
  );
}

function AdminDashboard({ members, setPage, openComplaints, refreshing }) {
  const owners = members.filter((member) => member.role === "owner");
  const allPayments = owners.flatMap((member) => member.payments || []);
  const totalPaid = paymentTotal(allPayments, "paid");
  const totalPending = paymentTotal(allPayments, "pending");
  const pendingMembers = owners.filter((member) => member.pendingAmount > 0).length;

  const monthlyPaid = new Array(12).fill(0);
  const monthlyPending = new Array(12).fill(0);

  allPayments.forEach((payment) => {
    const index = monthIndex(payment.month);
    if (index < 0) return;

    if (payment.status === "paid") {
      monthlyPaid[index] += Number(payment.amount || 0);
    } else {
      monthlyPending[index] += Number(payment.amount || 0);
    }
  });

  return (
    <Screen
      label="Outstanding"
      value={money(totalPending)}
      caption={
        pendingMembers
          ? `${pendingMembers} flat${pendingMembers === 1 ? "" : "s"} behind, of ${owners.length}`
          : `All ${owners.length} flats are settled`
      }
      actions={
        <>
          <button className="wallet-pill is-primary" onClick={() => setPage("members")} type="button">
            <Users aria-hidden="true" size={16} strokeWidth={2.4} />
            Residents
          </button>
          <button className="wallet-pill" onClick={openComplaints} type="button">
            <Bell aria-hidden="true" size={16} strokeWidth={2.4} />
            Requests
          </button>
        </>
      }
      sheetTitle="This year"
      sheetAction={
        refreshing ? <span className="status-pill">Refreshing</span> : null
      }
    >
      <ul className="wallet-rows">
        <Row icon="payment" tone="paid" name="Collected" detail="Paid in full" right={money(totalPaid)} rightTone="paid" />
        <Row icon="due" tone="due" name="Outstanding" detail="Still owed" right={money(totalPending)} rightTone="due" />
        <Row icon="members" name="Flats on the list" detail="Residents" right={owners.length} />
        <Row
          icon="due"
          tone={pendingMembers ? "due" : undefined}
          name="Overdue flats"
          detail={pendingMembers ? "Need chasing" : "None"}
          right={pendingMembers}
          rightTone={pendingMembers ? "due" : undefined}
        />
      </ul>

      <div className="chart-wrap">
        <h3 className="profile-section">Month by month</h3>
        <Bar
          data={{
            labels: MONTHS.map((month) => month.slice(0, 3)),
            datasets: [
              { label: "Paid", data: monthlyPaid, backgroundColor: "#2f9e63", borderRadius: 8 },
              { label: "Outstanding", data: monthlyPending, backgroundColor: "#e0565b", borderRadius: 8 },
            ],
          }}
          options={chartOptionsLight}
        />
      </div>
    </Screen>
  );
}

function DueActionButtons({ payment, recordCashPayment, deleteDue }) {
  return (
    <div className="due-actions">
      <button className="secondary-button slim" onClick={() => recordCashPayment(payment)} type="button">
        <CheckCircle2 aria-hidden="true" size={16} strokeWidth={2.3} />
        Cash
      </button>
      <button className="danger-button slim" onClick={() => deleteDue(payment)} type="button">
        <Trash2 aria-hidden="true" size={16} strokeWidth={2.3} />
        Delete
      </button>
    </div>
  );
}

function PendingDueList({ payments = [], recordCashPayment, deleteDue }) {
  const dues = payments.filter((payment) => payment.status !== "paid");

  if (dues.length === 0) return null;

  return (
    <div className="due-list">
      {dues.map((payment, index) => (
        <div className="due-item" key={payment._id || index}>
          <div>
            <strong>{paymentLabel(payment)}</strong>
            <span>{money(payment.amount)}</span>
          </div>
          <DueActionButtons payment={payment} recordCashPayment={recordCashPayment} deleteDue={deleteDue} />
        </div>
      ))}
    </div>
  );
}

function MembersScreen({
  members,
  search,
  setSearch,
  filter,
  setFilter,
  sortType,
  setSortType,
  setPage,
  openDue,
  openEdit,
  deleteMember,
  sendReminder,
  recordCashPayment,
  deleteDue,
}) {
  const filteredMembers = members
    .filter((member) => member.role === "owner")
    .filter((member) => {
      if (search) {
        const query = search.toLowerCase();
        const matches =
          member.name?.toLowerCase().includes(query) ||
          member.flatNumber?.toLowerCase().includes(query);
        if (!matches) return false;
      }

      if (filter === "pending" && Number(member.pendingAmount || 0) <= 0) return false;
      if (filter === "paid" && Number(member.pendingAmount || 0) > 0) return false;

      return true;
    })
    .sort((a, b) => {
      if (sortType === "high") return Number(b.pendingAmount || 0) - Number(a.pendingAmount || 0);
      if (sortType === "low") return Number(a.pendingAmount || 0) - Number(b.pendingAmount || 0);
      return 0;
    });

  const owners = members.filter((member) => member.role === "owner");
  const behind = owners.filter((member) => Number(member.pendingAmount || 0) > 0).length;

  return (
    <Screen
      label="Flats on the list"
      value={owners.length}
      caption={behind ? `${behind} behind on maintenance` : "All settled"}
      actions={
        <button className="wallet-pill is-primary" onClick={() => setPage("addMember")} type="button">
          <Plus aria-hidden="true" size={16} strokeWidth={2.4} />
          New resident
        </button>
      }
      sheetTitle={
        filteredMembers.length === owners.length
          ? "Everyone"
          : `${filteredMembers.length} of ${owners.length}`
      }
    >
      <div className="toolbar">
        <TextField label="Search" value={search} onChange={setSearch} placeholder="Name or flat" />
        <SelectField label="Status" value={filter} onChange={setFilter}>
          <option value="all">All</option>
          <option value="pending">Outstanding</option>
          <option value="paid">Settled</option>
        </SelectField>
        <SelectField label="Sort" value={sortType} onChange={setSortType}>
          <option value="none">Default</option>
          <option value="high">High to low</option>
          <option value="low">Low to high</option>
        </SelectField>
      </div>

      <section className="list-grid">
        {filteredMembers.map((member) => (
          <article className="member-card" key={member._id}>
            <div>
              <p className="card-kicker">Flat {member.flatNumber}</p>
              <h2>{member.name}</h2>
              <p>{member.phone || "No phone"}</p>
              <p>{member.email || "No email"}</p>
            </div>

            <div className="member-meta">
              <span className={member.pendingAmount > 0 ? "status-pill danger" : "status-pill success"}>
                {member.pendingAmount > 0 ? `${money(member.pendingAmount)} outstanding` : "Settled"}
              </span>
              <span>{Number(member.area || 0)} sq ft</span>
            </div>

            <PendingDueList
              payments={member.payments}
              recordCashPayment={recordCashPayment}
              deleteDue={deleteDue}
            />

            <div className="button-row">
              <button className="secondary-button" onClick={() => openDue(member)} type="button">
                <ReceiptText aria-hidden="true" size={17} strokeWidth={2.3} />
                Add charge
              </button>
              <button className="secondary-button" onClick={() => openEdit(member)} type="button">
                <Edit3 aria-hidden="true" size={17} strokeWidth={2.3} />
                Edit
              </button>
              <button className="secondary-button" onClick={() => sendReminder(member._id)} type="button">
                <Send aria-hidden="true" size={17} strokeWidth={2.3} />
                Reminder
              </button>
              <button className="danger-button" onClick={() => deleteMember(member._id)} type="button">
                <Trash2 aria-hidden="true" size={17} strokeWidth={2.3} />
                Delete
              </button>
            </div>
          </article>
        ))}
      </section>

      {filteredMembers.length === 0 && <EmptyState title="No residents found" />}
    </Screen>
  );
}

function MemberForm({ title, values, setValues, onSubmit, onBack, submitLabel }) {
  const update = (field, value) => setValues((current) => ({ ...current, [field]: value }));

  return (
    <section className="form-panel">
      <BackButton onClick={onBack} />
      <h2>{title}</h2>
      <TextField label="Resident name" value={values.name || ""} onChange={(value) => update("name", value)} />
      <TextField
        label="Flat number"
        value={values.flatNumber || ""}
        onChange={(value) => update("flatNumber", value)}
      />
      <TextField label="Area (sq ft)" value={values.area || ""} onChange={(value) => update("area", value)} />
      <TextField label="Phone number" value={values.phone || ""} onChange={(value) => update("phone", value)} />
      <TextField label="Email address" value={values.email || ""} onChange={(value) => update("email", value)} />
      <button className="primary-button" onClick={onSubmit} type="button">
        <CheckCircle2 aria-hidden="true" size={18} strokeWidth={2.3} />
        {submitLabel}
      </button>
    </section>
  );
}

function AddDueScreen({
  member,
  chargeMode,
  setChargeMode,
  fromMonth,
  setFromMonth,
  toMonth,
  setToMonth,
  year,
  setYear,
  customAmount,
  setCustomAmount,
  customRemark,
  setCustomRemark,
  onSubmit,
  onBack,
}) {
  const start = monthIndex(fromMonth);
  const end = monthIndex(toMonth);
  const months = start >= 0 && end >= start ? end - start + 1 : 0;
  const monthly = Number(member?.monthlyMaintenance || member?.area * 1.5 || 0);
  const monthlyAmount = months * monthly;
  const directAmount = Number(customAmount || 0);
  const isCustom = chargeMode === "custom";
  const amount = isCustom ? directAmount : monthlyAmount;
  const canSubmit = isCustom
    ? directAmount > 0 && Boolean(customRemark.trim())
    : monthlyAmount > 0 && Boolean(year);

  return (
    <section className="form-panel">
      <BackButton onClick={onBack} />
      <p className="card-kicker">Flat {member?.flatNumber}</p>
      <h2>Add maintenance charge</h2>

      <div className="charge-mode-toggle" role="group" aria-label="Charge type">
        <button
          className={chargeMode === "monthly" ? "active" : ""}
          onClick={() => setChargeMode("monthly")}
          type="button"
        >
          <ReceiptText aria-hidden="true" size={17} strokeWidth={2.3} />
          Monthly range
        </button>
        <button
          className={chargeMode === "custom" ? "active" : ""}
          onClick={() => setChargeMode("custom")}
          type="button"
        >
          <WalletCards aria-hidden="true" size={17} strokeWidth={2.3} />
          Custom amount
        </button>
      </div>

      {isCustom ? (
        <>
          <TextField
            label="Amount"
            placeholder="Enter charge amount"
            type="number"
            value={customAmount}
            onChange={setCustomAmount}
          />
          <TextareaField
            label="Remarks"
            placeholder="Example: Lift repair, parking charge, water tanker"
            value={customRemark}
            onChange={setCustomRemark}
          />
        </>
      ) : (
        <>
          <SelectField label="From month" value={fromMonth} onChange={setFromMonth}>
            <option value="">Select month</option>
            {MONTHS.map((month) => (
              <option key={month} value={month}>
                {month}
              </option>
            ))}
          </SelectField>
          <SelectField label="To month" value={toMonth} onChange={setToMonth}>
            <option value="">Select month</option>
            {MONTHS.map((month) => (
              <option key={month} value={month}>
                {month}
              </option>
            ))}
          </SelectField>
          <SelectField label="Year" value={year} onChange={setYear}>
            <option value="">Select year</option>
            {YEARS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </SelectField>
        </>
      )}

      <div className="calculation-card">
        <span>{isCustom ? "Custom charge" : `${months} billing month(s)`}</span>
        <strong>{money(amount)}</strong>
      </div>

      <button className="primary-button" disabled={!canSubmit} onClick={onSubmit} type="button">
        <Plus aria-hidden="true" size={18} strokeWidth={2.3} />
        Add charge
      </button>
    </section>
  );
}

function AdminHistory({
  payments,
  filters,
  setFilters,
  exportHistory,
}) {
  const filtered = payments
    .filter((payment) => {
      const query = filters.search.toLowerCase();
      if (query) {
        const matches =
          payment.name?.toLowerCase().includes(query) ||
          payment.flat?.toLowerCase().includes(query);
        if (!matches) return false;
      }

      if (filters.status === "paid" && payment.status !== "paid") return false;
      if (filters.status === "pending" && payment.status === "paid") return false;
      if (filters.month && payment.month !== filters.month) return false;
      if (filters.year && String(payment.year) !== String(filters.year)) return false;

      if (filters.fromMonth && filters.toMonth) {
        const current = monthIndex(payment.month);
        const from = monthIndex(filters.fromMonth);
        const to = monthIndex(filters.toMonth);
        if (current < from || current > to) return false;
      }

      return true;
    })
    .sort((a, b) => {
      if (filters.sort === "high") return Number(b.amount || 0) - Number(a.amount || 0);
      if (filters.sort === "low") return Number(a.amount || 0) - Number(b.amount || 0);
      return 0;
    });

  const paidTotal = paymentTotal(filtered, "paid");
  const pendingTotal = paymentTotal(filtered, "pending");

  return (
    <>
      <section className="panel chart-panel small">
        <div className="panel-heading">
          <h2>Payment status</h2>
          <button className="primary-button slim" onClick={() => exportHistory(filtered)} type="button">
            <Download aria-hidden="true" size={17} strokeWidth={2.3} />
            Download
          </button>
        </div>
        <Bar
          data={{
            labels: ["Collected", "Outstanding"],
            datasets: [
              {
                label: "Amount",
                data: [paidTotal, pendingTotal],
                backgroundColor: ["#16a34a", "#dc2626"],
                borderRadius: 8,
              },
            ],
          }}
          options={chartOptions}
        />
      </section>

      <div className="toolbar">
        <TextField
          label="Search"
          value={filters.search}
          onChange={(value) => setFilters((current) => ({ ...current, search: value }))}
          placeholder="Name or flat"
        />
        <SelectField
          label="Status"
          value={filters.status}
          onChange={(value) => setFilters((current) => ({ ...current, status: value }))}
        >
          <option value="all">All</option>
          <option value="paid">Collected</option>
          <option value="pending">Outstanding</option>
        </SelectField>
        <SelectField
          label="Month"
          value={filters.month}
          onChange={(value) => setFilters((current) => ({ ...current, month: value }))}
        >
          <option value="">All months</option>
          {MONTHS.map((month) => (
            <option key={month} value={month}>
              {month}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Year"
          value={filters.year}
          onChange={(value) => setFilters((current) => ({ ...current, year: value }))}
        >
          <option value="">All years</option>
          {YEARS.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Sort"
          value={filters.sort}
          onChange={(value) => setFilters((current) => ({ ...current, sort: value }))}
        >
          <option value="none">Default</option>
          <option value="high">High to low</option>
          <option value="low">Low to high</option>
        </SelectField>
      </div>

      <section className="list-grid">
        {filtered.map((payment, index) => (
          <article className="payment-row" key={`${payment.flat}-${payment.month}-${index}`}>
            <div>
              <strong>{payment.name}</strong>
              <span>Flat {payment.flat}</span>
              <span>
                {paymentLabel(payment)}
              </span>
            </div>
            <div>
              <strong>{money(payment.amount)}</strong>
              <span className={payment.status === "paid" ? "status-pill success" : "status-pill danger"}>
                {payment.status === "paid"
                  ? `Collected${paymentMethodLabel(payment) ? ` · ${paymentMethodLabel(payment)}` : ""}`
                  : "Outstanding"}
              </span>
            </div>
          </article>
        ))}
      </section>

      {filtered.length === 0 && <EmptyState title="No payment records found" />}
    </>
  );
}

function ReviewRow({ item, members, busy, creditOnePayment }) {
  const [chosen, setChosen] = useState("");
  const settledElsewhere = /already settled/.test(item.reason || "");
  const owners = (members || []).filter((m) => m.role === "owner");

  return (
    <li style={{ marginBottom: 12 }}>
      <strong>
        {item.flatNumber ? `Flat ${item.flatNumber}` : "Unknown flat"}
        {item.name ? ` — ${item.name}` : ""} — ₹{item.amount}
      </strong>
      <br />
      {item.reason}
      <br />
      <span style={{ fontSize: 12, opacity: 0.7 }}>
        {item.paidAt ? new Date(item.paidAt).toLocaleDateString() : "date unknown"}
        {item.payerPhone ? ` · ${item.payerPhone}` : ""}
        {item.payerEmail ? ` · ${item.payerEmail}` : ""}
      </span>

      {!settledElsewhere && (
        <div style={{ marginTop: 6 }}>
          {!item.flatNumber && (
            <select
              value={chosen}
              onChange={(event) => setChosen(event.target.value)}
              style={{ marginRight: 8, padding: "6px 8px", borderRadius: 8 }}
            >
              <option value="">Choose the resident…</option>
              {owners.map((m) => (
                <option key={m._id} value={m._id}>
                  {m.flatNumber} — {m.name}
                </option>
              ))}
            </select>
          )}
          <button
            className="secondary-button"
            type="button"
            disabled={busy || (!item.flatNumber && !chosen)}
            onClick={() => creditOnePayment(item, chosen)}
          >
            Credit ₹{item.amount}
            {item.flatNumber ? ` to flat ${item.flatNumber}` : ""}
          </button>
        </div>
      )}
    </li>
  );
}

function ExportScreen({
  excelFlat,
  setExcelFlat,
  dates,
  setDates,
  downloadExcel,
  downloadPendingPdf,
  pendingPdfBusy,
  sweep,
  sweepBusy,
  checkMissedPayments,
  applyMissedPayments,
  creditOnePayment,
  members,
}) {
  const missed = (sweep?.items || []).filter((i) => i.status === "would_apply");
  const review = (sweep?.items || []).filter((i) => i.status === "needs_review");
  const credited = (sweep?.items || []).filter((i) => i.status === "applied");
  const problems = sweep?.errors || [];
  return (
    <section className="form-panel">
      <h2>Download payment report</h2>
      <TextField label="Flat number" value={excelFlat} onChange={setExcelFlat} placeholder="Optional" />
      <TextField
        label="From"
        type="month"
        value={dates.from}
        onChange={(value) => setDates((current) => ({ ...current, from: value }))}
      />
      <TextField
        label="To"
        type="month"
        value={dates.to}
        onChange={(value) => setDates((current) => ({ ...current, to: value }))}
      />
      <button className="primary-button" onClick={downloadExcel} type="button">
        <Download aria-hidden="true" size={18} strokeWidth={2.3} />
        Download report
      </button>

      <div style={{ marginTop: 20, borderTop: "1px solid rgba(148,163,184,0.35)", paddingTop: 18 }}>
        <h2>All members' pending report</h2>
        <p style={{ margin: "0 0 14px", fontSize: 13, opacity: 0.75 }}>
          One PDF with every member's pending dues and totals. Click, wait a few
          seconds, and it downloads.
        </p>
        <button
          className="primary-button"
          onClick={downloadPendingPdf}
          type="button"
          disabled={pendingPdfBusy}
        >
          <Download aria-hidden="true" size={18} strokeWidth={2.3} />
          {pendingPdfBusy ? "Preparing PDF…" : "Download pending report (PDF)"}
        </button>
      </div>

      <div style={{ marginTop: 20, borderTop: "1px solid rgba(148,163,184,0.35)", paddingTop: 18 }}>
        <h2>Missed online payments</h2>
        <p style={{ margin: "0 0 14px", fontSize: 13, opacity: 0.75 }}>
          Finds residents who paid through the app but whose balance never
          updated. Checking is safe and changes nothing.
        </p>

        <button
          className="primary-button"
          onClick={checkMissedPayments}
          type="button"
          disabled={sweepBusy}
        >
          {sweepBusy ? "Checking…" : "Check for missed payments"}
        </button>

        {sweep && (
          <div style={{ marginTop: 16, fontSize: 14 }}>
            <p style={{ margin: "0 0 10px", opacity: 0.75 }}>
              Checked {sweep.scannedPayments} payments from the last{" "}
              {sweep.days >= 365 ? "year" : `${sweep.days} days`}.
            </p>

            {credited.length > 0 && (
              <p style={{ margin: "0 0 10px", color: "#0a7d2c", fontWeight: 600 }}>
                ✅ Credited {credited.length} payment{credited.length === 1 ? "" : "s"}.
              </p>
            )}

            {missed.length === 0 && credited.length === 0 && problems.length === 0 && (
              <p style={{ margin: "0 0 10px", color: "#0a7d2c", fontWeight: 600 }}>
                ✅ Every paid resident&apos;s balance is up to date.
              </p>
            )}

            {problems.length > 0 && (
              <>
                <p style={{ margin: "0 0 8px", fontWeight: 600, color: "#b00020" }}>
                  {problems.length} part{problems.length === 1 ? "" : "s"} of the scan
                  could not be read, so this list may be incomplete:
                </p>
                <ul style={{ margin: "0 0 14px", paddingLeft: 18, opacity: 0.85 }}>
                  {problems.map((problem, index) => (
                    <li key={index} style={{ marginBottom: 4 }}>
                      {problem.where}: {problem.reason}
                    </li>
                  ))}
                </ul>
              </>
            )}

            {missed.length > 0 && (
              <>
                <p style={{ margin: "0 0 8px", fontWeight: 600 }}>
                  {missed.length} payment{missed.length === 1 ? "" : "s"} taken but not credited:
                </p>
                <ul style={{ margin: "0 0 14px", paddingLeft: 18 }}>
                  {missed.map((item) => (
                    <li key={item.razorpayPaymentId} style={{ marginBottom: 4 }}>
                      Flat {item.flatNumber} — {item.name} — ₹{item.amount}
                    </li>
                  ))}
                </ul>
                <button
                  className="primary-button"
                  onClick={applyMissedPayments}
                  type="button"
                  disabled={sweepBusy}
                >
                  {sweepBusy
                    ? "Updating…"
                    : `Credit ${missed.length} payment${missed.length === 1 ? "" : "s"}`}
                </button>
              </>
            )}

            {review.length > 0 && (
              <>
                <p style={{ margin: "14px 0 8px", fontWeight: 600, color: "#b00020" }}>
                  {review.length} need{review.length === 1 ? "s" : ""} a manual look:
                </p>
                <ul style={{ margin: 0, paddingLeft: 18, opacity: 0.85 }}>
                  {review.map((item) => (
                    <ReviewRow
                      key={item.razorpayPaymentId}
                      item={item}
                      members={members}
                      busy={sweepBusy}
                      creditOnePayment={creditOnePayment}
                    />
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function PendingScreen({ members, recordCashPayment, deleteDue }) {
  const pending = members
    .filter((member) => member.role === "owner")
    .flatMap((member) =>
      (member.payments || [])
        .filter((payment) => payment.status !== "paid")
        .map((payment) => ({ ...payment, member })),
    );

  return (
    <section className="list-grid">
      {pending.map((item, index) => (
        <article className="payment-row" key={`${item.member._id}-${item._id || index}`}>
          <div>
            <strong>{item.member.name}</strong>
            <span>Flat {item.member.flatNumber}</span>
            <span>
              {paymentLabel(item)}
            </span>
          </div>
          <div>
            <strong>{money(item.amount)}</strong>
            <span className="status-pill danger">Outstanding</span>
            <DueActionButtons payment={item} recordCashPayment={recordCashPayment} deleteDue={deleteDue} />
          </div>
        </article>
      ))}
      {pending.length === 0 && <EmptyState title="No outstanding dues" />}
    </section>
  );
}

function ComplaintsScreen({ complaints, loadComplaints }) {
  return (
    <>
      <div className="quick-actions">
        <button className="secondary-button" onClick={loadComplaints} type="button">
          <Bell aria-hidden="true" size={18} strokeWidth={2.3} />
          Refresh requests
        </button>
      </div>
      <section className="list-grid">
        {complaints.map((complaint) => (
          <article className="member-card" key={complaint._id}>
            <p className="card-kicker">
              Flat {complaint.flat} · {new Date(complaint.date).toLocaleDateString()}
            </p>
            <h2>{complaint.name}</h2>
            <p>{complaint.phone}</p>
            <p className="complaint-message">{complaint.message}</p>
          </article>
        ))}
        {complaints.length === 0 && <EmptyState title="No service requests" />}
      </section>
    </>
  );
}

function AllNoticesScreen({ notices = [], setPage, refreshing }) {
  const pinned = notices.filter((n) => n.pinned).length;

  return (
    <Screen
      label="Notices"
      value={notices.length}
      caption={
        notices.length === 0
          ? "Nothing from the office yet"
          : pinned
            ? `${pinned} pinned`
            : "From the society office"
      }
      sheetTitle="From the office"
    >
      <section className="list-grid">
        {notices.map((notice) => (
          <article className="notice-card standalone" key={notice._id}>
            <div className="notice-icon" aria-hidden="true">
              {notice.pinned ? (
                <Pin size={15} strokeWidth={2.4} />
              ) : (
                <Megaphone size={15} strokeWidth={2.4} />
              )}
            </div>
            <div className="notice-body">
              <strong>{notice.title}</strong>
              <p>{notice.message}</p>
              <span>
                {notice.postedBy || "Society office"} · {timeAgo(notice.date)}
              </span>
            </div>
          </article>
        ))}
        {notices.length === 0 && !refreshing && (
          <p className="wallet-empty">Nothing right now.</p>
        )}
      </section>
    </Screen>
  );
}

// Admin side: write one, pin it, let it expire, or remove it.
function NoticesScreen({ notices, postNotice, togglePin, removeNotice, busy, reload }) {
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [pinned, setPinned] = useState(false);

  const submit = async () => {
    const ok = await postNotice({ title, message, expiresAt, pinned });

    if (ok) {
      setTitle("");
      setMessage("");
      setExpiresAt("");
      setPinned(false);
    }
  };

  return (
    <>
      <section className="form-panel">
        <h2>Post a notice</h2>
        <TextField
          label="Title"
          value={title}
          onChange={setTitle}
          placeholder="Water tank cleaning"
        />
        <TextareaField
          label="Message"
          value={message}
          onChange={setMessage}
          placeholder="Sunday 8am. Supply will be off until about noon."
        />
        <DateField
          label="Hide after (optional)"
          value={expiresAt}
          onChange={setExpiresAt}
          minDate={new Date()}
          placeholder="Keep showing it"
        />
        <label className="notice-pin-toggle">
          <input
            checked={pinned}
            onChange={(event) => setPinned(event.target.checked)}
            type="checkbox"
          />
          <span>Pin to the top until I remove it</span>
        </label>
        <button
          className="primary-button full"
          disabled={busy || !title.trim() || !message.trim()}
          onClick={submit}
          type="button"
        >
          <Send aria-hidden="true" size={18} strokeWidth={2.3} />
          {busy ? "Posting..." : "Post notice"}
        </button>
      </section>

      <div className="quick-actions">
        <button className="secondary-button" onClick={reload} type="button">
          <Bell aria-hidden="true" size={18} strokeWidth={2.3} />
          Refresh
        </button>
      </div>

      <section className="list-grid">
        {notices.map((notice) => {
          const expired =
            notice.expiresAt && new Date(notice.expiresAt).getTime() < Date.now();

          return (
            <article className="member-card" key={notice._id}>
              <div>
                <p className="card-kicker">
                  {notice.postedBy || "Society office"} · {timeAgo(notice.date)}
                </p>
                <h2>{notice.title}</h2>
                <p className="complaint-message">{notice.message}</p>
              </div>
              <div className="member-meta">
                {notice.pinned && <span className="status-pill">Pinned</span>}
                {expired && <span className="status-pill danger">Expired</span>}
                {!notice.pinned && !expired && (
                  <span className="status-pill success">Live</span>
                )}
              </div>
              <div className="button-row">
                <button
                  className="secondary-button slim"
                  disabled={busy}
                  onClick={() => togglePin(notice)}
                  type="button"
                >
                  <Pin aria-hidden="true" size={16} strokeWidth={2.3} />
                  {notice.pinned ? "Unpin" : "Pin to top"}
                </button>
                <button
                  className="danger-button slim"
                  disabled={busy}
                  onClick={() => removeNotice(notice)}
                  type="button"
                >
                  <Trash2 aria-hidden="true" size={16} strokeWidth={2.3} />
                  Remove
                </button>
              </div>
            </article>
          );
        })}
        {notices.length === 0 && (
          <EmptyState
            title="No notices yet"
            text="Anything you post here shows on every resident's home screen."
          />
        )}
      </section>
    </>
  );
}

/* ============================================================== CALENDAR */

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Local YYYY-MM-DD. toISOString would shift a date across midnight in IST. */
function isoDay(date) {
  const m = `${date.getMonth() + 1}`.padStart(2, "0");
  const d = `${date.getDate()}`.padStart(2, "0");
  return `${date.getFullYear()}-${m}-${d}`;
}

/**
 * A month of days, in the shape Tahir picked: arrows either side of the month,
 * a weekday row, and the chosen day as a filled square.
 *
 * Days after today are struck through and refused — a register for tomorrow
 * cannot have anything in it, and the old date input happily offered one.
 */
function Calendar({ value, onChange, minDate = null, maxDate = null, onClear = null }) {
  const selected = value ? new Date(`${value}T00:00:00`) : new Date();
  const [cursor, setCursor] = useState(new Date(selected.getFullYear(), selected.getMonth(), 1));

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  /* Bounded at either end or neither: a register cannot be read forward, a
     notice cannot be hidden in the past. */
  const maxIso = maxDate ? isoDay(maxDate) : null;
  const minIso = minDate ? isoDay(minDate) : null;
  const todayIso = isoDay(new Date());

  const cells = [];
  for (let i = 0; i < firstWeekday; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) cells.push(d);

  const shift = (by) => setCursor(new Date(year, month + by, 1));

  return (
    <div className="calendar">
      <header className="calendar-head">
        <button className="calendar-arrow" onClick={() => shift(-1)} type="button" aria-label="Previous month">
          <ArrowLeft aria-hidden="true" size={17} strokeWidth={2.4} />
        </button>
        <strong>
          {cursor.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
        </strong>
        <button className="calendar-arrow" onClick={() => shift(1)} type="button" aria-label="Next month">
          <ArrowLeft aria-hidden="true" size={17} strokeWidth={2.4} />
        </button>
      </header>

      <div className="calendar-weekdays" aria-hidden="true">
        {WEEKDAYS.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>

      <div className="calendar-grid" role="grid">
        {cells.map((day, index) => {
          if (day === null) return <span className="calendar-blank" key={`b${index}`} />;

          const iso = isoDay(new Date(year, month, day));
          const out = (maxIso && iso > maxIso) || (minIso && iso < minIso);
          const isSelected = iso === value;

          return (
            <button
              key={iso}
              className={`calendar-day${isSelected ? " is-selected" : ""}${out ? " is-out" : ""}${iso === todayIso ? " is-today" : ""}`}
              onClick={() => !out && onChange(iso)}
              disabled={Boolean(out)}
              type="button"
              aria-pressed={isSelected}
            >
              {day}
            </button>
          );
        })}
      </div>

      {onClear && (
        <div className="calendar-foot">
          <button className="text-button inline" onClick={onClear} type="button">
            Clear
          </button>
          <button className="text-button inline" onClick={() => onChange(todayIso)} type="button">
            Today
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * A date as a row that opens a calendar under it, rather than a native input.
 * The browser's own picker is a blue popup that belongs to Chrome, not to this
 * app, and on Android it covers the form it is part of.
 */
function DateField({ label, value, onChange, minDate, maxDate, placeholder = "Not set" }) {
  const [open, setOpen] = useState(false);

  const shown = value
    ? new Date(`${value}T00:00:00`).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : placeholder;

  return (
    <div className="date-field">
      <span className="date-field-label">{label}</span>
      <button
        className={`date-field-button${value ? " has-value" : ""}`}
        onClick={() => setOpen((v) => !v)}
        type="button"
        aria-expanded={open}
      >
        <CalendarDays aria-hidden="true" size={16} strokeWidth={2.3} />
        {shown}
      </button>

      {open && (
        <Calendar
          value={value}
          minDate={minDate}
          maxDate={maxDate}
          onChange={(iso) => {
            onChange(iso);
            setOpen(false);
          }}
          onClear={() => {
            onChange("");
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

/* ============================================================== THE GATE */

const VISIT_TONE = {
  WAITING: "warn",
  EXPECTED: "info",
  INSIDE: "good",
  LEFT: "neutral",
  DENIED: "bad",
  LAPSED: "neutral",
};

/**
 * How long somebody has been standing there.
 *
 * `timeAgo` is built for notices, where a day is the right grain — but "Today" tells a
 * resident nothing about a person at their barrier right now. Minutes matter here, and
 * only here; anything older than a day falls back to the notice wording.
 */
function timeAtGate(value) {
  const then = new Date(value).getTime();
  if (!Number.isFinite(then)) return "";

  const minutes = Math.floor((Date.now() - then) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes === 1) return "1 min ago";
  if (minutes < 60) return `${minutes} min ago`;

  const hours = Math.floor(minutes / 60);
  if (hours === 1) return "An hour ago";
  if (hours < 24) return `${hours} hours ago`;

  return timeAgo(value);
}

function visitLine(visit) {
  const bits = [visit.purposeLabel];
  if (visit.company) bits.push(visit.company);
  if (visit.partySize > 1) bits.push(`${visit.partySize} people`);
  if (visit.vehicleNumber) bits.push(visit.vehicleNumber);
  return bits.filter(Boolean).join(" · ");
}

/**
 * One visitor.
 *
 * `showRef` and `showFlat` are for gate staff and the office — a resident does not care
 * what number a visit was given, only who is at their door and when. `hideStatus` drops
 * the pill where the section heading above already says it, so the person's name is the
 * only thing competing for the eye.
 */
function VisitCard({ visit, children, showFlat = false, showRef = false, hideStatus = false }) {
  const meta = [
    showFlat ? `Flat ${visit.flatNumber}` : null,
    showRef ? visit.visitNumber : null,
    timeAtGate(visit.loggedAt),
  ].filter(Boolean);

  return (
    <article className={`visit-card tone-${VISIT_TONE[visit.status] || "neutral"}`}>
      <div className="visit-head">
        <div>
          <strong>{visit.visitorName}</strong>
          <p>{visitLine(visit)}</p>
        </div>
        {!hideStatus && <span className="visit-status">{visit.statusLabel}</span>}
      </div>

      <p className="visit-meta">
        {meta.join(" · ")}
        {visit.overstaying && <strong className="visit-flag"> · inside over 12 hours</strong>}
      </p>

      {visit.overrideReason && (
        <p className="visit-override">
          Let in without an answer by {visit.overrideBy} — &ldquo;{visit.overrideReason}&rdquo;
        </p>
      )}

      {children && <div className="visit-actions">{children}</div>}
    </article>
  );
}

/** Turning the buzz on for this phone. Honest about the cases where it cannot work. */
function NotificationToggle({ token, notify }) {
  const [state, setState] = useState("checking");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!pushSupported()) {
        if (alive) setState("unsupported");
        return;
      }
      if (pushPermission() === "denied") {
        if (alive) setState("blocked");
        return;
      }
      const on = await pushSubscribed();
      if (alive) setState(on ? "on" : "off");
    })();
    return () => {
      alive = false;
    };
  }, []);

  const toggle = async () => {
    setBusy(true);
    try {
      if (state === "on") {
        const result = await disablePush(token);
        if (result.ok) {
          setState("off");
          notify("Gate alerts are off on this phone.");
        } else {
          notify(result.reason, "error");
        }
      } else {
        const result = await enablePush(token);
        if (result.ok) {
          setState("on");
          notify("This phone will now buzz when somebody is at your gate.");
        } else {
          setState(pushPermission() === "denied" ? "blocked" : "off");
          notify(result.reason, "error");
        }
      }
    } finally {
      setBusy(false);
    }
  };

  if (state === "checking") return null;

  if (state === "unsupported" || state === "blocked") {
    return (
      <p className="gate-note">
        <BellOff aria-hidden="true" size={14} strokeWidth={2.4} />
        {state === "blocked"
          ? "Alerts are blocked for this site in your browser settings. You will still see visitors here."
          : "This phone cannot show gate alerts. You will still see visitors here."}
      </p>
    );
  }

  return (
    <button className={`gate-toggle${state === "on" ? " is-on" : ""}`} onClick={toggle} disabled={busy} type="button">
      {state === "on" ? <Bell aria-hidden="true" size={15} strokeWidth={2.4} /> : <BellOff aria-hidden="true" size={15} strokeWidth={2.4} />}
      <span>
        <strong>{state === "on" ? "Gate alerts are on" : "Turn on gate alerts"}</strong>
        <small>
          {state === "on"
            ? "This phone buzzes when somebody arrives for your flat."
            : "Be told the moment somebody arrives, even with the app closed."}
        </small>
      </span>
    </button>
  );
}

/** "My sister is coming at four" — so she walks straight in. */
function ExpectVisitorForm({ expectVisitor, busy }) {
  const [visitorName, setVisitorName] = useState("");
  const [visitorPhone, setVisitorPhone] = useState("");
  const [purpose, setPurpose] = useState("GUEST");
  const [expectedFrom, setExpectedFrom] = useState("");
  const [expectedTo, setExpectedTo] = useState("");

  const submit = async () => {
    const ok = await expectVisitor({ visitorName, visitorPhone, purpose, expectedFrom, expectedTo });
    if (ok) {
      setVisitorName("");
      setVisitorPhone("");
      setPurpose("GUEST");
      setExpectedFrom("");
      setExpectedTo("");
    }
  };

  return (
    <section className="form-panel">
      <p className="card-kicker">
        <UserPlus aria-hidden="true" size={14} strokeWidth={2.4} />
        Expecting somebody
      </p>
      <p className="muted">
        Tell the gate before they arrive and they walk straight in, without your phone ringing.
      </p>

      <TextField label="Who is coming" value={visitorName} onChange={setVisitorName} placeholder="A first name is enough" />
      <TextField label="Their phone (optional)" value={visitorPhone} onChange={setVisitorPhone} placeholder="10 digits" />

      <SelectField label="What for" value={purpose} onChange={setPurpose}>
        {VISITOR_PURPOSES.map((p) => (
          <option key={p.value} value={p.value}>
            {p.label}
          </option>
        ))}
      </SelectField>

      <div className="field-row">
        <TextField label="From" value={expectedFrom} onChange={setExpectedFrom} type="datetime-local" />
        <TextField label="Until" value={expectedTo} onChange={setExpectedTo} type="datetime-local" />
      </div>
      <p className="muted">Leave the times blank for the rest of today.</p>

      <button className="primary-button" onClick={submit} disabled={busy} type="button">
        {busy ? "Telling the gate..." : "Tell the gate"}
      </button>
    </section>
  );
}

/** A resident's own gate: who is waiting, who is expected, who came this fortnight. */
function VisitorsScreen({ gate, decide, expectVisitor, cancelExpected, busy, token, notify, refreshing }) {
  const atGate = gate.atGate || [];
  const expected = gate.expected || [];
  const inside = gate.inside || [];
  const earlier = gate.earlier || [];
  const [expecting, setExpecting] = useState(false);

  return (
    <Screen
      label={atGate.length ? "At your gate" : "Your gate"}
      value={atGate.length || inside.length}
      caption={
        atGate.length
          ? atGate.length === 1
            ? "One person waiting on you"
            : `${atGate.length} people waiting on you`
          : inside.length
            ? `${inside.length} inside right now`
            : "Nobody at the gate"
      }
      actions={
        <button className="wallet-pill is-primary" onClick={() => setExpecting((v) => !v)} type="button">
          <UserPlus aria-hidden="true" size={16} strokeWidth={2.4} />
          {expecting ? "Close" : "Expect someone"}
        </button>
      }
      sheetTitle="Visitors"
    >
      {expecting && (
        <ExpectVisitorForm
          expectVisitor={async (payload) => {
            const ok = await expectVisitor(payload);
            if (ok) setExpecting(false);
            return ok;
          }}
          busy={busy}
        />
      )}

      <ul className="wallet-rows">
        {atGate.map((visit) => (
          <Row
            key={visit.id}
            icon="gate"
            tone="urgent"
            name={visit.visitorName}
            detail={visitLine(visit)}
            action={
              <span className="wallet-decide">
                <button
                  className="decide-key is-yes"
                  onClick={() => decide(visit.id, true)}
                  disabled={busy}
                  type="button"
                  aria-label={`Let ${visit.visitorName} in`}
                >
                  <Check aria-hidden="true" size={18} strokeWidth={3} />
                </button>
                <button
                  className="decide-key is-no"
                  onClick={() => decide(visit.id, false)}
                  disabled={busy}
                  type="button"
                  aria-label={`Turn ${visit.visitorName} away`}
                >
                  <X aria-hidden="true" size={18} strokeWidth={3} />
                </button>
              </span>
            }
          />
        ))}

        {inside.map((visit) => (
          <Row
            key={visit.id}
            icon="gate"
            tone="paid"
            name={visit.visitorName}
            detail={`Inside · ${visitLine(visit)}`}
            right={timeAtGate(visit.enteredAt || visit.loggedAt)}
          />
        ))}

        {expected.map((visit) => (
          <Row
            key={visit.id}
            icon="gate"
            name={visit.visitorName}
            detail="Expected"
            action={
              <button
                className="wallet-answer"
                onClick={() => cancelExpected(visit.id)}
                disabled={busy}
                type="button"
              >
                Cancel
              </button>
            }
          />
        ))}

        {earlier.map((visit) => (
          <Row
            key={visit.id}
            icon="gate"
            name={visit.visitorName}
            detail={visit.statusLabel}
            right={timeAtGate(visit.loggedAt)}
          />
        ))}
      </ul>

      {atGate.length + inside.length + expected.length + earlier.length === 0 && !refreshing && (
        <p className="wallet-empty">No visitors yet.</p>
      )}

      <NotificationToggle token={token} notify={notify} />
    </Screen>
  );
}

/** The guard's one screen: who is waiting, who is in, who is expected today. */
function GuardBoardScreen({ board, override, markLeave, busy, setPage, refreshing }) {
  const waiting = board.waiting || [];
  const inside = board.inside || [];
  const expected = board.expected || [];
  const [overrideFor, setOverrideFor] = useState(null);
  const [reason, setReason] = useState("");

  const submitOverride = async () => {
    const ok = await override(overrideFor, reason);
    if (ok) {
      setOverrideFor(null);
      setReason("");
    }
  };

  return (
    <Screen
      label={waiting.length ? "Waiting on a flat" : "At the gate"}
      value={waiting.length || inside.length}
      caption={
        waiting.length
          ? `${inside.length} inside`
          : inside.length
            ? "Nobody waiting"
            : "Nobody here"
      }
      actions={
        <button className="wallet-pill is-primary" onClick={() => setPage("gateArrive")} type="button">
          <Plus aria-hidden="true" size={16} strokeWidth={2.4} />
          Log an arrival
        </button>
      }
      sheetTitle="The gate"
    >
      <ul className="wallet-rows">
        {waiting.map((visit) => (
          <Row
            key={visit.id}
            icon="gate"
            tone="urgent"
            name={visit.visitorName}
            detail={`Flat ${visit.flatNumber} · ${visitLine(visit)}`}
            action={
              <button
                className="wallet-answer"
                onClick={() => setOverrideFor(overrideFor === visit.id ? null : visit.id)}
                type="button"
              >
                {overrideFor === visit.id ? "Cancel" : "Let in"}
              </button>
            }
          />
        ))}

        {overrideFor && (
          <li className="override-row">
            <TextField
              label="Why are you letting them in without an answer?"
              value={reason}
              onChange={setReason}
              placeholder="Doctor, flat not answering"
            />
            <p className="muted">This goes on today&rsquo;s register with your name.</p>
            <button className="primary-button" onClick={submitOverride} disabled={busy} type="button">
              Let them in
            </button>
          </li>
        )}

        {inside.map((visit) => (
          <Row
            key={visit.id}
            icon="gate"
            tone="paid"
            name={visit.visitorName}
            detail={`Flat ${visit.flatNumber} · inside${visit.overstaying ? " over 12 hours" : ""}`}
            action={
              <button
                className="wallet-answer"
                onClick={() => markLeave(visit.id)}
                disabled={busy}
                type="button"
              >
                Gone
              </button>
            }
          />
        ))}

        {expected.map((visit) => (
          <Row
            key={visit.id}
            icon="gate"
            name={visit.visitorName}
            detail={`Flat ${visit.flatNumber} · expected`}
            right={timeAtGate(visit.loggedAt)}
          />
        ))}
      </ul>

      {waiting.length + inside.length + expected.length === 0 && !refreshing && (
        <p className="wallet-empty">Nobody at the gate.</p>
      )}
    </Screen>
  );
}

/** Logging an arrival. The one screen a guard uses most, so it stays short. */
function GateArriveScreen({ logArrival, busy, setPage, outcome, clearOutcome }) {
  const [flatNumber, setFlatNumber] = useState("");
  const [visitorName, setVisitorName] = useState("");
  const [visitorPhone, setVisitorPhone] = useState("");
  const [purpose, setPurpose] = useState("GUEST");
  const [company, setCompany] = useState("");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [partySize, setPartySize] = useState("1");

  const submit = async () => {
    const ok = await logArrival({ flatNumber, visitorName, visitorPhone, purpose, company, vehicleNumber, partySize });
    if (ok) {
      setFlatNumber("");
      setVisitorName("");
      setVisitorPhone("");
      setPurpose("GUEST");
      setCompany("");
      setVehicleNumber("");
      setPartySize("1");
    }
  };

  return (
    <Screen
      label="At the gate"
      value={outcome ? outcome.headline === "LET THEM IN" ? "Let in" : "Asking" : "New"}
      caption={outcome ? outcome.detail : "Who is standing there?"}
      actions={
        <button className="wallet-pill" onClick={() => setPage("gateBoard")} type="button">
          <ArrowLeft aria-hidden="true" size={16} strokeWidth={2.4} />
          The gate
        </button>
      }
      sheetTitle="Log an arrival"
    >
      {outcome && (
        <section className={`gate-outcome ${outcome.headline === "LET THEM IN" ? "is-in" : "is-wait"}`}>
          <strong>{outcome.headline}</strong>
          <p>{outcome.detail}</p>
          {outcome.headline !== "LET THEM IN" && !outcome.hasApp && (
            <p className="gate-outcome-note">
              Nobody in that flat has the app open on a phone. Ring them instead.
            </p>
          )}
          <button className="ghost-button slim" onClick={clearOutcome} type="button">
            Next visitor
          </button>
        </section>
      )}

      <section className="form-panel">
        <TextField label="Which flat" value={flatNumber} onChange={setFlatNumber} placeholder="B-402" />
        <TextField label="Visitor's name" value={visitorName} onChange={setVisitorName} placeholder="As they say it" />

        <SelectField label="What for" value={purpose} onChange={setPurpose}>
          {VISITOR_PURPOSES.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </SelectField>

        <TextField label="Their phone (optional)" value={visitorPhone} onChange={setVisitorPhone} placeholder="10 digits" />
        <TextField label="Company (optional)" value={company} onChange={setCompany} placeholder="Amazon, Swiggy" />

        <div className="field-row">
          <TextField label="Vehicle (optional)" value={vehicleNumber} onChange={setVehicleNumber} placeholder="WB 53 ..." />
          <TextField label="How many" value={partySize} onChange={setPartySize} type="number" />
        </div>

        <button className="primary-button" onClick={submit} disabled={busy} type="button">
          {busy ? "Asking the flat..." : "Log them at the gate"}
        </button>
      </section>
    </Screen>
  );
}

/** Adding a guard. They sign in with this ID on the same app. */
function AddGuardForm({ addGuard, busy }) {
  const [name, setName] = useState("");
  const [guardId, setGuardId] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");

  const submit = async () => {
    const ok = await addGuard({ name, guardId, phone, password });
    if (ok) {
      setName("");
      setGuardId("");
      setPhone("");
      setPassword("");
    }
  };

  return (
    <section className="form-panel">
      <p className="card-kicker">
        <ShieldCheck aria-hidden="true" size={14} strokeWidth={2.4} />
        Add a guard
      </p>
      <p className="muted">
        They sign in on this app with the ID and first password you give here, and see only the
        gate — never dues, payments or the resident list.
      </p>

      <TextField label="Guard's name" value={name} onChange={setName} placeholder="Night Guard" />
      <TextField label="Guard ID" value={guardId} onChange={setGuardId} placeholder="GUARD-1" />
      <TextField label="Phone (optional)" value={phone} onChange={setPhone} placeholder="10 digits" />
      <TextField label="First password" value={password} onChange={setPassword} type="password" placeholder="At least 8 characters" />

      <button className="primary-button" onClick={submit} disabled={busy} type="button">
        {busy ? "Adding..." : "Add guard"}
      </button>
    </section>
  );
}

/** The admin's view of the gate: a day at a time, every override signed. */
function GateRegisterScreen({ register, day, setDay, guards, addGuard, busy, refreshing }) {
  const counts = (register && register.counts) || {};
  const visits = (register && register.visits) || [];
  const stillInside = (register && register.stillInsideFromEarlier) || [];

  return (
    <Screen
      label="Through the gate today"
      value={counts.visitors ?? 0}
      caption={
        counts.letInWithoutAsking
          ? `${counts.letInWithoutAsking} let in without an answer`
          : `${counts.inside ?? 0} inside now`
      }
      sheetTitle="The register"
    >
      {/* maxDate is explicit now that it no longer defaults to today — the
          register cannot be read forward. */}
      <Calendar value={day || isoDay(new Date())} onChange={setDay} maxDate={new Date()} />

      <section className="stats-grid">
        <StatCard label="Visitors" value={counts.visitors ?? 0} />
        <StatCard label="Inside now" value={counts.inside ?? 0} tone={counts.inside ? "amber" : "neutral"} />
        <StatCard label="Turned away" value={counts.turnedAway ?? 0} />
        <StatCard
          label="Let in without asking"
          value={counts.letInWithoutAsking ?? 0}
          tone={counts.letInWithoutAsking ? "amber" : "neutral"}
        />
      </section>

      {stillInside.length > 0 && (
        <section className="list-grid">
          <p className="section-kicker">Still inside from an earlier day</p>
          {stillInside.map((visit) => (
            <VisitCard visit={visit} key={visit.id} showFlat showRef />
          ))}
        </section>
      )}

      <section className="list-grid">
        <p className="section-kicker">The day&rsquo;s register</p>
        {visits.map((visit) => (
          <VisitCard visit={visit} key={visit.id} showFlat showRef />
        ))}
        {visits.length === 0 && !refreshing && (
          <EmptyState title="Nothing logged" text="Arrivals logged at the gate on this day will appear here." />
        )}
      </section>

      <AddGuardForm addGuard={addGuard} busy={busy} />

      {guards.length > 0 && (
        <section className="list-grid">
          <p className="section-kicker">Gate staff</p>
          {guards.map((guard) => (
            <article className="form-panel row-card" key={guard.id}>
              <div>
                <strong>{guard.name}</strong>
                <p>
                  {guard.guardId}
                  {guard.phone ? ` · ${guard.phone}` : ""}
                </p>
              </div>
            </article>
          ))}
        </section>
      )}
    </Screen>
  );
}

function PaymentAmountControl({ payment, maxAmount, payNow }) {
  const [amount, setAmount] = useState("");
  const numericAmount = Number(amount);
  const amountLimit = Number(maxAmount || 0);
  const hasAmount = amount.trim() !== "";
  const isValidAmount = Number.isFinite(numericAmount) && numericAmount > 0 && numericAmount <= amountLimit;

  return (
    <div className="payment-control">
      <label className="field payment-amount-field">
        <span>Payment amount</span>
        <input
          inputMode="numeric"
          max={amountLimit || undefined}
          min="1"
          onChange={(event) => setAmount(event.target.value)}
          placeholder={amountLimit > 0 ? `Maximum ${money(amountLimit)}` : "Amount"}
          step="1"
          type="number"
          value={amount}
        />
      </label>
      <button
        className="primary-button"
        disabled={!isValidAmount}
        onClick={() => payNow(payment, numericAmount)}
        type="button"
      >
        <CreditCard aria-hidden="true" size={18} strokeWidth={2.3} />
        Pay now
      </button>
      {hasAmount && !isValidAmount && (
        <small className="payment-control-note">Amount must be {money(amountLimit)} or less</small>
      )}
    </div>
  );
}

/* ============================================================ TODAY FEED */

/**
 * A panel that slides up over whatever the resident was looking at.
 *
 * Used for answering the gate, which has to be possible from anywhere without
 * losing your place — somebody is standing at a barrier while you decide.
 *
 * Escape closes it, the backdrop closes it, and while it is open the page
 * behind cannot scroll (otherwise a phone scrolls the page under the sheet).
 */
function BottomSheet({ open, onClose, title, children }) {
  useEffect(() => {
    if (!open) return undefined;

    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);

    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="sheet-backdrop" onClick={onClose} role="presentation">
      <section
        className="sheet"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <span className="sheet-grip" aria-hidden="true" />
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="sheet-close" onClick={onClose} type="button" aria-label="Close">
            <X aria-hidden="true" size={18} strokeWidth={2.4} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

/**
 * Entering an amount without the phone's own keyboard.
 *
 * The Android keyboard covers more than half a small screen, so the resident
 * could not see what they owed while typing what to pay. These keys are the
 * app's own: the amount stays visible, the targets are large, and there is no
 * way to type a letter into a number.
 *
 * Capped at what is actually owed — overpaying a maintenance bill helps nobody
 * and makes the receipt wrong.
 */
function AmountKeypad({ value, onChange, max }) {
  const press = (key) => {
    if (key === "del") {
      onChange(value.slice(0, -1));
      return;
    }

    if (key === "." ) {
      if (value.includes(".")) return;
      onChange(value === "" ? "0." : `${value}.`);
      return;
    }

    /* At most two decimal places — this is rupees, not a calculator. */
    const [, decimals] = value.split(".");
    if (decimals !== undefined && decimals.length >= 2) return;

    const next = value === "0" ? key : `${value}${key}`;
    if (Number(next) > max) {
      onChange(String(max));
      return;
    }
    onChange(next);
  };

  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "del"];

  return (
    <div className="keypad" role="group" aria-label="Amount">
      {keys.map((key) => (
        <button
          className={`keypad-key${key === "del" ? " is-del" : ""}`}
          key={key}
          onClick={() => press(key)}
          type="button"
          aria-label={key === "del" ? "Delete" : key}
        >
          {key === "del" ? <Delete aria-hidden="true" size={20} strokeWidth={2.2} /> : key}
        </button>
      ))}
    </div>
  );
}

/**
 * Paying, as a sheet: the amount in big type, the keypad under it.
 *
 * Split in two so the amount starts fresh every time the sheet opens. Holding
 * the state here and resetting it from an effect would set state during a
 * render pass; mounting the body only while open gets the same result from
 * useState's initialiser, with no effect at all.
 */
function PaySheet({ open, onClose, maxAmount, payment, payNow, busy }) {
  return (
    <BottomSheet open={open} onClose={onClose} title="Pay maintenance">
      {open && (
        <PaySheetBody maxAmount={maxAmount} payment={payment} payNow={payNow} busy={busy} />
      )}
    </BottomSheet>
  );
}

function PaySheetBody({ maxAmount, payment, payNow, busy }) {
  const [amount, setAmount] = useState(() => String(maxAmount || ""));

  const numeric = Number(amount || 0);
  const tooMuch = numeric > maxAmount;
  const tooLittle = numeric <= 0;

  return (
    <>
      <div className="pay-amount">
        <span className="pay-currency">₹</span>
        <strong>{amount === "" ? "0" : amount}</strong>
      </div>
      <p className="pay-available">
        {tooMuch ? `You owe ${money(maxAmount)}` : `Outstanding ${money(maxAmount)}`}
      </p>

      <AmountKeypad value={amount} onChange={setAmount} max={maxAmount} />

      <button
        className="primary-button pay-confirm"
        onClick={() => payNow(payment, numeric)}
        disabled={busy || tooLittle || tooMuch}
        type="button"
      >
        {busy ? "Opening payment..." : `Pay ${money(numeric)}`}
      </button>
    </>
  );
}

/** Answering the gate, over the top of whatever was on screen. */
function GateSheet({ visit, onDecide, onClose, busy }) {
  return (
    <BottomSheet open={Boolean(visit)} onClose={onClose} title="Someone is at your gate">
      {visit && (
        <>
          <div className="sheet-visitor">
            <strong>{visit.visitorName}</strong>
            <p>{visitLine(visit)}</p>
            <span>{timeAtGate(visit.loggedAt)}</span>
          </div>
          <div className="sheet-actions">
            <button
              className="primary-button"
              onClick={() => onDecide(visit.id, true)}
              disabled={busy}
              type="button"
            >
              <LogIn aria-hidden="true" size={16} strokeWidth={2.4} /> Let in
            </button>
            <button
              className="ghost-button danger"
              onClick={() => onDecide(visit.id, false)}
              disabled={busy}
              type="button"
            >
              <X aria-hidden="true" size={16} strokeWidth={2.4} /> Turn away
            </button>
          </div>
        </>
      )}
    </BottomSheet>
  );
}

/**
 * What the resident's home screen is made of.
 *
 * Ranked by how much it wants an answer, not by feature. Somebody physically
 * standing at a barrier outranks money; money outranks a notice; a notice
 * outranks a receipt they already have. The three features stop competing for
 * attention because urgency decides the order, not a tab bar.
 */
function buildTodayFeed({ atGate, expected, pendingTotal, notices, lastPaid }) {
  const items = [];

  atGate.forEach((visit) => {
    items.push({
      id: `gate-${visit.id}`,
      kind: "gate",
      tone: "urgent",
      icon: "gate",
      title: `${visit.visitorName} is at the gate`,
      meta: visitLine(visit),
      stamp: timeAtGate(visit.loggedAt),
      visit,
    });
  });

  if (pendingTotal > 0) {
    items.push({
      id: "money",
      kind: "money",
      tone: "due",
      icon: "payment",
      title: `${money(pendingTotal)} outstanding`,
      meta: "Maintenance",
      action: "pay",
    });
  }

  expected.forEach((visit) => {
    items.push({
      id: `expected-${visit.id}`,
      kind: "expected",
      tone: "calm",
      icon: "gate",
      title: `${visit.visitorName} is expected`,
      meta: "They will be let straight in",
      stamp: visitLine(visit),
    });
  });

  notices.slice(0, 3).forEach((notice) => {
    items.push({
      id: `notice-${notice._id}`,
      kind: "notice",
      tone: "calm",
      icon: "notices",
      title: notice.title,
      meta: notice.message,
      stamp: `${notice.postedBy || "Society office"} · ${timeAgo(notice.date)}`,
      pinned: notice.pinned,
    });
  });

  if (lastPaid) {
    items.push({
      id: `receipt-${lastPaid._id}`,
      kind: "receipt",
      tone: "done",
      icon: "history",
      title: `${money(lastPaid.amount)} paid`,
      meta: paymentLabel(lastPaid),
      stamp: "Receipt ready",
      payment: lastPaid,
    });
  }

  return items;
}

/**
 * Every screen is built the same way now: a dark head that says where you are
 * and what the one number is, then a white sheet holding the list.
 *
 * Doing it once here is the point — before this, each screen invented its own
 * arrangement of cards, panels and headings, which is why the app looked like
 * a set of pages rather than one thing.
 */
function Screen({ label, value, caption, actions, children, sheetTitle, sheetAction }) {
  return (
    <div className="screen">
      <header className="screen-canvas">
        {label && <p className="screen-eyebrow">{label}</p>}
        {value !== undefined && <p className="screen-value">{value}</p>}
        {caption && <p className="screen-caption">{caption}</p>}
        {actions && <div className="screen-pills">{actions}</div>}
      </header>

      <section className="screen-sheet">
        {(sheetTitle || sheetAction) && (
          <div className="screen-sheet-head">
            <h2>{sheetTitle}</h2>
            {sheetAction}
          </div>
        )}
        {children}
      </section>
    </div>
  );
}

/** One line in a sheet: a circle, a name, and the figure or time on the right. */
function Row({ icon, tone = "plain", name, detail, right, rightTone, action }) {
  return (
    <li className="wallet-row">
      <span className={`wallet-icon tone-${tone}`} aria-hidden="true">
        <Icon name={icon} size={16} />
        {tone !== "plain" && <i className="wallet-status" />}
      </span>
      <span className="wallet-row-body">
        <strong>{name}</strong>
        {detail && <small>{detail}</small>}
      </span>
      {action || (
        right !== undefined && (
          <span className={`wallet-row-right${rightTone ? ` is-${rightTone}` : ""}`}>{right}</span>
        )
      )}
    </li>
  );
}

/* ========================================================== WALLET HOME */

/**
 * The resident's home, built the way a wallet app is built.
 *
 * The old screen explained itself at every turn — a page title, a subtitle, a
 * label over every figure, a caption under every card. A wallet does none of
 * that: a face, a number, two buttons, a list. It assumes you know what your
 * own money is. This does the same.
 *
 * Shape, top to bottom:
 *   a dark canvas  — who you are, what you owe, what you can do about it
 *   a light sheet  — everything that has happened, docked at the bottom
 *
 * The sheet is docked, not modal. It is always there, pulled up over the dark,
 * which is the whole look of the reference.
 */

/** Overlapping circles, the way a wallet stacks the people in a transaction. */
function FaceStack({ people, max = 4 }) {
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;

  return (
    <div className="face-stack" aria-hidden="true">
      {shown.map((person, index) => (
        <span className="face" key={person.id || index}>
          {String(person.name || "?").trim().charAt(0).toUpperCase()}
        </span>
      ))}
      {extra > 0 && <span className="face is-more">+{extra}</span>}
    </div>
  );
}

const ACTIVITY_ICON = {
  gate: "gate",
  money: "payment",
  notice: "notices",
  receipt: "history",
};

/**
 * Everything that has happened, newest first — the wallet's transaction list.
 * One row is one thing: a circle, a name, and the figure or time on the right.
 */
function buildActivity({ atGate, expected, inside, earlier, notices, paid, pendingTotal }) {
  const rows = [];

  atGate.forEach((visit) =>
    rows.push({
      id: `g-${visit.id}`,
      kind: "gate",
      name: visit.visitorName,
      detail: visit.purposeLabel,
      right: "Waiting",
      tone: "urgent",
      at: new Date(visit.loggedAt).getTime(),
      visit,
    }),
  );

  if (pendingTotal > 0) {
    rows.push({
      id: "due",
      kind: "money",
      name: "Maintenance",
      detail: "Due now",
      right: `-${money(pendingTotal)}`,
      tone: "due",
      at: Date.now(),
    });
  }

  expected.forEach((visit) =>
    rows.push({
      id: `e-${visit.id}`,
      kind: "gate",
      name: visit.visitorName,
      detail: "Expected",
      right: timeAtGate(visit.expectedFrom || visit.loggedAt),
      at: new Date(visit.loggedAt).getTime(),
    }),
  );

  inside.forEach((visit) =>
    rows.push({
      id: `i-${visit.id}`,
      kind: "gate",
      name: visit.visitorName,
      detail: "Inside",
      right: timeAtGate(visit.enteredAt || visit.loggedAt),
      at: new Date(visit.loggedAt).getTime(),
    }),
  );

  notices.slice(0, 4).forEach((notice) =>
    rows.push({
      id: `n-${notice._id}`,
      kind: "notice",
      name: notice.title,
      detail: notice.postedBy || "Office",
      right: timeAgo(notice.date),
      at: new Date(notice.date).getTime(),
    }),
  );

  paid.slice(0, 6).forEach((payment) =>
    rows.push({
      id: `p-${payment._id}`,
      kind: "receipt",
      name: paymentLabel(payment),
      detail: paymentMethodLabel(payment) || "Paid",
      right: money(payment.amount),
      tone: "paid",
      at: new Date(payment.paidDate || payment.createdAt || 0).getTime(),
      payment,
    }),
  );

  earlier.slice(0, 4).forEach((visit) =>
    rows.push({
      id: `h-${visit.id}`,
      kind: "gate",
      name: visit.visitorName,
      detail: visit.statusLabel,
      right: timeAtGate(visit.loggedAt),
      at: new Date(visit.loggedAt).getTime(),
    }),
  );

  /* Anything still wanting an answer floats; the rest is newest first. */
  const weight = (row) => (row.tone === "urgent" ? 2 : row.tone === "due" ? 1 : 0);
  return rows.sort((a, b) => weight(b) - weight(a) || b.at - a.at);
}

function WalletHome({
  data,
  gate,
  notices,
  pendingTotal,
  setPage,
  onAnswerGate,
  onDecide,
  onPay,
  busy,
  downloadReceipt,
  receiptBusyId,
}) {
  const atGate = gate.atGate || [];
  const expected = gate.expected || [];
  const inside = gate.inside || [];
  const earlier = gate.earlier || [];
  const paid = data?.paid || [];

  const rows = buildActivity({
    atGate,
    expected,
    inside,
    earlier,
    notices,
    paid,
    pendingTotal,
  });

  const [rupees, paise] = money(pendingTotal).replace("₹", "").split(".");

  return (
    <div className="wallet">
      {/* The card edge the reference carries off the right of the screen. Here
          it is the flat's own card — three bands in the society's colours,
          cropped by the canvas so it reads as an object continuing past it. */}
      <div className="flat-card" aria-hidden="true">
        <span className="flat-card-band" />
        <span className="flat-card-band" />
        <span className="flat-card-band" />
      </div>

      <header className="wallet-top">
        <span className="wallet-flat">{data?.flatNumber || "--"}</span>
        <button
          className="wallet-bell"
          onClick={() => setPage("notices")}
          type="button"
          aria-label="Notices"
        >
          <Bell aria-hidden="true" size={18} strokeWidth={2.2} />
          {notices.length > 0 && <span className="wallet-dot" />}
        </button>
      </header>

      <p className="wallet-label">{pendingTotal > 0 ? "Outstanding" : "Settled"}</p>
      <p className="wallet-balance">
        <span className="wallet-currency">₹</span>
        {rupees}
        {paise && <span className="wallet-paise">.{paise}</span>}
      </p>

      <div className="wallet-actions">
        <button className="wallet-pill is-primary" onClick={onPay} disabled={pendingTotal <= 0} type="button">
          <WalletCards aria-hidden="true" size={16} strokeWidth={2.4} />
          Pay
        </button>
        <button className="wallet-pill" onClick={() => setPage("money")} type="button">
          <ReceiptText aria-hidden="true" size={16} strokeWidth={2.4} />
          Receipts
        </button>
      </div>

      {atGate.length > 0 && (
        <button className="wallet-gate" onClick={() => onAnswerGate(atGate[0])} type="button">
          <span>
            <strong>
              {atGate.length === 1 ? atGate[0].visitorName : `${atGate.length} at the gate`}
            </strong>
            <small>{atGate.length === 1 ? atGate[0].purposeLabel : "Waiting on you"}</small>
          </span>
          <FaceStack people={atGate.map((v) => ({ id: v.id, name: v.visitorName }))} />
        </button>
      )}

      <section className="wallet-sheet">
        <div className="wallet-sheet-head">
          <h2>Activity</h2>
          <button className="text-button inline" onClick={() => setPage("money")} type="button">
            All
          </button>
        </div>

        {rows.length === 0 && <p className="wallet-empty">Nothing yet.</p>}

        <ul className="wallet-rows">
          {rows.map((row) => (
            <li className="wallet-row" key={row.id}>
              <span className={`wallet-icon tone-${row.tone || "plain"}`} aria-hidden="true">
                <Icon name={ACTIVITY_ICON[row.kind]} size={16} />
                {row.tone && <i className="wallet-status" />}
              </span>

              <span className="wallet-row-body">
                <strong>{row.name}</strong>
                <small>{row.detail}</small>
              </span>

              {row.kind === "gate" && row.tone === "urgent" ? (
                /* Tick and cross decide it here. Two taps to answer a doorbell
                   was one too many; the sheet is still there from the card
                   above for anyone who wants the visitor's full details. */
                <span className="wallet-decide">
                  <button
                    className="decide-key is-yes"
                    onClick={() => onDecide(row.visit.id, true)}
                    disabled={busy}
                    type="button"
                    aria-label={`Let ${row.visit.visitorName} in`}
                  >
                    <Check aria-hidden="true" size={18} strokeWidth={3} />
                  </button>
                  <button
                    className="decide-key is-no"
                    onClick={() => onDecide(row.visit.id, false)}
                    disabled={busy}
                    type="button"
                    aria-label={`Turn ${row.visit.visitorName} away`}
                  >
                    <X aria-hidden="true" size={18} strokeWidth={3} />
                  </button>
                </span>
              ) : row.kind === "receipt" ? (
                <span className="wallet-row-right">
                  <span className="is-paid">{row.right}</span>
                  <ReceiptButton
                    payment={row.payment}
                    downloadReceipt={downloadReceipt}
                    busyId={receiptBusyId}
                  />
                </span>
              ) : (
                <span className={`wallet-row-right${row.tone === "due" ? " is-due" : ""}`}>
                  {row.right}
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function TodayFeed({
  data,
  gate,
  notices,
  pendingTotal,
  setPage,
  onAnswerGate,
  onPay,
  downloadReceipt,
  receiptBusyId,
  refreshing,
}) {
  const atGate = gate.atGate || [];
  const expected = gate.expected || [];
  const lastPaid = (data?.paid || [])[0] || null;
  const paidTotal = paymentTotal(data?.paid || [], "paid");
  const currentCount = (data?.current || []).filter((payment) => payment.status !== "paid").length;

  const items = buildTodayFeed({ atGate, expected, pendingTotal, notices, lastPaid });

  return (
    <>
      <p className="feed-greeting">
        Flat {data?.flatNumber || "--"}
        {data?.name ? ` · ${data.name}` : ""}
      </p>

      {/* The three figures the old dashboard showed as cards. Nothing was
          dropped in the move to a feed — they are a summary strip now, which
          is what the reference does with its spending line. */}
      <section className="summary-strip">
        <button className="summary-cell" onClick={() => setPage("money")} type="button">
          <span>Outstanding</span>
          <strong>{money(pendingTotal)}</strong>
        </button>
        <button className="summary-cell" onClick={() => setPage("money")} type="button">
          <span>Current dues</span>
          <strong>{currentCount}</strong>
        </button>
        <button className="summary-cell" onClick={() => setPage("money")} type="button">
          <span>Paid</span>
          <strong>{money(paidTotal)}</strong>
        </button>
      </section>

      {items.length === 0 && !refreshing && (
        <EmptyState
          title="Nothing needs you"
          text="No visitors at the gate, nothing owed, and no new notices."
        />
      )}

      <section className="feed">
        {items.map((item) => (
          <article className={`feed-card tone-${item.tone}`} key={item.id}>
            <span className="feed-icon" aria-hidden="true">
              {item.pinned ? <Pin size={16} strokeWidth={2.4} /> : <Icon name={item.icon} size={16} />}
            </span>

            <div className="feed-body">
              <strong>{item.title}</strong>
              {item.meta && <p>{item.meta}</p>}
              {item.stamp && <span>{item.stamp}</span>}

              {item.kind === "gate" && (
                <button
                  className="primary-button slim feed-action"
                  onClick={() => onAnswerGate(item.visit)}
                  type="button"
                >
                  Answer
                </button>
              )}

              {item.kind === "money" && (
                <button
                  className="primary-button slim feed-action"
                  onClick={onPay}
                  type="button"
                >
                  Pay now
                </button>
              )}

              {item.kind === "notice" && notices.length > 3 && (
                <button className="text-button inline" onClick={() => setPage("notices")} type="button">
                  All notices
                </button>
              )}

              {item.kind === "receipt" && (
                <ReceiptButton
                  payment={item.payment}
                  downloadReceipt={downloadReceipt}
                  busyId={receiptBusyId}
                />
              )}
            </div>
          </article>
        ))}
      </section>
    </>
  );
}

/**
 * Bills to pay, as rows.
 *
 * Each used to be a card carrying its own kicker, its own big figure, a line
 * of explanation and an inline amount box — four bills meant four of those
 * stacked down the screen, each restating what the screen already said.
 *
 * A row names the bill and shows what it costs. Tapping it opens the keypad
 * for that bill, so paying one named month is still a thing you can do; it is
 * the same sheet the Pay button opens, just aimed at one row.
 */
function OwnerPayments({ payments, emptyTitle, onPayOne, setPage, hideBack = false }) {
  const payable = payments.filter((payment) => payment.status !== "paid");

  return (
    <>
      {!hideBack && (
        <div className="quick-actions">
          <BackButton onClick={() => setPage("dashboard")} />
        </div>
      )}

      <ul className="wallet-rows">
        {payable.map((payment) => (
          <Row
            key={payment._id}
            icon="payment"
            tone="due"
            name={paymentLabel(payment)}
            detail="Due"
            action={
              <button
                className="wallet-answer"
                onClick={() => onPayOne(payment)}
                type="button"
              >
                {money(payment.amount)}
              </button>
            }
          />
        ))}
      </ul>

      {payable.length === 0 && <p className="wallet-empty">{emptyTitle}</p>}
    </>
  );
}

function ReceiptButton({ payment, downloadReceipt, busyId }) {
  const busy = busyId === payment._id;

  return (
    <button
      className="secondary-button slim receipt-button"
      disabled={busy}
      onClick={() => downloadReceipt(payment)}
      type="button"
    >
      <Download aria-hidden="true" size={15} strokeWidth={2.4} />
      {busy ? "Preparing..." : "Receipt"}
    </button>
  );
}

function OwnerHistory({ paid, setPage, downloadReceipt, receiptBusyId, hideBack = false }) {
  return (
    <>
      {!hideBack && (
        <div className="quick-actions">
          <BackButton onClick={() => setPage("dashboard")} />
        </div>
      )}
      <section className="list-grid">
        {(paid || []).map((payment) => {
          const methodLabel = paymentMethodLabel(payment);

          return (
            <article className="payment-row" key={payment._id}>
              <div>
                <strong>
                  {paymentLabel(payment)}
                </strong>
                <span>Maintenance receipt</span>
              </div>
              <div>
                <strong>{money(payment.amount)}</strong>
                <span className="status-pill success">{methodLabel ? `Paid · ${methodLabel}` : "Paid"}</span>
                <ReceiptButton
                  payment={payment}
                  downloadReceipt={downloadReceipt}
                  busyId={receiptBusyId}
                />
              </div>
            </article>
          );
        })}
      </section>
      {(paid || []).length === 0 && <EmptyState title="No receipts available" />}
    </>
  );
}

/**
 * The resident's account, built like the profile screen Tahir picked: a light
 * panel carrying the name at poster size, then a dark panel holding the
 * figures and the rows.
 *
 * Everything the old screen did, it still does — the name, the flat, the phone
 * and email, editing, support, the balance and signing out. What changed is
 * that the name is the screen rather than a heading on a card, and the
 * contact details are rows you can act on rather than two lines of grey text.
 */
function OwnerProfile({ data, profileDue, setPage, logout }) {
  const name = data?.name || "Resident";
  const initial = name.trim().charAt(0).toUpperCase();
  const paid = data?.paid || [];
  const paidTotal = paymentTotal(paid, "paid");
  const settled = profileDue <= 0;

  return (
    <div className="profile">
      <section className="profile-head">
        <span className="profile-chip" aria-hidden="true">{initial}</span>

        <h2 className="profile-name">{name}</h2>
        <p className="profile-flat">Flat {data?.flatNumber || "--"}</p>

        <div className="profile-pills">
          <span className={`profile-state${settled ? " is-settled" : ""}`}>
            {settled ? "ALL SETTLED" : `${money(profileDue)} DUE`}
          </span>

          <button
            className="profile-dot"
            onClick={() => setPage("editProfile")}
            type="button"
            aria-label="Edit account"
          >
            <Edit3 aria-hidden="true" size={16} strokeWidth={2.4} />
          </button>
          <button
            className="profile-dot"
            onClick={() => setPage("support")}
            type="button"
            aria-label="Support"
          >
            <MessageCircle aria-hidden="true" size={16} strokeWidth={2.4} />
          </button>
        </div>

        {/* Stands in for the photograph the reference bleeds off the right —
            a monogram, since a society has no portrait of its residents. */}
        <span className="profile-monogram" aria-hidden="true">{initial}</span>
      </section>

      <section className="profile-body">
        <h3 className="profile-section">Your record</h3>
        <div className="profile-figures">
          <article className="profile-figure">
            <strong>{money(paidTotal)}</strong>
            <span>Paid</span>
          </article>
          <article className="profile-figure">
            <strong>{paid.length}</strong>
            <span>Receipts</span>
          </article>
          <article className="profile-figure">
            <strong>{money(profileDue)}</strong>
            <span>Due</span>
          </article>
        </div>

        <div className="profile-section-head">
          <h3 className="profile-section">Details</h3>
          <button className="text-button inline" onClick={() => setPage("editProfile")} type="button">
            Edit
          </button>
        </div>

        <ul className="profile-rows">
          <li className="profile-row">
            <span className="profile-row-icon" aria-hidden="true">
              <Phone size={16} strokeWidth={2.3} />
            </span>
            <span className="profile-row-body">
              <strong>{data?.phone || "Not added"}</strong>
              <small>Phone</small>
            </span>
          </li>
          <li className="profile-row">
            <span className="profile-row-icon" aria-hidden="true">
              <Mail size={16} strokeWidth={2.3} />
            </span>
            <span className="profile-row-body">
              <strong>{data?.email || "Not added"}</strong>
              <small>Email</small>
            </span>
          </li>
          <li className="profile-row">
            <span className="profile-row-icon" aria-hidden="true">
              <MessageCircle size={16} strokeWidth={2.3} />
            </span>
            <span className="profile-row-body">
              <strong>Raise a request</strong>
              <small>Something needs fixing</small>
            </span>
            <button
              className="profile-go"
              onClick={() => setPage("support")}
              type="button"
              aria-label="Raise a request"
            >
              <ArrowLeft aria-hidden="true" size={16} strokeWidth={2.6} />
            </button>
          </li>
        </ul>

        <button className="profile-signout" onClick={logout} type="button">
          <LogOut aria-hidden="true" size={17} strokeWidth={2.4} />
          Sign out
        </button>
      </section>
    </div>
  );
}

function EditProfile({ phone, setPhone, email, setEmail, updateProfile, setPage }) {
  return (
    <section className="form-panel">
      <BackButton onClick={() => setPage("profile")} />
      <h2>Edit account</h2>
      <TextField label="Phone number" value={phone} onChange={setPhone} />
      <TextField label="Email address" value={email} onChange={setEmail} />
      <button className="primary-button" onClick={updateProfile} type="button">
        <CheckCircle2 aria-hidden="true" size={18} strokeWidth={2.3} />
        Save changes
      </button>
    </section>
  );
}

// Shown instead of the dashboard when a resident is still on the flat-number
// password they were given. There is deliberately no way past it except
// setting a password, or logging out.
function FirstPasswordScreen({
  needsCurrent,
  currentPassword,
  setCurrentPassword,
  newPassword,
  setNewPassword,
  confirmPassword,
  setConfirmPassword,
  submit,
  busy,
  logout,
}) {
  return (
    <main className="auth-screen single">
      <section className="auth-card">
        <Brand />
        <h2>Create your password</h2>
        <p className="muted">
          Your account still uses the flat number you signed in with. Choose a
          private password to finish setting up your account.
        </p>

        {needsCurrent && (
          <TextField
            label="Current password"
            type="password"
            value={currentPassword}
            onChange={setCurrentPassword}
            placeholder="Your flat number"
          />
        )}

        <TextField
          label="New password"
          type="password"
          value={newPassword}
          onChange={setNewPassword}
          placeholder="At least 8 characters"
        />
        <TextField
          label="Confirm new password"
          type="password"
          value={confirmPassword}
          onChange={setConfirmPassword}
        />

        <button className="primary-button" disabled={busy} onClick={submit} type="button">
          <ShieldCheck aria-hidden="true" size={18} strokeWidth={2.3} />
          Save and continue
        </button>

        <button className="text-button" onClick={logout} type="button">
          Sign out instead
        </button>
      </section>
    </main>
  );
}

/**
 * The office's account, built on the same shape as a resident's: a light panel
 * with the name at poster size, then a dark panel with the figures and rows.
 *
 * Two screens doing the same job in two different shapes is how an app starts
 * looking like several apps. What is kept apart is what genuinely differs —
 * the office can change its own password here, which a resident cannot.
 */
function AdminAccount({
  profile,
  phone,
  setPhone,
  email,
  setEmail,
  saveProfile,
  currentPassword,
  setCurrentPassword,
  newPassword,
  setNewPassword,
  changePassword,
  busy,
  setPage,
  logout,
  memberCount = 0,
  outstanding = 0,
  collected = 0,
}) {
  const name = profile?.name || "Society office";
  const initial = name.trim().charAt(0).toUpperCase();
  const [editing, setEditing] = useState(false);
  const [changing, setChanging] = useState(false);

  return (
    <div className="profile">
      <section className="profile-head">
        <span className="profile-chip" aria-hidden="true">{initial}</span>

        <h2 className="profile-name">{name}</h2>
        <p className="profile-flat">Management login · {profile?.flatNumber || "--"}</p>

        <div className="profile-pills">
          <span className="profile-state is-settled">OFFICE</span>
          <button
            className="profile-dot"
            onClick={() => setEditing((v) => !v)}
            type="button"
            aria-label="Edit contact details"
          >
            <Edit3 aria-hidden="true" size={16} strokeWidth={2.4} />
          </button>
          <button
            className="profile-dot"
            onClick={() => setChanging((v) => !v)}
            type="button"
            aria-label="Change password"
          >
            <Lock aria-hidden="true" size={16} strokeWidth={2.4} />
          </button>
        </div>

        <span className="profile-monogram" aria-hidden="true">{initial}</span>
      </section>

      <section className="profile-body">
        <h3 className="profile-section">The society</h3>
        <div className="profile-figures">
          <article className="profile-figure">
            <strong>{memberCount}</strong>
            <span>Flats</span>
          </article>
          <article className="profile-figure">
            <strong>{money(collected)}</strong>
            <span>Collected</span>
          </article>
          <article className="profile-figure">
            <strong>{money(outstanding)}</strong>
            <span>Owed</span>
          </article>
        </div>

        <div className="profile-section-head">
          <h3 className="profile-section">Details</h3>
          <button className="text-button inline" onClick={() => setEditing((v) => !v)} type="button">
            {editing ? "Close" : "Edit"}
          </button>
        </div>

        {editing ? (
          <section className="form-panel profile-form">
            <TextField label="Phone number" value={phone} onChange={setPhone} />
            <TextField label="Email address" value={email} onChange={setEmail} />
            <p className="muted">
              Keep an email here — it is what the password reset link is sent to.
            </p>
            <button className="primary-button" disabled={busy} onClick={saveProfile} type="button">
              <CheckCircle2 aria-hidden="true" size={18} strokeWidth={2.3} />
              Save changes
            </button>
          </section>
        ) : (
          <ul className="profile-rows">
            <li className="profile-row">
              <span className="profile-row-icon" aria-hidden="true">
                <Phone size={16} strokeWidth={2.3} />
              </span>
              <span className="profile-row-body">
                <strong>{profile?.phone || "Not added"}</strong>
                <small>Phone</small>
              </span>
            </li>
            <li className="profile-row">
              <span className="profile-row-icon" aria-hidden="true">
                <Mail size={16} strokeWidth={2.3} />
              </span>
              <span className="profile-row-body">
                <strong>{profile?.email || "Not added"}</strong>
                <small>Email · where a reset link goes</small>
              </span>
            </li>
          </ul>
        )}

        <div className="profile-section-head">
          <h3 className="profile-section">Password</h3>
          <button className="text-button inline" onClick={() => setChanging((v) => !v)} type="button">
            {changing ? "Close" : "Change"}
          </button>
        </div>

        {changing && (
          <section className="form-panel profile-form">
            <TextField
              label="Current password"
              type="password"
              value={currentPassword}
              onChange={setCurrentPassword}
            />
            <TextField
              label="New password"
              type="password"
              value={newPassword}
              onChange={setNewPassword}
              placeholder="At least 8 characters"
            />
            <button className="primary-button" disabled={busy} onClick={changePassword} type="button">
              <ShieldCheck aria-hidden="true" size={18} strokeWidth={2.3} />
              Update password
            </button>
          </section>
        )}

        <button className="profile-signout" onClick={logout} type="button">
          <LogOut aria-hidden="true" size={17} strokeWidth={2.4} />
          Sign out
        </button>
      </section>
    </div>
  );
}

function SupportScreen({ complaint, setComplaint, submitComplaint, setPage }) {
  return (
    <section className="form-panel">
      <BackButton onClick={() => setPage("profile")} />
      <h2>Support request</h2>
      <TextareaField
        label="Request details"
        value={complaint}
        onChange={setComplaint}
        placeholder="Describe what you need help with"
      />
      <button className="primary-button" onClick={submitComplaint} type="button">
        <Send aria-hidden="true" size={18} strokeWidth={2.3} />
        Submit request
      </button>
    </section>
  );
}

export default function SocietyApp() {
  const [token, setToken] = useState(null);
  const [role, setRole] = useState(null);
  const [page, setPage] = useState("landing");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState(null);
  const [payments, setPayments] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [notices, setNotices] = useState([]);
  const [adminNotices, setAdminNotices] = useState([]);

  // The gate. `gate` is the resident's own flat, `board` is the guard's screen,
  // `register` is the admin's day.
  const [gate, setGate] = useState({});
  const [board, setBoard] = useState({});
  const [register, setRegister] = useState(null);
  const [guards, setGuards] = useState([]);
  const [registerDay, setRegisterDay] = useState("");
  const [moneyTab, setMoneyTab] = useState("owing");
  const [adminMoneyTab, setAdminMoneyTab] = useState("overdue");
  // The visitor currently being answered in the sheet, from any screen.
  const [sheetVisit, setSheetVisit] = useState(null);
  const [paySheetOpen, setPaySheetOpen] = useState(false);
  // Which bill the keypad is aimed at. null means the whole outstanding total.
  const [payTarget, setPayTarget] = useState(null);
  const [arriveOutcome, setArriveOutcome] = useState(null);
  const [toast, setToast] = useState({ message: "", type: "success" });
  const [runtimeRazorpayKey, setRuntimeRazorpayKey] = useState("");

  const [authMode, setAuthMode] = useState("login");
  const [flat, setFlat] = useState("");
  const [password, setPassword] = useState("");
  const [resetEmail, setResetEmail] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [verifyEmailOtp, setVerifyEmailOtp] = useState("");
  const [verificationEmail, setVerificationEmail] = useState("");

  const [memberDraft, setMemberDraft] = useState({
    name: "",
    flatNumber: "",
    area: "",
    phone: "",
    email: "",
  });
  const [editMemberData, setEditMemberData] = useState(null);
  const [dueTarget, setDueTarget] = useState(null);
  const [chargeMode, setChargeMode] = useState("monthly");
  const [fromMonth, setFromMonth] = useState("");
  const [toMonth, setToMonth] = useState("");
  const [year, setYear] = useState("");
  const [customChargeAmount, setCustomChargeAmount] = useState("");
  const [customChargeRemark, setCustomChargeRemark] = useState("");

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [sortType, setSortType] = useState("none");
  const [historyFilters, setHistoryFilters] = useState({
    search: "",
    status: "all",
    sort: "none",
    month: "",
    year: "",
    fromMonth: "",
    toMonth: "",
  });
  const [excelFlat, setExcelFlat] = useState("");
  const [exportDates, setExportDates] = useState({ from: "", to: "" });
  const [pendingPdfBusy, setPendingPdfBusy] = useState(false);
  const [sweep, setSweep] = useState(null);
  const [sweepBusy, setSweepBusy] = useState(false);

  const [editPhone, setEditPhone] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [complaint, setComplaint] = useState("");

  const [adminProfile, setAdminProfile] = useState(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [changedPassword, setChangedPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [mustChangePassword, setMustChangePassword] = useState(false);

  const notify = useCallback((message, type = "success") => {
    setToast({ message, type });
    window.setTimeout(() => setToast({ message: "", type: "success" }), 3200);
  }, []);

  const logout = useCallback(() => {
    localStorage.clear();
    setToken(null);
    setRole(null);
    setData(null);
    setPage("landing");
    setAuthMode("login");
  }, []);

  const loadComplaints = useCallback(async () => {
    if (!token) return;
    const response = await apiRequest("/complaints", { token });
    setComplaints(Array.isArray(response) ? response : []);
  }, [token]);

  // Residents see the live ones; admins also see what has expired so they
  // can clear it out. A failure here must never block the dashboard, so the
  // list just stays empty.
  const loadNotices = useCallback(async () => {
    if (!token) return;

    try {
      const response = await apiRequest("/notices", { token });
      setNotices(Array.isArray(response) ? response : []);
    } catch {
      setNotices([]);
    }
  }, [token]);

  const loadAdminNotices = useCallback(async () => {
    if (!token) return;

    try {
      const response = await apiRequest("/admin/notices", { token });
      setAdminNotices(Array.isArray(response) ? response : []);
    } catch {
      setAdminNotices([]);
    }
  }, [token]);

  // ======================================================= THE GATE
  // Every loader swallows its own failure. A visitor is standing at a barrier;
  // a screen that shows a stale list beats one that shows an error.

  const loadMyVisitors = useCallback(async () => {
    if (!token) return;

    try {
      const response = await apiRequest("/my-visitors", { token });
      setGate(response && response.success ? response : {});
    } catch {
      /* keep whatever was last on screen */
    }
  }, [token]);

  const loadBoard = useCallback(async () => {
    if (!token) return;

    try {
      const response = await apiRequest("/gate/board", { token });
      setBoard(response && response.success ? response : {});
    } catch {
      /* keep whatever was last on screen */
    }
  }, [token]);

  const loadRegister = useCallback(async () => {
    if (!token) return;

    try {
      const query = registerDay ? `?day=${registerDay}` : "";
      const response = await apiRequest(`/gate/register${query}`, { token });
      setRegister(response && response.success ? response : null);
      const guardList = await apiRequest("/gate/guards", { token });
      setGuards(guardList && Array.isArray(guardList.guards) ? guardList.guards : []);
    } catch {
      /* keep whatever was last on screen */
    }
  }, [registerDay, token]);

  const decideVisitor = useCallback(
    async (visitId, allow) => {
      setBusy(true);
      try {
        await apiRequest("/my-visitors/decide", { method: "POST", token, body: { visitId, allow } });
        notify(allow ? "Let in. The guard has been told." : "Turned away. The guard has been told.");
        await loadMyVisitors();
        return true;
      } catch (error) {
        // A 409 here is usually somebody else in the flat answering first,
        // which is not a failure — so refresh and show what actually happened.
        notify(error.message || "Could not answer the gate", "error");
        await loadMyVisitors();
        return false;
      } finally {
        setBusy(false);
      }
    },
    [loadMyVisitors, notify, token],
  );

  const expectVisitor = useCallback(
    async ({ visitorName, visitorPhone, purpose, expectedFrom, expectedTo }) => {
      if (!visitorName || visitorName.trim().length < 2) {
        notify("Write who is coming. A first name is enough.", "error");
        return false;
      }

      setBusy(true);
      try {
        const response = await apiRequest("/my-visitors/expect", {
          method: "POST",
          token,
          body: {
            visitorName,
            visitorPhone,
            purpose,
            expectedFrom: expectedFrom || undefined,
            expectedTo: expectedTo || undefined,
          },
        });
        notify(response.message || "The gate has been told.");
        await loadMyVisitors();
        return true;
      } catch (error) {
        notify(error.message || "Could not tell the gate", "error");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [loadMyVisitors, notify, token],
  );

  const cancelExpected = useCallback(
    async (visitId) => {
      setBusy(true);
      try {
        await apiRequest("/my-visitors/cancel", { method: "POST", token, body: { visitId } });
        notify("Pass cancelled.");
        await loadMyVisitors();
        return true;
      } catch (error) {
        notify(error.message || "Could not cancel the pass", "error");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [loadMyVisitors, notify, token],
  );

  const logArrival = useCallback(
    async ({ flatNumber, visitorName, visitorPhone, purpose, company, vehicleNumber, partySize }) => {
      if (!flatNumber) {
        notify("Which flat are they visiting?", "error");
        return false;
      }
      if (!visitorName || visitorName.trim().length < 2) {
        notify("Write the visitor's name as they say it.", "error");
        return false;
      }

      setBusy(true);
      try {
        const response = await apiRequest("/gate/arrive", {
          method: "POST",
          token,
          body: {
            flatNumber,
            visitorName,
            visitorPhone,
            purpose,
            company,
            vehicleNumber,
            partySize: Number(partySize) || 1,
          },
        });
        setArriveOutcome({ headline: response.headline, detail: response.detail, hasApp: response.hasApp });
        await loadBoard();
        return true;
      } catch (error) {
        notify(error.message || "Could not log them at the gate", "error");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [loadBoard, notify, token],
  );

  const overrideVisit = useCallback(
    async (visitId, reason) => {
      setBusy(true);
      try {
        await apiRequest("/gate/override", { method: "POST", token, body: { visitId, reason } });
        notify("Let in. It is on today's register with your name.");
        await loadBoard();
        return true;
      } catch (error) {
        notify(error.message || "Could not let them in", "error");
        await loadBoard();
        return false;
      } finally {
        setBusy(false);
      }
    },
    [loadBoard, notify, token],
  );

  const markLeave = useCallback(
    async (visitId) => {
      setBusy(true);
      try {
        await apiRequest("/gate/leave", { method: "POST", token, body: { visitId } });
        await loadBoard();
        return true;
      } catch (error) {
        notify(error.message || "Could not mark them out", "error");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [loadBoard, notify, token],
  );

  const addGuard = useCallback(
    async ({ name, guardId, phone, password }) => {
      setBusy(true);
      try {
        const response = await apiRequest("/gate/add-guard", {
          method: "POST",
          token,
          body: { name, guardId, phone, password },
        });
        notify(response.message || "Guard added.");
        await loadRegister();
        return true;
      } catch (error) {
        notify(error.message || "Could not add the guard", "error");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [loadRegister, notify, token],
  );

  const loadData = useCallback(async () => {
    if (!token || !role) return;

    setRefreshing(true);
    try {
      if (role === "admin") {
        const members = await apiRequest("/members", { token });
        setData(Array.isArray(members) ? members : []);

        // "money" folds the old Payments tab in, so it needs the same data.
        if (page === "history" || page === "money") {
          const paymentData = await apiRequest("/all-payments", { token });
          setPayments(Array.isArray(paymentData) ? paymentData : []);
        }

        if (page === "complaints") {
          await loadComplaints();
        }

        if (page === "notices") {
          await loadAdminNotices();
        }

        if (page === "gateRegister") {
          await loadRegister();
        }

        if (page === "account") {
          const me = await apiRequest("/me", { token });
          setAdminProfile(me);
          setEditPhone(me?.phone || "");
          setEditEmail(me?.email || "");
        }
      }

      if (role === "owner") {
        const dashboard = await apiRequest("/my-dashboard", { token });
        setData(dashboard);
        setEditPhone(dashboard?.phone || "");
        setEditEmail(dashboard?.email || "");
        await loadNotices();
        // Always, not only on the gate screen: the home screen leads with
        // whoever is standing at the barrier.
        await loadMyVisitors();
      }

      // A guard sees the gate and nothing else, so there is only ever one thing to load.
      if (role === "guard") {
        await loadBoard();
      }
    } catch (error) {
      notify(error.message || "Unable to load data", "error");
    } finally {
      setRefreshing(false);
    }
  }, [
    loadAdminNotices,
    loadBoard,
    loadComplaints,
    loadMyVisitors,
    loadNotices,
    loadRegister,
    notify,
    page,
    role,
    token,
  ]);

  /**
   * While somebody is at the gate, the screen has to keep up without being refreshed.
   * Only polls on the screens where it matters, and stops the moment the tab is hidden —
   * a backgrounded phone waking the free-tier API every ten seconds helps nobody.
   */
  useEffect(() => {
    if (!token || !role) return undefined;

    const watching =
      (role === "owner" && (page === "dashboard" || page === "visitors")) ||
      (role === "guard" && page === "gateBoard");
    if (!watching) return undefined;

    const tick = () => {
      if (document.visibilityState !== "visible") return;
      if (role === "guard") loadBoard();
      else loadMyVisitors();
    };

    const id = window.setInterval(tick, 15000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [loadBoard, loadMyVisitors, page, role, token]);

  // Tapping the "someone is at the gate" notification lands here.
  useEffect(() => {
    if (role !== "owner") return;
    const screen = new URLSearchParams(window.location.search).get("screen");
    if (screen === "visitors") {
      setPage("visitors");
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [role]);

  useEffect(() => {
    // Start the API booting straight away — it may have been asleep, and the
    // first real request should not be the one paying for the cold start.
    wakeServer();

    const searchParams = new URLSearchParams(window.location.search);
    const linkResetToken = searchParams.get("resetToken");
    const linkResetEmail = searchParams.get("email");

    if (linkResetToken && linkResetEmail) {
      localStorage.removeItem("token");
      localStorage.removeItem("role");
      setToken(null);
      setRole(null);
      setResetToken(linkResetToken);
      setResetEmail(linkResetEmail);
      setNewPassword("");
      setAuthMode("resetLink");
      setPage("login");
      setLoading(false);
      return;
    }

    const savedToken = localStorage.getItem("token");
    const savedRole = localStorage.getItem("role");

    if (savedToken && savedRole) {
      setToken(savedToken);
      setRole(savedRole);
      // A guard has no dashboard — the gate is their whole app.
      setPage(savedRole === "guard" ? "gateBoard" : "dashboard");
      setMustChangePassword(localStorage.getItem("mustChangePassword") === "1");
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    if (!token || !role) return;
    loadData();
  }, [loadData, role, token]);

  useEffect(() => {
    if (document.getElementById("razorpay-checkout")) return;

    const script = document.createElement("script");
    script.id = "razorpay-checkout";
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    document.body.appendChild(script);
  }, []);

  const requestLogin = async () => {
    const options = {
      method: "POST",
      body: { flatNumber: flat.trim(), password },
      timeoutMs: COLD_START_TIMEOUT_MS,
    };

    try {
      return await apiRequest("/login", options);
    } catch (error) {
      if (!isColdStartError(error)) throw error;

      // The first attempt can die while the server is still coming up; the
      // second one lands on a warm instance.
      await wakeServer();
      return apiRequest("/login", options);
    }
  };

  const login = async () => {
    if (!flat.trim() || !password) {
      notify("Enter flat number and password", "error");
      return;
    }

    setBusy(true);
    // Sleeping server: say so rather than leaving the button spinning silently.
    const wakingNotice = window.setTimeout(
      () => notify("Waking up the server, this can take up to a minute..."),
      6000,
    );

    try {
      const response = await requestLogin();

      if (!response?.success) {
        if (response?.verificationRequired) {
          setVerificationEmail(response.email || "");
          setVerifyEmailOtp("");
          setAuthMode("emailVerify");
          notify(response.message || "Verify your email before signing in");
          return;
        }

        notify("Wrong flat number or password", "error");
        return;
      }

      localStorage.setItem("token", response.token);
      localStorage.setItem("role", response.role);
      setToken(response.token);
      setRole(response.role);
      setPage(response.role === "guard" ? "gateBoard" : "dashboard");

      if (response.mustChangePassword) {
        // Survives a refresh, so the setup screen cannot be skipped by
        // reloading the page.
        localStorage.setItem("mustChangePassword", "1");
        setMustChangePassword(true);
        return;
      }

      notify("Signed in successfully");
    } catch (error) {
      notify(
        isColdStartError(error)
          ? "Server did not respond in time. Please try again in a minute."
          : error.message || "Sign in failed",
        "error",
      );
    } finally {
      window.clearTimeout(wakingNotice);
      setBusy(false);
    }
  };

  const verifyEmail = async () => {
    if (!flat.trim() || !verifyEmailOtp.trim()) {
      notify("Enter the email OTP", "error");
      return;
    }

    setBusy(true);
    try {
      const response = await apiRequest("/verify-email", {
        method: "POST",
        body: {
          flatNumber: flat.trim(),
          otp: verifyEmailOtp.trim(),
        },
      });

      if (!response?.success) {
        notify(response?.message || "Email verification failed", "error");
        return;
      }

      notify(response.message || "Email verified");
      setAuthMode("login");
      await login();
    } catch (error) {
      notify(error.message || "Email verification failed", "error");
    } finally {
      setBusy(false);
    }
  };

  const sendResetLink = async () => {
    if (!resetEmail.trim()) {
      notify("Enter email", "error");
      return;
    }

    setBusy(true);
    try {
      const message = await apiRequest("/send-reset-link", {
        method: "POST",
        responseType: "text",
        body: { email: resetEmail.trim() },
      });
      notify(message || "Password reset link sent");
      setAuthMode("resetSent");
    } catch (error) {
      notify(error.message || "Could not send reset link", "error");
    } finally {
      setBusy(false);
    }
  };

  const resetPasswordFromLink = async () => {
    if (!resetEmail.trim() || !resetToken || !newPassword) {
      notify("Open the reset link and enter a new password", "error");
      return;
    }

    setBusy(true);
    try {
      const message = await apiRequest("/reset-password", {
        method: "POST",
        responseType: "text",
        body: {
          email: resetEmail.trim(),
          token: resetToken,
          newPassword,
        },
      });
      notify(message || "Password updated");
      setResetToken("");
      setNewPassword("");
      setAuthMode("login");
      window.history.replaceState({}, "", window.location.pathname);
    } catch (error) {
      notify(error.message || "Could not reset password", "error");
    } finally {
      setBusy(false);
    }
  };

  const getRazorpayKey = async () => {
    if (runtimeRazorpayKey) return runtimeRazorpayKey;

    try {
      const config = await apiRequest("/payment-config", { token });
      const backendKey = config?.razorpayKeyId || "";

      if (backendKey) {
        setRuntimeRazorpayKey(backendKey);
        return backendKey;
      }
    } catch (error) {
      console.warn("Could not load backend payment config", error);
    }

    return RAZORPAY_KEY;
  };

  const payNow = async (payment, customAmount) => {
    const dueAmount = Number(payment?.amount || 0);
    const amountToPay = Number(customAmount ?? dueAmount);

    if (!payment?._id || !Number.isFinite(amountToPay) || amountToPay <= 0) {
      notify("Enter a valid payment amount", "error");
      return;
    }

    if (amountToPay > dueAmount) {
      notify(`Amount cannot exceed ${money(dueAmount)}`, "error");
      return;
    }

    if (!window.Razorpay) {
      notify("Payment system is still loading", "error");
      return;
    }

    try {
      const checkoutKey = await getRazorpayKey();

      if (!checkoutKey) {
        notify("Payment key is not configured", "error");
        return;
      }

      const order = await apiRequest("/create-order", {
        method: "POST",
        token,
        body: { amount: amountToPay, paymentId: payment._id },
      });

      const checkout = new window.Razorpay({
        key: checkoutKey,
        amount: order.amount,
        currency: order.currency || "INR",
        name: "New Town Society",
        description: payment.description || `${payment.month} ${payment.year} maintenance`,
        order_id: order.id,
        prefill: {
          name: data?.name || "",
          email: data?.email || "",
          contact: data?.phone || "",
        },
        theme: { color: "#0f766e" },
        handler: async (response) => {
          await apiRequest("/verify-payment", {
            method: "POST",
            token,
            body: {
              paymentId: payment._id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_signature: response.razorpay_signature,
              paidAmount: amountToPay,
            },
          });
          notify("Payment successful");
          await loadData();
        },
      });

      checkout.open();
    } catch (error) {
      notify(error.message || "Payment failed", "error");
    }
  };

  const sendReminder = async (memberId) => {
    try {
      const message = await apiRequest("/send-reminder", {
        method: "POST",
        token,
        responseType: "text",
        body: { memberId },
      });
      notify(message || "Reminder sent");
    } catch (error) {
      notify(error.message || "Reminder failed", "error");
    }
  };

  const addMember = async () => {
    const cleanDraft = {
      name: memberDraft.name.trim(),
      flatNumber: memberDraft.flatNumber.trim(),
      area: String(memberDraft.area).trim(),
      phone: memberDraft.phone.trim(),
      email: memberDraft.email.trim().toLowerCase(),
    };

    if (
      !cleanDraft.name ||
      !cleanDraft.flatNumber ||
      !cleanDraft.area ||
      !cleanDraft.phone ||
      !cleanDraft.email
    ) {
      notify("Please fill all resident details", "error");
      return;
    }

    if (!/^\S+@\S+\.\S+$/.test(cleanDraft.email)) {
      notify("Please enter a valid email address", "error");
      return;
    }

    try {
      const message = await apiRequest("/add-member", {
        method: "POST",
        token,
        responseType: "text",
        body: cleanDraft,
      });
      notify(message || "Resident added");
      setMemberDraft({ name: "", flatNumber: "", area: "", phone: "", email: "" });
      await loadData();
      setPage("members");
    } catch (error) {
      notify(error.message || "Resident could not be added", "error");
    }
  };

  const openEditMember = (member) => {
    setEditMemberData({
      _id: member._id,
      name: member.name || "",
      flatNumber: member.flatNumber || "",
      area: member.area || "",
      phone: member.phone || "",
      email: member.email || "",
    });
    setPage("editMember");
  };

  const updateMember = async () => {
    if (!editMemberData?._id) return;

    try {
      await apiRequest(`/member/${editMemberData._id}`, {
        method: "PUT",
        token,
        responseType: "text",
        body: editMemberData,
      });
      notify("Resident updated");
      await loadData();
      setPage("members");
    } catch (error) {
      notify(error.message || "Resident update failed", "error");
    }
  };

  const deleteMember = async (memberId) => {
    if (!window.confirm("Delete this resident?")) return;

    try {
      await apiRequest(`/member/${memberId}`, {
        method: "DELETE",
        token,
        responseType: "text",
      });
      notify("Resident deleted");
      await loadData();
    } catch (error) {
      notify(error.message || "Delete failed", "error");
    }
  };

  const recordCashPayment = async (payment) => {
    if (!payment?._id) {
      notify("Due not found", "error");
      return;
    }

    const dueAmount = Number(payment.amount || 0);
    const enteredAmount = window.prompt(
      `Cash received for ${paymentLabel(payment)}. Maximum ${money(dueAmount)}`,
      String(dueAmount)
    );

    if (enteredAmount === null) return;

    const cashAmount = Number(String(enteredAmount).replace(/,/g, "").trim());

    if (!Number.isFinite(cashAmount) || cashAmount <= 0) {
      notify("Enter a valid cash amount", "error");
      return;
    }

    if (cashAmount > dueAmount) {
      notify("Cash amount cannot exceed the due amount", "error");
      return;
    }

    if (!window.confirm(`Record cash received: ${money(cashAmount)} for ${paymentLabel(payment)}?`)) return;

    try {
      const message = await apiRequest("/record-cash-payment", {
        method: "POST",
        token,
        responseType: "text",
        body: { paymentId: payment._id, amount: cashAmount },
      });
      notify(message || "Cash payment recorded");
      await loadData();
    } catch (error) {
      notify(error.message || "Cash payment could not be recorded", "error");
    }
  };

  const deleteDue = async (payment) => {
    if (!payment?._id) {
      notify("Due not found", "error");
      return;
    }

    if (!window.confirm(`Delete ${paymentLabel(payment)} due for ${money(payment.amount)}?`)) return;

    try {
      const message = await apiRequest(`/due/${payment._id}`, {
        method: "DELETE",
        token,
        responseType: "text",
      });
      notify(message || "Due deleted");
      await loadData();
    } catch (error) {
      notify(error.message || "Due could not be deleted", "error");
    }
  };

  const [receiptBusyId, setReceiptBusyId] = useState(null);

  // The same PDF the resident is emailed when they pay, fetched on demand so
  // an old receipt is never more than a tap away.
  const downloadReceipt = async (payment) => {
    if (!payment?._id) return;

    setReceiptBusyId(payment._id);
    try {
      const blob = await apiRequest(`/receipt/${payment._id}`, {
        token,
        responseType: "blob",
      });
      downloadFile(blob, `receipt-${paymentLabel(payment).replace(/\s+/g, "-")}.pdf`);
    } catch (error) {
      notify(error.message || "Receipt could not be downloaded", "error");
    } finally {
      setReceiptBusyId(null);
    }
  };

  const postNotice = async ({ title, message, expiresAt, pinned }) => {
    if (!title.trim() || !message.trim()) {
      notify("Give the notice a title and a message", "error");
      return false;
    }

    setBusy(true);
    try {
      await apiRequest("/admin/notice", {
        method: "POST",
        token,
        body: {
          title,
          message,
          pinned,
          // The date input gives a plain day; treat it as end of that day so
          // a notice set to hide "on the 10th" still shows all through it.
          expiresAt: expiresAt ? `${expiresAt}T23:59:59` : null,
        },
      });
      notify("Notice posted");
      await loadAdminNotices();
      return true;
    } catch (error) {
      notify(error.message || "Notice could not be posted", "error");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const toggleNoticePin = async (notice) => {
    setBusy(true);
    try {
      await apiRequest(`/admin/notice/${notice._id}`, {
        method: "PUT",
        token,
        body: { pinned: !notice.pinned },
      });
      notify(notice.pinned ? "Notice unpinned" : "Notice pinned to the top");
      await loadAdminNotices();
    } catch (error) {
      notify(error.message || "Notice could not be updated", "error");
    } finally {
      setBusy(false);
    }
  };

  const removeNotice = async (notice) => {
    if (!window.confirm(`Remove the notice "${notice.title}"?`)) return;

    setBusy(true);
    try {
      await apiRequest(`/admin/notice/${notice._id}`, {
        method: "DELETE",
        token,
      });
      notify("Notice removed");
      await loadAdminNotices();
    } catch (error) {
      notify(error.message || "Notice could not be removed", "error");
    } finally {
      setBusy(false);
    }
  };

  const openDue = (member) => {
    setDueTarget(member);
    setChargeMode("monthly");
    setFromMonth("");
    setToMonth("");
    setYear("");
    setCustomChargeAmount("");
    setCustomChargeRemark("");
    setPage("addDue");
  };

  const addDue = async () => {
    const isCustomCharge = chargeMode === "custom";

    if (isCustomCharge) {
      const amount = Number(customChargeAmount || 0);
      const description = customChargeRemark.trim();

      if (!dueTarget?._id || !Number.isFinite(amount) || amount <= 0 || !description) {
        notify("Enter a valid amount and remarks", "error");
        return;
      }

      try {
        await apiRequest("/add-due", {
          method: "POST",
          token,
          responseType: "text",
          body: {
            memberId: dueTarget._id,
            amount,
            description,
            chargeType: "custom",
          },
        });
        notify("Custom charge added");
        setCustomChargeAmount("");
        setCustomChargeRemark("");
        await loadData();
        setPage("members");
      } catch (error) {
        notify(error.message || "Custom charge could not be added", "error");
      }

      return;
    }

    const start = monthIndex(fromMonth);
    const end = monthIndex(toMonth);
    const months = start >= 0 && end >= start ? end - start + 1 : 0;
    const amount = months * Number(dueTarget?.monthlyMaintenance || dueTarget?.area * 1.5 || 0);

    if (!dueTarget?._id || !amount || !year) {
      notify("Select a valid due range", "error");
      return;
    }

    try {
      await apiRequest("/add-due", {
        method: "POST",
        token,
        responseType: "text",
        body: {
          memberId: dueTarget._id,
          month: `${fromMonth} to ${toMonth}`,
          year,
          amount,
        },
      });
      notify("Maintenance charge added");
      await loadData();
      setPage("members");
    } catch (error) {
      notify(error.message || "Maintenance charge could not be added", "error");
    }
  };

  const exportHistory = async (filteredPayments) => {
    try {
      const blob = await apiRequest("/export-history", {
        method: "POST",
        token,
        responseType: "blob",
        body: filteredPayments,
      });
      downloadFile(blob, "history.xlsx");
    } catch (error) {
      notify(error.message || "Export failed", "error");
    }
  };

  const downloadExcel = async () => {
    try {
      const params = new URLSearchParams();
      if (exportDates.from) params.append("from", exportDates.from);
      if (exportDates.to) params.append("to", exportDates.to);
      if (excelFlat.trim()) params.append("flat", excelFlat.trim());

      const blob = await apiRequest(`/export?${params.toString()}`, {
        token,
        responseType: "blob",
      });
      downloadFile(blob, "report.xlsx");
    } catch (error) {
      notify(error.message || "Report export failed", "error");
    }
  };

  const downloadPendingPdf = async () => {
    setPendingPdfBusy(true);
    try {
      const blob = await apiRequest("/export-pending-pdf", {
        token,
        responseType: "blob",
      });
      downloadFile(blob, "pending-report.pdf");
    } catch (error) {
      notify(error.message || "Could not download pending report", "error");
    } finally {
      setPendingPdfBusy(false);
    }
  };

  // Read-only check: asks the server which payments were taken but never credited.
  const checkMissedPayments = async () => {
    setSweepBusy(true);
    try {
      const result = await apiRequest("/admin/reconcile-sweep?days=365", {
        token,
        timeoutMs: COLD_START_TIMEOUT_MS,
      });
      setSweep(result);
      const missed = (result?.items || []).filter((i) => i.status === "would_apply").length;
      notify(
        missed > 0
          ? `${missed} payment${missed === 1 ? "" : "s"} need crediting`
          : "All balances are up to date",
      );
    } catch (error) {
      notify(error.message || "Could not check payments", "error");
    } finally {
      setSweepBusy(false);
    }
  };

  const creditOnePayment = async (item, memberId) => {
    const who = item.flatNumber ? `flat ${item.flatNumber}` : "the chosen resident";
    const ok = window.confirm(
      `Credit ₹${item.amount} to ${who}?\n\nIt goes to their oldest unpaid due first. ` +
        `This money was already received by Razorpay, and the same payment cannot be credited twice.`,
    );
    if (!ok) return;

    setSweepBusy(true);
    try {
      const result = await apiRequest("/admin/credit-payment", {
        method: "POST",
        token,
        timeoutMs: COLD_START_TIMEOUT_MS,
        body: { razorpayPaymentId: item.razorpayPaymentId, memberId: memberId || undefined },
      });
      notify(`Credited ₹${result.amount} to flat ${result.flatNumber}`);
      loadData();
      await checkMissedPayments();
    } catch (error) {
      notify(error.message || "Could not credit that payment", "error");
    } finally {
      setSweepBusy(false);
    }
  };

  const applyMissedPayments = async () => {
    const missed = (sweep?.items || []).filter((i) => i.status === "would_apply");
    if (missed.length === 0) return;

    const ok = window.confirm(
      `Credit ${missed.length} payment${missed.length === 1 ? "" : "s"} and update ` +
        `those residents' balances?\n\nThis only credits money Razorpay has already ` +
        `received, and cannot double-credit anyone.`,
    );
    if (!ok) return;

    setSweepBusy(true);
    try {
      const result = await apiRequest("/admin/reconcile-sweep", {
        method: "POST",
        token,
        timeoutMs: COLD_START_TIMEOUT_MS,
        // Credit exactly the window that was just reviewed, so the list the
        // admin approved and the list that gets applied can never drift apart.
        body: { confirm: "APPLY", days: sweep?.days || 365 },
      });
      setSweep(result);
      const applied = (result?.items || []).filter((i) => i.status === "applied").length;
      notify(`Credited ${applied} payment${applied === 1 ? "" : "s"}`);
      loadData();
    } catch (error) {
      notify(error.message || "Could not update balances", "error");
    } finally {
      setSweepBusy(false);
    }
  };

  const updateProfile = async () => {
    try {
      await apiRequest("/update-profile", {
        method: "PUT",
        token,
        responseType: "text",
        body: {
          userId: data?._id || data?.user?._id,
          phone: editPhone,
          email: editEmail,
        },
      });
      notify("Account updated");
      await loadData();
      setPage("profile");
    } catch (error) {
      notify(error.message || "Account update failed", "error");
    }
  };

  const saveAdminProfile = async () => {
    setBusy(true);
    try {
      await apiRequest("/update-profile", {
        method: "PUT",
        token,
        responseType: "text",
        body: { phone: editPhone, email: editEmail },
      });
      const me = await apiRequest("/me", { token });
      setAdminProfile(me);
      notify("Account updated");
    } catch (error) {
      notify(error.message || "Account update failed", "error");
    } finally {
      setBusy(false);
    }
  };

  const completeFirstPassword = async () => {
    // After a refresh the login password is gone from memory, so ask for it.
    const current = password || currentPassword;

    if (!current) {
      notify("Enter your current password", "error");
      return;
    }

    if (changedPassword.length < 8) {
      notify("New password must be at least 8 characters", "error");
      return;
    }

    if (changedPassword !== confirmPassword) {
      notify("Both passwords must match", "error");
      return;
    }

    setBusy(true);
    try {
      await apiRequest("/change-password", {
        method: "POST",
        token,
        responseType: "text",
        body: { currentPassword: current, newPassword: changedPassword },
      });

      localStorage.removeItem("mustChangePassword");
      setMustChangePassword(false);
      setCurrentPassword("");
      setChangedPassword("");
      setConfirmPassword("");
      setPassword("");
      notify("Password saved. Welcome!");
    } catch (error) {
      notify(error.message || "Could not save password", "error");
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async () => {
    if (!currentPassword || !changedPassword) {
      notify("Enter your current and new password", "error");
      return;
    }

    if (changedPassword.length < 8) {
      notify("New password must be at least 8 characters", "error");
      return;
    }

    setBusy(true);
    try {
      await apiRequest("/change-password", {
        method: "POST",
        token,
        responseType: "text",
        body: { currentPassword, newPassword: changedPassword },
      });
      setCurrentPassword("");
      setChangedPassword("");
      notify("Password updated");
    } catch (error) {
      notify(error.message || "Could not update password", "error");
    } finally {
      setBusy(false);
    }
  };

  const submitComplaint = async () => {
    if (!complaint.trim()) {
      notify("Write your request details", "error");
      return;
    }

    try {
      const message = await apiRequest("/add-complaint", {
        method: "POST",
        token,
        responseType: "text",
        body: { message: complaint.trim() },
      });
      notify(message || "Request submitted");
      setComplaint("");
    } catch (error) {
      notify(error.message || "Request could not be submitted", "error");
    }
  };

  const openComplaints = async () => {
    setPage("complaints");
    try {
      await loadComplaints();
    } catch (error) {
      notify(error.message || "Could not load service requests", "error");
    }
  };

  const adminMembers = Array.isArray(data) ? data : [];
  const adminPayments = adminMembers
    .filter((member) => member.role === "owner")
    .flatMap((member) => member.payments || []);
  const adminCollected = paymentTotal(adminPayments, "paid");
  const adminOutstanding = paymentTotal(adminPayments, "pending");
  const ownerData = !Array.isArray(data) ? data : null;
  /* Was paymentTotal(ownerData?.due) alone, which left out the current month's
     charge: the account screen told a resident they were settled while the home
     screen showed the same ₹1,509 outstanding. One figure, one meaning. */
  const profileDue = useMemo(
    () =>
      paymentTotal(
        [...(ownerData?.current || []), ...(ownerData?.due || [])].filter(
          (payment) => payment.status !== "paid" && Number(payment.amount || 0) > 0,
        ),
        "pending",
      ),
    [ownerData],
  );

  // Current and overdue together — what the resident actually owes, which the
  // feed leads with and the Money screen collects.
  const ownerPayablePayment = useMemo(() => {
    const payable = [...(ownerData?.current || []), ...(ownerData?.due || [])].filter(
      (payment) => payment.status !== "paid" && Number(payment.amount || 0) > 0,
    );
    return payable[0] ? { ...payable[0], description: "Maintenance due payment" } : null;
  }, [ownerData]);

  const ownerPendingTotal = useMemo(
    () =>
      paymentTotal(
        [...(ownerData?.current || []), ...(ownerData?.due || [])].filter(
          (payment) => payment.status !== "paid" && Number(payment.amount || 0) > 0,
        ),
        "pending",
      ),
    [ownerData],
  );

  if (loading) {
    return <LoadingScreen />;
  }

  if (!token) {
    return (
      <>
        {page === "landing" ? (
          <OpeningScreen onStart={() => setPage("login")} />
        ) : (
          <AuthScreen
            authMode={authMode}
            setAuthMode={setAuthMode}
            setPage={setPage}
            flat={flat}
            setFlat={setFlat}
            password={password}
            setPassword={setPassword}
            resetEmail={resetEmail}
            setResetEmail={setResetEmail}
            newPassword={newPassword}
            setNewPassword={setNewPassword}
            verifyEmailOtp={verifyEmailOtp}
            setVerifyEmailOtp={setVerifyEmailOtp}
            verifyEmail={verifyEmail}
            verificationEmail={verificationEmail}
            login={login}
            sendResetLink={sendResetLink}
            resetPasswordFromLink={resetPasswordFromLink}
            busy={busy}
          />
        )}
        <Toast toast={toast} />
      </>
    );
  }

  if (mustChangePassword) {
    return (
      <>
        <FirstPasswordScreen
          needsCurrent={!password}
          currentPassword={currentPassword}
          setCurrentPassword={setCurrentPassword}
          newPassword={changedPassword}
          setNewPassword={setChangedPassword}
          confirmPassword={confirmPassword}
          setConfirmPassword={setConfirmPassword}
          submit={completeFirstPassword}
          busy={busy}
          logout={logout}
        />
        <Toast toast={toast} />
      </>
    );
  }

  const navItems = role === "admin" ? ADMIN_NAV : role === "guard" ? GUARD_NAV : OWNER_NAV;
  const title =
    role === "admin"
      ? ADMIN_TITLES[page] || "Management"
      : role === "guard"
        ? GUARD_TITLES[page] || "The gate"
        : OWNER_TITLES[page] || "Resident account";

  return (
    <>
      <AppShell
        title={title}
        page={page}
        setPage={setPage}
        navItems={navItems}
        bare={(role === "owner" && (page === "dashboard" || page === "profile")) || (role === "admin" && page === "account")}
        onLogout={logout}
        headerActions={
          role === "admin" ? (
            <>
              {/* Icon-only on a phone: two text pills beside a centred title
                  wrapped onto a second row and collided with it. */}
              <button className="bar-button" onClick={openComplaints} type="button" aria-label="Service requests">
                <Bell aria-hidden="true" size={18} strokeWidth={2.3} />
                <span>Requests</span>
              </button>
            </>
          ) : null
        }
      >
        {role === "admin" && page === "dashboard" && (
          <AdminDashboard
            members={adminMembers}
            setPage={setPage}
            openComplaints={openComplaints}
            refreshing={refreshing}
          />
        )}

        {role === "admin" && page === "members" && (
          <MembersScreen
            members={adminMembers}
            search={search}
            setSearch={setSearch}
            filter={filter}
            setFilter={setFilter}
            sortType={sortType}
            setSortType={setSortType}
            setPage={setPage}
            openDue={openDue}
            openEdit={openEditMember}
            deleteMember={deleteMember}
            sendReminder={sendReminder}
            recordCashPayment={recordCashPayment}
            deleteDue={deleteDue}
          />
        )}

        {role === "admin" && page === "addMember" && (
          <MemberForm
            title="Add resident"
            values={memberDraft}
            setValues={setMemberDraft}
            onSubmit={addMember}
            onBack={() => setPage("members")}
            submitLabel="Create resident"
          />
        )}

        {role === "admin" && page === "editMember" && (
          <MemberForm
            title="Edit resident"
            values={editMemberData || {}}
            setValues={setEditMemberData}
            onSubmit={updateMember}
            onBack={() => setPage("members")}
            submitLabel="Save changes"
          />
        )}

        {role === "admin" && page === "addDue" && (
          <AddDueScreen
            member={dueTarget}
            chargeMode={chargeMode}
            setChargeMode={setChargeMode}
            fromMonth={fromMonth}
            setFromMonth={setFromMonth}
            toMonth={toMonth}
            setToMonth={setToMonth}
            year={year}
            setYear={setYear}
            customAmount={customChargeAmount}
            setCustomAmount={setCustomChargeAmount}
            customRemark={customChargeRemark}
            setCustomRemark={setCustomChargeRemark}
            onSubmit={addDue}
            onBack={() => setPage("members")}
          />
        )}

        {role === "admin" && page === "pending" && (
          <PendingScreen members={adminMembers} recordCashPayment={recordCashPayment} deleteDue={deleteDue} />
        )}

        {role === "admin" && page === "history" && (
          <AdminHistory
            payments={payments}
            filters={historyFilters}
            setFilters={setHistoryFilters}
            exportHistory={exportHistory}
          />
        )}

        {role === "admin" && page === "excel" && (
          <ExportScreen
            excelFlat={excelFlat}
            setExcelFlat={setExcelFlat}
            dates={exportDates}
            setDates={setExportDates}
            downloadExcel={downloadExcel}
            downloadPendingPdf={downloadPendingPdf}
            pendingPdfBusy={pendingPdfBusy}
            sweep={sweep}
            sweepBusy={sweepBusy}
            checkMissedPayments={checkMissedPayments}
            applyMissedPayments={applyMissedPayments}
            creditOnePayment={creditOnePayment}
            members={Array.isArray(data) ? data : []}
          />
        )}

        {role === "admin" && page === "complaints" && (
          <ComplaintsScreen complaints={complaints} loadComplaints={loadComplaints} />
        )}

        {role === "admin" && page === "notices" && (
          <Screen
            label="Notices"
            value={adminNotices.length}
            caption={
              adminNotices.length
                ? "Everything the office has posted"
                : "Nothing posted yet"
            }
          >
            <NoticesScreen
            notices={adminNotices}
            postNotice={postNotice}
            togglePin={toggleNoticePin}
            removeNotice={removeNotice}
              busy={busy}
              reload={loadAdminNotices}
            />
          </Screen>
        )}

        {role === "admin" && page === "gateRegister" && (
          <GateRegisterScreen
            register={register}
            day={registerDay}
            setDay={setRegisterDay}
            guards={guards}
            addGuard={addGuard}
            busy={busy}
            refreshing={refreshing}
          />
        )}

        {role === "guard" && page === "gateBoard" && (
          <GuardBoardScreen
            board={board}
            override={overrideVisit}
            markLeave={markLeave}
            busy={busy}
            setPage={setPage}
            refreshing={refreshing}
          />
        )}

        {role === "guard" && page === "gateArrive" && (
          <GateArriveScreen
            logArrival={logArrival}
            busy={busy}
            setPage={setPage}
            outcome={arriveOutcome}
            clearOutcome={() => setArriveOutcome(null)}
          />
        )}

        {role === "guard" && page === "profile" && (
          <section className="form-panel">
            <p className="card-kicker">
              <ShieldCheck aria-hidden="true" size={14} strokeWidth={2.4} />
              Gate staff
            </p>
            <p className="muted">
              You are signed in to the gate. You can log arrivals and mark visitors out. Dues,
              payments and the resident list are not part of this account.
            </p>
            <button className="ghost-button danger" onClick={logout} type="button">
              <LogOut aria-hidden="true" size={15} strokeWidth={2.4} /> Sign out
            </button>
          </section>
        )}

        {role === "owner" && page === "visitors" && (
          <VisitorsScreen
            gate={gate}
            decide={decideVisitor}
            expectVisitor={expectVisitor}
            cancelExpected={cancelExpected}
            busy={busy}
            token={token}
            notify={notify}
            refreshing={refreshing}
          />
        )}

        {role === "admin" && page === "account" && (
          <AdminAccount
            profile={adminProfile}
            phone={editPhone}
            setPhone={setEditPhone}
            email={editEmail}
            setEmail={setEditEmail}
            saveProfile={saveAdminProfile}
            currentPassword={currentPassword}
            setCurrentPassword={setCurrentPassword}
            newPassword={changedPassword}
            setNewPassword={setChangedPassword}
            changePassword={changePassword}
            busy={busy}
            setPage={setPage}
            logout={logout}
            memberCount={adminMembers.filter((m) => m.role === "owner").length}
            collected={adminCollected}
            outstanding={adminOutstanding}
          />
        )}

        {role === "owner" && page === "dashboard" && (
          <WalletHome
            data={ownerData}
            gate={gate}
            notices={notices}
            pendingTotal={ownerPendingTotal}
            setPage={setPage}
            onAnswerGate={setSheetVisit}
            onDecide={decideVisitor}
            busy={busy}
            onPay={() => setPaySheetOpen(true)}
            downloadReceipt={downloadReceipt}
            receiptBusyId={receiptBusyId}
          />
        )}

        {role === "owner" && page === "notices" && (
          <AllNoticesScreen
            notices={notices}
            setPage={setPage}
            refreshing={refreshing}
          />
        )}

        {role === "owner" && page === "money" && (
          <Screen
            label={ownerPendingTotal > 0 ? "Outstanding" : "Nothing owed"}
            value={money(ownerPendingTotal)}
            caption={
              ownerPendingTotal > 0
                ? "Maintenance, due now"
                : "Every bill is settled"
            }
            actions={
              ownerPendingTotal > 0 ? (
                <button className="wallet-pill is-primary" onClick={() => setPaySheetOpen(true)} type="button">
                  <WalletCards aria-hidden="true" size={16} strokeWidth={2.4} />
                  Pay
                </button>
              ) : null
            }
          >
            <SegmentedTabs
              tabs={[
                { value: "owing", label: "To pay" },
                { value: "receipts", label: "Receipts" },
              ]}
              value={moneyTab}
              onChange={setMoneyTab}
            />
            {moneyTab === "owing" ? (
              <OwnerPayments
                payments={[...(ownerData?.current || []), ...(ownerData?.due || [])]}
                emptyTitle="Nothing to pay."
                onPayOne={(payment) => {
                  setPayTarget(payment);
                  setPaySheetOpen(true);
                }}
                setPage={setPage}
                hideBack
              />
            ) : (
              <OwnerHistory
                paid={ownerData?.paid || []}
                setPage={setPage}
                downloadReceipt={downloadReceipt}
                receiptBusyId={receiptBusyId}
                hideBack
              />
            )}
          </Screen>
        )}

        {role === "admin" && page === "money" && (
          <Screen
            label="Outstanding"
            value={money(adminOutstanding)}
            caption={`Collected ${money(adminCollected)} so far`}
          >
            <SegmentedTabs
              tabs={[
                { value: "overdue", label: "Overdue" },
                { value: "payments", label: "Payments" },
                { value: "reports", label: "Reports" },
              ]}
              value={adminMoneyTab}
              onChange={setAdminMoneyTab}
            />
            {adminMoneyTab === "overdue" && (
              <PendingScreen members={adminMembers} recordCashPayment={recordCashPayment} deleteDue={deleteDue} />
            )}
            {adminMoneyTab === "payments" && (
              <AdminHistory
                payments={payments}
                filters={historyFilters}
                setFilters={setHistoryFilters}
                exportHistory={exportHistory}
              />
            )}
            {adminMoneyTab === "reports" && (
              <ExportScreen
                excelFlat={excelFlat}
                setExcelFlat={setExcelFlat}
                dates={exportDates}
                setDates={setExportDates}
                downloadExcel={downloadExcel}
                downloadPendingPdf={downloadPendingPdf}
                pendingPdfBusy={pendingPdfBusy}
                sweep={sweep}
                sweepBusy={sweepBusy}
                checkMissedPayments={checkMissedPayments}
                applyMissedPayments={applyMissedPayments}
                creditOnePayment={creditOnePayment}
                members={Array.isArray(data) ? data : []}
              />
            )}
          </Screen>
        )}

        {role === "owner" && page === "payment" && (
          <OwnerPayments
            payments={ownerData?.current || []}
            emptyTitle="No current dues."
            onPayOne={(payment) => {
              setPayTarget(payment);
              setPaySheetOpen(true);
            }}
            setPage={setPage}
          />
        )}

        {role === "owner" && page === "due" && (
          <OwnerPayments
            payments={ownerData?.due || []}
            emptyTitle="No outstanding dues."
            onPayOne={(payment) => {
              setPayTarget(payment);
              setPaySheetOpen(true);
            }}
            setPage={setPage}
          />
        )}

        {role === "owner" && page === "history" && (
          <OwnerHistory
            paid={ownerData?.paid || []}
            setPage={setPage}
            downloadReceipt={downloadReceipt}
            receiptBusyId={receiptBusyId}
          />
        )}

        {role === "owner" && page === "profile" && (
          <OwnerProfile data={ownerData} profileDue={profileDue} setPage={setPage} logout={logout} />
        )}

        {role === "owner" && page === "editProfile" && (
          <EditProfile
            phone={editPhone}
            setPhone={setEditPhone}
            email={editEmail}
            setEmail={setEditEmail}
            updateProfile={updateProfile}
            setPage={setPage}
          />
        )}

        {role === "owner" && page === "support" && (
          <SupportScreen
            complaint={complaint}
            setComplaint={setComplaint}
            submitComplaint={submitComplaint}
            setPage={setPage}
          />
        )}
      </AppShell>

      {/* Outside AppShell: a visitor can be answered from any screen, and the
          sheet must sit above the nav rather than inside the scrolling area. */}
      <GateSheet
        visit={sheetVisit}
        busy={busy}
        onClose={() => setSheetVisit(null)}
        onDecide={async (visitId, allow) => {
          const ok = await decideVisitor(visitId, allow);
          if (ok) setSheetVisit(null);
        }}
      />

      <PaySheet
        open={paySheetOpen}
        onClose={() => {
          setPaySheetOpen(false);
          setPayTarget(null);
        }}
        maxAmount={payTarget ? Number(payTarget.amount || 0) : ownerPendingTotal}
        payment={payTarget || ownerPayablePayment}
        payNow={async (payment, amount) => {
          setPaySheetOpen(false);
          setPayTarget(null);
          await payNow(payment, amount);
        }}
        busy={busy}
      />

      <Toast toast={toast} />
    </>
  );
}
