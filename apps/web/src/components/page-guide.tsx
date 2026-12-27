"use client";
import { ChevronDown, ChevronUp, RotateCcw } from "lucide-react";
import { useState } from "react";
import { rememberGuide } from "@/lib/guide-cookie";
import { guides, type GuideTopic } from "@/lib/guides";
import { Tracker } from "./tracker";

/** Says what the page is for and how to use it. People who know the page can hide the steps. */
export function PageGuide({ topic, startOpen }: { topic: GuideTopic; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [plays, setPlays] = useState(0);
  const { purpose, stops } = guides[topic];

  function toggle() {
    rememberGuide(!open);
    setOpen(!open);
  }
  return (
    <section aria-label="How this page works" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="max-w-2xl text-pretty text-muted">{purpose}</p>
        <div className="flex gap-2">
          {open && <button type="button" className="btn-quiet motion-reduce:hidden" onClick={() => setPlays(plays + 1)}><RotateCcw size={14} />Play again</button>}
          <button type="button" className="btn-quiet" aria-expanded={open} onClick={toggle}>
            {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}{open ? "Hide steps" : "How it works"}
          </button>
        </div>
      </div>
      {open && <div className="guide-band"><Tracker key={plays} stops={stops} /></div>}
    </section>
  );
}
