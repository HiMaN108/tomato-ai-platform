import { Bike, X } from "lucide-react";
import type { CSSProperties } from "react";
import type { Stop } from "@/lib/guides";

/**
 * Shows a workflow like a delivery tracker: a rider moves along, and each stop lights up.
 * It plays once. Give it a new key to play it again. `stopped` marks the last stop as the one that failed.
 */
export function Tracker({ stops, stopped = false, color = "brand" }: { stops: Stop[]; stopped?: boolean; color?: "brand" | "green" }) {
  return (
    <div className="tracker-box">
      <ol className="tracker" data-color={color} style={{ "--stops": stops.length } as CSSProperties}>
        {stops.map(({ icon: Icon, name, text }, i) => {
          const failed = stopped && i === stops.length - 1;
          return (
            <li key={name} style={{ "--i": i } as CSSProperties} data-failed={failed || undefined}>
              <span aria-hidden className="tracker-stop">{failed ? <X size={18} /> : <Icon size={18} />}</span>
              <div>
                <p className="font-semibold">{name}</p>
                <p className="mt-0.5 text-muted">{text}</p>
              </div>
            </li>
          );
        })}
        <li aria-hidden className="tracker-rider"><Bike size={20} /></li>
      </ol>
    </div>
  );
}
