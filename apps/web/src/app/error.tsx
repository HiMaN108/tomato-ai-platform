"use client";

export default function ErrorPage() {
  return (
    <main className="mx-auto max-w-sm space-y-3 px-5 py-24">
      <h1 className="text-xl font-semibold">This page could not load</h1>
      <p className="text-sm text-muted">The backend may be down or restarting.</p>
      <button className="btn" onClick={() => window.location.reload()}>Try again</button>
    </main>
  );
}
