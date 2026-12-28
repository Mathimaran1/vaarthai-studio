"""Pydantic mirror of the frontend data model (frontend/src/types.ts)."""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field


class Word(BaseModel):
    text: str
    start: float
    end: float
    # Extension: keyword picked by "auto-highlight keywords".
    emphasis: Optional[bool] = None


class CaptionStyle(BaseModel):
    font: str = "Poppins"
    size: float = 64
    color: str = "#ffffff"
    highlightColor: str = "#3ee0b5"
    stroke: str = "#000000"
    strokeWidth: float = 4
    bg: Optional[str] = None
    align: Literal["left", "center", "right"] = "center"
    lineSpacing: float = 1.2
    animation: Literal["none", "pop", "bounce", "fade", "typewriter"] = "pop"
    wordHighlight: bool = True
    preset: Optional[str] = None
    bold: bool = True
    italic: bool = False
    keywordColor: Optional[str] = None
    animOut: Literal["none", "fade", "pop", "slide"] = "none"
    animLoop: Literal["none", "pulse", "wiggle"] = "none"
    animInDur: float = 0.3  # seconds, In animation length (0.1–1.0)
    animOutDur: float = 0.3  # seconds, Out animation length (0.1–1.0)
    shadow: float = 0  # drop shadow depth, same units as strokeWidth
    glow: float = 0  # soft glow radius, same units as strokeWidth
    glowColor: Optional[str] = None
    # Premium canvas preset (shared/premiumPresets.ts format). When set, the
    # caption is drawn by the canvas renderer instead of libass.
    premium: Optional[dict] = None


class Caption(BaseModel):
    id: str
    text: str
    start: float
    end: float
    x: float = 0.5
    y: float = 0.8
    maxWidth: float = 0.8
    words: Optional[list[Word]] = None
    script: Literal["tanglish", "tamil"] = "tanglish"
    style: CaptionStyle = Field(default_factory=CaptionStyle)
    # Stacked captions (shared/stack.ts CaptionLine format): each line drawn with its own font and position
    # by the canvas renderer when `stacked` is true.
    lines: Optional[list[dict]] = None
    stacked: bool = False
    manualLines: bool = False
    lineTiming: Literal["together", "onebyone"] = "together"
    lineIn: Optional[dict] = None
    numberPop: Optional[dict] = None
    # "Move with video": canvas captions ride the main clip's zoom / pan (shared/compositor.ts followMatrix).
    followVideo: bool = False


class Clip(BaseModel):
    id: str
    mediaId: str
    trackStart: float
    # `in`/`out` are source-media seconds. `in` is a Python keyword so alias it.
    in_: float = Field(alias="in")
    out: float
    # Storytelling extras (main track): playback speed, effects, transition from the previous clip.
    speed: float = 1.0
    effects: Optional[list[dict]] = None
    transitionIn: Optional[dict] = None
    ramp: Optional[str] = None  # id shared by the pieces of a speed ramp (editor only)
    # Framing of the picture: {scale 1–3, panX/panY -1..1, x/y -0.5..0.5 offset}.
    frame: Optional[dict] = None
    # Time-ranged framing: [{start, end (timeline s), frame, ease?, layerId?}], drawn instead of `frame` inside the range.
    frames: Optional[list[dict]] = None
    # The clip's own sound level (1 = unchanged).
    volume: float = Field(default=1.0, ge=0, le=2)

    model_config = {"populate_by_name": True}

    @property
    def duration(self) -> float:
        """Timeline duration (source span / speed)."""
        return max(0.0, (self.out - self.in_) / (self.speed or 1.0))


class AudioClip(Clip):
    volume: float = 1.0
    # Duck under voice: the music drops 12 dB while the main voice speaks (export + approximate preview).
    duck: bool = False
    # Linear fade in / out at the clip's start / end (seconds, 0–10).
    fadeIn: float = Field(default=0.0, ge=0, le=10)
    fadeOut: float = Field(default=0.0, ge=0, le=10)


class MediaItem(BaseModel):
    id: str
    kind: Literal["video", "image", "audio"]
    name: str
    url: str
    previewUrl: Optional[str] = None
    duration: float
    width: Optional[int] = None
    height: Optional[int] = None


class TrackFlags(BaseModel):
    locked: bool = False
    hidden: bool = False
    muted: bool = False


class Tracks(BaseModel):
    captions: TrackFlags = Field(default_factory=TrackFlags)
    video: TrackFlags = Field(default_factory=TrackFlags)
    music: TrackFlags = Field(default_factory=TrackFlags)


class Project(BaseModel):
    id: str
    name: str
    ratio: Literal["16:9", "9:16", "1:1"] = "9:16"
    media: list[MediaItem] = []
    videoTrack: list[Clip] = []
    musicTrack: list[AudioClip] = []
    captions: list[Caption] = []
    updatedAt: str = ""
    background: str = "#000000"
    tracks: Tracks = Field(default_factory=Tracks)
    # Storytelling layers (shared/layers.ts format): overlays, text templates, adjustment, sfx.
    layers: list[dict] = []
    layerTracks: list[dict] = []
    markers: list[dict] = []
    faceZone: Optional[dict] = None
    captionTiming: Optional[dict] = None


# ---- Request bodies -------------------------------------------------------

class ExportExtras(BaseModel):
    srt: bool = False
    txt: bool = False


class ExportAudio(BaseModel):
    normalize: bool = True   # two-pass loudnorm to -14 LUFS / -1 dBTP / LRA 11
    cleanup: bool = False    # voice cleanup: 80 Hz high-pass + afftdn
    strong: bool = False     # with cleanup: stronger noise removal (100 Hz–12 kHz band, afftdn nr 22, light compressor)


class ExportRequest(BaseModel):
    project: Project
    resolution: Literal["720p", "1080p", "4K"] = "1080p"
    fps: Literal[30, 60] = 30
    burnIn: bool = True
    extras: ExportExtras = Field(default_factory=ExportExtras)
    fileName: str = "vaarthai-export"
    # quality: premium styles via the canvas renderer; fast: everything via libass (simple styles)
    mode: Literal["quality", "fast"] = "quality"
    audio: ExportAudio = Field(default_factory=ExportAudio)
