"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Users,
  ClipboardCheck,
  BarChart3,
  BriefcaseBusiness,
  Landmark,
  Database,
  FileText,
  Handshake,
  LayoutDashboard,
  LinkIcon,
  Menu,
  MessageSquareReply,
  MessagesSquare,
  Settings,
  Sparkles,
  UserRound,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const primaryNavItems = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/grants/eligible", label: "Opportunities", icon: BriefcaseBusiness },
  { href: "/loans/start-up-loans", label: "Start Up Loans", icon: Landmark },
  { href: "/apply-by-link", label: "Apply by link", icon: LinkIcon },
  { href: "/applications", label: "Applications", icon: FileText },
  {
    href: "/applications/outcomes",
    label: "Outcome feedback",
    icon: MessageSquareReply,
  },
  { href: "/profile", label: "My Profile", icon: UserRound },
  { href: "/business-check", label: "Business Check", icon: ClipboardCheck },
  { href: "/data-vault", label: "Data Vault", icon: Database },
  { href: "/intelligence", label: "Intelligence", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
];

const secondaryNavItems = [
  {
    href: "/grant-assistant",
    label: "Grant Question Assistant",
    icon: Sparkles,
  },
  { href: "/founder-pack", label: "Founder Pack", icon: Sparkles },
  { href: "/grants/advisers", label: "Find an adviser", icon: Handshake },
  { href: "/feedback", label: "Contact us", icon: MessagesSquare },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/dashboard") return pathname === href;
  if (href === "/applications/outcomes") {
    return pathname === href || pathname.startsWith(`${href}/`);
  }
  if (href === "/applications") {
    if (pathname.startsWith("/applications/outcomes")) return false;
    return pathname === href || pathname.startsWith(`${href}/`);
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Adviser accounts start from their clients; anyone with clients gets a Clients link. */
function withClients(items: typeof primaryNavItems, mode: "none" | "clients" | "adviser"): typeof primaryNavItems {
  if (mode === "none") return items;
  const clients = { href: "/clients", label: "Clients", icon: Users } as (typeof primaryNavItems)[number];
  const renamed = items.map((item) =>
    mode === "adviser" && item.href === "/business-check" ? ({ ...item, href: "/business-check/clients", label: "Client checks" } as (typeof primaryNavItems)[number]) : item,
  );
  return mode === "adviser" ? [clients, ...renamed] : [renamed[0], clients, ...renamed.slice(1)];
}

/**
 * The Outcome feedback badge works like a notification: opening the page marks today's count as
 * seen, and the badge comes back only when more applications need an outcome than were seen.
 * Kept in this browser (localStorage), so nothing is stored on our side.
 */
const OUTCOMES_SEEN_KEY = "grantscopilot.outcomes.seen";
const OUTCOMES_SEEN_EVENT = "grantscopilot:outcomes-seen";

/** Seen counts are per workspace, so switching workspace never hides another one's outcomes. */
function seenKey(workspaceId: string): string {
  return `${OUTCOMES_SEEN_KEY}.${workspaceId}`;
}

function readSeenOutcomes(workspaceId: string): number {
  try {
    return Number(window.localStorage.getItem(seenKey(workspaceId)) ?? 0) || 0;
  } catch {
    return 0;
  }
}

function subscribeSeenOutcomes(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(OUTCOMES_SEEN_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(OUTCOMES_SEEN_EVENT, onChange);
  };
}

function markOutcomesSeen(workspaceId: string, count: number) {
  try {
    if (readSeenOutcomes(workspaceId) === count) return;
    window.localStorage.setItem(seenKey(workspaceId), String(count));
    window.dispatchEvent(new Event(OUTCOMES_SEEN_EVENT));
  } catch {
    // Browser storage is optional: the badge just keeps showing.
  }
}

/** How many to show on the badge: only those added since the page was last opened. */
export function unseenOutcomes(pending: number, seen: number): number {
  return Math.max(0, pending - seen);
}

function NavLinks({
  className,
  onLinkClick,
  compact = false,
  pendingOutcomes,
  workspaceId,
  clientsMode = "none",
}: {
  className?: string;
  onLinkClick?: () => void;
  compact?: boolean;
  /** Undefined while it's still loading. */
  pendingOutcomes?: number;
  workspaceId?: string;
  clientsMode?: "none" | "clients" | "adviser";
}) {
  const pathname = usePathname();
  const currentPathname = pathname ?? "";
  const router = useRouter();
  const groups = [withClients(primaryNavItems, clientsMode), secondaryNavItems];
  // On the server and the first paint, nothing counts as seen; the browser's record applies after.
  const seenOutcomes = useSyncExternalStore(subscribeSeenOutcomes, () => (workspaceId ? readSeenOutcomes(workspaceId) : 0), () => 0);
  const onOutcomesPage = isActive(currentPathname, "/applications/outcomes");
  useEffect(() => {
    // Only with a real count for a known workspace: the loading placeholder has neither, and must not
    // overwrite what was seen. Opening the page sees them all; recording outcomes lowers the count.
    if (!workspaceId || pendingOutcomes === undefined) return;
    if (onOutcomesPage || pendingOutcomes < seenOutcomes) markOutcomesSeen(workspaceId, pendingOutcomes);
  }, [workspaceId, onOutcomesPage, pendingOutcomes, seenOutcomes]);
  const badgeCount = onOutcomesPage || pendingOutcomes === undefined ? 0 : unseenOutcomes(pendingOutcomes, seenOutcomes);

  return (
    <>
      {groups.map((items, groupIndex) => (
        <div
          key={groupIndex}
          className={cn(groupIndex > 0 && "mt-5 border-t border-white/10 pt-4")}
        >
          {groupIndex > 0 && !compact && (
            <p className="mb-2 px-3 text-[11px] font-bold uppercase tracking-[0.12em] text-white/45">
              Growth
            </p>
          )}
          <div className="space-y-1">
            {items.map((item) => {
              const Icon = item.icon;
              const active = isActive(currentPathname, item.href);
              return (
                <Link
                  key={`${item.href}-${item.label}`}
                  href={item.href}
                  prefetch
                  onMouseEnter={() => router.prefetch(item.href)}
                  onFocus={() => router.prefetch(item.href)}
                  onClick={onLinkClick}
                  className={cn(
                    "flex h-10 items-center gap-3 rounded-lg px-3 text-[14px] font-extrabold transition-colors",
                    compact
                      ? active
                        ? "bg-[#2167e8] text-white"
                        : "text-[#243a5a] hover:bg-[#eaf3ff] hover:text-[#071a3a]"
                      : active
                        ? "bg-[#2f6df0] text-white shadow-[0_12px_24px_rgba(33,103,232,0.24)]"
                        : "text-white/86 hover:bg-white/9 hover:text-white",
                    className,
                  )}
                >
                  <Icon className="h-4.5 w-4.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                  {item.href === "/applications/outcomes" && badgeCount > 0 && (
                    <span
                      className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-400 px-1.5 text-[11px] font-black text-[#071a3a]"
                      aria-label={`${badgeCount} new ${badgeCount === 1 ? "application needs" : "applications need"} an outcome`}
                    >
                      {badgeCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </>
  );
}

type DashboardNavPlacement = "sidebar" | "header";

export function DashboardNav({
  profileStrength = 0,
  placement = "sidebar",
  pendingOutcomes,
  workspaceId,
  clientsMode = "none",
}: {
  profileStrength?: number;
  placement?: DashboardNavPlacement;
  /** Submitted applications still waiting for the user to record a result; undefined while loading. */
  pendingOutcomes?: number;
  /** The active workspace, so the badge's "seen" count is kept per workspace. */
  workspaceId?: string;
  /** "adviser": an adviser account (Clients first); "clients": anyone else with clients. */
  clientsMode?: "none" | "clients" | "adviser";
}) {
  const [open, setOpen] = useState(false);
  const score = Math.max(0, Math.min(100, Math.round(profileStrength)));

  if (placement === "header") {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </Button>
        </SheetTrigger>
        <SheetContent
          side="left"
          className="w-[min(300px,calc(100vw-1rem))] bg-white sm:max-w-[300px]"
        >
          <SheetHeader>
            <SheetTitle className="text-left text-xl font-black text-[#071a3a]">
              Grants<span className="text-[#2468e8]">Copilot</span>
            </SheetTitle>
          </SheetHeader>
          {/* The sheet is full height, so the link list must scroll on short screens. */}
          <nav className="mt-6 min-h-0 flex-1 overflow-y-auto overscroll-contain pb-6 [-webkit-overflow-scrolling:touch]">
            <NavLinks compact onLinkClick={() => setOpen(false)} pendingOutcomes={pendingOutcomes} workspaceId={workspaceId} clientsMode={clientsMode} />
          </nav>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <>
      <nav className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto [-webkit-overflow-scrolling:touch] pr-0.5">
        <NavLinks pendingOutcomes={pendingOutcomes} workspaceId={workspaceId} clientsMode={clientsMode} />
      </nav>

      <Link
        href="/profile?completion=incomplete#profile-completion"
        onClick={() =>
          window.dispatchEvent(new Event("profile:show-incomplete"))
        }
        className="mt-4 block shrink-0 rounded-2xl border border-white/18 bg-white/[0.04] p-4 text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        aria-label="Profile strength: show remaining fields"
      >
        <p className="text-[13px] font-bold text-white/86">Profile Strength</p>
        <p className="mt-2 text-[28px] font-black leading-none">{score}%</p>
        <div className="mt-4 h-2 rounded-full bg-white/18">
          <div
            className="h-full rounded-full bg-[#35c386]"
            style={{ width: `${score}%` }}
          />
        </div>
        <p className="mt-3 text-[12px] font-medium text-white/82">
          {score >= 85
            ? "Excellent"
            : score >= 60
              ? "Good progress"
              : "Needs attention"}
        </p>
        <p className="mt-2 text-sm font-semibold underline">
          See what’s left to complete →
        </p>
      </Link>
    </>
  );
}
