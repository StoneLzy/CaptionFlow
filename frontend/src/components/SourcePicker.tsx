import { AudioLines, Captions, FileVideo2, Plus, X } from "lucide-react";
import { useState } from "react";
import type { Translations } from "../i18n";

export const audioExtensions = ".m4a,.aac,.mp3,.wav,.flac,.ogg,.opus,.wma";
const formats = ".mp4,.mkv,.webm,.mov,.avi,.m4v,.ts,.flv,.srt," + audioExtensions;
export function extension(file: File) {
  return file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
}
export const isSrt = (file: File) => extension(file) === ".srt";
export const isAudio = (file: File) => audioExtensions.split(",").includes(extension(file));
function Artwork() {
  return (
    <div className="art" aria-hidden="true">
      {[-1, 1].map((direction) => (
        <div className={"wave " + (direction < 0 ? "left" : "right")} key={direction}>
          {Array.from({ length: 42 }, (_, i) => (
            <i
              key={i}
              style={{
                height:
                  4 +
                  Math.pow(Math.abs(Math.sin(i * 0.33 + direction * 0.8)), 2) *
                    Math.abs(Math.sin(i * 8.2 + direction)) *
                    48 *
                    (1 - i / 48),
                opacity: 1 - i / 42,
              }}
            />
          ))}
        </div>
      ))}
      <span className="clip">
        <i />
      </span>
      <span className="caption">
        <i />
        <i />
      </span>
    </div>
  );
}
export function SourcePicker({
  files,
  change,
  t,
  error,
}: {
  files: File[];
  change: (f: File[]) => void;
  t: Translations;
  error: (msg: string) => void;
}) {
  const [drag, setDrag] = useState(false);
  function add(input: FileList | null) {
    if (!input?.length) return;
    const next = [...files];
    const invalid: string[] = [];
    for (const f of Array.from(input)) {
      if (!formats.split(",").includes(extension(f)) || !f.size) {
        invalid.push(f.name);
        continue;
      }
      if (!next.some((x) => x.name === f.name && x.size === f.size && x.lastModified === f.lastModified))
        next.push(f);
    }
    change(next);
    error(
      invalid.length
        ? (t.zh ? "空文件或格式不支持 · " : "Empty or unsupported · ") + invalid.join(", ")
        : "",
    );
  }
  return (
    <div
      className={"picker" + (drag ? " drag" : "") + (files.length ? " filled" : "")}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        add(e.dataTransfer.files);
      }}
    >
      {!!files.length && (
        <div className="file-list">
          {files.map((file, i) => {
            const Icon = isSrt(file) ? Captions : isAudio(file) ? AudioLines : FileVideo2;
            return (
              <div key={i}>
                <Icon size={20} />
                <b title={file.name}>{file.name}</b>
                <small>
                  {file.size < 1048576
                    ? Math.ceil(file.size / 1024) + " KB"
                    : (file.size / 1048576).toFixed(1) + " MB"}
                </small>
                <button
                  type="button"
                  className="icon"
                  aria-label={(t.zh ? "移除 " : "Remove ") + file.name}
                  onClick={() => change(files.filter((_, j) => i !== j))}
                >
                  <X size={16} />
                </button>
              </div>
            );
          })}
        </div>
      )}
      <label className="drop">
        {files.length ? (
          <span className="add">
            <Plus size={15} />
            {t.zh ? "添加文件" : "Add files"}
          </span>
        ) : (
          <>
            <Artwork />
            <strong>
              {t.zh ? "拖入文件，或" : "Drop files here or "}
              <span>{t.zh ? "点击选择" : "browse"}</span>
            </strong>
            <small>
              {t.zh
                ? "支持视频、音频和 SRT 字幕，可批量添加"
                : "Video, audio or SRT subtitles · Select multiple files"}
            </small>
          </>
        )}
        <input
          type="file"
          multiple
          aria-label={t.fileLabel}
          accept={formats}
          onChange={(e) => {
            add(e.target.files);
            e.target.value = "";
          }}
        />
      </label>
    </div>
  );
}
