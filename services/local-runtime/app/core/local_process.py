"""Stop worker subprocesses together with their children."""

import asyncio
import os
from pathlib import Path
import signal
import sys


async def stop_local_process(process):
    if process.returncode is None:
        if sys.platform == "win32":
            executable = Path(os.environ.get("SystemRoot", "C:/Windows")) / "System32/taskkill.exe"
            killer = await asyncio.create_subprocess_exec(
                str(executable), "/PID", str(process.pid), "/T", "/F",
                stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL, creationflags=0x08000000,
            )
            await asyncio.wait_for(killer.wait(), 5)
        else:
            try:
                if os.getpgid(process.pid) == process.pid:
                    os.killpg(process.pid, signal.SIGKILL)
                else:
                    process.kill()
            except ProcessLookupError:
                pass
    await asyncio.wait_for(process.wait(), 5)
