import { type FormEvent, useEffect, useState } from "react";
import {
  AudioLines,
  Captions,
  ChevronDown,
  Check,
  Folder,
  FolderOpen,
  HardDrive,
  Languages,
  Link2,
  Play,
  SlidersHorizontal,
  X,
  FileOutput,
  ShieldCheck,
  Globe2,
} from "lucide-react";
import { SourcePicker, isAudio, isSrt, audioExtensions } from "./SourcePicker";
import {
  createSrtJob,
  createVideoFromUrlJob,
  createVideoJob,
  type AppSettings,
  runJob,
} from "../api/client";
import { DEFAULT_TARGET_LANGUAGE, SOURCE_LANGUAGES, TARGET_LANGUAGES } from "../constants/languages";
import {
  DEFAULT_WHISPER_TIMESTAMP_PRECISION,
  DTW_PRESET_OPTIONS,
  WHISPER_TIMESTAMP_PRECISIONS,
} from "../constants/whisper";
import { loadWorkbenchDefaults, saveWorkbenchDefaults } from "../formDefaults";
import type { Translations } from "../i18n";
import type { JobSummary } from "../types";
import { selectDirectory } from "../utils/selectDirectory";

interface Props {
  update: (job: JobSummary) => void;
  finish: (id: string | null, warning: string) => void;
  settings?: AppSettings;
  settingsError: string;
  openSettings: () => void;
  t: Translations;
}

interface JobConfig {
  job_name: string;
  output_directory: string;
  source_language: string;
  target_language: string;
  output_formats: string[];
  merge_settings: {
    enabled: boolean;
    min_duration_ms: number;
    max_chars: number;
    max_gap_ms: number;
    protect_sentence_endings: boolean;
  };
  enable_translation: boolean;
  whisper_settings: {
    timestamp_precision: string;
    dtw_preset: string;
  };
  system_prompt: string;
  terminology: { source: string; target: string }[];
  provider_settings: {
    base_url: string;
    api_key: string;
    model: string;
  };
  track_mux_settings: {
    enabled: boolean;
    transcribe_from: string;
    use_shortest: boolean;
  };
  media_source?: string;
  ytdlp_settings?: {
    url: string;
    preset: string;
    custom_format: string;
  };
}

const MERGE_DEFAULTS = {
  min_duration_ms: 1200,
  max_chars: 80,
  max_gap_ms: 800,
};

function normalizeDigitsInput(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (digits === "") {
    return "";
  }
  return String(Number(digits));
}

function parseMergeField(value: string, fallback: number, min: number): number | null {
  const trimmed = value.trim();
  if (trimmed === "") {
    return fallback;
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < min) {
    return null;
  }
  return parsed;
}

function resolveMergeSettings(
  mergeEnabled: boolean,
  values: { minDurationMs: string; maxChars: string; maxGapMs: string },
): { values: { min_duration_ms: number; max_chars: number; max_gap_ms: number }; error: boolean } {
  const minDuration = parseMergeField(values.minDurationMs, MERGE_DEFAULTS.min_duration_ms, 0);
  const maxCharsValue = parseMergeField(values.maxChars, MERGE_DEFAULTS.max_chars, 1);
  const maxGap = parseMergeField(values.maxGapMs, MERGE_DEFAULTS.max_gap_ms, 0);
  if (mergeEnabled && (minDuration === null || maxCharsValue === null || maxGap === null)) {
    return { values: MERGE_DEFAULTS, error: true };
  }
  return {
    values: {
      min_duration_ms: minDuration ?? MERGE_DEFAULTS.min_duration_ms,
      max_chars: maxCharsValue ?? MERGE_DEFAULTS.max_chars,
      max_gap_ms: maxGap ?? MERGE_DEFAULTS.max_gap_ms,
    },
    error: false,
  };
}

function parseTerminology(text: string): { source: string; target: string }[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [source, target] = line.split("=>").map((part) => part.trim());
      return { source: source ?? "", target: target ?? "" };
    })
    .filter((entry) => entry.source && entry.target);
}

function SwitchControl({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="switch-control">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span className="switch-track" aria-hidden="true">
        <span />
      </span>
      <span>{label}</span>
    </label>
  );
}

export function JobWorkbench({ update, finish, t, settings, settingsError, openSettings }: Props) {
  const [storedDefaults] = useState(loadWorkbenchDefaults);
  const [inputMode, setInputMode] = useState<"upload" | "url">(storedDefaults.inputMode ?? "upload");
  const [jobName, setJobName] = useState("");
  const [outputDirectory, setOutputDirectory] = useState(storedDefaults.outputDirectory ?? "");
  const [videoUrl, setVideoUrl] = useState("");
  const [ytdlpPreset, setYtdlpPreset] = useState(storedDefaults.ytdlpPreset ?? "best");
  const [ytdlpCustomFormat, setYtdlpCustomFormat] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [audioFile, setAudioFile] = useState<File | null>(null);

  const [transcribeFrom, setTranscribeFrom] = useState(
    storedDefaults.transcribeFrom ?? "external_audio",
  );
  const [useShortest, setUseShortest] = useState(storedDefaults.useShortest ?? false);
  const [sourceLanguage, setSourceLanguage] = useState(storedDefaults.sourceLanguage ?? "auto");
  const [targetLanguage, setTargetLanguage] = useState(
    storedDefaults.targetLanguage ?? DEFAULT_TARGET_LANGUAGE,
  );
  const [outputSrt, setOutputSrt] = useState(storedDefaults.outputSrt ?? true);
  const [outputTxt, setOutputTxt] = useState(storedDefaults.outputTxt ?? false);
  const [outputMd, setOutputMd] = useState(storedDefaults.outputMd ?? false);
  const [outputJson, setOutputJson] = useState(storedDefaults.outputJson ?? false);
  const [mergeEnabled, setMergeEnabled] = useState(storedDefaults.mergeEnabled ?? false);
  const [translate, setEnableTranslation] = useState<boolean | undefined>(
    storedDefaults.enableTranslation,
  );
  const [timestampPrecision, setTimestampPrecision] = useState(DEFAULT_WHISPER_TIMESTAMP_PRECISION);
  const [dtwPreset, setDtwPreset] = useState("");
  const [minDurationMs, setMinDurationMs] = useState(
    storedDefaults.minDurationMs ?? String(MERGE_DEFAULTS.min_duration_ms),
  );
  const [maxChars, setMaxChars] = useState(storedDefaults.maxChars ?? String(MERGE_DEFAULTS.max_chars));
  const [maxGapMs, setMaxGapMs] = useState(storedDefaults.maxGapMs ?? String(MERGE_DEFAULTS.max_gap_ms));
  const [protectSentenceEndings, setProtectSentenceEndings] = useState(
    storedDefaults.protectSentenceEndings ?? true,
  );
  const [systemPrompt, setSystemPrompt] = useState(storedDefaults.systemPrompt ?? "");
  const [terminology, setTerminology] = useState(storedDefaults.terminology ?? "");
  const [providerModelOverride, overrideModel] = useState<string>();
  const [submitting, progress] = useState(0);
  const [error, setError] = useState("");

  const zh = t.zh;
  const url = inputMode === "url";
  const singleVideo = !url && files.length === 1 && !isAudio(files[0]) && !isSrt(files[0]);
  const subtitlesOnly = !url && files.length > 0 && files.every(isSrt);
  const trackMuxEnabled = singleVideo && !!audioFile;
  const providerBaseUrl = settings?.provider_base_url ?? "";
  const providerModel = providerModelOverride ?? settings?.provider_model ?? "";
  const ready = Boolean(
    settings?.provider_api_key_configured && providerBaseUrl && providerModel.trim(),
  );
  const enableTranslation =
    translate ??
    Boolean(settings?.provider_api_key_configured && providerBaseUrl && settings?.provider_model);
  const outputFormats = [
    outputSrt ? "srt" : "",
    outputTxt ? "txt" : "",
    outputMd ? "md" : "",
    outputJson ? "json" : "",
  ].filter(Boolean);
  const canSubmit =
    (url ? !!videoUrl.trim() : files.length > 0) &&
    outputFormats.length > 0 &&
    (!enableTranslation || ready) &&
    !!settings;
  const asrBackend = settings?.asr_backend;
  const advancedInfo = [
    mergeEnabled ? t.subtitleMerge : "",
    enableTranslation ? t.promptAndTerminology : "",
    subtitlesOnly ? t.sourceLanguage : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const backendText =
    asrBackend === "whisperkit_server"
      ? "WhisperKit: " + settings?.whisperkit_model
      : asrBackend === "mlx_whisper"
        ? "MLX Whisper: " + settings?.mlx_whisper_model
        : asrBackend;

  useEffect(() => {
    if (!settings) return;
    setTimestampPrecision(settings.whisper_timestamp_precision || DEFAULT_WHISPER_TIMESTAMP_PRECISION);
    setDtwPreset(settings.whisper_dtw_preset || "");
    overrideModel(undefined);
  }, [settings]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || submitting) return;
    const merge = resolveMergeSettings(mergeEnabled, { minDurationMs, maxChars, maxGapMs });
    if (merge.error) return setError(t.mergeSettingsError);
    if (url && ytdlpPreset === "custom" && !ytdlpCustomFormat.trim())
      return setError(t.ytdlpCustomFormat);
    if (
      enableTranslation &&
      parseTerminology(terminology).length !== terminology.split("\n").filter((l) => l.trim()).length
    )
      return setError(
        zh ? "术语表每行请使用「原文 => 译文」" : "Use source => translation on each glossary line.",
      );
    const config: JobConfig = {
      job_name: url || files.length === 1 ? jobName.trim() : "",
      output_directory: outputDirectory.trim(),
      source_language: sourceLanguage,
      target_language: targetLanguage,
      output_formats: outputFormats,
      merge_settings: {
        enabled: mergeEnabled,
        ...merge.values,
        protect_sentence_endings: protectSentenceEndings,
      },
      enable_translation: enableTranslation,
      whisper_settings: { timestamp_precision: timestampPrecision, dtw_preset: dtwPreset },
      system_prompt: systemPrompt,
      terminology: parseTerminology(terminology),
      provider_settings: { base_url: providerBaseUrl, model: providerModel.trim(), api_key: "" },
      track_mux_settings: {
        enabled: trackMuxEnabled,
        transcribe_from: trackMuxEnabled ? transcribeFrom : "muxed",
        use_shortest: trackMuxEnabled && useShortest,
      },
      media_source: url ? "ytdlp" : "upload",
      ...(url
        ? {
            ytdlp_settings: {
              url: videoUrl.trim(),
              preset: ytdlpPreset,
              custom_format: ytdlpPreset === "custom" ? ytdlpCustomFormat.trim() : "",
            },
          }
        : {}),
    };
    setError("");
    const pending: File[] = [];
    const failures: string[] = [];
    let first = "";
    const sources = url ? [null] : files;
    for (const [index, file] of sources.entries()) {
      progress(index + 1);
      const body = new FormData();
      body.append(
        "config_json",
        JSON.stringify({
          ...config,
          export_prefix: file?.name.replace(/\.[^.]*$/, "") || jobName.trim(),
        }),
      );
      if (file) body.append("file", file);
      if (audioFile && trackMuxEnabled) body.append("audio_file", audioFile);
      let created: JobSummary | undefined;
      try {
        created = await (
          url ? createVideoFromUrlJob : file && isSrt(file) ? createSrtJob : createVideoJob
        )(body);
        first ||= created.id;
        update(created);
        update(await runJob(created.id));
      } catch (e) {
        if (file && !created) pending.push(file);
        failures.push(
          (file?.name ?? t.inputModeUrl) + " · " + (e instanceof Error ? e.message : t.submitError),
        );
      }
    }
    progress(0);
    if (!first) return setError(failures.join(" · "));
    setEnableTranslation(enableTranslation);
    saveWorkbenchDefaults({
      inputMode,
      outputDirectory,
      sourceLanguage,
      targetLanguage,
      outputSrt,
      outputTxt,
      outputMd,
      outputJson,
      mergeEnabled,
      enableTranslation,
      minDurationMs,
      maxChars,
      maxGapMs,
      protectSentenceEndings,
      systemPrompt,
      terminology,
      transcribeFrom,
      useShortest,
      ytdlpPreset,
    });
    if (url) setVideoUrl("");
    else {
      setFiles(pending);
      setAudioFile(null);
    }
    setJobName("");
    if (pending.length) setError(failures.join(" · "));
    finish(pending.length ? null : first, pending.length ? "" : failures.join(" · "));
  }

  function changeFiles(next: File[]) {
    if (next[0] !== files[0] || next.length !== 1) setAudioFile(null);
    setFiles(next);
    setError("");
  }

  return (
    <form className="composer inner" onSubmit={handleSubmit}>
      <fieldset disabled={!!submitting}>
        <header className="heading">
          <h2>{t.newJob}</h2>
          <div className="segments">
            <button
              type="button"
              aria-pressed={!url}
              onClick={() => {
                setInputMode("upload");
                setError("");
              }}
            >
              <HardDrive />
              {t.inputModeUpload}
            </button>
            <button
              type="button"
              aria-pressed={url}
              onClick={() => {
                setInputMode("url");
                setError("");
              }}
            >
              <Link2 />
              {t.inputModeUrl}
            </button>
          </div>
        </header>
        {url ? (
          <div className="url-card">
            <label>
              {t.videoUrlLabel}
              <input
                type="url"
                pattern="https?://.+"
                required
                placeholder={t.videoUrlPlaceholder}
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
              />
            </label>
            <label>
              {t.ytdlpFormatPreset}
              <select value={ytdlpPreset} onChange={(e) => setYtdlpPreset(e.target.value)}>
                <option value="best">{t.ytdlpFormatBest}</option>
                <option value="best_1080p">{t.ytdlpFormat1080}</option>
                <option value="best_720p">{t.ytdlpFormat720}</option>
                <option value="custom">{t.ytdlpFormatCustom}</option>
              </select>
            </label>
            {ytdlpPreset === "custom" ? (
              <label>
                {t.ytdlpCustomFormat}
                <input
                  value={ytdlpCustomFormat}
                  placeholder={t.ytdlpCustomFormatPlaceholder}
                  onChange={(e) => setYtdlpCustomFormat(e.target.value)}
                />
              </label>
            ) : (
              <small>{t.videoUrlHint}</small>
            )}
          </div>
        ) : (
          <SourcePicker files={files} change={changeFiles} t={t} error={setError} />
        )}
        {(url || files.length === 1) && (
          <div className="file-options">
            <input
              aria-label={t.jobNameLabel}
              placeholder={t.jobNameLabel + " · " + t.jobNamePlaceholder}
              maxLength={200}
              value={jobName}
              onChange={(e) => setJobName(e.target.value)}
            />
            {singleVideo && (
              <label className="secondary-button audio">
                <AudioLines size={16} />
                {audioFile?.name || t.audioFileLabel}
                <input
                  type="file"
                  aria-label={t.audioFileLabel}
                  accept={audioExtensions}
                  onChange={(e) => {
                    setAudioFile(e.target.files?.[0] ?? null);
                    e.target.value = "";
                  }}
                />
              </label>
            )}
            {trackMuxEnabled && (
              <button
                type="button"
                className="icon"
                aria-label={zh ? "移除音轨" : "Remove track"}
                onClick={() => setAudioFile(null)}
              >
                <X size={16} />
              </button>
            )}
          </div>
        )}
        {trackMuxEnabled && (
          <div className="file-options">
            <select
              aria-label={t.transcribeFrom}
              value={transcribeFrom}
              onChange={(e) => setTranscribeFrom(e.target.value)}
            >
              <option value="external_audio">{t.transcribeFromExternal}</option>
              <option value="muxed">{t.transcribeFromMuxed}</option>
            </select>
            <SwitchControl checked={useShortest} label={t.useShortest} onChange={setUseShortest} />
          </div>
        )}
        <div className="panels">
          <section className="panel">
            <h3>
              <SlidersHorizontal />
              {t.processingFlow}
            </h3>
            <div className="option">
              <div>
                <span>
                  <AudioLines />
                  {t.stageLabels.transcription}
                </span>
              </div>
              {subtitlesOnly ? (
                <small>{t.skippedForSrt}</small>
              ) : (
                <select
                  title={t.sourceLanguage}
                  aria-label={t.sourceLanguage}
                  value={sourceLanguage}
                  onChange={(e) => setSourceLanguage(e.target.value)}
                >
                  {SOURCE_LANGUAGES.map((l) => (
                    <option key={l.value} value={l.value}>
                      {t.sourceLanguageLabels[l.value] ?? l.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="option">
              <span>
                <Captions />
                {t.subtitleMerge}
              </span>
              <SwitchControl
                checked={mergeEnabled}
                label={t.enableSubtitleMerge}
                onChange={setMergeEnabled}
              />
            </div>
            <div className="option">
              <span>
                <Languages />
                {t.stageLabels.translation}
              </span>
              {enableTranslation && (
                <select
                  aria-label={t.targetLanguage}
                  value={targetLanguage}
                  onChange={(e) => setTargetLanguage(e.target.value)}
                >
                  {TARGET_LANGUAGES.map((l) => (
                    <option key={l.value} value={l.value}>
                      {t.targetLanguageLabels[l.value] ?? l.label}
                    </option>
                  ))}
                </select>
              )}
              <SwitchControl
                checked={enableTranslation}
                label={t.enableTranslation}
                onChange={setEnableTranslation}
              />
            </div>
            {enableTranslation && !ready && (
              <button type="button" className="link-btn setup" onClick={openSettings}>
                {t.providerApiKeyMissing}
              </button>
            )}
          </section>
          <section className="panel export">
            <h3>
              <FileOutput />
              {zh ? "输出设置" : "Output settings"}
            </h3>
            <label>{t.outputFormats}</label>
            <div className="formats">
              {[
                { id: "SRT", checked: outputSrt, set: setOutputSrt },
                { id: "TXT", checked: outputTxt, set: setOutputTxt },
                { id: "MD", checked: outputMd, set: setOutputMd },
                { id: "JSON", checked: outputJson, set: setOutputJson },
              ].map(({ id, checked, set }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={checked}
                  disabled={checked && outputFormats.length === 1}
                  onClick={() => set(!checked)}
                >
                  <i>{checked && <Check size={11} strokeWidth={3} />}</i>
                  {id}
                </button>
              ))}
            </div>
            {enableTranslation && outputSrt && (
              <small className="bilingual-note">
                {zh ? "包含原文、译文和双语字幕" : "Source, translated and bilingual SRT"}
              </small>
            )}
            <label htmlFor="path">{t.outputDirectoryLabel}</label>
            <div className="path">
              <Folder size={16} />
              <input
                id="path"
                placeholder={zh ? "默认任务文件夹" : "Default job folder"}
                title={outputDirectory}
                value={outputDirectory}
                onChange={(e) => setOutputDirectory(e.target.value)}
              />
              {outputDirectory && (
                <button
                  type="button"
                  aria-label={t.clearOutputDirectory}
                  onClick={() => setOutputDirectory("")}
                >
                  <X size={15} />
                </button>
              )}
              <button
                type="button"
                title={t.chooseOutputDirectory}
                aria-label={t.chooseOutputDirectory}
                onClick={async () => {
                  try {
                    const path = await selectDirectory(outputDirectory);
                    if (path) setOutputDirectory(path);
                  } catch (e) {
                    setError(String(e));
                  }
                }}
              >
                <FolderOpen size={17} />
              </button>
            </div>
          </section>
        </div>
        <details className="advanced">
          <summary>
            <ChevronDown size={16} />
            {t.advancedSettings}
            <small>
              {advancedInfo}
              {advancedInfo && !subtitlesOnly ? " · " : ""}
              {!subtitlesOnly && <span>{backendText}</span>}
            </small>
          </summary>
          <div className="fields">
            {subtitlesOnly && (
              <label>
                {t.sourceLanguage}
                <select value={sourceLanguage} onChange={(e) => setSourceLanguage(e.target.value)}>
                  {SOURCE_LANGUAGES.map((l) => (
                    <option key={l.value} value={l.value}>
                      {t.sourceLanguageLabels[l.value] ?? l.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!subtitlesOnly && asrBackend === "whisper_cpp" && (
              <>
                <label>
                  {t.timestampPrecision}
                  <select
                    value={timestampPrecision}
                    onChange={(e) => setTimestampPrecision(e.target.value)}
                  >
                    {WHISPER_TIMESTAMP_PRECISIONS.map((l) => (
                      <option key={l.value} value={l.value}>
                        {t.timestampPrecisionLabels[l.value]}
                      </option>
                    ))}
                  </select>
                </label>
                {timestampPrecision === "word_dtw" && (
                  <label>
                    {t.dtwPreset}
                    <select value={dtwPreset} onChange={(e) => setDtwPreset(e.target.value)}>
                      {DTW_PRESET_OPTIONS.map((l) => (
                        <option key={l} value={l}>
                          {l || t.dtwAuto}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}
            <div className="merge-fields">
              {[
                { label: t.minimumDuration, value: minDurationMs, set: setMinDurationMs },
                { label: t.maximumCharacters, value: maxChars, set: setMaxChars },
                { label: t.maximumGap, value: maxGapMs, set: setMaxGapMs },
              ].map(({ label, value, set }) => (
                <label key={label}>
                  {label}
                  <input
                    disabled={!mergeEnabled}
                    inputMode="numeric"
                    value={value}
                    onChange={(e) => set(normalizeDigitsInput(e.target.value))}
                  />
                </label>
              ))}
              <label className="inline">
                <input
                  type="checkbox"
                  disabled={!mergeEnabled}
                  checked={protectSentenceEndings}
                  onChange={(e) => setProtectSentenceEndings(e.target.checked)}
                />
                {t.protectSentenceEndings}
              </label>
            </div>
            {enableTranslation && (
              <>
                <label>
                  {t.providerBaseUrl}
                  <button
                    type="button"
                    aria-label={t.providerBaseUrl}
                    className="provider-link"
                    onClick={openSettings}
                  >
                    {providerBaseUrl || t.settings}
                  </button>
                </label>
                <label>
                  {t.providerModel}
                  <input value={providerModel} onChange={(e) => overrideModel(e.target.value)} />
                </label>
                <label>
                  {t.systemPrompt}
                  <textarea
                    rows={3}
                    value={systemPrompt}
                    onChange={(e) => setSystemPrompt(e.target.value)}
                  />
                </label>
                <label>
                  {t.terminology}
                  <textarea
                    rows={3}
                    value={terminology}
                    placeholder={t.terminologyPlaceholder}
                    onChange={(e) => setTerminology(e.target.value)}
                  />
                </label>
              </>
            )}
          </div>
        </details>
      </fieldset>
      <footer className="submit">
        {error || settingsError ? (
          <p role="alert" className="form-error">
            {error || settingsError}
          </p>
        ) : (
          <span>
            {enableTranslation ? <Globe2 /> : <ShieldCheck />}
            {enableTranslation
              ? (zh ? "字幕将发送至 " : "Subtitles sent to ") +
                (providerBaseUrl.split("/")[2] || t.provider)
              : zh
                ? "在本机处理，文件不会上传到云端"
                : "Processed locally on this Mac"}
          </span>
        )}
        <button type="submit" disabled={!canSubmit || !!submitting} className="primary-button start">
          <Play size={15} fill="currentColor" />
          {submitting ? t.starting : t.startJob}
          {!url && files.length > 1
            ? " (" + (submitting ? submitting + "/" : "") + files.length + ")"
            : ""}
        </button>
      </footer>
    </form>
  );
}
