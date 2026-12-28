import { FootballPhoto } from "./publicFeatures/FootballPhoto";
import { lazy, memo, Suspense, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  ShieldCheck,
  Pause,
  Play,
} from "lucide-react";
import { AthleteScene } from "./AthleteScene";
import { Reveal } from "./Experience";
import { PACKAGE_PROPOSALS } from "./packageProposals";
import { useMotion } from "./motion";

const BackToTop = lazy(() => import("./publicFeatures/BackToTop"));

// A visitor can Tab into the static page while React is starting. When that
// page is replaced, keep the first keyboard stop instead of losing focus.
function preserveStartupFocus() {
  const fallback = document.querySelector(".startup-fallback");
  const root = fallback?.parentElement;
  if (!fallback || !root || !("MutationObserver" in window)) return;
  let focused = fallback.contains(document.activeElement);
  fallback.addEventListener("focusin", () => { focused = true; });
  fallback.addEventListener("focusout", event => {
    if ((event as FocusEvent).relatedTarget) focused = false;
  });
  const observer = new MutationObserver(() => {
    if (fallback.isConnected) return;
    observer.disconnect();
    if (focused && document.activeElement === document.body &&
        root.querySelector(".website-layout:not(.is-private) main.home")) {
      root.querySelector<HTMLElement>(".skip-to-content")?.focus();
    }
  });
  observer.observe(root, { childList: true });
}
preserveStartupFocus();

const media = `${import.meta.env.BASE_URL}media/`;

// Some desktop browsers preload native lazy images several screens ahead.
// Reserve the field's exact space, then load the approved image near the section.
function FieldIllustration() {
  const field = useRef<HTMLImageElement>(null);
  const [nearby, setNearby] = useState(() => !("IntersectionObserver" in window));
  useEffect(() => {
    if (nearby || !field.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setNearby(true);
        observer.disconnect();
      }
    }, { rootMargin: "600px 0px" });
    observer.observe(field.current);
    return () => observer.disconnect();
  }, [nearby]);
  return (
    <img
      ref={field}
      src={nearby ? `${media}repformed-horizontal-football-field.webp` : undefined}
      alt="Repformed-branded football field illustration"
      width={1672}
      height={941}
      style={{ aspectRatio: "1672 / 941", opacity: nearby ? 1 : 0 }}
    />
  );
}

export function Home() {
  const { enabled } = useMotion();
  return <HomeContent enabled={enabled} />;
}

// Account and library updates can render the shell several times on startup.
// Pass only the motion flag so unrelated updates skip the public page.
const HomeContent = memo(function HomeContent({ enabled }: { enabled: boolean }) {
  // Start on the same still as reduced-motion visitors when bandwidth is scarce.
  // A deliberate play request only applies to this visit.
  const [waitForPlay, setWaitForPlay] = useState(() => {
    const network = (navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string; downlink?: number };
    }).connection;
    return (
      network?.saveData === true ||
      // Without a speed estimate, let phone visitors choose when to fetch the loop.
      ((network?.downlink ?? 0) <= 0 && window.matchMedia("(max-width:700px)").matches) ||
      (network?.downlink !== undefined && network.downlink > 0 && network.downlink < 2.5) ||
      ["slow-2g", "2g", "3g"].includes(network?.effectiveType ?? "") ||
      window.matchMedia("(prefers-reduced-data: reduce)").matches
    );
  });
  const [videoPaused, setVideoPaused] = useState(false);
  const [filmFailed, setFilmFailed] = useState(false);
  const filmLabel = waitForPlay
    ? "Play background video"
    : videoPaused ? "Resume background video" : "Pause background video";
  return (
    <main className="home home-package-journey">
      <section className="hero">
        <AthleteScene paused={videoPaused} waitForPlay={waitForPlay} onFailure={setFilmFailed} onBlocked={setVideoPaused} />
        <div className="hero-copy">
          <div className="sport-tag">
            <span /> FOOTBALL · PLAYER DEVELOPMENT
          </div>
          <h1 tabIndex={-1}>
            Football training
            <br />
            <span className="electric-text">for 12 positions.</span>
          </h1>
          <p className="hero-description">
            See how your position fits the play. Parents and adult athletes
            can try a free Football IQ lesson and quiz. No account needed.
          </p>
          <p className="home-availability">
            Memberships are coming soon. You can compare packages now.
          </p>
          <div className="actions">
            <a className="button" href="#demo">
              Try the free demo <ArrowUpRight size={20} aria-hidden="true" />
            </a>
          </div>
          <div className="hero-how-link">
            <a className="text-button" href="/learn/">Browse free guides</a>
            <a className="text-button" href="#membership">Compare packages</a>
          </div>
        </div>
        {enabled && !filmFailed && (
          <button
            className="hero-motion-control"
            type="button"
            aria-label={filmLabel}
            title={filmLabel}
            aria-pressed={waitForPlay ? undefined : videoPaused}
            onClick={() => {
              if (waitForPlay) setWaitForPlay(false);
              else setVideoPaused((value) => !value);
            }}
          >
            {waitForPlay || videoPaused ? (
              <Play size={16} aria-hidden="true" />
            ) : (
              <Pause size={16} aria-hidden="true" />
            )}
          </button>
        )}
      </section>

      <div className="training-principles" aria-label="The training approach">
        {[
          "Understand the game.",
          "Practice with purpose.",
          "Keep the next step clear.",
        ].map((text, i) => (
          <div key={text}>
            <span>0{i + 1}</span>
            <p>{text}</p>
            <ArrowUpRight size={24} aria-hidden="true" />
          </div>
        ))}
      </div>

      <Reveal>
        <section
          className="page home-package-path"
          aria-labelledby="package-path-title"
        >
          <div className="section-heading">
            <div>
              <span className="eyebrow">FOUR WAYS TO BUILD YOUR GAME</span>
              <h2 id="package-path-title">
                Learn first.
                <br />
                Build from there.
              </h2>
            </div>
            <p>
              Start with understanding the game. Add guided practice, position
              focus or closer coaching support as the athlete’s needs change.
            </p>
          </div>
          <ol className="home-package-ladder">
            {PACKAGE_PROPOSALS.map((p, i) => (
              <li key={p.id}>
                <span className="package-step-number" aria-hidden="true">
                  0{i + 1}
                </span>
                <h3>{p.name}</h3>
                <p>{p.focus}</p>
                <strong>{p.cadence}</strong>
                {p.id === "position-development" && (
                  <small>
                    Adds two position drills alongside the two movement
                    sessions.
                  </small>
                )}
                {p.id === "elite-coaching" && (
                  <small>
                    Personalized feedback · up to three minutes of footage per
                    submission.
                  </small>
                )}
              </li>
            ))}
          </ol>
          <p><strong>Position training</strong> · QB, RB, TE, OL, WR, DL, LB, safety, cornerback, kicker, punter and long snapper.</p>
          <div className="home-package-path-footer">
            <span>Planned package features. Enrollment is not open.</span>
            <a className="text-button" href="#membership">
              Compare package plans <ArrowRight size={18} />
            </a>
          </div>
        </section>
      </Reveal>

      <Reveal className="athlete-paths-section">
        <section
          className="page athlete-paths"
          aria-labelledby="platform-title"
        >
          <div className="section-heading">
            <div>
              <span className="eyebrow">BUILT AROUND THE PLAYER</span>
              <h2 id="platform-title">
                Know what
                <br />
                they’re learning.
              </h2>
            </div>
            <p>
              See what the athlete is learning, what to practice and where to
              help. Parent-managed and individual adult accounts use the same
              platform.
            </p>
          </div>
          <div className="path-grid">
            <article className="path-card path-family">
              <FootballPhoto
                photo="family"
                alt=""
                loading="lazy"
                width={1440}
                height={960}
              />
              <div className="path-shade" aria-hidden="true" />
              <span className="path-tag">SUPPORT AROUND THE ATHLETE</span>
              <div className="path-copy">
                <h3>
                  Keep the week
                  <br />
                  in view.
                </h3>
                <p>
                  Our parent-managed approach connects lessons, practice history
                  and athlete permissions, keeping support close to the routine.
                </p>
                <span className="path-detail">
                  <ShieldCheck size={16} /> Parent-managed experience
                </span>
              </div>
            </article>
            <article className="path-card path-solo">
              <FootballPhoto
                photo="solo"
                alt=""
                loading="lazy"
                width={1440}
                height={2160}
              />
              <div className="path-shade" aria-hidden="true" />
              <span className="path-tag">TRAINING THAT FITS THE PLAYER</span>
              <div className="path-copy">
                <h3>
                  Give the work
                  <br />a purpose.
                </h3>
                <p>
                  Fundamental and position plans pair clear practice steps and
                  coaching cues. Elite proposes personalized corrections on
                  athlete-chosen drills.
                </p>
                <span className="path-detail">
                  All ages follow one progression by position and experience. Youth enrollment is closed.
                </span>
              </div>
            </article>
          </div>
        </section>
      </Reveal>

      <Reveal className="practice-section">
        <section
          id="how-it-works"
          className="page how-section"
          tabIndex={-1}
          aria-labelledby="how-it-works-title"
        >
          <div className="practice-intro">
            <span className="eyebrow">YOUR WEEK, WITH PURPOSE</span>
            <h2 id="how-it-works-title">A week with a clear next step.</h2>
            <p>
              Understand the lesson. Follow the practice steps. Reflect on the
              work. The planned packages use a weekly rhythm so you can
              see what to practice next.
            </p>
            <a className="text-button" href="#membership">
              Find the right package <ArrowUpRight size={19} />
            </a>
          </div>
          <div className="practice-steps">
            {[
              {
                n: "01",
                title: "Learn the why",
                text: "The Foundation plan pairs two football-IQ videos and short quizzes each week. No drills.",
              },
              {
                n: "02",
                title: "Put it into practice",
                text: "Fundamentals proposes two movement sessions a week. Position Development adds two position-specific drills each week.",
              },
              {
                n: "03",
                title: "Bring the work back",
                text: "Keep a record of participation. Elite proposes two athlete-chosen drill corrections per month, with feedback and next-step practice recommendations.",
              },
            ].map((step) => (
              <article className="practice-step" key={step.n}>
                <span>{step.n}</span>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </div>
              </article>
            ))}
          </div>
        </section>
      </Reveal>

      <Reveal>
        <section
          id="about-repformed"
          className="page home-about"
          aria-labelledby="about-repformed-title"
        >
          <FieldIllustration />
          <div>
            <span className="eyebrow">ABOUT REPFORMED</span>
            <h2 id="about-repformed-title">
              Understanding first.
              <br />
              Purpose in every rep.
            </h2>
            <p>
              Repformed is building an online football learning and training
              platform for families and adult athletes. Our approach connects
              understanding the game with clear practice instructions and
              support around the player.
            </p>
            <ul>
              <li>
                <strong>Learn the why.</strong> Give each lesson a clear
                purpose.
              </li>
              <li>
                <strong>Make practice clear.</strong> Steps, equipment and
                coaching cues in one place.
              </li>
              <li>
                <strong>Keep support close.</strong> Parent-managed experiences
                and individual adult training.
              </li>
            </ul>
            <a className="text-button" href="#staff">
              Meet the staff <ArrowRight size={18} aria-hidden="true" />
            </a>
            <p className="home-sport-note">
              Football is our first focus. Additional sports will be announced
              as programs develop.
            </p>
          </div>
        </section>
      </Reveal>

      <Reveal>
        <section className="home-finish" aria-labelledby="finish-title">
          <div className="page finish-inner">
            <div>
              <span className="eyebrow">YOUR NEXT STEP</span>
              <h2 id="finish-title">
                Find your
                <br />
                starting point.
              </h2>
            </div>
            <div className="finish-actions">
              <p>
                Tell us which package fits, or choose “Not sure yet.” No account
                or payment is needed to express interest.
              </p>
              <a className="button" href="?interest=1#membership">
                Express interest <ArrowUpRight size={20} />
              </a>
              <a className="text-button" href="#membership">
                Explore packages <ArrowRight size={17} />
              </a>
            </div>
          </div>
        </section>
      </Reveal>
      <Suspense fallback={null}>
        <BackToTop animate={enabled} />
      </Suspense>
    </main>
  );
});
import "./publicFeatures/contact-reflow.css";
