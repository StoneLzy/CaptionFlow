import { useEffect, useRef, useState } from "react";
import {
  Ban,
  CheckCircle2,
  Clock3,
  Inbox,
  ListFilter,
  LoaderCircle,
  Search,
  XCircle,
} from "lucide-react";
import { localDate, percent, queued, type JobSummary } from "../types";
import type { Translations } from "../i18n";

interface Props {
  jobs: JobSummary[];
  selectedJobId: string | null;
  onSelectJob: (jobId: string) => void;
  t: Translations;
  loading: boolean;
  loadError: string | null;
  reload: () => void;
}

const icons = {
  created: Clock3,
  running: LoaderCircle,
  completed: CheckCircle2,
  failed: XCircle,
  cancelled: Ban,
};
export function JobHistory({ jobs, selectedJobId, onSelectJob, t, loading, loadError, reload }: Props) {
  const [query, search] = useState("");
  const [filter, setFilter] = useState("");
  const selected = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selected.current?.scrollIntoView?.({ block: "nearest" });
  }, [selectedJobId]);
  const filtered = jobs.filter(
    (job) =>
      (!filter || job.status === filter) &&
      job.filename.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  return (
    <section className="history">
      <header>
        <strong>{t.zh ? "任务历史" : "History"}</strong>
        <small>{jobs.length}</small>
        <label className={filter ? "filter active" : "filter"} title={t.status}>
          <ListFilter size={16} />
          <select aria-label={t.status} value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">{t.zh ? "全部状态" : "All statuses"}</option>
            {Object.entries(t.jobStatusLabels).map(([key, value]) => (
              <option key={key} value={key}>
                {value}
              </option>
            ))}
          </select>
        </label>
      </header>
      <div className="search">
        <Search size={15} />
        <input
          type="search"
          placeholder={t.zh ? "搜索任务" : "Search jobs"}
          aria-label={t.zh ? "搜索任务" : "Search jobs"}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      {filter && (
        <button className="link-btn" onClick={() => setFilter("")}>
          {t.jobStatusLabels[filter as JobSummary["status"]]} ×
        </button>
      )}
      {loading ? (
        <p>{t.loadingJobs}</p>
      ) : loadError ? (
        <p className="form-error" role="alert">
          {loadError}{" "}
          <button className="link-btn" onClick={reload}>
            {t.zh ? "重试" : "Retry"}
          </button>
        </p>
      ) : !filtered.length ? (
        <div className="no-jobs">
          <Inbox size={26} />
          {jobs.length ? (t.zh ? "没有匹配的任务" : "No matching jobs") : t.noJobs}
        </div>
      ) : null}
      <div className="rows">
        {filtered.map((job) => {
          const waiting = queued(job);
          const Icon = waiting ? Clock3 : icons[job.status];
          const active = selectedJobId === job.id;
          const running = job.status === "running" && !waiting;
          return (
            <button
              type="button"
              key={job.id}
              ref={active ? selected : null}
              className={"job-row" + (active ? " selected" : "")}
              aria-current={active ? "page" : undefined}
              title={job.filename}
              onClick={() => onSelectJob(job.id)}
            >
              <b>{job.filename}</b>
              <span>
                <span className={"status-" + job.status}>
                  <Icon size={13} className={running ? "is-spinning" : ""} />
                  {waiting ? (t.zh ? "排队中" : "Queued") : t.jobStatusLabels[job.status]}{" "}
                  {running ? percent(job) + "%" : ""}
                </span>
                <time>{localDate(job.created_at, t.zh)}</time>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
