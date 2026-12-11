import queue
import threading
from typing import Callable, Generic, Optional, TypeVar

from motionkit.result import Err, Ok, Result

T = TypeVar("T")

JOIN_TIMEOUT_SECONDS = 5.0


class LatestValueWorker(Generic[T]):
    def __init__(self, handle: Callable[[T], None], name: str) -> None:
        self._handle = handle
        self._condition = threading.Condition()
        self._pending: Optional[T] = None
        self._has_pending = False
        self._closed = False
        self._thread = threading.Thread(target=self._run, name=name, daemon=True)
        self._thread.start()

    def submit(self, value: T) -> None:
        with self._condition:
            self._pending = value
            self._has_pending = True
            self._condition.notify()

    def close(self) -> None:
        with self._condition:
            self._closed = True
            self._condition.notify()
        self._thread.join(JOIN_TIMEOUT_SECONDS)

    def _next(self) -> Optional[T]:
        with self._condition:
            self._condition.wait_for(lambda: self._has_pending or self._closed)
            if not self._has_pending:
                return None
            value = self._pending
            self._pending = None
            self._has_pending = False
            return value

    def _run(self) -> None:
        while True:
            value = self._next()
            if value is None:
                return
            self._handle(value)


class QueueWorker(Generic[T]):
    def __init__(self, handle: Callable[[T], None], name: str, capacity: int) -> None:
        self._handle = handle
        self._queue: "queue.Queue[Optional[T]]" = queue.Queue(maxsize=capacity)
        self._thread = threading.Thread(target=self._run, name=name, daemon=True)
        self._thread.start()

    def submit(self, value: T) -> Result[None, str]:
        try:
            self._queue.put_nowait(value)
        except queue.Full:
            return Err(f"Queue is full ({self._queue.maxsize} items), dropping item")
        return Ok(None)

    def close(self) -> None:
        self._queue.put(None)
        self._thread.join(JOIN_TIMEOUT_SECONDS)

    def _run(self) -> None:
        while True:
            value = self._queue.get()
            if value is None:
                return
            self._handle(value)
