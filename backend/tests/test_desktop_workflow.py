import asyncio
from pathlib import Path
from threading import Event
from uuid import UUID

import pytest

from app.api import jobs
from app.jobs.captions import preview
from app.jobs.export_outputs import export_final_outputs
from app.jobs.repository import JobRepository
from app.jobs.runner import JobRunner
from app.jobs.schemas import JobCreate, JobStatus, ProviderSettings
from app.translation.provider import TranslatedSegment, TranslationResult

SAMPLE = "\ufeff1\r\n00:00:00,050 --> 00:00:02,300\r\nHello\r\n世界\r\n"


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    monkeypatch.setenv("TM_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("TM_SETTINGS_PATH", str(tmp_path / "settings.json"))
    monkeypatch.setenv("TM_SQLITE_PATH", str(tmp_path / "app.db"))
    monkeypatch.setattr("app.jobs.service.resolve_provider_api_key", lambda _: "")


def test_srt_conversion_is_local_and_previewable(client):
    response = client.post(
        "/api/jobs/srt",
        files={"file": ("hello.srt", SAMPLE.encode())},
        data={"config_json": '{"enable_translation":false,"output_formats":["json","txt"]}'},
    )
    path = "/api/jobs/" + response.json()["id"]
    client.post(path + "/run")
    detail = client.get(path).json()
    assert detail["status"] == "completed"
    assert set(detail["outputs"]) == {"subtitles_json", "source_txt"}
    cues = client.get(path + "/captions").json()
    assert cues == [{"index": 1, "text": "Hello\n世界", "start_ms": 50, "end_ms": 2300}]
    assert client.get(path + "/outputs/subtitles_json/download").json() == cues
    assert detail["created_at"].endswith("Z")


@pytest.mark.parametrize("name,data", [("a.wav", b""), ("b.avi", b"12345"), ("bad.exe", b"x")])
def test_invalid_upload_does_not_create_phantom_jobs(client, tmp_path, monkeypatch, name, data):
    monkeypatch.setenv("TM_MAX_UPLOAD_BYTES", "4")
    assert client.post("/api/jobs/video", files={"file": (name, data)}).status_code == 400
    assert client.get("/api/jobs").json() == []
    assert not list((tmp_path / "jobs").glob("*"))


def test_non_video_input_streamed_once(client, tmp_path):
    payload = b"ab" * 1048577
    job = client.post("/api/jobs/video", files={"file": ("podcast.m4a", payload)}).json()
    files = list((tmp_path / "jobs" / job["id"]).iterdir())
    assert len(files) == 1 and files[0].read_bytes() == payload


def test_export_collision_is_safe_and_does_not_follow_links(tmp_path):
    out = tmp_path / "out"
    out.mkdir()
    old = tmp_path / "original.txt"
    old.write_text("old")
    (out / "访谈.source.txt").symlink_to(old)
    source = tmp_path / "source.txt"
    source.write_text("new")
    outputs = {"source_txt": str(source)}
    config = JobCreate(output_directory=str(out), export_prefix="访谈")
    exported = export_final_outputs(outputs=outputs, config=config, job_dir=tmp_path)
    assert old.read_text() == "old"
    assert Path(exported["source_txt"]).name == "访谈.source (2).txt"
    assert Path(exported["source_txt"]).read_text() == "new"
    alias = tmp_path.parent / (tmp_path.name + "-alias")
    alias.symlink_to(tmp_path, target_is_directory=True)
    assert export_final_outputs(outputs=outputs, config=JobCreate(), job_dir=alias) == outputs


@pytest.mark.asyncio
async def test_resume_reuses_but_translate_forces_a_new_request(settings, tmp_path):
    repo = JobRepository(settings.sqlite_path)
    job = repo.create_job("input.srt", JobCreate())
    folder = tmp_path / "jobs" / str(job.id)
    folder.mkdir(parents=True)
    (folder / "source.srt").write_text(SAMPLE)

    class Provider:
        calls = 0

        async def translate(self, **kwargs):
            self.calls += 1
            return TranslationResult(
                model="test", items=[TranslatedSegment(id=1, text=f"訳{self.calls}")]
            )

    provider = Provider()
    runner = JobRunner(repo=repo, data_dir=tmp_path, settings=settings, provider=provider)
    await runner.run_srt_job(job.id)
    await runner.run_srt_job(job.id)
    assert provider.calls == 1
    await runner.run_translate_job(job.id)
    assert provider.calls == 2
    assert preview(folder)[0]["translation"] == "訳2"
    assert (folder / "bilingual.srt").read_text().endswith("Hello\n世界\n訳2\n")


@pytest.mark.asyncio
async def test_serial_queue_and_cancel_before_start(settings):
    repo = JobRepository(settings.sqlite_path)
    one, two = [repo.create_job(name, JobCreate()).id for name in ["one", "two"]]
    started, release = Event(), Event()
    calls = []

    def execute(job_id: UUID):
        calls.append(job_id)
        started.set()
        release.wait(3)

    tasks = [jobs.BackgroundTasks(), jobs.BackgroundTasks()]
    jobs._enqueue(one, tasks[0], execute)
    jobs._enqueue(two, tasks[1], execute)
    first = asyncio.create_task(tasks[0]())
    assert await asyncio.to_thread(started.wait, 2)
    second = asyncio.create_task(tasks[1]())
    await asyncio.sleep(0)
    try:
        assert jobs.cancel_job(two).status == JobStatus.CANCELLED
    finally:
        release.set()
        await asyncio.gather(first, second)
    assert calls == [one]


def test_changed_provider_does_not_receive_saved_key(settings, tmp_path):
    runner = JobRunner(
        repo=JobRepository(settings.sqlite_path),
        data_dir=tmp_path,
        settings=settings,
        provider=None,
        default_provider_settings=ProviderSettings(base_url="https://original.test", api_key="abc"),
    )
    with pytest.raises(ValueError, match="Provider URL changed"):
        runner.resolve_provider_settings(ProviderSettings(base_url="https://other.test"))
