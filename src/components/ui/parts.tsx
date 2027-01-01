// The small shared pieces the organiser's pages are built from: buttons,
// cards, badges, progress bars, stat tiles, empty, loading and error states
// and the "How this works" toggle. Pages use these rather than styling each
// thing by hand, so a change of look is a change here. Colours, type,
// spacing and shadows come from the tokens in src/app/globals.css, and the
// rules for them are in docs/DESIGN.md.
import type { ReactNode } from "react";
import { guideHref } from "@/lib/app";
import { Icon, type IconName } from "./icons";

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------

export type ButtonVariant = "primary" | "secondary" | "danger" | "quiet";

// The classes for a button or a link that looks like one. Every button is
// at least 48px tall (see .btn in globals.css).
export function buttonClass(variant: ButtonVariant = "secondary", options: { small?: boolean; full?: boolean; className?: string } = {}): string {
  const look = variant === "primary" ? "btn-primary" : variant === "danger" ? "btn-danger" : variant === "quiet" ? "btn-quiet" : "";
  return ["btn", look, options.small ? "btn-small" : "", options.full ? "w-full" : "", options.className ?? ""].filter(Boolean).join(" ");
}

// "icon" puts a small icon before the words. The words stay: an icon never
// stands in for them.
export function Button({
  variant = "secondary",
  small,
  full,
  icon,
  className,
  type = "button",
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; small?: boolean; full?: boolean; icon?: IconName }) {
  return (
    <button type={type} className={buttonClass(variant, { small, full, className })} {...rest}>
      {icon && <Icon name={icon} className={small ? "h-4 w-4" : "h-5 w-5"} />}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant = "secondary",
  small,
  full,
  icon,
  className,
  children,
  ...rest
}: React.AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: ButtonVariant; small?: boolean; full?: boolean; icon?: IconName }) {
  return (
    <a className={buttonClass(variant, { small, full, className })} {...rest}>
      {icon && <Icon name={icon} className={small ? "h-4 w-4" : "h-5 w-5"} />}
      {children}
    </a>
  );
}

// The save button of a form, the same on every desk form: hidden until
// something has changed, then a real button (never a dashed, disabled
// looking one) with "Undo changes" beside it. "label" names what is saved:
// "Save the name". The form's own onSubmit does the saving.
export function SaveRow({ changed, busy, label, onUndo, className = "" }: { changed: boolean; busy?: boolean; label: string; onUndo?: () => void; className?: string }) {
  if (!changed) return null;
  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`} data-save-row>
      <Button type="submit" disabled={busy} icon="check">
        {label}
      </Button>
      {onUndo && (
        <Button variant="quiet" disabled={busy} onClick={onUndo}>
          Undo changes
        </Button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page header and cards
// ---------------------------------------------------------------------------

// A page's title, one line saying what it is for, and its main actions.
export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="break-words text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 text-base text-soft">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const CARD_BORDER = { accent: "border-accent", warn: "border-warn", good: "border-good", danger: "border-danger", info: "border-info" } as const;

// A card with a title, a one-line description and optional actions at the
// top right.
export function Card({
  title,
  description,
  actions,
  children,
  className = "",
  tone,
  id,
  ...rest
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
  tone?: keyof typeof CARD_BORDER;
  id?: string;
} & Omit<React.HTMLAttributes<HTMLElement>, "title">) {
  const border = tone ? CARD_BORDER[tone] : "border-line";
  return (
    <section id={id} className={`min-w-0 rounded-2xl border bg-panel p-4 shadow-card sm:p-5 ${border} ${className}`} {...rest}>
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h2 className="text-xl font-bold">{title}</h2>}
            {description && <p className="mt-1 text-base text-soft">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Badges, progress, stat tiles
// ---------------------------------------------------------------------------

export type Tone = "neutral" | "good" | "warn" | "accent" | "danger" | "info";

const BADGE: Record<Tone, string> = {
  neutral: "border-line text-soft",
  good: "border-good bg-good-soft text-white",
  warn: "border-warn bg-warn-soft text-white",
  accent: "border-accent bg-accent-soft text-white",
  danger: "border-danger bg-danger-soft text-white",
  info: "border-info bg-info-soft text-white",
};

const DOT: Record<Tone, string> = { neutral: "bg-faint", good: "bg-good", warn: "bg-warn", accent: "bg-accent", danger: "bg-danger", info: "bg-info" };
const ICON_COLOUR: Record<Tone, string> = {
  neutral: "text-faint",
  good: "text-good",
  warn: "text-warn",
  accent: "text-accent",
  danger: "text-danger",
  info: "text-info",
};

// A short status in a rounded chip, with a coloured dot (or an icon) so it
// does not rely on colour alone: the words say it too.
export function Badge({ tone = "neutral", icon, children, className = "" }: { tone?: Tone; icon?: IconName; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-sm font-semibold ${BADGE[tone]} ${className}`}>
      {icon ? <Icon name={icon} className={`h-4 w-4 ${ICON_COLOUR[tone]}`} /> : <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[tone]}`} aria-hidden="true" />}
      <span className="min-w-0 break-words">{children}</span>
    </span>
  );
}

// A thin bar with the share done, and the words for it beside it.
export function ProgressBar({ done, total, label }: { done: number; total: number; label?: string }) {
  const share = total > 0 ? Math.min(1, Math.max(0, done / total)) : 0;
  const percent = Math.round(share * 100);
  return (
    <div className="flex items-center gap-3">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-raised" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={label}>
        <div className={`h-full rounded-full ${share >= 1 ? "bg-good" : "bg-info"}`} style={{ width: `${percent}%` }} />
      </div>
      <span className="digits w-12 text-right text-sm text-soft">{percent}%</span>
    </div>
  );
}

// A number that matters today, with what it is and a line of detail.
export function StatTile({ label, value, hint, icon, href, tone }: { label: string; value: ReactNode; hint?: ReactNode; icon?: IconName; href?: string; tone?: Tone }) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="text-base font-semibold text-soft">{label}</p>
        {icon && (
          <span className={tone && tone !== "neutral" ? ICON_COLOUR[tone] : "text-faint"}>
            <Icon name={icon} />
          </span>
        )}
      </div>
      <p className="digits mt-2 text-3xl font-bold leading-none sm:text-4xl">{value}</p>
      {hint && <p className="mt-2 text-sm text-soft">{hint}</p>}
    </>
  );
  const box = `block min-w-0 rounded-2xl border bg-panel p-4 shadow-card ${tone === "warn" ? "border-warn" : tone === "danger" ? "border-danger" : "border-line"}`;
  return href ? (
    <a href={href} className={`${box} min-h-12 transition-colors hover:border-soft`}>
      {body}
    </a>
  ) : (
    <div className={box}>{body}</div>
  );
}

// ---------------------------------------------------------------------------
// Empty, loading and error states
// ---------------------------------------------------------------------------

// Shown where a list has nothing in it yet, saying what to do next:
// "No matches yet", then how to add one.
export function EmptyState({ title, children, action, icon = "empty" }: { title: string; children?: ReactNode; action?: ReactNode; icon?: IconName }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-line px-5 py-6 text-center">
      <span className="grid h-11 w-11 place-items-center rounded-full bg-raised text-soft">
        <Icon name={icon} />
      </span>
      <p className="mt-3 text-lg font-semibold">{title}</p>
      {children && <p className="mt-1 max-w-prose text-base text-soft">{children}</p>}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

// Something went wrong, in plain words, with what to do about it. "action" is
// usually a Try again button.
export function ErrorState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-xl border-2 border-danger bg-danger-soft px-5 py-6 text-center" role="alert">
      <Icon name="error" className="h-8 w-8 text-danger" />
      <p className="mt-3 text-lg font-semibold">{title}</p>
      {children && <p className="mt-1 max-w-prose text-base text-soft">{children}</p>}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

// A grey block where something is still loading, so the page keeps its
// shape instead of standing blank. Give it a size with className. It is
// hidden from screen readers: LoadingState says "Loading" once instead.
export function Skeleton({ className = "h-5 w-full" }: { className?: string }) {
  return <span className={`skeleton block ${className}`} aria-hidden="true" />;
}

// A loading area: a few skeleton lines and the words for a screen reader.
export function LoadingState({ label = "Loading", lines = 3 }: { label?: string; lines?: number }) {
  return (
    <div className="flex flex-col gap-3" role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton key={index} className={`h-5 ${index === lines - 1 ? "w-2/3" : "w-full"}`} />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Folded explanations and labels
// ---------------------------------------------------------------------------

// A part of a page folded away until wanted, with a "+" at the right that
// turns into a cross when open. Every fold on the desk and the ring table
// uses this look, so a fold always looks like a fold. "big" makes the title
// a card title, for a fold that holds cards of its own.
export function Disclosure({
  title,
  children,
  open,
  icon,
  big,
  className = "",
  bodyClassName = "flex flex-col gap-2 px-4 pb-4 text-base text-soft",
  summaryClassName,
  id,
  ...rest
}: {
  title: ReactNode;
  children: ReactNode;
  open?: boolean;
  icon?: IconName;
  big?: boolean;
  className?: string;
  bodyClassName?: string;
  // Replaces the summary's height and type, for the ring table's sizes.
  summaryClassName?: string;
  id?: string;
} & Omit<React.DetailsHTMLAttributes<HTMLDetailsElement>, "title">) {
  return (
    <details id={id} className={`group rounded-xl border border-line bg-ink/40 ${className}`} open={open} {...rest}>
      <summary
        className={`flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 font-semibold hover:text-white [&::-webkit-details-marker]:hidden ${summaryClassName ?? `min-h-12 ${big ? "text-xl text-white" : "text-base text-soft"}`}`}
      >
        <span className="flex min-w-0 items-center gap-2">
          {icon && <Icon name={icon} className="h-5 w-5 shrink-0 text-faint" />}
          <span className="min-w-0 break-words">{title}</span>
        </span>
        <span className="shrink-0 text-2xl leading-none transition-transform group-open:rotate-45" aria-hidden="true">
          +
        </span>
      </summary>
      <div className={bodyClassName}>{children}</div>
    </details>
  );
}

// The longer explanation of a page or a card, folded away until wanted.
export function HowThisWorks({ children, title = "How this works" }: { children: ReactNode; title?: string }) {
  return (
    <Disclosure title={title} icon="info">
      {children}
    </Disclosure>
  );
}

// A link to one of the project's guides, in plain words: never a file path.
// The guide is read on this server, so it works with no internet. A small
// button of its own rather than a link inside a sentence, so it is easy to
// tap. Opens in a new tab, so the page behind keeps its place.
export function GuideLink({ page, anchor, children, className }: { page: string; anchor?: string; children: ReactNode; className?: string }) {
  return (
    <ButtonLink small icon="help" className={className} href={guideHref(page, anchor)} target="_blank" rel="noreferrer">
      {children}
    </ButtonLink>
  );
}

// A small uppercase label over a group of things.
export function SectionLabel({ children }: { children: ReactNode }) {
  return <p className="text-sm font-semibold uppercase tracking-label text-faint">{children}</p>;
}
