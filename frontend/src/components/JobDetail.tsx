import { useEffect, useState } from "react";
import {
  Copy,
  Download,
  FileText,
  FolderOpen,
  Languages,
  Pencil,
  RefreshCw,
  Search,
  Square,
  Trash2,
} from "lucide-react";
import {
  cancelJob,
  deleteJob,
  fetchCaptions,
  jobLogUrl,
  openJobFolder,
  outputDownloadUrl,
  renameJob,
  runJob,
  translateJob,
} from "../api/client";
import { OUTPUT_LABELS } from "../formDefaults";
import type { Translations } from "../i18n";
import { localDate, percent, queued, type Cue, type JobSummary } from "../types";
import { ProgressTimeline } from "./ProgressTimeline";

function time(ms: number) {
  return [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

function Transcript({ cues, zh }: { cues: Cue[]; zh: boolean }) {
  const [query, search] = useState("");
  const [limit, setLimit] = useState(100);
  const [copied, setCopied] = useState("");
  const term = query.trim().toLocaleLowerCase();
  const filtered = term
    ? cues.filter((cue) =>
        [cue.text, cue.translation].some((text) => text?.toLocaleLowerCase().includes(term)),
      )
    : cues;
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        filtered.map((cue) => [cue.text, cue.translation].filter(Boolean).join("\n")).join("\n"),
      );
      setCopied(zh ? "已复制" : "Copied");
    } catch {
      setCopied(zh ? "复制失败" : "Copy failed");
    }
    window.setTimeout(() => setCopied(""), 1800);
  }
  return (
    <section className="panel transcript">
      <h3>
        {zh ? "字幕预览" : "Subtitles"}
        <small>
          {filtered.length} / {cues.length}
        </small>
        <button className="link-btn" onClick={copy} disabled={!filtered.length}>
          <Copy size={14} />
          {copied || (term ? (zh ? "复制匹配项" : "Copy matches") : zh ? "复制文本" : "Copy text")}
        </button>
      </h3>
      <div className="search">
        <Search size={16} />
        <input
          type="search"
          placeholder={zh ? "搜索原文或译文" : "Search captions"}
          value={query}
          onChange={(e) => {
            search(e.target.value);
            setLimit(100);
          }}
        />
      </div>
      {!filtered.length && <p>{zh ? "没有找到匹配的字幕" : "No matching captions"}</p>}
      {filtered.slice(0, limit).map((cue, index) => (
        <div className="cue" key={index}>
          <time title={time(cue.start_ms) + " – " + time(cue.end_ms)}>{time(cue.start_ms)}</time>
          <div>
            {cue.text}
            {cue.translation && <p>{cue.translation}</p>}
          </div>
        </div>
      ))}
      {filtered.length > limit && (
        <button className="link-btn" onClick={() => setLimit(limit + 100)}>
          {zh ? "显示更多" : "Show more"}
        </button>
      )}
    </section>
  );
}
interface Props {
  job: JobSummary;
  t: Translations;
  update: (job: JobSummary) => void;
  onDelete: () => void;
}
export function JobDetail({ job, t, update, onDelete }: Props) {
  const [renaming, rename] = useState(false);
  const [name, setName] = useState(job.filename);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState("");
  const [cues, setCues] = useState<Cue[]>([]);
  const [previewError, failed] = useState(false);
  const { id, status } = job;
  const zh = t.zh;
  const running = status === "running";
  const done = status === "completed";
  const finished = !running && status !== "created";
  const outputs = Object.entries(job.outputs).filter(
    ([key]) => !["download_title", "ytdlp_log"].includes(key),
  );
  const stage = job.progress.find((s) => s.status === "running");
  const waiting = queued(job);
  useEffect(() => {
    let ignore = false;
    setCues([]);
    failed(false);
    setLog("");
    if (finished)
      fetchCaptions(id)
        .then((result) => {
          if (!ignore) setCues(result);
        })
        .catch(() => {
          if (!ignore) failed(true);
        });
    return () => {
      ignore = true;
    };
  }, [id, status, finished]);
  async function act(operation: () => Promise<void | JobSummary>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await operation();
      if (result) update(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  async function readLog(kind: "ytdlp" | "whisperkit") {
    setLog("");
    const response = await fetch(jobLogUrl(id, kind));
    if (!response.ok) throw new Error(t.noLogAvailable);
    setLog(await response.text());
  }
  return (
    <article className="inner detail">
      <div className="info">
        <span className={"status-" + status}>
          {waiting ? (zh ? "排队中" : "Queued") : t.jobStatusLabels[status]}
        </span>
        {localDate(job.created_at, zh)}
        {job.target_language && job.enable_translation && (
          <span>{t.targetLanguageLabels[job.target_language]}</span>
        )}
      </div>
      <header className="heading">
        {renaming ? (
          <form
            className="edit"
            onSubmit={(e) => {
              e.preventDefault();
              void act(async () => {
                const next = await renameJob(id, name.trim());
                rename(false);
                return next;
              });
            }}
          >
            <input
              autoFocus
              maxLength={200}
              value={name}
              aria-label={t.renameJobPlaceholder}
              onChange={(e) => setName(e.target.value)}
            />
            <button className="secondary-button" disabled={!name.trim() || busy}>
              {t.saveRename}
            </button>
            <button type="button" onClick={() => rename(false)}>
              {t.cancelRename}
            </button>
          </form>
        ) : (
          <div className="job-title">
            <h2>{job.filename}</h2>
            <button
              className="icon"
              aria-label={t.renameJob}
              onClick={() => {
                setName(job.filename);
                rename(true);
              }}
            >
              <Pencil size={16} />
            </button>
          </div>
        )}
        {running ? (
          <button className="secondary-button" disabled={busy} onClick={() => act(() => cancelJob(id))}>
            <Square size={14} />
            {t.cancelJob}
          </button>
        ) : (
          <button
            className="primary-button"
            disabled={busy}
            onClick={() => act(() => (done ? openJobFolder(id) : runJob(id)))}
          >
            {done ? <FolderOpen size={16} /> : <RefreshCw size={16} />}
            {done ? t.openOutputFolder : finished ? t.rerunJob : t.startJob}
          </button>
        )}
      </header>
      {(error || job.error_summary) && (
        <p role="alert" className="form-error">
          {error ||
            (status === "cancelled"
              ? t.jobStatusLabels.cancelled
              : job.error_summary === "Application closed during processing" && zh
                ? "上次处理时应用退出，可重新运行。"
                : job.error_summary)}
        </p>
      )}
      {running && (
        <section className="overall">
          <div>
            {stage
              ? t.stageLabels[stage.name]
              : waiting
                ? zh
                  ? "等待上一项完成"
                  : "Waiting for previous jobs"
                : t.starting}
            <strong>{percent(job)}%</strong>
          </div>
          <progress value={percent(job)} max="100" aria-label={t.progress} />
        </section>
      )}
      <div className="detail-grid">
        <div>
          {!!cues.length && <Transcript cues={cues} zh={zh} />}
          {previewError && (
            <p className="form-error">{zh ? "字幕预览不可用" : "Subtitle preview unavailable"}</p>
          )}
          <details className="panel stages" open={!cues.length || !done}>
            <summary>
              {t.progress}
              <small>{percent(job)}%</small>
            </summary>
            <ProgressTimeline stages={job.progress} t={t} />
          </details>
        </div>
        <aside>
          <section className="panel outputs">
            <h3>
              {t.outputsTitle}
              <small>{outputs.length}</small>
            </h3>
            {outputs.length === 0 && (
              <p>
                {finished
                  ? zh
                    ? "暂无可下载文件。"
                    : "No files available."
                  : zh
                    ? "任务完成后可在这里下载文件。"
                    : "Files will appear here when ready."}
              </p>
            )}
            {outputs.map(([key, path]) => {
              const label = OUTPUT_LABELS[key]?.[zh ? "zh" : "en"] ?? key;
              return (
                <a
                  key={key}
                  href={outputDownloadUrl(id, key)}
                  title={path}
                  aria-label={t.downloadOutput + " " + label}
                  download
                >
                  <FileText size={17} />
                  <div>
                    {label}
                    <small>{path.split("/").pop()}</small>
                  </div>
                  <Download size={15} />
                </a>
              );
            })}
          </section>
          <fieldset className="actions" disabled={busy}>
            {!done && (
              <button onClick={() => act(() => openJobFolder(id))}>
                <FolderOpen />
                {t.openOutputFolder}
              </button>
            )}
            {done && (
              <button onClick={() => act(() => runJob(id))}>
                <RefreshCw />
                {t.rerunJob}
              </button>
            )}
            {finished && job.enable_translation && !!cues.length && (
              <button title={t.retryTranslationHint} onClick={() => act(() => translateJob(id))}>
                <Languages />
                {t.retryTranslation}
              </button>
            )}
            {!running && (
              <button
                className="danger"
                onClick={() => {
                  if (
                    window.confirm(
                      zh
                        ? "永久删除此任务和任务文件夹？手动导出到其他位置的文件将保留。"
                        : "Delete this job and its folder? External exports are kept.",
                    )
                  )
                    void act(async () => {
                      await deleteJob(id);
                      onDelete();
                    });
                }}
              >
                <Trash2 />
                {t.deleteJob}
              </button>
            )}
          </fieldset>
          <details className="logs">
            <summary>{zh ? "诊断日志" : "Diagnostics"}</summary>
            {(["ytdlp", "whisperkit"] as const).map((kind) => (
              <button key={kind} className="link-btn" onClick={() => act(() => readLog(kind))}>
                {kind === "ytdlp" ? "yt-dlp" : "WhisperKit"}
              </button>
            ))}
          </details>
        </aside>
      </div>
      {log && (
        <pre role="region" aria-label="Job log">
          {log}
        </pre>
      )}
    </article>
  );
}
