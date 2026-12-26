export interface WorkbenchDefaults {
  inputMode: "upload" | "url";
  outputDirectory: string;
  sourceLanguage: string;
  targetLanguage: string;
  outputSrt: boolean;
  outputTxt: boolean;
  outputMd: boolean;
  outputJson: boolean;
  mergeEnabled: boolean;
  enableTranslation: boolean;
  minDurationMs: string;
  maxChars: string;
  maxGapMs: string;
  protectSentenceEndings: boolean;
  systemPrompt: string;
  terminology: string;
  transcribeFrom: string;
  useShortest: boolean;
  ytdlpPreset: string;
}

const STORAGE_KEY = "tm-workbench-defaults";

export function loadWorkbenchDefaults(): Partial<WorkbenchDefaults> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {};
    }
    return JSON.parse(raw) as Partial<WorkbenchDefaults>;
  } catch {
    return {};
  }
}

export function saveWorkbenchDefaults(defaults: WorkbenchDefaults): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(defaults));
  } catch {
    /* Storage is optional. */
  }
}

export const OUTPUT_LABELS: Record<string, { zh: string; en: string }> = {
  source_srt: { zh: "原始字幕", en: "Source SRT" },
  source_txt: { zh: "字幕文本", en: "Subtitle text" },
  source_md: { zh: "字幕 Markdown", en: "Subtitle Markdown" },
  subtitles_json: { zh: "字幕 JSON", en: "Subtitles JSON" },
  bilingual_srt: { zh: "双语字幕", en: "Bilingual SRT" },
  transcript_srt: { zh: "转写字幕 SRT", en: "Transcript SRT" },
  transcript_txt: { zh: "转写 TXT", en: "Transcript TXT" },
  transcript_md: { zh: "转写 Markdown", en: "Transcript Markdown" },
  transcript_json: { zh: "转写 JSON", en: "Transcript JSON" },
  merged_srt: { zh: "合并字幕 SRT", en: "Merged SRT" },
  translation_srt: { zh: "翻译字幕 SRT", en: "Translation SRT" },
  bilingual_txt: { zh: "双语 TXT", en: "Bilingual TXT" },
  bilingual_md: { zh: "双语 Markdown", en: "Bilingual Markdown" },
  input_mp4: { zh: "输入视频", en: "Input video" },
  muxed_mp4: { zh: "合成视频", en: "Muxed video" },
  ytdlp_log: { zh: "yt-dlp 日志", en: "yt-dlp log" },
  download_title: { zh: "下载标题", en: "Download title" },
};
