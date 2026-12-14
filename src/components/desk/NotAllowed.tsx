"use client";

// Where a check-in helper lands when they open a desk page that is for
// organisers only (see requireOrganiserPage in src/lib/server/auth-pages.ts).
import { ButtonLink, Card, PageHeader } from "../ui/parts";
import { DeskShell } from "./DeskShell";

export function NotAllowed({ eventName, logo, name }: { eventName: string; logo: string | null; name: string }) {
  return (
    <DeskShell page={null} crumb="Not for check-in helpers" eventName={eventName} logo={logo} organiser={name} helper>
      <PageHeader title="A check-in helper cannot open this page" description="You are signed in as a check-in helper: you can check people in, check their gear and see Today." />
      <Card data-not-allowed>
        <p className="text-base">If you need something else, ask an organiser at the desk.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <ButtonLink variant="primary" icon="checkIn" href="/desk/check-in">
            Go to Check-in
          </ButtonLink>
          <ButtonLink icon="home" href="/desk">
            Today
          </ButtonLink>
        </div>
      </Card>
    </DeskShell>
  );
}
