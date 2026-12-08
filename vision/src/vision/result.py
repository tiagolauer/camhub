from dataclasses import dataclass
from enum import Enum

from motionkit.result import Err, Ok, Result

__all__ = ["Err", "Failure", "FailureKind", "Ok", "Result", "permanent", "transient"]


class FailureKind(Enum):
    TRANSIENT = "transient"
    PERMANENT = "permanent"


@dataclass(frozen=True)
class Failure:
    kind: FailureKind
    message: str


def transient(message: str) -> Err[Failure]:
    return Err(Failure(FailureKind.TRANSIENT, message))


def permanent(message: str) -> Err[Failure]:
    return Err(Failure(FailureKind.PERMANENT, message))
