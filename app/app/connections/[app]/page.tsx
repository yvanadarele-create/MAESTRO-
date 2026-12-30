import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { appOf, isApp } from "@/lib/app-catalog";
import { actionsOf, AppError, appReady, listApps, type AppAction } from "@/lib/apps";
import { env } from "@/lib/env";
import { requireMember } from "@/lib/session";
import { DisconnectApp } from "./client";

type Props = { params: Promise<{ app: string }>; searchParams: Promise<{ result?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { app } = await params;
  return { title: isApp(app) ? appOf(app).name : "Connections" };
}

export default async function AppPage({ params, searchParams }: Props) {
  const member = await requireMember();
  const [{ app }, { result }] = [await params, await searchParams];
  if (!isApp(app)) notFound();
  if (!appReady(app)) redirect("/app/connections");
  const { name, note } = appOf(app);
  let mine = (await listApps(member)).find((c) => c.app === app);
  let actions: AppAction[] = [], trouble: string | null = null;
  if (mine && !mine.broken) {
    try {
      actions = await actionsOf(member, app);
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
      trouble = err.message;
      mine = (await listApps(member)).find((c) => c.app === app);
    }
  }
  const problems: Record<string, string> = {
    denied: `${name} wasn't connected, because access wasn't allowed.`,
    failed: `${name} couldn't be connected. Try again in a few minutes.`,
    busy: "That's a lot of tries. Wait an hour and try again.",
  };
  const problem = result && Object.hasOwn(problems, result) ? problems[result] : null;
  // A plain link, because this leaves MAESTRO for the application's own page.
  const connect = (label: string) => <div className="actions"><a className="btn" href={`/api/connections/apps/${app}/start`}>{label}</a></div>;
  return (
    <div className="page">
      <div className="page-head">
        <h1>{name}</h1>
        <p>MAESTRO can look things up in {name} when you ask it a question. It sees what you can open there, uses it only in your own chats, and never changes anything.</p>
      </div>
      {problem && (!mine || mine.broken) && <p className="note error" role="alert">{problem}</p>}
      {!mine && <>{connect(`Connect ${name}`)}<p className="hint" style={{ marginTop: "1rem" }}>You allow this on {name}&apos;s own page. MAESTRO never sees your password. {note}</p></>}
      {mine?.broken && <><p className="note error" role="alert">{name} ended this connection. Connect it again to keep using it.</p>{connect("Connect again")}</>}
      {mine && !mine.broken && (
        <>
          <p>Connected. {env.aiReady ? `Ask about ${name} in a chat, for example “What is overdue in ${name}?”` : "MAESTRO can use it as soon as answers are switched on."}</p>
          {trouble && <p className="note error" role="alert">{trouble}</p>}
          {!trouble && !actions.length && <p className="note error" role="alert">{name} offers nothing that MAESTRO can be sure only reads, so it can&apos;t use this connection yet.</p>}
          {actions.length > 0 && (
            <section className="section">
              <h2>What MAESTRO may look up</h2>
              <ul className="rows">{actions.map((a) => <li key={a.name}>{a.title}</li>)}</ul>
            </section>
          )}
        </>
      )}
      {mine && <section className="section"><h2>Disconnect</h2><DisconnectApp app={app} name={name} /></section>}
    </div>
  );
}
