import { useCallback, useEffect, useRef, useState } from "react";
import { CircleHelp, PanelLeft, Plus, Settings2, X } from "lucide-react";
import { fetchHealth, fetchJobs, fetchSettings, type AppSettings } from "./api/client";
import { JobHistory } from "./components/JobHistory";
import { JobWorkbench } from "./components/JobWorkbench";
import { JobDetail } from "./components/JobDetail";
import { AboutDialog } from "./components/AboutDialog";
import { SettingsDialog } from "./components/SettingsDialog";
import { readStoredLanguage, storeLanguage, t } from "./i18n";
import type { JobSummary } from "./types";

export function App() {
  const [jobs, setJobs] = useState<JobSummary[]>([]);
  // undefined only during initial navigation. null keeps the draft selected across polls.
  const [selection, select] = useState<string | null | undefined>();
  const [language, setLanguage] = useState(readStoredLanguage);
  const labels = t[language];
  const zh = labels.zh;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [health, setHealth] = useState<"ok" | "degraded">();
  const [settings, setSettings] = useState<AppSettings>();
  const [settingsError, setSettingsError] = useState("");
  const [modal, show] = useState<"settings" | "about" | null>(null);
  const [collapsed, collapse] = useState(false);
  const [notice, notify] = useState("");
  const request = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++request.current;
    try {
      const list = await fetchJobs();
      if (id !== request.current) return;
      setJobs(list);
      setError("");
      select((current) =>
        current === undefined
          ? ((list.find((j) => j.status === "running") ?? list[0])?.id ?? null)
          : current && !list.some((j) => j.id === current)
            ? null
            : current,
      );
    } catch (e) {
      if (id === request.current) setError(String(e));
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, []);
  function checkHealth() {
    fetchHealth()
      .then((res) => setHealth(res.status))
      .catch(() => setHealth("degraded"));
  }
  useEffect(() => {
    void refresh();
    checkHealth();
    let ignore = false;
    fetchSettings()
      .then((s) => {
        if (ignore) return;
        setSettings(s);
        if (!s.onboarding_completed) show("settings");
      })
      .catch((e) => {
        if (!ignore) setSettingsError(String(e));
      });
    return () => {
      ignore = true;
    };
  }, [refresh]);
  useEffect(() => {
    document.documentElement.lang = zh ? "zh-CN" : "en";
    function handleKey(e: KeyboardEvent) {
      if (!modal && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "n") {
        e.preventDefault();
        select(null);
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [modal, zh]);
  useEffect(() => {
    if (!jobs.some((j) => j.status === "running" || j.status === "created")) return;
    let stopped = false;
    let timer = window.setTimeout(poll, 2000);
    async function poll() {
      await refresh();
      if (!stopped) timer = window.setTimeout(poll, 2000);
    }
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [jobs, refresh, error]);
  const job = jobs.find((j) => j.id === selection);
  function upsert(next: JobSummary) {
    ++request.current;
    setLoading(false);
    setJobs((list) => [next, ...list.filter((j) => j.id !== next.id)]);
  }

  return (
    <main className={"shell" + (collapsed ? " collapsed" : "")}>
      <aside className="sidebar" hidden={collapsed}>
        <div className="brand">
          <img src={new URL("./brand.png", import.meta.url).href} alt="" width="34" />
          <h1>CaptionFlow</h1>
        </div>
        <button className="new" onClick={() => select(null)} aria-current={!job ? "page" : undefined}>
          <Plus size={18} />
          {labels.newJob}
          <kbd>⌘ N</kbd>
        </button>
        <JobHistory
          jobs={jobs}
          selectedJobId={selection ?? null}
          onSelectJob={select}
          t={labels}
          loading={loading}
          loadError={error}
          reload={refresh}
        />
        <footer>
          <button onClick={() => show("settings")}>
            <Settings2 size={18} />
            {labels.settings}
          </button>
          <button aria-label={labels.about} title={labels.about} onClick={() => show("about")}>
            <CircleHelp size={17} />
          </button>
        </footer>
      </aside>
      <section className="workspace">
        <header className="toolbar">
          <button
            className="icon"
            title={zh ? "切换侧栏" : "Toggle sidebar"}
            aria-label={zh ? "切换侧栏" : "Toggle sidebar"}
            onClick={() => collapse(!collapsed)}
          >
            <PanelLeft size={18} />
          </button>
          <span>{zh ? "字幕工作台" : "Workspace"}</span>
          <button
            className={"engine " + health}
            onClick={() => show("settings")}
            title={health === "degraded" ? labels.backendDegraded : undefined}
          >
            <i />
            {health === "ok"
              ? zh
                ? "本地引擎就绪"
                : "Local engine ready"
              : health === "degraded"
                ? zh
                  ? "检查本地引擎"
                  : "Check local engine"
                : zh
                  ? "连接中…"
                  : "Connecting…"}
          </button>
          <div className="locales">
            {(["zh", "en"] as const).map((lang) => (
              <button
                key={lang}
                aria-pressed={lang === language}
                onClick={() => {
                  setLanguage(lang);
                  storeLanguage(lang);
                }}
              >
                {lang === "zh" ? "中文" : "EN"}
              </button>
            ))}
          </div>
        </header>
        {notice && (
          <div className="notice" role="alert">
            {notice}
            <button className="icon" onClick={() => notify("")}>
              <X size={16} />
            </button>
          </div>
        )}
        <div className="scroller" hidden={!!job}>
          <JobWorkbench
            t={labels}
            settings={settings}
            settingsError={settingsError}
            openSettings={() => show("settings")}
            update={upsert}
            finish={(id, warning) => {
              select((current) => current ?? id);
              notify(warning);
              void refresh();
            }}
          />
        </div>
        {job && (
          <div key={job.id} className="scroller">
            <JobDetail
              job={job}
              t={labels}
              update={upsert}
              onDelete={() => {
                select(null);
                void refresh();
              }}
            />
          </div>
        )}
      </section>
      <AboutDialog open={modal === "about"} onClose={() => show(null)} t={labels} />
      <SettingsDialog
        open={modal === "settings"}
        onClose={() => show(null)}
        onSaved={(s) => {
          setSettings(s);
          setSettingsError("");
          show(null);
          checkHealth();
        }}
        t={labels}
      />
    </main>
  );
}
