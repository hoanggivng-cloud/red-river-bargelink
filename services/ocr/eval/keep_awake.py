"""Stop Windows from sleeping while timing.

Outliers of 671 s, 889 s and 2706 s in the 14-15/11 runs were the laptop going
into Modern Standby (Kernel-Power events 506/507), counted as wall-clock time.
This asks Windows to stay awake; it cannot override closing the lid, so the
evaluation also flags samples whose wall time has no matching CPU time.
"""

from __future__ import annotations

import ctypes
import sys
from collections.abc import Iterator
from contextlib import contextmanager

_CONTINUOUS = 0x80000000
_SYSTEM_REQUIRED = 0x00000001


@contextmanager
def keep_awake() -> Iterator[None]:
    if sys.platform != "win32":
        yield
        return
    set_state = ctypes.windll.kernel32.SetThreadExecutionState
    set_state(_CONTINUOUS | _SYSTEM_REQUIRED)
    try:
        yield
    finally:
        set_state(_CONTINUOUS)
