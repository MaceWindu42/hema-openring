// The one icon set every screen uses: Lucide (lucide-react, ISC licence),
// bundled with the app so nothing is fetched from outside the hall. Screens
// ask for an icon by a name here, so the set can change in one place.
//
// Icons sit beside words and never replace them, so each is hidden from
// screen readers. Sizes: h-4 w-4 in small chips, h-5 w-5 (the default) in
// menus and buttons, h-6 w-6 and up on the ring table and the TV. See
// docs/DESIGN.md.
import {
  Activity,
  ArrowLeftRight,
  Ban,
  CalendarClock,
  Check,
  CircleAlert,
  CircleCheck,
  CircleDot,
  ClipboardCheck,
  Clock,
  CloudOff,
  Ellipsis,
  ExternalLink,
  FlaskConical,
  Flag,
  Footprints,
  HeartPulse,
  Hourglass,
  House,
  Inbox,
  Info,
  KeyRound,
  Layers,
  LoaderCircle,
  LogIn,
  LogOut,
  Maximize,
  Megaphone,
  Menu,
  Monitor,
  Network,
  Play,
  RefreshCw,
  Settings,
  ShieldCheck,
  Square,
  Swords,
  Timer,
  TriangleAlert,
  Trophy,
  Undo2,
  Users,
  UserX,
  Wifi,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";

const ICONS = {
  // The desk's menu
  home: House,
  rings: CircleDot,
  matches: Swords,
  checkIn: ClipboardCheck,
  fighters: Users,
  divisions: Layers,
  planner: CalendarClock,
  bracket: Network,
  settings: Settings,
  // Frame and menus
  menu: Menu,
  close: X,
  more: Ellipsis,
  screen: Monitor,
  external: ExternalLink,
  fullScreen: Maximize,
  signIn: LogIn,
  signOut: LogOut,
  key: KeyRound,
  // Status
  check: Check,
  done: CircleCheck,
  alert: TriangleAlert,
  error: CircleAlert,
  info: Info,
  online: Wifi,
  offline: CloudOff,
  reconnecting: RefreshCw,
  loading: LoaderCircle,
  empty: Inbox,
  activity: Activity,
  flask: FlaskConical,
  clock: Clock,
  // The ring
  start: Play,
  stop: Square,
  timer: Timer,
  undo: Undo2,
  double: ArrowLeftRight,
  noExchange: Ban,
  ringOut: Footprints,
  penalty: Flag,
  medical: HeartPulse,
  notHere: UserX,
  call: Megaphone,
  wait: Hourglass,
  suddenDeath: Zap,
  gear: ShieldCheck,
  winner: Trophy,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  const Drawn = ICONS[name];
  return <Drawn className={`shrink-0 ${className}`} strokeWidth={2} aria-hidden="true" focusable="false" />;
}
