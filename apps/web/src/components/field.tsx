import type { ComponentProps } from "react";

export function Field({ label, ...input }: { label: string } & ComponentProps<"input">) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      <input className="input" {...input} />
    </label>
  );
}

export function ErrorText({ children }: { children: string | null }) {
  return children && <p role="alert" className="text-sm text-brand-dark">{children}</p>;
}
