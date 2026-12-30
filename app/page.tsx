import { ArrowUp } from "lucide-react";
import Link from "next/link";
import { Brand } from "@/components/brand";
import { Core } from "@/components/site/core";
import { Gather } from "@/components/site/gather";
import { Lantern, Reveal } from "@/components/site/light";
import { connections } from "@/lib/connections";
import { AccessForm } from "./access-form";
import "./landing.css";

const capabilities = [
  ["Ask in plain words", "One conversation for the whole team. No agents to choose, nothing to configure."],
  ["Check every fact", "Each fact links to the passage it came from, in your own documents."],
  ["Get finished work", "Ask for a report and receive a Word file, drafted from what your company already knows."],
  ["Keep it private", "Every company is separate, and each file is seen only by the people you choose."],
];

const requests = [
  ["Which subcontracts have no insurance certificate on file?", "The gaps, with the clause that requires each certificate."],
  ["What changed between the April and May budget?", "The lines that moved, by how much, and the change orders behind them."],
  ["Write this week's report for the owner.", "A Word report with progress, open issues and the decisions needed."],
];

export default function Landing() {
  return (
    <div className="land">
      <a className="skip" href="#main">Skip to content</a>
      <Reveal />
      <header className="land-nav">
        <Brand />
        <nav aria-label="Website">
          <a href="#how">How it works</a>
          <a href="#connections">Connections</a>
          <a href="#construction">Construction</a>
        </nav>
        <Link href="/signin">Sign in</Link>
      </header>

      <main id="main">
        <section className="hero">
          <Core />
          <div className="hero-text">
            <h1>Your business. <span>One intelligent operating system.</span></h1>
            <p>MAESTRO connects your company&apos;s knowledge, tools and workflows, so your team can find information, simplify operations and get more work done with AI.</p>
            <div className="ctas">
              <a className="btn" href="#early-access">Get Early Access</a>
              <a className="more" href="#how">Explore MAESTRO</a>
            </div>
          </div>
        </section>

        <Gather />

        <section className="show">
          <h2 data-in>Ask. <span>It already knows where to look.</span></h2>
          <Window />
        </section>

        <section className="can wrap">
          <dl>{capabilities.map(([title, text]) => <div key={title} data-in><dt>{title}</dt><dd>{text}</dd></div>)}</dl>
        </section>

        <section id="connections" className="works wrap">
          <div className="works-head" data-in>
            <h2>Keep the tools you have.</h2>
            <p>MAESTRO will sit on top of your software and replace none of it. These are the connections we plan to build. None is live yet, and we will only call one connected when it truly is.</p>
          </div>
          <Lantern>
            <ul>{connections.flatMap(({ tools }) => tools).map((t) => <li key={t.name}>{t.name}</li>)}</ul>
          </Lantern>
        </section>

        <section id="construction" className="build wrap">
          <div className="build-head" data-in>
            <h2>First, construction.</h2>
            <p>Few businesses juggle more documents than a builder: contracts, drawings, change orders, schedules, inspections. These are the kinds of requests MAESTRO is built for.</p>
          </div>
          <ul>{requests.map(([ask, get]) => <li key={ask} data-in><h3>{ask}</h3><p>{get}</p></li>)}</ul>
        </section>

        <section id="early-access" className="join">
          <div className="join-in">
            <div>
              <h2>Bring your business together with MAESTRO.</h2>
              <p>We are opening MAESTRO to a small number of companies first. Tell us who you are and what takes up your time.</p>
            </div>
            <div>
              <AccessForm />
              <p className="hint">We use these details only to contact you about early access.</p>
            </div>
          </div>
        </section>
      </main>
      <footer className="foot">
        <img src="/wordmark-large.webp" alt="" width={2400} height={400} loading="lazy" />
        <p><span>© {new Date().getFullYear()} MAESTRO</span><span>Your business. Intelligently.</span></p>
      </footer>
    </div>
  );
}

/** The product as it looks, with an invented project. */
function Window() {
  return (
    <figure className="window-stage">
      <div className="window">
        <div className="window-side" aria-hidden="true">
          <span className="brand"><img src="/mark-dark.webp" alt="" width={60} height={40} loading="lazy" /><img src="/wordmark.webp" alt="" width={116} height={15} loading="lazy" /></span>
          <i>New chat</i><span>Knowledge</span><span>Connections</span><span>Activity</span><span>Settings</span>
        </div>
        <div className="window-chat">
          <p className="said">Can we pour Level 3 on Thursday?</p>
          <div className="window-reply">
            <p><strong>Not yet.</strong> The pour is scheduled for Thursday<b className="cite">1</b>, but the rebar inspection is booked for Friday<b className="cite">2</b>.</p>
            <p>The contract also asks for 48 hours&apos; notice to the engineer before any pour<b className="cite">3</b>. The earliest day that meets both is Monday.</p>
          </div>
          <div className="window-box"><span>Ask about your business, or say what you need</span><i aria-hidden="true"><ArrowUp size={19} /></i></div>
        </div>
        <div className="window-source">
          <strong>Inspection log.pdf</strong><small>Page 4</small>
          <q>Level 3 slab, rebar: inspection booked for Friday, 9:00.</q>
        </div>
      </div>
      <figcaption>Illustration with an invented project</figcaption>
    </figure>
  );
}
