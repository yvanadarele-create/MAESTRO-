import Link from "next/link";
import { Brand } from "@/components/brand";
import { connections } from "@/lib/connections";
import { AccessForm } from "./access-form";
import "./landing.css";

const lines = [
  { name: "Contracts", bars: [[4, 20], [34, 14], [84, 16]], cited: 3 },
  { name: "Drawings", bars: [[14, 26], [52, 18]] },
  { name: "Budget", bars: [[2, 12], [26, 30], [66, 14]] },
  { name: "Schedule", bars: [[18, 16], [44, 22], [78, 22]], cited: 1 },
  { name: "Inspections", bars: [[8, 10], [30, 12], [58, 10], [88, 12]], cited: 2 },
];

const capabilities = [
  ["One place to ask", "Your whole team works in a single conversation. There are no agents to choose and nothing to configure."],
  ["Answers you can check", "Ask about contracts, budgets, schedules and notes in plain words. Each fact links to the passage it came from."],
  ["Finished work, not just answers", "Ask for a report or a summary and get a Word file, drafted from your own documents."],
  ["Less repetitive work", "Comparing files, pulling out dates and amounts, drafting the weekly update: hand over the parts nobody enjoys."],
  ["Works with your software", "Connections to the tools you already use come next, one at a time, each limited to the access you approve."],
];

const examples = [
  { ask: "Which subcontracts have no insurance certificate on file?", from: "Subcontracts, certificates", get: "A list of the gaps, with the clause that requires each certificate" },
  { ask: "What changed between the April and May budget?", from: "Two budget spreadsheets", get: "The lines that moved, by how much, and the change orders that explain them" },
  { ask: "Write this week's report for the owner.", from: "Schedule, meeting notes, daily logs", get: "A Word report with progress, open issues and decisions needed" },
];

export default function Landing() {
  return (
    <div className="land">
      <a className="skip" href="#main">Skip to content</a>
      <div className="hero">
        <header className="wrap land-nav">
          <Brand on="dark" />
          <nav aria-label="Website">
            <a href="#how">How it works</a>
            <a href="#connections">Connections</a>
            <a href="#construction">Construction</a>
          </nav>
          <Link href="/signin">Sign in</Link>
        </header>
        <div className="wrap hero-text">
          <h1>Your business. <span>One intelligent operating system.</span></h1>
          <div>
            <p>MAESTRO connects your company&apos;s knowledge, tools and workflows so your team can find information, simplify operations and get more work done with AI.</p>
            <div className="ctas">
              <a className="btn gold" href="#early-access">Get Early Access</a>
              <a className="btn ghost" href="#how">Explore MAESTRO</a>
            </div>
          </div>
        </div>
        <Score />
      </div>

      <main id="main">
        <section id="how" className="wrap how">
          <h2>From scattered files to finished work</h2>
          <ol>
            <li><h3>Connect your tools</h3><p>MAESTRO works beside the software you have. You decide what it may see. Uploading files works today, and app connections come next.</p></li>
            <li><h3>Bring your company knowledge together</h3><p>Add contracts, spreadsheets, scans and notes. MAESTRO reads them and respects who is allowed to see each one.</p></li>
            <li><h3>Ask MAESTRO to help get work done</h3><p>Ask a question or hand over a task. You get a clear answer with its sources, or a document that is ready to review.</p></li>
          </ol>
        </section>

        <section className="wrap can">
          <h2>What your team can do with it</h2>
          <dl>{capabilities.map(([title, text]) => <div key={title}><dt>{title}</dt><dd>{text}</dd></div>)}</dl>
        </section>

        <section id="connections" className="works">
          <div className="wrap">
            <div className="works-head">
              <h2>Keep the tools you have</h2>
              <p>MAESTRO sits on top of your software and replaces none of it. These are the connections we plan to build. None is live yet, and we will only call one connected when it truly is.</p>
            </div>
            <dl>
              {connections.map(({ category, tools }) => (
                <div key={category}><dt>{category}</dt><dd>{tools.map((t) => <span key={t.name}>{t.name}</span>)}</dd></div>
              ))}
            </dl>
          </div>
        </section>

        <section id="construction" className="wrap build">
          <div className="build-head">
            <h2>Starting with construction</h2>
            <p>Few businesses juggle more documents than a builder: contracts, drawings, change orders, schedules, inspections. That is where MAESTRO starts. These are the kinds of requests it is built for.</p>
          </div>
          <ul>
            {examples.map((e) => (
              <li key={e.ask}>
                <h3>“{e.ask}”</h3>
                <p><b>Looks in</b>{e.from}</p>
                <p><b>You get</b>{e.get}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="early-access" className="join">
          <div className="wrap">
            <div>
              <h2>Bring your business together with MAESTRO.</h2>
              <p>We are opening MAESTRO to a small number of companies first. Tell us who you are and what takes up your time.</p>
              <p className="hint">We use these details only to contact you about early access.</p>
            </div>
            <AccessForm />
          </div>
        </section>
      </main>
      <footer className="wrap foot"><Brand /><p>© {new Date().getFullYear()} MAESTRO</p></footer>
    </div>
  );
}

/**
 * The one visual idea of the brand: a construction schedule drawn as a score. Work runs along
 * the lines; where the beat crosses them, MAESTRO turns what it touches into an answer.
 */
function Score() {
  return (
    <figure className="wrap score">
      <div className="staff" aria-hidden="true">
        {lines.map((l, row) => (
          <div key={l.name} className="staff-line">
            <span>{l.name}</span>
            <div>
              {l.bars.map(([left, width], i) => (
                <i key={left} className={l.cited && i === l.bars.length - 1 ? "hit" : ""} style={{ left: `${left}%`, width: `${Math.min(width, 100 - left)}%`, animationDelay: `${0.12 * row + 0.09 * i}s` }} />
              ))}
            </div>
            <b>{l.cited}</b>
          </div>
        ))}
      </div>
      <div className="window">
        <p className="said">Can we pour Level 3 on Thursday?</p>
        <div className="window-reply">
          <p><strong>Not yet.</strong> The pour is scheduled for Thursday<b className="cite">1</b>, but the rebar inspection is booked for Friday<b className="cite">2</b>.</p>
          <p>The contract also asks for 48 hours&apos; notice to the engineer before any pour<b className="cite">3</b>. The earliest day that meets both is Monday.</p>
        </div>
        <div className="window-files"><span>Schedule.xlsx</span><span>Inspection log.pdf</span><span>Contract.pdf</span></div>
        <div className="window-box"><span>Ask a follow-up, or attach a file</span><i className="pulse still" /></div>
      </div>
      <figcaption>Illustration with an invented project</figcaption>
    </figure>
  );
}
