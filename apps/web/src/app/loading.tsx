export default function Loading() {
  return (
    <main aria-busy="true" aria-label="Loading" className="mx-auto max-w-5xl space-y-6 px-5 py-24">
      <div className="h-8 w-48 animate-pulse rounded bg-line" />
      <div className="h-40 animate-pulse rounded-lg bg-line" />
    </main>
  );
}
