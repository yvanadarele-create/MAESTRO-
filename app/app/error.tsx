"use client";

export default function Failed({ reset }: { reset: () => void }) {
  return (
    <div className="page"><div className="page-head">
      <h1>This page couldn&apos;t load</h1>
      <p>Your data is safe. Try again, and if it keeps happening, wait a few minutes.</p>
    </div><button className="btn" onClick={reset}>Try again</button></div>
  );
}
