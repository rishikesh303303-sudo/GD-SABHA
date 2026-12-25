import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  AudioLines,
  House,
  Radio,
  Library,
  ChartColumn,
  Sun,
  Moon,
  UserRound,
  ChevronDown,
  Brain,
  Menu,
  X,
} from "lucide-react";
import { api, Context, notify, go } from "./shared";
import { Home, Rooms, Topics } from "./Discover";
import { Account, Admin, Info } from "./Account";
import { Progress, Report } from "./Progress";
import Room from "./Room";
import SoloPractice from "./SoloPractice";
import "./style.css";
const nav = [
  ["home", "Home", House],
  ["rooms", "Rooms", Radio],
  ["topics", "Topics", Library],
  ["practice", "AI practice", Brain],
  ["progress", "My progress", ChartColumn],
];
function App() {
  const [me, set] = useState(),
    [path, route] = useState(location.hash.slice(1)),
    [toast, message] = useState(""),
    [dark, theme] = useState(localStorage.theme === "dark");
  const [page = "home", id] = (path || "home").split("/");
  async function refresh() {
    set(await api("me?tz=" + encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)));
  }
  useEffect(() => {
    let timer;
    function notice(e) {
      message(e.detail);
      clearTimeout(timer);
      timer = setTimeout(() => message(""), 5000);
    }
    function change() {
      route(location.hash.slice(1));
      scrollTo(0, 0);
    }
    function fail(e) {
      notify(e.reason?.message || "Please retry.");
    }
    addEventListener("notice", notice);
    addEventListener("hashchange", change);
    addEventListener("unhandledrejection", fail);
    refresh();
    return () => {
      removeEventListener("notice", notice);
      removeEventListener("hashchange", change);
      removeEventListener("unhandledrejection", fail);
    };
  }, []);
  useEffect(() => {
    document.body.classList.toggle("dark", dark);
    localStorage.theme = dark ? "dark" : "light";
  }, [dark]);
  if (!me) return <main className="wrap">{toast || "Opening GD Sabha…"}</main>;
  const Screen =
    {
      home: Home,
      rooms: Rooms,
      practice: SoloPractice,
      "practice-room": Rooms,
      topics: Topics,
      room: Room,
      progress: Progress,
      report: Report,
      account: Account,
      reset: Account,
      admin: Admin,
      info: Info,
    }[page] || Home;
  return (
    <Context.Provider value={{ me, refresh, page, id }}>
      <header>
        <div className="wrap row">
          <a href="#home" className="brand row">
            <span className="logo">
              <AudioLines />
            </span>
            GD<span>Sabha</span>
          </a>
          <nav>
            {nav.map(([p, label, Icon]) => (
              <a key={p} href={"#" + p} className={page === p ? "active" : ""}>
                <Icon />
                {label}
              </a>
            ))}
          </nav>
          <div className="row actions">
            <button
              id="theme"
              aria-label="Toggle theme"
              onClick={() => theme(!dark)}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            <a id="profile" className="secondary" href="#account">
              <span className="avatar">
                <UserRound />
              </span>
              {me.email ? me.name.slice(0, 9) : "Sign in"}
              <ChevronDown />
            </a>
          </div>
        </div>
      </header>
      <main className="wrap">
        {me.notice && <p className="panel">{me.notice}</p>}
        <Screen key={path} />
      </main>
      <footer className="wrap row between">
        <b>GD Sabha</b>
        <a href="#info">Help & privacy</a>
        <a href="#account">Settings</a>
        {me.admin && <a href="#admin">Admin</a>}
      </footer>
      <div id="toast" role="status">
        {toast}
      </div>
    </Context.Provider>
  );
}
createRoot(document.getElementById("root")).render(<App />);
