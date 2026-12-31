import { useCCVisibility } from "@/lib/use-cc-visibility";
import { ccNavService } from "@/lib/cc-visibility";
import { SolarPricingPage, SolarSettingsPage } from "@/components/solar-settings";
import { ProfileMenu } from "@/components/profile-menu";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { TabStrip, SECTION_TABS_SLOT_ID } from "@/components/section-chrome";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { PipelineKanban } from "@/components/pipeline-kanban";
import { ServiceCommerceModule } from "@/components/service-commerce-module";

import { ServiceAppContent } from "@/components/service-app-content";
import { ZonesV2Page } from "@/components/zones-v2-page";
import { BookingsPage } from "@/components/bookings-page";
import { ExpertsPage } from "@/components/experts-page";
import { usePageTabLabel } from "@/lib/page-tab";
import { TrainingOrdersPage } from "@/components/training-orders-page";
import { TrainingAddressTab } from "@/components/training-address-tab";
import { CapacityMessagesPage } from "@/components/capacity-messages-page";
import { GraduationCap } from "lucide-react";
import { FinanceHub, type FinanceTab } from "@/components/finance-hub";
import { CustomerInvoicesPage, CustomerWalletPage } from "@/components/customer-finance-pages";
import { FinanceOverview, MerchantsFinance, ExpensesPage, CollectionsPage } from "@/components/finance-redesign";
import { AgreementsSettingsPage } from "@/components/agreements";
import { CitiesPage } from "@/components/cities-page";
import { CitySwitcher, RequireCity } from "@/lib/city-scope";
import { SacCodesCard } from "@/components/sac-codes-card";
import { DashboardOverview } from "@/components/dashboard-overview";
import { BookingDetailsModal } from "@/components/booking-details-modal";
import { ServiceCataloguePage } from "@/components/service-catalogue-page";
import { LiveStoresView } from "@/components/live-stores-view";
import { StoreCategoriesPage } from "@/components/store-categories-page";
import { StoreSettingsPage } from "@/components/store-settings-page";
import { TaskTypesPage } from "@/components/task-types-page";
import { BannersPage } from "@/components/banners-page";
import { MEGPage } from "@/components/meg-page";
import { WalletsPage } from "@/components/wallets-page";
import { ReferralsPage } from "@/components/referrals-page";
import { RolesPage } from "@/components/roles-page";
import { installExportAudit } from "@/lib/export-guard";
import { ApApplicationsPage, ApEarningsPage } from "@/components/area-partner-pages";
import { AuditLogsPage } from "@/components/audit-logs-page";
import { ReportsPage } from "@/components/reports-page";
import { SettlementsPage } from "@/components/settlements-page";
import { EmergencyAlertsPage } from "@/components/emergency-alerts-page";
import { UnassignedTripsPage } from "@/components/unassigned-trips-page";
import { SkillApprovalsPage } from "@/components/skill-approvals-page";
import { InterestLeadsPage } from "@/components/interest-leads-page";
import { InsurancePage } from "@/components/insurance-page";
import { PartnersPage } from "@/components/partners-page";
import { WaitlistPage } from "@/components/waitlist-page";
import { UsersPage } from "@/components/users-page";
import { MerchantApprovalsPage } from "@/components/merchant-approvals-page";
import { MerchantBillingPage } from "@/components/merchant-billing-page";
import { LegalPagesPage } from "@/components/legal-pages-page";
import { NotificationSoundsPage } from "@/components/notification-sounds-page";
import { SupportTicketsPage } from "@/components/support-tickets-page";
import { DeletionRequestsPage } from "@/components/deletion-requests-page";
import { NotificationBell } from "@/components/notification-bell";
import { DispatchAlertsPage } from "@/components/dispatch-alerts-page";
import { ServicesPage } from "@/components/services-page";
import { CourierPage } from "@/components/courier-page";
import { StoreFoodLiveBoard, ServiceHoursPanel } from "@/components/ops-panels";
import { SlotAvailabilityTab, CleanCapacitySettings } from "@/components/slot-availability-tab";
import { CleanSettingsPage } from "@/components/clean-settings-page";
import { TaxSettingsPage, ChargesFeesPage } from "@/components/platform-settings-pages";
import { AppVersionsCard } from "@/components/app-versions";
import { getStaffAlerts } from "@/lib/alerts.functions";




import {
  Award,
  LayoutDashboard,
  CalendarCheck,
  BadgePercent,
  Map,
  UserCog,
  Handshake,
  BookOpen,
  ClipboardList,
  LayoutTemplate,
  Wallet,
  Gift,
  ShieldCheck,
  BarChart3,
  ScrollText,
  Siren,
  BadgeCheck,
  ListChecks,
  Store,
  Receipt,
  Scale,
  Settings,
  ChevronDown,
  LogOut,
  Menu,
  X,
  IndianRupee,
  Activity,
  CheckCircle2,
  Users,
  Sprout,
  Volume2,
  TrendingUp,
  Boxes,
  Landmark,
  type LucideIcon,
  LifeBuoy,
  UserMinus,
  BellRing,
  Megaphone,
  PackageCheck,
  SlidersHorizontal,
  Truck,
  Lightbulb,
  PanelLeftClose,
  PanelLeftOpen,
  UtensilsCrossed,
  Percent,
  Sun,
} from "lucide-react";
import { SuggestionsPage } from "@/components/suggestions-page";
import { RewardsHub } from "@/components/rewards-hub";
import { CampaignsPage } from "@/components/offers-page";
import badiyoLogo from "@/assets/badiyos-wordmark-green.png.asset.json";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/dashboard")({
  validateSearch: (s: Record<string, unknown>): { tab?: string; megMonth?: string; megExpert?: string } => ({
    ...(typeof s["tab"] === "string" && s["tab"] ? { tab: s["tab"] } : {}),
    ...(typeof s["megMonth"] === "string" && /^\d{4}-\d{2}-01$/.test(s["megMonth"]) ? { megMonth: s["megMonth"] } : {}),
    ...(typeof s["megExpert"] === "string" && /^[0-9a-f-]{36}$/i.test(s["megExpert"]) ? { megExpert: s["megExpert"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Badiyos Command Center" },
      { name: "description", content: "Badiyos staff operations, courier deliveries, bookings and finance." },
      { property: "og:title", content: "Badiyos Command Center" },
      { property: "og:description", content: "Badiyos staff operations, courier deliveries, bookings and finance." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Shell,
});

const NAV_ITEMS = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { key: "bookings", label: "All Bookings", icon: CalendarCheck },
  { key: "live-board", label: "Store & Food Live Board", icon: Activity },
  { key: "maid-bookings", label: "Bookings", icon: CalendarCheck },
  { key: "maid-catalogue", label: "Services", icon: BookOpen },
  { key: "maid-slots", label: "Slots", icon: ListChecks },
  { key: "clean-experts", label: "Team", icon: UserCog },
  { key: "clean-training", label: "Training", icon: GraduationCap },
  { key: "maid-app-content", label: "App content", icon: LayoutTemplate },
  { key: "maid-settings", label: "Settings", icon: Settings },
  { key: "wash-bookings", label: "Bookings", icon: CalendarCheck },
  { key: "wash-catalogue", label: "Services", icon: BookOpen },
  { key: "wash-slots", label: "Slots", icon: ListChecks },
  { key: "wash-team", label: "Team", icon: UserCog },
  { key: "wash-app-content", label: "App content", icon: LayoutTemplate },
  { key: "wash-settings", label: "Settings", icon: Settings },
  { key: "solar-bookings", label: "Bookings", icon: CalendarCheck },
  { key: "solar-catalogue", label: "Services", icon: BookOpen },
  { key: "solar-slots", label: "Slots", icon: ListChecks },
  { key: "solar-team", label: "Team", icon: UserCog },
  { key: "solar-app-content", label: "App content", icon: LayoutTemplate },
  { key: "solar-settings", label: "Settings", icon: Settings },
  { key: "courier-riders", label: "Riders", icon: Users },
  { key: "zones", label: "Zones", icon: Map },
  { key: "experts", label: "Experts", icon: UserCog },
  { key: "training-orders", label: "Training Orders", icon: GraduationCap },
  { key: "skills", label: "Training & Skill Approvals", icon: BadgeCheck },
  { key: "merchants", label: "Merchants", icon: Store },
  { key: "live-stores", label: "Live Stores", icon: Store },
  { key: "merchant-billing", label: "Merchant Billing", icon: Receipt },
  { key: "users", label: "Customers", icon: Users },
  { key: "waitlist", label: "Demand", icon: ListChecks },
  { key: "interest-leads", label: "Leads", icon: Sprout },
  { key: "insurance", label: "Insurance", icon: ShieldCheck },
  { key: "suggestions", label: "Suggestions", icon: Lightbulb },
  { key: "lucky-draw", label: "Lucky Draw", icon: Gift },

  { key: "emergency", label: "SOS", icon: Siren },
  { key: "unassigned-trips", label: "Unassigned Trips", icon: Truck },
  { key: "catalogue", label: "Service Catalogue", icon: BookOpen },
  { key: "store-categories", label: "Categories", icon: Store },
  { key: "task-types", label: "Task Types", icon: ClipboardList },
  { key: "homepage", label: "Banners", icon: LayoutTemplate },
  { key: "wallets", label: "Payouts", icon: Wallet },
  { key: "meg", label: "MEG", icon: ShieldCheck },
  { key: "partners", label: "Partners", icon: Handshake },
  { key: "referrals", label: "Referrals", icon: Gift },
  { key: "rewards", label: "Rewards", icon: Award },
  { key: "offers", label: "Coupons", icon: Megaphone },
  { key: "campaigns", label: "Campaigns", icon: Megaphone },
  { key: "event-offers", label: "Event Offers", icon: Gift },
  { key: "roles", label: "Team", icon: ShieldCheck },
  { key: "settlements", label: "Collections", icon: Landmark },
  { key: "reports", label: "Reports", icon: BarChart3 },
  { key: "fin-overview", label: "Overview", icon: BarChart3 },
  { key: "fin-expenses", label: "Expenses", icon: Receipt },
  { key: "fin-cust-invoices", label: "Customer Invoices", icon: Receipt },
  { key: "fin-wallet", label: "Customer Wallet", icon: Wallet },
  { key: "legal", label: "Legal", icon: Scale },
  { key: "agreements", label: "Agreements", icon: ScrollText },
  { key: "cities", label: "Cities", icon: Map },
  { key: "notification-sounds", label: "Sounds", icon: Volume2 },
  { key: "support", label: "Support", icon: LifeBuoy },
  { key: "deletion-requests", label: "Deletions", icon: UserMinus },
  { key: "audit", label: "Audit log", icon: ScrollText },
  { key: "dispatch-alerts", label: "Alerts", icon: BellRing },
  { key: "courier", label: "Courier", icon: PackageCheck },
  { key: "courier-orders", label: "Orders", icon: PackageCheck },
  { key: "courier-rates", label: "Rates", icon: IndianRupee },
  { key: "courier-types", label: "Types", icon: Boxes },
  { key: "courier-bulk", label: "Business", icon: Truck },
  { key: "courier-app-content", label: "App content", icon: LayoutTemplate },
  { key: "courier-settings", label: "Settings", icon: Settings },
  { key: "store-orders", label: "Store", icon: Receipt },
  { key: "food-orders", label: "Food", icon: UtensilsCrossed },
  { key: "store-settings", label: "Settings", icon: Settings },
  { key: "services", label: "Services", icon: SlidersHorizontal },
  { key: "tax-settings", label: "Tax", icon: Percent },
  { key: "fees", label: "Fees", icon: IndianRupee },
  { key: "app-versions", label: "App versions", icon: SlidersHorizontal },
  { key: "fin-settlements", label: "Merchants", icon: Landmark },
  { key: "fin-instant", label: "Instant — Pay today", icon: Landmark },
  { key: "fin-refunds", label: "Refunds", icon: Receipt },
  { key: "fin-invoices", label: "Commission Invoices", icon: Receipt },
  { key: "fin-tax", label: "Tax", icon: Percent },
  { key: "company-profile", label: "Company", icon: Settings },
  { key: "ap-applications", label: "Applications", icon: ClipboardList },
  { key: "ap-earnings", label: "My Earnings", icon: IndianRupee },
] as const;

type NavKey = (typeof NAV_ITEMS)[number]["key"];

const NAV_GROUPS = [
  {
    id: "live-ops",
    label: "Live Ops",
    icon: Activity,
    keys: ["support", "emergency", "suggestions"],
  },
  {
    id: "clean",
    label: "Clean Home",
    icon: Boxes,
    keys: ["maid-bookings", "maid-catalogue", "maid-slots", "clean-experts", "clean-training", "maid-app-content", "maid-settings"],
  },
  {
    id: "wash",
    label: "Clean Auto",
    icon: Boxes,
    keys: ["wash-bookings", "wash-catalogue", "wash-slots", "wash-team", "wash-app-content", "wash-settings"],
  },
  {
    id: "solar",
    label: "Clean Solar",
    icon: Sun,
    keys: ["solar-bookings", "solar-catalogue", "solar-slots", "solar-team", "solar-app-content", "solar-settings"],
  },
  {
    id: "store",
    label: "Store",
    icon: Store,
    keys: ["store-orders"],
  },
  {
    id: "food",
    label: "Food",
    icon: UtensilsCrossed,
    keys: ["food-orders"],
  },
  {
    id: "courier",
    label: "Parcel",
    icon: PackageCheck,
    keys: ["courier-orders", "courier-rates", "courier-types", "courier-bulk", "courier-riders", "courier-app-content", "courier-settings"],
  },
  {
    id: "rewards",
    label: "Rewards",
    icon: Award,
    keys: ["offers"],
  },
  {
    id: "people",
    label: "People",
    icon: Users,
    keys: ["experts", "users", "partners", "deletion-requests", "ap-applications", "ap-earnings"],
  },
  {
    id: "growth",
    label: "Growth",
    icon: TrendingUp,
    keys: ["campaigns", "referrals", "waitlist", "interest-leads", "insurance", "homepage"],
  },
  {
    id: "finance",
    label: "Finance",
    icon: Landmark,
    keys: ["fin-overview", "settlements", "fin-settlements", "wallets", "meg", "fin-expenses", "fin-cust-invoices", "fin-wallet", "fin-refunds", "fin-tax", "reports"],
  },
  {
    id: "settings",
    label: "Settings",
    icon: Settings,
    keys: ["company-profile", "cities", "services", "zones", "tax-settings", "fees", "app-versions", "roles", "dispatch-alerts", "notification-sounds", "legal", "agreements", "audit"],
  },
] as const;

const GROUPED_KEYS: ReadonlyArray<string> = NAV_GROUPS.flatMap((g) => g.keys as ReadonlyArray<string>);

// Reachable (old links, notifications) but never listed in the sidebar.
const HIDDEN_KEYS: ReadonlyArray<string> = ["courier", "catalogue", "task-types", "skills", "training-orders", "bookings", "live-board", "merchants", "live-stores", "store-categories", "store-settings", "rewards", "event-offers", "lucky-draw"];

// Fixed sidebar config. Only "dashboard" sits above the groups; new pages go inside a group's tabs.
const SIDEBAR_TOP_KEYS = ["dashboard"] as const;

const LEGACY_NAV_ALIASES: Partial<Record<NavKey, NavKey>> = {
  courier: "courier-orders",
  "merchant-billing": "fin-settlements",
  "unassigned-trips": "dashboard",
};

type StaffRole = "super_admin" | "ops_manager" | "area_partner";

// Super-admin-only pages (also blocked on the server).
const SUPER_ONLY_KEYS: ReadonlyArray<string> = [
  "roles", "cities", "company-profile", "legal", "agreements", "tax-settings", "fees", "app-versions",
  "fin-overview", "fin-expenses", "fin-cust-invoices", "fin-wallet", "fin-refunds", "fin-tax", "fin-settlements", "fin-instant", "fin-invoices",
  "settlements", "wallets", "merchant-billing", "reports",
  "rewards", "referrals", "lucky-draw", "campaigns",
  "catalogue", "maid-catalogue", "wash-catalogue", "solar-catalogue", "courier-rates",
];

const ROLE_ALLOWED: Record<StaffRole, ReadonlyArray<NavKey>> = {
  super_admin: NAV_ITEMS.map((n) => n.key).filter((k) => !k.startsWith("ap-")),
  ops_manager: NAV_ITEMS.map((n) => n.key).filter((k) => !SUPER_ONLY_KEYS.includes(k) && !k.startsWith("ap-")),
  area_partner: ["dashboard", "maid-bookings", "wash-bookings", "solar-bookings", "clean-experts", "wash-team", "solar-team", "waitlist", "ap-applications", "ap-earnings"],
};

function Shell() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const search = Route.useSearch();
  const isNavKey = (k: unknown): k is NavKey => typeof k === "string" && NAV_ITEMS.some((n) => n.key === k);
  const [active, setActiveState] = useState<NavKey>(() => (isNavKey(search.tab) ? search.tab : "dashboard"));
  useEffect(() => {
    if (search.tab) return;
    try {
      const s = window.sessionStorage.getItem("cc_active_tab");
      if (isNavKey(s) && s !== "dashboard") navigate({ to: "/dashboard", search: { tab: s }, replace: true });
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const setActive = (k: NavKey) => {
    setActiveState(k);
    try { window.sessionStorage.setItem("cc_active_tab", k); } catch { /* ignore */ }
    if (search.tab !== k) navigate({ to: "/dashboard", search: k === "dashboard" ? {} : { tab: k } });
  };
  useEffect(() => {
    const raw = isNavKey(search.tab) ? search.tab : "dashboard";
    const alias = LEGACY_NAV_ALIASES[raw];
    if (alias && alias !== raw) {
      navigate({ to: "/dashboard", search: alias === "dashboard" ? {} : { tab: alias }, replace: true });
      return;
    }
    setActiveState((cur) => (cur === raw ? cur : raw));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.tab]);
  useEffect(() => { installExportAudit(); }, []);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [bookingsInitial, setBookingsInitial] = useState<
    { status?: string; from?: string; to?: string } | null
  >(null);
  const [expertsOnlineOnly, setExpertsOnlineOnly] = useState(false);
  const [navNonce, setNavNonce] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    setCollapsed(localStorage.getItem("cc_sidebar_collapsed") === "1");
  }, []);
  function toggleCollapsed() {
    setCollapsed((c) => {
      localStorage.setItem("cc_sidebar_collapsed", c ? "0" : "1");
      return !c;
    });
  }
  const mini = collapsed && !mobileOpen;
  const activeItem = NAV_ITEMS.find((n) => n.key === active)!;
  const pageTab = usePageTabLabel();

  function gotoBookings(preset: { status?: string; from?: string; to?: string } | null) {
    setBookingsInitial(preset);
    setActive("bookings");
    setNavNonce((n) => n + 1);
    setMobileOpen(false);
  }
  function gotoExperts(onlineOnly: boolean) {
    setExpertsOnlineOnly(onlineOnly);
    setActive("experts");
    setNavNonce((n) => n + 1);
    setMobileOpen(false);
  }

  const { data: staff } = useQuery({
    queryKey: ["me", "staff"],
    queryFn: async () => {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) return null;
      const { data } = await supabase
        .from("staff_users")
        .select("name, role")
        .eq("auth_user_id", userData.user.id)
        .maybeSingle();
      return data;
    },
    staleTime: 60_000,
  });

  const role = (staff?.role as StaffRole | undefined) ?? null;

  const fetchAlerts = useServerFn(getStaffAlerts);
  const { data: alerts } = useQuery({
    queryKey: ["staff", "alerts", "unread"],
    queryFn: () => fetchAlerts({ data: { filter: "unread" as const } }),
    refetchInterval: 60_000,
    staleTime: 20_000,
  });
  const { data: liveOpsBadge = 0 } = useQuery({
    queryKey: ["staff", "live-ops-badge"],
    queryFn: async () => {
      const [m, e] = await Promise.all([
        supabase.from("support_ticket_messages").select("id", { count: "exact", head: true }).neq("sender_type", "staff").is("seen_at", null),
        supabase.from("emergency_alerts").select("id", { count: "exact", head: true }).not("status", "in", "(acknowledged,resolved)"),
      ]);
      return (m.count ?? 0) + (e.count ?? 0);
    },
    refetchInterval: 30_000,
    enabled: !!role,
  });
  void alerts;
  const openTickets = liveOpsBadge;

  const ccVisibility = useCCVisibility();
  const allowedKeys = role ? ROLE_ALLOWED[role] : NAV_ITEMS.map((n) => n.key);

  const visibleItems = NAV_ITEMS.filter((n) => allowedKeys.includes(n.key) && (!ccNavService(n.key) || ccVisibility.isVisible(ccNavService(n.key)!)));
  // Sidebar is a fixed config: Dashboard + the 11 NAV_GROUPS. Nothing else is ever listed.
  void GROUPED_KEYS; void HIDDEN_KEYS;
  const topLevelItems = visibleItems.filter((n) => (SIDEBAR_TOP_KEYS as ReadonlyArray<string>).includes(n.key));
  const groups = NAV_GROUPS.map((g) => ({
    ...g,
    items: visibleItems
      .filter((n) => (g.keys as ReadonlyArray<string>).includes(n.key))
      .sort((a, b) => (g.id === "growth" ? (g.keys as ReadonlyArray<string>).indexOf(a.key) - (g.keys as ReadonlyArray<string>).indexOf(b.key) : 0)),
    isActive: (g.keys as ReadonlyArray<string>).includes(active),
  })).filter((g) => g.items.length > 0);

  useEffect(() => {
    const service = ccNavService(active);
    if (ccVisibility.data && service && !ccVisibility.isVisible(service)) setActive("dashboard");
  }, [active, ccVisibility.data, ccVisibility.isVisible]);
  const activeGroup = groups.find((g) => g.items.some((i) => i.key === active)) ?? null;

  useEffect(() => {
    const g = NAV_GROUPS.find((grp) => (grp.keys as ReadonlyArray<string>).includes(active));
    if (g) setOpenGroups((prev) => (prev[g.id] ? prev : { ...prev, [g.id]: true }));
  }, [active]);


  useEffect(() => {
    if (role && !allowedKeys.includes(active)) {
      setActive(allowedKeys[0] ?? "dashboard");
    }
  }, [role, active, allowedKeys]);

  const name = staff?.name ?? "";
  const initials =
    name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0]!.toUpperCase())
      .join("") || "•";

  async function handleLogout() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className={`min-h-screen w-full bg-background transition-[padding] duration-200 ${collapsed ? "lg:pl-[68px]" : "lg:pl-[184px]"}`}>
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[184px] ${collapsed ? "lg:w-[68px]" : ""} bg-card border-r border-border flex flex-col transition-transform duration-200 lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className={`h-16 flex items-center justify-between border-b border-border ${mini ? "lg:justify-center lg:px-2 px-4" : "px-4"}`}>
          <img src={badiyoLogo.url} alt="Badiyos" className={`h-7 w-auto ${mini ? "lg:hidden" : ""}`} />
          <button
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expand menu" : "Minimize menu"}
            title={collapsed ? "Expand menu" : "Minimize menu"}
            className="hidden lg:flex items-center justify-center w-9 h-9 rounded-[10px] text-muted-foreground hover:text-foreground hover:bg-muted"
          >
            {collapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
          </button>
          <button
            onClick={() => setMobileOpen(false)}
            aria-label="Close menu"
            className="lg:hidden text-muted-foreground hover:text-foreground"
          >
            <X size={20} />
          </button>
        </div>
        <nav className="flex-1 py-4 overflow-y-auto">
          {topLevelItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.key === active;
            return (
              <button
                key={item.key}
                title={item.label}
                onClick={() => {
                  setActive(item.key);
                  setMobileOpen(false);
                }}
                className={`w-full ${mini ? "lg:justify-center lg:pl-0 lg:pr-0" : ""} flex items-center gap-3 pl-4 pr-3 py-2.5 text-[14px] font-medium transition-colors border-l-[3px] ${
                  isActive
                    ? "border-primary bg-primary-tint text-foreground font-semibold"
                    : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted"
                }`}
              >
                <Icon
                  size={18}
                  strokeWidth={isActive ? 2.25 : 2}
                  className={isActive ? "text-primary" : ""}
                />
                <span className={`whitespace-nowrap truncate ${mini ? "lg:hidden" : ""}`}>{item.label}</span>
              </button>
            );
          })}

          {groups.map((group) => {
            const GroupIcon = group.icon;
            return (
              <div key={group.id}>
                <button
                  title={group.label}
                  onClick={() => {
                    if (group.items[0]) {
                      setActive(group.items[0].key);
                      setNavNonce((n) => n + 1);
                      setMobileOpen(false);
                    }
                  }}
                  className={`w-full ${mini ? "lg:justify-center lg:pl-0 lg:pr-0" : ""} flex items-center gap-3 pl-4 pr-3 py-2.5 text-[14px] font-medium transition-colors border-l-[3px] ${
                    group.isActive
                      ? "border-primary bg-primary-tint text-foreground font-semibold"
                      : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted"
                  }`}
                >
                  <GroupIcon
                    size={18}
                    strokeWidth={group.isActive ? 2.25 : 2}
                    className={group.isActive ? "text-primary" : ""}
                  />
                  <span className={`flex-1 min-w-0 text-left whitespace-nowrap truncate ${mini ? "lg:hidden" : ""}`}>{group.label}</span>
                  {(group.keys as readonly string[]).includes("support") &&
                    openTickets > 0 && (
                      <span className={`min-w-[18px] h-[18px] px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold flex items-center justify-center ${mini ? "lg:hidden" : ""}`}>
                        {openTickets > 99 ? "99+" : openTickets}
                      </span>
                    )}




                </button>

                {false &&
                  group.items.map((item) => {
                    const Icon = item.icon;
                    const isActive = item.key === active;
                    return (
                      <button
                        key={item.key}
                        onClick={() => {
                          setActive(item.key);
                          setMobileOpen(false);
                        }}
                        className={`w-full flex items-center gap-3 pl-11 pr-4 py-2 text-[13px] font-medium transition-colors border-l-[3px] ${
                          isActive
                            ? "border-primary bg-primary-tint text-foreground font-semibold"
                            : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted"
                        }`}
                      >
                        <Icon
                          size={16}
                          strokeWidth={isActive ? 2.25 : 2}
                          className={isActive ? "text-primary" : ""}
                        />
                        <span>{item.label}</span>
                        {item.key === "support" && openTickets > 0 && (
                          <span className="ml-auto min-w-[18px] h-[18px] px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold flex items-center justify-center">
                            {openTickets > 9 ? "9+" : openTickets}
                          </span>
                        )}

                      </button>
                    );
                  })}
              </div>
            );
          })}

        </nav>
      </aside>

      {mobileOpen && (
        <button
          aria-label="Close menu backdrop"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-30 bg-foreground/40 lg:hidden"
        />
      )}

      {/* Top bar */}
      <header className="sticky top-0 z-20 h-16 bg-card border-b border-border grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-3 sm:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <button
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
            className="lg:hidden text-muted-foreground hover:text-foreground shrink-0"
          >
            <Menu size={22} />
          </button>
          <h1 className="truncate text-[15px] sm:text-[18px] font-bold text-foreground">
            {activeGroup ? (
              <>
                <span className="text-muted-foreground font-semibold">{activeGroup.label}</span>
                <span className="text-muted-foreground font-semibold"> · </span>
                {pageTab ?? activeItem.label}
              </>
            ) : (
              activeItem.label
            )}
          </h1>
        </div>
        <div className="flex items-center gap-2 sm:gap-4 shrink-0">
          <CitySwitcher />
          <NotificationBell
            onOpenTarget={(a) => {
              // Website lead notifications point at the Business Leads screen.
              const target = a.kind === "lead" ? "interest-leads" : a.target;
              const match = NAV_ITEMS.find((n) => n.key === target);
              const matchedKey = match ? match.key : ("dashboard" as const);
              const key = LEGACY_NAV_ALIASES[matchedKey] ?? matchedKey;
              setActive(key);

              setNavNonce((n) => n + 1);
              const group = NAV_GROUPS.find((g) =>
                (g.keys as ReadonlyArray<string>).includes(key),
              );
              if (group) setOpenGroups((p) => ({ ...p, [group.id]: true }));
              if (key === "bookings" && a.targetId) setSelectedBookingId(a.targetId);
              if ((key === "store-orders" || key === "food-orders") && a.targetId) {
                try { sessionStorage.setItem("cc-open-order", a.targetId); } catch { /* ignore */ }
              }
              if (key === "courier-orders" && a.targetId) {
                try { sessionStorage.setItem("cc-open-courier", a.targetId); } catch { /* ignore */ }
                window.dispatchEvent(new Event("cc-open-courier"));
              }
            }}
          />

          <ProfileMenu name={name} initials={initials} onLogout={handleLogout} />
          <button
            onClick={handleLogout}
            aria-label="Log out"
            className="w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors shrink-0"
          >
            <LogOut size={18} />
          </button>
        </div>
      </header>

      {/* Hub sub-tabs (shared strip) + slot for page-owned tabs, both directly under the top bar */}
      <div className="sticky top-16 z-10">
        {activeGroup && activeGroup.items.length > 1 && (
          <TabStrip
            items={activeGroup.items.map((i) => ({ key: i.key, label: i.label, icon: i.icon }))}
            active={active}
            onChange={(k) => {
              setActive(k as NavKey);
              setNavNonce((n) => n + 1);
            }}
          />
        )}
        <div id={SECTION_TABS_SLOT_ID} />
      </div>

      {/* Content */}
      <main className="min-h-[calc(100vh-4rem)] w-full min-w-0 overflow-x-hidden p-3 sm:p-6 lg:p-8">
        {active === "dashboard" ? (
          <div className="space-y-4">
            {(role === "super_admin" || role === "ops_manager") ? (
              <DashboardOverview role={role} onNavigate={(k) => { if (isNavKey(k)) setActive(k); }} />
            ) : (
              <PipelineKanban role={role} unified />
            )}
          </div>
        ) : active === "zones" ? (
          <RequireCity><ZonesV2Page role={role} /></RequireCity>
        ) : active === "bookings" ? (
          <BookingsPage
            key={`bookings-${navNonce}`}
            role={role}
            onSelect={(id) => setSelectedBookingId(id)}
            initialFilters={bookingsInitial ?? undefined}
          />
        ) : active === "experts" ? (
          <ExpertsPage
            key={`experts-${navNonce}`}
            role={role}
            initialOnlineOnly={expertsOnlineOnly}
          />
        ) : active === "training-orders" ? (
          <TrainingOrdersPage />
        ) : active === "skills" ? (
          <SkillApprovalsPage role={role} />
        ) : active === "merchants" ? (
          <MerchantApprovalsPage role={role} />
        ) : active === "merchant-billing" ? (
          <MerchantBillingPage role={role} />
        ) : active === "users" ? (
          <UsersPage onSelectBooking={setSelectedBookingId} />
        ) : active === "waitlist" ? (
          <WaitlistPage role={role} />
        ) : active === "insurance" ? (
          <InsurancePage role={role} />
        ) : active === "lucky-draw" ? (
          <RewardsHub key={`rw-l-${navNonce}`} role={role} initialTab="lucky" />
        ) : active === "suggestions" ? (
          <SuggestionsPage />
        ) : active === "interest-leads" ? (
          <InterestLeadsPage role={role} />

        ) : active === "unassigned-trips" ? (
          <UnassignedTripsPage role={role} />
        ) : active === "emergency" ? (
          <EmergencyAlertsPage role={role} />
        ) : active === "catalogue" ? (
          <ServiceCataloguePage />
        ) : active === "store-settings" ? (
          <RequireCity><StoreSettingsPage onOpenTax={() => setActive("tax-settings")} /></RequireCity>
        ) : active === "live-stores" ? (
          <LiveStoresView />
        ) : active === "store-categories" ? (
          <StoreCategoriesPage role={role} />
        ) : active === "task-types" ? (
          <TaskTypesPage />
        ) : active === "homepage" ? (
          <BannersPage />
        ) : active === "partners" ? (
          <PartnersPage role={role} />
        ) : active === "meg" ? (
          <MEGPage role={role} />
        ) : active === "wallets" ? (
          <WalletsPage role={role} />
        ) : active === "referrals" ? (
          <ReferralsPage />
        ) : active === "rewards" ? (
          <RewardsHub key={`rw-p-${navNonce}`} role={role} initialTab="programs" />
        ) : active === "campaigns" ? (
          <CampaignsPage />
        ) : active === "roles" ? (
          <RolesPage />
        ) : active === "legal" ? (
          <LegalPagesPage role={role} />
                ) : active === "notification-sounds" ? (
          <NotificationSoundsPage role={role} />
        ) : active === "support" ? (
          <SupportTicketsPage role={role} />
        ) : active === "deletion-requests" ? (
          <DeletionRequestsPage role={role} />
        ) : active === "dispatch-alerts" ? (
          <RequireCity><DispatchAlertsPage /></RequireCity>
        ) : active === "services" ? (
          <RequireCity><ServicesPage
            onEditHours={(k) =>
              setActive(k === "clean" ? "maid-settings" : k === "wash" ? "wash-settings" : k === "solar" ? "solar-settings" : k === "courier" ? "courier-settings" : k === "food" ? "food-orders" : "store-orders")
            }
          /></RequireCity>
        ) : active === "event-offers" ? (
          <RewardsHub key={`rw-e-${navNonce}`} role={role} initialTab="events" />
        ) : active === "offers" ? (
          <RewardsHub key={`rw-c-${navNonce}`} role={role} />
        ) : active === "courier" || active === "courier-orders" ? (
          <CourierPage section="orders" />
        ) : active === "courier-rates" ? (
          <RequireCity><CourierPage section="rates" /></RequireCity>
        ) : active === "courier-types" ? (
          <CourierPage section="types" />
        ) : active === "courier-bulk" ? (
          <CourierPage section="bulk" />
        ) : active === "courier-riders" ? (
          <CourierPage section="riders" />
        ) : active === "live-board" ? (
          <StoreFoodLiveBoard />
        ) : active === "maid-bookings" || active === "wash-bookings" || active === "solar-bookings" ? (
          <BookingsPage
            key={`${active}-${navNonce}`}
            role={role}
            cleanKind={active === "solar-bookings" ? "solar" : active === "wash-bookings" ? "wash" : "maid"}
            onSelect={(id) => setSelectedBookingId(id)}
          />
        ) : active === "solar-catalogue" ? (
          <RequireCity><SolarPricingPage /></RequireCity>
        ) : active === "solar-slots" ? (
          <RequireCity><div className="space-y-6"><CleanCapacitySettings group="solar" /><SlotAvailabilityTab group="solar" /></div></RequireCity>
        ) : active === "solar-team" ? (
          <ExpertsPage key={`solar-${navNonce}`} role={role} skill="solar" />
        ) : active === "solar-settings" ? (
          <RequireCity><SolarSettingsPage /></RequireCity>
        ) : active === "maid-catalogue" || active === "wash-catalogue" ? (
          <div className="space-y-8">
            <ServiceCataloguePage kind={active === "wash-catalogue" ? "wash" : "maid"} />
          </div>
        ) : active === "maid-slots" ? (
          <RequireCity><div className="space-y-6"><div className="max-w-4xl"><CleanCapacitySettings group="clean" /></div><SlotAvailabilityTab group="clean" /></div></RequireCity>
        ) : active === "wash-slots" ? (
          <RequireCity><div className="space-y-6"><div className="max-w-4xl"><CleanCapacitySettings group="wash" /></div><SlotAvailabilityTab group="wash" /></div></RequireCity>
        ) : active === "clean-experts" ? (
          <ExpertsPage key={`cexperts-${navNonce}`} role={role} initialOnlineOnly={false} skill="maid" />
        ) : active === "wash-team" ? (
          <ExpertsPage key={`wexperts-${navNonce}`} role={role} initialOnlineOnly={false} skill="wash" />
        ) : active === "clean-training" ? (
          <div className="space-y-8">
            <section><h2 className="mb-3 text-[16px] font-bold text-foreground">Training orders</h2><TrainingOrdersPage /></section>
            <section><h2 className="mb-3 text-[16px] font-bold text-foreground">Skill approvals</h2><SkillApprovalsPage role={role} /></section>
            <section><h2 className="mb-3 text-[16px] font-bold text-foreground">Training address</h2><TrainingAddressTab /></section>
          </div>
        ) : active === "maid-app-content" || active === "solar-app-content" || active === "wash-app-content" || active === "courier-app-content" ? (
          <RequireCity><ServiceAppContent key={active} service={active === "solar-app-content" ? "solar" : active === "wash-app-content" ? "wash" : active === "courier-app-content" ? "courier" : "clean"} /></RequireCity>
        ) : active === "maid-settings" || active === "wash-settings" ? (
          <RequireCity><CleanSettingsPage key={active} group={active === "wash-settings" ? "wash" : "clean"} /></RequireCity>
        ) : active === "courier-settings" ? (
          <RequireCity><CourierPage section="settings" /></RequireCity>
        ) : active === "store-orders" ? (
          <ServiceCommerceModule service="store" role={role ?? ""} />
        ) : active === "food-orders" ? (
          <ServiceCommerceModule service="food" role={role ?? ""} />
        ) : active === "tax-settings" ? (
          <div className="space-y-4">
            <TaxSettingsPage isSuperAdmin={role === "super_admin"} />
            <SacCodesCard isSuperAdmin={role === "super_admin"} />
          </div>
        ) : active === "app-versions" ? (
          <AppVersionsCard isSuperAdmin={role === "super_admin"} />
        ) : active === "fees" ? (
          <RequireCity><ChargesFeesPage isSuperAdmin={role === "super_admin"} /></RequireCity>
        ) : active === "agreements" ? (
          role === "super_admin" ? <AgreementsSettingsPage isSuperAdmin /> : <p className="text-sm text-muted-foreground">Only super admins can manage agreements.</p>
        ) : active === "cities" ? (
          role === "super_admin" ? <CitiesPage /> : <p className="text-sm text-muted-foreground">Only super admins can manage cities.</p>
        ) : active === "audit" ? (
          <AuditLogsPage />
        ) : active === "fin-overview" ? (
          <FinanceOverview isSuperAdmin={role === "super_admin"} onNav={(k) => { if (isNavKey(k)) setActive(k); }} />
        ) : active === "fin-settlements" || active === "fin-instant" || active === "fin-invoices" ? (
          <MerchantsFinance role={role} />
        ) : active === "fin-cust-invoices" ? (
          <CustomerInvoicesPage isSuperAdmin={role === "super_admin"} />
        ) : active === "fin-wallet" ? (
          <CustomerWalletPage isSuperAdmin={role === "super_admin"} />
        ) : active === "fin-expenses" ? (
          role === "super_admin" ? <ExpensesPage /> : null
        ) : active.startsWith("fin-") || active === "company-profile" ? (
          <FinanceHub
            tab={(active === "company-profile" ? "company" : active.slice(4)) as FinanceTab}
            canEdit={role === "super_admin" || role === "ops_manager"}
            isSuperAdmin={role === "super_admin"}
          />
        ) : active === "ap-applications" ? (
          <ApApplicationsPage />
        ) : active === "ap-earnings" ? (
          <ApEarningsPage />
        ) : active === "settlements" ? (
          <CollectionsPage onPartner={() => { if (isNavKey("partners")) setActive("partners"); }} />
        ) : active === "reports" ? (
          <ReportsPage role={role} />
        ) : (
          <div className="flex min-h-[60vh] items-center justify-center">
            <p className="text-[15px] text-muted-foreground">Select a section from the sidebar</p>
          </div>
        )}

      </main>

      {selectedBookingId && (
        <BookingDetailsModal
          bookingId={selectedBookingId}
          role={role}
          onClose={() => setSelectedBookingId(null)}
        />
      )}
    </div>
  );
}
