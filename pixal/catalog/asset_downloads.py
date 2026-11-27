"""Install reviewed companion weights from Hugging Face, with verified completion."""
import asyncio
import hashlib
import os
from pathlib import Path
from urllib.parse import quote
from uuid import uuid4

import aiohttp


# Every folder a reviewed download may land in: the Settings model assets
# (vae, text_encoders) and the folders the installer catalog's lanes use.
# One validator for both - the traversal checks below exist exactly once.
DOWNLOAD_FOLDERS = ("diffusion_models", "text_encoders", "vae", "loras", "LLM")
DOWNLOAD_SUFFIXES = (".safetensors", ".gguf")


def asset_destination(root, spec):
    root = Path(root).resolve()
    if spec["kind"] not in DOWNLOAD_FOLDERS:
        raise ValueError("Unsupported model asset folder")
    relative = spec["dest"].replace("\\", "/")
    if ":" in relative or any(part in ("", ".", "..") for part in relative.split("/")):
        raise ValueError("Invalid model asset path")
    destination = (root / spec["kind"] / relative).resolve()
    if not destination.is_relative_to(root) or destination.suffix not in DOWNLOAD_SUFFIXES:
        raise ValueError("Invalid model asset path")
    return destination


async def download_asset(spec, root, session, progress):
    destination = asset_destination(root, spec)
    if destination.exists():
        raise ValueError("The destination already exists. Rescan your model folders.")
    destination.parent.mkdir(parents=True, exist_ok=True)
    part = destination.with_name(destination.name + "." + uuid4().hex + ".part")
    digest, got = hashlib.sha256(), 0
    url = f"https://huggingface.co/{spec['repo']}/resolve/main/{quote(spec['path'], safe='/')}"
    try:
        async with session.get(url, timeout=aiohttp.ClientTimeout(
                total=None, connect=15, sock_read=120)) as response:
            if response.status != 200:
                raise ValueError(f"Hugging Face returned HTTP {response.status} for {spec['repo']}")
            def write_chunk(handle, chunk):
                handle.write(chunk)
                digest.update(chunk)
            with part.open("wb") as handle:
                async for chunk in response.content.iter_chunked(1 << 22):
                    # A worker owns each write through cancellation before the file closes.
                    write = asyncio.create_task(asyncio.to_thread(write_chunk, handle, chunk))
                    try:
                        await asyncio.shield(write)
                    except asyncio.CancelledError:
                        await write
                        raise
                    got += len(chunk)
                    if got > spec["bytes"]:
                        raise ValueError("The downloaded file exceeds its reviewed size")
                    progress(got, spec["bytes"])
        if got != spec["bytes"] or digest.hexdigest() != spec["sha256"]:
            raise ValueError("The download failed size or SHA-256 verification. Please try again.")
        # Windows rename does not overwrite an existing file. Hard-link on other
        # platforms gives the same no-clobber contract and an atomic final name.
        if os.name == "nt":
            part.rename(destination)
        else:
            os.link(part, destination)
        return destination
    finally:
        part.unlink(missing_ok=True)


class AssetDownloads:
    def __init__(self):
        self.task = None
        self.state = {}

    def start(self, asset_id, spec, root, headers, installed):
        self._claim()
        asset_destination(root, spec)
        self.state = {"asset": asset_id, "got": 0, "total": spec["bytes"], "status": "downloading"}

        async def run():
            try:
                async with aiohttp.ClientSession(headers=headers) as session:
                    await download_asset(spec, root, session,
                        lambda got, total: self.state.update(got=got, total=total))
                installed()
                self.state.update(status="done")
            except asyncio.CancelledError:
                self.state.update(status="cancelled")
                raise
            except Exception as error:
                self.state.update(status="error", error=str(error))

        self.task = asyncio.create_task(run())

    def _claim(self):
        """Lanes and Settings assets share ONE slot: two 20 GB streams at once
        is never right, so either start raises the same busy error."""
        if self.task and not self.task.done():
            raise ValueError("A model asset is already downloading")

    def start_lane(self, lane_id, specs, root, headers, after_file):
        """Download one lane's missing files, in catalog order, through the same
        verified download_asset path as Settings assets. State tracks the lane
        as a whole: got/total sum every file, index/count mark the current one.
        after_file runs after each verified file (the catalog rescan)."""
        self._claim()
        for spec in specs:
            asset_destination(root, spec)
        total = sum(spec["bytes"] for spec in specs)
        self.state = {"lane": lane_id, "file": None, "index": 0, "count": len(specs),
                      "got": 0, "total": total, "status": "downloading"}

        async def run():
            before = 0
            try:
                async with aiohttp.ClientSession(headers=headers) as session:
                    for index, spec in enumerate(specs, start=1):
                        self.state.update(file=spec["dest"], index=index)
                        await download_asset(spec, root, session,
                            lambda got, _total, done=before:
                                self.state.update(got=done + got))
                        before += spec["bytes"]
                        self.state.update(got=before)
                        after_file()
                self.state.update(status="done")
            except asyncio.CancelledError:
                self.state.update(status="cancelled")
                raise
            except Exception as error:
                self.state.update(status="error", error=str(error))

        self.task = asyncio.create_task(run())

    def cancel(self):
        """Stop the running download. download_asset's finally removes its .part."""
        if self.task and not self.task.done():
            self.task.cancel()

    async def close(self):
        self.cancel()
        if self.task:
            await asyncio.gather(self.task, return_exceptions=True)
