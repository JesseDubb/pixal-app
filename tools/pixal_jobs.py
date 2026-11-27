"""Queue renders on a running Pixal from a script, and collect them by JOB ID.

Three headless batches in one night (2026-09-07/08) mislabelled or stalled,
and each one had matched ledger rows its own way: an 80-character scene
prefix (every caption opened with the same face clause, so files got the
wrong names), then seed plus a timestamp window (the ledger's ts is the
job's START, so shots 2-5 of a five-post batch fell outside the window and
the driver slept an hour per shot). The job id is the only honest key, and
this module is the one place that knows how to get it:

    POST /api/chat                     -> {"ok": true, "cid": <chat turn id>}
    GET  /api/poll?since=<seq>         -> a "job" event {job_id, cid, seed, ...}
                                          for that cid, within a second or two
    GET  /api/history                  -> the row whose "id" is that job_id,
                                          written once the render finalizes
                                          (images[] or error)

Nothing here reads a timestamp or a scene. Two rules the callers own:

- A job BUILDS when it STARTS, not when it is queued. Anything a build reads
  (a character card, its accessories, Settings) must not change while a job
  is queued: `wait_idle()` before every such change.
- Filter on `template ==` and read `info` back; the plan is what was asked,
  `info` is what ran.

Usage from a batch script:

    from tools.pixal_jobs import submit, wait, finished_path, wait_idle
    job = submit(text, opts)          # -> job_id, or raises with the server's reason
    row = wait(job)                   # -> the ledger row (row["error"] if it failed)
    path = finished_path(row)         # -> the finished PNG under ComfyUI/output

Fifty assets at once (2026-09-11, brief 10.20) go through ONE call instead
of fifty chat turns - the server keeps them in their own chat, orders them
by lane, waits out a memory squeeze and tracks every job by id:

    from tools.pixal_jobs import run_batch
    done = run_batch([(name, text, opts), ...], name="moonmarket assets",
                     on_done=lambda name, job, path: ...)   # fires per asset
    # or the pieces: batch_submit(jobs) -> batch_status(id) -> batch_wait(id)
"""
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

PIXAL = "http://127.0.0.1:8190"
COMFY = "http://127.0.0.1:8188"
HERE = Path(__file__).resolve().parents[1]


def _get(url, timeout=30):
    with urllib.request.urlopen(url, timeout=timeout) as r:
        return json.load(r)


def _post(url, body, timeout=120):
    req = urllib.request.Request(url, data=json.dumps(body).encode("utf-8"),
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.load(r)
    except urllib.error.HTTPError as exc:
        raise RuntimeError(f"{url} -> {exc.code}: {exc.read().decode('utf-8', 'replace')[:300]}") from None


def status():
    return _get(f"{PIXAL}/api/status")


def history(lite=True):
    h = _get(f"{PIXAL}/api/history" + ("?lite=1" if lite else ""))
    return h["entries"] if isinstance(h, dict) else h


def in_flight():
    """Jobs the studio still counts as running or queued: the sidecar's own
    queue count, ComfyUI's running and pending lists, and lane jobs not yet
    done. Any of them non-empty means a build could still start."""
    st = status()
    if st.get("queue"):
        return True
    try:
        q = _get(f"{COMFY}/queue", timeout=10)
        if q.get("queue_running") or q.get("queue_pending"):
            return True
    except (OSError, ValueError):
        # ComfyUI not up: nothing can be running on it.
        pass
    try:
        lane = _get(f"{PIXAL}/api/lane").get("lane") or []
        return any(e.get("role") == "job" and not (e.get("job") or {}).get("done")
                   for e in lane)
    except (OSError, ValueError):
        return False


def wait_idle(timeout=7200, poll=5):
    """Block until nothing is running or queued. Call before changing anything
    a queued job would build with (a character card, Settings)."""
    t0 = time.time()
    while time.time() - t0 < timeout:
        if not in_flight():
            return True
        time.sleep(poll)
    raise TimeoutError("Pixal did not go idle")


def submit(text, opts, timeout=60):
    """Queue one render through the chat route and return its job id.

    Reads the poll cursor BEFORE posting so the "job" event cannot be missed,
    then follows the cursor until the event for this post's cid arrives. An
    "error" event for the cid before any job event is the server refusing the
    turn (a stale recipe_revision, an unknown aspect name), raised with its
    message rather than swallowed - the HTTP answer is `ok` either way."""
    seq = _get(f"{PIXAL}/api/poll?since=0")["seq"]
    resp = _post(f"{PIXAL}/api/chat", {"text": text, "opts": opts})
    cid = resp.get("cid")
    if not resp.get("ok") or not cid:
        raise RuntimeError(f"/api/chat refused: {json.dumps(resp)[:300]}")
    t0 = time.time()
    while time.time() - t0 < timeout:
        r = _get(f"{PIXAL}/api/poll?since={seq}")
        for e in r.get("events") or []:
            if e.get("cid") != cid:
                continue
            if e.get("type") == "job" and e.get("job_id"):
                return e["job_id"]
            if e.get("type") == "error":
                raise RuntimeError(f"turn {cid} refused: {e.get('message')}")
        if r.get("resync"):
            # The ring rolled past us (or the sidecar restarted). Fall back to
            # the lane, which lists every job of the active chat with its id.
            lane = _get(f"{PIXAL}/api/lane").get("lane") or []
            for e in reversed(lane):
                job = e.get("job") or {}
                if e.get("role") == "job" and job.get("seed") == opts.get("seed") \
                        and job.get("scene", "").startswith(text[:80]) and not job.get("done"):
                    return job["job_id"]
        seq = r.get("seq", seq)
        time.sleep(0.5)
    raise TimeoutError(f"no job event for turn {cid} within {timeout}s - "
                       "the brain may be writing (prompt_enhance on) or the turn was not a render")


def wait(job_id, timeout=3600, poll=8):
    """Block until the ledger holds the row for this job id and return it.
    A failed job returns too, with row["error"] set; check it."""
    t0 = time.time()
    while time.time() - t0 < timeout:
        for row in history():
            if isinstance(row, dict) and row.get("id") == job_id:
                if row.get("images") or row.get("error"):
                    return row
        time.sleep(poll)
    raise TimeoutError(f"job {job_id} did not finalize within {timeout}s")


def comfy_output_dir():
    cfg = json.loads((HERE / "config.json").read_text(encoding="utf-8-sig"))
    return Path(cfg["comfy_root"]) / "ComfyUI" / "output"


def finished_path(row, output_dir=None):
    """The delivered file: the finished copy (DLSS 5, de-shine, grain) when the
    still finishers ran, else the render itself."""
    imgs = row.get("images") or []
    if not imgs:
        return None
    pick = next((i for i in imgs if i.get("finish")), imgs[-1])
    return (output_dir or comfy_output_dir()) / pick.get("subfolder", "") / pick["filename"]


BATCH_TERMINAL = ("done", "error", "cancelled")


def batch_submit(jobs, name=None, chat="new", order="grouped", timeout=120):
    """Queue up to 200 verbatim renders in ONE call: POST /api/batch.

    `jobs` is a list of {"name", "text", "opts"} (name optional). The server
    validates every job before queueing any, renders them one at a time in
    its own chat (the user's open chat is untouched), groups them by lane so
    the card never swaps checkpoints mid-batch, waits out a host-memory
    squeeze instead of refusing, and retries once after a memory refusal.
    Returns the server's answer: {"batch": id, "chat": id, "jobs": [...]}.
    A 400 names the offending job's index in the raised message."""
    body = {"jobs": list(jobs), "chat": chat, "order": order}
    if name:
        body["name"] = name
    resp = _post(f"{PIXAL}/api/batch", body, timeout=timeout)
    if not resp.get("ok") or not resp.get("batch"):
        raise RuntimeError(f"/api/batch refused: {json.dumps(resp)[:300]}")
    return resp


def batch_status(batch_id):
    """GET /api/batch/<id>: per-job state derived from the live job table and
    the ledger - pending, queued, running, done, error, cancelled - with the
    absolute path of each finished file."""
    return _get(f"{PIXAL}/api/batch/{batch_id}")


def batch_stop(batch_id):
    """Cancel the jobs not yet reached. The one rendering keeps going; stop
    it with POST /api/stop {"job_id"} if you must."""
    return _post(f"{PIXAL}/api/batch/{batch_id}/stop", {})


def batch_wait(batch_id, timeout=6 * 3600, poll=8, on_done=None):
    """Block until every job in the batch is terminal; return the final
    status. `on_done(job)` fires once per job as it turns terminal, in the
    order the server reports them - pass a callback to copy or rename each
    asset as it lands instead of waiting for all fifty."""
    t0 = time.time()
    seen = set()
    while time.time() - t0 < timeout:
        st = batch_status(batch_id)
        for job in st.get("jobs") or []:
            key = job.get("index")
            if job.get("state") in BATCH_TERMINAL and key not in seen:
                seen.add(key)
                if on_done:
                    on_done(job)
        if all(j.get("state") in BATCH_TERMINAL for j in st.get("jobs") or []):
            return st
        time.sleep(poll)
    raise TimeoutError(f"batch {batch_id} did not finish within {timeout}s")


def run_batch(shots, output_dir=None, on_done=None, name=None):
    """Queue every (name, text, opts) as ONE batch and collect each by id.
    Returns {name: (job, path)} where `job` is the server's status entry
    (job["error"] set when it failed) and `path` the finished file, or
    None for a failed or cancelled shot. `output_dir` overrides where the
    finished filename is resolved; the server's absolute `finished` path is
    used otherwise."""
    jobs = [{"name": n, "text": text, "opts": opts} for n, text, opts in shots]
    resp = batch_submit(jobs, name=name)
    out = {}

    def landed(job):
        path = None
        if job.get("state") == "done":
            if output_dir is not None:
                pick = next((i for i in job.get("images") or [] if i.get("finish")),
                            (job.get("images") or [None])[-1])
                path = Path(output_dir) / (pick.get("subfolder") or "") / pick["filename"] if pick else None
            elif job.get("finished"):
                path = Path(job["finished"])
        out[job.get("name")] = (job, path)
        if on_done:
            on_done(job.get("name"), job, path)

    batch_wait(resp["batch"], on_done=landed)
    return out


# ── the command line ─────────────────────────────────────────────────────────
# The same calls, for a terminal or an assistant driving Pixal:
#
#   python tools/pixal_jobs.py idle
#   python tools/pixal_jobs.py recipes
#   python tools/pixal_jobs.py loras grain
#   python tools/pixal_jobs.py presets zimage --model "ZiT\\some_turbo.safetensors"
#   python tools/pixal_jobs.py render "A teapot on a windowsill." --lane zimage \
#       --aspect "1:1 (Square)" --mp 1 --seed 7 --tuning steps=8 --copy-to out
#   python tools/pixal_jobs.py batch shots.json --copy-to out
#   python tools/pixal_jobs.py name-lora "Krea 2\\zx_v3_final2.safetensors" "Film grain"
#   python tools/pixal_jobs.py restart
#
# Every render goes through the batch route, so the open chat never moves, and
# prints what RAN (info.loras, info.tuning), not what was asked.


def idle_report():
    """(idle, reasons): whether anything is rendering or queued, from sources
    that never boot ComfyUI - its own queue (only if it is already up), the
    active chat's unfinished jobs, and how long ago the ledger last moved.
    GET /api/status is not used: it asks ComfyUI to start."""
    reasons = []
    try:
        q = _get(f"{COMFY}/queue", timeout=5)
        busy = len(q.get("queue_running") or []) + len(q.get("queue_pending") or [])
        if busy:
            reasons.append(f"ComfyUI has {busy} job(s) running or queued")
    except (OSError, ValueError):
        pass                                   # not up: nothing runs there
    try:
        lane = _get(f"{PIXAL}/api/lane").get("lane") or []
        open_jobs = [e for e in lane if e.get("role") == "job"
                     and not (e.get("job") or {}).get("done")]
        if open_jobs:
            reasons.append(f"{len(open_jobs)} job(s) in the open chat are not done")
    except (OSError, ValueError) as exc:
        return False, [f"Pixal is not answering on 8190 ({exc})"]
    rows = history()
    newest = max((r.get("ts") or 0 for r in rows if isinstance(r, dict)), default=0)
    age = time.time() - newest if newest else None
    if age is not None and age < 120:
        reasons.append(f"the ledger moved {age:.0f}s ago")
    return not reasons, reasons or [f"ledger last moved {age / 60:.0f} min ago" if age
                                    else "the ledger is empty"]


def options():
    return _get(f"{PIXAL}/api/options", timeout=60)


def _pairs(items):
    """["steps=8", "shift=3"] -> {"steps": 8, "shift": 3.0}; numbers stay numbers."""
    out = {}
    for item in items or []:
        key, _, raw = item.partition("=")
        try:
            value = int(raw) if raw.lstrip("-").isdigit() else float(raw)
        except ValueError:
            value = raw
        out[key.strip()] = value
    return out


def render_opts(args, catalog):
    """The /api/batch opts for one CLI render. --lora NAME:STRENGTH entries
    REPLACE the lane's own editable LoRAs (the plan's replace_editable mode);
    without any, the lane runs its defaults."""
    recipe = next((r for r in catalog.get("recipes") or [] if r.get("id") == args.lane), None)
    if recipe is None:
        raise SystemExit(f"no lane {args.lane!r}; `recipes` lists them")
    opts = {"engine": args.lane}
    for key in ("model", "aspect", "mp", "seed", "character"):
        value = getattr(args, key, None)
        if value is not None:
            opts[key] = value
    if args.tuning:
        opts["tuning"] = _pairs(args.tuning)
    if args.lora:
        entries = []
        for item in args.lora:
            name, _, strength = item.rpartition(":")
            if not name:
                name, strength = strength, "1"
            entries.append({"name": name, "strength": float(strength), "enabled": True})
        opts["lora_plan"] = {"version": 1, "recipe": args.lane,
                             "recipe_revision": recipe.get("lora_stack_revision"),
                             "mode": "replace_editable", "entries": entries}
    return opts


def _what_ran(job):
    """One line of fact per finished job, read back from the ledger by id."""
    row = next((r for r in history(lite=False)
                if isinstance(r, dict) and r.get("id") == job.get("job_id")), {}) or {}
    info = row.get("info") or {}
    return {"name": job.get("name"), "state": job.get("state"), "error": job.get("error"),
            "lane": row.get("template"), "model": info.get("model"),
            "loras": info.get("loras"), "tuning": info.get("tuning"),
            "seed": (row.get("spec") or {}).get("seed") or row.get("seed"),
            "file": job.get("finished") or ((job.get("images") or [{}])[-1].get("path"))}


def _settings_name(fact):
    """A filename that carries what ran (the render-filename convention)."""
    tuning = fact.get("tuning") or {}
    parts = [fact.get("name") or "render", fact.get("lane"), fact.get("model"),
             tuning.get("sampler_name"), tuning.get("scheduler"),
             f"{tuning['steps']}steps" if tuning.get("steps") else None,
             f"seed{fact['seed']}" if fact.get("seed") else None,
             "LoRAs " + "+".join(fact["loras"]) if fact.get("loras") else "RAW"]
    text = " ".join(str(p) for p in parts if p)
    return "".join(c if c not in '<>:"/\\|?*' else "_" for c in text)[:180] + ".png"


def _run(jobs, name, copy_to):
    import shutil
    resp = batch_submit(jobs, name=name)
    print(f"batch {resp['batch']}: {len(jobs)} job(s) queued in their own chat", flush=True)

    def landed(job):
        fact = _what_ran(job)
        if copy_to and fact["file"] and Path(fact["file"]).is_file():
            Path(copy_to).mkdir(parents=True, exist_ok=True)
            fact["copied"] = str(shutil.copy2(fact["file"], Path(copy_to) / _settings_name(fact)))
        print(json.dumps(fact), flush=True)

    final = batch_wait(resp["batch"], on_done=landed)
    return 0 if all(j.get("state") == "done" for j in final.get("jobs") or []) else 1


def main(argv=None):
    import argparse
    parser = argparse.ArgumentParser(prog="pixal_jobs", description="Drive a running Pixal.")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("idle", help="is anything rendering? (never boots ComfyUI)")
    sub.add_parser("recipes", help="lane ids, labels, looks, LoRA revisions")
    loras = sub.add_parser("loras", help="installed LoRAs whose name or title matches")
    loras.add_argument("query", nargs="?", default="")
    presets = sub.add_parser("presets", help="a seat's preset pills, Developer included")
    presets.add_argument("lane")
    presets.add_argument("--model", default="")
    render = sub.add_parser("render", help="one verbatim render through the batch route")
    render.add_argument("text")
    render.add_argument("--lane", default="realism")
    render.add_argument("--model")
    render.add_argument("--aspect")
    render.add_argument("--mp", type=float)
    render.add_argument("--seed", type=int)
    render.add_argument("--character")
    render.add_argument("--tuning", action="append", metavar="KEY=VALUE")
    render.add_argument("--lora", action="append", metavar="FILE:STRENGTH")
    render.add_argument("--name", default="render")
    render.add_argument("--copy-to")
    batch = sub.add_parser("batch", help='a JSON list of {"name", "text", "opts"}')
    batch.add_argument("file")
    batch.add_argument("--name")
    batch.add_argument("--copy-to")
    rename = sub.add_parser("name-lora", help="the name Pixal shows for a LoRA ('' = its own)")
    rename.add_argument("file")
    rename.add_argument("title", nargs="?", default="")
    sub.add_parser("restart", help="restart the sidecar, only when idle")
    args = parser.parse_args(argv)

    if args.command == "idle":
        idle, reasons = idle_report()
        print(("idle: " if idle else "busy: ") + "; ".join(reasons))
        return 0 if idle else 1
    if args.command == "recipes":
        for r in options().get("recipes") or []:
            print(f"{r['id']:18} {r.get('label', ''):22} look={r.get('look', ''):10} "
                  f"family={r.get('family', ''):11} revision={r.get('lora_stack_revision')} "
                  f"default={r.get('default_model', '')}")
        return 0
    if args.command == "loras":
        words = args.query.lower().split()
        for lora in options().get("loras") or []:
            text = f"{lora.get('name', '')} {lora.get('title') or ''}".lower()
            if all(w in text for w in words):
                print(f"{lora.get('family', ''):10} {lora.get('title') or '-':40} {lora['name']}")
        return 0
    if args.command == "presets":
        seat = _get(f"{PIXAL}/api/styles/sampler?base={urllib.parse.quote(args.lane)}"
                    f"&model={urllib.parse.quote(args.model)}")
        for p in seat.get("presets") or []:
            print(f"{p['id']:14} {json.dumps(p['tuning'])}\n{'':14} {p.get('note', '')}")
        if not seat.get("presets"):
            print(seat.get("reason") or "no presets for this seat")
        return 0
    if args.command == "render":
        job = {"name": args.name, "text": args.text, "opts": render_opts(args, options())}
        return _run([job], args.name, args.copy_to)
    if args.command == "batch":
        jobs = json.loads(Path(args.file).read_text(encoding="utf-8-sig"))
        return _run(jobs, args.name or Path(args.file).stem, args.copy_to)
    if args.command == "name-lora":
        print(json.dumps(_post(f"{PIXAL}/api/loras/name", {"name": args.file, "title": args.title})))
        return 0
    if args.command == "restart":
        idle, reasons = idle_report()
        if not idle:
            print("not restarting - busy: " + "; ".join(reasons))
            return 1
        print(json.dumps(_post(f"{PIXAL}/api/sidecar/restart", {})))
        for _ in range(60):
            time.sleep(2)
            try:
                _get(f"{PIXAL}/api/lane", timeout=5)
                print("back up")
                return 0
            except (OSError, ValueError):
                continue
        print("the sidecar did not come back within two minutes")
        return 1
    return 2


if __name__ == "__main__":
    import sys
    sys.exit(main())
