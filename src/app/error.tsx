"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { PageProblem, problemCode } from "@/components/ui/PageProblem";

export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  const path = usePathname();
  useEffect(() => console.error(error), [error]);
  return <PageProblem path={path} retry={retry} code={problemCode(error)} />;
}
