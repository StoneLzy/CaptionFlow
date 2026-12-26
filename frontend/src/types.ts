export type StageName =
  "upload" | "download" | "track_mux" | "transcription" | "merge" | "translation" | "export";
export type StageStatus = "pending" | "running" | "completed" | "failed" | "skipped";
export type JobStatus = "created" | "running" | "completed" | "failed" | "cancelled";

export interface StageProgress {
  name: StageName;
  status: StageStatus;
  detail: string;
  percent?: number | null;
  processed?: number | null;
  total?: number | null;
  elapsed_seconds?: number | null;
}

export interface JobSummary {
  id: string;
  filename: string;
  status: JobStatus;
  created_at: string;
  updated_at: string;
  output_directory: string;
  enable_translation?: boolean;
  target_language?: string;
  progress: StageProgress[];
  error_summary?: string | null;
  outputs: Record<string, string>;
}

export interface Cue {
  index: number;
  start_ms: number;
  end_ms: number;
  text: string;
  translation?: string;
}

export function queued(job: JobSummary) {
  return job.status === "running" && job.progress.every((stage) => stage.status === "pending");
}

export function percent(job: JobSummary) {
  if (job.status === "completed") return 100;
  const sum = job.progress.reduce(
    (value, stage) =>
      value + (stage.percent ?? (["completed", "skipped"].includes(stage.status) ? 100 : 0)),
    0,
  );
  return Math.round(sum / (job.progress.length || 1));
}

export function localDate(timestamp: string, zh: boolean) {
  return new Date(timestamp).toLocaleString(zh ? "zh-CN" : "en-GB", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}
