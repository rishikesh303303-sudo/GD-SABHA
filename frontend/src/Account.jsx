import React, { useState, useEffect } from "react";
import { Activity } from "lucide-react";
import {
  Form,
  Select,
  api,
  go,
  notify,
  useApp,
  languages,
  download,
} from "./shared";
export function Account() {
  const { page, id, me, refresh } = useApp(),
    [mode, choose] = useState(
      page === "reset" ? "reset" : me.email ? "settings" : "login",
    );
  const register = mode === "register";
  async function save(d) {
    if ((register || mode === "reset") && d.password !== d.confirm)
      throw Error("Passwords do not match.");
    if (mode === "forgot" || mode === "reset") {
      await api("recover", { ...d, token: id });
      notify(
        mode === "reset"
          ? "Password reset. Sign in."
          : "Check your inbox if your account exists.",
      );
      choose("login");
      go("account");
      return;
    }
    if (mode === "settings") {
      await api("profile", { ...me.profile, ...d });
      await refresh();
      notify("Settings saved");
      return;
    }
    await api("account", { ...d, mode });
    await refresh();
    go("home");
  }
  return (
    <section className="panel narrow stack">
      <h2>
        {
          {
            login: "Sign in",
            register: "Create account",
            settings: "Your profile",
            forgot: "Recover account",
            reset: "New password",
          }[mode]
        }
      </h2>
      <Form
        key={mode}
        label={
          {
            login: "Sign in",
            register: "Register",
            settings: "Save settings",
            forgot: "Request reset link",
            reset: "Reset password",
          }[mode]
        }
        submit={save}
      >
        {(register || mode === "settings") && (
          <input
            name="name"
            placeholder="Name"
            required
            maxLength={30}
            defaultValue={me.email ? me.name : ""}
          />
        )}
        {mode === "settings" ? (
          <>
            <small>
              {me.email} · User #{me.uid}
            </small>
            <input
              name="college"
              defaultValue={me.profile.college}
              placeholder="College or organization"
            />
            <label>
              Feedback language
              <Select
                name="language"
                items={languages}
                defaultValue={me.profile.language}
              />
            </label>
            <label>
              Communication level
              <Select
                name="level"
                items={["Beginner", "Intermediate", "Advanced"]}
                defaultValue={me.profile.level}
              />
            </label>
            <label>
              Weekly goal
              <input
                type="number"
                min="1"
                max="50"
                name="goal"
                defaultValue={me.profile.goal || 3}
              />
            </label>
          </>
        ) : (
          <>
            {mode !== "reset" && (
              <input name="email" type="email" placeholder="Email" required />
            )}
            {mode !== "forgot" && (
              <input
                name="password"
                type="password"
                placeholder="Password · 8+ characters"
                minLength={8}
                required
              />
            )}
            {(register || mode === "reset") && (
              <input
                name="confirm"
                type="password"
                placeholder="Confirm password"
                required
              />
            )}
          </>
        )}
      </Form>
      {mode === "settings" ? (
        <>
          <button
            onClick={() =>
              download("my-data.json", JSON.stringify(me, null, 2))
            }
          >
            Download my data
          </button>
          <button
            onClick={async () => {
              await api("account", { mode: "logout" });
              location.reload();
            }}
          >
            Sign out
          </button>
          <button
            className="error"
            onClick={async () => {
              if (confirm("Permanently delete your account and reports?")) {
                await api("me", undefined, "DELETE");
                location.reload();
              }
            }}
          >
            Delete account
          </button>
        </>
      ) : (
        <>
          <button
            onClick={() =>
              choose(register || mode !== "login" ? "login" : "register")
            }
          >
            {mode === "login" ? "Create an account" : "Back to sign in"}
          </button>
          {mode === "login" && (
            <button onClick={() => choose("forgot")}>Forgot password?</button>
          )}
          <a href="#rooms">Continue as guest</a>
        </>
      )}
    </section>
  );
}
export function Admin() {
  const { me, refresh } = useApp(),
    [data, set] = useState(),
    [health, updateHealth] = useState(),
    [checking, setChecking] = useState(false),
    [healthError, setHealthError] = useState("");
  async function load(d) {
    set(await api("admin", d));
    await refresh();
  }
  async function checkHealth() {
    setChecking(true);
    setHealthError("");
    try {
      updateHealth(await api("health/ai", undefined, "GET"));
    } catch (e) {
      setHealthError(e.message);
    } finally {
      setChecking(false);
    }
  }
  const stateLabel = (status) =>
    ({
      connected: "Connected",
      running: "Running",
      failed: "Failed",
      disconnected: "Disconnected",
      missing: "Missing configuration",
    })[status] || "Unverified";
  useEffect(() => {
    if (me.admin) load();
  }, []);
  if (!me.admin) return <h2>Admin access required</h2>;
  if (!data) return <p>Loading…</p>;
  return (
    <section className="panel stack">
      <h2>
        Admin · {data.users} accounts · {data.reports} reports
      </h2>
      <div className="row between">
        <h3>AI service status</h3>
        <button
          className="secondary"
          disabled={checking}
          onClick={checkHealth}
        >
          <Activity />
          {checking ? "Checking providers…" : "Run live diagnostics"}
        </button>
      </div>
      <small>
        Provider connectivity is verified only when you run diagnostics. Tests
        use a harmless Gemini prompt and generated silent audio for Groq.
      </small>
      {health && (
        <div className="health-grid">
          {[
            ["Backend", health.backend],
            ["Database", health.database],
            ["Socket.IO", health.socketIo],
            ["Gemini AI", health.gemini],
            ["Groq Whisper", health.groq],
          ].map(([name, service]) => (
            <div className="health-card" key={name}>
              <span className={"health-dot " + (service?.status || "unknown")} />
              <div>
                <b>{name}</b>
                <small>{stateLabel(service?.status)}</small>
                {service?.model && <small>Model: {service.model}</small>}
                {service?.latencyMs != null && (
                  <small>Response: {service.latencyMs} ms</small>
                )}
                {service?.clients != null && (
                  <small>Connected clients: {service.clients}</small>
                )}
                {service?.error && (
                  <small className="error">{service.error}</small>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {healthError && (
        <small className="error" role="alert">
          {healthError}
        </small>
      )}
      <Form submit={load} label="Publish announcement">
        <input
          name="notice"
          placeholder="Leave empty to clear"
          defaultValue={me.notice}
        />
      </Form>
      <h3>Public rooms</h3>
      {data.rooms.map((x) => (
        <button
          key={x.code}
          onClick={() => confirm("Close this room?") && load({ code: x.code })}
        >
          Close · {x.topic}
        </button>
      ))}
      <h3>Reports to moderators</h3>
      {data.flags.map((x) => (
        <button key={x.id} onClick={() => load({ flag: x.id })}>
          Resolve · {x.message}
        </button>
      ))}
    </section>
  );
}
export function Info() {
  return (
    <section className="panel stack narrow">
      <h2>Help & privacy</h2>
      <p>
        Use HTTPS or localhost. Hosts start sessions in the lobby. In a group
        discussion, only the active speaker&apos;s microphone is relayed through
        the room server. Speaking audio is buffered in browser memory, not saved
        by the app. Only sent turns count toward practice scores.
      </p>
      <p>
        Browser transcription may use the browser vendor. Groq receives a
        recording only after you enable its separate consent. Gemini receives a
        completed turn for individual feedback only after you enable its
        separate consent. Private reports store your last 40 turns per session
        and notes. Use an account you control. Avoid sharing sensitive
        information.
      </p>
      <p>
        Respect other speakers and get consent before recording. Scores are
        practice estimates.
      </p>
      <Form
        label="Send to moderator"
        submit={async (d) => {
          await api("flag", d);
          notify("Report saved for the administrator");
        }}
      >
        <textarea
          required
          name="message"
          placeholder="Report a room or issue"
        />
      </Form>
    </section>
  );
}
