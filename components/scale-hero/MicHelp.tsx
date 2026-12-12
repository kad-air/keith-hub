"use client";

import type { MicErrorKind } from "./mic";
import { micErrorHelp } from "./mic";

export function MicHelp({ kind }: { kind: MicErrorKind }) {
  return (
    <div role="alert" className="mt-4 rounded border border-accent/50 bg-accent/10 p-4 text-sm text-cream">
      {micErrorHelp(kind).map((line, i) => (
        <p key={i} className={i ? "mt-2 text-cream-dim" : ""}>
          {line}
        </p>
      ))}
    </div>
  );
}
