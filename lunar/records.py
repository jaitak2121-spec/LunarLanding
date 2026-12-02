"""Validate persisted data before it reaches the UI, including older record formats."""
import base64
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, FiniteFloat, TypeAdapter, field_validator


class Fields(BaseModel):
    model_config = ConfigDict(strict=True)


class Config(Fields):
    seed: int
    steps: int | None = None
    count: int | None = None
    model: str | None = None
    site: str | None = None


class RewardSample(Fields):
    step: int
    reward: FiniteFloat


class LogEntry(Fields):
    at: str
    message: str


class Record(Fields):
    id: str
    created: str
    kind: Literal["training", "simulation", "evaluation", "checkpoint"]
    status: str
    algorithm: str
    config: Config
    versions: dict[str, str]
    checkpoint: str | None = None
    bytes: int | None = None
    parent: str | None = None
    error: str | None = None
    steps: int | None = None
    seconds: FiniteFloat | None = None
    process_peak_mib: FiniteFloat | None = None
    mean: FiniteFloat | None = None
    sd: FiniteFloat | None = None
    mean_ci95: Annotated[list[FiniteFloat], Field(min_length=2, max_length=2)] | None = None
    scores: list[FiniteFloat] | None = None
    landings: int | None = Field(default=None, ge=0)
    outcomes: list[Literal["Landed", "Failed", "Time limit", "Crash landing", "Off-pad touchdown", "Out of bounds", "Unstable attitude"]] | None = None
    episodes: list[RewardSample] | None = None
    logs: list[LogEntry] | None = None
    checkpoints: list[str] | None = None
    fps: int | None = Field(default=None, gt=0)
    outcome: str | None = None
    end_reason: Literal["step_limit", "settled", "terrain_impact", "range_exit"] | None = None
    reward: FiniteFloat | None = None


Point = Annotated[list[FiniteFloat], Field(min_length=2, max_length=2)]
Polygon = Annotated[list[Point], Field(min_length=3)]


class Scene(Fields):
    width: FiniteFloat = Field(gt=0)
    height: FiniteFloat = Field(gt=0)
    terrain: list[Point] = Field(min_length=2)
    pad: list[Point] = Field(min_length=2, max_length=2)


class Geometry(Fields):
    hull: Polygon
    legs: list[Polygon] = Field(min_length=2, max_length=2)


class Frame(RewardSample):
    scene: Scene | None = Field(default=None, exclude_if=lambda value: value is None)
    geometry: Geometry | None = Field(default=None, exclude_if=lambda value: value is None)
    step: int = Field(ge=0)
    observation: list[FiniteFloat] = Field(min_length=8, max_length=8)
    action: int | None = Field(ge=0, le=3)
    image: str

    @field_validator("image")
    @classmethod
    def validate_image(cls, value):
        image = base64.b64decode(value, validate=True)
        if image[:4] != b"RIFF" or image[8:12] != b"WEBP" or int.from_bytes(image[4:8], "little") + 8 != len(image):
            raise ValueError("Invalid recorded WebP frame")
        return value


replay_frames = TypeAdapter(Annotated[list[Frame], Field(min_length=1)])
