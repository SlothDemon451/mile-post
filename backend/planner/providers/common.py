import threading
import time
from collections import deque
from collections.abc import Callable


class ProviderError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


class CallLimiter:
    """Thread-safe call budget over sliding minute, hour and day windows."""

    def __init__(
        self,
        per_min: int,
        per_hour: int,
        per_day: int,
        clock: Callable[[], float] = time.monotonic,
    ):
        self._windows = ((60, per_min), (3600, per_hour), (86400, per_day))
        self._clock = clock
        self._calls: deque[tuple[float, int]] = deque()
        self._lock = threading.Lock()

    def reserve(self, n: int) -> bool:
        with self._lock:
            now = self._clock()
            self._expire(now)
            if any(self._used(now, span) + n > limit for span, limit in self._windows):
                return False
            self._calls.append((now, n))
            return True

    def retry_after(self, n: int = 1) -> int:
        """Seconds until a reservation of `n` calls would fit."""
        with self._lock:
            now = self._clock()
            self._expire(now)
            wait = 0.0
            for span, limit in self._windows:
                excess = self._used(now, span) + n - limit
                for t, count in self._calls:
                    if excess <= 0:
                        break
                    if now - t < span:
                        excess -= count
                        wait = max(wait, span - (now - t))
                if excess > 0:
                    wait = max(wait, span)
            return max(1, round(wait))

    def _used(self, now: float, span: int) -> int:
        return sum(n for t, n in self._calls if now - t < span)

    def _expire(self, now: float) -> None:
        while self._calls and now - self._calls[0][0] >= self._windows[-1][0]:
            self._calls.popleft()
