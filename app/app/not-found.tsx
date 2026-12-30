import Link from "next/link";

export default function NotFound() {
  return (
    <div className="page"><div className="page-head">
      <h1>This page isn&apos;t here</h1>
      <p>It may have been deleted, or it belongs to someone else. Chats are visible only to the person who started them.</p>
    </div><Link className="btn" href="/app">Start a new chat</Link></div>
  );
}
