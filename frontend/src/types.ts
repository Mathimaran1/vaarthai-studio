// Core data model. Mirrored in backend/models.py (Pydantic).

import type { Preset } from '../../shared/premiumPresets.ts';
import type { Effect, Layer, Marker, Track, Transition } from '../../shared/layers.ts';
import type { CaptionLine, LineShadow, LineTiming } from '../../shared/stack.ts';
export type { CaptionLine, LineShadow, LineTiming };
export type { Effect, Layer, Marker, Track, Transition };

export type Word = {
  text: string;
  start: number;
  end: number;
  /** Extension: keyword chosen by "auto-highlight keywords". */
  emphasis?: boolean;
};

export type Animation = 'none' | 'pop' | 'bounce' | 'fade' | 'typewriter';

export type CaptionStyle = {
  font: string;
  /** px on a frame whose short side is 1080 px (scaled for preview/export). */
  size: number;
  color: string;
  highlightColor: string;
  stroke: string;
  strokeWidth: number;
  bg?: string;
  align: 'left' | 'center' | 'right';
  lineSpacing: number;
  animation: Animation;
  wordHighlight: boolean;
  preset?: string;
  bold?: boolean; // default true
  italic?: boolean;
  keywordColor?: string; // defaults to highlightColor
  animOut?: AnimOut;
  animLoop?: AnimLoop;
  /** In / Out animation length in seconds (0.1–1.0, default 0.3). */
  animInDur?: number;
  animOutDur?: number;
  /** Drop shadow depth, same units as strokeWidth (0 = none). */
  shadow?: number;
  /** Soft glow halo around the text: radius in the same units as strokeWidth (0 / unset = none). */
  glow?: number;
  glowColor?: string;
  /** Premium canvas preset (shared/premiumPresets.ts). When set, the canvas renderer draws this caption. */
  premium?: Preset;
};

export type AnimOut = 'none' | 'fade' | 'pop' | 'slide';
export type AnimLoop = 'none' | 'pulse' | 'wiggle';

export type TrackFlags = { locked?: boolean; hidden?: boolean; muted?: boolean };
export type Tracks = { captions?: TrackFlags; video?: TrackFlags; music?: TrackFlags };

export type Caption = {
  id: string;
  text: string; // may contain "\n" for multi-line
  start: number; // seconds on the TIMELINE
  end: number;
  x: number; // 0–1, centre of caption relative to video frame
  y: number;
  maxWidth: number; // 0–1 of frame width, drives auto-wrap
  words?: Word[];
  script: 'tanglish' | 'tamil';
  style: CaptionStyle;
  /** One entry per text line (migrated from text + style). Kept in sync with `text`. */
  lines?: CaptionLine[];
  /** true = each line is drawn as its own layer (own font / size / position) by the canvas renderer. */
  stacked?: boolean;
  /** true = the line breaks in `text` were written by the user (time block, " / ", "|", SRT): looks keep them and
   *  the caption's times; never joined with neighbours. Line breaks made by a look are not manual. */
  manualLines?: boolean;
  /** Line entrance (Story looks: 0.1 s pop). */
  lineIn?: import('../../shared/stack.ts').LineIn;
  /** Big number beside the face for captions with digits (Story looks). */
  numberPop?: CaptionLine;
  /** Stacked captions: lines appear together (default) or one by one. */
  lineTiming?: LineTiming;
  /** "Move with video": canvas captions (stacked / premium) ride the main clip's zoom and pan. */
  followVideo?: boolean;
};

export type Clip = {
  id: string; mediaId: string; trackStart: number; in: number; out: number;
  /** Storytelling extras (main track only): speed 0.25–4, effects, transition from the previous clip. */
  speed?: number; effects?: Effect[]; transitionIn?: Transition;
  /** Set on the pieces of a speed ramp (they share one id); "Straighten" merges them back into one clip. */
  ramp?: string;
  /** Main track: the clip's own sound level (1 = unchanged). */
  volume?: number;
  /** Main track only: zoom / pan / offset of the picture (no frame = plain fit). */
  frame?: ClipFrame;
  /** Main track only: framing for parts of the clip (timeline s, sorted, non-overlapping); `frame` is the base. */
  frames?: FrameRange[];
};
export type ClipFrame = import('../../shared/compositor.ts').ClipFrame;
/** `layerId`: range made from an overlay layer, kept in sync with its start/end. */
export type FrameRange = { start: number; end: number; frame: ClipFrame; ease?: number; layerId?: string };
export type AudioClip = Clip & {
  volume: number; /** Duck under voice: music 12 dB quieter while the voice speaks. */ duck?: boolean;
  /** Linear fade in / out at the clip's start / end (seconds, 0–10). */
  fadeIn?: number; fadeOut?: number;
};

export type Ratio = '16:9' | '9:16' | '1:1';
export type FaceZone = { x: number; y: number; w: number; h: number };
export const DEFAULT_FACE_ZONE: FaceZone = { x: 0.2, y: 0.25, w: 0.6, h: 0.4 };

export type MediaItem = {
  id: string;
  kind: 'video' | 'image' | 'audio';
  name: string;
  url: string;
  previewUrl?: string;
  duration: number;
  width?: number;
  height?: number;
  // Extras filled in by the backend (not required by the core model).
  thumbUrl?: string;
  peaksUrl?: string;
  hasAudio?: boolean;
  hasSpeech?: boolean | null;
  ready?: boolean;
  /** Has a transparency channel (PNG/WebP, WebM VP9 alpha, ProRes 4444, GIF). */
  alpha?: boolean;
  /** Animated GIF / WebP: plays as a looping video. */
  animated?: boolean;
};

export type Project = {
  id: string;
  name: string;
  ratio: Ratio;
  media: MediaItem[];
  videoTrack: Clip[];
  musicTrack: AudioClip[];
  captions: Caption[];
  updatedAt: string;
  background?: string; // canvas colour behind letterboxed video (export pad colour)
  tracks?: Tracks;
  /** Storytelling layers (overlays, text templates, adjustment, sound effects). */
  layers?: Layer[];
  /** Extra tracks, in display order top → bottom (text tracks, overlays N..1, sound effects). */
  layerTracks?: Track[];
  /** Timeline markers (B-roll ideas, sections, your own: press M). */
  markers?: Marker[];
  /** Area of the speaker's face (0–1 of the frame). Recipes and looks keep text outside it. */
  faceZone?: FaceZone;
  /** Caption times estimated from the audio (shown as "check it"); shift = seconds applied by the shift slider. */
  captionTiming?: { estimated: boolean; shift: number };
};

export type ProjectMeta = {
  id: string;
  name: string;
  ratio: Ratio;
  duration: number;
  captionCount: number;
  thumbUrl?: string;
  updatedAt: string;
  createdAt: string;
};

export type Selection =
  | { kind: 'caption'; id: string }
  | { kind: 'video'; id: string }
  | { kind: 'music'; id: string }
  | { kind: 'layer'; id: string }
  | { kind: 'transition'; id: string } // id = the clip the transition leads into
  | null;

export type Job<T = unknown> = {
  id: string;
  status: 'queued' | 'running' | 'done' | 'error' | 'cancelled';
  progress: number;
  step: string;
  result: T | null;
  error: { code: string; message: string; [k: string]: unknown } | null;
  warnings: string[];
  eta: number | null;
  /** Streamed preview data while running (e.g. captions found so far). */
  partial?: { captions?: Caption[] } | null;
};
