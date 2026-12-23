"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Reloads the page's data, but not what is typed in forms. Pauses in a hidden tab. */
export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}
