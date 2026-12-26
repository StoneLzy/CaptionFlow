import json
from pathlib import Path

from app.jobs.schemas import JobCreate, OutputFormat
from app.subtitles.schemas import SubtitleSegment
from app.subtitles.srt import format_markdown, format_srt, format_txt, parse_srt


def read_track(path: Path) -> list[SubtitleSegment]:
    segments = parse_srt(path.read_text(encoding="utf-8-sig"))
    if not segments:
        raise ValueError("No subtitle cues found")
    return segments


def aligned_rows(source: list[SubtitleSegment], translation: list[SubtitleSegment]):
    for index, cue in enumerate(source):
        row = cue.model_dump()
        if translation:
            other = translation[index]
            if (cue.start_ms, cue.end_ms) != (other.start_ms, other.end_ms):
                raise ValueError("Subtitle timestamps do not match")
            row["translation"] = other.text
        yield row


def preview(job_dir: Path) -> list[dict]:
    for name in ("merged.srt", "transcript.srt", "source.srt"):
        if (job_dir / name).is_file():
            source = read_track(job_dir / name)
            break
    else:
        return []
    path = job_dir / "translation.srt"
    translated = read_track(path) if path.is_file() else []
    if translated and len(translated) != len(source):
        raise ValueError("Subtitle lengths do not match")
    return list(aligned_rows(source, translated))


def render_subtitles(
    job_dir: Path,
    config: JobCreate,
    source: list[SubtitleSegment],
    translation: list[SubtitleSegment],
) -> dict[str, str]:
    formats = config.output_formats
    outputs = {}

    def write(name: str, text: str, *, visible: bool = True) -> None:
        path = job_dir / name
        temporary = path.with_suffix(path.suffix + ".tmp")
        temporary.write_text(text, encoding="utf-8")
        temporary.replace(path)
        if visible:
            outputs[name.replace(".", "_")] = str(path)

    srt = OutputFormat.SRT in formats
    if config.merge_settings.enabled:
        write("merged.srt", format_srt(source), visible=srt)
    elif (job_dir / "source.srt").exists() and srt:
        outputs["source_srt"] = str(job_dir / "source.srt")

    if not translation:
        if OutputFormat.TXT in formats:
            write("source.txt", format_txt(source))
        if OutputFormat.MD in formats:
            write("source.md", format_markdown(source))
    if OutputFormat.JSON in formats:
        rows = list(aligned_rows(source, translation))
        write("subtitles.json", json.dumps(rows, ensure_ascii=False, indent=2) + "\n")
    if translation:
        # Keep a local timed track for preview and resume even for text-only exports.
        write("translation.srt", format_srt(translation), visible=srt)
        if srt:
            bilingual = [
                cue.model_copy(update={"text": f"{cue.text}\n{other.text}"})
                for cue, other in zip(source, translation, strict=True)
            ]
            write("bilingual.srt", format_srt(bilingual))
    return outputs
