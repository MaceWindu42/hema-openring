import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/parts";

export const metadata: Metadata = { title: "Page not found" };

// A wrong address, or something that has been removed since the link to it
// was made. It cannot know who is looking, so it offers both ways on.
export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col justify-center gap-5 px-4 py-6 sm:p-8">
      <div>
        <h1 className="text-3xl font-bold sm:text-4xl">There is nothing at this address</h1>
        <p className="mt-3 text-xl text-soft">It may have been removed, or the address may have a typing mistake. A ring&apos;s address ends in its number, and only rings in this event have a page.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <ButtonLink variant="primary" href="/">
          Open the first page
        </ButtonLink>
        <ButtonLink href="/desk">Open the desk</ButtonLink>
      </div>
    </main>
  );
}
