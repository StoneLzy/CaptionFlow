import shutil
from pathlib import Path

from app.jobs.names import sanitize_job_display_name
from app.jobs.schemas import JobCreate, OutputFormat


def wants_format(config: JobCreate, fmt: OutputFormat) -> bool:
    return fmt in config.output_formats


FINAL_OUTPUT_KEYS = {
    "transcript_srt",
    "transcript_txt",
    "transcript_md",
    "transcript_json",
    "merged_srt",
    "translation_srt",
    "source_srt",
    "source_txt",
    "source_md",
    "subtitles_json",
    "bilingual_srt",
    "bilingual_txt",
    "bilingual_md",
}


def resolve_output_directory(config: JobCreate, fallback_job_dir: Path) -> Path:
    raw = config.output_directory.strip()
    if not raw:
        return fallback_job_dir.resolve()
    return Path(raw).expanduser().resolve()


def export_final_outputs(
    *,
    outputs: dict[str, str],
    config: JobCreate,
    job_dir: Path,
) -> dict[str, str]:
    output_dir = resolve_output_directory(config, job_dir)
    if output_dir == job_dir.resolve():
        return outputs
    output_dir.mkdir(parents=True, exist_ok=True)
    if not output_dir.is_dir():
        raise NotADirectoryError(str(output_dir))

    exported = dict(outputs)
    prefix = ""
    if config.export_prefix.strip():
        name = sanitize_job_display_name(config.export_prefix, max_length=45).strip(". ")
        if name:
            prefix = name + "."
    for key, path_str in outputs.items():
        if key not in FINAL_OUTPUT_KEYS:
            continue
        source = Path(path_str)
        if not source.is_file():
            continue
        if source.parent.resolve() == output_dir:
            continue
        # A shared export directory must never overwrite an earlier job or a symlink.
        base = source.with_name(prefix + source.name)
        candidate = base
        suffix = 1
        while True:
            target = output_dir / candidate.name
            try:
                stream = target.open("xb")
            except FileExistsError:
                suffix += 1
                candidate = base.with_name(f"{base.stem} ({suffix}){base.suffix}")
                continue
            try:
                with stream, source.open("rb") as reader:
                    shutil.copyfileobj(reader, stream)
            except BaseException:
                target.unlink(missing_ok=True)
                raise
            break
        exported[key] = str(target)
    return exported


def collect_transcript_outputs(job_dir: Path, config: JobCreate) -> dict[str, str]:
    mapping = {
        OutputFormat.SRT: ("transcript.srt", "transcript_srt"),
        OutputFormat.TXT: ("transcript.txt", "transcript_txt"),
        OutputFormat.MD: ("transcript.md", "transcript_md"),
        OutputFormat.JSON: ("transcript.json", "transcript_json"),
    }
    outputs: dict[str, str] = {}
    for fmt, (filename, key) in mapping.items():
        if not wants_format(config, fmt):
            continue
        path = job_dir / filename
        if path.exists():
            outputs[key] = str(path)
    return outputs
