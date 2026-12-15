import { PasswordField } from "./PasswordField";
import { FamilyProfileCard } from "./FamilyProfileCard";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  PASSWORD_MIN_LENGTH,
  PASSWORD_REQUIREMENTS,
  passwordIssue,
} from "./password";
import {
  ArrowRight,
  Check,
  LockKeyhole,
  Plus,
  ShieldCheck,
  Users,
  Eye,
  EyeOff,
} from "lucide-react";
import { AGES, GOALS, LEVELS, POSITIONS } from "./model";
import {
  Accounts,
  authRedirect,
  type MemberAccount,
  type PlayerInput,
  type PrivatePlayer,
} from "./accounts";
import { Modal, Notice, Tag } from "./components";
import type { SharedState } from "./useSharedContent";
import { isStaff } from "./roles";
import { AccountAccess } from "./AccountAccess";
import { FamilyTraining } from "./family";
import { AthleteTraining } from "./FamilyTraining";
import { appSurface, nativeApp } from "./mobile";
import { WebsiteLink } from "./MobileApp";
import { AccountClosure } from "./AccountClosure";
import "./accountLifecycle.css";
import { ContentInbox } from "./DeliveryWorkspace";
import { PersonalSettings } from "./PersonalSettings";

async function athleteCredential(password: string) {
  const bytes = new TextEncoder().encode("repformed-athlete-v1:" + password);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return "Rf1!" + Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
}

function authMode(
  signupEnabled: boolean,
): "signin" | "signup" | "recover" | "verify" {
  const value = new URLSearchParams(location.search).get("authAction");
  return value === "recover" ||
    value === "verify" ||
    (value === "signup" && signupEnabled)
    ? value
    : "signin";
}

function focusProfileChoice(id: string) {
  requestAnimationFrame(() => {
    const button = document.querySelector<HTMLElement>(
      `[data-profile-training="${id}"]`,
    );
    (button || document.querySelector<HTMLElement>("main h1"))?.focus();
  });
}
export function MemberAccountPage({
  shared,
  workspace = false,
  profiles = false,
}: {
  shared: SharedState;
  workspace?: boolean;
  profiles?: boolean;
}) {
  if (shared.loading)
    return (
      <main className="page narrow member-page">
        <h1 tabIndex={-1}>Connecting your account…</h1>
        <p role="status">Checking the secure account service.</p>
      </main>
    );
  if (!shared.service || !shared.membersEnabled)
    return (
      <main className="page member-page">
        <div className="member-heading">
          <Tag>MEMBER ACCOUNTS · ACTIVATION PENDING</Tag>
          <h1 tabIndex={-1}>
            Your own space.
            <br />
            <span className="electric-text">Your player’s next chapter.</span>
          </h1>
          <p>
            Private accounts for adult players and parent-managed families. The
            public sample demo is ready to explore while the account service is
            connected.
          </p>
        </div>
        <div className="member-layout">
          <section className="panel member-panel">
            <LockKeyhole size={30} />
            <h2>Private profiles are being connected.</h2>
            <p>
              Registration is not open yet. No real player information is
              collected on this screen.
            </p>
            <Notice>
              The account database and email service still need owner setup.
              This page will offer real signup once that connection has been
              activated and tested.
            </Notice>
            {appSurface() ? (
              <a className="button" href="#app-help">
                Sign-in help <ArrowRight size={18} />
              </a>
            ) : (
              <a className="button" href="#onboarding">
                Try the sample demo <ArrowRight size={18} />
              </a>
            )}
          </section>
          <AccountPrinciples />
        </div>
      </main>
    );
  return (
    <ConnectedAccount
      key={shared.session?.user.id || "visitor"}
      shared={shared}
      service={new Accounts(shared.service.client)}
      workspace={workspace}
      profiles={profiles}
    />
  );
}
function AccountPrinciples() {
  return (
    <aside className="panel member-panel member-principles">
      <ShieldCheck size={28} />
      <h2>Built around your household.</h2>
      <ul>
        <li>
          Parents manage family athletes and decide whether each one may record
          practice independently.
        </li>
        <li>Private profiles. No public roster or direct messages.</li>
        <li>
          Only a nickname, age group and football preferences. No birth dates,
          school, address or profile photo is required. Video review uses
          separate, optional private uploads.
        </li>
        <li>
          Demo players and practice history never become real member records.
        </li>
      </ul>
      <p>
        Monthly packages and payments are not active. Creating a profile does
        not start a subscription.
      </p>
    </aside>
  );
}
function ConnectedAccount({
  shared,
  service,
  workspace,
  profiles,
}: {
  shared: SharedState;
  service: Accounts;
  workspace: boolean;
  profiles: boolean;
}) {
  const client = service.client;
  const [familyService] = useState(() => new FamilyTraining(client));
  const [trainingPlayer, setTrainingPlayer] = useState<PrivatePlayer | null>(
    null,
  );
  const profileReturnId = useRef("");
  const profileRegion = useRef<HTMLElement | null>(null);
  const memberHeading = useRef<HTMLHeadingElement | null>(null);
  const savedProfileFocus = useRef<string | null>(null);
  const deletedSelectedProfile = useRef(false);
  const [guardianManaged, setGuardianManaged] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [mode, setMode] = useState<"signin" | "signup" | "recover" | "verify">(
    () => authMode(shared.signupEnabled),
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [adult, setAdult] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [kind, setKind] = useState<"parent" | "adult">("parent");
  const profileKind =
    shared.role === "athlete"
      ? "adult"
      : shared.role === "parent"
        ? "parent"
        : kind;
  const [account, setAccount] = useState<MemberAccount | null>(null);
  const [players, setPlayers] = useState<PrivatePlayer[]>([]);
  const [under18Enabled, setUnder18Enabled] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [draft, setDraft] = useState<{
    id: string;
    player?: PrivatePlayer;
  } | null>(null);
  const [remove, setRemove] = useState<PrivatePlayer | null>(null);
  const [deleteData, setDeleteData] = useState(false);
  const [deleteText, setDeleteText] = useState("");
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [recovery, setRecovery] = useState(
    () => new URL(window.location.href).searchParams.get("flow") === "recovery",
  );
  const userId = shared.session?.user.id;
  // The parent keys this component by identity. Requests from a signed-out
  // account cannot populate the next account's view, including cross-tab logout.
  useEffect(() => {
    if (
      !userId ||
      !shared.accessReady ||
      shared.accessError ||
      isStaff(shared.role) ||
      (!workspace && !profiles)
    )
      return;
    let stopped = false;
    void new Accounts(client)
      .load()
      .then((result) => {
        if (!stopped) {
          setAccount(result.account);
          setPlayers(result.players);
          setGuardianManaged(result.guardianManaged);
          setUnder18Enabled(result.under18Enabled);
          setLoaded(true);
          if (profiles) {
            const target = new URLSearchParams(location.search).get(
              "playerProfile",
            );
            const selected =
              result.players.find(
                (p) => p.id === target && p.owner_id === userId,
              ) || null;
            profileReturnId.current = selected?.id || "";
            setTrainingPlayer(selected);
          }
        }
      })
      .catch((e: Error) => {
        if (!stopped) {
          setError(e.message);
          setLoaded(false);
        }
      });
    return () => {
      stopped = true;
    };
  }, [
    client,
    userId,
    shared.accessReady,
    shared.accessError,
    shared.role,
    workspace,
    profiles,
  ]);
  async function act(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    shared.clearConnectionError();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "The request did not finish. Please reconnect and retry.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function refresh() {
    const result = await service.load();
    setAccount(result.account);
    setPlayers(result.players);
    setGuardianManaged(result.guardianManaged);
    setTrainingPlayer(null);
    setUnder18Enabled(result.under18Enabled);
    setLoaded(true);
  }
  const linkedPlayer = players.find((p) => p.owner_id !== userId);
  const ownedPlayers = players.filter((p) => p.owner_id === userId);
  const familyOverview = profiles && shared.role === "parent" && !!userId && !recovery;
  const selectedFamilyPlayer = profiles ? ownedPlayers.find(p => p.id === new URLSearchParams(location.search).get("athleteProfile")) : undefined;
  useEffect(() => {
    const id = savedProfileFocus.current;
    if (deletedSelectedProfile.current && !remove) {
      deletedSelectedProfile.current = false;
      memberHeading.current?.focus();
    }
    if (draft || !id) return;
    savedProfileFocus.current = null;
    const choice = document.querySelector<HTMLElement>(
      `[data-profile-summary="${CSS.escape(id)}"]`,
    );
    (choice ?? memberHeading.current)?.focus();
  }, [draft, remove]);
  useEffect(() => {
    const back = () => {
      if (!userId && !lock.current) {
        setMode(authMode(shared.signupEnabled));
        setPassword("");
        setShowPassword(false);
        setError("");
        setMessage("");
        requestAnimationFrame(() =>
          document.querySelector<HTMLElement>(".auth-page h1")?.focus(),
        );
      }
      if (profiles) {
        const target = new URLSearchParams(location.search).get(
          "playerProfile",
        );
        const selected =
          players.find((p) => p.id === target && p.owner_id === userId) || null;
        setTrainingPlayer(selected);
        if (!selected) focusProfileChoice(profileReturnId.current);
        else requestAnimationFrame(() => profileRegion.current?.focus());
      }
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [players, profiles, userId, shared.signupEnabled]);
  function openProfile(player: PrivatePlayer) {
    profileReturnId.current = player.id;
    const u = new URL(location.href);
    u.searchParams.set("playerProfile", player.id);
    history.pushState({ repformedProfileDetail: true }, "", u);
    setTrainingPlayer(player);
    requestAnimationFrame(() => profileRegion.current?.focus());
  }
  function closeProfile() {
    if (history.state?.repformedProfileDetail) {
      history.back();
      return;
    }
    const u = new URL(location.href);
    u.searchParams.delete("playerProfile");
    history.replaceState(null, "", u);
    setTrainingPlayer(null);
    focusProfileChoice(profileReturnId.current);
  }
  function switchMode(next: typeof mode) {
    if (next !== mode) {
      const u = new URL(location.href);
      if (next === "signin") u.searchParams.delete("authAction");
      else u.searchParams.set("authAction", next);
      history.pushState({ repformedAuthMode: next }, "", u);
    }
    setMode(next);
    setPassword("");
    setShowPassword(false);
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(".auth-page h1")?.focus(),
    );
    setError("");
    setMessage("");
  }
  function clearRecovery() {
    const url = new URL(window.location.href);
    url.searchParams.delete("flow");
    window.history.replaceState(null, "", url);
    setRecovery(false);
  }
  async function authenticate(event: FormEvent) {
    event.preventDefault();
    await act(async () => {
      if (mode === "signup") {
        if (!shared.signupEnabled)
          throw new Error(
            "Public registration is not open. Use your activation email or sign in with an existing pilot account.",
          );
        if (!adult)
          throw new Error(
            "Accounts must be created by someone aged 18 or older.",
          );
        const issue = passwordIssue(password);
        if (issue) throw new Error(issue);
        const result = await client.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: authRedirect() },
        });
        if (result.error)
          throw new Error(
            "Signup could not be completed. Check the email and password, then retry. If you already have an account, sign in or reset your password.",
          );
        setPassword("");
        setMessage(
          "Check your email to verify your account. Open the link in this browser, then sign in. If you already registered, use Sign in or Forgot password.",
        );
      } else if (mode === "verify") {
        const result = await client.auth.resend({
          type: "signup",
          email: email.trim(),
          options: { emailRedirectTo: authRedirect() },
        });
        if (result.error)
          throw new Error(
            "A verification email could not be requested. Reconnect, wait briefly, and retry.",
          );
        setMessage(
          "If this email has an unverified account, a fresh verification link has been requested. Check your inbox and open it in this browser.",
        );
      } else if (mode === "recover") {
        const result = await client.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: authRedirect(true),
        });
        if (result.error)
          throw new Error(
            "A recovery email could not be requested. Reconnect and try again.",
          );
        setMessage(
          "If an account exists for that email, a reset link has been requested. Open the link in this browser. Check spam, then request a fresh link if needed.",
        );
      } else {
        const result = await client.auth.signInWithPassword({
          email: email.includes("@")
            ? email.trim()
            : `${email.trim().toLowerCase()}@athletes.repformed.invalid`,
          password: email.includes("@") ? password : await athleteCredential(password),
        });
        if (result.error)
          throw new Error(
            "Sign-in failed. Check your email, verification and password, then try again.",
          );
        setPassword("");
        if (!recovery) window.location.hash = "workspace";
      }
    });
  }
  if (userId && !recovery && !shared.accessReady)
    return (
      <main className="page narrow">
        <h1 tabIndex={-1}>Opening your account…</h1>
        <p role="status">Checking your account permissions.</p>
      </main>
    );
  if (userId && !recovery && shared.accessError)
    return (
      <main className="page narrow">
        <h1 tabIndex={-1}>Account access could not be verified.</h1>
        <p role="alert">{shared.accessError}</p>
        <div className="actions">
          <button
            className="button"
            disabled={busy}
            onClick={() => void act(shared.refreshAccess)}
          >
            Retry account access
          </button>
          <button
            className="button secondary"
            disabled={busy}
            onClick={() => void act(shared.signOut)}
          >
            {appSurface() ? "Sign out" : "Sign out of this browser"}
          </button>
        </div>
      </main>
    );
  if (userId && !recovery && isStaff(shared.role))
    return (
      <StaffAccount
        shared={shared}
        busy={busy}
        error={error}
        message={message}
        onSignOut={() => void act(shared.signOut)}
        onChangePassword={() => {
          const url = new URL(window.location.href);
          url.searchParams.set("flow", "recovery");
          window.history.replaceState(null, "", url);
          setRecovery(true);
        }}
      />
    );
  if (userId && !recovery && !workspace && !profiles)
    return (
      <PersonalSettings
        shared={shared}
        busy={busy}
        error={error}
        message={message}
        onSignOut={() => void act(shared.signOut)}
        onChangePassword={() => {
          const url = new URL(location.href);
          url.searchParams.set("flow", "recovery");
          history.replaceState(null, "", url);
          setRecovery(true);
        }}
      />
    );
  return (
    <main
      className={`page member-page ${familyOverview && !selectedFamilyPlayer ? "family-roster" : ""} ${!userId ? "auth-page" : ""} ${workspace ? "workspace-page" : ""} ${workspace && linkedPlayer?.age_group !== "18+" && linkedPlayer ? "junior-workspace" : ""}`}
    >
      {shared.connectionError && (
        <p className="form-error member-feedback" role="alert">
          {shared.connectionError}
        </p>
      )}
      <div className="member-heading">
        {(!familyOverview || selectedFamilyPlayer) && <Tag>
          <LockKeyhole size={14} />{" "}
          {userId ? "PRIVATE PROFILES" : "ACCOUNT ACCESS"}
        </Tag>}
        <h1 ref={memberHeading} tabIndex={-1}>
          {recovery && userId
            ? "Reset your password."
            : workspace && userId
              ? shared.role === "parent"
                ? "Your family. Their next step."
                : linkedPlayer && linkedPlayer.age_group !== "18+"
                  ? "Ready for your next practice?"
                  : "Your training. Your next step."
              : userId
                ? shared.role === "parent"
                  ? selectedFamilyPlayer?.nickname || "Family controls"
                  : "Your athlete profile."
                : mode === "recover"
                  ? "Reset your password."
                  : mode === "verify"
                    ? "Verify your email."
                    : mode === "signup"
                      ? "Create your account."
                      : "Welcome back."}
        </h1>
        <p>
          {workspace && userId
            ? shared.role === "parent"
              ? "Add your family athletes, choose their permissions and review practice, one athlete at a time."
              : "One individual profile. Your own plan and honest practice history."
            : userId
              ? familyOverview ? selectedFamilyPlayer ? "Manage athlete details and sign-in." : "Choose an athlete to view their package, manage their login, or update their profile." : linkedPlayer ? "Your position, experience, and training focus." : "Your household’s profiles stay separate from the public demo."
              : "One account for your training and your team."}
        </p>
      </div>
      {error && (
        <p className="form-error member-feedback" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="member-feedback" role="status">
          {message}
        </p>
      )}
      {shared.accountNotice && (
        <p className="member-feedback" role="status">
          {shared.accountNotice}
        </p>
      )}
      {userId && !recovery && workspace && shared.deliveryMonitoringEnabled && (
        <ContentInbox key={userId} client={client} actor={userId} />
      )}
      {userId && !recovery && !workspace && !profiles && (
        <>
          <a className="button workspace-entry" href="#workspace">
            Open my workspace <ArrowRight size={18} />
          </a>
          <AccountAccess shared={shared} />
        </>
      )}
      {userId &&
        !recovery &&
        !linkedPlayer &&
        (shared.role === null || shared.role === "athlete") &&
        !ownedPlayers.length && (
          <section className="panel member-panel family-join">
            <h2>Have a parent’s athlete access code?</h2>
            <p>
              Connect to your individual athlete profile in the family. This
              does not give access to siblings or parent controls. Real child
              access remains closed until verified consent setup is complete.
            </p>
            <form
              className="member-form"
              onSubmit={(e) => {
                e.preventDefault();
                void act(async () => {
                  await familyService.accept(joinCode);
                  setJoinCode("");
                  await shared.refreshAccess();
                  await refresh();
                });
              }}
            >
              <label>
                Parent’s private athlete access code
                <input
                  autoComplete="off"
                  required
                  maxLength={64}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  disabled={busy}
                />
              </label>
              <button
                className="button"
                disabled={busy || joinCode.trim().length !== 64}
              >
                Connect my athlete profile
              </button>
            </form>
          </section>
        )}
      {!userId ? (
        <div className="member-layout">
          <section className="panel member-panel">
            {!shared.signupEnabled && (
              <p className="auth-availability">
                Invited accounts only. Public registration is not open yet.
              </p>
            )}
            {shared.signupEnabled && (
              <div
                className="scene-tabs"
                role="group"
                aria-label="Account access"
              >
                <button
                  disabled={busy}
                  aria-pressed={mode === "signin"}
                  onClick={() => switchMode("signin")}
                >
                  Sign in
                </button>
                {shared.signupEnabled &&
                  (appSurface() ? (
                    <WebsiteLink path="#account">
                      Set up account on website
                    </WebsiteLink>
                  ) : (
                    <button
                      disabled={busy}
                      aria-pressed={mode === "signup"}
                      onClick={() => switchMode("signup")}
                    >
                      Create account
                    </button>
                  ))}
              </div>
            )}
            <h2 className="account-sr-only">Account access form</h2>
            <form
              className="member-form"
              onSubmit={(event) => void authenticate(event)}
            >
              <fieldset disabled={busy}>
                <label>
                  {mode === "signin"
                    ? "Email or athlete username"
                    : mode === "signup"
                      ? "Adult email"
                      : "Account email"}
                  <input
                    type={mode === "signin" ? "text" : "email"}
                    autoComplete="username"
                    required
                    maxLength={254}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>
                {(mode === "signin" || mode === "signup") && (
                  <label>
                    Password
                    <span className="password-control">
                      <input
                        type={showPassword ? "text" : "password"}
                        aria-label="Password"
                        aria-describedby={
                          mode === "signup" ? "signup-password-help" : undefined
                        }
                        autoComplete={
                          mode === "signup"
                            ? "new-password"
                            : "current-password"
                        }
                        minLength={
                          mode === "signup" ? PASSWORD_MIN_LENGTH : undefined
                        }
                        maxLength={128}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                      <button
                        type="button"
                        aria-label={
                          showPassword ? "Hide password" : "Show password"
                        }
                        aria-pressed={showPassword}
                        onClick={() => setShowPassword((v) => !v)}
                      >
                        {showPassword ? (
                          <EyeOff size={19} />
                        ) : (
                          <Eye size={19} />
                        )}
                      </button>
                    </span>
                    {mode === "signup" && (
                      <small id="signup-password-help">
                        {PASSWORD_REQUIREMENTS} Never use a child’s email for
                        this account.
                      </small>
                    )}
                  </label>
                )}
                {mode === "signup" && (
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={adult}
                      required
                      onChange={(e) => setAdult(e.target.checked)}
                    />
                    I am 18 or older. I will manage any under-18 player as their
                    parent or legal guardian.
                  </label>
                )}
                <p className="member-fineprint">
                  Your private account stays separate from the public demo.{" "}
                  <button
                    className="text-button"
                    type="button"
                    onClick={() => setPrivacyOpen(true)}
                  >
                    Read profile privacy details
                  </button>
                </p>
                <button className="button full" disabled={busy}>
                  {busy
                    ? "Please wait…"
                    : mode === "signup"
                      ? "Create adult account"
                      : mode === "verify"
                        ? "Resend verification link"
                        : mode === "recover"
                          ? "Send reset link"
                          : "Sign in securely"}
                  <ArrowRight size={18} />
                </button>
                {mode === "signin" &&
                  (appSurface() ? (
                    <WebsiteLink path="?authAction=recover#account">
                      Reset password on website
                    </WebsiteLink>
                  ) : (
                    <button
                      className="text-button"
                      type="button"
                      onClick={() => switchMode("recover")}
                    >
                      Forgot password?
                    </button>
                  ))}
                {mode === "signin" &&
                  (appSurface() ? (
                    <WebsiteLink path="?authAction=verify#account">
                      Verify email on website
                    </WebsiteLink>
                  ) : (
                    <button
                      className="text-button"
                      type="button"
                      onClick={() => switchMode("verify")}
                    >
                      Resend verification email
                    </button>
                  ))}
                {(mode === "recover" || mode === "verify") && (
                  <button
                    className="text-button"
                    type="button"
                    onClick={() => switchMode("signin")}
                  >
                    Back to sign in
                  </button>
                )}
              </fieldset>
            </form>
          </section>
          {mode === "signup" ? (
            <AccountPrinciples />
          ) : (
            <details className="auth-secondary">
              <summary>New to Repformed?</summary>
              <p>
                Account access is currently by invitation.{" "}
                <a href="#membership">Explore packages and express interest</a>{" "}
                without creating an account.
              </p>
              <a href="#contact">Need help with an invitation?</a>
            </details>
          )}
        </div>
      ) : recovery ? (
        <section className="panel member-panel account-narrow">
          <h2>Choose a new password.</h2>
          <form
            className="member-form"
            onSubmit={(e) => {
              e.preventDefault();
              void act(async () => {
                const issue = passwordIssue(password);
                if (issue) throw new Error(issue);
                const result = await client.auth.updateUser({ password });
                if (result.error)
                  throw new Error(
                    "The password could not be updated. Request a fresh recovery link and try again.",
                  );
                setPassword("");
                clearRecovery();
                setMessage("Password updated. You are signed in.");
              });
            }}
          >
            <label>
              New password
              <PasswordField
                
                autoComplete="new-password"
                required
                minLength={PASSWORD_MIN_LENGTH}
                aria-describedby="new-password-help"
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={busy}
              />
            </label>
            <small id="new-password-help">{PASSWORD_REQUIREMENTS}</small>
            <button className="button" disabled={busy}>
              Save new password
            </button>
            <button
              className="text-button"
              type="button"
              disabled={busy}
              onClick={clearRecovery}
            >
              Cancel password change
            </button>
          </form>
        </section>
      ) : !loaded ? (
        <section className="panel member-panel">
          <p role="status">
            {error
              ? "Profiles could not be loaded."
              : "Loading your private account…"}
          </p>
          {error && (
            <button
              className="button"
              disabled={busy}
              onClick={() => void act(refresh)}
            >
              Retry connection
            </button>
          )}
        </section>
      ) : trainingPlayer ? (
        <>
          <button className="button secondary" onClick={closeProfile}>
            Back to athlete profiles
          </button>
          <section
            ref={profileRegion}
            tabIndex={-1}
            aria-label="Athlete training and permissions"
          >
            <AthleteTraining
              controlsOnly={account?.account_type === "parent"}
              key={trainingPlayer.id}
              player={trainingPlayer}
              service={familyService}
              client={client}
            />
          </section>
        </>
      ) : linkedPlayer && !workspace && linkedPlayer.age_group !== "18+" ? (
        <section className="panel member-panel" aria-label="My athlete details">
          <h2>{linkedPlayer.nickname}</h2>
          <dl className="athlete-details-list">
            <div><dt>Age group</dt><dd>{linkedPlayer.age_group}</dd></div>
            <div><dt>Position</dt><dd>{linkedPlayer.position}</dd></div>
            <div><dt>Experience</dt><dd>{linkedPlayer.experience}</dd></div>
            <div><dt>Training focus</dt><dd>{linkedPlayer.goal}</dd></div>
          </dl>
          <p>Your parent can update these details in Family controls.</p>
        </section>
      ) : linkedPlayer ? (
        <>
          <Notice>
            You are connected as one individual athlete in a family. Only your
            own athlete profile and practice history are shown.
          </Notice>
          <AthleteTraining
            key={linkedPlayer.id}
            player={linkedPlayer}
            service={familyService}
            client={client}
            onConnectionChange={refresh}
            junior={linkedPlayer.age_group !== "18+"}
          />
        </>
      ) : guardianManaged ? (
        <section className="panel member-panel">
          <h2>Your parent manages athlete access.</h2>
          <p>
            Your connection is paused or unavailable. Ask your parent to review
            your access. You cannot switch this account to an adult or parent
            account yourself.
          </p>
        </section>
      ) : !account ? (
        <div className="member-layout">
          <section className="panel member-panel">
            <h2>Who is the training for?</h2>
            <p>
              Signed in as {shared.session?.user.email}. Your account starts
              empty.
            </p>
            <form
              className="member-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!adult || !privacy) return;
                void act(async () => {
                  const saved = await service.setup(profileKind);
                  setAccount(saved);
                  await shared.refreshAccess();
                  setPlayers([]);
                  setMessage(
                    "Account ready. Add a private player profile when you’re ready.",
                  );
                });
              }}
            >
              <fieldset disabled={busy}>
                <label>
                  Account type
                  <select
                    value={profileKind}
                    disabled={
                      shared.role === "parent" || shared.role === "athlete"
                    }
                    onChange={(e) => setKind(e.target.value as typeof kind)}
                  >
                    <option value="parent">Parent / legal guardian</option>
                    <option value="adult">Athlete (18+ only)</option>
                  </select>
                </label>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    required
                    checked={adult}
                    onChange={(e) => setAdult(e.target.checked)}
                  />
                  I am 18 or older
                  {profileKind === "parent"
                    ? " and I am the parent or legal guardian of any under-18 player I add"
                    : " and will only add adult players"}
                  .
                </label>
                <button
                  className="text-button"
                  type="button"
                  onClick={() => setPrivacyOpen(true)}
                >
                  Read profile privacy details
                </button>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    required
                    checked={privacy}
                    onChange={(e) => setPrivacy(e.target.checked)}
                  />
                  I understand what is stored and how to delete profile data. I
                  will use nicknames and keep identifying child information out
                  of profiles.
                </label>
                <button
                  className="button"
                  disabled={!adult || !privacy || busy}
                >
                  Finish account setup <Check size={18} />
                </button>
              </fieldset>
            </form>
          </section>
          <AccountPrinciples />
        </div>
      ) : (
        <>
          {workspace &&
            account.account_type === "adult" &&
            ownedPlayers.length === 1 && (
              <AthleteTraining
                player={ownedPlayers[0]}
                service={familyService}
                client={client}
              />
            )}
          {workspace && account.account_type === "parent" && (
            <div className="workspace-metrics">
              <div>
                <strong>{ownedPlayers.length}</strong>
                <span>Private family athletes</span>
              </div>
              <div>
                <strong>You decide</strong>
                <span>Separate recording permission for each athlete</span>
              </div>
              <div>
                <strong>Parent review</strong>
                <span>Athlete reports wait for your approval</span>
              </div>
            </div>
          )}
          {selectedFamilyPlayer ? <a className="text-button" href="./#profiles">← Family controls</a> : <div className="member-toolbar">
            {familyOverview ? <h2 className="family-roster-title">Your athletes <span>{ownedPlayers.length}</span></h2> : <div>
              <Tag>
                {account.account_type === "parent"
                  ? "PARENT / GUARDIAN"
                  : "PERSONAL ATHLETE PROFILE"}
              </Tag>
              <p>{shared.session?.user.email}</p>
            </div>}
            <div className="actions">
              {(!familyOverview || !!error) && <button
                className="button secondary"
                disabled={busy || !!draft}
                onClick={() => void act(refresh)}
              >
                Refresh profiles
              </button>}
              <button
                className="button"
                disabled={
                  busy ||
                  !!draft ||
                  (shared.role === "athlete" && players.length >= 1)
                }
                onClick={() => setDraft({ id: crypto.randomUUID() })}
              >
                <Plus size={18} />
                {familyOverview ? "Add athlete" : "Add player"}
              </button>
            </div>
          </div>}
          {draft ? (
            <PlayerEditor
              key={draft.id}
              account={account}
              under18Enabled={under18Enabled}
              existing={draft.player}
              busy={busy}
              onCancel={() => {
                setDraft(null);
                setError("");
              }}
              onSave={(input) =>
                void act(async () => {
                  const saved = await service.save(
                    draft.id,
                    input,
                    draft.player?.version,
                  );
                  setPlayers((old) => [
                    ...old.filter((p) => p.id !== saved.id),
                    saved,
                  ]);
                  setDraft(null);
                  savedProfileFocus.current = saved.id;
                  setMessage("Private player profile saved.");
                })
              }
            />
          ) : players.length ? (
            <div className={selectedFamilyPlayer ? "family-profile-detail" : "family-control-rows"}>
              {(selectedFamilyPlayer ? [selectedFamilyPlayer] : ownedPlayers).map((player) => (
                <FamilyProfileCard expanded={!!selectedFamilyPlayer} key={player.id} player={player} client={client} parent={account.account_type==="parent"}>
                  {shared.session?.user.email?.toLowerCase() ===
                    "repformed@gmail.com" && (
                    <section className="rf-login-settings">
                      <h3>Athlete username &amp; password</h3>
                      <form
                        className="member-form"
                        onSubmit={(event) => {
                          event.preventDefault();
                          const form = event.currentTarget;
                          const fields = new FormData(form);
                          void act(async () => {
                            const result = await client.functions.invoke(
                              "showcase-athlete-login",
                              {
                                body: {
                                  profile: player.id,
                                  username: fields.get("username"),
                                  password: fields.get("password"),
                                },
                              },
                            );
                            if (result.error)
                              throw new Error(
                                "Unable to save. Check the username and try again.",
                              );
                            form.reset();
                            setMessage(
                              "Athlete login saved for " +
                                player.nickname +
                                ".",
                            );
                          });
                        }}
                      >
                        <label>
                          Username
                          <input
                            name="username"
                            required
                            pattern="[A-Za-z0-9][A-Za-z0-9_.\\-]{2,29}"
                            autoComplete="off"
                          />
                        </label>
                        <label>
                          New password (6–72 characters)
                          <PasswordField
                            name="password"
                            
                            required
                            minLength={6}
                            title="Use any mix of letters, numbers, spaces, or symbols."
                            maxLength={72}
                            autoComplete="new-password"
                          />
                        </label>
                        <button disabled={busy}>Save athlete login</button>
                      </form>
                    </section>
                  )}
                  <p>
                    Age {player.age_group} · {player.position}
                  </p>
                  <dl>
                    <div>
                      <dt>Experience</dt>
                      <dd>{player.experience}</dd>
                    </div>
                    <div>
                      <dt>Focus</dt>
                      <dd>{player.goal}</dd>
                    </div>
                  </dl>
                  <div className="actions">
                    <button
                      className="button"
                      disabled={busy}
                      onClick={() => openProfile(player)}
                      data-profile-training={player.id}
                    >
                      Athlete permissions
                    </button>
                    <button
                      className="button secondary"
                      disabled={busy}
                      onClick={() => setDraft({ id: player.id, player })}
                    >
                      Edit {player.nickname}
                    </button>
                    <button
                      className="text-button"
                      disabled={busy}
                      onClick={() => setRemove(player)}
                    >
                      Delete {player.nickname}
                    </button>
                  </div>
                </FamilyProfileCard>
              ))}
            </div>
          ) : (
            <section className="panel member-panel empty-private">
              <Users size={36} />
              <h2>A fresh start for your players.</h2>
              <p>
                No profiles yet. Add a nickname, an age group and a few football
                preferences. Demo players will stay in the demo.
              </p>
              <button
                className="button"
                disabled={busy}
                onClick={() => setDraft({ id: crypto.randomUUID() })}
              >
                Add your first player <Plus size={18} />
              </button>
            </section>
          )}
          <div className="member-data-actions">
            <button
              className="text-button"
              onClick={() => setPrivacyOpen(true)}
            >
              Profile privacy details
            </button>
            {!shared.accountLifecycleEnabled && (
              <button
                className="text-button"
                disabled={busy || !!draft}
                onClick={() => {
                  setDeleteText("");
                  setDeleteData(true);
                }}
              >
                Delete member profile data
              </button>
            )}
          </div>
        </>
      )}
      {userId && !workspace && !profiles && shared.accountLifecycleEnabled && (
        <AccountClosure key={userId} shared={shared} />
      )}
      {userId && !profiles && (
        <div className="member-signout">
          <button
            className="button secondary"
            disabled={busy}
            onClick={() =>
              void act(async () => {
                await shared.signOut();
                clearRecovery();
              })
            }
          >
            {appSurface() ? "Sign out" : "Sign out of this browser"}
          </button>
          <p>Sign out before handing a shared device to someone else.</p>
        </div>
      )}

      {remove && (
        <Modal
          title={`Delete ${remove.nickname}’s profile?`}
          onClose={() => {
            if (!busy) setRemove(null);
          }}
        >
          <p>
            This permanently deletes this private player profile and its
            recorded workouts and family connection. The fictional demo is
            unaffected.
          </p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="actions">
            <button
              className="button danger"
              disabled={busy}
              onClick={() =>
                void act(async () => {
                  await service.remove(remove);
                  const url = new URL(location.href);
                  if (url.searchParams.get("athleteProfile") === remove.id) {
                    url.searchParams.delete("athleteProfile");
                    history.replaceState(history.state, "", url);
                    deletedSelectedProfile.current = true;
                  }
                  setPlayers((old) => old.filter((p) => p.id !== remove.id));
                  setRemove(null);
                  setMessage("Player profile deleted.");
                })
              }
            >
              Delete player profile
            </button>
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => setRemove(null)}
            >
              Keep profile
            </button>
          </div>
        </Modal>
      )}
      {deleteData && (
        <Modal
          title="Delete your member profile data?"
          onClose={() => {
            if (!busy) setDeleteData(false);
          }}
        >
          <p>
            This permanently removes your player profiles, their workout
            records, family connections and member setup. Your email login
            remains with the authentication provider. Full login erasure
            requires the project owner through Supabase Auth; there is no
            automatic billing or subscription to cancel.
          </p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <label>
            Type DELETE to confirm
            <input
              value={deleteText}
              onChange={(e) => setDeleteText(e.target.value)}
              disabled={busy}
              autoComplete="off"
            />
          </label>
          <div className="actions">
            <button
              className="button danger"
              disabled={deleteText !== "DELETE" || busy}
              onClick={() =>
                void act(async () => {
                  await service.deleteData();
                  setPlayers([]);
                  setAccount(null);
                  setDeleteData(false);
                  setAdult(false);
                  setPrivacy(false);
                  setMessage(
                    "Member setup and all player profiles deleted. Your email login still exists.",
                  );
                })
              }
            >
              Permanently delete profile data
            </button>
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => setDeleteData(false)}
            >
              Keep my data
            </button>
          </div>
        </Modal>
      )}
      {privacyOpen && (
        <Modal
          title="Your profile privacy"
          onClose={() => setPrivacyOpen(false)}
        >
          <p>
            Repformed stores the adult’s email and login credentials through
            Supabase Auth. Member records store your account type,
            acknowledgment time, and each player’s nickname, age group, football
            position, experience and goal. Do not enter full names, birth dates,
            school details, health information or photos.
          </p>
          <p>
            Profiles are private to their household and explicitly linked
            individual athlete. Coaches do not receive general profile access;
            optional video review is limited to the assigned coach. Real
            under-18 enrollment and junior logins remain closed. Adult status
            and guardianship are self-attested; verified guardian consent and
            identity checks still require separate launch work.
          </p>
          <p>
            {nativeApp()
              ? "Your login session is saved in the iOS Keychain."
              : "Your login session is saved in this browser."}{" "}
            Profile details are fetched online and are not saved into demo
            storage or the app’s offline cache. The fictional demo remains
            separate.{" "}
            {shared.accountLifecycleEnabled
              ? "Customer account deletion includes the email login, owned profiles/history and private clips after password confirmation. Staff content and guardian-managed closure use assisted review. Other households keep their own records with your reporter identity removed. A minimal receipt retains the request ID, status, counts and dates without your email. Provider backups and already-downloaded copies follow their applicable retention rules."
              : "Profile deletion is available in your account; provider backup retention and complete email-login erasure require the project owner."}
          </p>
          <p>
            This is the adult pilot disclosure,{" "}
            {shared.accountLifecycleEnabled
              ? "version adult-pilot-lifecycle-2026-10"
              : "version profile-pilot-2026-10"}
            . A reviewed privacy policy, verified parental-consent process,
            support contact and retention policy are still required before
            public enrollment of children.
          </p>
          <button className="button" onClick={() => setPrivacyOpen(false)}>
            Close privacy details
          </button>
        </Modal>
      )}
    </main>
  );
}
function PlayerEditor({
  account,
  under18Enabled,
  existing,
  busy,
  onCancel,
  onSave,
}: {
  account: MemberAccount;
  under18Enabled: boolean;
  existing?: PrivatePlayer;
  busy: boolean;
  onCancel: () => void;
  onSave: (input: PlayerInput) => void;
}) {
  const [input, setInput] = useState<PlayerInput>(
    existing || {
      nickname: "",
      age_group: "18+",
      sport: "football",
      position: "Explore all positions",
      experience: "New to the game",
      goal: "Coordination",
      guardian_confirmed: false,
    },
  );
  const change = <K extends keyof PlayerInput>(key: K, value: PlayerInput[K]) =>
    setInput((old) => ({ ...old, [key]: value }));
  return (
    <section className="panel member-panel account-narrow">
      <h2>{existing ? "Edit private player" : "Add a private player"}</h2>
      <p>
        Use a nickname, not a full name. All under-18 profiles must be
        parent-managed.
      </p>
      {!under18Enabled && (
        <Notice>
          Under-18 enrollment is not open yet. Adult profiles are available;
          children’s profiles require the parental-consent and privacy setup to
          be completed first.
        </Notice>
      )}
      <form
        className="member-form"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(input);
        }}
      >
        <fieldset disabled={busy}>
          <label>
            Player nickname
            <input
              required
              maxLength={40}
              autoComplete="off"
              value={input.nickname}
              onChange={(e) => change("nickname", e.target.value)}
            />
          </label>
          <label>
            Age group
            <select
              aria-label="Age group"
              value={input.age_group}
              onChange={(e) =>
                setInput((old) => ({
                  ...old,
                  age_group: e.target.value as PlayerInput["age_group"],
                  guardian_confirmed: false,
                }))
              }
            >
              {(account.account_type === "parent" && under18Enabled
                ? AGES
                : ["18+"]
              ).map((age) => (
                <option key={age}>{age}</option>
              ))}
            </select>
          </label>
          <label>
            Football position
            <select
              value={input.position}
              onChange={(e) =>
                change("position", e.target.value as PlayerInput["position"])
              }
            >
              {POSITIONS.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <label>
            Experience
            <select
              value={input.experience}
              onChange={(e) =>
                change(
                  "experience",
                  e.target.value as PlayerInput["experience"],
                )
              }
            >
              {LEVELS.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </label>
          <label>
            Primary goal
            <select
              value={input.goal}
              onChange={(e) =>
                change("goal", e.target.value as PlayerInput["goal"])
              }
            >
              {GOALS.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          {input.age_group !== "18+" && (
            <label className="checkbox-label">
              <input
                type="checkbox"
                required
                checked={input.guardian_confirmed}
                onChange={(e) => change("guardian_confirmed", e.target.checked)}
              />
              I am this player’s parent or legal guardian and will manage their
              profile and supervise any practice.
            </label>
          )}
          <div className="actions">
            <button className="button" disabled={busy}>
              {busy ? "Saving…" : "Save private player"}
              <Check size={18} />
            </button>
            <button
              className="button secondary"
              type="button"
              disabled={busy}
              onClick={onCancel}
            >
              Cancel changes
            </button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}

function StaffAccount({
  shared,
  busy,
  error,
  message,
  onSignOut,
  onChangePassword,
}: {
  shared: SharedState;
  busy: boolean;
  error: string;
  message: string;
  onSignOut: () => void;
  onChangePassword: () => void;
}) {
  return (
    <PersonalSettings
      shared={shared}
      busy={busy}
      error={error}
      message={message}
      onSignOut={onSignOut}
      onChangePassword={onChangePassword}
    />
  );
}
