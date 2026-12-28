"""User-facing errors with a short hint."""

from __future__ import annotations


class AuditError(Exception):
    """An error that should be shown to the user without a traceback."""

    def __init__(self, message: str, hint: str | None = None, exit_code: int = 2) -> None:
        super().__init__(message)
        self.message = message
        self.hint = hint
        self.exit_code = exit_code

    def format(self) -> str:
        if self.hint:
            return f"error: {self.message}\nhint: {self.hint}"
        return f"error: {self.message}"
