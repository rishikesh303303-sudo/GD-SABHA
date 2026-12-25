import React, { createContext, useContext, useState, useEffect } from "react";
export const Context = createContext(null),
  useApp = () => useContext(Context);
export function notify(message) {
  window.dispatchEvent(new CustomEvent("notice", { detail: String(message) }));
}
export async function api(path, data, method) {
  const audio = data instanceof Blob;
  const res = await fetch("/api/" + path, {
    credentials: "same-origin",
    method: method || (data ? "POST" : "GET"),
    headers: audio
      ? { "Content-Type": data.type, "X-Consent": "groq" }
      : { "Content-Type": "application/json" },
    body: audio ? data : JSON.stringify(data),
  });
  const value = await res
    .json()
    .catch(() => ({ error: "Request failed. Please try again." }));
  if (!res.ok) {
    const error = Error(value.error || "Request failed.");
    error.status = res.status;
    error.data = value;
    error.sessionId = value.sessionId;
    throw error;
  }
  return value;
}
export function go(path) {
  location.hash = path;
}
export function Form({ children, submit, label, style }) {
  const [busy, set] = useState(false),
    [error, fail] = useState("");
  return (
    <form
      style={style}
      onSubmit={async (e) => {
        e.preventDefault();
        set(true);
        fail("");
        try {
          await submit(Object.fromEntries(new FormData(e.currentTarget)));
        } catch (e) {
          fail(e.message);
        } finally {
          set(false);
        }
      }}
    >
      {children}
      {error && (
        <small className="error" role="alert">
          {error}
        </small>
      )}
      <button className="primary" disabled={busy}>
        {busy ? "Please wait…" : label}
      </button>
    </form>
  );
}
export function Select({ items, ...props }) {
  return (
    <select {...props}>
      {items.map((s) => (
        <option key={s}>{s}</option>
      ))}
    </select>
  );
}
export function download(name, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export const languages = ["English", "Hindi", "Hinglish"];
export function copy(text) {
  navigator.clipboard
    .writeText(text)
    .then(() => notify("Copied"))
    .catch(() => notify(text));
}
export function useClock() {
  const [time, set] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => set(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return time;
}
