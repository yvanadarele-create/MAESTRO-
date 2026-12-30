"use client";

import { Activity, BookOpen, LogOut, Menu, Plug, Settings, SquarePen, Trash2, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { removeConversation, signOut } from "@/app/actions";
import { Brand } from "./brand";
import { ThemeSwitch } from "./theme";

const sections = [
  { href: "/app/knowledge", label: "Knowledge", Icon: BookOpen },
  { href: "/app/connections", label: "Connections", Icon: Plug },
  { href: "/app/activity", label: "Activity", Icon: Activity },
  { href: "/app/settings", label: "Settings", Icon: Settings },
];

export function Shell({ name, company, recent, children }: { name: string; company: string; recent: { id: string; title: string }[]; children: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const shut = () => { setOpen(false); menu.current?.focus(); };

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && shut();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to content</a>
      <div className="topbar">
        <Brand href="/app" />
        <button ref={menu} className="icon-btn" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(true)}><Menu size={22} /></button>
      </div>
      <button className={`scrim ${open ? "open" : ""}`} aria-label="Close menu" tabIndex={-1} onClick={shut} />
      <aside className={`side ${open ? "open" : ""}`} aria-label="Main menu">
        <div className="side-head">
          <Brand href="/app" />
          <button ref={close} className="icon-btn close" aria-label="Close menu" onClick={shut}><X size={20} /></button>
        </div>
        <Link href="/app" className="btn new" onClick={() => setOpen(false)}><SquarePen size={17} />New chat</Link>
        <nav className="nav" aria-label="Sections">
          {sections.map(({ href, label, Icon }) => (
            <Link key={href} href={href} aria-current={path === href ? "page" : undefined}><Icon size={18} />{label}</Link>
          ))}
        </nav>
        <nav className="recent" aria-labelledby="recent">
          {recent.length > 0 && <h2 id="recent">Your chats</h2>}
          {recent.map((c) => (
            <Recent key={c.id} {...c} current={path === `/app/c/${c.id}`} />
          ))}
        </nav>
        <div className="me">
          <div><strong>{name}</strong><span>{company}</span></div>
          <ThemeSwitch />
          <form action={signOut}><button className="icon-btn" aria-label="Sign out" title="Sign out"><LogOut size={18} /></button></form>
        </div>
      </aside>
      <main id="main" className="main" tabIndex={-1}>{children}</main>
    </div>
  );
}

function Recent({ id, title, current }: { id: string; title: string; current: boolean }) {
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  return (
    <div>
      <Link href={`/app/c/${id}`} aria-current={current ? "page" : undefined}><span>{title}</span></Link>
      {current && !asking && <button className="icon-btn" aria-label="Delete this chat" title="Delete this chat" onClick={() => setAsking(true)}><Trash2 size={16} /></button>}
      {current && asking && (
        <p>Delete for good?
          <button className="btn small" autoFocus disabled={pending} onClick={() => start(() => removeConversation(id))}>Delete</button>
          <button className="btn small quiet" onClick={() => setAsking(false)}>Keep</button>
        </p>
      )}
    </div>
  );
}
